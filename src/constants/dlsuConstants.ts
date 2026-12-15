/**
 * ============================================================================
 * SCHOOL-MANDATED CONSTANTS (src/constants/dlsuConstants.ts)
 * ----------------------------------------------------------------------------
 * Immutable DLSU Student Handbook 2021–2025 reference values (Business Logic
 * spec §1). Runtime-computable thresholds are loaded from the swappable
 * handbook policy JSON (`public/registry/policies/...`) — this module only
 * holds the stable grade scale, human labels, honor presets, and fallback
 * caps used across the Smart Controller and HUD. Zero framework imports.
 * ============================================================================
 */

import type { GradeValue } from '../types/curriculum';

/* 1.1 Grading scale constants (Sec. 10.3 & 10.4) */

export const NUMERIC_GRADE_SCALE: readonly GradeValue[] = [
  4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0,
];

/** Valid numeric GPA grades in descending order (0.5 increments, Sec. 10.4). */
export const GPA_ELIGIBLE_GRADES: readonly number[] = [
  4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0,
];

export const GRADE_LABELS: Record<string, string> = {
  '4.0': 'Excellent',
  '3.5': 'Superior',
  '3.0': 'Very Good',
  '2.5': 'Good',
  '2.0': 'Satisfactory',
  '1.5': 'Fair',
  '1.0': 'Passed',
  '0.0': 'Failed',
  '9.9': 'Deferred (Thesis/Practicum Only)',
  PASS: 'Passed (Non-Academic / P-F)',
  FAIL: 'Failed (Non-Academic / P-F)',
  DROPPED: 'Officially Dropped (Weeks 1–4)',
  PENDING: 'Not Yet Graded / Planned',
};

export const PASSING_NUMERIC_MIN = 1.0; // Lowest passing numeric grade
export const DEANS_LIST_MIN_COURSE_GRADE = 2.0; // Sec. 11.1.2 & 11.2.2
export const RETAKE_REDEMPTION_MIN = 2.5; // Sec. 10.17.3
export const DEFERRED_CODE: GradeValue = '9.9'; // Sec. 10.3.1

/* 1.2 Credit & academic load constants (Sec. 10.1, 10.2) */

export const FULL_TIME_MIN_ACADEMIC_UNITS = 12; // Sec. 10.1 & 11.1.1
export const REGULAR_MAX_ACADEMIC_UNITS = 15; // Sec. 10.2
export const LAST_TERM_MAX_OVERLOAD_UNITS = 6; // Sec. 10.2.2

/* 1.3 Retention caps (Sec. 10.17) — fallbacks; college configs override. */

export const FAILURE_CAP_BY_COLLEGE = {
  CCS: 27,
  SINGLE_DEGREE: 24,
  DOUBLE_DEGREE: 30,
} as const;

export const RETENTION_REMAINING_UNITS_EXEMPTION_RATIO = 0.3; // Sec. 10.17.5

/* 1.4 Honors thresholds (Sec. 11 & 12) — HUD quick-select presets. */

export const DEANS_HONORS_CUTOFFS = {
  FIRST_HONORS: 3.4,
  SECOND_HONORS: 3.0,
} as const;

/** Target-CGPA solver pills (Business Logic spec §1.4 / Smart spec §2). */
export const LATIN_HONORS_PRESETS: ReadonlyArray<{
  tier: string;
  label: string;
  shortLabel: string;
  minCGPA: number;
}> = [
  { tier: 'SUMMA_CUM_LAUDE', label: 'Summa Cum Laude', shortLabel: 'Summa', minCGPA: 3.8 },
  { tier: 'MAGNA_CUM_LAUDE', label: 'Magna Cum Laude', shortLabel: 'Magna', minCGPA: 3.6 },
  { tier: 'CUM_LAUDE', label: 'Cum Laude', shortLabel: 'Cum Laude', minCGPA: 3.4 },
  {
    tier: 'HONORABLE_MENTION',
    label: 'Honorable Mention',
    shortLabel: 'Hon. Mention',
    minCGPA: 3.2,
  },
];

export const MIN_RESIDENCY_RATIO_FOR_HONORS = 0.8; // Sec. 12.4.1

/** Snaps any continuous number to the nearest valid 0.5 DLSU grade point. */
export function snapToGradeStep(value: number): number {
  const snapped = Math.round(value * 2) / 2;
  return Math.min(4.0, Math.max(0.0, snapped));
}

/** Floors to the nearest 0.5 step at/under the value (never rounds up). */
export function floorToGradeStep(value: number): number {
  const floored = Math.floor(value * 2) / 2;
  return Math.min(4.0, Math.max(0.0, floored));
}
