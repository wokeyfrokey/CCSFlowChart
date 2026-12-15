/**
 * ============================================================================
 * TEMPLATE PARSER (src/parser/templateParser.ts) — Ingestion layer
 * ----------------------------------------------------------------------------
 * Parses Google Sheets CSV exports and Google Docs Markdown tables into the
 * canonical StudentPlan / TermTab[] / CourseEntry[] contracts.
 *
 *  - Parenthesized units `(3)` / `(0)` automatically force isAcademic: false.
 *  - Requisite shorthand tokens `h:`, `s:`, `co:` are parsed into canonical
 *    hard/soft/co-requisite arrays.
 *  - Missing titles/units/requisites are enriched from the CatalogRepository.
 *  - Zero engine imports, zero framework imports (MVC boundary rule).
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type {
  CourseEntry,
  DashboardMode,
  GradeValue,
  StudentPlan,
  TermTab,
} from '../types/curriculum';
import {
  formatGradeValue,
  parseGradeInput,
  parseUnitsInput,
  resolveCourseProfile,
} from '../controllers/courseUnitResolver';

export interface ParseTemplateOptions {
  collegeCode?: string;
  programCode?: string;
  academicPlanCode?: string;
  idBatch?: string;
  mode?: DashboardMode;
}

interface ParsedTermDescriptor {
  termId: string;
  label: string;
  order?: number;
  academicYear?: string;
  isLOA: boolean;
}

type RowField =
  | 'term'
  | 'code'
  | 'title'
  | 'units'
  | 'academic'
  | 'grade'
  | 'requisites'
  | 'hard'
  | 'soft'
  | 'co';

interface RawCourseRow {
  code: string;
  title: string;
  units: string;
  academic: string;
  grade: string;
  requisites: string;
  hardReqs: string;
  softReqs: string;
  coReqs: string;
}

/* ---------------------------------------------------------------------------
 * Small utilities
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

function resolvePlanMeta(
  repository: CatalogRepository,
  options?: ParseTemplateOptions,
): Pick<
  StudentPlan,
  'collegeCode' | 'programCode' | 'academicPlanCode' | 'idBatch' | 'mode'
> {
  const fc = repository.getDefaultFlowchart();
  const collegeCode =
    options?.collegeCode ??
    fc?.collegeCode ??
    repository.getColleges()[0]?.collegeCode ??
    'CCS';
  const programs = repository.getProgramsByCollege(collegeCode);
  const programCode =
    options?.programCode ?? fc?.programCode ?? programs[0]?.programCode ?? 'BSCS';
  const plan = programs
    .find((p) => p.programCode === programCode)
    ?.plans.find((pl) => options?.academicPlanCode === undefined || pl.academicPlanCode === options?.academicPlanCode);
  const academicPlanCode =
    options?.academicPlanCode ?? fc?.academicPlanCode ?? plan?.academicPlanCode ?? 'BSCS-ST';
  const idBatch = options?.idBatch ?? fc?.idBatch ?? '124';
  return {
    collegeCode,
    programCode,
    academicPlanCode,
    idBatch,
    mode: options?.mode ?? 'ACTUAL',
  };
}

function parseBoolean(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined;
  const text = raw.trim().toLowerCase();
  if (text === '') return undefined;
  if (['true', '1', 'yes', 'y', 'academic'].includes(text)) return true;
  if (
    ['false', '0', 'no', 'n', 'non-academic', 'nonacademic', 'non_academic'].includes(text)
  ) {
    return false;
  }
  return undefined;
}

function normalizeCode(repository: CatalogRepository, raw: string): string {
  const cleaned = raw.trim().replace(/^[`'"]+|[`'"]+$/g, '');
  if (cleaned === '') return '';
  return repository.canonicalize(cleaned) ?? cleaned.toUpperCase();
}

function splitCodeList(raw: string): string[] {
  return raw
    .split(/[\s,;|/]+/)
    .map((s) => s.trim().replace(/^[`'"]+|[`'"]+$/g, ''))
    .filter((s) => {
      if (s === '') return false;
      const upper = s.toUpperCase();
      return upper !== '-' && upper !== '—' && upper !== 'NONE' && upper !== 'N/A';
    });
}

interface RequisiteBuckets {
  hard: string[];
  soft: string[];
  co: string[];
}

function emptyRequisites(): RequisiteBuckets {
  return { hard: [], soft: [], co: [] };
}

function addUnique(target: string[], values: readonly string[]): void {
  for (const v of values) {
    if (!target.includes(v)) target.push(v);
  }
}

/** Parses `h: A, B; s: C; co: D` shorthand. Plain lists default to hard. */
function parseRequisitesField(
  raw: string | undefined,
  repository: CatalogRepository,
): RequisiteBuckets {
  const out = emptyRequisites();
  if (raw === undefined) return out;
  const text = raw.trim();
  if (text === '' || text === '-' || text === '—') return out;

  const markerRegex = /(?:^|[\s;|,])(h|s|co)\s*:/gi;
  const markers: Array<{ kind: 'hard' | 'soft' | 'co'; end: number; start: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(text)) !== null) {
    const marker = match[1]?.toLowerCase();
    const kind: 'hard' | 'soft' | 'co' =
      marker === 'co' ? 'co' : marker === 's' ? 'soft' : 'hard';
    markers.push({
      kind,
      start: match.index,
      end: match.index + match[0].length,
    });
  }

  if (markers.length === 0) {
    for (const code of splitCodeList(text)) {
      const canonical = normalizeCode(repository, code);
      if (canonical !== '') addUnique(out.hard, [canonical]);
    }
    return out;
  }

  for (let i = 0; i < markers.length; i += 1) {
    const marker = markers[i]!;
    const next = markers[i + 1];
    const slice = text.slice(marker.end, next ? next.start : text.length);
    const cleaned = slice.replace(/[;,|]+\s*$/, '').trim();
    for (const code of splitCodeList(cleaned)) {
      const canonical = normalizeCode(repository, code);
      if (canonical !== '') addUnique(out[marker.kind], [canonical]);
    }
  }
  return out;
}

