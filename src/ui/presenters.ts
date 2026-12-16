/**
 * ============================================================================
 * PRESENTERS (src/ui/presenters.ts)
 * ----------------------------------------------------------------------------
 * Pure display formatters for the view layer. Zero business rules, zero GPA
 * math — only label/value formatting shared across presentational components.
 * ============================================================================
 */

import type { CourseCategory, CourseEntry, GradeValue, TermTab } from '../types/curriculum';

export function categoryBadgeLabel(category: CourseCategory): string {
  switch (category) {
    case 'MAJOR_CORE':
      return 'MAJOR';
    case 'PROGRAM_ELECTIVE':
      return 'CORE';
    case 'MINOR_ELECTIVE':
      return 'MINOR';
    case 'LASALLIAN_CORE':
      return 'LCC';
    case 'LABORATORY':
      return 'LAB';
    case 'PHYSICAL_ED':
      return 'PE';
    case 'THESIS_PRACTICUM':
      return 'THESIS';
    case 'NON_ACADEMIC_UNIT':
    case 'NON_ACADEMIC_ZERO':
    case 'ACADEMIC_PASS_FAIL':
      return 'NON-ACAD';
    default:
      return 'CORE';
  }
}

export function gradeSelectValue(grade: GradeValue | string): string {
  return String(grade);
}

export function gradeOptionLabel(grade: GradeValue): string {
  if (typeof grade === 'number') return grade.toFixed(1);
  if (grade === 'PASS') return 'PASS';
  if (grade === 'FAIL') return 'FAIL';
  if (grade === 'UNKNOWN') return 'UNKNOWN (?)';
  if (grade === 'DROPPED') return 'DROPPED (W)';
  return grade;
}

export function formatGpa(value: number | null): string {
  return value === null ? '—' : value.toFixed(3);
}

export function formatUnits(units: number, isAcademic: boolean): string {
  const rounded = Number.isInteger(units) ? String(units) : units.toFixed(1);
  return isAcademic ? rounded : `(${rounded})`;
}

export function formatFixed1(value: number | null): string {
  return value === null ? '—' : value.toFixed(1);
}

export function shortTermLabel(term: Pick<TermTab, 'termId' | 'label' | 'isLOA'>): string {
  const match = /^y(\d+)-t(\d+)/i.exec(term.termId);
  if (match) return `Y${match[1]}·T${match[2]}`;
  if (term.isLOA) return 'LOA';
  return term.label.replace(/\s*·\s*/g, '·');
}

export type CourseStatusTone = 'pass' | 'fail' | 'defer' | 'pending' | 'neutral';

export function courseStatusTone(entry: Pick<CourseEntry, 'actualGrade'>): CourseStatusTone {
  const grade = entry.actualGrade;
  if (grade === 'PENDING') return 'pending';
  if (grade === '9.9') return 'defer';
  if (grade === 'DROPPED') return 'neutral';
  if (grade === 'FAIL') return 'fail';
  if (grade === 'PASS') return 'pass';
  return grade === 0.0 ? 'fail' : 'pass';
}

export function isFailedAttempt(entry: Pick<CourseEntry, 'actualGrade'>): boolean {
  return entry.actualGrade === 0.0 || entry.actualGrade === 'FAIL';
}

export function formatBackupTimestamp(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function badgeToneClasses(status: 'ELIGIBLE' | 'BLOCKED' | 'PENDING' | 'IN_PROGRESS' | 'INFO'): string {
  switch (status) {
    case 'ELIGIBLE':
      return 'border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]';
    case 'BLOCKED':
      return 'border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]';
    case 'IN_PROGRESS':
      return 'border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]';
    case 'PENDING':
      return 'border-subtle bg-elevated text-ink-secondary';
    default:
      return 'border-subtle bg-elevated text-ink-secondary';
  }
}

export function honorsBadgeToneClasses(tone: 'honor' | 'none' | 'pending'): string {
  if (tone === 'honor') {
    return 'border-[var(--status-honor-border)] bg-[var(--status-honor-bg)] text-[var(--status-honor-text)]';
  }
  if (tone === 'pending') {
    return 'border-subtle bg-elevated text-ink-secondary';
  }
  return 'border-subtle bg-surface text-ink-muted';
}
