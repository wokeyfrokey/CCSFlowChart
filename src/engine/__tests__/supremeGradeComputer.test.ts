/**
 * ============================================================================
 * Supreme Grade Computer — Milestone 1 acceptance suite
 * ----------------------------------------------------------------------------
 * Mandated cases (Coding Best Practices §5):
 *  1. Handbook 4→3 decimal rounding boundary: 3.3995 → 3.400.
 *  2. 2.5+ retake redemption forgives cap units but KEEPS the 0.0 in CGPA.
 *  3. 9.9 deferred grades excluded from TGPA/CGPA; expired after policy age.
 *  4. Sec. 2.5.2 shifted-out failures count in CGPA, excluded from the cap.
 *  5. Sec. 12.4.1 ≥80% residency gates Latin Honors; transfer grades skip GPA.
 *  6. Hard/soft prerequisite + co-requisite blocking detection.
 *  7. Dean's List tiers, under-load exclusion, ACTUAL vs PREDICTOR mode.
 * ============================================================================
 */

import { describe, expect, it } from 'vitest';

import { CatalogRepository } from '../../models/CatalogRepository';
import type { HandbookPolicy, PrefixGrammar, CourseDefinition, GradeValue } from '../../types/index.js';
import {
  computeSupremeGrades,
  evaluateRequisites,
  makeAttempt,
  makeTerm,
  roundDLSU,
  weightedGpa,
} from '../supremeGradeComputer';
import type { CourseEntry, StudentPlan, TermTab } from '../../types/curriculum';
import policyJson from '../../../public/registry/policies/handbook_2021_2025.json';

/* ---------------------------------------------------------------------------
 * Fixtures — tests run against the REAL shipped handbook policy JSON.
 * ------------------------------------------------------------------------- */

const policy = policyJson as unknown as HandbookPolicy;

const grammar: PrefixGrammar = {
  grammarVersion: 'test',
  knownPrefixes: ['CS', 'THS'],
  specialTokenPatterns: [],
  prefixDefaults: {},
};

function def(
  code: string,
  units: number,
  requisites: { hard?: string[]; soft?: string[]; co?: string[] } = {},
  equivalents: string[] = [],
  isAcademic = true,
): CourseDefinition {
  return {
    code,
    tokens: { prefix: code.slice(0, 2), stem: code.slice(2), suffix: '' },
    title: `Test course ${code}`,
    department: 'Testing',
    units,
    isAcademic,
    category: 'MAJOR_CORE',
    gradingType: isAcademic ? 'NUMERIC_4_0' : 'PASS_FAIL',
    equivalents,
    requisites: { hard: requisites.hard ?? [], soft: requisites.soft ?? [], co: requisites.co ?? [] },
  };
}

const repository = new CatalogRepository(
  [
    def('CS101', 3),
    def('CS102', 3, { hard: ['CS101'] }),
    def('CS103', 3, { co: ['CS104'] }),
    def('CS104', 3, { co: ['CS103'] }),
    def('CS105', 3, { soft: ['CS106'] }),
    def('CS106', 3),
    def('CS999', 3),
    def('THS999', 2),
    def('LCLW01', 1, {}, [], false),
    // alias coverage: CS102 was legacy-offered as CC102
  ],
  grammar,
);
// Add an alias via a second definition pass (repository built immutably):
const repoWithAlias = new CatalogRepository(
  [
    def('CS101', 3, {}, ['CC101']),
    def('CS102', 3, { hard: ['CS101'] }),
    def('CS103', 3, { co: ['CS104'] }),
    def('CS104', 3, { co: ['CS103'] }),
    def('CS105', 3, { soft: ['CS106'] }),
    def('CS106', 3),
    def('CS999', 3),
    def('THS999', 2),
    def('LCLW01', 1, {}, [], false),
  ],
  grammar,
);

function plan(terms: TermTab[], mode: StudentPlan['mode'] = 'ACTUAL'): StudentPlan {
  return {
    collegeCode: 'TEST',
    programCode: 'BST',
    academicPlanCode: 'BST-1',
    idBatch: '000',
    mode,
    terms,
  };
}

/* ---------------------------------------------------------------------------
 * 1. Rounding boundary (Sec. 10.6)
 * ------------------------------------------------------------------------- */

