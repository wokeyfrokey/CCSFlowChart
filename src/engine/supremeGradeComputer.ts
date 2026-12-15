/**
 * ============================================================================
 * SUPREME GRADE COMPUTER (src/engine/supremeGradeComputer.ts)
 * ----------------------------------------------------------------------------
 * MODEL-ONLY module. ZERO React imports. Pure functions over (plan, policy,
 * repository). Implements the DLSU Student Handbook 2021–2025 rules:
 *
 *  - Unit-weighted TGPA / CGPA with 4→3 decimal rounding (Sec. 10.6).
 *  - ACTUAL vs PREDICTOR mode via effective-grade resolution (hard truths are
 *    immutable; what-if overlays only touch planned rows).
 *  - Non-academic ( ) units, 9.9 Deferred, P/F, DROPPED, PENDING excluded from
 *    GPA math (Sec. 10.3–10.5); academic PASS/FAIL units count toward the
 *    Dean's 12-unit load but not the GPA denominator (Sec. 11.5).
 *  - CCS 27-unit failure cap, 2.5+ retake redemption (forgives cap units,
 *    keeps the 0.0 in CGPA — Sec. 10.17.3), and the 30% remaining-units
 *    safety net (Sec. 10.17.5).
 *  - Sec. 2.5.2 shiftee courses: counted in CGPA, excluded from the cap.
 *  - Sec. 10.7–10.8 transfer/cross-enrolled: excluded from GPA, counted in
 *    earned units, tracked in the Sec. 12.4.1 residency ratio.
 *  - Dean's List (Sec. 11), University Honors (Sec. 11.4), Jose Rizal Honor
 *    Society streak (Sec. 11.3/12.3), Latin Honors + Honorable Mention
 *    (Sec. 12.4), prerequisite / co-requisite / CBL-integrity checks.
 * ============================================================================
 */

import {
  type CourseEntry,
  type DashboardMode,
  type GradeValue,
  type StudentPlan,
  type TermTab,
  resolveEffectiveGrade,
} from '../types/curriculum';
import type { CatalogRepository } from '../models/CatalogRepository';
import type { HandbookPolicy } from '../types/registry';

/* ---------------------------------------------------------------------------
 * Numeric core
 * ------------------------------------------------------------------------- */

/** Handbook Sec. 10.6: carry 4 decimals internally, display 3. */
export function roundDLSU(value: number, policy: HandbookPolicy): number {
  const p4 = Math.pow(10, policy.gpa.intermediateDecimals);
  const p3 = Math.pow(10, policy.gpa.finalDecimals);
  return Math.round(Math.round(value * p4) / p4 * p3) / p3;
}

/** Weighted GPA over (grade, units) pairs; null when the denominator is 0. */
export function weightedGpa(
  graded: ReadonlyArray<{ grade: number; units: number }>,
  policy: HandbookPolicy,
): number | null {
  const units = graded.reduce((s, g) => s + g.units, 0);
  if (units <= 0) return null;
  const points = graded.reduce((s, g) => s + g.grade * g.units, 0);
  return roundDLSU(points / units, policy);
}

/** Numeric grade only — every non-numeric mark (9.9/P/F/W/PENDING) is null. */
export function numericGrade(grade: GradeValue): number | null {
  return typeof grade === 'number' ? grade : null;
}

/* ---------------------------------------------------------------------------
 * Result contracts
 * ------------------------------------------------------------------------- */

export type DeansListTier = 'FIRST_HONORS' | 'SECOND_HONORS' | 'NONE';

export interface TermGradeResult {
  termId: string;
  label: string;
  order: number;
  isComplete: boolean;
  /** Academic numeric units inside the TGPA denominator (DLSU-origin only). */
  gpaUnits: number;
  /** All academic units taken (incl. academic pass/fail) for the 12-unit rule. */
  loadUnits: number;
  nonAcademicUnits: number;
  tgpa: number | null;
  deansList: DeansListTier;
  disqualifiers: string[];
}

export interface RetentionResult {
  /** Failed academic units counting toward the college cap (after redemption). */
  activeFailedUnits: number;
  /** Units forgiven by 2.5+ retakes (Sec. 10.17.3) — still 0.0 in CGPA. */
  forgivenFailedUnits: number;
  /** Shifted-out failed units (Sec. 2.5.2) — CGPA yes, cap no. */
  shiftedOutFailedUnits: number;
  failureCap: number;
  /** 30%-of-curriculum remaining-units exemption threshold (Sec. 10.17.5). */
  exemptionThresholdUnits: number;
  status: 'GOOD_STANDING' | 'AT_RISK' | 'EXCEEDS_CAP_EXEMPT' | 'DISQUALIFIED';
}

