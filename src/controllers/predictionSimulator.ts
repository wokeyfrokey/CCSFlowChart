/**
 * ============================================================================
 * PREDICTION & MINOR PROGRAM SIMULATOR (src/controllers/predictionSimulator.ts)
 * ----------------------------------------------------------------------------
 * Pure, framework-free projection engine for the dedicated Prediction page.
 * Reads the student's actual StudentPlan as a read-only baseline and computes:
 *   - Best Case (4.0), Average Case (adjustable slider / current CGPA),
 *     Worst Case (1.0 or optional 0.0 fail impact), and Custom Target.
 *   - Optional DLSU Minor Program simulation (12u Standard, 15u Extended,
 *     18u Full Track, or Custom builder with overlap deduction and batch or
 *     per-course expected grades).
 *   - Latin Honors standing & gap-to-next-tier indicators.
 * ============================================================================
 */

import { LATIN_HONORS_PRESETS } from '../constants/dlsuConstants';
import type { AcademicNumericGrade, CourseEntry, StudentPlan } from '../types/curriculum';

/* ---------------------------------------------------------------------------
 * Types & Presets
 * ------------------------------------------------------------------------- */

export type MinorPresetId =
  | 'STANDARD_12'
  | 'EXTENDED_15'
  | 'FULL_TRACK_18'
  | 'CUSTOM';

export type MinorGradeMode = 'BATCH' | 'PER_COURSE';

export interface MinorCourseSlot {
  id: string;
  code: string;
  units: number;
  targetTermId: string;
  expectedGrade: AcademicNumericGrade;
}

export interface MinorSimulationConfig {
  enabled: boolean;
  preset: MinorPresetId;
  overlapUnits: number;
  gradeMode: MinorGradeMode;
  batchGrade: AcademicNumericGrade;
  courses: MinorCourseSlot[];
}

/**
 * A nameless / dummy General Education or Free Elective slot used only in the
 * Prediction sandbox. It never maps to a real catalog course or the Flowchart.
 */
export interface ExtraGeSlot {
  id: string;
  /** Editable display label, e.g. "GE Elective 1". No real course code needed. */
  label: string;
  /** Default 3.0; selectable 1.0–5.0. */
  units: number;
  /** Default 4.0; discrete DLSU scale 4.0 → 1.0 (0.0 optional). */
  expectedGrade: AcademicNumericGrade;
  /** Optional target term, e.g. "y4-t2". */
  targetTermId?: string;
}

/** Valid dummy-GE unit choices (1u–5u). */
export const EXTRA_GE_UNIT_OPTIONS: readonly number[] = [1, 2, 3, 4, 5];

/** Quick-add helper for a sandbox GE slot; callers own the unique `id`. */
export function createExtraGeSlot(
  id: string,
  ordinal: number,
  units = 3,
  grade: AcademicNumericGrade = 4.0,
  targetTermId?: string,
): ExtraGeSlot {
  return {
    id,
    label: `GE Elective ${ordinal}`,
    units,
    expectedGrade: grade,
    ...(targetTermId ? { targetTermId } : {}),
  };
}

export interface PredictionConfig {
  /** attemptId -> predicted numeric grade for PENDING/UNKNOWN courses. */
  whatIfGrades: Record<string, AcademicNumericGrade>;
  /** Assumed average grade for Average Case & unedited remaining courses. */
  averageAssumedGrade: number;
  /** When true, Worst Case assumes 0.0 (fail) instead of 1.0 (min passing). */
  worstCaseFailImpact: boolean;
  /** Optional custom target CGPA string, e.g. "3.400". */
  customTargetCgpa: string;
  minor: MinorSimulationConfig;
  /** Non-destructive dummy GE / Free Elective slots (empty by default). */
  extraGeSlots: ExtraGeSlot[];
}

export interface MinorPresetMeta {
  id: MinorPresetId;
  label: string;
  description: string;
  courseCount: number;
  totalUnits: number;
}

export const MINOR_PRESETS: readonly MinorPresetMeta[] = [
  {
    id: 'STANDARD_12',
    label: 'Standard Minor — 12 units',
    description: '4 × 3.0-unit courses (Data Science, Software Apps Dev, Economics, Business)',
    courseCount: 4,
    totalUnits: 12,
  },
  {
    id: 'EXTENDED_15',
    label: 'Extended Minor — 15 units',
    description: '5 × 3.0-unit courses (e.g., Minor in Psychology)',
    courseCount: 5,
    totalUnits: 15,
  },
  {
    id: 'FULL_TRACK_18',
    label: 'Full Track Minor — 18 units',
    description: '6 × 3.0-unit courses (e.g., Minor in Education)',
    courseCount: 6,
    totalUnits: 18,
  },
  {
    id: 'CUSTOM',
    label: 'Custom Minor',
    description: 'Add/remove individual minor courses (1.0–5.0 units) & assign terms',
    courseCount: 4,
    totalUnits: 12,
  },
];

