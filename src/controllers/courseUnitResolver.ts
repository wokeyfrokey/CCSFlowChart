/**
 * ============================================================================
 * COURSE UNIT RESOLVER (src/controllers/courseUnitResolver.ts) — Controller
 * ----------------------------------------------------------------------------
 * Pure, data-driven auto-unit / category / grade-scale resolver. Every course
 * code, unit weight and requisite lives in the registry JSON; this module only
 * queries CatalogRepository + prefix_grammar.json.
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type {
  CourseCategory,
  GradeValue,
  GradingType,
} from '../types/curriculum';

export type ResolvedCourseSource = 'OFFICIAL_CATALOG' | 'PREFIX_GRAMMAR_FALLBACK';

export const STANDARD_NUMERIC_GRADE_OPTIONS: readonly GradeValue[] = [
  'PENDING',
  'UNKNOWN',
  4.0,
  3.5,
  3.0,
  2.5,
  2.0,
  1.5,
  1.0,
  0.0,
  'DROPPED',
];

export const DEFERRED_GRADE_OPTIONS: readonly GradeValue[] = [
  'PENDING',
  'UNKNOWN',
  4.0,
  3.5,
  3.0,
  2.5,
  2.0,
  1.5,
  1.0,
  0.0,
  '9.9',
  'DROPPED',
];

export const PASS_FAIL_GRADE_OPTIONS: readonly GradeValue[] = [
  'PENDING',
  'UNKNOWN',
  'PASS',
  'FAIL',
  'DROPPED',
];

/** The set of numeric grades accepted by the canonical grade union. */
export const NUMERIC_GRADE_VALUES: readonly GradeValue[] = [
  4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0,
];

export interface ResolvedCourseProfile {
  source: ResolvedCourseSource;
  code: string;
  title: string;
  /** Alias kept for spec compatibility (`name` === `title`). */
  name: string;
  category: CourseCategory;
  units: number;
  /** e.g. "3" for academic; "(3)"/"(0)" for non-academic parenthesized units. */
  displayUnits: string;
  /** True only when counted in GPA honor points & denominator. */
  isAcademic: boolean;
  countsTowardDeansLoad: boolean;
  gradingType: GradingType;
  supportsDeferred99: boolean;
  allowedGrades: GradeValue[];
  cblGroup?: string;
  aliases: string[];
  suggestedHardPrereqs: string[];
  suggestedSoftPrereqs: string[];
  suggestedCoReqs: string[];
 /** Spec-compatible grouping of suggested requisites. */
  requisites: { hard: string[]; soft: string[]; co: string[] };
}

export interface TokenSelection {
  prefix: string;
  stem: string;
  suffix: string;
  customOverride?: string;
}

export interface ResolveCourseProfileInput {
  prefix?: string;
  stem?: string;
  suffix?: string;
  rawCode?: string;
  rawUnitsInput?: string | number;
  isMinorSlot?: boolean;
  isAcademicPassFail?: boolean;
}

/** Parses "3", 3, "(3)", "(0)" into a numeric value + parenthesized flag. */
export function parseUnitsInput(raw: string | number | undefined | null): {
  units: number | null;
  isParenthesized: boolean;
} {
  if (raw === undefined || raw === null) return { units: null, isParenthesized: false };
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { units: raw, isParenthesized: false } : { units: null, isParenthesized: false };
  }
  const text = raw.trim();
  if (text === '') return { units: null, isParenthesized: false };
  const parenthesized = /^\(\s*\d+(?:\.\d+)?\s*\)$/.test(text);
  const numeric = Number(text.replace(/[()]/g, '').trim());
  if (!Number.isFinite(numeric)) return { units: null, isParenthesized: false };
  return { units: numeric, isParenthesized: parenthesized };
}

/** Parses template grade notation into a canonical GradeValue. */
/** Hard-truth lock rule: a row becomes untouchable graded history only once
 *  a grade-bearing mark lands. 'PENDING' (not yet taken) and 'UNKNOWN'
 *  (taken, grade missing — the reverse-solver's variable) stay editable. */
export function isHardTruthFor(grade: GradeValue): boolean {
  return grade !== 'PENDING' && grade !== 'UNKNOWN';
}

