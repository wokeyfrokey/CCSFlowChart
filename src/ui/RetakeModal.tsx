/**
 * ============================================================================
 * RETAKE MODAL (src/ui/RetakeModal.tsx)
 * ----------------------------------------------------------------------------
 * Schedules a re-enrollment attempt for a failed course. Per Sec. 10.17.3 the
 * original failed attempt row stays in history (the 0.0 keeps weight in the
 * CGPA); the controller reducer appends a NEW attempt row in the chosen later
 * term. A retake graded >= 2.5 forgives the failed units against the college
 * accumulation cap (computed by the engine, never here).
 * ============================================================================
 */

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { RotateCcw, X } from 'lucide-react';
import type { CourseEntry, GradeValue } from '../types/curriculum';
import { DLSU_MOTION } from './motionTokens';
import { shortTermLabel } from './presenters';
import { usePlan } from './PlanProvider';

export interface RetakeModalProps {
  sourceTermId: string;
  course: CourseEntry;
  onClose: () => void;
}

const RETAKE_GRADE_PRESETS: readonly { label: string; grade: GradeValue }[] = [
  { label: 'Plan it (PENDING)', grade: 'PENDING' },
  { label: 'What-if: 3.0', grade: 3.0 },
  { label: 'What-if: 2.5 (redeems cap units)', grade: 2.5 },
  { label: 'What-if: 2.0', grade: 2.0 },
];

export function RetakeModal({ sourceTermId, course, onClose }: RetakeModalProps) {
  const { plan, retakeCourse } = usePlan();
  const reduced = useReducedMotion();
  const sourceTerm = plan.terms.find((t) => t.termId === sourceTermId);
  const laterTerms = plan.terms
    .filter((t) => (sourceTerm ? t.order > sourceTerm.order : true))
    .sort((a, b) => a.order - b.order);

  const [targetTermId, setTargetTermId] = useState<string>(
    laterTerms[0]?.termId ?? '',
  );
  const [gradePreset, setGradePreset] = useState(0);

  const confirm = (): void => {
    if (!targetTermId) return;
    const preset = RETAKE_GRADE_PRESETS[gradePreset];
    retakeCourse(
      sourceTermId,
      course.attemptId,
      targetTermId,
      preset && preset.grade !== 'PENDING' ? preset.grade : undefined,
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Retake ${course.courseCode}`}
      onClick={onClose}
    >
      <motion.div
        initial={reduced ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
        className="w-full max-w-md rounded-2xl border border-strong bg-surface p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-header text-lg font-semibold text-ink">
              <RotateCcw size={16} className="mr-1.5 inline-block" />
              Retake {course.courseCode}
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              The failed attempt ({String(course.actualGrade)}) in{' '}
              {sourceTerm ? shortTermLabel(sourceTerm) : '—'} stays on the
              transcript. A new attempt is scheduled below; grading it 2.5 or
              higher redeems its units against the college failure cap
              (Handbook Sec. 10.17.3).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close retake dialog"
            className="rounded-lg p-1 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-ink-secondary">
          New term
          <select
            data-testid="retake-term-select"
            className="mt-1 w-full rounded-lg border border-strong bg-surface px-3 py-2 font-dlsu-data text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-secondary"
            value={targetTermId}
            onChange={(e) => setTargetTermId(e.target.value)}
          >
            {laterTerms.length === 0 ? (
              <option value="">No later terms — add one first</option>
            ) : null}
            {laterTerms.map((term) => (
              <option key={term.termId} value={term.termId}>
                {term.isLOA ? 'LOA · ' : ''}
                {shortTermLabel(term)} · {term.label}
              </option>
            ))}
          </select>
        </label>

        <label className="mt-3 block text-xs font-medium uppercase tracking-wide text-ink-secondary">
          Grade for the retake row
          <select
            data-testid="retake-grade-select"
            className="mt-1 w-full rounded-lg border border-strong bg-surface px-3 py-2 font-dlsu-data text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-secondary"
            value={gradePreset}
            onChange={(e) => setGradePreset(Number(e.target.value))}
          >
            {RETAKE_GRADE_PRESETS.map((preset, index) => (
              <option key={preset.label} value={index}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-strong px-4 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-elevated"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!targetTermId}
            data-testid="retake-confirm"
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Schedule retake
          </button>
        </div>
      </motion.div>
    </div>
  );
}
