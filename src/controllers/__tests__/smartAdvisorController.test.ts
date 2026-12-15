/**
 * Milestone 4 — Smart Advisor Controller tests.
 * Hard-truth immutability, severity presets, discrete 0.5-step honors solver,
 * promote/clear lifecycle. Pure logic, no DOM.
 */

import { describe, expect, it } from 'vitest';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import type {
  CourseEntry,
  GradeValue,
  StudentPlan,
  TermTab,
} from '../../types/curriculum';
import { updateCourseGrade } from '../courseBuilderController';
import { createSamplePlan } from '../planFactory';
import {
  applyPredictions,
  applyScenario,
  clearPredictions,
  computeDualStanding,
  promotePredictedToActual,
  scenarioGradeFor,
  setPrediction,
  solveForTargetCGPA,
} from '../smartAdvisorController';

const registry = loadTestRegistry();
const repository = registry.repository;
const loadedPolicy = repository.getPolicy();
if (!loadedPolicy) throw new Error('Test registry is missing its handbook policy');
const policy = loadedPolicy;

function freshPlan(): StudentPlan {
  return createSamplePlan(repository);
}

function allCourses(terms: readonly TermTab[]): CourseEntry[] {
  return terms.flatMap((t) => t.courses);
}

/** Grade the first `count` courses of the earliest term as hard truths. */
function gradeFirstCourses(
  plan: StudentPlan,
  count: number,
  grade: number,
): StudentPlan {
  let remaining = count;
  const terms = plan.terms.map((term) => {
    let local = remaining;
    const courses = term.courses.map((course) => course);
    const next = [...courses];
    for (let i = 0; i < next.length && local > 0; i += 1) {
      const current = next[i]!;
      next[i] = {
        ...current,
        actualGrade: grade as GradeValue,
        isHardTruth: true,
        hardTruthRecordedAt: '2026-01-01T00:00:00.000Z',
      };
      local -= 1;
      remaining -= 1;
    }
    return { ...term, courses: next };
  });
  return { ...plan, terms };
}

/* ---------------------------------------------------------------------------
 * Hard-truth immutability
 * ------------------------------------------------------------------------- */

describe('Hard-truth immutability (Sec. spec §1.1)', () => {
  it('scenario presets never touch isHardTruth rows', () => {
    const plan = gradeFirstCourses(freshPlan(), 4, 2.5);
    const lockedBefore = allCourses(plan.terms)
      .filter((c) => c.isHardTruth)
      .map((c) => `${c.attemptId}:${c.actualGrade}:${c.predictedGrade}`);

    for (const severity of ['BEST_CASE', 'AVERAGE', 'WORST_CASE'] as const) {
      const applied = applyScenario(plan.terms, severity, 3.0);
      const lockedAfter = allCourses(applied.terms)
        .filter((c) => c.isHardTruth)
        .map((c) => `${c.attemptId}:${c.actualGrade}:${c.predictedGrade}`);
      expect(lockedAfter).toEqual(lockedBefore);
    }
  });

  it('setPrediction / applyPredictions skip hard truths', () => {
    const plan = gradeFirstCourses(freshPlan(), 1, 3.5);
    const locked = plan.terms[0]!.courses[0]!;

    const single = setPrediction(plan.terms, locked.attemptId, 4.0);
    expect(allCourses(single).find((c) => c.attemptId === locked.attemptId)?.actualGrade).toBe(3.5);
    expect(allCourses(single).find((c) => c.attemptId === locked.attemptId)?.predictedGrade).toBeNull();

    const bulk = applyPredictions(plan.terms, { [locked.attemptId]: 4.0 });
    expect(allCourses(bulk).find((c) => c.attemptId === locked.attemptId)?.predictedGrade).toBeNull();
  });

  it('solveForTargetCGPA grades only untaken academic rows', () => {
    const plan = gradeFirstCourses(freshPlan(), 6, 4.0);
    const solution = solveForTargetCGPA(plan, policy, repository, 3.4);
    const lockedIds = new Set(
      allCourses(plan.terms).filter((c) => c.isHardTruth).map((c) => c.attemptId),
    );
    for (const attemptId of Object.keys(solution.grades)) {
      expect(lockedIds.has(attemptId)).toBe(false);
    }
  });
});

/* ---------------------------------------------------------------------------
 * Severity presets (§3)
 * ------------------------------------------------------------------------- */