export function parseGradeInput(raw: string | number | undefined | null): GradeValue {
  if (raw === undefined || raw === null) return 'PENDING';
  if (typeof raw === 'number') {
    if (raw === 9.9) return '9.9';
    const match = NUMERIC_GRADE_VALUES.find((v) => typeof v === 'number' && v === raw);
    if (match !== undefined) return match;
    throw new Error(`Invalid numeric grade value: ${String(raw)}`);
  }
  const text = raw.trim().toUpperCase();
  if (text === '' || text === '-' || text === '—' || text === 'PEND' || text === 'PENDING') {
    return 'PENDING';
  }
  if (text === 'P' || text === 'PASS' || text === 'PASSED') return 'PASS';
  if (text === 'F' || text === 'FAIL' || text === 'FAILED') return 'FAIL';
  if (text === 'DROPPED' || text === 'DROP' || text === 'W') return 'DROPPED';
  if (text === '?' || text === 'UNKNOWN' || text === 'UNKN') return 'UNKNOWN';
  if (text === '9.9') return '9.9';
  const numeric = Number(text);
  if (Number.isFinite(numeric)) {
    if (numeric === 9.9) return '9.9';
    const match = NUMERIC_GRADE_VALUES.find(
      (v) => typeof v === 'number' && v === numeric,
    );
    if (match !== undefined) return match;
  }
  throw new Error(`Invalid grade value: ${String(raw)}`);
}

/** Serializes a GradeValue back to the compact template representation. */
export function formatGradeValue(grade: GradeValue): string {
  if (grade === 'PASS') return 'P';
  if (grade === 'FAIL') return 'F';
  if (grade === 'PENDING') return 'PENDING';
  if (grade === 'UNKNOWN') return '?';
  if (grade === 'DROPPED') return 'DROPPED';
  if (grade === '9.9') return '9.9';
  return typeof grade === 'number' ? grade.toFixed(1) : String(grade);
}

/** Allowed dropdown grade options for a course profile. */
export function getAllowedGradeOptions(input: {
  isAcademic: boolean;
  category: CourseCategory;
  gradingType?: GradingType;
  supportsDeferred99?: boolean;
}): GradeValue[] {
  const { isAcademic, category, gradingType, supportsDeferred99 } = input;
  if (!isAcademic || category === 'ACADEMIC_PASS_FAIL' || gradingType === 'PASS_FAIL') {
    return [...PASS_FAIL_GRADE_OPTIONS];
  }
  if (
    supportsDeferred99 === true ||
    category === 'THESIS_PRACTICUM' ||
    gradingType === 'NUMERIC_WITH_DEFERRED'
  ) {
    return [...DEFERRED_GRADE_OPTIONS];
  }
  return [...STANDARD_NUMERIC_GRADE_OPTIONS];
}

/** Assembles `[Prefix] + [Stem] + [Suffix]` using grammar joiners. */
export function assembleCourseCode(
  repository: CatalogRepository,
  selection: Pick<TokenSelection, 'prefix' | 'stem' | 'suffix'>,
): string {
  const prefix = selection.prefix.trim().toUpperCase();
  const stem = selection.stem.trim().toUpperCase();
  const suffix = selection.suffix.trim().toUpperCase();
  const rule = repository.getCascadingRule(prefix);
  if (!rule) return `${prefix}${stem}${suffix}`;

  const stemRule = rule.stems[stem] ?? rule.stems[stem.toUpperCase()];
  const prefixJoiner = stemRule?.prefixJoiner ?? rule.prefixJoiner ?? '';
  const suffixJoiner = stemRule?.suffixJoiner ?? rule.suffixJoiner ?? '';

  let joinedStem = stem;
  if (prefixJoiner !== '' && !stem.startsWith(prefixJoiner)) {
    joinedStem = `${prefixJoiner}${stem}`;
  }
  let joinedSuffix = suffix;
  if (
    suffix !== '' &&
    suffixJoiner !== '' &&
    !suffix.startsWith(suffixJoiner)
  ) {
    joinedSuffix = `${suffixJoiner}${suffix}`;
  }
  return `${prefix}${joinedStem}${joinedSuffix}`;
}

