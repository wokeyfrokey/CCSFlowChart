/**
 * ============================================================================
 * TERM GPA REVERSE-SOLVER (src/engine/termGpaSolver.ts) — Missing-Grade Estimator
 * ----------------------------------------------------------------------------
 * Students who know their OFFICIAL Term GPA (a true IEEE-754 float weighted
 * average) but are missing individual course grades can recover every valid
 * combination of discrete DLSU grades (0.0–4.0 in 0.5 steps) that reproduces
 * that float within the input's decimal precision tolerance ε.
 *
 * Contract (pure TypeScript — no React, no DOM, no I/O):
 *  - Term GPA = Σ(uᵢ·gᵢ) / Σuᵢ, kept at full float precision throughout;
 *    rounding NEVER happens mid-solve.
 *  - Non-academic / zero-unit courses (e.g. NSTP101 "(3)") are excluded from
 *    numerator AND denominator. So are PENDING / DROPPED / 9.9 / PASS / FAIL
 *    marks — matching supremeGradeComputer's in-GPA classification.
 *  - UNKNOWN ('?') courses count their units in the denominator U_total;
 *    their grade is the variable being solved over G = {4.0 … 0.0}.
 *  - k = 1 uses the exact algebraic target g = (T·U − Q_known)/u; k ≥ 2 runs
 *    a bound-pruned backtracking search over Gᵏ (quality points partial-sum
 *    bounds), so worst-case work stays linear in practice.
 * ============================================================================
 */

import type { AcademicNumericGrade, CourseEntry } from '../types/curriculum';

/** DLSU's discrete 4.0 grade scale (0.5 increments). Float, never integer. */
export const DLSU_GRADE_SCALE: readonly AcademicNumericGrade[] = [
  4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0,
];

/** Hard cap on returned combinations (backtracking stays bounded regardless
 *  of how loose the user's ε is). */
const MAX_COMBINATIONS = 200;

export interface SolverCourse {
  attemptId: string;
  courseCode: string;
  units: number;
  /** Known numeric quality-point grade, or null for UNKNOWN slots. */
  numericGrade: number | null;
}

export interface GradeCombination {
  /** attemptId → inferred discrete DLSU grade. */
  grades: Record<string, AcademicNumericGrade>;
  /** Exact float GPA of this combination at full precision. */
  exactGpa: number;
  /** |exactGpa − target| (float residual; 0 means the combo reproduces T). */
  residual: number;
  /** Population variance of the inferred grades (tie-breaker: flatter first). */
  variance: number;
}

export interface SolveResult {
  ok: boolean;
  /** Invalid input (empty/non-numeric/out-of-range GPA, no unknowns, …). */
  error?: string;
  targetGpa?: number;
  /** Decimal tolerance derived from the input's precision (see toleranceFor). */
  epsilon?: number;
  /** Σ units over all GPA-bearing courses (known + unknown). */
  totalUnits?: number;
  /** Σ u·g over the known grades only, at full float precision. */
  knownQualityPoints?: number;
  unknownCount?: number;
  /** Best achievable float GPA with every unknown at 4.0 / 0.0. */
  minGpa?: number;
  maxGpa?: number;
  combinations?: GradeCombination[];
}

/* ---------------------------------------------------------------------------
 * Input parsing
 * ------------------------------------------------------------------------- */

/** Decimal places the user actually typed (trailing zeros included, because
 *  "2.980" and "2.98" carry different official precision). */
export function decimalPlaces(raw: string): number {
  const text = raw.trim();
  const dot = text.indexOf('.');
  if (dot === -1) return 0;
  return text.length - dot - 1;
}

/**
 * Float comparison tolerance from the entered precision:
 *  3 dp → 0.0005, 2 dp → 0.005, 1 dp → 0.05, 0 dp → 0.5, ≥4 dp → 0.0005.
 *  (Half of the last significant unit: "matches any combo whose exact float
 *   GPA rounds to the entered value".)
 */
export function toleranceFor(raw: string): number {
  const dp = Math.min(Math.max(decimalPlaces(raw), 1), 3);
  return 0.5 * Math.pow(10, -dp);
}

/** Parses the official Term GPA as a strict float in [0, 4]. */
export function parseTargetGpa(raw: string): number | null {
  const t = parseFloat(raw);
  if (!Number.isFinite(t) || t < 0 || t > 4) return null;
  return t;
}

/* ---------------------------------------------------------------------------
 * Plan-domain adapters (pure — just shape conversions, no math here)
 * ------------------------------------------------------------------------- */

/** A course participates in a term's float TGPA iff it is academic, has
 *  positive units, DLSU-origin, and carries a numeric or UNKNOWN grade.
 *  Mirrors supremeGradeComputer.classify (PENDING/DROPPED/9.9/P/F excluded). */
export function isGpaBearing(course: CourseEntry): boolean {
  return (
    course.isAcademic &&
    course.units > 0 &&
    course.creditOrigin === 'DLSU' &&
    (typeof course.actualGrade === 'number' || course.actualGrade === 'UNKNOWN')
  );
}

export function toSolverCourse(course: CourseEntry): SolverCourse {
  return {
    attemptId: course.attemptId,
    courseCode: course.courseCode,
    units: course.units,
    numericGrade: typeof course.actualGrade === 'number' ? course.actualGrade : null,
  };
}

/* ---------------------------------------------------------------------------
 * Solver core
 * ------------------------------------------------------------------------- */

function populationMean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function populationVariance(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = populationMean(values);
  return values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / values.length;
}

