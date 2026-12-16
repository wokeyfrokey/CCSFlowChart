import { describe, expect, it } from 'vitest';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import type { TermTab } from '../../types/curriculum';
import {
  CourseBuilderController,
  addCourseToTerm,
  applyInferredGradesToTerm,
  addLOATerm,
  addTerm,
  buildCourseEntry,
  removeCourseFromTerm,
  removeTerm,
  retakeCourse,
  updateCourseGrade,
  updateCourseInTerm,
} from '../courseBuilderController';
import { resolveCourseProfile } from '../courseUnitResolver';

const registry = loadTestRegistry();
const repository = registry.repository;
const controller = new CourseBuilderController(repository);

function emptyTerms(): TermTab[] {
  return registry.flowchart.terms.map((term) => ({
    termId: term.termId,
    label: term.label,
    order: term.order,
    isLOA: false,
    courses: [],
  }));
}

describe('CourseBuilderController — College → Degree → Plan cascading', () => {
  it('returns college, programs, plans and flowcharts from the repository', () => {
    expect(controller.getColleges().map((c) => c.collegeCode)).toEqual(['CCS']);
    expect(controller.getProgramsByCollege('CCS').map((p) => p.programCode)).toEqual([
      'BSCS',
    ]);
    const plans = controller.getAcademicPlans('CCS', 'BSCS');
    expect(plans.map((p) => p.academicPlanCode)).toEqual(['BSCS-ST']);
    expect(controller.getAvailableFlowcharts('CCS', 'BSCS', 'BSCS-ST')[0]?.idBatch).toBe(
      '124',
    );
  });

  it('orders prefixes by the selected plan priorityPrefixes first', () => {
    const prefixes = controller.getDropdownPrefixes(['CB', 'LBY', 'NSTP']);
    expect(prefixes.slice(0, 3)).toEqual(['CB', 'LBY', 'NSTP']);
    expect(prefixes).toContain('LCL');
    expect(prefixes).toContain('THS');
  });
});

describe('CourseBuilderController — Prefix → Stem → Suffix cascading', () => {
  it('surfaces only stems belonging to the chosen prefix', () => {
    const cbStems = controller.getDropdownStems('CB');
    expect(cbStems).toEqual(
      expect.arrayContaining(['PROG', 'EMC', 'APDEV', 'INFOM', 'ARCHI', 'INTSY']),
    );
    expect(cbStems).not.toContain('MATH');
    expect(controller.getDropdownStems('LCL')).toEqual(['S']);
    expect(controller.getDropdownStems('LBY')).toEqual(['CBC']);
  });

  it('surfaces the exact suffix cascade examples from the spec', () => {
    expect(controller.getDropdownSuffixes('CB', 'EMC')).toEqual([
      '-1',
      '-2',
      '-3',
      '-4',
      '-5',
    ]);
    expect(controller.getDropdownSuffixes('LCL', 'S')).toEqual(['ONE', 'TWO', 'TRI']);
    expect(controller.getDropdownSuffixes('CB', 'APDEV')).toEqual(['']);
    expect(controller.getDropdownSuffixes('CB', 'PROG')).toEqual(['1', '2', '3']);
    expect(controller.getDropdownSuffixes('LCC', '..')).toEqual(
      Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')),
    );
  });

  it('assembles codes with grammar joiners', () => {
    expect(controller.assembleCode({ prefix: 'CB', stem: 'EMC', suffix: '-1' })).toBe(
      'CBEMC-1',
    );
    expect(controller.assembleCode({ prefix: 'CB', stem: 'APDEV', suffix: '' })).toBe(
      'CBAPDEV',
    );
    expect(controller.assembleCode({ prefix: 'LCL', stem: 'S', suffix: 'TWO' })).toBe(
      'LCLSTWO',
    );
    expect(controller.assembleCode({ prefix: 'LCC', stem: '..', suffix: '03' })).toBe(
      'LCC..03',
    );
    expect(controller.assembleCode({ prefix: 'ST', stem: 'MATH', suffix: '' })).toBe(
      'ST-MATH',
    );
    expect(controller.assembleCode({ prefix: 'THS', stem: 'CB', suffix: '1' })).toBe(
      'THS-CB1',
    );
  });

  it('resolves catalog metadata for token combinations', () => {
    const emc = controller.resolveCourseFromTokens('CB', 'EMC', '-1');
    expect(emc.source).toBe('OFFICIAL_CATALOG');
    expect(emc.code).toBe('CBEMC-1');
    expect(emc.title).toContain('Computing and Digital Circuits');
    expect(emc.units).toBe(3);
    expect(emc.isAcademic).toBe(true);
    expect(emc.category).toBe('MAJOR_CORE');
    expect(emc.allowedGrades).toEqual(
      expect.arrayContaining([4.0, 3.5, 0.0, 'PENDING', 'DROPPED']),
    );
    expect(emc.allowedGrades).not.toContain('9.9');
    expect(emc.allowedGrades).not.toContain('PASS');

    const triad = controller.resolveCourseFromTokens('CB', 'APDEV', '');
    expect(triad.code).toBe('CBAPDEV');
    expect(triad.suggestedHardPrereqs).toEqual(
      expect.arrayContaining(['CBPROG3', 'CBINFOM']),
    );
    expect(triad.suggestedCoReqs).toEqual(
      expect.arrayContaining(['CBETHIC', 'CBINOV3']),
    );

    const draft = controller.assembleCourseDraft({
      prefix: 'LCL',
      stem: 'S',
      suffix: 'TWO',
    });
    expect(draft.code).toBe('LCLSTWO');
    expect(draft.defaultUnits).toBe(1);
    expect(draft.isAcademic).toBe(false);
  });
});

