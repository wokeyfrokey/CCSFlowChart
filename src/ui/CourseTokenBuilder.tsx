/**
 * ============================================================================
 * COURSE TOKEN BUILDER (src/ui/CourseTokenBuilder.tsx)
 * ----------------------------------------------------------------------------
 * Cascading [Prefix] → [Stem] → [Suffix] course composer (catalog-styled
 * dropdowns) with a custom-elective override toggle. Every option and every
 * resolved draft field (units, academic flag, category, grading type,
 * requisites) comes from CourseBuilderController/CatalogRepository — zero
 * hardcoded codes, zero math in the view.
 * ============================================================================
 */

import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BookPlus, PencilLine } from 'lucide-react';
import { DLSU_MOTION } from './motionTokens';
import { categoryBadgeLabel, formatUnits, shortTermLabel } from './presenters';
import { usePlan } from './PlanProvider';

export function CourseTokenBuilder() {
  const { controller, plan, addCourse } = usePlan();
  const reduced = useReducedMotion();

  const [prefix, setPrefix] = useState('');
  const [stem, setStem] = useState('');
  const [suffix, setSuffix] = useState('');
  const [customMode, setCustomMode] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [termId, setTermId] = useState('');

  const priorityPrefixes = useMemo(() => {
    const spec = controller
      .getAcademicPlans(plan.collegeCode, plan.programCode)
      .find((p) => p.academicPlanCode === plan.academicPlanCode);
    return spec?.priorityPrefixes ?? [];
  }, [controller, plan.collegeCode, plan.programCode, plan.academicPlanCode]);

  const prefixes = useMemo(
    () => controller.getDropdownPrefixes(priorityPrefixes),
    [controller, priorityPrefixes],
  );
  const stems = useMemo(
    () => (prefix ? controller.getDropdownStems(prefix) : []),
    [controller, prefix],
  );
  const suffixes = useMemo(
    () => (prefix && stem ? controller.getDropdownSuffixes(prefix, stem) : []),
    [controller, prefix, stem],
  );

  // Cascading invalidation: choosing a prefix resets the stem & suffix.
  useEffect(() => {
    setStem((prev) => (stems.includes(prev) ? prev : ''));
  }, [stems]);
  useEffect(() => {
    setSuffix((prev) => (suffixes.includes(prev) ? prev : ''));
  }, [suffixes]);

  const sortedTerms = useMemo(
    () => [...plan.terms].sort((a, b) => a.order - b.order),
    [plan.terms],
  );
  useEffect(() => {
    const firstTerm = sortedTerms[0];
    if (firstTerm && !termId) setTermId(firstTerm.termId);
  }, [sortedTerms, termId]);

  const draft = useMemo(() => {
    if (customMode) {
      const trimmed = customCode.trim().toUpperCase();
      if (!trimmed) return null;
      return controller.assembleCourseDraft({
        prefix: '',
        stem: '',
        suffix: '',
        customOverride: trimmed,
      });
    }
    if (!prefix) return null;
    return controller.assembleCourseDraft({ prefix, stem, suffix });
  }, [controller, customMode, customCode, prefix, stem, suffix]);

  const canAdd = Boolean(draft && termId);

  const handleAdd = (): void => {
    if (!draft || !termId) return;
    addCourse(termId, draft.profile);
    if (customMode) setCustomCode('');
  };

  const selectClass =
    'rounded-lg border border-strong bg-surface px-3 py-2 font-dlsu-data text-sm text-ink outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-secondary disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <section
      className="rounded-2xl border border-subtle bg-canvas p-4"
      aria-label="Course token builder"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-header text-lg font-semibold text-ink">
          <BookPlus size={17} className="mr-1.5 inline-block text-brand" />
          Add a Course
        </h2>
        <button
          type="button"
          onClick={() => setCustomMode((m) => !m)}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
            customMode
              ? 'border-brand bg-brand text-white'
              : 'border-strong bg-surface text-ink-secondary hover:bg-elevated'
          }`}
          aria-pressed={customMode}
          data-testid="custom-elective-toggle"
        >
          <PencilLine size={12} />
          {customMode ? 'Custom elective: ON' : 'Custom elective'}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {customMode ? (
          <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary">
            Custom course code
            <input
              type="text"
              value={customCode}
              onChange={(e) => setCustomCode(e.target.value)}
              placeholder="e.g. CBLAW30 or FREE-ELEC"
              className={`${selectClass} w-56`}
              data-testid="custom-code-input"
            />
          </label>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary">
              Prefix
              <select
                className={selectClass}
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                data-testid="prefix-select"
              >
                <option value="">[Prefix]</option>
                {prefixes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <span className="pb-2 font-header text-lg text-ink-muted">+</span>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary">
              Stem
              <select
                className={selectClass}
                value={stem}
                onChange={(e) => setStem(e.target.value)}
                disabled={!prefix || stems.length === 0}
                data-testid="stem-select"
              >
                <option value="">[Stem]</option>
                {stems.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <span className="pb-2 font-header text-lg text-ink-muted">+</span>
            <label className="flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary">
              Suffix
              <select
                className={selectClass}
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                disabled={!stem || suffixes.length === 0}
                data-testid="suffix-select"
              >
                <option value="">[Suffix]</option>
                {suffixes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <label className="ml-auto flex flex-col gap-1 text-xs font-medium uppercase tracking-wide text-ink-secondary">
          Term
          <select
            className={selectClass}
            value={termId}
            onChange={(e) => setTermId(e.target.value)}
            data-testid="target-term-select"
          >
            {sortedTerms.map((term) => (
              <option key={term.termId} value={term.termId}>
                {term.isLOA ? 'LOA · ' : ''}
                {shortTermLabel(term)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {draft ? (
        <motion.div
          initial={reduced ? undefined : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-strong bg-surface p-3"
          data-testid="course-draft-preview"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-dlsu-data text-base font-semibold tabular-nums text-ink">
                {draft.code}
              </span>
              <span className="dlsu-micro-badge rounded border border-subtle bg-elevated text-ink-secondary">
                {categoryBadgeLabel(draft.category)}
              </span>
              <span className="dlsu-micro-badge rounded border border-subtle bg-elevated text-ink-secondary">
                {draft.profile.source === 'OFFICIAL_CATALOG'
                  ? 'CATALOG'
                  : 'CUSTOM'}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {draft.suggestedTitle} ·{' '}
              {formatUnits(draft.defaultUnits, draft.isAcademic)} units ·{' '}
              {draft.gradingType.replace(/_/g, ' ').toLowerCase()}
              {draft.profile.suggestedHardPrereqs.length > 0
                ? ` · prereqs: ${draft.profile.suggestedHardPrereqs.join(', ')}`
                : ''}
              {draft.profile.suggestedCoReqs.length > 0
                ? ` · co-reqs: ${draft.profile.suggestedCoReqs.join(', ')}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleAdd}
            disabled={!canAdd}
            data-testid="add-course-button"
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add to {termId ? shortTermLabel({ termId, label: '', isLOA: false }) : 'term'}
          </button>
        </motion.div>
      ) : (
        <p className="mt-3 text-xs text-ink-muted" data-testid="course-draft-empty">
          {customMode
            ? 'Type a custom or elective course code to preview its resolved units and grading.'
            : 'Pick a prefix to begin — stems and suffixes cascade from the registry grammar.'}
        </p>
      )}
    </section>
  );
}
