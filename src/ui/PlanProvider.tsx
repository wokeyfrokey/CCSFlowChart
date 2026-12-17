/**
 * ============================================================================
 * PLAN PROVIDER (src/ui/PlanProvider.tsx) — React state adapter
 * ----------------------------------------------------------------------------
 * Connects the framework-free controller/engine/parser layers to React via
 * useReducer + Context. Holds the active StudentPlan, repository, setup
 * variables, computed SupremeGradeReport, FlowchartLayout, lock map, and
 * dashboard metrics. Automatically persists a schema-versioned envelope to
 * localStorage so browser wipes / refreshes never lose a transcript.
 * ============================================================================
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';
import type { CatalogRepository } from '../models/CatalogRepository';
import type { HandbookPolicy } from '../types/registry';
import type {
  AcademicNumericGrade,
  CourseEntry,
  DashboardMode,
  GradeValue,
  StudentPlan,
  TermTab,
} from '../types/curriculum';
import {
  CourseBuilderController,
  addCourseToTerm,
  addLOATerm,
  addTerm,
  applyInferredGradesToTerm,
  removeCourseFromTerm,
  removeTerm,
  retakeCourse,
  setTermLOA,
  updateCourseGrade,
  updateCourseInTerm,
  type AddTermInput,
  type BuildCourseEntryOptions,
  type CourseEntryPatch,
} from '../controllers/courseBuilderController';
import {
  buildFlowchartLayout,
  getLockStatusMap,
  type CourseLockStatus,
  type FlowchartLayout,
} from '../engine/graphEngine';
import {
  computeSupremeGrades,
  type SupremeGradeReport,
} from '../engine/supremeGradeComputer';
import {
  computeDashboardMetrics,
  type DashboardMetrics,
  type DashboardSetup,
} from '../controllers/planMetrics';
import {
  buildPlanFromFlowchart,
  createDefaultSetup,
  createSamplePlan,
} from '../controllers/planFactory';
import {
  applyPredictions as applyPredictionsPure,
  applyScenario as applyScenarioPure,
  clearPredictions as clearPredictionsPure,
  promotePredictedToActual,
  setPrediction as setPredictionPure,
} from '../controllers/smartAdvisorController';
import type { ScenarioSeverity } from '../types/curriculum';
import {
  runMlsAutoSolve,
  type MlsAutoSolveResult,
  type MlsImportSummary,
  type MlsTermSolverMeta,
} from '../controllers/mlsAutoSolver';
import {
  buildPlanFromMls,
  type MlsCourseRow,
  type MlsTermRow,
} from '../parser/mlsParser';
import {
  createDefaultPredictionConfig,
  type PredictionConfig,
} from '../controllers/predictionSimulator';
import {
  loadPersistedPlanFromStorage,
  savePersistedPlanToStorage,
  serializePlanEnvelope,
  parsePersistedEnvelope,
  parseSetupPartial,
} from './planPersistence';

interface PlanState {
  plan: StudentPlan;
  setup: DashboardSetup;
  lastBackupAt: string | null;
  mlsImportSummary: MlsImportSummary | null;
  mlsTermSolverMeta: Record<string, MlsTermSolverMeta>;
  predictionConfig: PredictionConfig;
}

type PlanAction =
  | { type: 'SET_TERMS'; terms: TermTab[] }
  | { type: 'ADD_COURSE'; termId: string; profile: Parameters<typeof addCourseToTerm>[2]; options?: BuildCourseEntryOptions }
  | { type: 'UPDATE_COURSE'; termId: string; attemptId: string; patch: CourseEntryPatch }
  | { type: 'SET_GRADE'; termId: string; attemptId: string; grade: GradeValue }
  | { type: 'APPLY_INFERRED'; termId: string; grades: Record<string, AcademicNumericGrade> }
  | { type: 'REMOVE_COURSE'; termId: string; attemptId: string }
  | { type: 'RETAKE'; sourceTermId: string; attemptId: string; targetTermId: string; grade?: GradeValue }
  | { type: 'ADD_TERM'; input?: AddTermInput }
  | { type: 'ADD_LOA_TERM'; input?: Omit<AddTermInput, 'isLOA'> }
  | { type: 'REMOVE_TERM'; termId: string }
  | { type: 'SET_LOA'; termId: string; isLOA: boolean }
  | { type: 'UPDATE_SETUP'; patch: Partial<DashboardSetup> }
  | { type: 'REPLACE_PLAN'; plan: StudentPlan; setup?: DashboardSetup }
  | { type: 'IMPORT_PARSED_PLAN'; plan: StudentPlan }
  | {
      type: 'APPLY_MLS_IMPORT';
      plan: StudentPlan;
      summary: MlsImportSummary;
      termSolverMeta: Record<string, MlsTermSolverMeta>;
    }
  | { type: 'DISMISS_MLS_SUMMARY' }
  | { type: 'UPDATE_PREDICTION_CONFIG'; updater: (prev: PredictionConfig) => PredictionConfig }
  | { type: 'RESET_PREDICTION_CONFIG' }
  | { type: 'COMMIT_PREDICTION_TO_FLOWCHART' }
  | { type: 'SET_MODE'; mode: DashboardMode }
  | { type: 'SET_PREDICTION'; attemptId: string; grade: GradeValue | null; source: 'USER_WHAT_IF' | 'SMART_ADVISOR' }
  | { type: 'APPLY_PREDICTIONS'; grades: Record<string, GradeValue>; source: 'USER_WHAT_IF' | 'SMART_ADVISOR' }
  | { type: 'APPLY_SCENARIO'; severity: ScenarioSeverity; historicalCgpa: number | null }
  | { type: 'CLEAR_PREDICTIONS' }
  | { type: 'PROMOTE_PREDICTIONS'; attemptId?: string }
  | {
      type: 'RESTORE_STATE';
      plan: StudentPlan;
      setup: DashboardSetup;
      lastBackupAt: string | null;
      predictionConfig?: PredictionConfig;
    }
  | { type: 'SET_LAST_BACKUP'; timestamp: string | null };

function planReducer(state: PlanState, action: PlanAction): PlanState {
  switch (action.type) {
    case 'SET_TERMS':
      return { ...state, plan: { ...state.plan, terms: action.terms } };
    case 'ADD_COURSE':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: addCourseToTerm(state.plan.terms, action.termId, action.profile, {
            creditOrigin: state.setup.defaultCreditOrigin,
            ...action.options,
          }),
        },
      };
    case 'UPDATE_COURSE': {
      const patch: CourseEntryPatch = { ...action.patch };
      if (patch.creditOrigin !== undefined) {
        patch.isCrossEnrolledOrTransfer = patch.creditOrigin !== 'DLSU';
      }
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: updateCourseInTerm(
            state.plan.terms,
            action.termId,
            action.attemptId,
            patch,
          ),
        },
      };
    }
    case 'SET_GRADE':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: updateCourseGrade(
            state.plan.terms,
            action.termId,
            action.attemptId,
            action.grade,
          ),
        },
      };
    case 'APPLY_INFERRED':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: applyInferredGradesToTerm(
            state.plan.terms,
            action.termId,
            action.grades,
          ),
        },
      };
    case 'REMOVE_COURSE':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: removeCourseFromTerm(
            state.plan.terms,
            action.termId,
            action.attemptId,
          ),
        },
      };
    case 'RETAKE':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: retakeCourse(
            state.plan.terms,
            action.sourceTermId,
            action.attemptId,
            action.targetTermId,
            action.grade === undefined ? {} : { grade: action.grade },
          ),
        },
      };
    case 'ADD_TERM':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: addTerm(state.plan.terms, action.input ?? {}),
        },
      };
    case 'ADD_LOA_TERM':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: addLOATerm(state.plan.terms, action.input ?? {}),
        },
      };
    case 'REMOVE_TERM':
      return {
        ...state,
        plan: { ...state.plan, terms: removeTerm(state.plan.terms, action.termId) },
      };
    case 'SET_LOA':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: setTermLOA(state.plan.terms, action.termId, action.isLOA),
        },
      };
    case 'UPDATE_SETUP':
      return { ...state, setup: { ...state.setup, ...action.patch } };
    case 'REPLACE_PLAN':
      return {
        ...state,
        plan: action.plan,
        setup: action.setup ?? state.setup,
        mlsImportSummary: null,
        mlsTermSolverMeta: {},
      };
    case 'IMPORT_PARSED_PLAN':
      return {
        ...state,
        plan: { ...state.plan, terms: action.plan.terms },
        mlsImportSummary: null,
        mlsTermSolverMeta: {},
      };
    case 'APPLY_MLS_IMPORT':
      return {
        ...state,
        plan: action.plan,
        mlsImportSummary: action.summary,
        mlsTermSolverMeta: action.termSolverMeta,
      };
    case 'DISMISS_MLS_SUMMARY':
      return {
        ...state,
        mlsImportSummary: null,
      };
    case 'UPDATE_PREDICTION_CONFIG':
      return {
        ...state,
        predictionConfig: action.updater(state.predictionConfig),
      };
    case 'RESET_PREDICTION_CONFIG':
      return {
        ...state,
        predictionConfig: createDefaultPredictionConfig(),
      };
    case 'COMMIT_PREDICTION_TO_FLOWCHART': {
      let nextTerms = state.plan.terms;
      for (const term of state.plan.terms) {
        for (const course of term.courses) {
          const whatIf = state.predictionConfig.whatIfGrades[course.attemptId];
          if (
            whatIf !== undefined &&
            (course.actualGrade === 'PENDING' || course.actualGrade === 'UNKNOWN')
          ) {
            nextTerms = updateCourseGrade(nextTerms, term.termId, course.attemptId, whatIf);
          }
        }
      }
      let nextSetup = state.setup;
      if (state.predictionConfig.minor.enabled) {
        const { courses: minorCourses, gradeMode, batchGrade, overlapUnits } =
          state.predictionConfig.minor;
        const totalMinorUnits = minorCourses.reduce((s, c) => s + Math.max(0, c.units), 0);
        const netMinorUnits = Math.max(0, totalMinorUnits - Math.max(0, overlapUnits));
        for (const slot of minorCourses) {
          const targetTerm =
            nextTerms.find((t) => t.termId === slot.targetTermId) ??
            nextTerms[nextTerms.length - 1];
          if (!targetTerm) continue;
          const grade = gradeMode === 'PER_COURSE' ? slot.expectedGrade : batchGrade;
          nextTerms = addCourseToTerm(
            nextTerms,
            targetTerm.termId,
            {
              source: 'PREFIX_GRAMMAR_FALLBACK',
              code: slot.code.trim() || 'MINOR',
              title: `${slot.code.trim() || 'Minor'} (Minor Elective)`,
              name: `${slot.code.trim() || 'Minor'} (Minor Elective)`,
              category: 'MINOR_ELECTIVE',
              units: slot.units,
              displayUnits: String(slot.units),
              isAcademic: true,
              countsTowardDeansLoad: true,
              gradingType: 'NUMERIC_4_0',
              supportsDeferred99: false,
              allowedGrades: [4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0],
              aliases: [],
              suggestedHardPrereqs: [],
              suggestedSoftPrereqs: [],
              suggestedCoReqs: [],
              requisites: { hard: [], soft: [], co: [] },
            },
            { grade, creditOrigin: 'DLSU' },
          );
        }
        nextSetup = {
          ...state.setup,
          includeMinor: true,
          minorUnits: netMinorUnits,
        };
      }
      // Commit sandbox dummy GE / Free Elective slots as real flowchart courses.
      for (const slot of state.predictionConfig.extraGeSlots) {
        const targetTerm =
          nextTerms.find((t) => t.termId === slot.targetTermId) ??
          nextTerms[nextTerms.length - 1];
        if (!targetTerm) continue;
        nextTerms = addCourseToTerm(
          nextTerms,
          targetTerm.termId,
          {
            source: 'PREFIX_GRAMMAR_FALLBACK',
            code: 'GE-ELECT',
            title: slot.label.trim() || 'GE Elective',
            name: slot.label.trim() || 'GE Elective',
            category: 'PROGRAM_ELECTIVE',
            units: slot.units,
            displayUnits: String(slot.units),
            isAcademic: true,
            countsTowardDeansLoad: true,
            gradingType: 'NUMERIC_4_0',
            supportsDeferred99: false,
            allowedGrades: [4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0],
            aliases: [],
            suggestedHardPrereqs: [],
            suggestedSoftPrereqs: [],
            suggestedCoReqs: [],
            requisites: { hard: [], soft: [], co: [] },
          },
          { grade: slot.expectedGrade, creditOrigin: 'DLSU' },
        );
      }
      return {
        ...state,
        plan: { ...state.plan, terms: nextTerms },
        setup: nextSetup,
      };
    }
    case 'SET_MODE':
      return { ...state, plan: { ...state.plan, mode: action.mode } };
    case 'SET_PREDICTION':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: setPredictionPure(
            state.plan.terms,
            action.attemptId,
            action.grade,
            action.source,
          ),
        },
      };
    case 'APPLY_PREDICTIONS':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: applyPredictionsPure(
            state.plan.terms,
            action.grades,
            action.source,
          ),
        },
      };
    case 'APPLY_SCENARIO':
      return {
        ...state,
        plan: {
          ...state.plan,
          mode: 'PREDICTOR',
          terms: applyScenarioPure(
            state.plan.terms,
            action.severity,
            action.historicalCgpa,
          ).terms,
        },
      };
    case 'CLEAR_PREDICTIONS':
      return {
        ...state,
        plan: { ...state.plan, terms: clearPredictionsPure(state.plan.terms) },
      };
    case 'PROMOTE_PREDICTIONS':
      return {
        ...state,
        plan: {
          ...state.plan,
          terms: promotePredictedToActual(state.plan.terms, action.attemptId),
        },
      };
    case 'RESTORE_STATE':
      return {
        plan: action.plan,
        setup: action.setup,
        lastBackupAt: action.lastBackupAt,
        mlsImportSummary: null,
        mlsTermSolverMeta: {},
        predictionConfig: action.predictionConfig ?? createDefaultPredictionConfig(),
      };
    case 'SET_LAST_BACKUP':
      return { ...state, lastBackupAt: action.timestamp };
    default:
      return state;
  }
}

interface InitialArg {
  repository: CatalogRepository;
  initialPlan?: StudentPlan;
  initialSetup?: Partial<DashboardSetup>;
  persist: boolean;
}

function createInitialState(arg: InitialArg): PlanState {
  const { repository, initialPlan, initialSetup, persist } = arg;
  const defaultFlowchart = repository.getDefaultFlowchart();
  let plan: StudentPlan | null = initialPlan ?? null;
  let setupPatch: Partial<DashboardSetup> = initialSetup ?? {};
  let lastBackupAt: string | null = null;
  let predictionConfig: PredictionConfig = createDefaultPredictionConfig();

  if (!plan && persist) {
    const stored = loadPersistedPlanFromStorage();
    if (stored) {
      plan = stored.plan;
      setupPatch = { ...stored.setup, ...setupPatch };
      lastBackupAt = stored.lastBackupAt;
      if (stored.prediction) predictionConfig = stored.prediction;
    }
  }
  if (!plan) {
    plan = createSamplePlan(repository);
  }

  const matchingFlowchart =
    repository
      .getFlowcharts()
      .find(
        (fc) =>
          fc.collegeCode === plan!.collegeCode &&
          fc.programCode === plan!.programCode &&
          fc.academicPlanCode === plan!.academicPlanCode &&
          fc.idBatch === plan!.idBatch,
      ) ?? defaultFlowchart;

  return {
    plan,
    setup: { ...createDefaultSetup(matchingFlowchart), ...setupPatch },
    lastBackupAt,
    mlsImportSummary: null,
    mlsTermSolverMeta: {},
    predictionConfig,
  };
}

export interface PlanContextValue {
  repository: CatalogRepository;
  controller: CourseBuilderController;
  policy: HandbookPolicy;
  plan: StudentPlan;
  setup: DashboardSetup;
  lastBackupAt: string | null;
  report: SupremeGradeReport;
  layout: FlowchartLayout;
  lockMap: ReadonlyMap<string, CourseLockStatus>;
  metrics: DashboardMetrics;
  /** Effective academic units required to graduate (major + optional minor). */
  requiredAcademicUnits: number;
  /** College-specific failure unit cap from the registry, when configured. */
  collegeFailureUnitCap?: number;
  mlsImportSummary: MlsImportSummary | null;
  mlsTermSolverMeta: Record<string, MlsTermSolverMeta>;
  predictionConfig: PredictionConfig;
  updatePredictionConfig: (updater: (prev: PredictionConfig) => PredictionConfig) => void;
  resetPredictionConfig: () => void;
  commitPredictionToFlowchart: () => void;

  setGrade: (termId: string, attemptId: string, grade: GradeValue) => void;
  addCourse: (
    termId: string,
    profile: Parameters<typeof addCourseToTerm>[2],
    options?: BuildCourseEntryOptions,
  ) => void;
  updateCourse: (termId: string, attemptId: string, patch: CourseEntryPatch) => void;
  removeCourse: (termId: string, attemptId: string) => void;
  applyInferredGrades: (
    termId: string,
    grades: Record<string, AcademicNumericGrade>,
  ) => void;
  retakeCourse: (
    sourceTermId: string,
    attemptId: string,
    targetTermId: string,
    grade?: GradeValue,
  ) => void;
  addTerm: (input?: AddTermInput) => void;
  addLOATerm: (input?: Omit<AddTermInput, 'isLOA'>) => void;
  removeTerm: (termId: string) => void;
  setTermLOA: (termId: string, isLOA: boolean) => void;
  updateSetup: (patch: Partial<DashboardSetup>) => void;
  loadFlowchart: (flowchartId: string) => void;
  loadSampleFlowchart: () => void;
  resetBlankFlowchart: () => void;
  importParsedPlan: (plan: StudentPlan) => void;
  importMlsData: (
    perCourseRows: readonly MlsCourseRow[],
    perTermRows: readonly MlsTermRow[],
  ) => MlsAutoSolveResult;
  dismissMlsSummary: () => void;
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => { ok: true } | { ok: false; error: string };
  markBackedUp: () => void;

  /* --- Smart Controller / Predictor HUD actions (hard truths immutable) --- */
  setMode: (mode: DashboardMode) => void;
  setPrediction: (
    attemptId: string,
    grade: GradeValue | null,
    source?: 'USER_WHAT_IF' | 'SMART_ADVISOR',
  ) => void;
  applyPredictions: (
    grades: Record<string, GradeValue>,
    source?: 'USER_WHAT_IF' | 'SMART_ADVISOR',
  ) => void;
  applyScenario: (severity: ScenarioSeverity, historicalCgpa: number | null) => void;
  clearPredictions: () => void;
  promotePredictedToActual: (attemptId?: string) => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export interface PlanProviderProps {
  repository: CatalogRepository;
  initialPlan?: StudentPlan;
  initialSetup?: Partial<DashboardSetup>;
  persist?: boolean;
  children: ReactNode;
}