/** Resolves units, academic flag, category, requisites and valid grade options. */
export function resolveCourseProfile(
  repository: CatalogRepository,
  input: ResolveCourseProfileInput,
): ResolvedCourseProfile {
  const rawCode = input.rawCode?.trim().toUpperCase();
  const selectionPrefix = (input.prefix ?? '').trim().toUpperCase();
  const selectionStem = (input.stem ?? '').trim().toUpperCase();
  const selectionSuffix = (input.suffix ?? '').trim().toUpperCase();

  const code =
    rawCode && rawCode.length > 0
      ? rawCode
      : assembleCourseCode(repository, {
          prefix: selectionPrefix,
          stem: selectionStem,
          suffix: selectionSuffix,
        });

  const def = repository.find(code);
  const tokenPrefix =
    selectionPrefix || repository.tokenize(code)?.prefix || '';
  const tokenized = repository.tokenizeTokens(code);
  const stem = selectionStem || tokenized?.stem || '';
  const suffix = selectionSuffix || tokenized?.suffix || '';

  let source: ResolvedCourseSource;
  let title: string;
  let units: number;
  let isAcademic: boolean;
  let category: CourseCategory;
  let gradingType: GradingType;
  let cblGroup: string | undefined;
  let aliases: string[];
  let suggestedHardPrereqs: string[];
  let suggestedSoftPrereqs: string[];
  let suggestedCoReqs: string[];

  if (def) {
    source = 'OFFICIAL_CATALOG';
    title = def.title;
    units = def.units;
    isAcademic = def.isAcademic;
    category = def.category;
    gradingType = def.gradingType;
    cblGroup = def.cblGroup;
    aliases = [...def.equivalents];
    suggestedHardPrereqs = [...def.requisites.hard];
    suggestedSoftPrereqs = [...def.requisites.soft];
    suggestedCoReqs = [...def.requisites.co];
  } else {
    source = 'PREFIX_GRAMMAR_FALLBACK';
    const fallback = repository.getPrefixDefault(tokenPrefix) ?? {
      label: tokenPrefix || 'Custom',
      defaultUnits: 3,
      isAcademic: true,
      category: 'MAJOR_CORE' as CourseCategory,
      gradingType: 'NUMERIC_4_0' as GradingType,
    };
    const cascadingRule = repository.getCascadingRule(tokenPrefix);
    const stemRule = cascadingRule?.stems[stem];
    const suffixForTitle = suffix.replace(/^-/, '');
    title = stemRule?.titleTemplate
      ? stemRule.titleTemplate.replaceAll('{suffix}', suffixForTitle).trim()
      : `${fallback.label} Course`;
    units = fallback.defaultUnits;
    isAcademic = fallback.isAcademic;
    category = fallback.category;
    gradingType = fallback.gradingType;
    cblGroup = undefined;
    aliases = [];
    suggestedHardPrereqs = [];
    suggestedSoftPrereqs = [];
    suggestedCoReqs = [];
  }

  // Explicit minor slot or MINOR prefix.
  if (input.isMinorSlot || tokenPrefix === 'MINOR' || code.startsWith('MINOR')) {
    category = 'MINOR_ELECTIVE';
    gradingType = 'NUMERIC_4_0';
    isAcademic = true;
    if (!def && input.rawUnitsInput === undefined) units = 3;
  }

  // Explicit unit input overrides catalog/grammar defaults.
  const parsedUnits = parseUnitsInput(input.rawUnitsInput);
  if (parsedUnits.units !== null) {
    units = parsedUnits.units;
    if (parsedUnits.isParenthesized) {
      isAcademic = false;
      category = units === 0 ? 'NON_ACADEMIC_ZERO' : 'NON_ACADEMIC_UNIT';
      gradingType = 'PASS_FAIL';
    } else if (units === 0 && (category !== 'NON_ACADEMIC_ZERO' || isAcademic)) {
      isAcademic = false;
      category = 'NON_ACADEMIC_ZERO';
      gradingType = 'PASS_FAIL';
    }
  }

  // Sec. 11.5 academic pass/fail edge case.
  if (input.isAcademicPassFail && isAcademic) {
    category = 'ACADEMIC_PASS_FAIL';
    gradingType = 'PASS_FAIL';
    isAcademic = false;
  }

  const supportsDeferred99 =
    isAcademic &&
    (category === 'THESIS_PRACTICUM' || gradingType === 'NUMERIC_WITH_DEFERRED');
  const allowedGrades = getAllowedGradeOptions({
    isAcademic,
    category,
    gradingType,
    supportsDeferred99,
  });
  const countsTowardDeansLoad = isAcademic || category === 'ACADEMIC_PASS_FAIL';
  const displayUnits = isAcademic ? `${units}` : `(${units})`;

  return {
    source,
    code,
    title,
    name: title,
    category,
    units,
    displayUnits,
    isAcademic,
    countsTowardDeansLoad,
    gradingType,
    supportsDeferred99,
    allowedGrades,
    ...(cblGroup ? { cblGroup } : {}),
    aliases,
    suggestedHardPrereqs,
    suggestedSoftPrereqs,
    suggestedCoReqs,
    requisites: {
      hard: suggestedHardPrereqs,
      soft: suggestedSoftPrereqs,
      co: suggestedCoReqs,
    },
  };
}
