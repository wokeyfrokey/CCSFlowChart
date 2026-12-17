/**
 * ============================================================================
 * PLAN PERSISTENCE (src/ui/planPersistence.ts)
 * ----------------------------------------------------------------------------
 * Versioned localStorage envelope + JSON backup import/export validation.
 * Keeps browser storage failures from ever crashing the dashboard.
 * ============================================================================
 */

import type {
  AcademicNumericGrade,
  CourseEntry,
  DashboardMode,
  GradeValue,
  StudentPlan,
  TermTab,
} from '../types/curriculum';
import type { DashboardSetup } from '../controllers/planMetrics';
import {
  buildMinorPresetCourses,
  createDefaultPredictionConfig,
  EXTRA_GE_UNIT_OPTIONS,
  type ExtraGeSlot,
  type MinorCourseSlot,
  type MinorPresetId,
  type PredictionConfig,
} from '../controllers/predictionSimulator';

export const PLAN_SCHEMA_VERSION = 1;
export const PLAN_STORAGE_KEY = 'dlsu-flowchart-dashboard-plan-v1';

export interface PersistedPlanEnvelope {
  schemaVersion: number;
  plan: StudentPlan;
  setup: DashboardSetup;
  lastBackupAt: string | null;
  savedAt: string;
  prediction?: PredictionConfig;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const NUMERIC_GRADE_SCALE: readonly number[] = [4, 3.5, 3, 2.5, 2, 1.5, 1, 0];

function sanitizeGrade(raw: unknown): GradeValue {
  if (
    raw === '9.9' ||
    raw === 'PASS' ||
    raw === 'FAIL' ||
    raw === 'DROPPED' ||
    raw === 'UNKNOWN'
  ) {
    return raw;
  }
  if (raw === 'PENDING' || raw === undefined || raw === null) return 'PENDING';
  if (typeof raw === 'number' && NUMERIC_GRADE_SCALE.includes(raw)) {
    return raw as GradeValue;
  }
  return 'PENDING';
}

function sanitizeCourse(raw: unknown): CourseEntry | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.attemptId !== 'string' || typeof raw.courseCode !== 'string') return null;
  const actualGrade = sanitizeGrade(raw.actualGrade);
  const creditOrigin =
    raw.creditOrigin === 'TRANSFER_CREDITED' || raw.creditOrigin === 'CROSS_ENROLLED'
      ? raw.creditOrigin
      : 'DLSU';
  const entry: CourseEntry = {
    attemptId: raw.attemptId,
    courseCode: raw.courseCode,
    courseCodeAliases: Array.isArray(raw.courseCodeAliases)
      ? raw.courseCodeAliases.filter((v): v is string => typeof v === 'string')
      : [],
    title: typeof raw.title === 'string' ? raw.title : raw.courseCode,
    units: typeof raw.units === 'number' && Number.isFinite(raw.units) ? raw.units : 0,
    isAcademic: raw.isAcademic !== false,
    category:
      typeof raw.category === 'string'
        ? (raw.category as CourseEntry['category'])
        : raw.isAcademic === false
          ? 'NON_ACADEMIC_UNIT'
          : 'MAJOR_CORE',
    gradingType:
      raw.gradingType === 'PASS_FAIL' || raw.gradingType === 'NUMERIC_WITH_DEFERRED'
        ? raw.gradingType
        : 'NUMERIC_4_0',
    ...(typeof raw.cblGroup === 'string' ? { cblGroup: raw.cblGroup } : {}),
    hardPrereqs: Array.isArray(raw.hardPrereqs)
      ? raw.hardPrereqs.filter((v): v is string => typeof v === 'string')
      : [],
    softPrereqs: Array.isArray(raw.softPrereqs)
      ? raw.softPrereqs.filter((v): v is string => typeof v === 'string')
      : [],
    coReqs: Array.isArray(raw.coReqs)
      ? raw.coReqs.filter((v): v is string => typeof v === 'string')
      : [],
    actualGrade: actualGrade,
    // Mirrors updateCourseInTerm: 'PENDING' and 'UNKNOWN' rows stay editable.
    isHardTruth: actualGrade !== 'PENDING' && actualGrade !== 'UNKNOWN',
    ...(raw.isInferred === true ? { isInferred: true } : {}),
    ...(typeof raw.hardTruthRecordedAt === 'string'
      ? { hardTruthRecordedAt: raw.hardTruthRecordedAt }
      : {}),
    predictedGrade:
      raw.predictedGrade === null || raw.predictedGrade === undefined
        ? null
        : sanitizeGrade(raw.predictedGrade),
    predictionSource:
      raw.predictionSource === 'USER_WHAT_IF' || raw.predictionSource === 'SMART_ADVISOR'
        ? raw.predictionSource
        : 'NONE',
    isShiftedOutCourse: raw.isShiftedOutCourse === true,
    countsTowardCurrentCurriculum: raw.countsTowardCurrentCurriculum !== false,
    creditOrigin,
    isCrossEnrolledOrTransfer: creditOrigin !== 'DLSU',
  };
  return entry;
}