describe('courseUnitResolver — auto-unit, category and grade options', () => {
  it('classifies non-academic zero/unit courses and pass/fail options', () => {
    const nstp01 = resolveCourseProfile(repository, { rawCode: 'NSTP-01' });
    expect(nstp01.units).toBe(3);
    expect(nstp01.isAcademic).toBe(false);
    expect(nstp01.category).toBe('NON_ACADEMIC_UNIT');
    expect(nstp01.displayUnits).toBe('(3)');
    expect(nstp01.allowedGrades).toEqual([
      'PENDING',
      'UNKNOWN',
      'PASS',
      'FAIL',
      'DROPPED',
    ]);

    const nstp101 = resolveCourseProfile(repository, { rawCode: 'NSTP101' });
    expect(nstp101.units).toBe(0);
    expect(nstp101.isAcademic).toBe(false);
    expect(nstp101.category).toBe('NON_ACADEMIC_ZERO');
    expect(nstp101.displayUnits).toBe('(0)');

    const lcl = resolveCourseProfile(repository, { rawCode: 'LCLSTRI' });
    expect(lcl.units).toBe(1);
    expect(lcl.isAcademic).toBe(false);
    expect(lcl.category).toBe('NON_ACADEMIC_UNIT');
  });

  it('marks parenthesized units as non-academic even when the catalog course is academic', () => {
    const profile = resolveCourseProfile(repository, {
      rawCode: 'CBPROG1',
      rawUnitsInput: '(3)',
    });
    expect(profile.units).toBe(3);
    expect(profile.isAcademic).toBe(false);
    expect(profile.category).toBe('NON_ACADEMIC_UNIT');
    expect(profile.gradingType).toBe('PASS_FAIL');
    expect(profile.displayUnits).toBe('(3)');
    expect(profile.allowedGrades).toEqual([
      'PENDING',
      'UNKNOWN',
      'PASS',
      'FAIL',
      'DROPPED',
    ]);
  });

  it('enables 9.9 deferred grading only for thesis/practicum courses', () => {
    const thesis = resolveCourseProfile(repository, { rawCode: 'THS-CB1' });
    expect(thesis.category).toBe('THESIS_PRACTICUM');
    expect(thesis.supportsDeferred99).toBe(true);
    expect(thesis.allowedGrades).toEqual(
      expect.arrayContaining([4.0, 0.0, '9.9', 'PENDING', 'DROPPED']),
    );
    expect(thesis.allowedGrades).not.toContain('PASS');
  });

  it('falls back to prefix_grammar defaults for unlisted custom electives', () => {
    const minor = resolveCourseProfile(repository, { rawCode: 'MINOR1' });
    expect(minor.source).toBe('PREFIX_GRAMMAR_FALLBACK');
    expect(minor.category).toBe('MINOR_ELECTIVE');
    expect(minor.units).toBe(3);
    expect(minor.isAcademic).toBe(true);
    expect(minor.title).toBe('Minor Program Elective 1');

    const customCb = resolveCourseProfile(repository, {
      prefix: 'CB',
      stem: 'ELEC',
      suffix: '9',
    });
    expect(customCb.source).toBe('PREFIX_GRAMMAR_FALLBACK');
    expect(customCb.code).toBe('CBELEC9');
    expect(customCb.units).toBe(3);
    expect(customCb.category).toBe('MAJOR_CORE');
  });
});

