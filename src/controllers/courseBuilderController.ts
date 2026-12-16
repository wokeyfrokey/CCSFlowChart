/**
 * ============================================================================
 * COURSE BUILDER CONTROLLER (src/controllers/courseBuilderController.ts)
 * ----------------------------------------------------------------------------
 * Data-driven cascading dropdown controller + pure term-tab reducers.
 * Zero hardcoded course codes: every option comes from CatalogRepository and
 * prefix_grammar.json. Zero React / UI imports (MVC boundary rule).
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type {
  AvailableFlowchart,
  CollegeConfig,
  DegreePlanSpec,
  DegreeProgramSpec,
} from '../types/registry';
import type {
  AcademicNumericGrade,
  CourseCategory,
  CourseEntry,
  CreditOrigin,
  GradeValue,
  GradingType,
  PredictionSource,
  TermTab,
} from '../types/curriculum';
import {
  assembleCourseCode,
  isHardTruthFor,
  parseGradeInput,
  resolveCourseProfile,
  getAllowedGradeOptions,
  parseUnitsInput,
  type ResolvedCourseProfile,
  type ResolveCourseProfileInput,
  type TokenSelection,
} from './courseUnitResolver';

/* ---------------------------------------------------------------------------
 * Attempt ID generation (browser + Node-safe)
 * ------------------------------------------------------------------------- */