export interface RequisiteViolation {
  attemptId: string;
  courseCode: string;
  kind: 'MISSING_HARD_PREREQ' | 'MISSING_SOFT_PREREQ' | 'CO_REQ_NOT_SAME_TERM' | 'CBL_SPLIT';
  detail: string;
}

export interface LatinHonorsResult {
  tier: string | null;
  label: string | null;
  eligible: boolean;
  blockers: string[];
}

export interface SupremeGradeReport {
  mode: DashboardMode;
  terms: TermGradeResult[];
  /** Sec. 10.5 CGPA: DLSU-origin academic numeric attempts only. */
  cgpa: number | null;
  /** Academic units with passing grades counted toward the degree. */
  earnedAcademicUnits: number;
  /** Sec. 12.4.1 DLSU-credited units / total earned units (residency). */
  residencyRatio: number;
  anyFailureInHistory: boolean;
  retention: RetentionResult;
  deansListTerms: string[];
  universityHonors: { termIds: string[] };
  joseRizalHonorSociety: {
    currentFirstDLStreak: number;
    isCandidate: boolean;
    isFullMember: boolean;
  };
  latinHonors: LatinHonorsResult;
  expiredDeferredAttemptIds: string[];
  requisiteViolations: RequisiteViolation[];
}

/* ---------------------------------------------------------------------------
 * Attempt classification helpers
 * ------------------------------------------------------------------------- */

interface ClassifiedAttempt {
  entry: CourseEntry;
  term: TermTab;
  grade: GradeValue;
  numeric: number | null;
  /** Counts in TGPA/CGPA: DLSU origin + academic + numeric + not dropped. */
  inGpa: boolean;
  /** Academic units toward the Dean's load (incl. PASS/FAIL academics). */
  inLoad: boolean;
  isFailure: boolean;
}

function classify(
  entry: CourseEntry,
  term: TermTab,
  mode: DashboardMode,
  policy: HandbookPolicy,
): ClassifiedAttempt {
  const grade = resolveEffectiveGrade(entry, mode);
  const numeric = numericGrade(grade);
  const droppedOrPending = grade === 'DROPPED' || grade === 'PENDING';
  const inGpa =
    entry.creditOrigin === 'DLSU' && entry.isAcademic && numeric !== null && !droppedOrPending;
  const isAcademicPassFail =
    entry.isAcademic && (grade === 'PASS' || grade === 'FAIL') && numeric === null;
  const inLoad =
    entry.isAcademic &&
    entry.creditOrigin === 'DLSU' &&
    !droppedOrPending &&
    (numeric !== null || (isAcademicPassFail && policy.honors.deansList.academicPassFailCountsTowardLoad));
  const isFailure =
    entry.isAcademic && (grade === 0.0 || grade === 'FAIL');
  return { entry, term, grade, numeric, inGpa, inLoad, isFailure };
}

/* ---------------------------------------------------------------------------
 * Main pipeline
 * ------------------------------------------------------------------------- */

