/**
 * ============================================================================
 * SMART ADVISOR CONTROLLER (src/controllers/smartAdvisorController.ts)
 * ----------------------------------------------------------------------------
 * The "God UI" intelligence layer — framework-free (zero React imports).
 * Implements the Smart Controller & Predictor spec:
 *
 *  §1 Dual-layer evaluation: ACTUAL snapshot (hard truths only) vs PROJECTED
 *     snapshot (hard truths merged with predictedGrade overlays). Hard truths
 *     are NEVER mutated by any solver or scenario here — only rows with
 *     `isHardTruth === false` receive `predictedGrade` sandboxes.
 *  §3 Severity presets BEST_CASE / AVERAGE / WORST_CASE applied strictly to
 *     untaken academic courses (non-academic & P/F rows become PASS).
 *  §2 Discrete 0.5-step target-CGPA allocator with Registrar-accurate
 *     roundDLSU (4→3 decimal, Sec. 10.6) feasibility checks.
 *  §4 Handbook edge-case advisories: unreachable targets (Sec. 10.6),
 *     hard-truth failure disqualifier (Sec. 12.4.4), 80% residency
 *     (Sec. 12.4.1), Dean's < 2.0 trap (Sec. 11.1.2), < 12u load
 *     (Sec. 11.1.1), 27u cap proximity + retake redemption (Sec. 10.17),
 *     expired 9.9 deferrals (Sec. 10.3.1).
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type { HandbookPolicy } from '../types/registry';
import type {
  CourseEntry,
  GradeValue,
  ScenarioSeverity,
  StudentPlan,
  TermTab,
} from '../types/curriculum';
import {
  computeSupremeGrades,
  roundDLSU,
  type SupremeGradeReport,
} from '../engine/supremeGradeComputer';
import {
  DEANS_LIST_MIN_COURSE_GRADE,
  FULL_TIME_MIN_ACADEMIC_UNITS,
  GPA_ELIGIBLE_GRADES,
  MIN_RESIDENCY_RATIO_FOR_HONORS,
  RETAKE_REDEMPTION_MIN,
  floorToGradeStep,
  snapToGradeStep,
} from '../constants/dlsuConstants';

export type { ScenarioSeverity };

/* ---------------------------------------------------------------------------
 * Dual-layer standing snapshots (§1)
 * ------------------------------------------------------------------------- */

export interface DualStanding {
  /** Snapshot from `isHardTruth` rows only — reality view. */
  actual: SupremeGradeReport;
  /** Snapshot merging hard truths with predicted overlays — canvas view. */
  projected: SupremeGradeReport;
  /** projected.cgpa − actual.cgpa (null when either side has no GPA yet). */
  cgpaDelta: number | null;
  /** Academic units locked as hard truths. */
  lockedUnits: number;
  /** Number of active predicted overlays. */
  predictionCount: number;
}

export function computeDualStanding(
  plan: StudentPlan,
  policy: HandbookPolicy,
  repository: CatalogRepository,
  requiredAcademicUnits: number,
  collegeFailureUnitCap?: number,
): DualStanding {
  const actual = computeSupremeGrades(
    { ...plan, mode: 'ACTUAL' },
    policy,
    repository,
    requiredAcademicUnits,
    collegeFailureUnitCap,
  );
  const projected = computeSupremeGrades(
    { ...plan, mode: 'PREDICTOR' },
    policy,
    repository,
    requiredAcademicUnits,
    collegeFailureUnitCap,
  );
  let lockedUnits = 0;
  let predictionCount = 0;
  for (const term of plan.terms) {
    for (const course of term.courses) {
      if (course.isHardTruth && course.isAcademic) lockedUnits += course.units;
      if (!course.isHardTruth && course.predictedGrade !== null) {
        predictionCount += 1;
      }
    }
  }
  const cgpaDelta =
    actual.cgpa !== null && projected.cgpa !== null
      ? roundDLSU(projected.cgpa - actual.cgpa, policy)
      : null;
  return { actual, projected, cgpaDelta, lockedUnits, predictionCount };
}

