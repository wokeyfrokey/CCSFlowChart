/**
 * ============================================================================
 * CANONICAL DATA CONTRACTS (src/types)
 * ----------------------------------------------------------------------------
 * These types are the single source of truth shared by the Model, Controller,
 * Engine, Parser, Store, and View layers.
 *
 * HARD RULES ENCODED HERE (Devil's Advocate Audit §5, Coding Best Practices §2):
 *  - `attemptId` is the primary key of every row — NEVER `courseCode`
 *    (Handbook Sec. 10.17.3 requires retakes to preserve the failed `0.0`).
 *  - Dual-layer grade state (`isHardTruth` Actual vs. Predictor mode).
 *  - `isShiftedOutCourse`  — Sec. 2.5.2: counts in CGPA, excluded from the
 *    accumulated-failure retention cap.
 *  - `creditOrigin` / `isCrossEnrolledOrTransfer` — Sec. 10.7–10.8 & 12.4.1:
 *    excluded from DLSU GPA, counted as earned units, and tracked for the
 *    80% residency honors rule.
 *  - `courseCodeAliases` — curriculum renames (`CCPROG1` ↔ `CBPROG1`,
 *    `GEETHIC` ↔ `CBETHIC`, `CCDSALG` ↔ `CBDSALG`).
 *  - `TermTab[]` is dynamically expandable (Year 5 / LOA / Summer / irregular),
 *    with `isLOA` excluded from honors residency/streak logic (Sec. 12.3).
 * ============================================================================
 */

/* ---------------------------------------------------------------------------
 * 1. Grade Values (Handbook Sec. 10.3 & 10.4) — discriminated unions only.
 * ------------------------------------------------------------------------- */

/** Numeric DLSU grades on the 0.0–4.0 scale (0.5 increments). */
export type AcademicNumericGrade = 4.0 | 3.5 | 3.0 | 2.5 | 2.0 | 1.5 | 1.0 | 0.0;

/**
 * Non-numeric special marks:
 *  - '9.9'     Deferred (Thesis/Practicum only, Sec. 10.3.1).
 *  - 'PASS'    Passed (non-academic or academic pass/fail course).
 *  - 'FAIL'    Failed (non-academic or academic pass/fail course).
 *  - 'DROPPED' Officially dropped/withdrawn within weeks 1–4 (excluded everywhere).
 *  - 'PENDING' Not yet taken (excluded from all GPA math).
 *  - 'UNKNOWN' Taken this term but the grade is unknown ('?' in the UI) —
 *              excluded from engine TGPA/CGPA until resolved, but counted in
 *              the Term GPA Reverse-Solver's denominator (U_total).
 */
export type SpecialGradeMark =
  | '9.9'
  | 'PASS'
  | 'FAIL'
  | 'DROPPED'
  | 'PENDING'
  | 'UNKNOWN';

export type GradeValue = AcademicNumericGrade | SpecialGradeMark;

/** Exhaustiveness guard (Coding Best Practices §2.1). */
export function assertNever(x: never): never {
  throw new Error(`Unhandled DLSU grade variant: ${String(x)}`);
}

/** Where the credit was earned (Handbook Sec. 10.7, 10.8 & 12.4.1). */
export type CreditOrigin = 'DLSU' | 'TRANSFER_CREDITED' | 'CROSS_ENROLLED';

/* ---------------------------------------------------------------------------
 * 2. Course Taxonomy (Flowchart categories; registry `category` mirrors this.)
 * ------------------------------------------------------------------------- */

export type CourseCategory =
  | 'MAJOR_CORE'
  | 'PROGRAM_ELECTIVE'
  | 'MINOR_ELECTIVE'
  | 'LASALLIAN_CORE'
  | 'LABORATORY'
  | 'PHYSICAL_ED'
  | 'THESIS_PRACTICUM'
  | 'NON_ACADEMIC_UNIT'
  | 'NON_ACADEMIC_ZERO'
  | 'ACADEMIC_PASS_FAIL';

export type GradingType = 'NUMERIC_4_0' | 'NUMERIC_WITH_DEFERRED' | 'PASS_FAIL';

/* ---------------------------------------------------------------------------
 * 3. Course Attempt — one ROW per enrollment attempt (keyed by attemptId).
 * ------------------------------------------------------------------------- */

export interface CourseEntry {
  /** Unique per enrollment attempt (crypto.randomUUID()). Supports retakes:
   *  a failed attempt and its retake are two distinct rows sharing courseCode. */
  attemptId: string;
  /** Canonical course code, e.g. "CBPROG1". NEVER use as a React key / PK. */
  courseCode: string;
  /** Legacy/renamed codes accepted as equivalents for requisite matching,
   *  e.g. ["CCPROG1", "COMPRO1"] on "CBPROG1" (Devil's Advocate §1.4). */
  courseCodeAliases: string[];
  title: string;
  /** Numeric unit weight (parenthesized non-academic units are parsed to the
   *  number with `isAcademic: false`, e.g. "NSTP-01 (3)" → units 3, non-acad). */
  units: number;
  /** false for parenthesized ( ) units — excluded from GPA math (Sec. 10.5). */
  isAcademic: boolean;
  category: CourseCategory;
  gradingType: GradingType;
  /** Challenge-Based Learning grouping tag; members must share one term
   *  (e.g. CBL triad CBAPDEV + CBETHIC + CBINOV3, Sec. 10.10). */
  cblGroup?: string;

