/**
 * Term GPA Reverse-Solver engine tests: float tolerance detection, k=1 exact
 * algebra + scale scan, k≥2 pruned backtracking with residual/variance sort,
 * UNKNOWN handling, non-academic/PENDING exclusion, achievable-range output.
 */

import { describe, expect, it } from 'vitest';
import type {
  AcademicNumericGrade,
  CourseEntry,
  GradeValue,
} from '../../types/curriculum';
import {
  decimalPlaces,
  isGpaBearing,
  parseTargetGpa,
  solveGradeCombinations,
  solveTermGpa,
  toleranceFor,
} from '../termGpaSolver';

function mkCourse(
  attemptId: string,
  units: number,
  grade: GradeValue,
  over: Partial<CourseEntry> = {},
): CourseEntry {
  return {
    attemptId,
    courseCode: attemptId.toUpperCase(),
    courseCodeAliases: [],
    title: attemptId,
    units,
    isAcademic: true,
    category: 'MAJOR_CORE',
    gradingType: 'NUMERIC_4_0',
    hardPrereqs: [],
    softPrereqs: [],
    coReqs: [],
    actualGrade: grade,
    isHardTruth: grade !== 'PENDING' && grade !== 'UNKNOWN',
    predictedGrade: null,
    predictionSource: 'NONE',
    isShiftedOutCourse: false,
    countsTowardCurrentCurriculum: true,
    creditOrigin: 'DLSU',
    isCrossEnrolledOrTransfer: false,
    ...over,
  };
}

describe('tolerance + input parsing', () => {
  it('derives ε from the entered decimal precision', () => {
    expect(decimalPlaces('2.983')).toBe(3);
    expect(toleranceFor('2.983')).toBeCloseTo(0.0005, 10);
    expect(toleranceFor('2.98')).toBeCloseTo(0.005, 10);
    expect(toleranceFor('3.0')).toBeCloseTo(0.05, 10);
    // >3 dp inputs clamp to the finest documented tolerance.
    expect(toleranceFor('2.98312')).toBeCloseTo(0.0005, 10);
  });

  it('parses strict floats in [0, 4] only', () => {
    expect(parseTargetGpa('2.983')).toBe(2.983);
    expect(parseTargetGpa('4')).toBe(4);
    expect(parseTargetGpa('')).toBeNull();
    expect(parseTargetGpa('4.1')).toBeNull();
    expect(parseTargetGpa('-0.5')).toBeNull();
    expect(parseTargetGpa('abc')).toBeNull();
  });
});

describe('isGpaBearing (float-scale membership)', () => {
  it('includes numeric and UNKNOWN academic rows only', () => {
    expect(isGpaBearing(mkCourse('a', 3, 3.5))).toBe(true);
    expect(isGpaBearing(mkCourse('b', 3, 'UNKNOWN'))).toBe(true);
    expect(isGpaBearing(mkCourse('c', 3, 'PENDING'))).toBe(false);
    expect(isGpaBearing(mkCourse('d', 3, 'DROPPED'))).toBe(false);
    expect(isGpaBearing(mkCourse('e', 3, 'PASS'))).toBe(false);
    expect(isGpaBearing(mkCourse('f', 3, '9.9'))).toBe(false);
    // NSTP-style (3) non-academic units never touch the TGPA.
    expect(
      isGpaBearing(mkCourse('g', 3, 'UNKNOWN', { isAcademic: false })),
    ).toBe(false);
    expect(isGpaBearing(mkCourse('h', 0, 3.0))).toBe(false);
    expect(
      isGpaBearing(mkCourse('i', 3, 3.0, { creditOrigin: 'TRANSFER_CREDITED' })),
    ).toBe(false);
  });
});

describe('k = 1 exact single-unknown solve', () => {
  const knowns = [
    { attemptId: 'k1', courseCode: 'K1', units: 3, numericGrade: 4.0 },
    { attemptId: 'k2', courseCode: 'K2', units: 3, numericGrade: 3.0 },
  ];
  const unknowns = [{ attemptId: 'u', courseCode: 'U1', units: 3, numericGrade: null }];

  it('finds the unique grade whose float GPA rounds to the entered 3-dp value', () => {
    // Q_known = 21, U = 9 → g = 2.5 gives (21 + 7.5)/9 = 3.1666… → the
    // student enters "3.167" (3 dp ⇒ ε = 0.0005, residual 0.00033).
    const matches = solveGradeCombinations(knowns, unknowns, 3.167, 0.0005);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.grades).toEqual({ u: 2.5 });
    expect(matches[0]?.exactGpa).toBeCloseTo(3.1666666667, 9);
    expect(matches[0]?.residual).toBeLessThanOrEqual(0.0005);
  });

  it('returns EVERY scale grade inside a looser 1-dp tolerance', () => {
    // U = 9: (21 + 3g)/9 vs 3.0 ± 0.05 → g ∈ [1.85, 2.15] → only 2.0.
    const matches = solveGradeCombinations(knowns, unknowns, 3.0, 0.05);
    expect(matches.map((m) => m.grades.u)).toEqual([2.0]);
  });

  it('sorts multiple hits by ascending float residual', () => {
    // Unknown carries 1 unit → U = 7. ε widened to 0.06 so every accepted
    // residual sits strictly away from the IEEE-754 equality cliff.
    const m = solveGradeCombinations(
      knowns,
      [{ attemptId: 'u', courseCode: 'U1', units: 1, numericGrade: null }],
      3.2,
      0.06,
    );
    // (21+g)/7 ∈ [3.14,3.26] → g ∈ (0.98,1.82] → {1.0, 1.5}; residual
    // 1.5 → 0.0143 before 1.0 → 0.0571.
    expect(m.map((x) => x.grades.u)).toEqual([1.5, 1.0]);
    const residuals = m.map((x) => x.residual);
    expect([...residuals].sort((a, b) => a - b)).toEqual(residuals);
  });
});