describe('roundDLSU — handbook 4→3 decimal pipeline', () => {
  it('rounds the Dean\u2019s boundary 3.3995 UP to 3.400 (First Honors floor)', () => {
    expect(roundDLSU(3.3995, policy)).toBeCloseTo(3.4, 10);
  });
  it('keeps 3.3994 down at 3.399', () => {
    expect(roundDLSU(3.3994, policy)).toBeCloseTo(3.399, 10);
  });
  it('weightedGpa applies the same double rounding', () => {
    // points/units = 3.3995 exactly: 6799/2000
    const gpa = weightedGpa([{ grade: 3.3995, units: 2000 }], policy);
    expect(gpa).toBeCloseTo(3.4, 10);
  });
});

/* ---------------------------------------------------------------------------
 * 2. Retake redemption (Sec. 10.17.3)
 * ------------------------------------------------------------------------- */

describe('retake redemption', () => {
  const failed = makeAttempt({ attemptId: 'a-fail', courseCode: 'CS101', units: 3 }, 0.0);
  const retaken = makeAttempt({ attemptId: 'a-retake', courseCode: 'CS101', units: 3 }, 2.5);
  const report = computeSupremeGrades(
    plan([makeTerm(1, [failed]), makeTerm(2, [retaken])]),
    policy,
    repository,
    181,
  );

  it('keeps the failed 0.0 in CGPA (average of 0.0 and 2.5)', () => {
    expect(report.cgpa).toBeCloseTo(1.25, 10);
  });
  it('forgives the failed units toward the 27-unit cap', () => {
    expect(report.retention.forgivenFailedUnits).toBe(3);
    expect(report.retention.activeFailedUnits).toBe(0);
    expect(report.retention.status).toBe('GOOD_STANDING');
  });
  it('a sub-2.5 retake does NOT forgive the failure', () => {
    const weakRetake = makeAttempt({ attemptId: 'a-weak', courseCode: 'CS101', units: 3 }, 2.0);
    const r = computeSupremeGrades(
      plan([makeTerm(1, [failed]), makeTerm(2, [weakRetake])]),
      policy,
      repository,
      181,
    );
    expect(r.retention.activeFailedUnits).toBe(3);
    expect(r.retention.status).toBe('AT_RISK');
  });
  it('retake at exactly 2.5 redeems (boundary is inclusive)', () => {
    expect(policy.retention.retakeRedemptionMinGrade).toBe(2.5);
    expect(report.retention.forgivenFailedUnits).toBe(3);
  });
});

/* ---------------------------------------------------------------------------
 * 3. 9.9 Deferred handling (Sec. 10.3.1)
 * ------------------------------------------------------------------------- */

describe('9.9 deferral', () => {
  const thesis = makeAttempt({ attemptId: 't-def', courseCode: 'THS999', units: 2 }, '9.9');
  const core = makeAttempt({ attemptId: 't-core', courseCode: 'CS101', units: 3 }, 3.0);
  const open = computeSupremeGrades(plan([makeTerm(1, [core, thesis])]), policy, repository, 181);

  it('excludes 9.9 units from the TGPA denominator', () => {
    expect(open.terms[0]?.gpaUnits).toBe(3);
    expect(open.terms[0]?.tgpa).toBeCloseTo(3.0, 10);
  });
  it('an unresolved 9.9 ages out after deferredExpiryTerms', () => {
    const laterCore = makeAttempt({ attemptId: 't-later', courseCode: 'CS999', units: 3 }, 2.0);
    const aged = computeSupremeGrades(
      plan([makeTerm(1, [thesis]), makeTerm(2, [laterCore]), makeTerm(5, [core])]),
      policy,
      repository,
      181,
    );
    expect(aged.expiredDeferredAttemptIds).toContain('t-def');
  });
});

/* ---------------------------------------------------------------------------
 * 4. Shifted-out courses (Sec. 2.5.2)
 * ------------------------------------------------------------------------- */

describe('shifted-out failure exclusion', () => {
  const shiftedFails: CourseEntry[] = [1, 2, 3].map((i) =>
    makeAttempt(
      {
        attemptId: `sh-${i}`,
        courseCode: 'CS999',
        units: 3,
        isShiftedOutCourse: true,
      },
      0.0,
    ),
  );
  const normalFails: CourseEntry[] = Array.from({ length: 8 }, (_, i) =>
    makeAttempt({ attemptId: `nm-${i}`, courseCode: 'CS999', units: 3 }, 0.0),
  );
  const report = computeSupremeGrades(
    plan([makeTerm(1, [...shiftedFails, ...normalFails])]),
    policy,
    repository,
    181,
  );

  it('raw 33 failing units, but only the 24 in-curriculum ones hit the cap', () => {
    expect(report.retention.activeFailedUnits).toBe(24);
    expect(report.retention.shiftedOutFailedUnits).toBe(9);
    expect(report.retention.status).toBe('AT_RISK'); // under 27 — no disqualification
  });
  it('shifted-out 0.0 grades still crush CGPA', () => {
    expect(report.cgpa).toBe(0);
    expect(report.anyFailureInHistory).toBe(true);
  });
});

