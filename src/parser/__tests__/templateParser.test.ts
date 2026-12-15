import { describe, expect, it } from 'vitest';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import {
  generateCSVTemplate,
  generateDocMarkdownTemplate,
  generateSheetCSVTemplate,
  parseCSVRows,
  parseGoogleDocMarkdown,
  parseGoogleSheetCSV,
} from '../templateParser';

const registry = loadTestRegistry();
const repository = registry.repository;

const SAMPLE_CSV = `Term,Course Code,Course Title,Units,Academic,Grade,Requisites
Y1-T1,CBPROG1,Logic Formulation and Introductory Programming,3,TRUE,3.5,
Y1-T1,CBEMC-1,CBL: Introduction to Computing and Digital Circuits,3,TRUE,3.0,"co: LBYCBC1"
Y1-T1,LBYCBC1,CBL: Introduction to Computing and Digital Circuits Lab,2,TRUE,3.0,"co: CBEMC-1"
Y1-T1,NSTP101,NSTP Orientation,(0),FALSE,P,
Y1-T2,CBPROG2,,,TRUE,PENDING,"h: CBPROG1; s: CBDSALG"
`;

const SAMPLE_MD = `# BSCS ID 124 Plan

## Y1 - T1 (2024–2025)
| Code | Course Title | Units | Grade | Requisites |
| :--- | :--- | :--- | :--- | :--- |
| CBPROG1 | Logic Formulation and Introductory Programming | 3 | 3.5 | - |
| CBEMC-1 | CBL: Introduction to Computing and Digital Circuits | 3 | 3.0 | co: LBYCBC1 |
| LBYCBC1 | CBL: Introduction to Computing and Digital Circuits Lab | 2 | 3.0 | co: CBEMC-1 |
| NSTP101 | NSTP Orientation | (0) | P | - |

## Y1 - T2 (2024–2025)
| Code | Course Title | Units | Grade | Requisites |
| :--- | :--- | :--- | :--- | :--- |
| CBPROG2 | Programming with Structured Data Types | 3 | PENDING | h: CBPROG1 |
| NSTP-01 | National Service Training Program 1 | (3) | P | h: NSTP101 |
`;

describe('parseCSVRows', () => {
  it('handles quoted fields, escaped quotes and embedded newlines', () => {
    const rows = parseCSVRows('a,"b,c","d ""quoted""",\n1,2,"line1\nline2",3\n');
    expect(rows).toEqual([
      ['a', 'b,c', 'd "quoted"', ''],
      ['1', '2', 'line1\nline2', '3'],
    ]);
  });
});

