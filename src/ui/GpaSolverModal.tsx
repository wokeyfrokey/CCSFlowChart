/**
 * ============================================================================
 * TERM GPA REVERSE-SOLVER MODAL (src/ui/GpaSolverModal.tsx)
 * ----------------------------------------------------------------------------
 * Three-step drawer for students who know their official (float) Term GPA but
 * are missing individual grades:
 *   1. Select unknown courses (auto-checked for courses marked '?', toggling
 *      any GPA-bearing course treats it as unknown for the solve).
 *   2. Enter the official Term GPA as a strict float (step 0.001).
 *   3. Review every matching DLSU-grade combination (exact float GPA +
 *      residual) and Apply one — writes the discrete grades as inferred
 *      history (INFERRED badge) through the APPLY_INFERRED reducer, which
 *      instantly refreshes term metrics, the bottom ACTUAL/PROJECTED bar,
 *      localStorage persistence and JSON export.
 * All math lives in engine/termGpaSolver — this file is pure wiring.
 * ============================================================================
 */

import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Calculator, X } from 'lucide-react';
import type { TermTab } from '../types/curriculum';
import { isGpaBearing, solveTermGpa } from '../engine/termGpaSolver';
import { DLSU_MOTION } from './motionTokens';
import { gradeOptionLabel, shortTermLabel } from './presenters';
import { usePlan } from './PlanProvider';

export interface GpaSolverModalProps {
  term: TermTab;
  initialUnknownIds?: readonly string[];
  initialGpaText?: string;
  onClose: () => void;
}

const MAX_VISIBLE_COMBOS = 8;

