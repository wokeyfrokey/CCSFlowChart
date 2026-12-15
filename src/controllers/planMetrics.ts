/**
 * ============================================================================
 * DASHBOARD TELEMETRY (src/controllers/planMetrics.ts) — Controller layer
 * ----------------------------------------------------------------------------
 * Pure derived metrics for the presentational layer: unit progress (academic,
 * non-academic, optional Minor), zero-unit milestones, failure-cap meter,
 * honors eligibility pills, and per-term standing cards. Views never perform
 * GPA/unit math in JSX — they render these pre-computed values.
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type { HandbookPolicy } from '../types/registry';
import {
  resolveEffectiveGrade,
  type CourseEntry,
  type CreditOrigin,
  type StudentPlan,
  type TermTab,
} from '../types/curriculum';
import type {
  DeansListTier,
  RetentionResult,
  SupremeGradeReport,
} from '../engine/supremeGradeComputer';

export interface DashboardSetup {
  /** Curriculum academic-unit target (editable for shiftees / custom plans). */
  targetAcademicUnits: number;
  /** Non-academic parenthesized-unit target (NSTP + LCL, etc.). */
  targetNonAcademicUnits: number;
  /** Optional Minor track toggle (+ minorUnits). */
  includeMinor: boolean;
  minorUnits: number;
  /** Default credit origin pre-selected for newly added courses. */
  defaultCreditOrigin: CreditOrigin;
}

export type HonorsPillStatus =
  | 'ELIGIBLE'
  | 'BLOCKED'
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'INFO';

export interface HonorsPill {
  id: string;
  label: string;
  status: HonorsPillStatus;
  detail: string;
}

export interface TermStandingSummary {
  termId: string;
  label: string;
  order: number;
  isLOA: boolean;
  isComplete: boolean;
  tgpa: number | null;
  /** All scheduled/graded academic units in the term (incl. P/F load). */
  academicUnits: number;
  /** All scheduled/graded non-academic ( ) units in the term. */
  nonAcademicUnits: number;
  gpaUnits: number;
  loadUnits: number;
  deansList: DeansListTier;
  disqualifiers: string[];
  standingLabel: string;
}

export interface DashboardMetrics {
  setup: DashboardSetup;
  /** Base academic quota (without the optional minor extension). */
  baseAcademicTarget: number;
  /** Effective academic quota including the optional minor when enabled. */
  targetAcademicUnits: number;
  targetNonAcademicUnits: number;
  minorTargetUnits: number;
  earnedAcademicUnits: number;
  earnedNonAcademicUnits: number;
  earnedMinorUnits: number;
  zeroUnitCompleted: number;
  zeroUnitPlanned: number;
  cgpa: number | null;
  remainingAcademicUnits: number;
  remainingUnitsExempt: boolean;
  failureCapPercent: number;
  retention: RetentionResult;
  honorsPills: HonorsPill[];
  terms: TermStandingSummary[];
  deansListCount: number;
  completedTermCount: number;
}

function isPassingGrade(entry: CourseEntry, plan: StudentPlan, policy: HandbookPolicy): boolean {
  const grade = resolveEffectiveGrade(entry, plan.mode);
  if (typeof grade === 'number') return grade >= policy.gpa.passingMin;
  return grade === 'PASS';
}

function termUnitTotals(term: TermTab, plan: StudentPlan): {
  academicUnits: number;
  nonAcademicUnits: number;
} {
  let academicUnits = 0;
  let nonAcademicUnits = 0;
  for (const entry of term.courses) {
    const grade = resolveEffectiveGrade(entry, plan.mode);
    if (grade === 'DROPPED') continue;
    if (entry.isAcademic) academicUnits += entry.units;
    else nonAcademicUnits += entry.units;
  }
  return { academicUnits, nonAcademicUnits };
}