/* ---------------------------------------------------------------------------
 * Prediction overlay mutators — hard truths are immutable (§1.1)
 * ------------------------------------------------------------------------- */

function mapUntaken(
  terms: readonly TermTab[],
  visit: (course: CourseEntry) => CourseEntry,
): TermTab[] {
  return terms.map((term) => ({
    ...term,
    courses: term.courses.map((course) =>
      course.isHardTruth ? course : visit(course),
    ),
  }));
}

/** Set (or clear with `null`) one what-if overlay. Hard truths are skipped. */
export function setPrediction(
  terms: readonly TermTab[],
  attemptId: string,
  grade: GradeValue | null,
  source: 'USER_WHAT_IF' | 'SMART_ADVISOR' = 'USER_WHAT_IF',
): TermTab[] {
  return terms.map((term) => ({
    ...term,
    courses: term.courses.map((course) => {
      if (course.attemptId !== attemptId || course.isHardTruth) return course;
      return {
        ...course,
        predictedGrade: grade,
        predictionSource: grade === null ? 'NONE' : source,
      };
    }),
  }));
}

/** Bulk-apply advisor grades (solver plans, scenario presets). */
export function applyPredictions(
  terms: readonly TermTab[],
  gradesByAttempt: Readonly<Record<string, GradeValue>>,
  source: 'USER_WHAT_IF' | 'SMART_ADVISOR' = 'SMART_ADVISOR',
): TermTab[] {
  return terms.map((term) => ({
    ...term,
    courses: term.courses.map((course) => {
      const grade = gradesByAttempt[course.attemptId];
      if (grade === undefined || course.isHardTruth) return course;
      return { ...course, predictedGrade: grade, predictionSource: source };
    }),
  }));
}

/** Reset every what-if overlay back to the actuals. */
export function clearPredictions(terms: readonly TermTab[]): TermTab[] {
  return mapUntaken(terms, (course) =>
    course.predictedGrade === null && course.predictionSource === 'NONE'
      ? course
      : { ...course, predictedGrade: null, predictionSource: 'NONE' },
  );
}

/**
 * Official MLS grades released: lock predicted overlays in as hard truths.
 * Pass an attemptId to promote one row, or omit to promote all predictions.
 */
export function promotePredictedToActual(
  terms: readonly TermTab[],
  attemptId?: string,
): TermTab[] {
  const stamp = new Date().toISOString();
  return terms.map((term) => ({
    ...term,
    courses: term.courses.map((course) => {
      if (course.isHardTruth) return course;
      if (attemptId !== undefined && course.attemptId !== attemptId) return course;
      if (course.predictedGrade === null) return course;
      return {
        ...course,
        actualGrade: course.predictedGrade,
        isHardTruth: true,
        hardTruthRecordedAt: stamp,
        predictedGrade: null,
        predictionSource: 'NONE',
      };
    }),
  }));
}

/* ---------------------------------------------------------------------------
 * Severity scenario presets (§3)
 * ------------------------------------------------------------------------- */

/** Grade assigned to one UNTAKEN course by a severity preset. */
export function scenarioGradeFor(
  course: CourseEntry,
  severity: ScenarioSeverity,
  historicalCgpa: number | null,
): GradeValue {
  if (!course.isAcademic) {
    // Best/Average assume future non-academic requirements are met; the
    // worst-case floor still passes them (a FAIL here would be a trap the
    // advisor flags separately, edge-case 6, not a simulation default).
    return 'PASS';
  }
  if (course.gradingType === 'PASS_FAIL') return 'PASS';
  switch (severity) {
    case 'BEST_CASE':
      return 4.0;
    case 'AVERAGE':
      return historicalCgpa === null
        ? 3.0
        : (Math.max(1.0, snapToGradeStep(historicalCgpa)) as GradeValue);
    case 'WORST_CASE':
      return 1.0; // bare passing floor (Sec. 10.4)
  }
}

