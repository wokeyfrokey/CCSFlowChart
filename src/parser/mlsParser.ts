/**
 * ============================================================================
 * MLS EXCEL / TABLE PARSER (src/parser/mlsParser.ts) — Ingestion layer
 * ----------------------------------------------------------------------------
 * Parses DLSU MLS / Animo.sys table exports:
 *   - SampleTableExport(perCourse).xls / .xlsx / .html
 *   - SampleTableExport(perTerm).xls / .xlsx / .html
 *
 * Dual-format detection:
 *   1. Inspects decoded text first: if it starts with `<html` or `<table`
 *      (case-insensitive, ignoring leading whitespace), parses natively via
 *      DOMParser().parseFromString(text, 'text/html') and extracts
 *      <thead>/<tbody> rows.
 *   2. Otherwise falls back to SheetJS (`XLSX.read`) for binary `.xlsx`/`.xls`.
 *
 * Auto-detects file type by header signature:
 *   - Per-Course: headers containing `Course`, `Credits`, `Grades`, `Status`
 *     (Course Code is under `College/School Code`, Title under `Course`).
 *   - Per-Term: headers containing `SGPA / GA` and `CGPA/Overall GA`.
 *
 * Zero engine imports, zero framework imports (MVC boundary rule).
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import { resolveCourseProfile } from '../controllers/courseUnitResolver';
import type {
  AcademicNumericGrade,
  CourseEntry,
  CreditOrigin,
  DashboardMode,
  GradeValue,
  StudentPlan,
  TermTab,
} from '../types/curriculum';
import { PRESCRIBED_TEMPLATE_TERMS } from '../types/curriculum';

/* ---------------------------------------------------------------------------
 * Public Types
 * ------------------------------------------------------------------------- */

export type MlsFileKind = 'PER_COURSE' | 'PER_TERM';

export type MlsCourseStatus =
  | 'GRADED'
  | 'PASSED'
  | 'FAILED'
  | 'UNKNOWN'
  | 'CREDITED'
  | 'PENDING';

export interface MlsCourseRow {
  trimesterNumber: number;
  termId: string;
  termLabel: string;
  rawTerm: string;
  code: string;
  title: string;
  units: number;
  rawGrades: string | null;
  rawStatus: string | null;
  status: MlsCourseStatus;
  actualGrade: GradeValue;
  isNonAcademic: boolean;
  creditOrigin: CreditOrigin;
}

export interface MlsTermRow {
  trimesterNumber: number;
  termId: string;
  termLabel: string;
  rawTerm: string;
  regCredits: number | null;
  officialSGPA: number | null;
  officialSGPAText: string | null;
  officialCGPA: number | null;
  officialCGPAText: string | null;
}

export interface MlsTermGpaRecord {
  termId: string;
  termLabel: string;
  trimesterNumber: number;
  regCredits: number | null;
  officialSGPA: number | null;
  officialSGPAText: string | null;
  officialCGPA: number | null;
  officialCGPAText: string | null;
}

export type MlsParsedFile =
  | {
      kind: 'PER_COURSE';
      fileName: string;
      rows: MlsCourseRow[];
    }
  | {
      kind: 'PER_TERM';
      fileName: string;
      rows: MlsTermRow[];
    };

export interface MlsFileInput {
  name: string;
  /** Optional pre-read text (useful in tests or HTML files). */
  text?: string;
  /** Optional binary buffer (useful for .xlsx / binary .xls). */
  buffer?: ArrayBuffer;
  /** Optional File/Blob-like object with text() and arrayBuffer(). */
  file?: File;
}

export interface BuildPlanFromMlsOptions {
  collegeCode?: string;
  programCode?: string;
  academicPlanCode?: string;
  idBatch?: string;
  mode?: DashboardMode;
}

export interface MlsBuildResult {
  plan: StudentPlan;
  termGpaRecords: Record<string, MlsTermGpaRecord>;
  totalCoursesImported: number;
  populatedTermLabels: string[];
  latestOfficialCGPA: number | null;
  latestOfficialCGPAText: string | null;
}

/* ---------------------------------------------------------------------------
 * Normalization & Trimester Mapping
 * ------------------------------------------------------------------------- */

/** Collapses all whitespace (including NBSP) and treats literal '-' as null. */
export function normalizeMlsCell(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text === '' || text === '-') return null;
  return text;
}