/** Computes all presentational telemetry from the engine report + plan. */
export function computeDashboardMetrics(
  plan: StudentPlan,
  report: SupremeGradeReport,
  policy: HandbookPolicy,
  _repository: CatalogRepository,
  setup: DashboardSetup,
): DashboardMetrics {
  const baseAcademicTarget = Math.max(0, setup.targetAcademicUnits);
  const minorTargetUnits = setup.includeMinor ? Math.max(0, setup.minorUnits) : 0;
  const targetAcademicUnits = baseAcademicTarget + minorTargetUnits;
  const targetNonAcademicUnits = Math.max(0, setup.targetNonAcademicUnits);

  let earnedNonAcademicUnits = 0;
  let earnedMinorUnits = 0;
  let zeroUnitCompleted = 0;
  let zeroUnitPlanned = 0;

  for (const term of plan.terms) {
    for (const entry of term.courses) {
      const grade = resolveEffectiveGrade(entry, plan.mode);
      if (grade === 'DROPPED') continue;
      const passing = isPassingGrade(entry, plan, policy);
      if (!entry.isAcademic) {
        if (entry.units === 0) {
          zeroUnitPlanned += 1;
          if (passing) zeroUnitCompleted += 1;
        } else if (passing) {
          earnedNonAcademicUnits += entry.units;
        }
      }
      if (entry.isAcademic && entry.category === 'MINOR_ELECTIVE' && passing) {
        earnedMinorUnits += entry.units;
      }
    }
  }

  const remainingAcademicUnits = Math.max(
    targetAcademicUnits - report.earnedAcademicUnits,
    0,
  );
  const remainingUnitsExempt =
    remainingAcademicUnits <= report.retention.exemptionThresholdUnits;
  const failureCapPercent =
    report.retention.failureCap > 0
      ? Math.min(
          100,
          Math.round(
            (report.retention.activeFailedUnits / report.retention.failureCap) * 1000,
          ) / 10,
        )
      : 0;

  const termResultById = new Map(report.terms.map((t) => [t.termId, t]));
  const orderedTerms = [...plan.terms].sort((a, b) => a.order - b.order);
  const minLoad = policy.honors.deansList.minAcademicLoadUnits;

  const terms: TermStandingSummary[] = orderedTerms.map((term) => {
    const result = termResultById.get(term.termId);
    const totals = termUnitTotals(term, plan);
    const tgpa = result?.tgpa ?? null;
    const loadUnits = result?.loadUnits ?? 0;
    const gpaUnits = result?.gpaUnits ?? 0;
    const isComplete = result?.isComplete ?? false;
    const deansList: DeansListTier = result?.deansList ?? 'NONE';
    const disqualifiers = [...(result?.disqualifiers ?? [])];
    if (
      isComplete &&
      loadUnits < minLoad &&
      !disqualifiers.some((d) => d.toLowerCase().includes('under-loaded'))
    ) {
      disqualifiers.push(
        `Under-loaded: ${loadUnits} < ${minLoad} academic units (Sec. 11.5)`,
      );
    }

    let standingLabel: string;
    if (term.isLOA) {
      standingLabel = 'Leave of Absence';
    } else if (!isComplete) {
      standingLabel = disqualifiers.length > 0 ? disqualifiers[0]! : 'Pending grades';
    } else if (deansList === 'FIRST_HONORS') {
      standingLabel = "Dean's First Honors";
    } else if (deansList === 'SECOND_HONORS') {
      standingLabel = "Dean's Second Honors";
    } else if (disqualifiers.length > 0) {
      standingLabel = disqualifiers[0]!;
    } else {
      standingLabel = "No Dean's List";
    }

    return {
      termId: term.termId,
      label: term.label,
      order: term.order,
      isLOA: term.isLOA,
      isComplete,
      tgpa,
      academicUnits: totals.academicUnits,
      nonAcademicUnits: totals.nonAcademicUnits,
      gpaUnits,
      loadUnits,
      deansList,
      disqualifiers,
      standingLabel,
    };
  });

  const completedTermCount = terms.filter((t) => t.isComplete).length;
  const deansListCount = report.deansListTerms.length;

  const honorsPills: HonorsPill[] = [];

  // Latin Honors projection
  let latinStatus: HonorsPillStatus = report.latinHonors.eligible
    ? 'ELIGIBLE'
    : report.cgpa === null
      ? 'PENDING'
      : 'BLOCKED';
  let latinDetail = report.latinHonors.eligible
    ? report.latinHonors.label ?? 'Eligible'
    : report.cgpa === null
      ? 'Waiting for graded academic units'
      : report.latinHonors.blockers[0] ?? 'Below Latin Honors CGPA threshold';
  if (report.latinHonors.blockers.length > 0) {
    latinStatus = 'BLOCKED';
    latinDetail = report.latinHonors.blockers.join('; ');
  }
  honorsPills.push({
    id: 'latin-honors',
    label: `Latin Honors: ${report.latinHonors.label ?? 'None yet'}`,
    status: latinStatus,
    detail: latinDetail,
  });

  // University Honors
  const uhPolicy = policy.honors.universityHonors;
  const uhCount = report.universityHonors.termIds.length;
  if (completedTermCount < uhPolicy.minCompletedTerms) {
    honorsPills.push({
      id: 'university-honors',
      label: 'University Honors: Pending',
      status: 'PENDING',
      detail: `Requires ${uhPolicy.minCompletedTerms} completed terms (${completedTermCount} so far)`,
    });
  } else if (uhCount > 0) {
    honorsPills.push({
      id: 'university-honors',
      label: 'University Honors: Eligible',
      status: 'ELIGIBLE',
      detail: `${uhCount} qualifying term${uhCount === 1 ? '' : 's'}`,
    });
  } else {
    honorsPills.push({
      id: 'university-honors',
      label: 'University Honors: Not qualified',
      status: 'BLOCKED',
      detail: 'No term currently meets the University Honors thresholds',
    });
  }

  // Jose Rizal Honor Society streak
  const jr = report.joseRizalHonorSociety;
  const jrPolicy = policy.honors.joseRizalHonorSociety;
  honorsPills.push({
    id: 'jose-rizal',
    label: `Jose Rizal Society: ${jr.currentFirstDLStreak} First DL streak`,
    status: jr.isFullMember ? 'ELIGIBLE' : jr.isCandidate ? 'IN_PROGRESS' : 'PENDING',
    detail: jr.isFullMember
      ? 'Full member qualifications met'
      : jr.isCandidate
        ? 'Candidate — needs every non-LOA term at First Honors'
        : `Needs ${jrPolicy.candidateConsecutiveFirstDL} consecutive First Honors terms`,
  });

  // Dean's List term count
  honorsPills.push({
    id: 'deans-list',
    label: `Dean's List: ${deansListCount} term${deansListCount === 1 ? '' : 's'}`,
    status: deansListCount > 0 ? 'ELIGIBLE' : 'PENDING',
    detail:
      deansListCount > 0
        ? 'First/Second Honors terms on record'
        : 'No qualifying term yet',
  });

  return {
    setup,
    baseAcademicTarget,
    targetAcademicUnits,
    targetNonAcademicUnits,
    minorTargetUnits,
    earnedAcademicUnits: report.earnedAcademicUnits,
    earnedNonAcademicUnits,
    earnedMinorUnits,
    zeroUnitCompleted,
    zeroUnitPlanned,
    cgpa: report.cgpa,
    remainingAcademicUnits,
    remainingUnitsExempt,
    failureCapPercent,
    retention: report.retention,
    honorsPills,
    terms,
    deansListCount,
    completedTermCount,
  };
}