export interface ScenarioApplication {
  terms: TermTab[];
  overlays: number;
}

/** Populate predicted grades across ALL untaken courses for one severity. */
export function applyScenario(
  terms: readonly TermTab[],
  severity: ScenarioSeverity,
  historicalCgpa: number | null,
): ScenarioApplication {
  let overlays = 0;
  const next = mapUntaken(terms, (course) => {
    // Keep untouched P/F non-academic rows at PASS too, but skip DROPPED-ish
    // custom rows that already carry a prediction the user hand-tuned last.
    const grade = scenarioGradeFor(course, severity, historicalCgpa);
    overlays += 1;
    return { ...course, predictedGrade: grade, predictionSource: 'SMART_ADVISOR' };
  });
  return { terms: next, overlays };
}

/** CGPA the given severity would project (never commits overlays). */
export function previewScenarioCgpa(
  plan: StudentPlan,
  severity: ScenarioSeverity,
  policy: HandbookPolicy,
  repository: CatalogRepository,
  requiredAcademicUnits: number,
  collegeFailureUnitCap?: number,
): number | null {
  const historical = computeSupremeGrades(
    { ...plan, mode: 'ACTUAL' },
    policy,
    repository,
    requiredAcademicUnits,
    collegeFailureUnitCap,
  );
  const scenario = applyScenario(
    plan.terms,
    severity,
    historical.cgpa,
  );
  const projected = computeSupremeGrades(
    { ...plan, mode: 'PREDICTOR', terms: scenario.terms },
    policy,
    repository,
    requiredAcademicUnits,
    collegeFailureUnitCap,
  );
  return projected.cgpa;
}

/* ---------------------------------------------------------------------------
 * Discrete 0.5-step Target CGPA & Honors solver (§2)
 * ------------------------------------------------------------------------- */

export type SolverScope = 'NEXT_TERM' | 'ALL_REMAINING_TERMS';

export type AdvisoryLevel = 'success' | 'info' | 'warning' | 'critical';

export interface SolverAdvisory {
  level: AdvisoryLevel;
  message: string;
}

export interface SolverGradeShare {
  grade: number;
  courseCount: number;
  units: number;
}

export interface TargetSolverResult {
  target: number;
  scope: SolverScope;
  feasible: boolean;
  /** Continuous average needed on remaining units (informative only). */
  requiredAverage: number | null;
  /** Ceiling if every remaining course earned 4.0 (Sec. 10.6 rounded). */
  maxPossibleCgpa: number | null;
  /** Concrete discrete plan: attemptId → 0.5-step grade. */
  grades: Record<string, number>;
  distribution: SolverGradeShare[];
  /** CGPA after applying `grades` (Registrar-rounded). */
  projectedCgpa: number | null;
  /** Highest Latin tier still reachable at the ceiling. */
  achievableTier: { tier: string; label: string; minCGPA: number } | null;
  advisories: SolverAdvisory[];
}

interface SolverBase {
  honorPoints: number;
  takenUnits: number;
  failedHistory: boolean;
  expiredDeferrals: number;
}

/** Hard-truth numeric academic base (transfer credits excluded, Sec. 10.7). */
function computeSolverBase(plan: StudentPlan): SolverBase {
  let honorPoints = 0;
  let takenUnits = 0;
  let failedHistory = false;
  let expiredDeferrals = 0;
  for (const term of plan.terms) {
    for (const course of term.courses) {
      if (!course.isHardTruth) continue;
      const grade = course.actualGrade;
      if (grade === 0.0 || grade === 'FAIL') failedHistory = true;
      if (grade === '9.9') expiredDeferrals += 1;
      if (
        course.isAcademic &&
        course.creditOrigin === 'DLSU' &&
        typeof grade === 'number'
      ) {
        honorPoints += grade * course.units;
        takenUnits += course.units;
      }
    }
  }
  return { honorPoints, takenUnits, failedHistory, expiredDeferrals };
}