describe('parseGoogleSheetCSV', () => {
  it('parses the standardized CSV template into a canonical StudentPlan', () => {
    const plan = parseGoogleSheetCSV(SAMPLE_CSV, repository);
    expect(plan.collegeCode).toBe('CCS');
    expect(plan.programCode).toBe('BSCS');
    expect(plan.academicPlanCode).toBe('BSCS-ST');
    expect(plan.idBatch).toBe('124');
    expect(plan.mode).toBe('ACTUAL');
    expect(plan.terms.map((t) => t.termId)).toEqual(['y1-t1', 'y1-t2']);

    const t1 = plan.terms[0]!;
    expect(t1.courses.map((c) => c.courseCode)).toEqual([
      'CBPROG1',
      'CBEMC-1',
      'LBYCBC1',
      'NSTP101',
    ]);
    expect(t1.courses[0]!.actualGrade).toBe(3.5);
    expect(t1.courses[0]!.isHardTruth).toBe(true);
    expect(t1.courses[1]!.coReqs).toEqual(['LBYCBC1']);
    expect(t1.courses[2]!.coReqs).toEqual(['CBEMC-1']);
    expect(t1.courses[3]!.units).toBe(0);
    expect(t1.courses[3]!.isAcademic).toBe(false);
    expect(t1.courses[3]!.category).toBe('NON_ACADEMIC_ZERO');
    expect(t1.courses[3]!.actualGrade).toBe('PASS');

    const prog2 = plan.terms[1]!.courses[0]!;
    // Missing title/units/requisites enriched from the catalog / tokens.
    expect(prog2.title).toBe('Programming with Structured Data Types');
    expect(prog2.units).toBe(3);
    expect(prog2.isAcademic).toBe(true);
    expect(prog2.hardPrereqs).toEqual(['CBPROG1']);
    expect(prog2.softPrereqs).toEqual(['CBDSALG']);
    expect(prog2.actualGrade).toBe('PENDING');
    expect(prog2.isHardTruth).toBe(false);
  });

  it('supports the alternate separate-requisite headers', () => {
    const csv = `Term,Code,Title,Units,Academic,HardPrereqs,SoftPrereqs,CoReqs
Y1-T2,CBEMC-2,,3,TRUE,CBEMC-1,CBPROG2,LBYCBC2
Y1-T1,CCPROG1,,3,TRUE,,,
`;
    const plan = parseGoogleSheetCSV(csv, repository);
    const emc2 = plan.terms
      .find((t) => t.termId === 'y1-t2')!
      .courses.find((c) => c.courseCode === 'CBEMC-2')!;
    expect(emc2.title).toBe('CBL: Computer Organization and Architecture');
    expect(emc2.hardPrereqs).toEqual(['CBEMC-1']);
    expect(emc2.softPrereqs).toEqual(['CBPROG2']);
    expect(emc2.coReqs).toEqual(['LBYCBC2']);

    const aliased = plan.terms
      .find((t) => t.termId === 'y1-t1')!
      .courses.find((c) => c.courseCode === 'CBPROG1');
    expect(aliased).toBeDefined();
    expect(aliased!.courseCodeAliases).toEqual(expect.arrayContaining(['CCPROG1']));
  });

  it('auto-detects parenthesized units as non-academic regardless of Academic=TRUE', () => {
    const csv = `Term,Course Code,Course Title,Units,Academic,Grade,Requisites
Y1-T1,CBDSALG,Discrete Structures,(3),TRUE,P,
Y1-T2,NSTP-01,National Service Training Program 1,(3),TRUE,P,h: NSTP101
`;
    const plan = parseGoogleSheetCSV(csv, repository);
    const dsalg = plan.terms[0]!.courses[0]!;
    expect(dsalg.units).toBe(3);
    expect(dsalg.isAcademic).toBe(false);
    expect(dsalg.category).toBe('NON_ACADEMIC_UNIT');
    expect(dsalg.gradingType).toBe('PASS_FAIL');
    expect(dsalg.actualGrade).toBe('PASS');

    const nstp = plan.terms[1]!.courses[0]!;
    expect(nstp.units).toBe(3);
    expect(nstp.isAcademic).toBe(false);
    expect(nstp.category).toBe('NON_ACADEMIC_UNIT');
    expect(nstp.hardPrereqs).toEqual(['NSTP101']);
  });

  it('derives metadata from the parsed course codes and preserves dynamic term labels', () => {
    const csv = `Term,Course Code,Course Title,Units,Academic,Grade,Requisites
Summer 2025,CBELEC1,CS Elective 1,3,TRUE,PENDING,
`;
    const plan = parseGoogleSheetCSV(csv, repository);
    expect(plan.terms[0]!.termId).toBe('summer-2025');
    expect(plan.terms[0]!.isLOA).toBe(false);
  });
});