function newAttemptId(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `attempt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function allAttemptIds(terms: readonly TermTab[]): Set<string> {
  const ids = new Set<string>();
  for (const term of terms) {
    for (const c of term.courses) ids.add(c.attemptId);
  }
  return ids;
}

/* ---------------------------------------------------------------------------
 * Assembled draft shape (Part 1 compatibility + full profile)
 * ------------------------------------------------------------------------- */

export interface AssembledCourseDraft {
  code: string;
  suggestedTitle: string;
  defaultUnits: number;
  isAcademic: boolean;
  category: CourseCategory;
  gradingType: GradingType;
  profile: ResolvedCourseProfile;
}

/* ---------------------------------------------------------------------------
 * Controller class
 * ------------------------------------------------------------------------- */

export class CourseBuilderController {
  readonly repository: CatalogRepository;

  constructor(repository: CatalogRepository) {
    this.repository = repository;
  }

  /* ----- Tier 1: College -> Degree -> Academic Plan -> Flowchart ----- */

  getColleges(): readonly CollegeConfig[] {
    return this.repository.getColleges();
  }

  getProgramsByCollege(collegeId: string): readonly DegreeProgramSpec[] {
    return this.repository.getProgramsByCollege(collegeId);
  }

  getAcademicPlans(
    collegeId: string,
    programCode: string,
  ): readonly DegreePlanSpec[] {
    const wanted = programCode.trim().toUpperCase();
    const program = this.repository
      .getProgramsByCollege(collegeId)
      .find((p) => p.programCode.toUpperCase() === wanted);
    return program?.plans ?? [];
  }

  getAvailableFlowcharts(
    collegeId: string,
    programCode: string,
    academicPlanCode: string,
  ): readonly AvailableFlowchart[] {
    const wanted = academicPlanCode.trim().toUpperCase();
    const plan = this.getAcademicPlans(collegeId, programCode).find(
      (p) => p.academicPlanCode.toUpperCase() === wanted,
    );
    return plan?.availableFlowcharts ?? [];
  }

  getFlowchart(flowchartId: string) {
    return this.repository.getFlowchart(flowchartId);
  }

  getPolicy() {
    return this.repository.getPolicy();
  }

  /* ----- Tier 2: Prefix -> Stem -> Suffix cascading dropdowns ----- */

  /** All prefixes known to the grammar + repository, priority-ordered. */
  getDropdownPrefixes(priorityPrefixes: readonly string[] = []): string[] {
    const grammar = this.repository.getGrammar();
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (candidate: string): void => {
      const key = candidate.trim().toUpperCase();
      if (key === '' || seen.has(key)) return;
      seen.add(key);
      ordered.push(key);
    };

    for (const p of grammar.knownPrefixes) add(p);
    for (const p of Object.keys(grammar.cascading ?? {})) add(p);
    for (const p of Object.keys(grammar.prefixDefaults)) add(p);
    for (const p of this.repository.getAllPrefixes()) add(p);

    const priority = priorityPrefixes
      .map((p) => p.trim().toUpperCase())
      .filter((p) => seen.has(p));
    const prioritySet = new Set(priority);
    return [
      ...new Set(priority),
      ...ordered.filter((p) => !prioritySet.has(p)),
    ];
  }

  /** Choosing [Prefix] returns ONLY valid [Stems] for that prefix. */
  getDropdownStems(prefix: string): string[] {
    const normalized = prefix.trim().toUpperCase();
    const rule = this.repository.getCascadingRule(normalized);
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (s: string): void => {
      const key = s.trim().toUpperCase();
      if (seen.has(key)) return;
      seen.add(key);
      ordered.push(key);
    };
    for (const stem of Object.keys(rule?.stems ?? {})) add(stem);
    for (const stem of this.repository.getStemsForPrefix(normalized)) add(stem);
    return ordered;
  }

  getStemsForPrefix(prefix: string): string[] {
    return this.getDropdownStems(prefix);
  }

  /** Choosing [Prefix] + [Stem] returns ONLY valid [Suffixes]. */
  getDropdownSuffixes(prefix: string, stem: string): string[] {
    const normalizedPrefix = prefix.trim().toUpperCase();
    const normalizedStem = stem.trim().toUpperCase();
    const rule = this.repository.getCascadingRule(normalizedPrefix);
    const stemRule = rule?.stems[normalizedStem];
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (s: string): void => {
      const key = s.toUpperCase();
      if (seen.has(key)) return;
      seen.add(key);
      ordered.push(s);
    };
    for (const suffix of stemRule?.suffixes ?? []) add(suffix);
    for (const suffix of this.repository.getSuffixesForPrefixAndStem(
      normalizedPrefix,
      normalizedStem,
    )) {
      add(suffix);
    }
    return ordered;
  }

  getSuffixesForPrefixAndStem(prefix: string, stem: string): string[] {
    return this.getDropdownSuffixes(prefix, stem);
  }

  /* ----- Assembly + metadata resolution ----- */

  assembleCode(selection: Pick<TokenSelection, 'prefix' | 'stem' | 'suffix'>): string {
    return assembleCourseCode(this.repository, selection);
  }

  resolveCourseProfile(input: ResolveCourseProfileInput): ResolvedCourseProfile {
    return resolveCourseProfile(this.repository, input);
  }

  resolveCourseFromTokens(
    prefix: string,
    stem: string,
    suffix: string,
  ): ResolvedCourseProfile {
    const exact = this.repository.findExactByTokens(prefix, stem, suffix);
    if (exact) {
      return resolveCourseProfile(this.repository, { rawCode: exact.code });
    }
    return resolveCourseProfile(this.repository, { prefix, stem, suffix });
  }

  assembleCourseDraft(selection: TokenSelection): AssembledCourseDraft {
    const profile =
      selection.customOverride && selection.customOverride.trim().length > 0
        ? resolveCourseProfile(this.repository, {
            rawCode: selection.customOverride.trim().toUpperCase(),
          })
        : resolveCourseProfile(this.repository, {
            prefix: selection.prefix,
            stem: selection.stem,
            suffix: selection.suffix,
          });
    return {
      code: profile.code,
      suggestedTitle: profile.title,
      defaultUnits: profile.units,
      isAcademic: profile.isAcademic,
      category: profile.category,
      gradingType: profile.gradingType,
      profile,
    };
  }

  getAllowedGradesFor(profile: ResolvedCourseProfile): GradeValue[] {
    return getAllowedGradeOptions(profile);
  }

  /* ----- Helpers exposed for persistence/UI ----- */

  buildCourseEntry(
    profile: ResolvedCourseProfile,
    options: BuildCourseEntryOptions = {},
  ): CourseEntry {
    return buildCourseEntry(profile, options);
  }

  addCourse(
    terms: readonly TermTab[],
    termId: string,
    profile: ResolvedCourseProfile,
    options: BuildCourseEntryOptions = {},
  ): TermTab[] {
    return addCourseToTerm(terms, termId, profile, options);
  }

  updateCourse(
    terms: readonly TermTab[],
    termId: string,
    attemptId: string,
    patch: CourseEntryPatch,
  ): TermTab[] {
    return updateCourseInTerm(terms, termId, attemptId, patch);
  }

  removeCourse(
    terms: readonly TermTab[],
    termId: string,
    attemptId: string,
  ): TermTab[] {
    return removeCourseFromTerm(terms, termId, attemptId);
  }

  retakeCourse(
    terms: readonly TermTab[],
    sourceTermId: string,
    attemptId: string,
    targetTermId: string,
    options: RetakeOptions = {},
  ): TermTab[] {
    return retakeCourse(terms, sourceTermId, attemptId, targetTermId, options);
  }

  addTerm(terms: readonly TermTab[], input: AddTermInput = {}): TermTab[] {
    return addTerm(terms, input);
  }

  addLOATerm(
    terms: readonly TermTab[],
    input: Omit<AddTermInput, 'isLOA'> = {},
  ): TermTab[] {
    return addLOATerm(terms, input);
  }

  removeTerm(terms: readonly TermTab[], termId: string): TermTab[] {
    return removeTerm(terms, termId);
  }
}

/* ---------------------------------------------------------------------------
 * Pure term-tab state reducers / actions
 * ------------------------------------------------------------------------- */

export interface BuildCourseEntryOptions {
  grade?: GradeValue | string | number;
  attemptId?: string;
  predictedGrade?: GradeValue | null;
  predictionSource?: PredictionSource;
  isShiftedOutCourse?: boolean;
  countsTowardCurrentCurriculum?: boolean;
  creditOrigin?: CreditOrigin;
  isCrossEnrolledOrTransfer?: boolean;
  recordedAt?: string;
  /** Optional explicit unit override (already validated by resolver in UI). */
  unitsOverride?: { units: number; isParenthesized: boolean };
}

export type CourseEntryPatch = Partial<Omit<CourseEntry, 'attemptId'>>;

export function buildCourseEntry(
  profile: ResolvedCourseProfile,
  options: BuildCourseEntryOptions = {},
): CourseEntry {
  let units = profile.units;
  let isAcademic = profile.isAcademic;
  let category = profile.category;
  let gradingType = profile.gradingType;

  if (options.unitsOverride) {
    const parsed = parseUnitsInput(
      options.unitsOverride.isParenthesized
        ? `(${options.unitsOverride.units})`
        : options.unitsOverride.units,
    );
    if (parsed.units !== null) {
      units = parsed.units;
      if (parsed.isParenthesized) {
        isAcademic = false;
        category = units === 0 ? 'NON_ACADEMIC_ZERO' : 'NON_ACADEMIC_UNIT';
        gradingType = 'PASS_FAIL';
      }
    }
  }

  const actualGrade: GradeValue =
    options.grade === undefined ? 'PENDING' : parseGradeInput(options.grade);
  const isHardTruth = isHardTruthFor(actualGrade);
  const creditOrigin = options.creditOrigin ?? 'DLSU';

  return {
    attemptId: options.attemptId ?? newAttemptId(),
    courseCode: profile.code,
    courseCodeAliases: [...profile.aliases],
    title: profile.title,
    units,
    isAcademic,
    category,
    gradingType,
    ...(profile.cblGroup ? { cblGroup: profile.cblGroup } : {}),
    hardPrereqs: [...profile.suggestedHardPrereqs],
    softPrereqs: [...profile.suggestedSoftPrereqs],
    coReqs: [...profile.suggestedCoReqs],
    actualGrade,
    isHardTruth,
    ...(isHardTruth
      ? { hardTruthRecordedAt: options.recordedAt ?? new Date().toISOString() }
      : {}),
    predictedGrade: options.predictedGrade ?? null,
    predictionSource: options.predictionSource ?? 'NONE',
    isShiftedOutCourse: options.isShiftedOutCourse ?? false,
    countsTowardCurrentCurriculum: options.countsTowardCurrentCurriculum ?? true,
    creditOrigin,
    isCrossEnrolledOrTransfer:
      options.isCrossEnrolledOrTransfer ?? creditOrigin !== 'DLSU',
  };
}

export function addCourseToTerm(
  terms: readonly TermTab[],
  termId: string,
  profile: ResolvedCourseProfile,
  options: BuildCourseEntryOptions = {},
): TermTab[] {
  const target = terms.find((t) => t.termId === termId);
  if (!target) throw new Error(`Unknown term: ${termId}`);
  const entry = buildCourseEntry(profile, options);
  return terms.map((term) =>
    term.termId === termId
      ? { ...term, courses: [...term.courses, entry] }
      : term,
  );
}

export function updateCourseInTerm(
  terms: readonly TermTab[],
  termId: string,
  attemptId: string,
  patch: CourseEntryPatch,
): TermTab[] {
  const target = terms.find((t) => t.termId === termId);
  if (!target) throw new Error(`Unknown term: ${termId}`);
  return terms.map((term) => {
    if (term.termId !== termId) return term;
    return {
      ...term,
      courses: term.courses.map((course) => {
        if (course.attemptId !== attemptId) return course;
        const updated: CourseEntry = {
          ...course,
          ...patch,
          attemptId: course.attemptId,
        };
        if (Object.prototype.hasOwnProperty.call(patch, 'actualGrade')) {
          // 'PENDING' = not yet taken; 'UNKNOWN' = taken but ungraded — both
          // stay editable (not locked hard truths) until a real grade lands.
          updated.isHardTruth =
            updated.actualGrade !== 'PENDING' && updated.actualGrade !== 'UNKNOWN';
          if (updated.isHardTruth) {
            updated.hardTruthRecordedAt =
              patch.hardTruthRecordedAt ?? new Date().toISOString();
          } else {
            delete updated.hardTruthRecordedAt;
          }
        }
        return updated;
      }),
    };
  });
}

export function updateCourseGrade(
  terms: readonly TermTab[],
  termId: string,
  attemptId: string,
  grade: GradeValue | string | number,
): TermTab[] {
  // Any manual dropdown edit overwrites solver-written history.
  return updateCourseInTerm(terms, termId, attemptId, {
    actualGrade: parseGradeInput(grade),
    isInferred: false,
  });
}

/** Term GPA Reverse-Solver: writes a chosen combination of discrete DLSU
 *  grades as inferred history (isInferred badge survives until the student
 *  manually edits that course's grade). */
export function applyInferredGradesToTerm(
  terms: readonly TermTab[],
  termId: string,
  grades: Readonly<Record<string, AcademicNumericGrade>>,
): TermTab[] {
  let result: readonly TermTab[] = terms;
  for (const [attemptId, grade] of Object.entries(grades)) {
    result = updateCourseInTerm(result, termId, attemptId, {
      actualGrade: grade,
      isInferred: true,
    });
  }
  return result.map((term) => term);
}

export function removeCourseFromTerm(
  terms: readonly TermTab[],
  termId: string,
  attemptId: string,
): TermTab[] {
  const target = terms.find((t) => t.termId === termId);
  if (!target) throw new Error(`Unknown term: ${termId}`);
  return terms.map((term) =>
    term.termId === termId
      ? {
          ...term,
          courses: term.courses.filter((c) => c.attemptId !== attemptId),
        }
      : term,
  );
}

export interface RetakeOptions {
  grade?: GradeValue | string | number;
  attemptId?: string;
  recordedAt?: string;
}

/**
 * Creates a NEW enrollment attempt for a retake in `targetTermId`, preserving
 * the original failed attempt row (Handbook Sec. 10.17.3).
 */
export function retakeCourse(
  terms: readonly TermTab[],
  sourceTermId: string,
  attemptId: string,
  targetTermId: string,
  options: RetakeOptions = {},
): TermTab[] {
  const sourceTerm = terms.find((t) => t.termId === sourceTermId);
  if (!sourceTerm) throw new Error(`Unknown term: ${sourceTermId}`);
  const source = sourceTerm.courses.find((c) => c.attemptId === attemptId);
  if (!source) throw new Error(`Unknown course attempt: ${attemptId}`);
  const targetTerm = terms.find((t) => t.termId === targetTermId);
  if (!targetTerm) throw new Error(`Unknown target term: ${targetTermId}`);

  const existingIds = allAttemptIds(terms);
  let retakeId = options.attemptId ?? newAttemptId();
  if (options.attemptId !== undefined) {
    if (existingIds.has(retakeId)) {
      throw new Error(`Attempt ID already exists: ${retakeId}`);
    }
  } else {
    while (existingIds.has(retakeId)) retakeId = newAttemptId();
  }

  const actualGrade: GradeValue =
    options.grade === undefined ? 'PENDING' : parseGradeInput(options.grade);
  const isHardTruth = isHardTruthFor(actualGrade);
  const retakeEntry: CourseEntry = {
    ...source,
    attemptId: retakeId,
    actualGrade,
    isHardTruth,
    ...(isHardTruth
      ? { hardTruthRecordedAt: options.recordedAt ?? new Date().toISOString() }
      : {}),
    predictedGrade: null,
    predictionSource: 'NONE',
  };
  if (!isHardTruth) delete retakeEntry.hardTruthRecordedAt;

  return terms.map((term) =>
    term.termId === targetTermId
      ? { ...term, courses: [...term.courses, retakeEntry] }
      : term,
  );
}

/* ---------------------------------------------------------------------------
 * Dynamic term tabs (Year 5 / LOA / Summer / irregular)
 * ------------------------------------------------------------------------- */

export interface AddTermInput {
  termId?: string;
  label?: string;
  order?: number;
  academicYear?: string;
  isLOA?: boolean;
}

function defaultLabelForOrder(order: number): string {
  if (order <= 0) return `Term ${order}`;
  const year = Math.ceil(order / 3);
  const termInYear = ((order - 1) % 3) + 1;
  return `Y${year} · T${termInYear}`;
}

function defaultTermIdForOrder(order: number, isLOA: boolean): string {
  if (isLOA) return `loa-${order}`;
  if (order <= 0) return `term-${order}`;
  const year = Math.ceil(order / 3);
  const termInYear = ((order - 1) % 3) + 1;
  return `y${year}-t${termInYear}`;
}

export function addTerm(
  terms: readonly TermTab[],
  input: AddTermInput = {},
): TermTab[] {
  const maxOrder = terms.reduce((m, t) => Math.max(m, t.order), 0);
  const order = input.order ?? maxOrder + 1;
  const isLOA = input.isLOA ?? false;
  const autoTermId = defaultTermIdForOrder(order, isLOA);
  const existingIds = new Set(terms.map((t) => t.termId));
  let termId = input.termId ?? autoTermId;
  if (input.termId !== undefined) {
    if (existingIds.has(termId)) throw new Error(`Term already exists: ${termId}`);
  } else if (existingIds.has(termId)) {
    let suffix = 1;
    while (existingIds.has(`${autoTermId}-${suffix}`)) suffix += 1;
    termId = `${autoTermId}-${suffix}`;
  }
  const label =
    input.label ?? (isLOA ? 'Leave of Absence' : defaultLabelForOrder(order));
  const newTerm: TermTab = {
    termId,
    label,
    order,
    ...(input.academicYear !== undefined
      ? { academicYear: input.academicYear }
      : {}),
    isLOA,
    courses: [],
  };
  return [...terms, newTerm].sort((a, b) => a.order - b.order);
}

export function addLOATerm(
  terms: readonly TermTab[],
  input: Omit<AddTermInput, 'isLOA'> = {},
): TermTab[] {
  return addTerm(terms, { ...input, isLOA: true });
}

export function removeTerm(
  terms: readonly TermTab[],
  termId: string,
): TermTab[] {
  return terms.filter((t) => t.termId !== termId);
}

export function setTermLOA(
  terms: readonly TermTab[],
  termId: string,
  isLOA: boolean,
): TermTab[] {
  const target = terms.find((t) => t.termId === termId);
  if (!target) throw new Error(`Unknown term: ${termId}`);
  return terms.map((t) => (t.termId === termId ? { ...t, isLOA } : t));
}
