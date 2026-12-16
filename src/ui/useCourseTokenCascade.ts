/**
 * ============================================================================
 * COURSE TOKEN CASCADE HOOK (src/ui/useCourseTokenCascade.ts)
 * ----------------------------------------------------------------------------
 * Single source of truth for the [Prefix] → [Stem] → [Suffix] cascading
 * dropdown state shared by BOTH course-entry points: the global
 * CourseTokenBuilder panel and the per-term InlineAddCourseCard. Every option
 * list and the resolved draft come from CourseBuilderController (registry
 * grammar) — zero hardcoded codes, zero math in the view layer.
 * ============================================================================
 */

import { useEffect, useMemo, useState } from 'react';
import type { AssembledCourseDraft } from '../controllers/courseBuilderController';
import { usePlan } from './PlanProvider';

export interface CourseTokenCascade {
  prefix: string;
  setPrefix: (value: string) => void;
  stem: string;
  setStem: (value: string) => void;
  suffix: string;
  setSuffix: (value: string) => void;
  prefixes: readonly string[];
  stems: readonly string[];
  suffixes: readonly string[];
  /** Registry-resolved draft for the current selection (null until valid). */
  draft: AssembledCourseDraft | null;
  /** True once a concrete course code resolves from the cascade. */
  canAdd: boolean;
  /** Reset all three dropdowns (used on submit / cancel). */
  reset: () => void;
}

export function useCourseTokenCascade(): CourseTokenCascade {
  const { controller, plan } = usePlan();

  const [prefix, setPrefix] = useState('');
  const [stem, setStem] = useState('');
  const [suffix, setSuffix] = useState('');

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

  const draft = useMemo(() => {
    if (!prefix) return null;
    return controller.assembleCourseDraft({ prefix, stem, suffix });
  }, [controller, prefix, stem, suffix]);

  const reset = (): void => {
    setPrefix('');
    setStem('');
    setSuffix('');
  };

  return {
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
    canAdd: draft !== null,
    reset,
  };
}