/* ---------------------------------------------------------------------------
 * Preview summary for the Template Sync modal (no view-layer math)
 * ------------------------------------------------------------------------- */

export interface PlanPreviewTerm {
  termId: string;
  label: string;
  courseCount: number;
  academicUnits: number;
  nonAcademicUnits: number;
  courses: Array<{
    attemptId: string;
    courseCode: string;
    title: string;
    unitsLabel: string;
    gradeLabel: string;
    hardPrereqs: string[];
    softPrereqs: string[];
    coReqs: string[];
    isAcademic: boolean;
  }>;
}

export interface PlanPreviewSummary {
  termCount: number;
  courseCount: number;
  academicUnits: number;
  nonAcademicUnits: number;
  terms: PlanPreviewTerm[];
}

export function summarizePlanPreview(plan: StudentPlan): PlanPreviewSummary {
  const terms: PlanPreviewTerm[] = [...plan.terms]
    .sort((a, b) => a.order - b.order)
    .map((term) => {
      let academicUnits = 0;
      let nonAcademicUnits = 0;
      const courses = term.courses.map((entry) => {
        if (entry.isAcademic) academicUnits += entry.units;
        else nonAcademicUnits += entry.units;
        return {
          attemptId: entry.attemptId,
          courseCode: entry.courseCode,
          title: entry.title,
          unitsLabel: entry.isAcademic ? `${entry.units}` : `(${entry.units})`,
          gradeLabel:
            typeof entry.actualGrade === 'number'
              ? entry.actualGrade.toFixed(1)
              : entry.actualGrade,
          hardPrereqs: [...entry.hardPrereqs],
          softPrereqs: [...entry.softPrereqs],
          coReqs: [...entry.coReqs],
          isAcademic: entry.isAcademic,
        };
      });
      return {
        termId: term.termId,
        label: term.label,
        courseCount: courses.length,
        academicUnits,
        nonAcademicUnits,
        courses,
      };
    });

  return {
    termCount: terms.length,
    courseCount: terms.reduce((sum, t) => sum + t.courseCount, 0),
    academicUnits: terms.reduce((sum, t) => sum + t.academicUnits, 0),
    nonAcademicUnits: terms.reduce((sum, t) => sum + t.nonAcademicUnits, 0),
    terms,
  };
}