function sanitizeTerm(raw: unknown): TermTab | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.termId !== 'string' || typeof raw.label !== 'string') return null;
  if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) return null;
  const courses = Array.isArray(raw.courses)
    ? raw.courses
        .map(sanitizeCourse)
        .filter((c): c is CourseEntry => c !== null)
    : [];
  return {
    termId: raw.termId,
    label: raw.label,
    order: raw.order,
    ...(typeof raw.academicYear === 'string' ? { academicYear: raw.academicYear } : {}),
    isLOA: raw.isLOA === true,
    courses,
  };
}

export function sanitizeStudentPlan(raw: unknown): StudentPlan | null {
  if (!isRecord(raw)) return null;
  if (!Array.isArray(raw.terms)) return null;
  if (
    typeof raw.collegeCode !== 'string' ||
    typeof raw.programCode !== 'string' ||
    typeof raw.academicPlanCode !== 'string' ||
    typeof raw.idBatch !== 'string'
  ) {
    return null;
  }
  const terms = raw.terms
    .map(sanitizeTerm)
    .filter((t): t is TermTab => t !== null);
  const mode: DashboardMode = raw.mode === 'PREDICTOR' ? 'PREDICTOR' : 'ACTUAL';
  return {
    collegeCode: raw.collegeCode,
    programCode: raw.programCode,
    academicPlanCode: raw.academicPlanCode,
    idBatch: raw.idBatch,
    mode,
    terms,
  };
}

export function parseSetupPartial(raw: unknown): Partial<DashboardSetup> {
  if (!isRecord(raw)) return {};
  const out: Partial<DashboardSetup> = {};
  if (typeof raw.targetAcademicUnits === 'number' && Number.isFinite(raw.targetAcademicUnits)) {
    out.targetAcademicUnits = raw.targetAcademicUnits;
  }
  if (
    typeof raw.targetNonAcademicUnits === 'number' &&
    Number.isFinite(raw.targetNonAcademicUnits)
  ) {
    out.targetNonAcademicUnits = raw.targetNonAcademicUnits;
  }
  if (typeof raw.includeMinor === 'boolean') out.includeMinor = raw.includeMinor;
  if (typeof raw.minorUnits === 'number' && Number.isFinite(raw.minorUnits)) {
    out.minorUnits = raw.minorUnits;
  }
  if (
    raw.defaultCreditOrigin === 'DLSU' ||
    raw.defaultCreditOrigin === 'TRANSFER_CREDITED' ||
    raw.defaultCreditOrigin === 'CROSS_ENROLLED'
  ) {
    out.defaultCreditOrigin = raw.defaultCreditOrigin;
  }
  return out;
}