export function GpaSolverModal({
  term,
  initialUnknownIds,
  initialGpaText,
  onClose,
}: GpaSolverModalProps) {
  const { applyInferredGrades } = usePlan();
  const reduced = useReducedMotion();

  const bearing = useMemo(() => term.courses.filter(isGpaBearing), [term.courses]);
  const [unknownIds, setUnknownIds] = useState<ReadonlySet<string>>(() => {
    if (initialUnknownIds && initialUnknownIds.length > 0) {
      return new Set(initialUnknownIds);
    }
    return new Set(
      term.courses
        .filter((c) => c.actualGrade === 'UNKNOWN')
        .map((c) => c.attemptId),
    );
  });
  const [gpaText, setGpaText] = useState(initialGpaText ?? '');

  const solved = useMemo(() => {
    if (!gpaText.trim() || unknownIds.size === 0) return null;
    return solveTermGpa(term.courses, unknownIds, gpaText);
  }, [term.courses, unknownIds, gpaText]);

  const toggleUnknown = (attemptId: string): void => {
    const next = new Set(unknownIds);
    if (next.has(attemptId)) next.delete(attemptId);
    else next.add(attemptId);
    setUnknownIds(next);
  };

  const handleApply = (index: number): void => {
    const combo = solved?.combinations?.[index];
    if (!combo) return;
    applyInferredGrades(term.termId, combo.grades);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Term GPA reverse-solver for ${shortTermLabel(term)}`}
      data-testid="gpa-solver-dialog"
      onClick={onClose}
    >
      <motion.div
        initial={reduced ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
        className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-strong bg-surface p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-header text-lg font-semibold text-ink">
              <Calculator size={16} className="mr-1.5 inline-block text-brand" />
              Solve Missing Grades — {shortTermLabel(term)}
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              Know your official Term GPA but missing individual grades? Recover
              every valid DLSU grade combination for the unknown courses.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close solver"
            className="rounded-lg border border-strong p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        {/* Step 1 — select unknown courses --------------------------------- */}
        <section className="mt-4" aria-label="Step 1: select unknown courses">
          <h4 className="font-header text-sm font-semibold text-ink-secondary">
            1 · Unknown courses
          </h4>
          {bearing.length === 0 ? (
            <p className="mt-2 text-xs text-ink-muted">
              No GPA-bearing courses in this term yet — non-academic
              (parenthesized) units and PENDING rows never enter the TGPA.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {bearing.map((course) => {
                const checked = unknownIds.has(course.attemptId);
                return (
                  <li key={course.attemptId}>
                    <label
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors ${
                        checked
                          ? 'border-brand-secondary bg-brand-tint text-ink'
                          : 'border-strong bg-canvas text-ink-secondary hover:bg-elevated'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUnknown(course.attemptId)}
                        className="accent-[var(--brand-primary)]"
                        data-testid={`gpa-solver-check-${course.attemptId}`}
                      />
                      <span className="font-dlsu-data font-semibold tabular-nums">
                        {course.courseCode}
                      </span>
                      <span className="font-dlsu-data text-xs text-ink-muted">
                        {course.units}u
                      </span>
                      <span className="ml-auto font-dlsu-data text-xs tabular-nums text-ink-muted">
                        {checked
                          ? '?'
                          : gradeOptionLabel(course.actualGrade as never)}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Step 2 — official float GPA ------------------------------------ */}
        <section className="mt-4" aria-label="Step 2: official Term GPA">
          <h4 className="font-header text-sm font-semibold text-ink-secondary">
            2 · Official Term GPA
          </h4>
          <label className="mt-2 flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary">
            Term GPA (exact — matching 2 decimals needs 2 decimals)
            <input
              type="number"
              step="0.001"
              min="0"
              max="4"
              placeholder="e.g. 2.983"
              value={gpaText}
              onChange={(e) => setGpaText(e.target.value)}
              className="w-44 rounded-lg border border-strong bg-canvas px-3 py-2 font-dlsu-data text-sm tabular-nums text-ink outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-secondary"
              data-testid="gpa-solver-input"
            />
          </label>
        </section>

        {/* Step 3 — results ------------------------------------------------ */}
        {solved ? (
          <section className="mt-4" aria-label="Step 3: results">
            <h4 className="font-header text-sm font-semibold text-ink-secondary">
              3 · Matches
            </h4>
            {!solved.ok ? (
              <p
                className="mt-2 rounded-lg border border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] px-3 py-2 text-xs text-[var(--status-defer-text)]"
                role="alert"
                data-testid="gpa-solver-error"
              >
                {solved.error}
              </p>
            ) : (
              <>
                <p className="mt-1 text-[11px] text-ink-muted" data-testid="gpa-solver-meta">
                  U_total {solved.totalUnits?.toFixed(1).replace(/\.0$/, '')}u ·
                  known QP {solved.knownQualityPoints?.toFixed(1).replace(/\.0$/, '')} ·
                  ε ±{solved.epsilon}
                </p>
                {solved.combinations && solved.combinations.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {solved.combinations.slice(0, MAX_VISIBLE_COMBOS).map((combo, i) => (
                      <li
                        key={`${combo.exactGpa}-${i}`}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-strong bg-canvas px-3 py-2"
                        data-testid={`gpa-solver-combo-${i}`}
                      >
                        {Object.entries(combo.grades).map(([attemptId, grade]) => {
                          const course = bearing.find((c) => c.attemptId === attemptId);
                          return (
                            <span
                              key={attemptId}
                              className="dlsu-micro-badge rounded border border-brand-secondary bg-brand-tint text-brand-tintText"
                            >
                              {course?.courseCode ?? '?'} ={' '}
                              {grade.toFixed(1)}
                            </span>
                          );
                        })}
                        <span className="font-dlsu-data text-xs tabular-nums text-ink-secondary">
                          {combo.exactGpa.toFixed(3)}
                        </span>
                        <span className="font-dlsu-data text-[10px] tabular-nums text-ink-muted">
                          Δ {combo.residual.toFixed(4)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleApply(i)}
                          className="ml-auto rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
                          data-testid={`gpa-solver-apply-${i}`}
                        >
                          Apply
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p
                    className="mt-2 rounded-lg border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-3 py-2 text-xs text-[var(--status-fail-text)]"
                    data-testid="gpa-solver-range"
                  >
                    No DLSU grade combination reaches{' '}
                    {solved.targetGpa?.toFixed(3)} with these locked grades — the
                    achievable float range is{' '}
                    <strong>{solved.minGpa?.toFixed(3)}</strong> to{' '}
                    <strong>{solved.maxGpa?.toFixed(3)}</strong>. Check the
                    unknown-course selection or the entered GPA.
                  </p>
                )}
              </>
            )}
          </section>
        ) : null}
      </motion.div>
    </div>
  );
}