function parseRequisiteColumn(
  raw: string | undefined,
  repository: CatalogRepository,
  kind: 'hard' | 'soft' | 'co',
): string[] {
  const text = raw?.trim() ?? '';
  if (text === '' || text === '-' || text === '—') return [];
  if (/(?:^|[\s;|,])(?:h|s|co)\s*:/i.test(text)) {
    const tokens = parseRequisitesField(text, repository);
    return [...tokens.hard, ...tokens.soft, ...tokens.co];
  }
  const out: string[] = [];
  for (const code of splitCodeList(text)) {
    const canonical = normalizeCode(repository, code);
    if (canonical !== '') addUnique(out, [canonical]);
  }
  void kind;
  return out;
}

function normalizeForMatch(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function headerToField(raw: string): RowField | undefined {
  const normalized = normalizeForMatch(raw);
  switch (normalized) {
    case 'term':
    case 'termname':
    case 'termid':
    case 'termtab':
      return 'term';
    case 'code':
    case 'coursecode':
    case 'course':
    case 'subjectcode':
    case 'subject':
      return 'code';
    case 'title':
    case 'coursetitle':
    case 'coursename':
    case 'name':
    case 'description':
      return 'title';
    case 'units':
    case 'unit':
    case 'unitweight':
    case 'unitsweight':
      return 'units';
    case 'academic':
    case 'isacademic':
    case 'academicflag':
      return 'academic';
    case 'grade':
    case 'actualgrade':
    case 'finalgrade':
      return 'grade';
    case 'requisites':
    case 'requisite':
    case 'reqs':
    case 'prerequisites':
    case 'prereqs':
      return 'requisites';
    case 'hardprereqs':
    case 'hardprerequisite':
    case 'hardprerequisites':
    case 'hard':
    case 'hardreq':
    case 'hardreqs':
    case 'hardrequisites':
      return 'hard';
    case 'softprereqs':
    case 'softprerequisite':
    case 'softprerequisites':
    case 'soft':
    case 'softreq':
    case 'softreqs':
    case 'softrequisites':
      return 'soft';
    case 'coreqs':
    case 'coreq':
    case 'corequisite':
    case 'corequisites':
    case 'co':
      return 'co';
    default:
      return undefined;
  }
}

function mapHeaders(headers: readonly string[]): Array<RowField | undefined> {
  return headers.map((h) => headerToField(h));
}

function slugifyTerm(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseTermDescriptor(raw: string): ParsedTermDescriptor {
  const text = raw.replace(/\s+/g, ' ').trim();
  const label = text === '' ? 'Term 1' : text;

  const structured = /^(?:Y|Year)\s*(\d+)\s*(?:[-–—·]\s*)?(?:T|Term)\s*(\d+)(.*)$/i.exec(text);
  if (structured) {
    const year = Number(structured[1]);
    const termNum = Number(structured[2]);
    const suffix = (structured[3] ?? '').trim();
    const yearMatch = /\(([^)]+)\)/.exec(suffix);
    const normalizedLabel = `Y${year} · T${termNum}${suffix ? ` ${suffix}` : ''}`;
    return {
      termId: `y${year}-t${termNum}`,
      label: normalizedLabel,
      order: (year - 1) * 3 + termNum,
      ...(yearMatch?.[1] ? { academicYear: yearMatch[1] } : {}),
      isLOA: /leave\s+of\s+absence|\bloa\b/i.test(text),
    };
  }

  const isLOA = /leave\s+of\s+absence|\bloa\b/i.test(text);
  const lowerSlug = slugifyTerm(text);
  const cleanedSlug = lowerSlug.replace(/^loa-?/, 'loa-') || (isLOA ? 'loa' : 'term');
  return {
    termId: cleanedSlug,
    label,
    isLOA,
  };
}

/* ---------------------------------------------------------------------------
 * Row -> CourseEntry conversion
 * ------------------------------------------------------------------------- */

interface TermBuilder {
  descriptor: ParsedTermDescriptor;
  courses: CourseEntry[];
  appearance: number;
}

function buildCourseEntryFromRow(
  row: RawCourseRow,
  repository: CatalogRepository,
): CourseEntry | null {
  const rawCode = row.code.trim();
  if (rawCode === '' || rawCode === '-' || rawCode === '—') return null;

  const def = repository.find(rawCode);
  const canonicalDefCode = def?.code ?? rawCode.toUpperCase();

  const parsedUnits = parseUnitsInput(row.units);
  const rawUnitsInput =
    parsedUnits.units !== null
      ? parsedUnits.isParenthesized
        ? `(${parsedUnits.units})`
        : parsedUnits.units
      : undefined;

  const profile = resolveCourseProfile(repository, {
    rawCode: canonicalDefCode,
    ...(rawUnitsInput !== undefined ? { rawUnitsInput } : {}),
  });

  const academicFlag = parseBoolean(row.academic);
  const isParenthesized = parsedUnits.isParenthesized;
  const forceNonAcademic = isParenthesized || academicFlag === false;
  let units = parsedUnits.units ?? profile.units;
  let isAcademic = forceNonAcademic ? false : profile.isAcademic;
  let category = profile.category;
  let gradingType = profile.gradingType;

  if (forceNonAcademic) {
    isAcademic = false;
    category = units === 0 ? 'NON_ACADEMIC_ZERO' : 'NON_ACADEMIC_UNIT';
    gradingType = 'PASS_FAIL';
  } else if (units === 0 && isAcademic) {
    isAcademic = false;
    category = 'NON_ACADEMIC_ZERO';
    gradingType = 'PASS_FAIL';
  }

  const title = row.title.trim() !== '' ? row.title.trim() : profile.title;
  const actualGrade: GradeValue = parseGradeInput(row.grade);

  const parsedRequisites = emptyRequisites();
  if (row.requisites.trim() !== '') {
    const tokens = parseRequisitesField(row.requisites, repository);
    addUnique(parsedRequisites.hard, tokens.hard);
    addUnique(parsedRequisites.soft, tokens.soft);
    addUnique(parsedRequisites.co, tokens.co);
  }
  if (row.hardReqs.trim() !== '') {
    addUnique(
      parsedRequisites.hard,
      parseRequisiteColumn(row.hardReqs, repository, 'hard'),
    );
  }
  if (row.softReqs.trim() !== '') {
    addUnique(
      parsedRequisites.soft,
      parseRequisiteColumn(row.softReqs, repository, 'soft'),
    );
  }
  if (row.coReqs.trim() !== '') {
    addUnique(parsedRequisites.co, parseRequisiteColumn(row.coReqs, repository, 'co'));
  }

  const hardPrereqs =
    parsedRequisites.hard.length > 0
      ? parsedRequisites.hard
      : profile.suggestedHardPrereqs.map((c) => normalizeCode(repository, c));
  const softPrereqs =
    parsedRequisites.soft.length > 0
      ? parsedRequisites.soft
      : profile.suggestedSoftPrereqs.map((c) => normalizeCode(repository, c));
  const coReqs =
    parsedRequisites.co.length > 0
      ? parsedRequisites.co
      : profile.suggestedCoReqs.map((c) => normalizeCode(repository, c));

  const isHardTruth = actualGrade !== 'PENDING';

  return {
    attemptId: newAttemptId(),
    courseCode: profile.code || canonicalDefCode,
    courseCodeAliases: [...profile.aliases],
    title,
    units,
    isAcademic,
    category,
    gradingType,
    ...(profile.cblGroup ? { cblGroup: profile.cblGroup } : {}),
    hardPrereqs,
    softPrereqs,
    coReqs,
    actualGrade,
    isHardTruth,
    predictedGrade: null,
    predictionSource: 'NONE',
    isShiftedOutCourse: false,
    countsTowardCurrentCurriculum: true,
    creditOrigin: 'DLSU',
    isCrossEnrolledOrTransfer: false,
  };
}

function emptyRow(): RawCourseRow {
  return {
    code: '',
    title: '',
    units: '',
    academic: '',
    grade: '',
    requisites: '',
    hardReqs: '',
    softReqs: '',
    coReqs: '',
  };
}

function rowFromCells(
  cells: readonly string[],
  fields: readonly (RowField | undefined)[],
): RawCourseRow {
  const row = emptyRow();
  fields.forEach((field, index) => {
    const value = (cells[index] ?? '').trim();
    if (field === undefined) return;
    switch (field) {
      case 'code':
        row.code = value;
        break;
      case 'title':
        row.title = value;
        break;
      case 'units':
        row.units = value;
        break;
      case 'academic':
        row.academic = value;
        break;
      case 'grade':
        row.grade = value;
        break;
      case 'requisites':
        row.requisites = value;
        break;
      case 'hard':
        row.hardReqs = value;
        break;
      case 'soft':
        row.softReqs = value;
        break;
      case 'co':
        row.coReqs = value;
        break;
      case 'term':
      default:
        break;
    }
  });
  return row;
}

function finalizeTerms(
  builders: readonly TermBuilder[],
  repository: CatalogRepository,
): TermTab[] {
  const usedOrders = new Set<number>();
  for (const b of builders) {
    if (b.descriptor.order !== undefined) usedOrders.add(b.descriptor.order);
  }
  let nextFree = 1;
  const allocateOrder = (): number => {
    while (usedOrders.has(nextFree)) nextFree += 1;
    const order = nextFree;
    usedOrders.add(order);
    nextFree += 1;
    return order;
  };

  const terms = builders.map((b) => {
    const order = b.descriptor.order ?? allocateOrder();
    return {
      termId: b.descriptor.termId,
      label: b.descriptor.label,
      order,
      ...(b.descriptor.academicYear !== undefined
        ? { academicYear: b.descriptor.academicYear }
        : {}),
      isLOA: b.descriptor.isLOA,
      courses: b.courses,
      _appearance: b.appearance,
    };
  });

  void repository;
  terms.sort((a, b) => a.order - b.order || a._appearance - b._appearance);
  return terms.map(({ _appearance, ...term }) => term);
}

function planFromTerms(
  terms: TermTab[],
  repository: CatalogRepository,
  options?: ParseTemplateOptions,
): StudentPlan {
  const meta = resolvePlanMeta(repository, options);
  return { ...meta, terms };
}

/* ---------------------------------------------------------------------------
 * Google Sheets CSV parser
 * ------------------------------------------------------------------------- */

/** RFC-4180-style CSV parser (quoted fields, escaped quotes, embedded newlines). */
export function parseCSVRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function parseGoogleSheetCSV(
  csvText: string,
  repository: CatalogRepository,
  options?: ParseTemplateOptions,
): StudentPlan {
  const rows = parseCSVRows(csvText);
  if (rows.length === 0) return planFromTerms([], repository, options);
  const headerRow = rows[0]!;
  const fields = mapHeaders(headerRow);
  const codeIndex = fields.indexOf('code');
  if (codeIndex === -1) {
    throw new Error(
      'CSV template is missing a "Course Code" (Code) header column.',
    );
  }
  const termIndex = fields.indexOf('term');

  const builders: TermBuilder[] = [];
  const builderByTermId = new Map<string, TermBuilder>();
  let appearance = 0;
  let lastDescriptor: ParsedTermDescriptor = parseTermDescriptor('Y1 - T1');

  const ensureBuilder = (descriptor: ParsedTermDescriptor): TermBuilder => {
    const existing = builderByTermId.get(descriptor.termId);
    if (existing) return existing;
    const builder: TermBuilder = {
      descriptor,
      courses: [],
      appearance,
    };
    appearance += 1;
    builders.push(builder);
    builderByTermId.set(descriptor.termId, builder);
    return builder;
  };

  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i]!;
    const termCell = termIndex >= 0 ? (cells[termIndex] ?? '').trim() : '';
    if (termCell !== '') {
      lastDescriptor = parseTermDescriptor(termCell);
    }
    const row = rowFromCells(cells, fields);
    const entry = buildCourseEntryFromRow(row, repository);
    if (!entry) continue;
    const builder = ensureBuilder(lastDescriptor);
    builder.courses.push(entry);
  }

  const terms = finalizeTerms(builders, repository);
  return planFromTerms(terms, repository, options);
}