describe('Severity scenario presets', () => {
  it('BEST_CASE maximises every untaken course', () => {
    const plan = freshPlan();
    const applied = applyScenario(plan.terms, 'BEST_CASE', null);
    const untaken = allCourses(applied.terms);
    expect(untaken.length).toBeGreaterThan(0);
    for (const course of untaken) {
      if (!course.isAcademic || course.gradingType === 'PASS_FAIL') {
        expect(course.predictedGrade).toBe('PASS');
      } else {
        expect(course.predictedGrade).toBe(4.0);
      }
    }
  });

  it('WORST_CASE floors numeric academic rows at 1.0 (bare pass)', () => {
    const plan = freshPlan();
    const applied = applyScenario(plan.terms, 'WORST_CASE', 3.5);
    for (const course of applied.terms.flatMap((t) => t.courses)) {
      if (course.isAcademic && course.gradingType === 'NUMERIC_4_0') {
        expect(course.predictedGrade).toBe(1.0);
      }
    }
  });

  it('AVERAGE snaps the historical CGPA onto the 0.5 step', () => {
    expect(scenarioGradeFor(
      { gradingType: 'NUMERIC_4_0', isAcademic: true } as CourseEntry,
      'AVERAGE',
      3.27,
    )).toBe(3.5);
    expect(scenarioGradeFor(
      { gradingType: 'NUMERIC_4_0', isAcademic: true } as CourseEntry,
      'AVERAGE',
      2.99,
    )).toBe(3.0);
    // Never projects a failing "average" for a passing student.
    expect(scenarioGradeFor(
      { gradingType: 'NUMERIC_4_0', isAcademic: true } as CourseEntry,
      'AVERAGE',
      0.4,
    )).toBe(1.0);
  });
});

/* ---------------------------------------------------------------------------
 * Dual-layer standing (§1)
 * ------------------------------------------------------------------------- */

describe('computeDualStanding', () => {
  it('separates actual (hard truths only) from projected overlays', () => {
    const plan = gradeFirstCourses(freshPlan(), 3, 2.0);
    const before = computeDualStanding(plan, policy, repository, 135);

    const graded = allCourses(plan.terms).filter((c) => c.isHardTruth);
    const overlay: Record<string, GradeValue> = {};
    for (const c of allCourses(plan.terms)) {
      if (!c.isHardTruth && c.isAcademic) overlay[c.attemptId] = 4.0;
    }
    const predicted = { ...plan, terms: applyPredictions(plan.terms, overlay) };
    const after = computeDualStanding(predicted, policy, repository, 135);

    // Reality view never moves…
    expect(after.actual.cgpa).toBe(before.actual.cgpa);
    expect(after.actual.cgpa).toBeCloseTo(2.0, 2);
    // …while the canvas rises.
    expect(after.projected.cgpa!).toBeGreaterThan(after.actual.cgpa!);
    expect(after.predictionCount).toBe(Object.keys(overlay).length);
    expect(after.cgpaDelta).not.toBeNull();
    expect(graded.length).toBe(3);
  });
});

/* ---------------------------------------------------------------------------
 * Discrete honors solver (§2)
 * ------------------------------------------------------------------------- */