export function PlanProvider({
  repository,
  initialPlan,
  initialSetup,
  persist = true,
  children,
}: PlanProviderProps): ReactNode {
  const [state, dispatch] = useReducer(planReducer, {
    repository,
    initialPlan,
    initialSetup,
    persist,
  }, createInitialState);

  const policy = repository.getPolicy();
  const controller = useMemo(
    () => new CourseBuilderController(repository),
    [repository],
  );

  const effectiveAcademicTarget =
    state.setup.targetAcademicUnits +
    (state.setup.includeMinor ? state.setup.minorUnits : 0);

  const collegeConfig =
    repository.getCollege(state.plan.collegeCode) ??
    repository.getColleges()[0];

  const report = useMemo(() => {
    if (!policy) return null;
    return computeSupremeGrades(
      state.plan,
      policy,
      repository,
      effectiveAcademicTarget,
      collegeConfig?.failureUnitCap,
    );
  }, [state.plan, policy, repository, effectiveAcademicTarget, collegeConfig]);

  const layout = useMemo(
    () => buildFlowchartLayout(state.plan, repository),
    [state.plan, repository],
  );

  const lockMap = useMemo(
    () => getLockStatusMap(state.plan, repository),
    [state.plan, repository],
  );

  const metrics = useMemo(() => {
    if (!policy || !report) return null;
    return computeDashboardMetrics(
      state.plan,
      report,
      policy,
      repository,
      state.setup,
    );
  }, [state.plan, report, policy, repository, state.setup]);

  useEffect(() => {
    if (!persist) return;
    savePersistedPlanToStorage(
      state.plan,
      state.setup,
      state.lastBackupAt,
      undefined,
      state.predictionConfig,
    );
  }, [persist, state.plan, state.setup, state.lastBackupAt, state.predictionConfig]);

  const setGrade = useCallback(
    (termId: string, attemptId: string, grade: GradeValue) => {
      dispatch({ type: 'SET_GRADE', termId, attemptId, grade });
    },
    [],
  );

  const addCourse = useCallback(
    (
      termId: string,
      profile: Parameters<typeof addCourseToTerm>[2],
      options?: BuildCourseEntryOptions,
    ) => {
      dispatch({
        type: 'ADD_COURSE',
        termId,
        profile,
        ...(options ? { options } : {}),
      });
    },
    [],
  );

  const updateCourse = useCallback(
    (termId: string, attemptId: string, patch: CourseEntryPatch) => {
      dispatch({ type: 'UPDATE_COURSE', termId, attemptId, patch });
    },
    [],
  );

  const removeCourse = useCallback((termId: string, attemptId: string) => {
    dispatch({ type: 'REMOVE_COURSE', termId, attemptId });
  }, []);

  const applyInferredGrades = useCallback(
    (termId: string, grades: Record<string, AcademicNumericGrade>) => {
      dispatch({ type: 'APPLY_INFERRED', termId, grades });
    },
    [],
  );

  const retake = useCallback(
    (
      sourceTermId: string,
      attemptId: string,
      targetTermId: string,
      grade?: GradeValue,
    ) => {
      dispatch({
        type: 'RETAKE',
        sourceTermId,
        attemptId,
        targetTermId,
        ...(grade === undefined ? {} : { grade }),
      });
    },
    [],
  );

  const addTermAction = useCallback((input?: AddTermInput) => {
    dispatch({ type: 'ADD_TERM', ...(input ? { input } : {}) });
  }, []);

  const addLOATermAction = useCallback(
    (input?: Omit<AddTermInput, 'isLOA'>) => {
      dispatch({ type: 'ADD_LOA_TERM', ...(input ? { input } : {}) });
    },
    [],
  );

  const removeTermAction = useCallback((termId: string) => {
    dispatch({ type: 'REMOVE_TERM', termId });
  }, []);

  const setLOAAction = useCallback((termId: string, isLOA: boolean) => {
    dispatch({ type: 'SET_LOA', termId, isLOA });
  }, []);

  const updateSetup = useCallback((patch: Partial<DashboardSetup>) => {
    dispatch({ type: 'UPDATE_SETUP', patch });
  }, []);

  const loadFlowchart = useCallback(
    (flowchartId: string) => {
      const flowchart = repository.getFlowchart(flowchartId);
      if (!flowchart) return;
      const plan = buildPlanFromFlowchart(repository, flowchart, {
        includeCourses: true,
      });
      dispatch({
        type: 'REPLACE_PLAN',
        plan,
        setup: createDefaultSetup(flowchart),
      });
    },
    [repository],
  );

  const loadSampleFlowchart = useCallback(() => {
    const flowchart =
      repository.getFlowchart('CCS.BSCS-ST.ID124') ??
      repository.getDefaultFlowchart();
    const plan = createSamplePlan(repository);
    dispatch({
      type: 'REPLACE_PLAN',
      plan,
      setup: createDefaultSetup(flowchart),
    });
  }, [repository]);

  const resetBlankFlowchart = useCallback(() => {
    const flowchart = repository
      .getFlowcharts()
      .find(
        (fc) =>
          fc.collegeCode === state.plan.collegeCode &&
          fc.programCode === state.plan.programCode &&
          fc.academicPlanCode === state.plan.academicPlanCode &&
          fc.idBatch === state.plan.idBatch,
      );
    if (flowchart) {
      const plan = buildPlanFromFlowchart(repository, flowchart, {
        includeCourses: false,
      });
      dispatch({ type: 'REPLACE_PLAN', plan });
      return;
    }
    const clearedTerms = state.plan.terms.map((term) => ({
      ...term,
      courses: [] as CourseEntry[],
    }));
    dispatch({ type: 'SET_TERMS', terms: clearedTerms });
  }, [repository, state.plan]);

  const importParsedPlan = useCallback((plan: StudentPlan) => {
    dispatch({ type: 'IMPORT_PARSED_PLAN', plan });
  }, []);

  const importMlsData = useCallback(
    (
      perCourseRows: readonly MlsCourseRow[],
      perTermRows: readonly MlsTermRow[],
    ): MlsAutoSolveResult => {
      const built = buildPlanFromMls(perCourseRows, perTermRows, repository, {
        collegeCode: state.plan.collegeCode,
        programCode: state.plan.programCode,
        academicPlanCode: state.plan.academicPlanCode,
        idBatch: state.plan.idBatch,
        mode: 'ACTUAL',
      });
      if (!policy) {
        throw new Error('PlanProvider requires an active handbook policy.');
      }
      const solved = runMlsAutoSolve(
        built,
        policy,
        repository,
        effectiveAcademicTarget,
        collegeConfig?.failureUnitCap,
      );
      dispatch({
        type: 'APPLY_MLS_IMPORT',
        plan: solved.plan,
        summary: solved.summary,
        termSolverMeta: solved.termSolverMeta,
      });
      return solved;
    },
    [
      repository,
      state.plan.collegeCode,
      state.plan.programCode,
      state.plan.academicPlanCode,
      state.plan.idBatch,
      policy,
      effectiveAcademicTarget,
      collegeConfig?.failureUnitCap,
    ],
  );

  const dismissMlsSummary = useCallback(() => {
    dispatch({ type: 'DISMISS_MLS_SUMMARY' });
  }, []);

  const updatePredictionConfig = useCallback(
    (updater: (prev: PredictionConfig) => PredictionConfig) => {
      dispatch({ type: 'UPDATE_PREDICTION_CONFIG', updater });
    },
    [],
  );

  const resetPredictionConfig = useCallback(() => {
    dispatch({ type: 'RESET_PREDICTION_CONFIG' });
  }, []);

  const commitPredictionToFlowchart = useCallback(() => {
    dispatch({ type: 'COMMIT_PREDICTION_TO_FLOWCHART' });
  }, []);

  const exportBackupJson = useCallback(
    () =>
      serializePlanEnvelope(
        state.plan,
        state.setup,
        state.lastBackupAt,
        state.predictionConfig,
      ),
    [state.plan, state.setup, state.lastBackupAt, state.predictionConfig],
  );

  const markBackedUp = useCallback(() => {
    dispatch({ type: 'SET_LAST_BACKUP', timestamp: new Date().toISOString() });
  }, []);

  const setMode = useCallback((mode: DashboardMode) => {
    dispatch({ type: 'SET_MODE', mode });
  }, []);

  const setPrediction = useCallback(
    (
      attemptId: string,
      grade: GradeValue | null,
      source: 'USER_WHAT_IF' | 'SMART_ADVISOR' = 'USER_WHAT_IF',
    ) => {
      dispatch({ type: 'SET_PREDICTION', attemptId, grade, source });
    },
    [],
  );

  const applyPredictions = useCallback(
    (
      grades: Record<string, GradeValue>,
      source: 'USER_WHAT_IF' | 'SMART_ADVISOR' = 'SMART_ADVISOR',
    ) => {
      dispatch({ type: 'APPLY_PREDICTIONS', grades, source });
    },
    [],
  );

  const applyScenario = useCallback(
    (severity: ScenarioSeverity, historicalCgpa: number | null) => {
      dispatch({ type: 'APPLY_SCENARIO', severity, historicalCgpa });
    },
    [],
  );

  const clearPredictions = useCallback(() => {
    dispatch({ type: 'CLEAR_PREDICTIONS' });
  }, []);

  const promotePredictions = useCallback((attemptId?: string) => {
    dispatch(
      attemptId === undefined
        ? { type: 'PROMOTE_PREDICTIONS' }
        : { type: 'PROMOTE_PREDICTIONS', attemptId },
    );
  }, []);

  const importBackupJson = useCallback(
    (raw: string): { ok: true } | { ok: false; error: string } => {
      const parsed = parsePersistedEnvelope(raw);
      if (!parsed) {
        return { ok: false, error: 'Invalid backup file — expected schema v1 StudentPlan JSON.' };
      }
      const matchingFlowchart =
        repository
          .getFlowcharts()
          .find(
            (fc) =>
              fc.collegeCode === parsed.plan.collegeCode &&
              fc.programCode === parsed.plan.programCode &&
              fc.academicPlanCode === parsed.plan.academicPlanCode &&
              fc.idBatch === parsed.plan.idBatch,
          ) ?? repository.getDefaultFlowchart();
      const setup: DashboardSetup = {
        ...createDefaultSetup(matchingFlowchart),
        ...parseSetupPartial(parsed.setup),
      };
      dispatch({
        type: 'RESTORE_STATE',
        plan: parsed.plan,
        setup,
        lastBackupAt: parsed.lastBackupAt,
        ...(parsed.prediction ? { predictionConfig: parsed.prediction } : {}),
      });
      return { ok: true };
    },
    [repository],
  );

  if (!policy || !report || !metrics) {
    throw new Error('PlanProvider requires a repository with an active handbook policy.');
  }

  const value: PlanContextValue = {
    repository,
    controller,
    policy,
    plan: state.plan,
    setup: state.setup,
    lastBackupAt: state.lastBackupAt,
    report,
    layout,
    lockMap,
    metrics,
    requiredAcademicUnits: effectiveAcademicTarget,
    collegeFailureUnitCap: collegeConfig?.failureUnitCap,
    mlsImportSummary: state.mlsImportSummary,
    mlsTermSolverMeta: state.mlsTermSolverMeta,
    predictionConfig: state.predictionConfig,
    updatePredictionConfig,
    resetPredictionConfig,
    commitPredictionToFlowchart,
    setGrade,
    addCourse,
    updateCourse,
    removeCourse,
    applyInferredGrades,
    retakeCourse: retake,
    addTerm: addTermAction,
    addLOATerm: addLOATermAction,
    removeTerm: removeTermAction,
    setTermLOA: setLOAAction,
    updateSetup,
    loadFlowchart,
    loadSampleFlowchart,
    resetBlankFlowchart,
    importParsedPlan,
    importMlsData,
    dismissMlsSummary,
    exportBackupJson,
    importBackupJson,
    markBackedUp,
    setMode,
    setPrediction,
    applyPredictions,
    applyScenario,
    clearPredictions,
    promotePredictedToActual: promotePredictions,
  };

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan must be used inside <PlanProvider>.');
  return ctx;
}