/* ---------------------------------------------------------------------------
 * Google Docs Markdown table parser
 * ------------------------------------------------------------------------- */

function splitMarkdownRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cleanMarkdownCell(cell));
}

function cleanMarkdownCell(cell: string): string {
  return cell
    .trim()
    .replace(/^[`*_]+|[`*_]+$/g, '')
    .trim();
}

function isMarkdownSeparatorRow(cells: readonly string[]): boolean {
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{1,}:?$/.test(cell.replace(/\s/g, '')))
  );
}

export function parseGoogleDocMarkdown(
  mdText: string,
  repository: CatalogRepository,
  options?: ParseTemplateOptions,
): StudentPlan {
  const lines = mdText.replace(/\r\n?/g, '\n').split('\n');
  const builders: TermBuilder[] = [];
  const builderByTermId = new Map<string, TermBuilder>();
  let appearance = 0;
  let currentDescriptor: ParsedTermDescriptor | null = null;
  let headerFields: Array<RowField | undefined> | null = null;
  let inTable = false;
  let fallbackTermIndex = 0;

  const ensureBuilder = (descriptor: ParsedTermDescriptor): TermBuilder => {
    const existing = builderByTermId.get(descriptor.termId);
    if (existing) return existing;
    const builder: TermBuilder = { descriptor, courses: [], appearance };
    appearance += 1;
    builders.push(builder);
    builderByTermId.set(descriptor.termId, builder);
    return builder;
  };

  for (const line of lines) {
    const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const title = heading[2]!.trim();
      if (/^(?:Y|Year)\s*\d+/i.test(title) || /term|summer|loa|leave/i.test(title)) {
        currentDescriptor = parseTermDescriptor(title);
        fallbackTermIndex = 0;
      } else {
        currentDescriptor = null;
      }
      headerFields = null;
      inTable = false;
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || !trimmed.includes('|')) {
      if (trimmed === '') inTable = false;
      continue;
    }

    const cells = splitMarkdownRow(trimmed);
    if (isMarkdownSeparatorRow(cells)) continue;

    const looksLikeHeader = cells.some((c) => headerToField(c) === 'code');
    if (!inTable || headerFields === null) {
      inTable = true;
      if (looksLikeHeader) {
        headerFields = mapHeaders(cells);
        continue;
      }
      headerFields = ['code', 'title', 'units', 'grade', 'requisites'];
    }

    if (!headerFields.includes('code')) continue;

    if (currentDescriptor === null) {
      fallbackTermIndex += 1;
      currentDescriptor = parseTermDescriptor(`Term ${fallbackTermIndex}`);
    }

    const row = rowFromCells(cells, headerFields);
    // Markdown template often uses "-" for empty requisites; handled in builder.
    const entry = buildCourseEntryFromRow(row, repository);
    if (!entry) continue;
    ensureBuilder(currentDescriptor).courses.push(entry);
  }

  const terms = finalizeTerms(builders, repository);
  return planFromTerms(terms, repository, options);
}