const DEFAULT_MINOR_TERMS = ['y3-t2', 'y3-t3', 'y4-t1', 'y4-t2', 'y4-t3', 'y4-t3'] as const;

export function buildMinorPresetCourses(
  count: number,
  grade: AcademicNumericGrade = 3.5,
): MinorCourseSlot[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `minor-slot-${idx + 1}`,
    code: `MINOR-${idx + 1}`,
    units: 3.0,
    targetTermId: DEFAULT_MINOR_TERMS[idx] ?? 'y4-t3',
    expectedGrade: grade,
  }));
}

export function createDefaultPredictionConfig(): PredictionConfig {
  return {
    whatIfGrades: {},
    averageAssumedGrade: 3.0,
    worstCaseFailImpact: false,
    customTargetCgpa: '3.400',
    minor: {
      enabled: false,
      preset: 'STANDARD_12',
      overlapUnits: 0,
      gradeMode: 'BATCH',
      batchGrade: 3.5,
      courses: buildMinorPresetCourses(4, 3.5),
    },
    extraGeSlots: [],
  };
}

/* ---------------------------------------------------------------------------
 * Honors Indicator
 * ------------------------------------------------------------------------- */

export interface HonorsStandingIndicator {
  tierLabel: string;
  tierCode: string;
  isHonors: boolean;
  nextTierLabel: string | null;
  nextTierMinCgpa: number | null;
  gapToNextTier: number | null;
}

export function evaluateHonorsStanding(cgpa: number): HonorsStandingIndicator {
  // LATIN_HONORS_PRESETS is ordered highest (3.8) -> lowest (3.2)
  let achieved: (typeof LATIN_HONORS_PRESETS)[number] | null = null;
  let nextTier: (typeof LATIN_HONORS_PRESETS)[number] | null = null;

  for (let i = 0; i < LATIN_HONORS_PRESETS.length; i += 1) {
    const preset = LATIN_HONORS_PRESETS[i]!;
    if (cgpa >= preset.minCGPA - 1e-9) {
      achieved = preset;
      nextTier = i > 0 ? LATIN_HONORS_PRESETS[i - 1]! : null;
      break;
    }
  }

  if (!achieved) {
    const lowest = LATIN_HONORS_PRESETS[LATIN_HONORS_PRESETS.length - 1]!;
    return {
      tierLabel: 'No Latin Honors',
      tierCode: 'NONE',
      isHonors: false,
      nextTierLabel: lowest.label,
      nextTierMinCgpa: lowest.minCGPA,
      gapToNextTier: Math.max(0, lowest.minCGPA - cgpa),
    };
  }

  return {
    tierLabel: achieved.label,
    tierCode: achieved.tier,
    isHonors: true,
    nextTierLabel: nextTier?.label ?? null,
    nextTierMinCgpa: nextTier?.minCGPA ?? null,
    gapToNextTier: nextTier ? Math.max(0, nextTier.minCGPA - cgpa) : null,
  };
}

/* ---------------------------------------------------------------------------
 * Projection Outputs
 * ------------------------------------------------------------------------- */

export interface RemainingCourseItem {
  termId: string;
  termLabel: string;
  termOrder: number;
  course: CourseEntry;
}

export interface ScenarioProjection {
  id: 'BEST' | 'AVERAGE' | 'WORST';
  label: string;
  assumedGrade: number;
  baseCgpa: number;
  baseUnits: number;
  baseQualityPoints: number;
  projectedCgpa: number;
  totalAcademicUnits: number;
  totalQualityPoints: number;
  minorShift: number;
  /** Dummy GE / Free Elective units layered onto this scenario. */
  extraGeUnits: number;
  /** CGPA impact of the extra GE slots at this scenario's assumed grade. */
  extraGeShift: number;
  honors: HonorsStandingIndicator;
}

export interface CustomTargetProjection {
  targetCgpa: number | null;
  requiredAverageGrade: number | null;
  achievable: boolean;
  totalFutureUnits: number;
  honors: HonorsStandingIndicator | null;
}

