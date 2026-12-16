/**
 * ============================================================================
 * APP ROOT (src/App.tsx) — Milestone 3 dashboard bootstrap
 * ----------------------------------------------------------------------------
 * Loads the full registry-backed CatalogRepository (async, with loading/error
 * states), mounts the PlanProvider state adapter, and composes the purely
 * presentational dashboard: HeaderBar (cascading College → Program → Plan →
 * Batch navigation + persistence bar), SetupVariablesStrip (live CGPA / unit /
 * failure-cap / honors telemetry), CourseTokenBuilder (cascading
 * [Prefix]+[Stem]+[Suffix] composer), JourneyTabs (4×3 matrix + SVG requisite
 * overlay + per-term editing), and TemplateSyncModal (Sheets/Docs round-trip).
 * All math lives in engine/controllers — this file only wires state to views.
 * ============================================================================
 */

import { useEffect, useMemo, useState, type JSX } from 'react';
import { AlertOctagon, Loader2 } from 'lucide-react';
import { loadFullCatalogRepository } from './models/RegistryLoader';
import type { CatalogRepository } from './models/CatalogRepository';
import { PlanProvider, usePlan } from './ui/PlanProvider';
import { HeaderBar } from './ui/HeaderBar';
import { SetupVariablesStrip } from './ui/SetupVariablesStrip';
import { CourseTokenBuilder } from './ui/CourseTokenBuilder';
import { JourneyTabs } from './ui/JourneyTabs';
import { SmartAdvisorHud } from './ui/SmartAdvisorHud';
import { TemplateSyncModal } from './ui/TemplateSyncModal';
import { MlsImportModal } from './ui/MlsImportModal';
import { MlsImportSummaryBanner } from './ui/MlsImportSummaryBanner';
import { PredictionPage } from './ui/PredictionPage';
import { downloadTextFile } from './ui/download';

/* ---------------------------------------------------------------------------
 * Dashboard shell (requires PlanProvider context)
 * ------------------------------------------------------------------------- */