export function computeSupremeGrades(
  plan: StudentPlan,
  policy: HandbookPolicy,
  repository: CatalogRepository,
  requiredAcademicUnits: number,
  collegeFailureUnitCap?: number,
): SupremeGradeReport {
  const orderedTerms = [...plan.terms].sort((a, b) => a.order - b.order);

  const all: ClassifiedAttempt[] = orderedTerms.flatMap((term) =>
    term.courses.map((entry) => classify(entry, term, plan.mode, policy)),
  );

  /* ---- Last term carrying any hard truth (for deferred-expiry age) ------- */
  const lastTruthOrder = orderedTerms
    .filter((t) => t.courses.some((c) => c.isHardTruth))
    .reduce((max, t) => Math.max(max, t.order), 0);

  /* ---- 9.9 deferral expiry (Sec. 10.3.1): unresolved after N terms ------ */
  const expiredDeferred = all.filter(
    (a) =>
      a.entry.isHardTruth &&
      a.grade === '9.9' &&
      lastTruthOrder - a.term.order > policy.gpa.deferredExpiryTerms,
  );
  const expiredIds = new Set(expiredDeferred.map((a) => a.entry.attemptId));

  /* ---- Per-term TGPA + Dean's List ------------------------------------- */
  const termResults: TermGradeResult[] = orderedTerms.map((term) => {
    const attempts = all.filter((a) => a.term.termId === term.termId);
    const gpaPairs: Array<{ grade: number; units: number }> = [];
    let gpaUnits = 0;
    let loadUnits = 0;
    let nonAcademicUnits = 0;
    const disqualifiers: string[] = [];

    for (const a of attempts) {
      if (!a.entry.isAcademic) {
        if (a.entry.creditOrigin === 'DLSU') nonAcademicUnits += a.entry.units;
        if (a.grade === 'FAIL' || a.grade === 0.0) {
          if (policy.honors.deansList.nonAcademicFailDisqualifies) {
            disqualifiers.push(`Non-academic FAIL in ${a.entry.courseCode} (Sec. 11.1.3)`);
          }
        }
        continue;
      }
      if (a.inLoad && a.entry.creditOrigin === 'DLSU') loadUnits += a.entry.units;
      if (a.inGpa) {
        const grade = a.grade as number;
        gpaPairs.push({ grade, units: a.entry.units });
        gpaUnits += a.entry.units;
        if (grade < policy.honors.deansList.minCourseGrade) {
          disqualifiers.push(
            `Grade ${grade.toFixed(1)} < ${policy.honors.deansList.minCourseGrade.toFixed(1)} in ${a.entry.courseCode}`,
          );
        }
      }
      if (a.grade === 'FAIL') {
        disqualifiers.push(`Academic FAIL in ${a.entry.courseCode}`);
      }
      if (expiredIds.has(a.entry.attemptId)) {
        disqualifiers.push(`Expired 9.9 deferral in ${a.entry.courseCode}`);
      }
    }

    const tgpa = weightedGpa(gpaPairs, policy);
    const dl = policy.honors.deansList;
    const isComplete = attempts.some((a) => a.entry.isHardTruth);
    let deansList: DeansListTier = 'NONE';
    if (isComplete && disqualifiers.length === 0 && tgpa !== null && loadUnits >= dl.minAcademicLoadUnits) {
      if (tgpa >= dl.firstHonorsMinTGPA) deansList = 'FIRST_HONORS';
      else if (tgpa >= dl.secondHonorsMinTGPA) deansList = 'SECOND_HONORS';
    }
    if (isComplete && loadUnits < dl.minAcademicLoadUnits && disqualifiers.length === 0 && tgpa !== null && tgpa >= dl.secondHonorsMinTGPA) {
      disqualifiers.push(`Under-loaded: ${loadUnits} < ${dl.minAcademicLoadUnits} units (Sec. 11.5)`);
    }

    return {
      termId: term.termId,
      label: term.label,
      order: term.order,
      isComplete,
      gpaUnits,
      loadUnits,
      nonAcademicUnits,
      tgpa,
      deansList,
      disqualifiers,
    };
  });

  /* ---- CGPA (all DLSU academic numeric incl. shifted-out) -------------- */
  const gpaAttempts = all.filter((a) => a.inGpa);
  const cgpa = weightedGpa(
    gpaAttempts.map((a) => ({ grade: a.grade as number, units: a.entry.units })),
    policy,
  );

  /* ---- Earned units + residency (Sec. 10.7–10.8, 12.4.1) --------------- */
  const passing = (a: ClassifiedAttempt): boolean =>
    (a.numeric !== null && a.numeric >= policy.gpa.passingMin) || a.grade === 'PASS';
  const dlsuEarned = all
    .filter((a) => a.entry.isAcademic && passing(a) && a.entry.creditOrigin === 'DLSU')
    .reduce((s, a) => s + a.entry.units, 0);
  const transferEarned = all
    .filter((a) => a.entry.isAcademic && passing(a) && a.entry.creditOrigin !== 'DLSU')
    .reduce((s, a) => s + a.entry.units, 0);
  const earnedAcademicUnits = dlsuEarned + transferEarned;
  const residencyDenom = earnedAcademicUnits;
  const residencyRatio = residencyDenom > 0 ? dlsuEarned / residencyDenom : 1;

  /* ---- Retention: failure cap + 2.5+ redemption (Sec. 10.17) ----------- */
  const failures = all.filter((a) => a.isFailure);
  const isCapCountable = (a: ClassifiedAttempt): boolean =>
    a.isFailure &&
    a.entry.creditOrigin === 'DLSU' &&
    !a.entry.isShiftedOutCourse &&
    a.entry.countsTowardCurrentCurriculum;

  /** Best later effective grade for the same courseCode (retake chain). */
  const laterBestGrade = (a: ClassifiedAttempt): number | null => {
    let best: number | null = null;
    for (const b of all) {
      if (b === a) continue;
      if (!repository.matches(b.entry.courseCode, a.entry.courseCode)) continue;
      if (b.term.order < a.term.order) continue;
      const n = b.numeric;
      if (n !== null && (best === null || n > best)) best = n;
    }
    return best;
  };

  let activeFailedUnits = 0;
  let forgivenFailedUnits = 0;
  const shiftedOutFailedUnits = all
    .filter((a) => a.isFailure && a.entry.isShiftedOutCourse)
    .reduce((s, a) => s + a.entry.units, 0);

  for (const a of failures) {
    if (!isCapCountable(a)) continue;
    const redemption = laterBestGrade(a);
    if (redemption !== null && redemption >= policy.retention.retakeRedemptionMinGrade) {
      forgivenFailedUnits += a.entry.units;
    } else {
      activeFailedUnits += a.entry.units;
    }
  }

  const cap =
    collegeFailureUnitCap ??
    policy.retention.defaultFailureCaps['CCS'] ??
    policy.retention.defaultFailureCaps['DEFAULT'] ??
    24;
  const exemptionThresholdUnits = policy.retention.remainingUnitsExemptionRatio * requiredAcademicUnits;
  const exceedsCap = policy.retention.capInclusiveThreshold
    ? activeFailedUnits >= cap
    : activeFailedUnits > cap;

  let status: RetentionResult['status'] = 'GOOD_STANDING';
  if (exceedsCap) {
    status = activeFailedUnits <= exemptionThresholdUnits ? 'EXCEEDS_CAP_EXEMPT' : 'DISQUALIFIED';
  } else if (activeFailedUnits > 0) {
    status = 'AT_RISK';
  }
  const retention: RetentionResult = {
    activeFailedUnits,
    forgivenFailedUnits,
    shiftedOutFailedUnits,
    failureCap: cap,
    exemptionThresholdUnits,
    status,
  };

  /* ---- University Honors (Sec. 11.4) ----------------------------------- */
  const completedTerms = termResults.filter((t) => t.isComplete);
  const minHistGrade = policy.honors.universityHonors.minHistoricalCourseGrade;
  const universityHonorsTermIds = completedTerms
    .filter((t) => {
      if (completedTerms.length < policy.honors.universityHonors.minCompletedTerms) return false;
      if (t.tgpa === null || t.tgpa < policy.honors.universityHonors.minTGPA) return false;
      if (cgpa === null || cgpa < policy.honors.universityHonors.minCGPA) return false;
      const termAttempts = all.filter((a) => a.term.termId === t.termId);
      if (termAttempts.some((a) => a.numeric !== null && a.numeric < minHistGrade)) return false;
      if (all.some((a) => a.entry.isHardTruth && a.numeric !== null && a.numeric < minHistGrade)) return false;
      return true;
    })
    .map((t) => t.termId);

  /* ---- Jose Rizal Honor Society streak (Sec. 11.3 / 12.3) -------------- */
  const streakTerms = completedTerms.filter(
    (t) => !(policy.honors.joseRizalHonorSociety.excludeLOATermsFromStreak &&
      (orderedTerms.find((o) => o.termId === t.termId)?.isLOA ?? false)),
  );
  let currentStreak = 0;
  for (let i = streakTerms.length - 1; i >= 0; i--) {
    if (streakTerms[i]?.deansList === 'FIRST_HONORS') currentStreak++;
    else break;
  }
  const isCandidate = currentStreak >= policy.honors.joseRizalHonorSociety.candidateConsecutiveFirstDL;
  const isFullMember =
    isCandidate &&
    (!policy.honors.joseRizalHonorSociety.fullMemberAllTermsFirstDL ||
      streakTerms.every((t) => t.deansList === 'FIRST_HONORS'));

  /* ---- Latin Honors (Sec. 12.4) ---------------------------------------- */
  const zeroFail = policy.honors.latinHonors.zeroFailureRequirement;
  const anyFailureInHistory = all.some(
    (a) => a.entry.isHardTruth && (a.numeric === 0 || a.grade === 'FAIL'),
  );
  const anyNonAcademicFail = policy.honors.latinHonors.nonAcademicFailDisqualifies &&
    all.some((a) => a.entry.isHardTruth && !a.entry.isAcademic && (a.grade === 'FAIL' || a.grade === 0.0));
  const blockers: string[] = [];
  if (zeroFail && anyFailureInHistory) blockers.push('Failing grade on record (Sec. 12.4.4)');
  if (anyNonAcademicFail) blockers.push('Non-academic FAIL on record (Sec. 10.19)');
  if (residencyRatio < policy.honors.latinHonors.minResidencyRatio) {
    blockers.push(
      `Residency ${(residencyRatio * 100).toFixed(1)}% < ${(policy.honors.latinHonors.minResidencyRatio * 100).toFixed(0)}% (Sec. 12.4.1)`,
    );
  }
  let tier: string | null = null;
  let label: string | null = null;
  const tiers = [...policy.honors.latinHonors.tiers].sort((a, b) => b.minCGPA - a.minCGPA);
  if (cgpa !== null && blockers.length === 0) {
    for (const t of tiers) {
      if (cgpa >= t.minCGPA) {
        tier = t.tier;
        label = t.label;
        break;
      }
    }
  }
  const latinHonors: LatinHonorsResult = {
    tier,
    label,
    eligible: tier !== null,
    blockers,
  };

  /* ---- Requisite / co-requisite / CBL integrity ------------------------ */
  const requisiteViolations = evaluateRequisites(plan, orderedTerms, repository);

  return {
    mode: plan.mode,
    terms: termResults,
    cgpa,
    earnedAcademicUnits,
    residencyRatio: Math.round(residencyRatio * 10000) / 10000,
    anyFailureInHistory,
    retention,
    deansListTerms: termResults.filter((t) => t.deansList !== 'NONE').map((t) => t.termId),
    universityHonors: { termIds: universityHonorsTermIds },
    joseRizalHonorSociety: {
      currentFirstDLStreak: currentStreak,
      isCandidate,
      isFullMember,
    },
    latinHonors,
    expiredDeferredAttemptIds: [...expiredIds],
    requisiteViolations,
  };
}