/** Untaken academic numeric rows eligible for the solver, in scope order. */
function futurePool(
  plan: StudentPlan,
  scope: SolverScope,
): Array<{ course: CourseEntry; term: TermTab }> {
  const pool: Array<{ course: CourseEntry; term: TermTab }> = [];
  const terms = [...plan.terms].sort((a, b) => a.order - b.order);
  for (const term of terms) {
    for (const course of term.courses) {
      if (
        !course.isHardTruth &&
        course.isAcademic &&
        course.creditOrigin === 'DLSU' &&
        (course.gradingType === 'NUMERIC_4_0' ||
          course.gradingType === 'NUMERIC_WITH_DEFERRED')
      ) {
        pool.push({ course, term });
      }
    }
  }
  if (scope === 'ALL_REMAINING_TERMS') return pool;
  const firstTermId = pool[0]?.term.termId;
  return pool.filter((p) => p.term.termId === firstTermId);
}

/**
 * Solves a concrete discrete 0.5-step grade distribution that reaches
 * `targetCgpa` (if mathematically possible) without touching hard truths.
 */
export function solveForTargetCGPA(
  plan: StudentPlan,
  policy: HandbookPolicy,
  repository: CatalogRepository,
  targetCgpa: number,
  scope: SolverScope = 'ALL_REMAINING_TERMS',
  requiredAcademicUnits?: number,
  collegeFailureUnitCap?: number,
): TargetSolverResult {
  const base = computeSolverBase(plan);
  const pool = futurePool(plan, scope);
  const futureUnits = pool.reduce((s, p) => s + p.course.units, 0);
  const target = roundDLSU(targetCgpa, policy);

  const advisories: SolverAdvisory[] = [];
  const grades: Record<string, number> = {};
  const distribution: SolverGradeShare[] = [];

  const totalUnits = base.takenUnits + futureUnits;
  const maxPossible =
    futureUnits > 0
      ? roundDLSU((base.honorPoints + 4.0 * futureUnits) / totalUnits, policy)
      : base.takenUnits > 0
        ? roundDLSU(base.honorPoints / base.takenUnits, policy)
        : null;

  const tiers = [...policy.honors.latinHonors.tiers].sort(
    (a, b) => b.minCGPA - a.minCGPA,
  );
  const achievableTier =
    maxPossible === null
      ? null
      : tiers.find((t) => maxPossible >= t.minCGPA) ?? null;

  if (pool.length === 0) {
    advisories.push({
      level: 'info',
      message:
        scope === 'NEXT_TERM'
          ? 'No untaken academic courses in the next term to plan.'
          : 'No untaken academic courses remain — this plan covers graduation.',
    });
    const current =
      base.takenUnits > 0 ? roundDLSU(base.honorPoints / base.takenUnits, policy) : null;
    return {
      target,
      scope,
      feasible: current !== null && current >= target,
      requiredAverage: null,
      maxPossibleCgpa: maxPossible,
      grades,
      distribution,
      projectedCgpa: current,
      achievableTier: achievableTier
        ? { tier: achievableTier.tier, label: achievableTier.label, minCGPA: achievableTier.minCGPA }
        : null,
      advisories,
    };
  }

  // G_req (§2.1): minimum average across remaining units.
  const requiredAverage =
    futureUnits > 0
      ? (target * totalUnits - base.honorPoints) / futureUnits
      : null;

  const projectedWith = (assigned: Record<string, number>): number | null => {
    if (totalUnits === 0) return null;
    let points = base.honorPoints;
    for (const p of pool) points += (assigned[p.course.attemptId] ?? 1.0) * p.course.units;
    return roundDLSU(points / totalUnits, policy);
  };

  const feasible = maxPossible !== null && maxPossible >= target;

  if (!feasible) {
    advisories.push({
      level: 'critical',
      message: `Mathematically unreachable — even 4.0 across all ${futureUnits} remaining academic units caps your CGPA at ${maxPossible?.toFixed(3) ?? '—'}.`,
    });
    if (achievableTier) {
      advisories.push({
        level: 'info',
        message: `Highest honor tier still reachable: ${achievableTier.label} (${achievableTier.minCGPA.toFixed(3)}).`,
      });
    } else {
      advisories.push({
        level: 'warning',
        message: 'No Latin Honors tier remains reachable from the current standing.',
      });
    }
  } else {
    // §2.2 discrete allocator: floor base, then greedy +0.5 step-ups.
    const gBase = Math.max(
      policy.gpa.passingMin,
      floorToGradeStep(requiredAverage ?? policy.gpa.passingMin),
    );
    const assigned: Record<string, number> = {};
    // Higher-unit courses bumped first minimizes the count of top grades.
    const byUnitsDesc = [...pool].sort((a, b) => b.course.units - a.course.units);
    for (const p of pool) assigned[p.course.attemptId] = gBase;

    let guard = 0;
    while ((projectedWith(assigned) ?? 0) < target && guard < 10000) {
      guard += 1;
      const candidate = byUnitsDesc.find(
        (p) => (assigned[p.course.attemptId] ?? 0) < 4.0,
      );
      if (!candidate) break;
      const next = Math.min(
        4.0,
        (assigned[candidate.course.attemptId] ?? 0) + 0.5,
      );
      if (next === assigned[candidate.course.attemptId]) break;
      assigned[candidate.course.attemptId] = next;
    }
    Object.assign(grades, assigned);

    const counts = new Map<number, { courseCount: number; units: number }>();
    for (const p of pool) {
      const g = assigned[p.course.attemptId] ?? gBase;
      const rec = counts.get(g) ?? { courseCount: 0, units: 0 };
      rec.courseCount += 1;
      rec.units += p.course.units;
      counts.set(g, rec);
    }
    for (const [grade, rec] of [...counts.entries()].sort((a, b) => b[0] - a[0])) {
      distribution.push({ grade, ...rec });
    }

    const planText = distribution
      .map((d) => `${d.courseCount} course${d.courseCount === 1 ? '' : 's'} at ${d.grade.toFixed(1)}`)
      .join(', ');
    advisories.push({
      level: 'success',
      message: `Achievable — aim for ${planText} across ${futureUnits} remaining units (past grades untouched).`,
    });

    // Dean's List < 2.0 trap (§4.4) inside the proposed distribution.
    const subMin = GPA_ELIGIBLE_GRADES.filter(
      (g) => g < DEANS_LIST_MIN_COURSE_GRADE,
    );
    if (subMin.length > 0) {
      const affected = pool
        .filter((p) => (grades[p.course.attemptId] ?? 4) < DEANS_LIST_MIN_COURSE_GRADE)
        .map((p) => p.course.courseCode);
      if (affected.length > 0) {
        advisories.push({
          level: 'warning',
          message: `Dean's List warning: ${affected.slice(0, 6).join(', ')}${affected.length > 6 ? ', …' : ''} fall below the ${DEANS_LIST_MIN_COURSE_GRADE.toFixed(1)} course floor (Sec. 11.1.2) — bumping them to 2.0 protects trimestral honors.`,
        });
      }
    }
  }

  // Hard-truth failure disqualifier (§4.2 / Sec. 12.4.4).
  if (base.failedHistory && target >= 3.2) {
    advisories.push({
      level: 'critical',
      message: `CGPA can reach ${target.toFixed(3)}, but a past 0.0/FAIL permanently disqualifies Latin Honors (Sec. 12.4.4). Focus on trimestral Dean's List instead.`,
    });
  }

  // Residency rule (Sec. 12.4.1).
  const residencyProbe = computeSupremeGrades(
    { ...plan, mode: 'PREDICTOR' },
    policy,
    repository,
    requiredAcademicUnits ?? totalUnits,
    collegeFailureUnitCap,
  );
  if (residencyProbe.residencyRatio < MIN_RESIDENCY_RATIO_FOR_HONORS) {
    advisories.push({
      level: 'warning',
      message: `DLSU residency credit ratio is ${(residencyProbe.residencyRatio * 100).toFixed(1)}% — below the 80% honors requirement (Sec. 12.4.1).`,
    });
  }

  // Failure-cap proximity + retake redemption advice (Sec. 10.17.3).
  const retention = residencyProbe.retention;
  if (retention.activeFailedUnits > 0) {
    const remainingRatio =
      requiredAcademicUnits !== undefined && requiredAcademicUnits > 0
        ? Math.max(0, requiredAcademicUnits - residencyProbe.earnedAcademicUnits) /
          requiredAcademicUnits
        : null;
    if (retention.activeFailedUnits >= retention.failureCap) {
      advisories.push({
        level: remainingRatio !== null && remainingRatio <= 0.3 ? 'warning' : 'critical',
        message: `Accumulated failures hit the ${retention.failureCap}-unit cap; the ≤30% remaining-units safety net ${remainingRatio !== null && remainingRatio <= 0.3 ? 'still protects you' : 'is not yet within reach'} (Sec. 10.17.5).`,
      });
    } else if (retention.activeFailedUnits >= retention.failureCap * 0.66) {
      advisories.push({
        level: 'warning',
        message: `${retention.activeFailedUnits}/${retention.failureCap} cap units used — retaking any failed course with ≥ ${RETAKE_REDEMPTION_MIN.toFixed(1)} redeems those units (Sec. 10.17.3).`,
      });
    }
  }

  // Expired 9.9 deferrals (Sec. 10.3.1) — surfaced from the engine.
  if (residencyProbe.expiredDeferredAttemptIds.length > 0) {
    advisories.push({
      level: 'warning',
      message: `${residencyProbe.expiredDeferredAttemptIds.length} deferred (9.9) grade(s) exceeded the one-term window and convert to 0.0 — resolve them in a retake plan (Sec. 10.3.1).`,
    });
  }

  const loadNoteTerms = residencyProbe.terms.filter(
    (t) => t.loadUnits < FULL_TIME_MIN_ACADEMIC_UNITS && t.loadUnits > 0,
  );
  if (loadNoteTerms.length > 0 && feasible) {
    advisories.push({
      level: 'info',
      message: `${loadNoteTerms.length} term(s) fall below the ${FULL_TIME_MIN_ACADEMIC_UNITS}-unit Dean's load floor (Sec. 11.1.1).`,
    });
  }

  return {
    target,
    scope,
    feasible,
    requiredAverage: requiredAverage === null ? null : Math.round(requiredAverage * 1000) / 1000,
    maxPossibleCgpa: maxPossible,
    grades,
    distribution,
    projectedCgpa: Object.keys(grades).length > 0 ? projectedWith(grades) : residencyProbe.cgpa,
    achievableTier: achievableTier
      ? { tier: achievableTier.tier, label: achievableTier.label, minCGPA: achievableTier.minCGPA }
      : null,
    advisories,
  };
}

/* ---------------------------------------------------------------------------
 * HUD readout helpers
 * ------------------------------------------------------------------------- */

export interface HudStandingRow {
  label: string;
  cgpa: number | null;
  latin: string | null;
  retentionStatus: SupremeGradeReport['retention']['status'];
  deansListCount: number;
}

export function standingRowFromReport(
  label: string,
  report: SupremeGradeReport,
): HudStandingRow {
  return {
    label,
    cgpa: report.cgpa,
    latin: report.latinHonors.eligible ? report.latinHonors.label : null,
    retentionStatus: report.retention.status,
    deansListCount: report.deansListTerms.length,
  };
}