/* ---------------------------------------------------------------------------
 * 5. Transfer / cross-enrollment + residency (Sec. 10.7–10.8, 12.4.1)
 * ------------------------------------------------------------------------- */

describe('cross-enrolled / transfer credits', () => {
  const dlsuPasses: CourseEntry[] = Array.from({ length: 34 }, (_, i) =>
    makeAttempt({ attemptId: `d-${i}`, courseCode: 'CS101', units: 3 }, 3.0),
  ); // 102 DLSU units
  const transfers: CourseEntry[] = Array.from({ length: 12 }, (_, i) =>
    makeAttempt(
      {
        attemptId: `x-${i}`,
        courseCode: 'CS999',
        units: 3,
        creditOrigin: 'CROSS_ENROLLED',
        isCrossEnrolledOrTransfer: true,
      },
      4.0,
    ),
  ); // 36 transfer units → residency 102/138 ≈ 74%
  const report = computeSupremeGrades(plan([makeTerm(1, [...dlsuPasses, ...transfers])]), policy, repoWithAlias, 181);

  it('transfer grades are excluded from CGPA (3.0, not pulled to 4.0)', () => {
    expect(report.cgpa).toBeCloseTo(3.0, 10);
  });
  it('residency below 80% blocks Latin Honors with a Sec. 12.4.1 blocker', () => {
    expect(report.residencyRatio).toBeLessThan(0.8);
    expect(report.latinHonors.blockers.some((b) => b.includes('Residency'))).toBe(true);
    expect(report.latinHonors.eligible).toBe(false);
  });
  it('full DLSU coursework keeps residency at 100% (no blocker)', () => {
    const clean = computeSupremeGrades(plan([makeTerm(1, dlsuPasses)]), policy, repoWithAlias, 181);
    expect(clean.residencyRatio).toBe(1);
    expect(clean.latinHonors.blockers).toHaveLength(0);
    expect(clean.latinHonors.tier).toBeNull(); // CGPA 3.0 < 3.2 → no tier
  });
});

/* ---------------------------------------------------------------------------
 * 6. Prerequisite / co-requisite blocking
 * ------------------------------------------------------------------------- */

describe('requisite evaluation', () => {
  it('flags a missing hard prerequisite', () => {
    const early = makeAttempt({ attemptId: 'p-1', courseCode: 'CS102', units: 3 }, 'PENDING');
    const violations = evaluateRequisites(plan([makeTerm(1, [early])]), [makeTerm(1, [early])], repository);
    expect(violations.some((v) => v.kind === 'MISSING_HARD_PREREQ')).toBe(true);
  });
  it('accepts the prerequisite when it was passed in an earlier term', () => {
    const passed = makeAttempt({ attemptId: 'p-0', courseCode: 'CS101', units: 3 }, 2.0);
    const next = makeAttempt({ attemptId: 'p-1', courseCode: 'CS102', units: 3 }, 'PENDING');
    const terms = [makeTerm(1, [passed]), makeTerm(2, [next])];
    const violations = evaluateRequisites(plan(terms), terms, repository);
    expect(violations.filter((v) => v.kind === 'MISSING_HARD_PREREQ')).toHaveLength(0);
  });
  it('resolves legacy alias CC101 → CS101 for prerequisite satisfaction', () => {
    const aliased = makeAttempt({ attemptId: 'p-a', courseCode: 'CC101', units: 3 }, 2.0);
    const next = makeAttempt({ attemptId: 'p-b', courseCode: 'CS102', units: 3 }, 'PENDING');
    const terms = [makeTerm(1, [aliased]), makeTerm(2, [next])];
    const violations = evaluateRequisites(plan(terms), terms, repoWithAlias);
    expect(violations.filter((v) => v.kind === 'MISSING_HARD_PREREQ')).toHaveLength(0);
  });
  it('flags co-requisites scheduled in different terms', () => {
    const a = makeAttempt({ attemptId: 'c-1', courseCode: 'CS103', units: 3 }, 'PENDING');
    const b = makeAttempt({ attemptId: 'c-2', courseCode: 'CS104', units: 3 }, 'PENDING');
    const split = [makeTerm(1, [a]), makeTerm(2, [b])];
    expect(
      evaluateRequisites(plan(split), split, repository).some((v) => v.kind === 'CO_REQ_NOT_SAME_TERM'),
    ).toBe(true);
    const paired = [makeTerm(1, [a, b])];
    expect(
      evaluateRequisites(plan(paired), paired, repository).filter(
        (v) => v.kind === 'CO_REQ_NOT_SAME_TERM',
      ),
    ).toHaveLength(0);
  });
  it('flags a never-attempted soft prerequisite', () => {
    const orphan = makeAttempt({ attemptId: 's-1', courseCode: 'CS105', units: 3 }, 'PENDING');
    const terms = [makeTerm(1, [orphan])];
    expect(
      evaluateRequisites(plan(terms), terms, repository).some((v) => v.kind === 'MISSING_SOFT_PREREQ'),
    ).toBe(true);
  });
});