describe('solveForTargetCGPA', () => {
  it('produces only valid 0.5-step grades and reaches the target', () => {
    const plan = gradeFirstCourses(freshPlan(), 5, 3.0);
    const solution = solveForTargetCGPA(plan, policy, repository, 3.4);
    const scale = new Set([4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0]);
    const values = Object.values(solution.grades);
    expect(values.length).toBeGreaterThan(0);
    for (const g of values) {
      expect(scale.has(g)).toBe(true);
      // No continuous impossibilities like 3.73.
      expect(Math.abs(g * 2 - Math.round(g * 2))).toBeLessThan(1e-9);
    }
    if (solution.feasible && solution.projectedCgpa !== null) {
      expect(solution.projectedCgpa).toBeGreaterThanOrEqual(3.4 - 1e-9);
    }
    const totalFromDistribution = solution.distribution.reduce(
      (s, d) => s + d.courseCount,
      0,
    );
    expect(totalFromDistribution).toBe(values.length);
  });

  it('flags mathematically unreachable targets with a critical advisory', () => {
    const plan = gradeFirstCourses(freshPlan(), 8, 1.0);
    const solution = solveForTargetCGPA(plan, policy, repository, 4.0);
    expect(solution.feasible).toBe(false);
    expect(
      solution.advisories.some(
        (a) => a.level === 'critical' && a.message.includes('Mathematically unreachable'),
      ),
    ).toBe(true);
    expect(Object.keys(solution.grades).length).toBe(0);
  });

  it('warns that a prior 0.0 disqualifies Latin Honors even if the CGPA fits', () => {
    let plan = gradeFirstCourses(freshPlan(), 4, 4.0);
    // One recorded academic failure buried in the history (Sec. 12.4.4).
    const failed = allCourses(plan.terms).find((c) => c.isHardTruth)!;
    plan = {
      ...plan,
      terms: updateCourseGrade(plan.terms, plan.terms[0]!.termId, failed.attemptId, 0.0),
    };
    const solution = solveForTargetCGPA(plan, policy, repository, 3.4);
    const disqualifier = solution.advisories.find(
      (a) => a.level === 'critical' && a.message.includes('Latin Honors'),
    );
    expect(disqualifier).toBeDefined();
    expect(disqualifier!.message).toContain('Sec. 12.4.4');
  });

  it('surfaces the Dean’s-List trap when the plan needs sub-2.0 grades', () => {
    // Strong history + tiny remaining pool → the allocator floors at 1.0.
    const plan = freshPlan();
    const keepTermId = plan.terms[1]!.termId;
    const terms = plan.terms.map((term) =>
      term.termId === keepTermId
        ? term
        : {
            ...term,
            courses: term.courses.map((c) => ({
              ...c,
              actualGrade: 4.0 as const,
              isHardTruth: true,
            })),
          },
    );
    const stuffed: StudentPlan = { ...plan, terms };
    const solution = solveForTargetCGPA(
      stuffed,
      policy,
      repository,
      3.4,
      'NEXT_TERM',
    );
    const dips = Object.values(solution.grades).some((g) => g < 2.0);
    // The tiny remaining pool vs. a perfect 4.0 history forces sub-2.0
    // allocations — the advisor must always flag the Dean's floor breach.
    expect(dips).toBe(true);
    expect(
      solution.advisories.some((a) => a.message.includes("Dean's List warning")),
    ).toBe(true);
  });
});

/* ---------------------------------------------------------------------------
 * Promote / clear lifecycle
 * ------------------------------------------------------------------------- */

describe('prediction lifecycle', () => {
  it('promotePredictedToActual converts overlays into locked hard truths', () => {
    const plan = freshPlan();
    const target = allCourses(plan.terms).find(
      (c) => !c.isHardTruth && c.isAcademic,
    )!;
    const withPred = setPrediction(plan.terms, target.attemptId, 3.5, 'USER_WHAT_IF');
    const promoted = promotePredictedToActual(withPred, target.attemptId);
    const row = allCourses(promoted).find((c) => c.attemptId === target.attemptId)!;
    expect(row.isHardTruth).toBe(true);
    expect(row.actualGrade).toBe(3.5);
    expect(row.predictedGrade).toBeNull();
    expect(row.predictionSource).toBe('NONE');
    expect(row.hardTruthRecordedAt).toBeTruthy();
  });

  it('promoting without an id sweeps every overlay and locks hard truths', () => {
    const plan = gradeFirstCourses(freshPlan(), 2, 3.0);
    const untaken = allCourses(plan.terms)
      .filter((c) => !c.isHardTruth && c.isAcademic)
      .slice(0, 3)
      .map((c) => c.attemptId);
    let terms = plan.terms;
    for (const id of untaken) terms = setPrediction(terms, id, 4.0);
    const promoted = promotePredictedToActual(terms);
    for (const course of allCourses(promoted)) {
      if (untaken.includes(course.attemptId)) {
        expect(course.isHardTruth).toBe(true);
        expect(course.actualGrade).toBe(4.0);
        expect(course.predictedGrade).toBeNull();
      }
    }
    // Original hard truths keep their grades.
    expect(allCourses(promoted).filter((c) => c.actualGrade === 3.0).length).toBe(2);
  });

  it('clearPredictions wipes overlays only', () => {
    const plan = gradeFirstCourses(freshPlan(), 2, 3.0);
    const untaken = allCourses(plan.terms).find((c) => !c.isHardTruth)!;
    const withPred = applyScenario(plan.terms, 'BEST_CASE', 3.0);
    const cleared = clearPredictions(withPred.terms);
    const row = allCourses(cleared).find((c) => c.attemptId === untaken.attemptId)!;
    expect(row.predictedGrade).toBeNull();
    expect(row.predictionSource).toBe('NONE');
    // Hard truths survive.
    expect(allCourses(cleared).filter((c) => c.isHardTruth && c.actualGrade === 3.0)).toHaveLength(2);
  });
});
