/**
 * ============================================================================
 * INLINE ADD COURSE CARD (src/ui/InlineAddCourseCard.tsx)
 * ----------------------------------------------------------------------------
 * Full-width action card pinned under the last course card of an active term
 * tab. Collapsed: a dashed ghost card ("+ Add a course to Y1·T1"). Expanded:
 * the same registry-driven [Prefix] + [Stem] + [Suffix] cascade as the global
 * CourseTokenBuilder (shared useCourseTokenCascade hook), pre-bound to this
 * term, with Add Course / Cancel actions. Adding dispatches the normal
 * ADD_COURSE reducer path (PENDING / untaken defaults via buildCourseEntry),
 * so term summaries, GPA math, persistence and JSON export stay in sync for
 * free. Hidden on the "All Terms (Journey)" overview by its parent.
 * ============================================================================
 */

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Plus, X } from 'lucide-react';
import type { TermTab } from '../types/curriculum';
import { DLSU_MOTION } from './motionTokens';
import { formatUnits, shortTermLabel } from './presenters';
import { usePlan } from './PlanProvider';
import { useCourseTokenCascade } from './useCourseTokenCascade';

const selectClass =
  'min-w-0 flex-1 rounded-lg border border-strong bg-surface px-2.5 py-1.5 font-dlsu-data text-sm text-ink outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-secondary disabled:cursor-not-allowed disabled:opacity-50';
const labelClass =
  'flex min-w-[7rem] flex-1 flex-col gap-1 text-[10px] font-medium uppercase tracking-wide text-ink-secondary';

export function InlineAddCourseCard({ term }: { term: TermTab }) {
  const { addCourse } = usePlan();
  const reduced = useReducedMotion();
  const cascade = useCourseTokenCascade();
  const {
    prefix,
    setPrefix,
    stem,
    setStem,
    suffix,
    setSuffix,
    prefixes,
    stems,
    suffixes,
    draft,
    canAdd,
    reset,
  } = cascade;
  const [expanded, setExpanded] = useState(false);

  const collapse = (): void => {
    reset();
    setExpanded(false);
  };

  const handleAdd = (): void => {
    if (!draft) return;
    addCourse(term.termId, draft.profile);
    collapse();
  };

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        data-testid={`inline-add-course-${term.termId}`}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-800/70 bg-emerald-950/20 p-3 text-sm font-medium text-ink-secondary shadow-sm transition-colors hover:border-emerald-500/60 hover:bg-emerald-900/25 hover:text-ink"
      >
        <Plus size={15} className="text-brand-secondary" />
        Add a course to {shortTermLabel(term)}
      </button>
    );
  }

  return (
    <motion.div
      initial={reduced ? undefined : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
      data-testid={`inline-add-form-${term.termId}`}
      className="w-full rounded-xl border border-strong bg-surface p-3 shadow-sm"
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className={labelClass}>
          Prefix
          <select
            className={selectClass}
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            data-testid={`inline-prefix-select-${term.termId}`}
          >
            <option value="">[Prefix]</option>
            {prefixes.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <span className="pb-1.5 font-header text-lg text-ink-muted">+</span>
        <label className={labelClass}>
          Stem
          <select
            className={selectClass}
            value={stem}
            onChange={(e) => setStem(e.target.value)}
            disabled={!prefix || stems.length === 0}
            data-testid={`inline-stem-select-${term.termId}`}
          >
            <option value="">[Stem]</option>
            {stems.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <span className="pb-1.5 font-header text-lg text-ink-muted">+</span>
        <label className={labelClass}>
          Suffix
          <select
            className={selectClass}
            value={suffix}
            onChange={(e) => setSuffix(e.target.value)}
            disabled={!stem || suffixes.length === 0}
            data-testid={`inline-suffix-select-${term.termId}`}
          >
            <option value="">[Suffix]</option>
            {suffixes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleAdd}
            disabled={!canAdd}
            data-testid={`inline-add-confirm-${term.termId}`}
            className="rounded-lg bg-brand px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add Course
          </button>
          <button
            type="button"
            onClick={collapse}
            aria-label="Cancel adding a course"
            data-testid={`inline-add-cancel-${term.termId}`}
            className="flex items-center gap-1 rounded-lg border border-strong px-2.5 py-2 text-sm text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={13} />
            Cancel
          </button>
        </div>
      </div>
      {draft ? (
        <p
          className="mt-2 truncate text-xs text-ink-muted"
          data-testid={`inline-add-draft-${term.termId}`}
        >
          <span className="font-dlsu-data font-semibold tabular-nums text-ink-secondary">
            {draft.code}
          </span>{' '}
          · {draft.suggestedTitle} ·{' '}
          {formatUnits(draft.defaultUnits, draft.isAcademic)} units
        </p>
      ) : (
        <p className="mt-2 text-xs text-ink-muted">
          Pick a prefix — stems and suffixes cascade from the registry grammar.
        </p>
      )}
    </motion.div>
  );
}