/* ---------------------------------------------------------------------------
 * 7. Dean's List, load rule, and ACTUAL vs PREDICTOR mode (Sec. 11)
 * ------------------------------------------------------------------------- */

describe("Dean's List + dashboard modes", () => {
  const strong12: CourseEntry[] = Array.from({ length: 4 }, (_, i) =>
    makeAttempt({ attemptId: `dl-${i}`, courseCode: 'CS101', units: 3 }, 3.5),
  );
  const light9: CourseEntry[] = Array.from({ length: 3 }, (_, i) =>
    makeAttempt({ attemptId: `ul-${i}`, courseCode: 'CS101', units: 3 }, 4.0),
  );

  it('12 units at 3.5 TGPA ⇒ First Honors', () => {
    const r = computeSupremeGrades(plan([makeTerm(1, strong12)]), policy, repository, 181);
    expect(r.terms[0]?.deansList).toBe('FIRST_HONORS');
  });
  it('9 units at 4.0 ⇒ NO Dean\u2019s List (under 12-unit minimum load, Sec. 11.5)', () => {
    const r = computeSupremeGrades(plan([makeTerm(1, light9)]), policy, repository, 181);
    expect(r.terms[0]?.deansList).toBe('NONE');
    expect(r.terms[0]?.disqualifiers.some((d) => d.includes('Under-loaded'))).toBe(true);
  });
  it('academic PASS/FAIL units count toward the load but not the TGPA', () => {
    const pf = makeAttempt(
      {
        attemptId: 'pf-1',
        courseCode: 'CS999',
        units: 3,
        gradingType: 'PASS_FAIL',
        category: 'ACADEMIC_PASS_FAIL',
      },
      'PASS',
    );
    const numeric3 = strong12.slice(0, 3);
    const r = computeSupremeGrades(plan([makeTerm(1, [...numeric3, pf])]), policy, repository, 181);
    expect(r.terms[0]?.gpaUnits).toBe(9);
    expect(r.terms[0]?.loadUnits).toBe(12);
    expect(r.terms[0]?.deansList).toBe('FIRST_HONORS');
  });
  it('a grade below 2.0 disqualifies the term even with a high TGPA', () => {
    const mixed: CourseEntry[] = [
      ...strong12.slice(0, 3),
      makeAttempt({ attemptId: 'low-1', courseCode: 'CS101', units: 3 }, 1.5),
    ];
    const r = computeSupremeGrades(plan([makeTerm(1, mixed)]), policy, repository, 181);
    expect(r.terms[0]?.deansList).toBe('NONE');
    expect(r.terms[0]?.disqualifiers.some((d) => d.includes('< 2.0'))).toBe(true);
  });
  it('PREDICTOR mode overlays what-if grades on PENDING rows only', () => {
    const truth = makeAttempt({ attemptId: 'h-1', courseCode: 'CS101', units: 3 }, 1.0);
    const planned = makeAttempt(
      {
        attemptId: 'h-2',
        courseCode: 'CS101',
        units: 3,
        predictedGrade: 4.0,
        predictionSource: 'USER_WHAT_IF',
      },
      'PENDING',
    );
    const actual = computeSupremeGrades(plan([makeTerm(1, [truth, planned])], 'ACTUAL'), policy, repository, 181);
    const predictor = computeSupremeGrades(plan([makeTerm(1, [truth, planned])], 'PREDICTOR'), policy, repository, 181);
    expect(actual.terms[0]?.gpaUnits).toBe(3); // PENDING invisible in ACTUAL
    expect(predictor.terms[0]?.gpaUnits).toBe(6);
    expect(predictor.cgpa).toBeCloseTo(2.5, 10); // (1.0 + 4.0) / 2
    // Hard truth is immutable: predictedGrade on a graded row never applies.
    const stubborn = makeAttempt(
      { attemptId: 'h-3', courseCode: 'CS101', units: 3, predictedGrade: 4.0 },
      1.0,
    );
    const r = computeSupremeGrades(plan([makeTerm(1, [stubborn])], 'PREDICTOR'), policy, repository, 181);
    expect(r.cgpa).toBeCloseTo(1.0, 10);
  });
});