/* ---------------------------------------------------------------------------
 * Template generators
 * ------------------------------------------------------------------------- */

const CSV_HEADER =
  'Term,Course Code,Course Title,Units,Academic,Grade,Requisites';
const MD_TABLE_HEADER =
  '| Code | Course Title | Units | Grade | Requisites |\n| :--- | :--- | :--- | :--- | :--- |';

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function markdownEscape(value: string): string {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function unitsForExport(entry: Pick<CourseEntry, 'units' | 'isAcademic'>): string {
  return entry.isAcademic ? String(entry.units) : `(${entry.units})`;
}

function requisitesForExport(
  entry: Pick<CourseEntry, 'hardPrereqs' | 'softPrereqs' | 'coReqs'>,
): string {
  const parts: string[] = [];
  if (entry.hardPrereqs.length > 0) parts.push(`h: ${entry.hardPrereqs.join(', ')}`);
  if (entry.softPrereqs.length > 0) parts.push(`s: ${entry.softPrereqs.join(', ')}`);
  if (entry.coReqs.length > 0) parts.push(`co: ${entry.coReqs.join(', ')}`);
  return parts.join('; ');
}

function termCellForExport(term: TermTab): string {
  const match = /^y(\d+)-t(\d+)$/i.exec(term.termId);
  if (match) return `Y${match[1]}-T${match[2]}`;
  return term.label;
}

/** Generates a Google Sheets CSV template (header-only when blank). */
export function generateSheetCSVTemplate(
  planOrBlank?: StudentPlan | null,
): string {
  const lines: string[] = [CSV_HEADER];
  if (planOrBlank) {
    const terms = [...planOrBlank.terms].sort((a, b) => a.order - b.order);
    for (const term of terms) {
      for (const course of term.courses) {
        lines.push(
          [
            termCellForExport(term),
            course.courseCode,
            course.title,
            unitsForExport(course),
            course.isAcademic ? 'TRUE' : 'FALSE',
            formatGradeValue(course.actualGrade),
            requisitesForExport(course),
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Generates a Google Docs Markdown table template. */
export function generateDocMarkdownTemplate(
  planOrBlank?: StudentPlan | null,
): string {
  if (!planOrBlank) {
    return `## Y1 - T1 (2024–2025)\n\n${MD_TABLE_HEADER}\n`;
  }
  const terms = [...planOrBlank.terms].sort((a, b) => a.order - b.order);
  const sections: string[] = [];
  for (const term of terms) {
    const rows = term.courses.map((course) => {
      const requisites = requisitesForExport(course) || '-';
      return `| ${markdownEscape(course.courseCode)} | ${markdownEscape(course.title)} | ${unitsForExport(course)} | ${formatGradeValue(course.actualGrade)} | ${markdownEscape(requisites)} |`;
    });
    sections.push(
      [`## ${term.label}`, '', MD_TABLE_HEADER, ...rows].join('\n'),
    );
  }
  return `${sections.join('\n\n')}\n`;
}

/** Spec-friendly aliases. */
export function generateCSVTemplate(planOrBlank?: StudentPlan | null): string {
  return generateSheetCSVTemplate(planOrBlank);
}

export function generateMarkdownTemplate(planOrBlank?: StudentPlan | null): string {
  return generateDocMarkdownTemplate(planOrBlank);
}