/** Extracts integer N from "Trimester 7" (or "Term 7" / "7"). */
export function parseTrimesterNumber(rawTerm: string | null): number | null {
  if (!rawTerm) return null;
  const match = rawTerm.match(/(?:trimester|term)\s*(\d+)/i) ?? rawTerm.match(/^(\d+)$/);
  if (!match?.[1]) return null;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

/** Maps Trimester N (1-based) to canonical termId, label, and order. */
export function mapTrimesterToTerm(n: number): {
  termId: string;
  label: string;
  order: number;
} {
  const year = Math.ceil(n / 3);
  const term = ((n - 1) % 3) + 1;
  return {
    termId: `y${year}-t${term}`,
    label: `Y${year} · T${term}`,
    order: n,
  };
}

function newAttemptId(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `mls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ---------------------------------------------------------------------------
 * Table Extraction (HTML DOMParser + SheetJS fallback)
 * ------------------------------------------------------------------------- */

function isHtmlMarkup(text: string): boolean {
  const trimmed = text.trimStart().toLowerCase();
  return trimmed.startsWith('<html') || trimmed.startsWith('<table');
}

function extractHtmlTableGrid(html: string): (string | null)[][] {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser is not available in this environment.');
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  if (tables.length === 0) {
    throw new Error('No HTML <table> found in the uploaded MLS export.');
  }

  // Pick the table with the most rows (in case wrapper layout tables exist).
  let bestRows: (string | null)[][] = [];
  for (const table of tables) {
    const trList = Array.from(table.querySelectorAll('tr'));
    const grid = trList
      .map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          normalizeMlsCell(cell.textContent),
        ),
      )
      .filter((row) => row.some((cell) => cell !== null));
    if (grid.length > bestRows.length) {
      bestRows = grid;
    }
  }

  if (bestRows.length === 0) {
    throw new Error('The HTML table in the uploaded MLS export is empty.');
  }
  return bestRows;
}

async function extractSheetJsGrid(buffer: ArrayBuffer): Promise<(string | null)[][]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('No worksheets found in the uploaded Excel file.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new Error('Worksheet could not be read from the uploaded Excel file.');
  }
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  const grid = rawRows
    .map((row) =>
      Array.isArray(row) ? row.map((cell) => normalizeMlsCell(cell)) : [],
    )
    .filter((row) => row.some((cell) => cell !== null));

  if (grid.length === 0) {
    throw new Error('The uploaded Excel worksheet is empty.');
  }
  return grid;
}

/* ---------------------------------------------------------------------------
 * Header Signature Detection & Row Mapping
 * ------------------------------------------------------------------------- */

function normalizeHeader(cell: string | null): string {
  return (cell ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function findHeaderRow(grid: (string | null)[][]): {
  kind: MlsFileKind;
  headerIndex: number;
  headers: string[];
} {
  const limit = Math.min(grid.length, 15);
  for (let i = 0; i < limit; i += 1) {
    const row = grid[i] ?? [];
    const headers = row.map(normalizeHeader);

    const hasCourse = headers.some((h) => h === 'course');
    const hasCredits = headers.some((h) => h === 'credits');
    const hasGrades = headers.some((h) => h === 'grades' || h === 'grade');
    const hasStatus = headers.some((h) => h === 'status');

    if (hasCourse && hasCredits && hasGrades && hasStatus) {
      return { kind: 'PER_COURSE', headerIndex: i, headers };
    }

    const hasSgpa = headers.some(
      (h) => h.includes('sgpa') && h.includes('ga'),
    );
    const hasCgpa = headers.some(
      (h) => h.includes('cgpa') && h.includes('overall'),
    );

    if (hasSgpa && hasCgpa) {
      return { kind: 'PER_TERM', headerIndex: i, headers };
    }
  }

  throw new Error(
    'Unrecognized MLS table format. Expected either Per-Course headers (Course, Credits, Grades, Status) or Per-Term headers (SGPA / GA, CGPA/Overall GA).',
  );
}

const VALID_NUMERIC_GRADES = new Set<number>([4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0]);

function normalizeCourseGradeAndStatus(
  rawGrades: string | null,
  rawStatus: string | null,
  units: number,
): {
  status: MlsCourseStatus;
  actualGrade: GradeValue;
  isNonAcademic: boolean;
  creditOrigin: CreditOrigin;
} {
  const gradeUpper = rawGrades?.toUpperCase() ?? null;
  const statusLower = rawStatus?.toLowerCase() ?? '';

  // 1. Credited courses ('-' with Status starting with "Credited")
  if (gradeUpper === null && statusLower.startsWith('credited')) {
    return {
      status: 'CREDITED',
      actualGrade: 'PASS',
      isNonAcademic: units === 0,
      creditOrigin: 'TRANSFER_CREDITED',
    };
  }

  // 2. NGS (No Grade Submitted) -> UNKNOWN for Reverse-Solver
  if (gradeUpper === 'NGS') {
    return {
      status: 'UNKNOWN',
      actualGrade: 'UNKNOWN',
      isNonAcademic: units === 0,
      creditOrigin: 'DLSU',
    };
  }

  // 3. PASSED (on 0.0-unit non-academic courses like NSTP101, LASARE1-3, SAS1000-3000)
  if (gradeUpper === 'PASSED' || gradeUpper === 'PASS') {
    return {
      status: 'PASSED',
      actualGrade: 'PASS',
      isNonAcademic: true,
      creditOrigin: 'DLSU',
    };
  }

  if (gradeUpper === 'FAILED' || gradeUpper === 'FAIL') {
    return {
      status: 'FAILED',
      actualGrade: 'FAIL',
      isNonAcademic: units === 0,
      creditOrigin: 'DLSU',
    };
  }

  // 4. Numeric grade ("4.00", "3.50", ..., "0.00")
  if (rawGrades !== null) {
    const parsed = Number.parseFloat(rawGrades);
    if (Number.isFinite(parsed)) {
      const snapped = Math.round(parsed * 2) / 2;
      if (VALID_NUMERIC_GRADES.has(snapped)) {
        return {
          status: 'GRADED',
          actualGrade: snapped as AcademicNumericGrade,
          isNonAcademic: units === 0,
          creditOrigin: 'DLSU',
        };
      }
    }
  }

  // 5. Yet to register / missing grade
  return {
    status: 'PENDING',
    actualGrade: 'PENDING',
    isNonAcademic: units === 0,
    creditOrigin: 'DLSU',
  };
}

function parsePerCourseRows(
  grid: (string | null)[][],
  headerIndex: number,
  headers: string[],
): MlsCourseRow[] {
  const colIdx = (pred: (h: string) => boolean): number => headers.findIndex(pred);

  const termIdx = colIdx((h) => h === 'term' || h.includes('trimester'));
  const codeIdx = colIdx(
    (h) => h === 'college/school code' || h === 'course code' || h === 'code',
  );
  const titleIdx = colIdx((h) => h === 'course' || h === 'course title');
  const creditsIdx = colIdx((h) => h === 'credits' || h === 'units');
  const gradesIdx = colIdx((h) => h === 'grades' || h === 'grade');
  const statusIdx = colIdx((h) => h === 'status');

  const rows: MlsCourseRow[] = [];
  for (let r = headerIndex + 1; r < grid.length; r += 1) {
    const row = grid[r] ?? [];
    const rawTerm = termIdx >= 0 ? (row[termIdx] ?? null) : null;
    const trimesterNumber = parseTrimesterNumber(rawTerm);
    const code = codeIdx >= 0 ? (row[codeIdx] ?? null) : null;
    const title = titleIdx >= 0 ? (row[titleIdx] ?? null) : null;

    if (!trimesterNumber || !code) continue;

    const rawCredits = creditsIdx >= 0 ? (row[creditsIdx] ?? null) : null;
    const parsedUnits = rawCredits !== null ? Number.parseFloat(rawCredits) : 0;
    const units = Number.isFinite(parsedUnits) ? parsedUnits : 0;

    const rawGrades = gradesIdx >= 0 ? (row[gradesIdx] ?? null) : null;
    const rawStatus = statusIdx >= 0 ? (row[statusIdx] ?? null) : null;

    const normalized = normalizeCourseGradeAndStatus(rawGrades, rawStatus, units);
    const mapped = mapTrimesterToTerm(trimesterNumber);

    rows.push({
      trimesterNumber,
      termId: mapped.termId,
      termLabel: mapped.label,
      rawTerm: rawTerm ?? `Trimester ${trimesterNumber}`,
      code: code.toUpperCase(),
      title: title ?? code.toUpperCase(),
      units,
      rawGrades,
      rawStatus,
      status: normalized.status,
      actualGrade: normalized.actualGrade,
      isNonAcademic: normalized.isNonAcademic,
      creditOrigin: normalized.creditOrigin,
    });
  }

  return rows;
}

function parseFloatOrNull(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

function parsePerTermRows(
  grid: (string | null)[][],
  headerIndex: number,
  headers: string[],
): MlsTermRow[] {
  const colIdx = (pred: (h: string) => boolean): number => headers.findIndex(pred);

  const termIdx = colIdx((h) => h === 'term' || h.includes('trimester'));
  const regCredIdx = colIdx((h) => h.includes('reg') && h.includes('cred'));
  const sgpaIdx = colIdx((h) => h.includes('sgpa') && h.includes('ga'));
  const cgpaIdx = colIdx((h) => h.includes('cgpa') && h.includes('overall'));

  const rows: MlsTermRow[] = [];
  for (let r = headerIndex + 1; r < grid.length; r += 1) {
    const row = grid[r] ?? [];
    const rawTerm = termIdx >= 0 ? (row[termIdx] ?? null) : null;
    const trimesterNumber = parseTrimesterNumber(rawTerm);
    if (!trimesterNumber) continue;

    const mapped = mapTrimesterToTerm(trimesterNumber);
    const regCreditsText = regCredIdx >= 0 ? (row[regCredIdx] ?? null) : null;
    const sgpaText = sgpaIdx >= 0 ? (row[sgpaIdx] ?? null) : null;
    const cgpaText = cgpaIdx >= 0 ? (row[cgpaIdx] ?? null) : null;

    rows.push({
      trimesterNumber,
      termId: mapped.termId,
      termLabel: mapped.label,
      rawTerm: rawTerm ?? `Trimester ${trimesterNumber}`,
      regCredits: parseFloatOrNull(regCreditsText),
      officialSGPA: parseFloatOrNull(sgpaText),
      officialSGPAText: sgpaText,
      officialCGPA: parseFloatOrNull(cgpaText),
      officialCGPAText: cgpaText,
    });
  }

  return rows;
}

/* ---------------------------------------------------------------------------
 * Public Entrypoints
 * ------------------------------------------------------------------------- */

/**
 * Parses an MLS export file (HTML-disguised `.xls`, `.html`, or binary `.xlsx`).
 * Automatically detects whether it is a Per-Course or Per-Term export.
 */
export async function parseMlsFile(input: MlsFileInput): Promise<MlsParsedFile> {
  let text = input.text;
  let buffer = input.buffer;

  if (input.file) {
    if (buffer === undefined) {
      buffer = await input.file.arrayBuffer();
    }
    if (text === undefined) {
      text = new TextDecoder('utf-8').decode(buffer);
    }
  } else if (text === undefined && buffer !== undefined) {
    text = new TextDecoder('utf-8').decode(buffer);
  }

  let grid: (string | null)[][];
  if (text !== undefined && isHtmlMarkup(text)) {
    grid = extractHtmlTableGrid(text);
  } else if (buffer !== undefined) {
    grid = await extractSheetJsGrid(buffer);
  } else if (text !== undefined) {
    // Plain text fallback if someone passed non-HTML text without a buffer
    const encoded = new TextEncoder().encode(text);
    grid = await extractSheetJsGrid(encoded.buffer);
  } else {
    throw new Error(`No readable content in ${input.name}.`);
  }

  const { kind, headerIndex, headers } = findHeaderRow(grid);
  if (kind === 'PER_COURSE') {
    return {
      kind: 'PER_COURSE',
      fileName: input.name,
      rows: parsePerCourseRows(grid, headerIndex, headers),
    };
  }
  return {
    kind: 'PER_TERM',
    fileName: input.name,
    rows: parsePerTermRows(grid, headerIndex, headers),
  };
}

/**
 * Converts parsed MLS Per-Course + Per-Term rows into a canonical StudentPlan
 * and a map of official term GPA records keyed by termId.
 */
export function buildPlanFromMls(
  perCourseRows: readonly MlsCourseRow[],
  perTermRows: readonly MlsTermRow[],
  repository: CatalogRepository,
  options: BuildPlanFromMlsOptions = {},
): MlsBuildResult {
  const maxCourseTrimester = perCourseRows.reduce(
    (max, r) => Math.max(max, r.trimesterNumber),
    0,
  );
  const maxTermTrimester = perTermRows.reduce(
    (max, r) => Math.max(max, r.trimesterNumber),
    0,
  );
  const totalTerms = Math.max(
    PRESCRIBED_TEMPLATE_TERMS,
    maxCourseTrimester,
    maxTermTrimester,
  );

  const termMap = new Map<string, TermTab>();
  for (let n = 1; n <= totalTerms; n += 1) {
    const mapped = mapTrimesterToTerm(n);
    termMap.set(mapped.termId, {
      termId: mapped.termId,
      label: mapped.label,
      order: mapped.order,
      isLOA: false,
      courses: [],
    });
  }

  for (const row of perCourseRows) {
    const termTab = termMap.get(row.termId);
    if (!termTab) continue;

    const profile = resolveCourseProfile(repository, { rawCode: row.code });
    const isAcademic = !row.isNonAcademic && row.units > 0;
    const isHardTruth =
      row.actualGrade !== 'PENDING' && row.actualGrade !== 'UNKNOWN';

    const entry: CourseEntry = {
      attemptId: newAttemptId(),
      courseCode: row.code,
      courseCodeAliases: [...(profile.aliases ?? [])],
      title: row.title || profile.title,
      units: row.units,
      isAcademic,
      category: isAcademic ? profile.category : row.units === 0 ? 'NON_ACADEMIC_ZERO' : 'NON_ACADEMIC_UNIT',
      gradingType: isAcademic ? profile.gradingType : 'PASS_FAIL',
      ...(profile.cblGroup ? { cblGroup: profile.cblGroup } : {}),
      hardPrereqs: [...(profile.suggestedHardPrereqs ?? [])],
      softPrereqs: [...(profile.suggestedSoftPrereqs ?? [])],
      coReqs: [...(profile.suggestedCoReqs ?? [])],
      actualGrade: row.actualGrade,
      isHardTruth,
      ...(isHardTruth ? { hardTruthRecordedAt: new Date().toISOString() } : {}),
      predictedGrade: null,
      predictionSource: 'NONE',
      isShiftedOutCourse: false,
      countsTowardCurrentCurriculum: true,
      creditOrigin: row.creditOrigin,
      isCrossEnrolledOrTransfer: row.creditOrigin !== 'DLSU',
    };

    termTab.courses.push(entry);
  }

  const terms = Array.from(termMap.values()).sort((a, b) => a.order - b.order);

  const termGpaRecords: Record<string, MlsTermGpaRecord> = {};
  let latestOfficialCGPA: number | null = null;
  let latestOfficialCGPAText: string | null = null;
  let latestCgpaTrimester = -1;

  for (const row of perTermRows) {
    termGpaRecords[row.termId] = {
      termId: row.termId,
      termLabel: row.termLabel,
      trimesterNumber: row.trimesterNumber,
      regCredits: row.regCredits,
      officialSGPA: row.officialSGPA,
      officialSGPAText: row.officialSGPAText,
      officialCGPA: row.officialCGPA,
      officialCGPAText: row.officialCGPAText,
    };
    if (row.officialCGPA !== null && row.trimesterNumber > latestCgpaTrimester) {
      latestCgpaTrimester = row.trimesterNumber;
      latestOfficialCGPA = row.officialCGPA;
      latestOfficialCGPAText = row.officialCGPAText;
    }
  }

  const populatedTermLabels = terms
    .filter((t) => t.courses.length > 0)
    .map((t) => t.label);

  const plan: StudentPlan = {
    collegeCode: options.collegeCode ?? 'CCS',
    programCode: options.programCode ?? 'BSCS',
    academicPlanCode: options.academicPlanCode ?? 'BSCS-ST',
    idBatch: options.idBatch ?? '124',
    mode: options.mode ?? 'ACTUAL',
    terms,
  };

  return {
    plan,
    termGpaRecords,
    totalCoursesImported: perCourseRows.length,
    populatedTermLabels,
    latestOfficialCGPA,
    latestOfficialCGPAText,
  };
}