/* ---------------------------------------------------------------------------
 * 8. Latin Honors tiers (Sec. 12.4)
 * ------------------------------------------------------------------------- */

describe('Latin Honors', () => {
  /** Build a plan whose CGPA is the unit-weighted mix of (grade, count). */
  function cgpaAt(mix: Array<[GradeValue, number]>, withFail = false): ReturnType<typeof computeSupremeGrades> {
    const courses: CourseEntry[] = [];
    let n = 0;
    for (const [grade, count] of mix) {
      for (let i = 0; i < count; i++) {
        courses.push(makeAttempt({ attemptId: `lh-${grade}-${n++}`, courseCode: 'CS101', units: 3 }, grade));
      }
    }
    if (withFail) {
      courses.push(makeAttempt({ attemptId: 'lh-fail', courseCode: 'CS999', units: 3 }, 0.0));
    }
    return computeSupremeGrades(plan([makeTerm(1, courses)]), policy, repoWithAlias, 181);
  }
  const MIX = 20; // 60 academic units, residency 100%

  it('maps CGPA tiers: 4.0→Summa, 3.6→Magna, 3.4→Cum Laude, 3.2→Honorable Mention', () => {
    expect(cgpaAt([[4.0, MIX]]).latinHonors.tier).toBe('SUMMA_CUM_LAUDE');
    // 12×4.0 + 8×3.0 = 3.600 → Magna
    expect(cgpaAt([[4.0, 12], [3.0, 8]]).latinHonors.tier).toBe('MAGNA_CUM_LAUDE');
    // 8×4.0 + 12×3.0 = 3.400 → Cum Laude
    expect(cgpaAt([[4.0, 8], [3.0, 12]]).latinHonors.tier).toBe('CUM_LAUDE');
    // 4×4.0 + 16×3.0 = 3.200 → Honorable Mention
    expect(cgpaAt([[4.0, 4], [3.0, 16]]).latinHonors.tier).toBe('HONORABLE_MENTION');
    expect(cgpaAt([[3.0, MIX]]).latinHonors.tier).toBeNull();
  });
  it('a single 0.0 anywhere in history vetoes all Latin Honors (Sec. 12.4.4)', () => {
    const r = cgpaAt([[4.0, MIX]], true);
    expect(r.latinHonors.tier).toBeNull();
    expect(r.latinHonors.blockers).toContain('Failing grade on record (Sec. 12.4.4)');
  });
});

/* ---------------------------------------------------------------------------
 * 9. Jose Rizal Honor Society streak (Sec. 11.3 / 12.3)
 * ------------------------------------------------------------------------- */

describe('Jose Rizal Honor Society', () => {
  it('counts consecutive First Honors terms and skips LOA gaps', () => {
    const firstDL = (): CourseEntry[] =>
      Array.from({ length: 4 }, (_, i) =>
        makeAttempt({ attemptId: `jr-${Math.random()}-${i}`, courseCode: 'CS101', units: 3 }, 3.5),
      );
    const t1 = makeTerm(1, firstDL());
    const t2 = makeTerm(2, firstDL());
    const loa: TermTab = { ...makeTerm(3, []), isLOA: true };
    const t4 = makeTerm(4, firstDL());
    const r = computeSupremeGrades(plan([t1, t2, loa, t4]), policy, repository, 181);
    // 3 completed First-Honors terms, LOA skipped → streak survives but < 6.
    expect(r.joseRizalHonorSociety.currentFirstDLStreak).toBe(3);
    expect(r.joseRizalHonorSociety.isCandidate).toBe(false);
    const six = [t1, t2, t4, makeTerm(5, firstDL()), makeTerm(6, firstDL()), makeTerm(7, firstDL())];
    const r6 = computeSupremeGrades(plan(six), policy, repository, 181);
    expect(r6.joseRizalHonorSociety.isCandidate).toBe(true);
    expect(r6.joseRizalHonorSociety.isFullMember).toBe(true);
  });
});