export function sanitizePredictionConfig(raw: unknown): PredictionConfig {
  const defaults = createDefaultPredictionConfig();
  if (!isRecord(raw)) return defaults;

  const whatIfGrades: Record<string, AcademicNumericGrade> = {};
  if (isRecord(raw.whatIfGrades)) {
    for (const [k, v] of Object.entries(raw.whatIfGrades)) {
      if (typeof v === 'number' && NUMERIC_GRADE_SCALE.includes(v)) {
        whatIfGrades[k] = v as AcademicNumericGrade;
      }
    }
  }

  const averageAssumedGrade =
    typeof raw.averageAssumedGrade === 'number' &&
    Number.isFinite(raw.averageAssumedGrade) &&
    raw.averageAssumedGrade >= 0 &&
    raw.averageAssumedGrade <= 4
      ? raw.averageAssumedGrade
      : defaults.averageAssumedGrade;

  const worstCaseFailImpact = raw.worstCaseFailImpact === true;
  const customTargetCgpa =
    typeof raw.customTargetCgpa === 'string'
      ? raw.customTargetCgpa
      : defaults.customTargetCgpa;

  let minor = defaults.minor;
  if (isRecord(raw.minor)) {
    const preset: MinorPresetId =
      raw.minor.preset === 'STANDARD_12' ||
      raw.minor.preset === 'EXTENDED_15' ||
      raw.minor.preset === 'FULL_TRACK_18' ||
      raw.minor.preset === 'CUSTOM'
        ? raw.minor.preset
        : defaults.minor.preset;
    const gradeMode = raw.minor.gradeMode === 'PER_COURSE' ? 'PER_COURSE' : 'BATCH';
    const batchGrade =
      typeof raw.minor.batchGrade === 'number' &&
      NUMERIC_GRADE_SCALE.includes(raw.minor.batchGrade)
        ? (raw.minor.batchGrade as AcademicNumericGrade)
        : defaults.minor.batchGrade;
    const overlapUnits =
      typeof raw.minor.overlapUnits === 'number' &&
      Number.isFinite(raw.minor.overlapUnits) &&
      raw.minor.overlapUnits >= 0
        ? raw.minor.overlapUnits
        : 0;
    const courses: MinorCourseSlot[] = Array.isArray(raw.minor.courses)
      ? raw.minor.courses
          .filter(isRecord)
          .map((c, idx) => ({
            id: typeof c.id === 'string' ? c.id : `minor-slot-${idx + 1}`,
            code: typeof c.code === 'string' ? c.code : `MINOR-${idx + 1}`,
            units:
              typeof c.units === 'number' && Number.isFinite(c.units) && c.units > 0
                ? c.units
                : 3.0,
            targetTermId:
              typeof c.targetTermId === 'string' ? c.targetTermId : 'y4-t3',
            expectedGrade:
              typeof c.expectedGrade === 'number' &&
              NUMERIC_GRADE_SCALE.includes(c.expectedGrade)
                ? (c.expectedGrade as AcademicNumericGrade)
                : batchGrade,
          }))
      : buildMinorPresetCourses(4, batchGrade);

    minor = {
      enabled: raw.minor.enabled === true,
      preset,
      overlapUnits,
      gradeMode,
      batchGrade,
      courses,
    };
  }

  const extraGeSlots: ExtraGeSlot[] = Array.isArray(raw.extraGeSlots)
    ? raw.extraGeSlots
        .filter(isRecord)
        .map((slot, idx) => {
          const units =
            typeof slot.units === 'number' &&
            Number.isFinite(slot.units) &&
            slot.units > 0
              ? slot.units
              : 3.0;
          return {
            id: typeof slot.id === 'string' ? slot.id : `ge-slot-${idx + 1}`,
            label:
              typeof slot.label === 'string'
                ? slot.label
                : `GE Elective ${idx + 1}`,
            units: EXTRA_GE_UNIT_OPTIONS.includes(units) ? units : 3.0,
            expectedGrade:
              typeof slot.expectedGrade === 'number' &&
              NUMERIC_GRADE_SCALE.includes(slot.expectedGrade)
                ? (slot.expectedGrade as AcademicNumericGrade)
                : 4.0,
            ...(typeof slot.targetTermId === 'string'
              ? { targetTermId: slot.targetTermId }
              : {}),
          } satisfies ExtraGeSlot;
        })
    : defaults.extraGeSlots;

  return {
    whatIfGrades,
    averageAssumedGrade,
    worstCaseFailImpact,
    customTargetCgpa,
    minor,
    extraGeSlots,
  };
}

export function serializePlanEnvelope(
  plan: StudentPlan,
  setup: DashboardSetup,
  lastBackupAt: string | null,
  prediction?: PredictionConfig,
): string {
  const envelope: PersistedPlanEnvelope = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    plan,
    setup,
    lastBackupAt,
    savedAt: new Date().toISOString(),
    ...(prediction ? { prediction } : {}),
  };
  return JSON.stringify(envelope, null, 2);
}

export function parsePersistedEnvelope(raw: string): {
  plan: StudentPlan;
  setup: Partial<DashboardSetup>;
  lastBackupAt: string | null;
  prediction?: PredictionConfig;
} | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (
      typeof parsed.schemaVersion === 'number' &&
      parsed.schemaVersion > PLAN_SCHEMA_VERSION
    ) {
      return null;
    }
    const plan = sanitizeStudentPlan(parsed.plan ?? parsed);
    if (!plan) return null;
    return {
      plan,
      setup: parseSetupPartial(parsed.setup),
      lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
      ...(isRecord(parsed.prediction)
        ? { prediction: sanitizePredictionConfig(parsed.prediction) }
        : {}),
    };
  } catch {
    return null;
  }
}

export function loadPersistedPlanFromStorage(storage?: Storage): {
  plan: StudentPlan;
  setup: Partial<DashboardSetup>;
  lastBackupAt: string | null;
  prediction?: PredictionConfig;
} | null {
  try {
    const store =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return null;
    const raw = store.getItem(PLAN_STORAGE_KEY);
    if (!raw) return null;
    return parsePersistedEnvelope(raw);
  } catch {
    return null;
  }
}

export function savePersistedPlanToStorage(
  plan: StudentPlan,
  setup: DashboardSetup,
  lastBackupAt: string | null,
  storage?: Storage,
  prediction?: PredictionConfig,
): void {
  try {
    const store =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return;
    store.setItem(
      PLAN_STORAGE_KEY,
      serializePlanEnvelope(plan, setup, lastBackupAt, prediction),
    );
  } catch {
    /* Storage quota / privacy mode — dashboard stays fully usable in memory. */
  }
}