export interface MinorBreakdown {
  enabled: boolean;
  totalMinorUnits: number;
  overlapUnits: number;
  netAddedUnits: number;
  minorQualityPoints: number;
  baseUnits: number;
  baseCgpa: number;
  combinedUnits: number;
  combinedCgpa: number;
  deltaCgpa: number;
  honors: HonorsStandingIndicator;
}

export interface ExtraGeBreakdown {
  count: number;
  totalUnits: number;
  qualityPoints: number;
  baseUnits: number;
  baseCgpa: number;
  combinedUnits: number;
  combinedCgpa: number;
  deltaCgpa: number;
  honors: HonorsStandingIndicator;
}

export interface PredictionSimulationResult {
  completedUnits: number;
  completedQualityPoints: number;
  currentCgpa: number | null;
  remainingUnits: number;
  remainingCourses: RemainingCourseItem[];
  scenarios: {
    best: ScenarioProjection;
    average: ScenarioProjection;
    worst: ScenarioProjection;
  };
  customTarget: CustomTargetProjection;
  minorBreakdown: MinorBreakdown;
  extraGeBreakdown: ExtraGeBreakdown;
}

/* ---------------------------------------------------------------------------
 * Core Computation
 * ------------------------------------------------------------------------- */

export function computePredictionSimulation(
  plan: StudentPlan,
  config: PredictionConfig,
): PredictionSimulationResult {
  let completedUnits = 0;
  let completedQualityPoints = 0;
  let remainingUnits = 0;
  const remainingCourses: RemainingCourseItem[] = [];

  const sortedTerms = [...plan.terms].sort((a, b) => a.order - b.order);

  for (const term of sortedTerms) {
    for (const course of term.courses) {
      if (!course.isAcademic || course.units <= 0 || course.creditOrigin !== 'DLSU') {
        continue;
      }
      if (typeof course.actualGrade === 'number') {
        completedUnits += course.units;
        completedQualityPoints += course.units * course.actualGrade;
      } else if (course.actualGrade === 'PENDING' || course.actualGrade === 'UNKNOWN') {
        remainingUnits += course.units;
        remainingCourses.push({
          termId: term.termId,
          termLabel: term.label,
          termOrder: term.order,
          course,
        });
      }
    }
  }

  const currentCgpa =
    completedUnits > 0 ? completedQualityPoints / completedUnits : null;

  // Minor program calculation
  const totalMinorUnits = config.minor.enabled
    ? config.minor.courses.reduce((s, c) => s + Math.max(0, c.units), 0)
    : 0;
  const clampedOverlap = config.minor.enabled
    ? Math.min(Math.max(0, config.minor.overlapUnits), totalMinorUnits)
    : 0;
  const netAddedUnits = Math.max(0, totalMinorUnits - clampedOverlap);

  let rawMinorQP = 0;
  if (config.minor.enabled && netAddedUnits > 0) {
    if (config.minor.gradeMode === 'BATCH') {
      rawMinorQP = netAddedUnits * config.minor.batchGrade;
    } else if (totalMinorUnits > 0) {
      const fullMinorQP = config.minor.courses.reduce(
        (s, c) => s + Math.max(0, c.units) * c.expectedGrade,
        0,
      );
      rawMinorQP = fullMinorQP * (netAddedUnits / totalMinorUnits);
    }
  }

  // Interactive what-if base calculation
  let whatIfRemainingQP = 0;
  for (const item of remainingCourses) {
    const chosen =
      config.whatIfGrades[item.course.attemptId] ?? config.averageAssumedGrade;
    whatIfRemainingQP += item.course.units * chosen;
  }

  const baseTotalUnits = completedUnits + remainingUnits;
  const baseWhatIfQP = completedQualityPoints + whatIfRemainingQP;
  const baseWhatIfCgpa = baseTotalUnits > 0 ? baseWhatIfQP / baseTotalUnits : 0;

  const combinedUnits = baseTotalUnits + netAddedUnits;
  const combinedWhatIfQP = baseWhatIfQP + rawMinorQP;
  const combinedWhatIfCgpa =
    combinedUnits > 0 ? combinedWhatIfQP / combinedUnits : 0;

  // Dummy GE / Free Elective totals (per-slot expected grades).
  const extraGeUnits = config.extraGeSlots.reduce(
    (s, slot) => s + Math.max(0, slot.units),
    0,
  );
  const extraGeQP = config.extraGeSlots.reduce(
    (s, slot) => s + Math.max(0, slot.units) * slot.expectedGrade,
    0,
  );

  const geCombinedUnits = combinedUnits + extraGeUnits;
  const geCombinedQP = combinedWhatIfQP + extraGeQP;
  const geCombinedCgpa =
    geCombinedUnits > 0 ? geCombinedQP / geCombinedUnits : 0;

  const buildScenario = (
    id: 'BEST' | 'AVERAGE' | 'WORST',
    label: string,
    assumedGrade: number,
  ): ScenarioProjection => {
    const baseQP = completedQualityPoints + remainingUnits * assumedGrade;
    const baseCgpa = baseTotalUnits > 0 ? baseQP / baseTotalUnits : 0;

    const totalUnitsWithMinor = baseTotalUnits + netAddedUnits;
    const totalQPWithMinor =
      completedQualityPoints + (remainingUnits + netAddedUnits) * assumedGrade;
    const cgpaWithMinor =
      totalUnitsWithMinor > 0 ? totalQPWithMinor / totalUnitsWithMinor : 0;

    // Dummy GE / Free Electives are graded at the scenario's assumed grade,
    // exactly like the minor addition (matches the 3u @ 4.0 → +3u projection).
    const totalUnitsWithGe = totalUnitsWithMinor + extraGeUnits;
    const totalQPWithGe = totalQPWithMinor + extraGeUnits * assumedGrade;
    const projectedCgpa =
      totalUnitsWithGe > 0 ? totalQPWithGe / totalUnitsWithGe : 0;

    return {
      id,
      label,
      assumedGrade,
      baseCgpa,
      baseUnits: baseTotalUnits,
      baseQualityPoints: baseQP,
      projectedCgpa,
      totalAcademicUnits: totalUnitsWithGe,
      totalQualityPoints: totalQPWithGe,
      minorShift: config.minor.enabled ? cgpaWithMinor - baseCgpa : 0,
      extraGeUnits,
      extraGeShift: projectedCgpa - cgpaWithMinor,
      honors: evaluateHonorsStanding(projectedCgpa),
    };
  };

  const best = buildScenario('BEST', 'Best Case', 4.0);
  const average = buildScenario(
    'AVERAGE',
    'Average Case',
    config.averageAssumedGrade,
  );
  const worst = buildScenario(
    'WORST',
    'Worst Case',
    config.worstCaseFailImpact ? 0.0 : 1.0,
  );

  // Custom Target calculation
  const parsedTarget = Number.parseFloat(config.customTargetCgpa);
  const validTarget =
    Number.isFinite(parsedTarget) && parsedTarget >= 0 && parsedTarget <= 4.0
      ? parsedTarget
      : null;
  const totalFutureUnits = remainingUnits + netAddedUnits + extraGeUnits;
  const totalAllUnits = completedUnits + totalFutureUnits;
  let requiredAverageGrade: number | null = null;
  let achievable = false;

  if (validTarget !== null && totalFutureUnits > 0 && totalAllUnits > 0) {
    requiredAverageGrade =
      (validTarget * totalAllUnits - completedQualityPoints) / totalFutureUnits;
    achievable = requiredAverageGrade <= 4.0 + 1e-9;
  } else if (validTarget !== null && currentCgpa !== null) {
    achievable = currentCgpa >= validTarget - 1e-9;
  }

  return {
    completedUnits,
    completedQualityPoints,
    currentCgpa,
    remainingUnits,
    remainingCourses,
    scenarios: { best, average, worst },
    customTarget: {
      targetCgpa: validTarget,
      requiredAverageGrade,
      achievable,
      totalFutureUnits,
      honors: validTarget !== null ? evaluateHonorsStanding(validTarget) : null,
    },
    minorBreakdown: {
      enabled: config.minor.enabled,
      totalMinorUnits,
      overlapUnits: clampedOverlap,
      netAddedUnits,
      minorQualityPoints: rawMinorQP,
      baseUnits: baseTotalUnits,
      baseCgpa: baseWhatIfCgpa,
      combinedUnits,
      combinedCgpa: combinedWhatIfCgpa,
      deltaCgpa: config.minor.enabled ? combinedWhatIfCgpa - baseWhatIfCgpa : 0,
      honors: evaluateHonorsStanding(combinedWhatIfCgpa),
    },
    extraGeBreakdown: {
      count: config.extraGeSlots.length,
      totalUnits: extraGeUnits,
      qualityPoints: extraGeQP,
      baseUnits: combinedUnits,
      baseCgpa: combinedWhatIfCgpa,
      combinedUnits: geCombinedUnits,
      combinedCgpa: geCombinedCgpa,
      deltaCgpa: geCombinedCgpa - combinedWhatIfCgpa,
      honors: evaluateHonorsStanding(geCombinedCgpa),
    },
  };
}