/* ---------------------------------------------------------------------------
 * Requisite evaluation (Sec. 10.10 CBL, prereq/co-req blocking)
 * ------------------------------------------------------------------------- */

export function evaluateRequisites(
  _plan: StudentPlan,
  orderedTerms: readonly TermTab[],
  repository: CatalogRepository,
): RequisiteViolation[] {
  const violations: RequisiteViolation[] = [];

  /** termOrder -> set of canonical codes attempted/enrolled that term */
  const enrolledByOrder = new Map<number, Set<string>>();
  /** canonical code -> best truth status: 'passed' | 'attempted' | absent */
  const satisfaction = new Map<string, 'PASSED' | 'ATTEMPTED'>();

  for (const term of orderedTerms) {
    const enrolled = new Set<string>();
    for (const c of term.courses) {
      const canonical = repository.canonicalize(c.courseCode) ?? c.courseCode.toUpperCase();
      enrolled.add(canonical);
    }
    enrolledByOrder.set(term.order, enrolled);

    for (const c of term.courses) {
      const def = repository.find(c.courseCode);
      if (!def) continue;
      const canonical = def.code.toUpperCase();

      for (const hard of def.requisites.hard) {
        const hardDef = repository.find(hard);
        const key = hardDef ? hardDef.code.toUpperCase() : hard.toUpperCase();
        const status = satisfaction.get(key);
        if (status !== 'PASSED' && key !== canonical) {
          violations.push({
            attemptId: c.attemptId,
            courseCode: c.courseCode,
            kind: 'MISSING_HARD_PREREQ',
            detail: `Hard prerequisite ${hard} not passed before this term`,
          });
        }
      }
      for (const soft of def.requisites.soft) {
        const softDef = repository.find(soft);
        const key = softDef ? softDef.code.toUpperCase() : soft.toUpperCase();
        if (!satisfaction.has(key) && key !== canonical) {
          violations.push({
            attemptId: c.attemptId,
            courseCode: c.courseCode,
            kind: 'MISSING_SOFT_PREREQ',
            detail: `Soft prerequisite ${soft} never attempted before this term`,
          });
        }
      }
      for (const co of def.requisites.co) {
        const coDef = repository.find(co);
        const key = coDef ? coDef.code.toUpperCase() : co.toUpperCase();
        const sameTermCo = [...enrolled].some((e) => {
          const eDef = repository.find(e);
          return (eDef ? eDef.code.toUpperCase() : e) === key;
        });
        const satisfiedEarlier = satisfaction.get(key) === 'PASSED';
        if (!sameTermCo && !satisfiedEarlier) {
          violations.push({
            attemptId: c.attemptId,
            courseCode: c.courseCode,
            kind: 'CO_REQ_NOT_SAME_TERM',
            detail: `Co-requisite ${co} not scheduled in the same term`,
          });
        }
      }
      // CBL grouping integrity: members of a cblGroup must share the term.
      if (def.cblGroup) {
        for (const other of repository.all()) {
          if (other.cblGroup !== def.cblGroup || other.code === canonical) continue;
          const otherKey = other.code.toUpperCase();
          const sameTerm = enrolled.has(otherKey);
          const takenEarlier = satisfaction.get(otherKey) === 'PASSED';
          if (!sameTerm && !takenEarlier) {
            violations.push({
              attemptId: c.attemptId,
              courseCode: c.courseCode,
              kind: 'CBL_SPLIT',
              detail: `CBL group ${def.cblGroup} split across terms (missing ${other.code})`,
            });
          }
        }
      }
      void enrolledByOrder;
    }

    // After processing the term, record satisfaction from its actual grades.
    for (const c of term.courses) {
      const def = repository.find(c.courseCode);
      const key = def ? def.code.toUpperCase() : c.courseCode.toUpperCase();
      if (!c.isHardTruth) continue;
      const passed =
        (typeof c.actualGrade === 'number' && c.actualGrade >= 1.0) || c.actualGrade === 'PASS';
      const prev = satisfaction.get(key);
      if (passed || prev === undefined) {
        satisfaction.set(key, passed ? 'PASSED' : 'ATTEMPTED');
      } else if (c.actualGrade !== 'DROPPED' && c.actualGrade !== 'PENDING') {
        satisfaction.set(key, 'ATTEMPTED');
      }
    }
  }

  // De-duplicate: a code may be flagged from several courses.
  const seen = new Set<string>();
  return violations.filter((v) => {
    const k = `${v.attemptId}:${v.kind}:${v.detail}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ---------------------------------------------------------------------------
 * Small factories for building test / demo plans without the UI (M2 wires
 * these into the controller layer).
 * ------------------------------------------------------------------------- */

let attemptCounter = 0;

export function makeAttempt(
  base: Pick<CourseEntry, 'courseCode' | 'units'> & Partial<CourseEntry>,
  grade: GradeValue,
): CourseEntry {
  attemptCounter += 1;
  const isHardTruth = grade !== 'PENDING';
  return {
    attemptId: base.attemptId ?? `attempt-${attemptCounter}`,
    courseCode: base.courseCode,
    courseCodeAliases: base.courseCodeAliases ?? [],
    title: base.title ?? base.courseCode,
    units: base.units,
    isAcademic: base.isAcademic ?? true,
    category: base.category ?? 'MAJOR_CORE',
    gradingType: base.gradingType ?? 'NUMERIC_4_0',
    ...(base.cblGroup !== undefined ? { cblGroup: base.cblGroup } : {}),
    hardPrereqs: base.hardPrereqs ?? [],
    softPrereqs: base.softPrereqs ?? [],
    coReqs: base.coReqs ?? [],
    actualGrade: grade,
    isHardTruth,
    ...(base.hardTruthRecordedAt !== undefined ? { hardTruthRecordedAt: base.hardTruthRecordedAt } : {}),
    predictedGrade: base.predictedGrade ?? null,
    predictionSource: base.predictionSource ?? 'NONE',
    isShiftedOutCourse: base.isShiftedOutCourse ?? false,
    countsTowardCurrentCurriculum: base.countsTowardCurrentCurriculum ?? true,
    creditOrigin: base.creditOrigin ?? 'DLSU',
    isCrossEnrolledOrTransfer: base.isCrossEnrolledOrTransfer ?? false,
  };
}

export function makeTerm(order: number, courses: CourseEntry[]): TermTab {
  return {
    termId: `t${order}`,
    label: `Term ${order}`,
    order,
    isLOA: false,
    courses,
  };
}