function DashboardShell() {
  const {
    controller,
    plan,
    lastBackupAt,
    loadFlowchart,
    loadSampleFlowchart,
    resetBlankFlowchart,
    exportBackupJson,
    importBackupJson,
    markBackedUp,
  } = usePlan();

  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [mlsImportOpen, setMlsImportOpen] = useState(false);
  const [activePage, setActivePage] = useState<'FLOWCHART' | 'PREDICTION'>('FLOWCHART');

  /* Cascading Tier-1 selectors mirror the active plan. */
  const [college, setCollege] = useState(plan.collegeCode);
  const [program, setProgram] = useState(plan.programCode);
  const [planCode, setPlanCode] = useState(plan.academicPlanCode);
  const [batch, setBatch] = useState(plan.idBatch);

  useEffect(() => {
    setCollege(plan.collegeCode);
    setProgram(plan.programCode);
    setPlanCode(plan.academicPlanCode);
    setBatch(plan.idBatch);
  }, [
    plan.collegeCode,
    plan.programCode,
    plan.academicPlanCode,
    plan.idBatch,
  ]);

  const programs = useMemo(
    () => controller.getProgramsByCollege(college),
    [controller, college],
  );
  const plans = useMemo(
    () => controller.getAcademicPlans(college, program),
    [controller, college, program],
  );
  const flowcharts = useMemo(
    () => controller.getAvailableFlowcharts(college, program, planCode),
    [controller, college, program, planCode],
  );

  const courseCount = useMemo(
    () => plan.terms.reduce((sum, term) => sum + term.courses.length, 0),
    [plan.terms],
  );

  /** Finds + loads the first registered flowchart for a Tier-1 selection. */
  const navigate = (
    nextCollege: string,
    nextProgram: string,
    nextPlan: string,
    nextBatch?: string,
  ): void => {
    const matches = controller.repository
      .getFlowcharts()
      .filter(
        (fc) =>
          fc.collegeCode === nextCollege &&
          fc.programCode === nextProgram &&
          fc.academicPlanCode === nextPlan &&
          (nextBatch === undefined || fc.idBatch === nextBatch),
      );
    const target =
      matches.find((fc) => fc.idBatch === nextBatch) ??
      matches.find(
        (fc) =>
          controller
            .getAvailableFlowcharts(nextCollege, nextProgram, nextPlan)
            .some((af) => af.idBatch === fc.idBatch),
      ) ??
      matches[0];
    if (target) loadFlowchart(target.flowchartId);
  };

  const handleCollegeChange = (next: string): void => {
    setCollege(next);
    const nextProgram = controller.getProgramsByCollege(next)[0]?.programCode;
    if (!nextProgram) return;
    setProgram(nextProgram);
    const nextPlan = controller.getAcademicPlans(next, nextProgram)[0]
      ?.academicPlanCode;
    if (!nextPlan) return;
    setPlanCode(nextPlan);
    const firstBatch = controller.getAvailableFlowcharts(
      next,
      nextProgram,
      nextPlan,
    )[0]?.idBatch;
    if (firstBatch) setBatch(firstBatch);
    navigate(next, nextProgram, nextPlan, firstBatch);
  };

  const handleProgramChange = (next: string): void => {
    setProgram(next);
    const nextPlan = controller.getAcademicPlans(college, next)[0]
      ?.academicPlanCode;
    if (!nextPlan) return;
    setPlanCode(nextPlan);
    const firstBatch = controller.getAvailableFlowcharts(
      college,
      next,
      nextPlan,
    )[0]?.idBatch;
    if (firstBatch) setBatch(firstBatch);
    navigate(college, next, nextPlan, firstBatch);
  };

  const handlePlanChange = (next: string): void => {
    setPlanCode(next);
    const firstBatch = controller.getAvailableFlowcharts(
      college,
      program,
      next,
    )[0]?.idBatch;
    if (firstBatch) setBatch(firstBatch);
    navigate(college, program, next, firstBatch);
  };

  const handleBatchChange = (next: string): void => {
    setBatch(next);
    navigate(college, program, planCode, next);
  };

  const handleExport = (): void => {
    const json = exportBackupJson();
    downloadTextFile(
      `dlsu-flowchart-backup-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json',
    );
    markBackedUp();
  };

  const handleImport = (raw: string): void => {
    const result = importBackupJson(raw);
    if (!result.ok) {
      window.alert(result.error);
    } else {
      markBackedUp();
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <HeaderBar
        colleges={controller.getColleges()}
        programs={programs}
        plans={plans}
        flowcharts={flowcharts}
        selectedCollege={college}
        selectedProgram={program}
        selectedPlan={planCode}
        selectedBatch={batch}
        onCollegeChange={handleCollegeChange}
        onProgramChange={handleProgramChange}
        onPlanChange={handlePlanChange}
        onBatchChange={handleBatchChange}
        onLoadSample={loadSampleFlowchart}
        onResetBlank={resetBlankFlowchart}
        onExportJson={handleExport}
        onImportJson={handleImport}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenMlsImport={() => setMlsImportOpen(true)}
        activePage={activePage}
        onPageChange={setActivePage}
        lastBackupAt={lastBackupAt}
        courseCount={courseCount}
      />
      <main className="mx-auto max-w-[1680px] space-y-5 px-4 py-6">
        {activePage === 'PREDICTION' ? (
          <PredictionPage />
        ) : (
          <>
            <MlsImportSummaryBanner />
            <SetupVariablesStrip />
            <CourseTokenBuilder />
            <JourneyTabs />
            <SmartAdvisorHud />
          </>
        )}
      </main>
      {templatesOpen ? (
        <TemplateSyncModal onClose={() => setTemplatesOpen(false)} />
      ) : null}
      {mlsImportOpen ? (
        <MlsImportModal onClose={() => setMlsImportOpen(false)} />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Registry bootstrap (async loading + error states)
 * ------------------------------------------------------------------------- */

type BootState =
  | { status: 'loading' }
  | { status: 'ready'; repository: CatalogRepository }
  | { status: 'error'; message: string };

function BootScreen({ state }: { state: BootState }): JSX.Element {
  if (state.status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-ink">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={28} className="animate-spin text-brand" />
          <p className="font-dlsu-data text-sm text-ink-secondary">
            Loading DLSU course registry…
          </p>
        </div>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6 text-ink">
        <div className="max-w-md rounded-2xl border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] p-6">
          <h1 className="font-header text-lg font-semibold text-[var(--status-fail-text)]">
            <AlertOctagon size={18} className="mr-1.5 inline-block" />
            Registry failed to load
          </h1>
          <p className="font-dlsu-data mt-2 text-sm text-[var(--status-fail-text)]">
            {state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }
  return (
    <PlanProvider repository={state.repository}>
      <DashboardShell />
    </PlanProvider>
  );
}

export default function App(): JSX.Element {
  const [boot, setBoot] = useState<BootState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    loadFullCatalogRepository()
      .then((repository) => {
        if (!cancelled) setBoot({ status: 'ready', repository });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setBoot({
            status: 'error',
            message:
              err instanceof Error ? err.message : 'Unknown registry error.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <BootScreen state={boot} />;
}