/**
 * Enumerate every assignment of DLSU_GRADE_SCALE to `unknowns` such that the
 * resulting exact float term GPA lies within ε of `target`.
 *
 * @param knowns   GPA-bearing courses with resolved numeric grades.
 * @param unknowns GPA-bearing courses whose grade is missing (UNKNOWN '?').
 * @param target   Official Term GPA as a strict float.
 * @param epsilon  Float tolerance (see toleranceFor).
 */
export function solveGradeCombinations(
  knowns: readonly SolverCourse[],
  unknowns: readonly SolverCourse[],
  target: number,
  epsilon: number,
): GradeCombination[] {
  const knownUnits = knowns.reduce((s, c) => s + c.units, 0);
  const knownQP = knowns.reduce((s, c) => s + c.units * (c.numericGrade ?? 0), 0);
  const unknownUnits = unknowns.reduce((s, c) => s + c.units, 0);
  const totalUnits = knownUnits + unknownUnits;
  if (totalUnits <= 0) return [];

  // Pruning benefits from solving high-unit courses first.
  const vars = [...unknowns].sort((a, b) => b.units - a.units);
  const n = vars.length;

  // Suffix unit sums → fast bound checks at every depth.
  const suffixUnits = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    suffixUnits[i] = (suffixUnits[i + 1] ?? 0) + (vars[i]?.units ?? 0);
  }

  const matches: GradeCombination[] = [];
  const chosen = new Array<AcademicNumericGrade>(n).fill(0);

  const commit = (): void => {
    const q = knownQP + vars.reduce((s, c, i) => s + c.units * (chosen[i] ?? 0), 0);
    const exactGpa = q / totalUnits; // full IEEE-754 precision, no rounding
    const residual = Math.abs(exactGpa - target);
    if (residual <= epsilon) {
      matches.push({
        grades: Object.fromEntries(
          vars.map((c, i) => [c.attemptId, chosen[i] ?? 0]),
        ),
        exactGpa,
        residual,
        variance: populationVariance(chosen.slice()),
      });
    }
  };

  if (n === 1) {
    // Single unknown: exact algebra first — g = (T·U − Q_known)/u — then the
    // scale is scanned so EVERY grade whose float GPA lands within ε returns
    // (the algebraic g is rarely a valid discrete grade itself).
    const c = vars[0]!;
    const exact = (target * totalUnits - knownQP) / c.units;
    const ordered = [...DLSU_GRADE_SCALE].sort(
      (a, b) => Math.abs(a - exact) - Math.abs(b - exact),
    );
    for (const g of ordered) {
      chosen[0] = g;
      commit();
    }
  } else {
    const backtrack = (i: number, qp: number): void => {
      if (matches.length >= MAX_COMBINATIONS) return;
      if (i === n) {
        commit();
        return;
      }
      // Remaining unknowns can add between 0 and 4.0·(suffix units) of
      // quality points → prune branches that cannot reach [T−ε, T+ε].
      const lo = qp / totalUnits;
      const hi = (qp + 4 * (suffixUnits[i] ?? 0)) / totalUnits;
      if (lo > target + epsilon || hi < target - epsilon) return;
      for (const g of DLSU_GRADE_SCALE) {
        chosen[i] = g;
        backtrack(i + 1, qp + (vars[i]?.units ?? 0) * g);
        if (matches.length >= MAX_COMBINATIONS) break;
      }
    };
    backtrack(0, knownQP);
  }

  // Best fits first: smallest float residual, then flattest grade spread,
  // then the more conservative (higher-mean) assignment.
  matches.sort(
    (a, b) =>
      a.residual - b.residual ||
      a.variance - b.variance ||
      populationMean(Object.values(b.grades)) - populationMean(Object.values(a.grades)),
  );
  return matches.slice(0, MAX_COMBINATIONS);
}

/** Convenience: solve straight from a term's course rows + unknown ids. */
export function solveTermGpa(
  courses: readonly CourseEntry[],
  unknownAttemptIds: ReadonlySet<string>,
  rawGpa: string,
): SolveResult {
  const target = parseTargetGpa(rawGpa);
  if (target === null) {
    return {
      ok: false,
      error: 'Enter the official Term GPA as a number between 0.000 and 4.000.',
    };
  }
  const bearing = courses.filter(isGpaBearing);
  const unknowns = bearing.filter((c) => unknownAttemptIds.has(c.attemptId));
  if (unknowns.length === 0) {
    return { ok: false, error: 'Select at least one GPA-bearing course to treat as unknown.' };
  }
  const knowns = bearing.filter((c) => !unknownAttemptIds.has(c.attemptId));

  const totalUnits = bearing.reduce((s, c) => s + c.units, 0);
  const knownQP = knowns.reduce(
    (s, c) => s + c.units * (typeof c.actualGrade === 'number' ? c.actualGrade : 0),
    0,
  );
  const unknownUnits = unknowns.reduce((s, c) => s + c.units, 0);

  const epsilon = toleranceFor(rawGpa);
  const combinations = solveGradeCombinations(
    knowns.map(toSolverCourse),
    unknowns.map(toSolverCourse),
    target,
    epsilon,
  );

  return {
    ok: true,
    targetGpa: target,
    epsilon,
    totalUnits,
    knownQualityPoints: knownQP,
    unknownCount: unknowns.length,
    minGpa: knownQP / totalUnits,
    maxGpa: (knownQP + 4 * unknownUnits) / totalUnits,
    combinations,
  };
}
