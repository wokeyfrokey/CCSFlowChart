import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildPlanFromMls,
  mapTrimesterToTerm,
  normalizeMlsCell,
  parseMlsFile,
  parseTrimesterNumber,
} from '../mlsParser';
import { loadTestRegistry } from '../../models/__tests__/registryFixture';

const SAMPLE_PER_COURSE_HTML = `<html xmlns:x="urn:schemas-microsoft-com:office:excel">
<head><meta charset="utf-8"/></head>
<body>
<table>
  <thead>
    <tr>
      <th>Term</th>
      <th>College/School Code</th>
      <th>Course</th>
      <th>Credits</th>
      <th>Grades</th>
      <th>Status</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Trimester 1</td>
      <td>CBPROG1</td>
      <td>Computer Programming 1</td>
      <td>3.0</td>
      <td>4.00</td>
      <td>Passed</td>
    </tr>
    <tr>
      <td>Trimester 1</td>
      <td>NSTP101</td>
      <td>National Service Training Program 1</td>
      <td>0.0</td>
      <td>PASSED</td>
      <td>Passed</td>
    </tr>
    <tr>
      <td>Trimester 2</td>
      <td>GEARTAP</td>
      <td>Art Appreciation</td>
      <td>3.0</td>
      <td>-</td>
      <td>Credited from another school</td>
    </tr>
    <tr>
      <td>Trimester 7</td>
      <td>LCLSTWO</td>
      <td>Lasallian Studies 2</td>
      <td>3.0</td>
      <td>NGS</td>
      <td>Registered</td>
    </tr>
    <tr>
      <td>Trimester 7</td>
      <td>CSALGCM</td>
      <td>Algorithms and Complexity</td>
      <td>3.0</td>
      <td>3.00</td>
      <td>Passed</td>
    </tr>
    <tr>
      <td>Trimester 14</td>
      <td>THESIS3</td>
      <td>BSCS Thesis 3</td>
      <td>3.0</td>
      <td>-</td>
      <td>Yet to register</td>
    </tr>
  </tbody>
</table>
</body>
</html>`;

const SAMPLE_PER_TERM_HTML = `<html xmlns:x="urn:schemas-microsoft-com:office:excel">
<body>
<table>
  <thead>
    <tr>
      <th>Term</th>
      <th>Reg. Cred.</th>
      <th>SGPA / GA</th>
      <th>CGPA/Overall GA</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Trimester 1</td>
      <td>3.0</td>
      <td>4.000</td>
      <td>4.000</td>
    </tr>
    <tr>
      <td>Trimester 7</td>
      <td>6.0</td>
      <td>3.000</td>
      <td>3.333</td>
    </tr>
  </tbody>
</table>
</body>
</html>`;

describe('mlsParser', () => {
  it('normalizes whitespace and treats literal "-" as null', () => {
    expect(normalizeMlsCell('  -  ')).toBeNull();
    expect(normalizeMlsCell('-')).toBeNull();
    expect(normalizeMlsCell('\u00a0  hello   world \n')).toBe('hello world');
  });

  it('maps Trimester N to Yx·Ty and supports N > 12', () => {
    expect(parseTrimesterNumber('Trimester 7')).toBe(7);
    expect(mapTrimesterToTerm(1)).toEqual({ termId: 'y1-t1', label: 'Y1 · T1', order: 1 });
    expect(mapTrimesterToTerm(7)).toEqual({ termId: 'y3-t1', label: 'Y3 · T1', order: 7 });
    expect(mapTrimesterToTerm(12)).toEqual({ termId: 'y4-t3', label: 'Y4 · T3', order: 12 });
    expect(mapTrimesterToTerm(14)).toEqual({ termId: 'y5-t2', label: 'Y5 · T2', order: 14 });
  });

  it('auto-detects and parses HTML-disguised .xls perCourse and perTerm files', async () => {
    const courseRes = await parseMlsFile({
      name: 'SampleTableExport(perCourse).xls',
      text: SAMPLE_PER_COURSE_HTML,
    });
    expect(courseRes.kind).toBe('PER_COURSE');
    if (courseRes.kind !== 'PER_COURSE') throw new Error('Expected PER_COURSE');
    expect(courseRes.rows).toHaveLength(6);

    const cbprog = courseRes.rows[0]!;
    expect(cbprog.code).toBe('CBPROG1');
    expect(cbprog.status).toBe('GRADED');
    expect(cbprog.actualGrade).toBe(4.0);

    const nstp = courseRes.rows[1]!;
    expect(nstp.status).toBe('PASSED');
    expect(nstp.actualGrade).toBe('PASS');
    expect(nstp.isNonAcademic).toBe(true);

    const credited = courseRes.rows[2]!;
    expect(credited.status).toBe('CREDITED');
    expect(credited.creditOrigin).toBe('TRANSFER_CREDITED');

    const ngs = courseRes.rows[3]!;
    expect(ngs.termId).toBe('y3-t1');
    expect(ngs.status).toBe('UNKNOWN');
    expect(ngs.actualGrade).toBe('UNKNOWN');

    const pending = courseRes.rows[5]!;
    expect(pending.termId).toBe('y5-t2');
    expect(pending.status).toBe('PENDING');

    const termRes = await parseMlsFile({
      name: 'SampleTableExport(perTerm).xls',
      text: SAMPLE_PER_TERM_HTML,
    });
    expect(termRes.kind).toBe('PER_TERM');
    if (termRes.kind !== 'PER_TERM') throw new Error('Expected PER_TERM');
    expect(termRes.rows).toHaveLength(2);
    expect(termRes.rows[1]?.officialSGPA).toBe(3.0);
    expect(termRes.rows[1]?.officialCGPA).toBe(3.333);
  });

  it('falls back to SheetJS for native binary .xlsx files', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Term', 'College/School Code', 'Course', 'Credits', 'Grades', 'Status'],
      ['Trimester 1', 'CBPROG1', 'Intro to Programming', '3.0', '3.50', 'Passed'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parsed = await parseMlsFile({
      name: 'export.xlsx',
      buffer: out,
    });
    expect(parsed.kind).toBe('PER_COURSE');
    if (parsed.kind !== 'PER_COURSE') throw new Error('Expected PER_COURSE');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.code).toBe('CBPROG1');
    expect(parsed.rows[0]?.actualGrade).toBe(3.5);
  });

  it('dynamically creates tabs beyond 12 when Trimester N > 12', async () => {
    const { repository: repo } = loadTestRegistry();
    const courseRes = await parseMlsFile({
      name: 'perCourse.xls',
      text: SAMPLE_PER_COURSE_HTML,
    });
    const termRes = await parseMlsFile({
      name: 'perTerm.xls',
      text: SAMPLE_PER_TERM_HTML,
    });
    if (courseRes.kind !== 'PER_COURSE' || termRes.kind !== 'PER_TERM') {
      throw new Error('Unexpected kinds');
    }

    const built = buildPlanFromMls(courseRes.rows, termRes.rows, repo);
    expect(built.plan.terms).toHaveLength(14);
    expect(built.plan.terms[13]?.termId).toBe('y5-t2');
    expect(built.plan.terms[13]?.courses[0]?.courseCode).toBe('THESIS3');
  });
});