  /* ------------------------- Requisite wiring ---------------------------- */
  /** Must be PASSED (>= 1.0 academic, 'PASS' non-academic) before enrollment. */
  hardPrereqs: string[];
  /** Must have been ATTEMPTED (any non-PENDING/DROPPED grade, even 0.0). */
  softPrereqs: string[];
  /** Must be scheduled in the SAME term (lecture+lab pairs, CBL blocks). */
  coReqs: string[];

  /* ----------------- Layer 1: HARD TRUTH (actual transcript) ------------- */
  /** The student's real grade. 'PENDING' means not yet taken. */
  actualGrade: GradeValue;
  /** true ⇔ actualGrade !== 'PENDING' — immutable to Predictor advice. */
  isHardTruth: boolean;
  /** Timestamp when the hard truth was recorded (retake chain ordering aid). */
  hardTruthRecordedAt?: string;

  /* ------------- Layer 2: CANVAS-STYLE PREDICTOR (what-if overlay) ------- */
  predictedGrade: GradeValue | null;
  predictionSource: PredictionSource;

  /** Layer 1 grade written by the Term GPA Reverse-Solver (discrete DLSU
   *  grade inferred from the official float TGPA). Cleared automatically the
   *  moment the student edits the grade dropdown manually. */
  isInferred?: boolean;

  /* --------------------- Handbook edge-case flags ------------------------ */
  /** Sec. 2.5.2 — shiftee courses outside the new curriculum: counted in
   *  CGPA (and in `anyFailureInHistory`), skipped in the 27-unit cap. */
  isShiftedOutCourse: boolean;
  /** False when the course does not count toward the CURRENT curriculum's
   *  unit quotas (retention-cap exemption twin of `isShiftedOutCourse`). */
  countsTowardCurrentCurriculum: boolean;
  /** Sec. 10.7–10.8: credited transfer / cross-enrolled — excluded from the
   *  DLSU TGPA/CGPA, counted toward earned units + prerequisite satisfaction,
   *  and tracked in the Sec. 12.4.1 residency ratio. */
  creditOrigin: CreditOrigin;
  /** Convenience denormalization of `creditOrigin !== 'DLSU'` (kept explicit
   *  because the audit requires the flag to survive UI serialization). */
  isCrossEnrolledOrTransfer: boolean;
}

export type PredictionSource = 'NONE' | 'USER_WHAT_IF' | 'SMART_ADVISOR';

/** Effective grade in a given dashboard mode (hard truths are immutable). */
export function resolveEffectiveGrade(
  entry: CourseEntry,
  mode: DashboardMode,
): GradeValue {
  if (mode === 'ACTUAL' || entry.isHardTruth) return entry.actualGrade;
  return entry.predictedGrade ?? entry.actualGrade;
}

/* ---------------------------------------------------------------------------
 * 4. Term Tabs — dynamically expandable beyond 12 terms.
 * ------------------------------------------------------------------------- */

export interface TermTab {
  /** e.g. "y1-t1", "y5-t2-summer", "loa-2026-1". */
  termId: string;
  /** e.g. "Y1 · T1 (2024–2025)". */
  label: string;
  /** Chronological index (0, 1, 2, …). May exceed 12 (Year 5 / LOA / Summer). */
  order: number;
  /** Optional calendar tag, e.g. "2026–2027". */
  academicYear?: string;
  /** Sec. 12.3 — LOA/exchange terms are excluded from honors residency and
   *  consecutive-Dean's-List streak computations. */
  isLOA: boolean;
  courses: CourseEntry[];
}

/** The prescribed 12-term template (4 years × 3 trimesters) is only the
 *  DEFAULT starting shape — plans may grow or shrink freely. */
export const PRESCRIBED_TEMPLATE_TERMS = 12;

/* ---------------------------------------------------------------------------
 * 5. Dashboard modes & scenario severities (Smart Controller contract).
 * ------------------------------------------------------------------------- */

export type DashboardMode = 'ACTUAL' | 'PREDICTOR';
export type ScenarioSeverity = 'BEST_CASE' | 'AVERAGE' | 'WORST_CASE';

/* ---------------------------------------------------------------------------
 * 6. Student plan snapshot (what the Supreme Grade Computer ingests).
 * ------------------------------------------------------------------------- */

export interface StudentPlan {
  /** Registry references only — zero embedded course data. */
  collegeCode: string;
  programCode: string;
  academicPlanCode: string;
  idBatch: string;
  mode: DashboardMode;
  terms: TermTab[];
}
