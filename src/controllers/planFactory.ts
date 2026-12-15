/**
 * ============================================================================
 * PLAN FACTORY (src/controllers/planFactory.ts) — Controller layer
 * ----------------------------------------------------------------------------
 * Builds canonical StudentPlan templates from registry flowcharts using the
 * token/catalog resolver. Used for Reset / Load BSCS ID 124 Sample Flowchart
 * and for switching College/Program/Academic Plan/Batch in the header.
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type { FlowchartFile, FlowchartTermSpec } from '../types/registry';
import type { StudentPlan, TermTab } from '../types/curriculum';
import { buildCourseEntry } from './courseBuilderController';
import { resolveCourseProfile } from './courseUnitResolver';
import type { DashboardSetup } from './planMetrics';

export function createDefaultSetup(flowchart?: FlowchartFile): DashboardSetup {
  return {
    targetAcademicUnits: flowchart?.requiredAcademicUnits ?? 181,
    targetNonAcademicUnits: flowchart?.requiredNonAcademicUnits ?? 9,
    includeMinor: false,
    minorUnits: 12,
    defaultCreditOrigin: 'DLSU',
  };
}

function fallbackTerms(): FlowchartTermSpec[] {
  const terms: FlowchartTermSpec[] = [];
  for (let year = 1; year <= 4; year += 1) {
    for (let term = 1; term <= 3; term += 1) {
      terms.push({
        termId: `y${year}-t${term}`,
        label: `Y${year} · T${term}`,
        order: (year - 1) * 3 + term,
        courses: [],
      });
    }
  }
  return terms;
}

function termTemplateFromFlowchart(flowchart?: FlowchartFile): FlowchartTermSpec[] {
  if (!flowchart || flowchart.terms.length === 0) return fallbackTerms();
  return [...flowchart.terms].sort((a, b) => a.order - b.order);
}

/** Empty term tabs matching the flowchart term structure (courses cleared). */
export function createEmptyTermsForFlowchart(flowchart?: FlowchartFile): TermTab[] {
  return termTemplateFromFlowchart(flowchart).map((term) => ({
    termId: term.termId,
    label: term.label,
    order: term.order,
    isLOA: false,
    courses: [],
  }));
}

/** Full prescribed flowchart populated with PENDING course attempts. */
export function buildPlanFromFlowchart(
  repository: CatalogRepository,
  flowchart: FlowchartFile | undefined,
  options: { includeCourses?: boolean } = {},
): StudentPlan {
  const includeCourses = options.includeCourses ?? true;
  const terms: TermTab[] = termTemplateFromFlowchart(flowchart).map((termSpec) => {
    const courses = includeCourses
      ? termSpec.courses.map((ref) => {
          const profile = resolveCourseProfile(repository, { rawCode: ref.code });
          return buildCourseEntry(profile, { grade: 'PENDING', creditOrigin: 'DLSU' });
        })
      : [];
    return {
      termId: termSpec.termId,
      label: termSpec.label,
      order: termSpec.order,
      isLOA: false,
      courses,
    };
  });

  return {
    collegeCode: flowchart?.collegeCode ?? 'CCS',
    programCode: flowchart?.programCode ?? 'BSCS',
    academicPlanCode: flowchart?.academicPlanCode ?? 'BSCS-ST',
    idBatch: flowchart?.idBatch ?? '124',
    mode: 'ACTUAL',
    terms,
  };
}

export function createSamplePlan(
  repository: CatalogRepository,
  flowchartId?: string,
): StudentPlan {
  const flowchart = flowchartId
    ? repository.getFlowchart(flowchartId) ?? repository.getDefaultFlowchart()
    : repository.getDefaultFlowchart();
  return buildPlanFromFlowchart(repository, flowchart, { includeCourses: true });
}

export function createBlankPlan(
  repository: CatalogRepository,
  flowchartId?: string,
): StudentPlan {
  const flowchart = flowchartId
    ? repository.getFlowchart(flowchartId) ?? repository.getDefaultFlowchart()
    : repository.getDefaultFlowchart();
  return buildPlanFromFlowchart(repository, flowchart, { includeCourses: false });
}