describe('k ≥ 2 pruned backtracking', () => {
  it('enumerates all grade pairs summing to the target and ranks by variance', () => {
    const knowns = [
      { attemptId: 'k', courseCode: 'K', units: 2, numericGrade: 3.0 },
    ];
    const unknowns = [
      { attemptId: 'A', courseCode: 'A', units: 2, numericGrade: null },
      { attemptId: 'B', courseCode: 'B', units: 2, numericGrade: null },
    ];
    // U = 6, target 3.0 ± 0.05 → 2A+2B+6 ∈ [17.7, 18.3] → A + B = 6.
    const matches = solveGradeCombinations(knowns, unknowns, 3.0, 0.05);
    const sums = matches.map(
      (m) => (m.grades.A as number) + (m.grades.B as number),
    );
    expect(sums.every((s) => s === 6)).toBe(true);
    expect(matches.length).toBe(5); // (4,2)(3.5,2.5)(3,3)(2.5,3.5)(2,4)
    // Zero-residual combos sort flat-first: (3.0, 3.0) has the lowest variance.
    expect(matches[0]?.grades).toEqual({ A: 3.0, B: 3.0 });
    expect(matches[0]?.variance).toBe(0);
    expect(matches[0]?.residual).toBeCloseTo(0, 12);
  });

  it('reports no combinations and the achievable range for impossible targets', () => {
    const courses = [
      mkCourse('x', 3, 4.0),
      mkCourse('y', 3, 4.0),
      mkCourse('u', 3, 'UNKNOWN'),
    ];
    const result = solveTermGpa(courses, new Set(['u']), '1.500');
    expect(result.ok).toBe(true);
    expect(result.combinations).toHaveLength(0);
    // All unknown grades ∈ {0…4} → GPA ∈ [24/9=2.667, 36/9=4.000].
    expect(result.minGpa?.toFixed(3)).toBe('2.667');
    expect(result.maxGpa?.toFixed(3)).toBe('4.000');
  });

  it('excludes non-academic + PENDING rows from U_total and Q_known', () => {
    const courses = [
      mkCourse('g1', 3, 3.0),
      mkCourse('nstp', 3, 'UNKNOWN', { isAcademic: false, category: 'NON_ACADEMIC_UNIT' }),
      mkCourse('pend', 3, 'PENDING'),
      mkCourse('g2', 3, 'PASS', { gradingType: 'PASS_FAIL' }),
      mkCourse('u', 3, 'UNKNOWN'),
    ];
    // Only g1 (numeric) + u (unknown) are GPA-bearing: U = 6, Q = 9.
    const result = solveTermGpa(courses, new Set(['u']), '3.000');
    expect(result.ok).toBe(true);
    expect(result.totalUnits).toBe(6);
    expect(result.knownQualityPoints).toBe(9);
    expect(result.combinations?.[0]?.grades).toEqual({ u: 3.0 });
  });

  it('rejects invalid targets and empty selections', () => {
    const courses = [mkCourse('u', 3, 'UNKNOWN')];
    expect(solveTermGpa(courses, new Set(['u']), '9.9').ok).toBe(false);
    expect(solveTermGpa(courses, new Set(), '3.0').ok).toBe(false);
  });

  it('solves the classic 2.983-style mixed term exactly once', () => {
    const courses = [
      mkCourse('a', 3, 4.0),
      mkCourse('b', 3, 3.0),
      mkCourse('c', 3, 'UNKNOWN'),
    ];
    // g = 2.5 → 28.5/9 = 3.1667? No: (12+9+7.5)/9 = 3.1667 → use 3.167.
    const result = solveTermGpa(courses, new Set(['c']), '3.167');
    const grades = result.combinations?.map((m) => m.grades.c as AcademicNumericGrade);
    expect(grades).toEqual([2.5]);
  });
});
