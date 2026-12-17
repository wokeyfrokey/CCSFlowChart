import { describe, expect, it } from 'vitest';
import {
  buildMinorPresetCourses,
  computePredictionSimulation,
  createDefaultPredictionConfig,
  createExtraGeSlot,
  evaluateHonorsStanding,
} from '../predictionSimulator';
import type { CourseEntry, StudentPlan } from '../../types/curriculum';

function mkCourse(
  attemptId: string,
  code: string,
  units: number,
  actualGrade: CourseEntry['actualGrade'],
): CourseEntry {
  return {
    attemptId,
    courseCode: code,
    courseCodeAliases: [],
    title: code,
    units,
    isAcademic: true,
    category: 'MAJOR_CORE',
    gradingType: 'NUMERIC_4_0',
    hardPrereqs: [],
    softPrereqs: [],
    coReqs: [],
    actualGrade,
    isHardTruth: typeof actualGrade === 'number',
    predictedGrade: null,
    predictionSource: 'NONE',
    isShiftedOutCourse: false,
    countsTowardCurrentCurriculum: true,
    creditOrigin: 'DLSU',
    isCrossEnrolledOrTransfer: false,
  };
}

function makePlan(): StudentPlan {
  return {
    collegeCode: 'CCS',
    programCode: 'BSCS',
    academicPlanCode: 'BSCS-ST',
    idBatch: '124',
    mode: 'ACTUAL',
    terms: [
      {
        termId: 'y1-t1',
        label: 'Y1 · T1',
        order: 1,
        isLOA: false,
        courses: [
          mkCourse('c1', 'CBPROG1', 3, 3.0),
          mkCourse('c2', 'MTH101A', 3, 3.0),
        ],
      },
      {
        termId: 'y1-t2',
        label: 'Y1 · T2',
        order: 2,
        isLOA: false,
        courses: [
          mkCourse('c3', 'CBPROG2', 3, 'PENDING'),
          mkCourse('c4', 'CSMATH1', 3, 'PENDING'),
        ],
      },
    ],
  };
}

