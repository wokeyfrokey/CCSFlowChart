/**
 * ============================================================================
 * SMART ADVISOR "GOD UI" HUD (src/ui/SmartAdvisorHud.tsx)
 * ----------------------------------------------------------------------------
 * Persistent collapsible command bar available across every tab (Smart
 * Controller spec §1.2 & §5). Compact bar stays < 64px tall; the solver
 * drawer expands upward. Presentational only — all dual-layer evaluation,
 * severity presets and the discrete 0.5-step honors solver live in
 * `src/controllers/smartAdvisorController.ts`.
 * ============================================================================
 */

import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ChevronUp,
  Crosshair,
  Eraser,
  Flame,
  Gauge,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import type { GradeValue } from '../types/curriculum';
import {
  LATIN_HONORS_PRESETS,
} from '../constants/dlsuConstants';
import {
  computeDualStanding,
  solveForTargetCGPA,
  type SolverAdvisory,
  type SolverScope,
} from '../controllers/smartAdvisorController';
import { formatGpa } from './presenters';
import { DLSU_MOTION } from './motionTokens';
import { usePlan } from './PlanProvider';

const ADVISORY_TONE: Record<SolverAdvisory['level'], string> = {
  success:
    'border-[var(--status-honor-border)] bg-[var(--status-honor-bg)] text-[var(--status-honor-text)]',
  info: 'border-subtle bg-elevated text-ink-secondary',
  warning:
    'border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]',
  critical:
    'border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]',
};

function AdvisoryLine({ advisory }: { advisory: SolverAdvisory }) {
  return (
    <li
      className={`rounded-lg border px-2.5 py-1.5 text-xs leading-relaxed ${ADVISORY_TONE[advisory.level]}`}
      data-testid={`hud-advisory-${advisory.level}`}
    >
      {advisory.message}
    </li>
  );
}