describe('parseGoogleDocMarkdown', () => {
  it('parses the standardized Google Docs table template', () => {
    const plan = parseGoogleDocMarkdown(SAMPLE_MD, repository);
    expect(plan.terms.map((t) => t.termId)).toEqual(['y1-t1', 'y1-t2']);
    const t1 = plan.terms[0]!;
    expect(t1.label).toBe('Y1 · T1 (2024–2025)');
    expect(t1.academicYear).toBe('2024–2025');
    expect(t1.courses).toHaveLength(4);
    expect(t1.courses[1]!.coReqs).toEqual(['LBYCBC1']);
    const nstp101 = t1.courses[3]!;
    expect(nstp101.units).toBe(0);
    expect(nstp101.isAcademic).toBe(false);
    expect(nstp101.category).toBe('NON_ACADEMIC_ZERO');
    expect(nstp101.actualGrade).toBe('PASS');

    const t2 = plan.terms[1]!;
    expect(t2.order).toBe(2);
    const prog2 = t2.courses[0]!;
    expect(prog2.hardPrereqs).toEqual(['CBPROG1']);
    expect(prog2.actualGrade).toBe('PENDING');
    const nstp01 = t2.courses[1]!;
    expect(nstp01.units).toBe(3);
    expect(nstp01.isAcademic).toBe(false);
    expect(nstp01.category).toBe('NON_ACADEMIC_UNIT');
    expect(nstp01.hardPrereqs).toEqual(['NSTP101']);
  });
});

describe('template generators + CSV / Markdown round-trips', () => {
  it('generates a blank CSV template that parses back cleanly', () => {
    const template = generateSheetCSVTemplate(null);
    expect(template.split('\n')[0]).toBe(
      'Term,Course Code,Course Title,Units,Academic,Grade,Requisites',
    );
    expect(generateCSVTemplate()).toBe(template);
    const plan = parseGoogleSheetCSV(template, repository);
    expect(plan.terms).toHaveLength(0);
  });

  it('generates a blank Markdown template that parses back cleanly', () => {
    const template = generateDocMarkdownTemplate();
    expect(template).toContain('## Y1 - T1');
    expect(template).toContain('| Code | Course Title | Units | Grade | Requisites |');
    const plan = parseGoogleDocMarkdown(template, repository);
    expect(plan.terms).toHaveLength(0);
  });

  it('round-trips a StudentPlan through CSV', () => {
    const original = parseGoogleSheetCSV(SAMPLE_CSV, repository);
    const regenerated = parseGoogleSheetCSV(
      generateSheetCSVTemplate(original),
      repository,
    );
    expect(regenerated.terms.map((t) => t.termId)).toEqual(
      original.terms.map((t) => t.termId),
    );
    for (let i = 0; i < original.terms.length; i += 1) {
      const a = original.terms[i]!.courses;
      const b = regenerated.terms[i]!.courses;
      expect(b.map((c) => c.courseCode)).toEqual(a.map((c) => c.courseCode));
      expect(b.map((c) => c.units)).toEqual(a.map((c) => c.units));
      expect(b.map((c) => c.isAcademic)).toEqual(a.map((c) => c.isAcademic));
      expect(b.map((c) => c.actualGrade)).toEqual(a.map((c) => c.actualGrade));
      expect(b.map((c) => c.hardPrereqs)).toEqual(a.map((c) => c.hardPrereqs));
      expect(b.map((c) => c.softPrereqs)).toEqual(a.map((c) => c.softPrereqs));
      expect(b.map((c) => c.coReqs)).toEqual(a.map((c) => c.coReqs));
    }
  });

  it('round-trips a StudentPlan through Markdown tables', () => {
    const original = parseGoogleSheetCSV(SAMPLE_CSV, repository);
    const md = generateDocMarkdownTemplate(original);
    const regenerated = parseGoogleDocMarkdown(md, repository);
    expect(regenerated.terms.map((t) => t.termId)).toEqual(
      original.terms.map((t) => t.termId),
    );
    for (let i = 0; i < original.terms.length; i += 1) {
      const a = original.terms[i]!.courses;
      const b = regenerated.terms[i]!.courses;
      expect(b.map((c) => c.courseCode)).toEqual(a.map((c) => c.courseCode));
      expect(b.map((c) => c.units)).toEqual(a.map((c) => c.units));
      expect(b.map((c) => c.isAcademic)).toEqual(a.map((c) => c.isAcademic));
      expect(b.map((c) => c.actualGrade)).toEqual(a.map((c) => c.actualGrade));
      expect(b.map((c) => c.hardPrereqs)).toEqual(a.map((c) => c.hardPrereqs));
      expect(b.map((c) => c.coReqs)).toEqual(a.map((c) => c.coReqs));
    }
  });
});