describe('courseBuilderController — pure term-tab state reducers', () => {
  const profile = resolveCourseProfile(repository, { rawCode: 'CBPROG1' });

  it('builds a canonical CourseEntry keyed by a unique attemptId', () => {
    const entry = buildCourseEntry(profile, {
      attemptId: 'attempt-1',
      grade: '3.5',
      recordedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(entry.attemptId).toBe('attempt-1');
    expect(entry.courseCode).toBe('CBPROG1');
    expect(entry.units).toBe(3);
    expect(entry.isAcademic).toBe(true);
    expect(entry.actualGrade).toBe(3.5);
    expect(entry.isHardTruth).toBe(true);
    expect(entry.creditOrigin).toBe('DLSU');
    expect(entry.courseCodeAliases).toEqual(expect.arrayContaining(['CCPROG1']));

    const autoA = buildCourseEntry(profile);
    const autoB = buildCourseEntry(profile);
    expect(autoA.attemptId).not.toBe(autoB.attemptId);
    expect(autoA.actualGrade).toBe('PENDING');
    expect(autoA.isHardTruth).toBe(false);
  });

  it('adds, updates grades, edits patches and removes a course from a term', () => {
    let terms = emptyTerms();
    terms = addCourseToTerm(terms, 'y1-t1', profile, {
      attemptId: 'a-1',
      grade: '3.0',
    });
    const added = terms.find((t) => t.termId === 'y1-t1')!.courses[0]!;
    expect(terms.find((t) => t.termId === 'y1-t1')!.courses).toHaveLength(1);
    expect(added.actualGrade).toBe(3.0);

    terms = updateCourseGrade(terms, 'y1-t1', 'a-1', '0.0');
    let updated = terms.find((t) => t.termId === 'y1-t1')!.courses[0]!;
    expect(updated.actualGrade).toBe(0.0);
    expect(updated.isHardTruth).toBe(true);

    terms = updateCourseInTerm(terms, 'y1-t1', 'a-1', {
      predictedGrade: 2.5,
      predictionSource: 'USER_WHAT_IF',
    });
    updated = terms.find((t) => t.termId === 'y1-t1')!.courses[0]!;
    expect(updated.predictedGrade).toBe(2.5);
    expect(updated.predictionSource).toBe('USER_WHAT_IF');
    expect(updated.actualGrade).toBe(0.0);

    terms = removeCourseFromTerm(terms, 'y1-t1', 'a-1');
    expect(terms.find((t) => t.termId === 'y1-t1')!.courses).toHaveLength(0);
  });

  it('UNKNOWN rows stay unlocked; solver Apply locks inferred grades; manual edits clear the flag', () => {
    let terms = emptyTerms();
    terms = addCourseToTerm(terms, 'y1-t1', profile, {
      attemptId: 'inf-1',
      grade: '3.5',
    });
    terms = addCourseToTerm(terms, 'y1-t1', profile, {
      attemptId: 'inf-2',
      grade: 'UNKNOWN',
    });
    const term = () => terms.find((t) => t.termId === 'y1-t1')!;

    // An UNKNOWN placeholder is not graded history — stays editable.
    const unknownRow = term().courses.find((c) => c.attemptId === 'inf-2')!;
    expect(unknownRow.actualGrade).toBe('UNKNOWN');
    expect(unknownRow.isHardTruth).toBe(false);
    expect(term().courses.find((c) => c.attemptId === 'inf-1')!.isHardTruth).toBe(true);

    // Solver Apply: discrete grade written as locked, INFERRED history.
    terms = applyInferredGradesToTerm(terms, 'y1-t1', { 'inf-2': 2.5 });
    const applied = term().courses.find((c) => c.attemptId === 'inf-2')!;
    expect(applied.actualGrade).toBe(2.5);
    expect(applied.isHardTruth).toBe(true);
    expect(applied.isInferred).toBe(true);

    // Manual dropdown override clears the inference flag.
    terms = updateCourseGrade(terms, 'y1-t1', 'inf-2', '3.0');
    const manual = term().courses.find((c) => c.attemptId === 'inf-2')!;
    expect(manual.actualGrade).toBe(3.0);
    expect(manual.isInferred).toBe(false);
  });

  it('creates a retake as a new attemptId while keeping the failed history row', () => {
    let terms = emptyTerms();
    terms = addCourseToTerm(terms, 'y1-t1', profile, {
      attemptId: 'failed-attempt',
      grade: '0.0',
    });
    const before = terms.find((t) => t.termId === 'y1-t1')!.courses[0]!;
    terms = retakeCourse(terms, 'y1-t1', 'failed-attempt', 'y2-t1', {
      grade: '3.0',
      recordedAt: '2027-01-01T00:00:00.000Z',
    });

    const originalTerm = terms.find((t) => t.termId === 'y1-t1')!;
    const retakeTerm = terms.find((t) => t.termId === 'y2-t1')!;
    expect(originalTerm.courses).toHaveLength(1);
    expect(originalTerm.courses[0]!.attemptId).toBe('failed-attempt');
    expect(originalTerm.courses[0]!.actualGrade).toBe(0.0);
    expect(retakeTerm.courses).toHaveLength(1);
    const retake = retakeTerm.courses[0]!;
    expect(retake.courseCode).toBe('CBPROG1');
    expect(retake.attemptId).not.toBe(before.attemptId);
    expect(retake.actualGrade).toBe(3.0);
    expect(retake.isHardTruth).toBe(true);

    const plannedRetake = retakeCourse(
      terms,
      'y1-t1',
      'failed-attempt',
      'y3-t1',
    );
    const planned = plannedRetake
      .find((t) => t.termId === 'y3-t1')!
      .courses[0]!;
    expect(planned.actualGrade).toBe('PENDING');
    expect(planned.isHardTruth).toBe(false);
  });

  it('adds Year 5 / LOA / irregular tabs dynamically and removes them', () => {
    let terms = emptyTerms();
    terms = addTerm(terms);
    const year5 = terms.find((t) => t.termId === 'y5-t1');
    expect(year5).toBeDefined();
    expect(year5?.label).toBe('Y5 · T1');
    expect(year5?.order).toBe(13);
    expect(year5?.isLOA).toBe(false);

    terms = addLOATerm(terms, { academicYear: '2028–2029' });
    const loa = terms[terms.length - 1]!;
    expect(loa.isLOA).toBe(true);
    expect(loa.termId).toBe('loa-14');
    expect(loa.label).toBe('Leave of Absence');
    expect(loa.academicYear).toBe('2028–2029');

    terms = addTerm(terms, {
      termId: 'summer-2029',
      label: 'Summer 2029',
      order: 15,
    });
    expect(terms.some((t) => t.termId === 'summer-2029')).toBe(true);

    terms = removeTerm(terms, 'summer-2029');
    expect(terms.some((t) => t.termId === 'summer-2029')).toBe(false);
  });
});