export function SmartAdvisorHud() {
  const {
    plan,
    policy,
    repository,
    requiredAcademicUnits,
    collegeFailureUnitCap,
    setMode,
    applyScenario,
    applyPredictions,
    clearPredictions,
    promotePredictedToActual,
  } = usePlan();
  const reduced = useReducedMotion();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tierTarget, setTierTarget] = useState<number | null>(null);
  const [customTarget, setCustomTarget] = useState('');
  const [scope, setScope] = useState<SolverScope>('ALL_REMAINING_TERMS');

  /* Dual-layer snapshots — ACTUAL (hard truths only) vs PREDICTOR canvas. */
  const dual = useMemo(
    () =>
      computeDualStanding(
        plan,
        policy,
        repository,
        requiredAcademicUnits,
        collegeFailureUnitCap,
      ),
    [plan, policy, repository, requiredAcademicUnits, collegeFailureUnitCap],
  );

  const activeTarget =
    tierTarget ??
    (customTarget.trim() === '' ? null : Number(customTarget.replace(/,/g, '')));

  const solution = useMemo(() => {
    if (activeTarget === null || Number.isNaN(activeTarget)) return null;
    return solveForTargetCGPA(
      plan,
      policy,
      repository,
      activeTarget,
      scope,
      requiredAcademicUnits,
      collegeFailureUnitCap,
    );
  }, [
    activeTarget,
    plan,
    policy,
    repository,
    scope,
    requiredAcademicUnits,
    collegeFailureUnitCap,
  ]);

  const predictor = plan.mode === 'PREDICTOR';
  const delta = dual.cgpaDelta;
  const deltaText =
    delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(3)}`;

  const applySolverGrades = (): void => {
    if (!solution || !solution.feasible || Object.keys(solution.grades).length === 0)
      return;
    const grades: Record<string, GradeValue> = {};
    for (const [attemptId, grade] of Object.entries(solution.grades)) {
      grades[attemptId] = grade as GradeValue;
    }
    applyPredictions(grades, 'SMART_ADVISOR');
    setMode('PREDICTOR');
  };

  const scenarioButton = (
    testId: string,
    label: string,
    severity: 'BEST_CASE' | 'AVERAGE' | 'WORST_CASE',
    icon: React.ReactNode,
    tone: string,
  ) => (
    <button
      key={testId}
      type="button"
      onClick={() => applyScenario(severity, dual.actual.cgpa)}
      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:brightness-110 ${tone}`}
      data-testid={`hud-scenario-${testId}`}
      title={`Simulate ${label} across every untaken course (hard truths untouched)`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div
      className="sticky bottom-0 z-40 -mx-4 mt-6 border-t border-strong bg-canvas/95 px-4 backdrop-blur-sm sm:-mx-6 sm:px-6"
      data-testid="smart-advisor-hud"
    >
      <motion.div
        initial={false}
        animate={
          drawerOpen && !reduced ? { height: 'auto' } : { height: 0 }
        }
        transition={
          reduced ? { duration: 0 } : { duration: 0.32, ease: DLSU_MOTION.editorialEase }
        }
        className="overflow-hidden"
        data-testid="hud-solver-drawer"
        data-open={drawerOpen}
      >
        <div className="space-y-3 py-3">
          {/* Target honors / CGPA solver bar (spec §5.2) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              <Crosshair size={13} />
              Honors solver
            </span>
            {LATIN_HONORS_PRESETS.map((preset) => {
              const active = activeTarget === preset.minCGPA;
              return (
                <button
                  key={preset.tier}
                  type="button"
                  onClick={() => {
                    setTierTarget(preset.minCGPA);
                    setCustomTarget('');
                  }}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-strong bg-surface text-ink-secondary hover:text-ink'
                  }`}
                  data-testid={`hud-target-${preset.minCGPA.toFixed(1)}`}
                >
                  {preset.shortLabel} {preset.minCGPA.toFixed(3)}
                </button>
              );
            })}
            <input
              type="number"
              step={0.05}
              min={2}
              max={4}
              placeholder="Custom CGPA"
              value={customTarget}
              onChange={(e) => {
                setCustomTarget(e.target.value);
                setTierTarget(null);
              }}
              className="w-32 rounded-lg border border-strong bg-surface px-2 py-1 font-dlsu-data text-xs tabular-nums text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-secondary"
              aria-label="Custom target CGPA"
              data-testid="hud-custom-target"
            />
            <div
              className="ml-auto flex items-center gap-1 rounded-lg border border-strong bg-elevated p-0.5"
              role="group"
              aria-label="Solver scope"
            >
              {(
                [
                  ['NEXT_TERM', 'Next term'],
                  ['ALL_REMAINING_TERMS', 'Graduation'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setScope(value)}
                  className={`rounded-md px-2 py-1 text-xs transition-colors ${
                    scope === value
                      ? 'bg-brand text-white'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                  data-testid={`hud-scope-${value}`}
                  aria-pressed={scope === value}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Solver verdict */}
          {solution ? (
            <div className="space-y-2" data-testid="hud-solver-result">
              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
                <span>
                  Ceiling:{' '}
                  <strong className="font-dlsu-data tabular-nums text-ink">
                    {solution.maxPossibleCgpa?.toFixed(3) ?? '—'}
                  </strong>
                </span>
                <span>
                  Required avg:{' '}
                  <strong className="font-dlsu-data tabular-nums text-ink">
                    {solution.requiredAverage?.toFixed(3) ?? '—'}
                  </strong>
                </span>
                {solution.distribution.length > 0 ? (
                  <span>
                    Plan:{' '}
                    <strong className="font-dlsu-data text-ink">
                      {solution.distribution
                        .map(
                          (d) =>
                            `${d.courseCount}× ${d.grade.toFixed(1)} (${d.units}u)`,
                        )
                        .join(' · ')}
                    </strong>
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={applySolverGrades}
                  disabled={!solution.feasible || Object.keys(solution.grades).length === 0}
                  className="ml-auto flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  data-testid="hud-apply-solver"
                >
                  <Sparkles size={13} />
                  Apply recommended grades to predictor
                </button>
              </div>
              <ul className="space-y-1.5" aria-live="polite">
                {solution.advisories.map((advisory, i) => (
                  <AdvisoryLine key={`${advisory.level}-${i}`} advisory={advisory} />
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-ink-muted">
              Pick a Latin-honors target (or type your own CGPA) to get a
              concrete 0.5-step grade plan for your remaining courses.
            </p>
          )}
        </div>
      </motion.div>

      {/* Compact command bar — always < 64px */}
      <div className="flex h-14 items-center gap-2 overflow-x-auto sm:gap-3">
        {/* Actual vs Prediction segmented toggle */}
        <div
          className="flex shrink-0 items-center gap-0.5 rounded-lg border border-strong bg-elevated p-0.5"
          role="group"
          aria-label="Dashboard mode"
        >
          <button
            type="button"
            onClick={() => setMode('ACTUAL')}
            aria-pressed={!predictor}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              !predictor
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:text-ink'
            }`}
            data-testid="hud-mode-actual"
          >
            <ShieldCheck size={13} />
            Actual
          </button>
          <button
            type="button"
            onClick={() => setMode('PREDICTOR')}
            aria-pressed={predictor}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              predictor
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:text-ink'
            }`}
            data-testid="hud-mode-predictor"
          >
            <Gauge size={13} />
            Prediction
          </button>
        </div>

        {/* Side-by-side diff readout */}
        <div className="flex shrink-0 items-baseline gap-1.5 rounded-lg border border-subtle bg-surface px-2.5 py-1.5">
          <span className="text-[10px] uppercase tracking-wide text-ink-muted">
            Actual
          </span>
          <span
            className="font-dlsu-data text-sm font-semibold tabular-nums text-ink"
            data-testid="hud-actual-cgpa"
          >
            {formatGpa(dual.actual.cgpa)}
          </span>
          <span className="text-[10px] uppercase tracking-wide text-ink-muted">
            → Projected
          </span>
          <span
            className={`font-dlsu-data text-sm font-semibold tabular-nums ${
              predictor ? 'text-brand' : 'text-ink'
            }`}
            data-testid="hud-projected-cgpa"
          >
            {formatGpa(dual.projected.cgpa)}
          </span>
          <span
            className={`flex items-center font-dlsu-data text-xs tabular-nums ${
              delta !== null && delta < 0
                ? 'text-[var(--status-fail-text)]'
                : delta !== null && delta > 0
                  ? 'text-[var(--status-honor-text)]'
                  : 'text-ink-muted'
            }`}
            data-testid="hud-cgpa-delta"
            title="Projected − Actual CGPA"
          >
            {delta !== null && delta > 0 ? (
              <TrendingUp size={12} />
            ) : delta !== null && delta < 0 ? (
              <TrendingDown size={12} />
            ) : null}
            {predictor ? deltaText : ''}
          </span>
        </div>

        {/* Projected honors badge + predicted-units readout */}
        <span
          className="hidden shrink-0 items-center gap-1 rounded-lg border border-subtle bg-surface px-2 py-1.5 text-xs text-ink-secondary md:flex"
          data-testid="hud-projected-honors"
          title="Latin honors reachable on the current canvas"
        >
          <Star size={12} className="text-[var(--status-honor-text)]" />
          {dual.projected.latinHonors.eligible
            ? dual.projected.latinHonors.label
            : 'No honors yet'}
          {dual.predictionCount > 0 ? (
            <span className="font-dlsu-data tabular-nums text-ink-muted">
              · {dual.predictionCount} what-ifs
            </span>
          ) : null}
        </span>

        {/* 1-click severity presets */}
        <div className="flex shrink-0 items-center gap-1.5">
          {scenarioButton(
            'best',
            'Best',
            'BEST_CASE',
            <TrendingUp size={12} />,
            'border-[var(--status-honor-border)] bg-[var(--status-honor-bg)] text-[var(--status-honor-text)]',
          )}
          {scenarioButton(
            'average',
            'Average',
            'AVERAGE',
            <Gauge size={12} />,
            'border-strong bg-elevated text-ink-secondary',
          )}
          {scenarioButton(
            'worst',
            'Worst',
            'WORST_CASE',
            <Flame size={12} />,
            'border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]',
          )}
        </div>

        {/* Right cluster: promote / clear / expand */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {dual.predictionCount > 0 ? (
            <button
              type="button"
              onClick={() => promotePredictedToActual()}
              className="flex items-center gap-1 rounded-lg border border-brand bg-brand-tint px-2.5 py-1.5 text-xs font-semibold text-brand-tintText transition-colors hover:bg-brand hover:text-white"
              data-testid="hud-promote-predictions"
              title="Official MLS grades released: convert every prediction into a locked hard truth"
            >
              <Unlock size={12} />
              <span className="hidden lg:inline">
                Lock in {dual.predictionCount}
              </span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={clearPredictions}
            disabled={dual.predictionCount === 0}
            className="flex items-center gap-1 rounded-lg border border-strong bg-elevated px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="hud-clear-predictions"
            title="Clear all what-if overlays (actual transcript untouched)"
          >
            <Eraser size={12} />
            <span className="hidden lg:inline">Clear</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-strong bg-surface text-ink-secondary transition-transform hover:text-ink"
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? 'Collapse advisor drawer' : 'Expand advisor drawer'}
            data-testid="hud-expand"
          >
            <motion.span
              animate={{ rotate: drawerOpen ? 0 : 180 }}
              transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
            >
              <ChevronUp size={16} />
            </motion.span>
          </button>
        </div>
      </div>
    </div>
  );
}