describe('predictionSimulator', () => {
  it('computes Best, Average, Worst, and Custom Target scenarios accurately', () => {
    const plan = makePlan();
    const config = createDefaultPredictionConfig();
    config.averageAssumedGrade = 3.5;
    config.customTargetCgpa = '3.500';

    const res = computePredictionSimulation(plan, config);
    expect(res.completedUnits).toBe(6);
    expect(res.currentCgpa).toBeCloseTo(3.0, 5);
    expect(res.remainingUnits).toBe(6);

    // Best: (18 + 24) / 12 = 3.500
    expect(res.scenarios.best.projectedCgpa).toBeCloseTo(3.5, 5);
    expect(res.scenarios.best.honors.tierCode).toBe('CUM_LAUDE');

    // Average @ 3.5: (18 + 21) / 12 = 3.250
    expect(res.scenarios.average.projectedCgpa).toBeCloseTo(3.25, 5);
    expect(res.scenarios.average.honors.tierCode).toBe('HONORABLE_MENTION');

    // Worst @ 1.0: (18 + 6) / 12 = 2.000
    expect(res.scenarios.worst.projectedCgpa).toBeCloseTo(2.0, 5);
    expect(res.scenarios.worst.honors.tierCode).toBe('NONE');

    // Worst with 0.0 fail impact: (18 + 0) / 12 = 1.500
    config.worstCaseFailImpact = true;
    const resFail = computePredictionSimulation(plan, config);
    expect(resFail.scenarios.worst.projectedCgpa).toBeCloseTo(1.5, 5);

    // Custom Target 3.500 needs 4.000 avg on remaining 6u
    expect(res.customTarget.achievable).toBe(true);
    expect(res.customTarget.requiredAverageGrade).toBeCloseTo(4.0, 5);
  });

  it('computes Minor Program net added units with overlap deduction and CGPA delta', () => {
    const plan = makePlan();
    const config = createDefaultPredictionConfig();
    config.averageAssumedGrade = 3.0; // Base = 12u @ 3.0 = 3.000
    config.minor = {
      enabled: true,
      preset: 'STANDARD_12',
      overlapUnits: 3, // 12 - 3 = 9 net added units
      gradeMode: 'BATCH',
      batchGrade: 4.0,
      courses: buildMinorPresetCourses(4, 4.0),
    };

    const res = computePredictionSimulation(plan, config);
    expect(res.minorBreakdown.totalMinorUnits).toBe(12);
    expect(res.minorBreakdown.overlapUnits).toBe(3);
    expect(res.minorBreakdown.netAddedUnits).toBe(9);
    expect(res.minorBreakdown.minorQualityPoints).toBe(36);
    expect(res.minorBreakdown.baseUnits).toBe(12);
    expect(res.minorBreakdown.baseCgpa).toBeCloseTo(3.0, 5);
    expect(res.minorBreakdown.combinedUnits).toBe(21);
    // (18 + 18 + 36) / 21 = 72 / 21 = 3.42857...
    expect(res.minorBreakdown.combinedCgpa).toBeCloseTo(72 / 21, 5);
    expect(res.minorBreakdown.deltaCgpa).toBeCloseTo(72 / 21 - 3.0, 5);
  });

  it('evaluates Latin Honors standing and gap to next tier', () => {
    const hm = evaluateHonorsStanding(3.25);
    expect(hm.tierCode).toBe('HONORABLE_MENTION');
    expect(hm.nextTierLabel).toBe('Cum Laude');
    expect(hm.gapToNextTier).toBeCloseTo(0.15, 5);

    const scl = evaluateHonorsStanding(3.85);
    expect(scl.tierCode).toBe('SUMMA_CUM_LAUDE');
    expect(scl.nextTierLabel).toBeNull();
  });

  it('layers dummy GE slots onto scenarios at the assumed grade without mutating baseline', () => {
    const plan = makePlan(); // 6u @ 3.0 completed, 6u PENDING remaining
    const config = createDefaultPredictionConfig();
    config.averageAssumedGrade = 3.0;
    config.extraGeSlots = [
      createExtraGeSlot('ge-1', 1, 3, 4.0),
    ];

    const res = computePredictionSimulation(plan, config);

    // Best: (18 + (6 + 3) * 4.0) / (12 + 3) = 54 / 15 = 3.600
    expect(res.scenarios.best.projectedCgpa).toBeCloseTo(3.6, 5);
    expect(res.scenarios.best.extraGeUnits).toBe(3);
    expect(res.scenarios.best.extraGeShift).toBeCloseTo(3.6 - 3.5, 5);
    expect(res.scenarios.best.totalAcademicUnits).toBe(15);

    // Worst @ 1.0: (18 + (6 + 3) * 1.0) / 15 = 27 / 15 = 1.800
    expect(res.scenarios.worst.projectedCgpa).toBeCloseTo(1.8, 5);

    // Baseline (no GE) Best is 3.500 → GE adds exactly +0.100
    config.extraGeSlots = [];
    const noGe = computePredictionSimulation(plan, config);
    expect(noGe.scenarios.best.projectedCgpa).toBeCloseTo(3.5, 5);
    expect(noGe.scenarios.best.extraGeShift).toBe(0);

    // Combined sandbox total uses per-slot expected grades (4.0 here).
    expect(res.extraGeBreakdown.totalUnits).toBe(3);
    expect(res.extraGeBreakdown.qualityPoints).toBe(12);
    expect(res.extraGeBreakdown.combinedUnits).toBe(15);
    expect(res.extraGeBreakdown.combinedCgpa).toBeCloseTo(48 / 15, 5);

    // Flowchart plan object is never mutated.
    expect(res.remainingUnits).toBe(6);
  });

  it('counts extra GE units toward the Custom Target required average', () => {
    const plan = makePlan();
    const config = createDefaultPredictionConfig();
    config.customTargetCgpa = '3.500';
    config.extraGeSlots = [createExtraGeSlot('ge-1', 1, 3, 4.0)];
    const res = computePredictionSimulation(plan, config);
    // Future units = 6 remaining + 3 GE = 9
    expect(res.customTarget.totalFutureUnits).toBe(9);
    // Total all units = 6 completed + 9 future = 15; required avg
    // (3.5 * 15 - 18) / 9 = 34.5 / 9 = 3.833 ≤ 4.0 → achievable
    expect(res.customTarget.requiredAverageGrade).toBeCloseTo(34.5 / 9, 5);
    expect(res.customTarget.achievable).toBe(true);
  });
});
