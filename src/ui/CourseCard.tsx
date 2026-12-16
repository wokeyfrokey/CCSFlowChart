/**
 * ============================================================================
 * COURSE CARD (src/ui/CourseCard.tsx) — catalog-styled course attempt row
 * ----------------------------------------------------------------------------
 * Presentational only; mode-aware per the Smart Controller spec §1.2:
 *  - Actual Mode:      hard truths crisp & guarded; untaken rows muted/dashed
 *                      with a "switch to Prediction" hint.
 *  - Prediction Mode:  untaken rows editable via predictedGrade overlays
 *                      (cyan dashed ring + delta badge; amber for advisor
 *                      targets). `isHardTruth` rows can NEVER be silently
 *                      overwritten — they render locked and need an explicit
 *                      "Edit actual grade" unlock to change history.
 * ============================================================================
 */

import { useState } from 'react';
import {
  AlertTriangle,
  Lock,
  LockOpen,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { CourseEntry, GradeValue } from '../types/curriculum';
import {
  DEFERRED_GRADE_OPTIONS,
  PASS_FAIL_GRADE_OPTIONS,
  STANDARD_NUMERIC_GRADE_OPTIONS,
} from '../controllers/courseUnitResolver';
import { isFailedAttempt, categoryBadgeLabel, gradeOptionLabel } from './presenters';
import { DLSU_MOTION } from './motionTokens';
import { usePlan } from './PlanProvider';

export interface CourseCardProps {
  termId: string;
  course: CourseEntry;
  onRetake?: (course: CourseEntry) => void;
  /** Two-step deletion: parent owns which attempt is confirming so at most
   *  one card shows the bar at a time (clicking another 🗑 swaps it). */
  deleteConfirming?: boolean;
  onAskDelete?: (attemptId: string | null) => void;
}

function gradeOptionsFor(course: CourseEntry): readonly GradeValue[] {
  switch (course.gradingType) {
    case 'NUMERIC_WITH_DEFERRED':
      return DEFERRED_GRADE_OPTIONS;
    case 'PASS_FAIL':
      return PASS_FAIL_GRADE_OPTIONS;
    default:
      return STANDARD_NUMERIC_GRADE_OPTIONS;
  }
}

function gradeToneClasses(grade: GradeValue): string {
  if (grade === 'PENDING' || grade === 'UNKNOWN') return 'border-subtle bg-elevated text-ink-muted';
  if (grade === 'DROPPED') return 'border-subtle bg-elevated text-ink-muted';
  if (grade === '9.9') {
    return 'border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]';
  }
  if (grade === 0.0 || grade === 'FAIL') {
    return 'border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]';
  }
  if (grade === 'PASS' || grade === 4.0 || grade === 3.5) {
    return 'border-[var(--status-honor-border)] bg-[var(--status-honor-bg)] text-[var(--status-honor-text)]';
  }
  return 'border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]';
}

export function CourseCard({
  termId,
  course,
  onRetake,
  deleteConfirming = false,
  onAskDelete,
}: CourseCardProps) {
  const { plan, lockMap, setGrade, removeCourse, setPrediction, setMode } = usePlan();
  const reduced = useReducedMotion();
  const [historyUnlocked, setHistoryUnlocked] = useState(false);

  const lock = lockMap.get(course.attemptId);
  const options = gradeOptionsFor(course);
  const predictor = plan.mode === 'PREDICTOR';
  const untaken = !course.isHardTruth;

  const effectiveGrade: GradeValue = predictor && untaken
    ? course.predictedGrade ?? course.actualGrade
    : course.actualGrade;

  const unitsLabel = course.isAcademic
    ? String(course.units)
    : `(${course.units})`;

  const shellClasses = untaken
    ? predictor
      ? 'border-dashed border-brand-secondary bg-surface'
      : 'border-dashed border-strong bg-elevated opacity-[0.45]'
    : 'border-strong bg-surface';

  const handleGradeChange = (raw: string): void => {
    const picked = options.find((g) => String(g) === raw);
    if (picked === undefined) return;
    if (untaken && predictor) setPrediction(course.attemptId, picked, 'USER_WHAT_IF');
    else if (untaken || historyUnlocked) setGrade(termId, course.attemptId, picked);
  };

  // Untaken rows are always editable (Actual records the transcript,
  // Prediction writes a what-if overlay). Only recorded hard truths need
  // the explicit unlock guard.
  const selectEnabled = untaken || historyUnlocked;

  return (
    <motion.div
      layout={!reduced}
      initial={reduced ? undefined : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
      className={`rounded-xl border p-3 shadow-sm transition-shadow hover:shadow-md ${shellClasses}`}
      data-testid={`course-card-${course.courseCode}`}
      data-mode={predictor ? 'predictor' : 'actual'}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-dlsu-data text-sm font-semibold tabular-nums text-ink">
              {course.courseCode}
              <span className="ml-1 text-xs font-normal text-ink-muted">{unitsLabel}</span>
            </span>
            <span className="dlsu-micro-badge rounded border border-subtle bg-elevated text-ink-secondary">
              {categoryBadgeLabel(course.category)}
            </span>
            {untaken && !predictor ? (
              <span className="dlsu-micro-badge rounded border border-subtle bg-canvas text-ink-muted">
                {course.actualGrade === 'UNKNOWN' ? 'UNKNOWN' : 'UNTAKEN'}
              </span>
            ) : null}
            {untaken && predictor && course.predictedGrade !== null ? (
              <span
                className={`dlsu-micro-badge flex items-center gap-0.5 rounded border ${
                  course.predictionSource === 'SMART_ADVISOR'
                    ? 'border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]'
                    : 'border-brand-secondary bg-brand-tint text-brand-tintText'
                }`}
                data-testid="prediction-badge"
                title={
                  course.predictionSource === 'SMART_ADVISOR'
                    ? 'Advisor target grade — not yet official'
                    : 'Manual what-if prediction'
                }
              >
                {course.predictionSource === 'SMART_ADVISOR' ? (
                  <Sparkles size={9} />
                ) : null}
                {course.predictionSource === 'SMART_ADVISOR'
                  ? 'ADVISOR TARGET'
                  : 'PREDICTED'}
              </span>
            ) : null}
            {!course.isAcademic && course.units > 0 ? (
              <span
                className="dlsu-micro-badge rounded border border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]"
                title="Non-academic units — shown in ( ) and excluded from GPA math"
              >
                NON-ACAD
              </span>
            ) : null}
            {course.isInferred ? (
              <span
                className="dlsu-micro-badge rounded border border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]"
                title="Inferred from your official Term GPA by the reverse-solver — edit the grade dropdown to override"
                data-testid="inferred-badge"
              >
                INFERRED (NGS)
              </span>
            ) : null}
            {course.cblGroup ? (
              <span
                className="dlsu-micro-badge rounded border border-[var(--edge-coreq)] bg-brand-tint text-brand-tintText"
                title={`Corequisite group: ${course.cblGroup}`}
              >
                CBL
              </span>
            ) : null}
            {course.isShiftedOutCourse ? (
              <span
                className="dlsu-micro-badge rounded border border-strong bg-elevated text-ink-muted"
                title="Sec. 2.5.2 shiftee credit — counts in CGPA, excluded from the failure cap"
              >
                SHIFTED
              </span>
            ) : null}
            {course.creditOrigin !== 'DLSU' ? (
              <span
                className="dlsu-micro-badge rounded border border-subtle bg-elevated text-ink-secondary"
                title="Excluded from DLSU GPA; counts toward earned units (Sec. 10.7–10.8)"
              >
                {course.creditOrigin === 'TRANSFER_CREDITED' ? 'TRANSFER' : 'CROSS-ENROLLED'}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-xs text-ink-muted" title={course.title}>
            {course.title}
          </p>
          {untaken && !predictor && course.actualGrade === 'PENDING' ? (
            <button
              type="button"
              onClick={() => setMode('PREDICTOR')}
              className="mt-1 text-[11px] font-medium text-brand-secondary underline-offset-2 hover:underline"
            >
              Switch to Prediction Mode to simulate this course…
            </button>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {lock?.locked ? (
            <span
              className="flex items-center gap-1 rounded-lg border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-2 py-1 text-xs font-semibold text-[var(--status-fail-text)]"
              title={lock.reasons.map((r) => r.detail).join('\n')}
              data-testid="course-lock-badge"
            >
              <Lock size={11} />
              LOCKED
            </span>
          ) : null}
          {!untaken && !historyUnlocked ? (
            <span
              className="flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2 py-1 text-xs font-medium text-ink-muted"
              title="Official transcript grade — protected from Predictor mode"
              data-testid="hard-truth-lock"
            >
              <Lock size={11} />
              <span className={gradeToneClasses(course.actualGrade).includes('fail') ? 'text-[var(--status-fail-text)]' : ''}>
                {gradeOptionLabel(course.actualGrade)}
              </span>
            </span>
          ) : null}
          <select
            aria-label={`Grade for ${course.courseCode}`}
            className={`rounded-lg border px-2 py-1 font-dlsu-data text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-secondary ${gradeToneClasses(effectiveGrade)} ${
              selectEnabled ? '' : 'cursor-not-allowed opacity-70'
            }`}
            value={String(effectiveGrade)}
            disabled={!selectEnabled}
            onChange={(e) => handleGradeChange(e.target.value)}
          >
            {options.map((g) => (
              <option key={String(g)} value={String(g)}>
                {gradeOptionLabel(g)}
              </option>
            ))}
            {!options.some((g) => String(g) === String(effectiveGrade)) ? (
              <option value={String(effectiveGrade)}>
                {gradeOptionLabel(effectiveGrade)}
              </option>
            ) : null}
          </select>
          {!untaken ? (
            <button
              type="button"
              onClick={() => setHistoryUnlocked((u) => !u)}
              className="rounded-lg border border-strong p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
              title={
                historyUnlocked
                  ? 'Re-lock this official grade'
                  : 'Unlock editing of a past transcript grade (use sparingly — corrections only)'
              }
              data-testid={`unlock-actual-${course.attemptId}`}
              aria-label={historyUnlocked ? 'Lock actual grade' : 'Unlock / edit actual grade'}
            >
              {historyUnlocked ? <LockOpen size={13} /> : <Unlock size={13} />}
            </button>
          ) : null}
          {isFailedAttempt(course) && onRetake ? (
            <button
              type="button"
              onClick={() => onRetake(course)}
              className="flex items-center gap-1 rounded-lg border border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] px-2 py-1 text-xs font-semibold text-[var(--status-defer-text)] transition-colors hover:bg-elevated"
              title="Schedule a retake in a later term (the failed attempt is preserved)"
              data-testid="retake-button"
            >
              <RotateCcw size={12} />
              RETAKE
            </button>
          ) : null}
          {deleteConfirming ? (
            <div
              role="group"
              aria-label={`Confirm delete ${course.courseCode}`}
              data-testid={`delete-confirm-${course.attemptId}`}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/60 px-2 py-1"
            >
              <span className="text-xs font-semibold text-[var(--status-fail-text)]">
                Delete {course.courseCode}?
              </span>
              <button
                type="button"
                onClick={() => {
                  removeCourse(termId, course.attemptId);
                  onAskDelete?.(null);
                }}
                className="rounded-md bg-red-600 px-2 py-0.5 text-xs font-semibold text-white transition-colors hover:bg-red-500"
                data-testid={`delete-yes-${course.attemptId}`}
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => onAskDelete?.(null)}
                className="rounded-md border border-red-500/40 px-2 py-0.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-red-900/40 hover:text-ink"
                data-testid={`delete-no-${course.attemptId}`}
              >
                No
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAskDelete?.(course.attemptId)}
              className="rounded-lg border border-strong p-1.5 text-ink-muted transition-colors hover:border-[var(--status-fail-border)] hover:text-[var(--status-fail-text)]"
              aria-label={`Remove ${course.courseCode}`}
              data-testid={`delete-request-${course.attemptId}`}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {lock?.locked && lock.reasons.length > 0 ? (
        <p className="mt-1.5 flex items-start gap-1 text-xs text-[var(--status-fail-text)]" role="alert">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          <span>{lock.reasons[0]?.detail ?? 'Requisites not satisfied.'}</span>
        </p>
      ) : null}
    </motion.div>
  );
}
