/**
 * ============================================================================
 * MLS AUTO-SOLVER CONTROLLER (src/controllers/mlsAutoSolver.ts)
 * ----------------------------------------------------------------------------
 * Orchestrates the post-import Term GPA Reverse-Solver pipeline:
 *   1. Scans every term in the imported StudentPlan for UNKNOWN (NGS) courses
 *      that also have an official SGPA from SampleTableExport(perTerm).xls.
 *   2. Runs `solveTermGpa` (G = [4.0..0.0], tolerance ε = 0.0005 for 3dp) and
 *      auto-applies the top-ranked (lowest-variance) combination via
 *      `applyInferredGradesToTerm`, stamping `isInferred: true`.
 *   3. Verifies Official vs. Calculated CGPA via `computeSupremeGrades`.
 *   4. Produces a structured `MlsImportSummary` + per-term solver metadata so
 *      the UI can display the summary banner and the "N combinations possible
 *      — click to switch" link on multi-combo term headers.
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type { HandbookPolicy } from '../types/registry';
import type { AcademicNumericGrade, StudentPlan } from '../types/curriculum';
import { isGpaBearing, solveTermGpa } from '../engine/termGpaSolver';
import { computeSupremeGrades } from '../engine/supremeGradeComputer';
import { applyInferredGradesToTerm } from './courseBuilderController';
import type { MlsBuildResult } from '../parser/mlsParser';

export interface MlsAutoSolvedCourse {
  attemptId: string;
  courseCode: string;
  grade: AcademicNumericGrade;
}

export interface MlsAutoSolvedTerm {
  termId: string;
  termLabel: string;
  officialSGPA: number;
  officialSGPAText: string;
  exactGpa: number;
  combinationCount: number;
  unknownAttemptIds: string[];
  appliedCourses: MlsAutoSolvedCourse[];
}

export interface MlsTermSolverMeta {
  termId: string;
  officialSGPAText: string;
  combinationCount: number;
  unknownAttemptIds: string[];
}

export interface MlsImportSummary {
  totalCoursesImported: number;
  populatedTermLabels: string[];
  termRangeLabel: string;
  officialCGPA: number | null;
  officialCGPAText: string | null;
  calculatedCGPA: number | null;
  cgpaVerified: boolean;
  autoSolvedTerms: MlsAutoSolvedTerm[];
  unsolvedTermLabels: string[];
}

export interface MlsAutoSolveResult {
  plan: StudentPlan;
  summary: MlsImportSummary;
  termSolverMeta: Record<string, MlsTermSolverMeta>;
}

export function runMlsAutoSolve(
  buildResult: MlsBuildResult,
  policy: HandbookPolicy,
  repository: CatalogRepository,
  requiredAcademicUnits: number,
  collegeFailureUnitCap?: number,
): MlsAutoSolveResult {
  let terms = buildResult.plan.terms;
  const autoSolvedTerms: MlsAutoSolvedTerm[] = [];
  const unsolvedTermLabels: string[] = [];
  const termSolverMeta: Record<string, MlsTermSolverMeta> = {};

  for (const term of terms) {
    const record = buildResult.termGpaRecords[term.termId];
    if (!record || record.officialSGPA === null) continue;

    const unknownCourses = term.courses.filter(
      (c) => isGpaBearing(c) && c.actualGrade === 'UNKNOWN',
    );
    if (unknownCourses.length === 0) continue;

    const unknownIds = new Set(unknownCourses.map((c) => c.attemptId));
    const sgpaText = record.officialSGPAText ?? record.officialSGPA.toFixed(3);
    const solved = solveTermGpa(term.courses, unknownIds, sgpaText);

    if (solved.ok && solved.combinations && solved.combinations.length > 0) {
      const best = solved.combinations[0]!;
      terms = applyInferredGradesToTerm(terms, term.termId, best.grades);

      const appliedCourses: MlsAutoSolvedCourse[] = unknownCourses
        .filter((c) => best.grades[c.attemptId] !== undefined)
        .map((c) => ({
          attemptId: c.attemptId,
          courseCode: c.courseCode,
          grade: best.grades[c.attemptId]!,
        }));

      const unknownAttemptIds = unknownCourses.map((c) => c.attemptId);

      autoSolvedTerms.push({
        termId: term.termId,
        termLabel: term.label,
        officialSGPA: record.officialSGPA,
        officialSGPAText: sgpaText,
        exactGpa: best.exactGpa,
        combinationCount: solved.combinations.length,
        unknownAttemptIds,
        appliedCourses,
      });

      termSolverMeta[term.termId] = {
        termId: term.termId,
        officialSGPAText: sgpaText,
        combinationCount: solved.combinations.length,
        unknownAttemptIds,
      };
    } else {
      unsolvedTermLabels.push(term.label);
    }
  }

  const solvedPlan: StudentPlan = {
    ...buildResult.plan,
    terms,
  };

  const report = computeSupremeGrades(
    solvedPlan,
    policy,
    repository,
    requiredAcademicUnits,
    collegeFailureUnitCap,
  );

  const calculatedCGPA = report.cgpa;
  const officialCGPA = buildResult.latestOfficialCGPA;
  const cgpaVerified =
    officialCGPA !== null &&
    calculatedCGPA !== null &&
    Math.abs(calculatedCGPA - officialCGPA) <= 0.001;

  const populated = buildResult.populatedTermLabels;
  const termRangeLabel =
    populated.length === 0
      ? 'No terms'
      : populated.length === 1
        ? populated[0]!
        : `${populated[0]}–${populated[populated.length - 1]}`;

  return {
    plan: solvedPlan,
    summary: {
      totalCoursesImported: buildResult.totalCoursesImported,
      populatedTermLabels: populated,
      termRangeLabel,
      officialCGPA,
      officialCGPAText: buildResult.latestOfficialCGPAText,
      calculatedCGPA,
      cgpaVerified,
      autoSolvedTerms,
      unsolvedTermLabels,
    },
    termSolverMeta,
  };
}
