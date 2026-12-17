/**
 * ============================================================================
 * DEDICATED PREDICTION PAGE (src/ui/PredictionPage.tsx)
 * ----------------------------------------------------------------------------
 * Full-page non-destructive sandbox for CGPA forecasting, scenario modeling
 * (Best / Average / Worst / Custom Target), optional DLSU Minor Program
 * simulation, and interactive per-course/per-term remaining grade what-ifs.
 * Never mutates the main Flowchart unless the user explicitly clicks
 * "Commit to Flowchart".
 * ============================================================================
 */

import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Crosshair,
  GraduationCap,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  LATIN_HONORS_PRESETS,
  NUMERIC_GRADE_SCALE,
} from '../constants/dlsuConstants';
import type { AcademicNumericGrade } from '../types/curriculum';
import {
  EXTRA_GE_UNIT_OPTIONS,
  MINOR_PRESETS,
  buildMinorPresetCourses,
  computePredictionSimulation,
  createExtraGeSlot,
  type ExtraGeSlot,
  type MinorPresetId,
  type ScenarioProjection,
} from '../controllers/predictionSimulator';
import { usePlan } from './PlanProvider';

const NUMERIC_OPTIONS = NUMERIC_GRADE_SCALE.filter(
  (g): g is AcademicNumericGrade => typeof g === 'number',
);

function formatSignedDelta(delta: number): string {
  const sign = delta >= 0 ? '+' : '';
  return `${sign}${delta.toFixed(3)}`;
}

function ScenarioCard({
  scenario,
  minorEnabled,
  children,
}: {
  scenario: ScenarioProjection;
  minorEnabled: boolean;
  children?: React.ReactNode;
}) {
  const toneClass =
    scenario.id === 'BEST'
      ? 'border-[var(--status-honor-border)] bg-[var(--status-honor-bg)]/40'
      : scenario.id === 'WORST'
        ? 'border-[var(--status-fail-border)] bg-[var(--status-fail-bg)]/35'
        : 'border-strong bg-surface';

  return (
    <article
      data-testid={`prediction-scenario-${scenario.id.toLowerCase()}`}
      className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm ${toneClass}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-dlsu-header text-sm font-bold text-ink">
            {scenario.label}
          </h3>
          <span className="font-dlsu-data rounded-full border border-strong bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
            @ {scenario.assumedGrade.toFixed(2)}
          </span>
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          <span
            className="font-dlsu-data text-3xl font-bold tabular-nums text-ink"
            data-testid={`scenario-cgpa-${scenario.id.toLowerCase()}`}
          >
            {scenario.projectedCgpa.toFixed(3)}
          </span>
          {minorEnabled ? (
            <span
              className={`font-dlsu-data inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                scenario.minorShift >= 0
                  ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]'
                  : 'bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]'
              }`}
            >
              {scenario.minorShift >= 0 ? (
                <TrendingUp size={11} />
              ) : (
                <TrendingDown size={11} />
              )}
              {formatSignedDelta(scenario.minorShift)} minor
            </span>
          ) : null}
          {scenario.extraGeUnits > 0 ? (
            <span
              data-testid={`scenario-ge-${scenario.id.toLowerCase()}`}
              className="font-dlsu-data inline-flex items-center gap-0.5 rounded-full border border-emerald-800/70 bg-[#0b1f1a] px-2 py-0.5 text-[11px] font-semibold text-emerald-200"
            >
              <Plus size={11} />
              {scenario.extraGeUnits}u · {formatSignedDelta(scenario.extraGeShift)}
              {' extra GE'}
            </span>
          ) : null}
        </div>

        <dl className="mt-3 space-y-1 text-xs text-ink-secondary">
          <div className="flex justify-between">
            <dt>Total Academic Units</dt>
            <dd className="font-dlsu-data font-semibold tabular-nums text-ink">
              {scenario.totalAcademicUnits}u
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>Total Quality Points</dt>
            <dd className="font-dlsu-data font-semibold tabular-nums text-ink">
              {scenario.totalQualityPoints.toFixed(1)}
            </dd>
          </div>
        </dl>

        {children}
      </div>

      <div className="mt-3 rounded-xl border border-strong bg-canvas/80 p-2.5 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-ink">
          <Award size={13} className="text-brand" />
          <span>{scenario.honors.tierLabel}</span>
        </div>
        {scenario.honors.gapToNextTier !== null && scenario.honors.nextTierLabel ? (
          <p className="mt-0.5 font-dlsu-data text-[11px] text-ink-muted">
            +{scenario.honors.gapToNextTier.toFixed(3)} needed for{' '}
            {scenario.honors.nextTierLabel} ({scenario.honors.nextTierMinCgpa?.toFixed(1)})
          </p>
        ) : (
          <p className="mt-0.5 font-dlsu-data text-[11px] text-[var(--status-honor-text)]">
            Highest Latin Honors tier reached
          </p>
        )}
      </div>
    </article>
  );
}

export function PredictionPage() {
  const {
    plan,
    predictionConfig,
    updatePredictionConfig,
    resetPredictionConfig,
    commitPredictionToFlowchart,
  } = usePlan();

  const [committedBanner, setCommittedBanner] = useState(false);

  const sim = useMemo(
    () => computePredictionSimulation(plan, predictionConfig),
    [plan, predictionConfig],
  );

  const sortedTerms = useMemo(
    () => [...plan.terms].sort((a, b) => a.order - b.order),
    [plan.terms],
  );

  const groupedRemaining = useMemo(() => {
    const map = new Map<
      string,
      { termId: string; termLabel: string; items: typeof sim.remainingCourses }
    >();
    for (const item of sim.remainingCourses) {
      const existing = map.get(item.termId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.termId, {
          termId: item.termId,
          termLabel: item.termLabel,
          items: [item],
        });
      }
    }
    return Array.from(map.values());
  }, [sim.remainingCourses]);

  const handlePresetChange = (preset: MinorPresetId): void => {
    updatePredictionConfig((prev) => {
      const count =
        preset === 'STANDARD_12'
          ? 4
          : preset === 'EXTENDED_15'
            ? 5
            : preset === 'FULL_TRACK_18'
              ? 6
              : prev.minor.courses.length || 4;
      const courses =
        preset === 'CUSTOM'
          ? prev.minor.courses
          : buildMinorPresetCourses(count, prev.minor.batchGrade);
      return {
        ...prev,
        minor: {
          ...prev.minor,
          preset,
          courses,
        },
      };
    });
  };

  const handleCommit = (): void => {
    commitPredictionToFlowchart();
    setCommittedBanner(true);
    window.setTimeout(() => setCommittedBanner(false), 3000);
  };

  const lastTermId = sortedTerms[sortedTerms.length - 1]?.termId;

  const addGeSlot = (units: number): void => {
    updatePredictionConfig((prev) => ({
      ...prev,
      extraGeSlots: [
        ...prev.extraGeSlots,
        createExtraGeSlot(
          `ge-slot-${Date.now().toString(36)}-${prev.extraGeSlots.length}`,
          prev.extraGeSlots.length + 1,
          units,
          4.0,
          lastTermId,
        ),
      ],
    }));
  };

  const patchGeSlot = (id: string, patch: Partial<ExtraGeSlot>): void => {
    updatePredictionConfig((prev) => ({
      ...prev,
      extraGeSlots: prev.extraGeSlots.map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    }));
  };

  const removeGeSlot = (id: string): void => {
    updatePredictionConfig((prev) => ({
      ...prev,
      extraGeSlots: prev.extraGeSlots.filter((s) => s.id !== id),
    }));
  };

  const setAllGeGrades = (grade: AcademicNumericGrade): void => {
    updatePredictionConfig((prev) => ({
      ...prev,
      extraGeSlots: prev.extraGeSlots.map((s) => ({ ...s, expectedGrade: grade })),
    }));
  };

  return (
    <div className="space-y-6" data-testid="prediction-page">
      {/* Top Baseline & Sandbox Controls */}
      <section className="flex flex-col gap-3 rounded-2xl border border-strong bg-surface p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-dlsu-header flex items-center gap-2 text-lg font-bold text-ink">
            <Sparkles size={18} className="text-brand" />
            CGPA Prediction &amp; Minor Program Simulator
          </h2>
          <p className="mt-0.5 font-dlsu-data text-xs text-ink-secondary">
            Read-only baseline: <strong>{sim.completedUnits}u</strong> graded (Current
            CGPA{' '}
            <strong>
              {sim.currentCgpa !== null ? sim.currentCgpa.toFixed(3) : '—'}
            </strong>
            ) · <strong>{sim.remainingUnits}u</strong> remaining in flowchart
            {sim.minorBreakdown.enabled
              ? ` · +${sim.minorBreakdown.netAddedUnits}u net minor`
              : ''}
            {sim.extraGeBreakdown.count > 0
              ? ` · +${sim.extraGeBreakdown.totalUnits}u extra GE`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {committedBanner ? (
            <span
              data-testid="commit-success-badge"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-pass-text)]"
            >
              <CheckCircle2 size={13} />
              Committed to Flowchart
            </span>
          ) : null}
          <button
            type="button"
            onClick={resetPredictionConfig}
            data-testid="prediction-reset-button"
            className="inline-flex items-center gap-1.5 rounded-lg border border-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-elevated hover:text-ink"
          >
            <RotateCcw size={13} />
            Reset Sandbox
          </button>
          <button
            type="button"
            onClick={handleCommit}
            data-testid="prediction-commit-button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            <Save size={13} />
            Commit to Flowchart
          </button>
        </div>
      </section>

      {/* 1. Scenario Projections */}
      <section aria-label="Scenario Projections" className="space-y-3">
        <h2 className="font-dlsu-header text-base font-bold text-ink">
          1 · Scenario Projections
        </h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <ScenarioCard
            scenario={sim.scenarios.best}
            minorEnabled={sim.minorBreakdown.enabled}
          />

          <ScenarioCard
            scenario={sim.scenarios.average}
            minorEnabled={sim.minorBreakdown.enabled}
          >
            <div className="mt-3 space-y-1.5 border-t border-subtle pt-2.5">
              <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                <label htmlFor="avg-grade-slider">Assumed Average</label>
                {sim.currentCgpa !== null ? (
                  <button
                    type="button"
                    onClick={() =>
                      updatePredictionConfig((prev) => ({
                        ...prev,
                        averageAssumedGrade: Number(sim.currentCgpa!.toFixed(2)),
                      }))
                    }
                    className="font-dlsu-data text-[11px] font-medium text-brand underline underline-offset-2 hover:text-brand-hover"
                  >
                    Use Current CGPA ({sim.currentCgpa.toFixed(2)})
                  </button>
                ) : null}
              </div>
              <input
                id="avg-grade-slider"
                type="range"
                min="1"
                max="4"
                step="0.05"
                value={predictionConfig.averageAssumedGrade}
                onChange={(e) => {
                  const val = Number.parseFloat(e.target.value);
                  if (Number.isFinite(val)) {
                    updatePredictionConfig((prev) => ({
                      ...prev,
                      averageAssumedGrade: val,
                    }));
                  }
                }}
                data-testid="average-grade-slider"
                className="w-full accent-[var(--brand-primary)]"
              />
            </div>
          </ScenarioCard>

          <ScenarioCard
            scenario={sim.scenarios.worst}
            minorEnabled={sim.minorBreakdown.enabled}
          >
            <label className="mt-3 flex cursor-pointer items-center gap-2 border-t border-subtle pt-2.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={predictionConfig.worstCaseFailImpact}
                onChange={(e) =>
                  updatePredictionConfig((prev) => ({
                    ...prev,
                    worstCaseFailImpact: e.target.checked,
                  }))
                }
                data-testid="worst-fail-toggle"
                className="accent-[var(--brand-primary)]"
              />
              Include 0.0 fail impact (instead of 1.0 min pass)
            </label>
          </ScenarioCard>

          {/* Custom Target Card */}
          <article
            data-testid="prediction-scenario-custom"
            className="flex flex-col justify-between rounded-2xl border border-strong bg-surface p-4 shadow-sm"
          >
            <div>
              <h3 className="font-dlsu-header flex items-center gap-1.5 text-sm font-bold text-ink">
                <Crosshair size={14} className="text-brand" />
                Custom Target
              </h3>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="4"
                  aria-label="Custom target CGPA"
                  data-testid="custom-target-input"
                  value={predictionConfig.customTargetCgpa}
                  onChange={(e) =>
                    updatePredictionConfig((prev) => ({
                      ...prev,
                      customTargetCgpa: e.target.value,
                    }))
                  }
                  className="w-28 rounded-lg border border-strong bg-canvas px-2.5 py-1.5 font-dlsu-data text-sm tabular-nums text-ink outline-none focus:border-brand"
                />
                <div className="flex flex-wrap gap-1">
                  {LATIN_HONORS_PRESETS.map((preset) => (
                    <button
                      key={preset.tier}
                      type="button"
                      onClick={() =>
                        updatePredictionConfig((prev) => ({
                          ...prev,
                          customTargetCgpa: preset.minCGPA.toFixed(3),
                        }))
                      }
                      className="rounded border border-strong bg-canvas px-1.5 py-0.5 font-dlsu-data text-[10px] text-ink-secondary hover:bg-elevated hover:text-ink"
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {sim.customTarget.targetCgpa !== null ? (
                <div className="mt-3 space-y-1 text-xs">
                  <div className="flex justify-between text-ink-secondary">
                    <span>Future units</span>
                    <span className="font-dlsu-data font-semibold text-ink">
                      {sim.customTarget.totalFutureUnits}u
                    </span>
                  </div>
                  <div className="flex justify-between text-ink-secondary">
                    <span>Required avg</span>
                    <span
                      data-testid="custom-target-required"
                      className={`font-dlsu-data font-bold ${
                        sim.customTarget.achievable
                          ? 'text-[var(--status-pass-text)]'
                          : 'text-[var(--status-fail-text)]'
                      }`}
                    >
                      {sim.customTarget.requiredAverageGrade !== null
                        ? sim.customTarget.requiredAverageGrade.toFixed(3)
                        : '—'}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="mt-3 rounded-xl border border-strong bg-canvas/80 p-2.5 text-xs">
              {sim.customTarget.targetCgpa === null ? (
                <span className="text-ink-muted">Enter a target CGPA (0.000–4.000).</span>
              ) : sim.customTarget.achievable ? (
                <span className="font-medium text-[var(--status-pass-text)]">
                  Achievable — {sim.customTarget.honors?.tierLabel ?? 'Target'}
                </span>
              ) : (
                <span className="font-medium text-[var(--status-fail-text)]">
                  Exceeds 4.000 ceiling with current remaining units
                </span>
              )}
            </div>
          </article>
        </div>
      </section>

      {/* 2. Optional DLSU Minor Program Module */}
      <section
        aria-label="Optional DLSU Minor Program Simulator"
        data-testid="minor-simulator-section"
        className="rounded-2xl border border-strong bg-surface p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-dlsu-header flex items-center gap-2 text-base font-bold text-ink">
              <GraduationCap size={17} className="text-brand" />
              2 · Optional Minor Program Simulator
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Simulate adding a DLSU Minor (12u, 15u, 18u, or Custom) with overlap
              deductions without modifying your actual flowchart.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-strong bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={predictionConfig.minor.enabled}
              onChange={(e) =>
                updatePredictionConfig((prev) => ({
                  ...prev,
                  minor: { ...prev.minor, enabled: e.target.checked },
                }))
              }
              data-testid="minor-enable-toggle"
              className="accent-[var(--brand-primary)]"
            />
            Enable Minor Simulation: {predictionConfig.minor.enabled ? 'ON' : 'OFF'}
          </label>
        </div>

        {/* Live Total & Delta Breakdown */}
        <div className="mt-4 grid gap-3 rounded-xl border border-strong bg-canvas p-4 md:grid-cols-3">
          <div>
            <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-ink-muted">
              Base Flowchart Total
            </span>
            <p className="mt-1 font-dlsu-data text-sm font-semibold text-ink">
              {sim.minorBreakdown.baseUnits} academic units →{' '}
              <span data-testid="minor-base-cgpa">
                {sim.minorBreakdown.baseCgpa.toFixed(3)}
              </span>
            </p>
          </div>
          <div>
            <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-ink-muted">
              Minor Program Addition
            </span>
            <p className="mt-1 font-dlsu-data text-sm font-semibold text-ink">
              +{sim.minorBreakdown.netAddedUnits} net academic units (
              {sim.minorBreakdown.minorQualityPoints.toFixed(1)} QP)
            </p>
          </div>
          <div>
            <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-ink-muted">
              Combined New Total
            </span>
            <p className="mt-1 flex flex-wrap items-center gap-2 font-dlsu-data text-sm font-bold text-ink">
              <span data-testid="minor-combined-total">
                {sim.minorBreakdown.combinedUnits} academic units →{' '}
                {sim.minorBreakdown.combinedCgpa.toFixed(3)}
              </span>
              {sim.minorBreakdown.enabled ? (
                <span
                  data-testid="minor-delta-badge"
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    sim.minorBreakdown.deltaCgpa >= 0
                      ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]'
                      : 'bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]'
                  }`}
                >
                  {formatSignedDelta(sim.minorBreakdown.deltaCgpa)}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        {predictionConfig.minor.enabled ? (
          <div className="mt-4 space-y-4">
            {/* Preset Selector + Overlap + Grade Mode */}
            <div className="grid gap-3 md:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
                Unit Preset
                <select
                  aria-label="Minor Unit Preset"
                  data-testid="minor-preset-select"
                  value={predictionConfig.minor.preset}
                  onChange={(e) => handlePresetChange(e.target.value as MinorPresetId)}
                  className="rounded-lg border border-strong bg-canvas px-2.5 py-2 text-xs text-ink outline-none focus:border-brand"
                >
                  {MINOR_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
                Course Overlap Deduction (Overlap Units)
                <input
                  type="number"
                  min="0"
                  step="1"
                  max={sim.minorBreakdown.totalMinorUnits}
                  aria-label="Overlap Units"
                  data-testid="minor-overlap-input"
                  value={predictionConfig.minor.overlapUnits}
                  onChange={(e) => {
                    const val = Number.parseFloat(e.target.value);
                    updatePredictionConfig((prev) => ({
                      ...prev,
                      minor: {
                        ...prev.minor,
                        overlapUnits: Number.isFinite(val) && val >= 0 ? val : 0,
                      },
                    }));
                  }}
                  className="rounded-lg border border-strong bg-canvas px-2.5 py-2 font-dlsu-data text-xs text-ink outline-none focus:border-brand"
                />
              </label>

              <div className="flex flex-col gap-1 text-xs font-medium text-ink-secondary">
                <span>Expected Grade Mode</span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Minor Grade Mode"
                    data-testid="minor-grade-mode"
                    value={predictionConfig.minor.gradeMode}
                    onChange={(e) =>
                      updatePredictionConfig((prev) => ({
                        ...prev,
                        minor: {
                          ...prev.minor,
                          gradeMode:
                            e.target.value === 'PER_COURSE' ? 'PER_COURSE' : 'BATCH',
                        },
                      }))
                    }
                    className="flex-1 rounded-lg border border-strong bg-canvas px-2.5 py-2 text-xs text-ink outline-none focus:border-brand"
                  >
                    <option value="BATCH">Uniform Batch Grade</option>
                    <option value="PER_COURSE">Per-Course Grade</option>
                  </select>
                  {predictionConfig.minor.gradeMode === 'BATCH' ? (
                    <select
                      aria-label="Batch Expected Grade"
                      data-testid="minor-batch-grade"
                      value={predictionConfig.minor.batchGrade}
                      onChange={(e) => {
                        const grade = Number.parseFloat(
                          e.target.value,
                        ) as AcademicNumericGrade;
                        updatePredictionConfig((prev) => ({
                          ...prev,
                          minor: { ...prev.minor, batchGrade: grade },
                        }));
                      }}
                      className="w-24 rounded-lg border border-strong bg-canvas px-2 py-2 font-dlsu-data text-xs text-ink outline-none focus:border-brand"
                    >
                      {NUMERIC_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g.toFixed(1)}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Minor Course Slots Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-secondary">
                  Minor Course Slots ({predictionConfig.minor.courses.length} courses ·{' '}
                  {sim.minorBreakdown.totalMinorUnits}u total)
                </span>
                {predictionConfig.minor.preset === 'CUSTOM' ? (
                  <button
                    type="button"
                    data-testid="minor-add-course-btn"
                    onClick={() =>
                      updatePredictionConfig((prev) => ({
                        ...prev,
                        minor: {
                          ...prev.minor,
                          courses: [
                            ...prev.minor.courses,
                            {
                              id: `minor-slot-${Date.now().toString(36)}`,
                              code: `MINOR-${prev.minor.courses.length + 1}`,
                              units: 3.0,
                              targetTermId:
                                sortedTerms[sortedTerms.length - 1]?.termId ?? 'y4-t3',
                              expectedGrade: prev.minor.batchGrade,
                            },
                          ],
                        },
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-strong bg-canvas px-2.5 py-1 text-xs font-medium text-ink hover:bg-elevated"
                  >
                    <Plus size={12} />
                    Add Minor Course
                  </button>
                ) : null}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {predictionConfig.minor.courses.map((slot, idx) => (
                  <div
                    key={slot.id}
                    className="flex flex-col gap-2 rounded-xl border border-strong bg-canvas p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        aria-label={`Minor course ${idx + 1} code`}
                        value={slot.code}
                        onChange={(e) =>
                          updatePredictionConfig((prev) => ({
                            ...prev,
                            minor: {
                              ...prev.minor,
                              courses: prev.minor.courses.map((c) =>
                                c.id === slot.id ? { ...c, code: e.target.value } : c,
                              ),
                            },
                          }))
                        }
                        className="w-28 rounded border border-strong bg-surface px-2 py-1 font-dlsu-data text-xs font-semibold text-ink"
                      />
                      {predictionConfig.minor.preset === 'CUSTOM' &&
                      predictionConfig.minor.courses.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Remove ${slot.code}`}
                          onClick={() =>
                            updatePredictionConfig((prev) => ({
                              ...prev,
                              minor: {
                                ...prev.minor,
                                courses: prev.minor.courses.filter(
                                  (c) => c.id !== slot.id,
                                ),
                              },
                            }))
                          }
                          className="text-ink-muted hover:text-[var(--status-fail-text)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 text-[11px] text-ink-muted">
                        Units
                        <input
                          type="number"
                          min="1"
                          max="5"
                          step="0.5"
                          disabled={predictionConfig.minor.preset !== 'CUSTOM'}
                          value={slot.units}
                          onChange={(e) => {
                            const u = Number.parseFloat(e.target.value);
                            if (Number.isFinite(u) && u >= 1 && u <= 5) {
                              updatePredictionConfig((prev) => ({
                                ...prev,
                                minor: {
                                  ...prev.minor,
                                  courses: prev.minor.courses.map((c) =>
                                    c.id === slot.id ? { ...c, units: u } : c,
                                  ),
                                },
                              }));
                            }
                          }}
                          className="w-14 rounded border border-strong bg-surface px-1.5 py-1 font-dlsu-data text-xs text-ink disabled:opacity-70"
                        />
                      </label>
                      <select
                        aria-label={`${slot.code} target term`}
                        value={slot.targetTermId}
                        onChange={(e) =>
                          updatePredictionConfig((prev) => ({
                            ...prev,
                            minor: {
                              ...prev.minor,
                              courses: prev.minor.courses.map((c) =>
                                c.id === slot.id
                                  ? { ...c, targetTermId: e.target.value }
                                  : c,
                              ),
                            },
                          }))
                        }
                        className="flex-1 rounded border border-strong bg-surface px-1.5 py-1 font-dlsu-data text-xs text-ink"
                      >
                        {sortedTerms.map((t) => (
                          <option key={t.termId} value={t.termId}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      {predictionConfig.minor.gradeMode === 'PER_COURSE' ? (
                        <select
                          aria-label={`${slot.code} expected grade`}
                          value={slot.expectedGrade}
                          onChange={(e) => {
                            const g = Number.parseFloat(
                              e.target.value,
                            ) as AcademicNumericGrade;
                            updatePredictionConfig((prev) => ({
                              ...prev,
                              minor: {
                                ...prev.minor,
                                courses: prev.minor.courses.map((c) =>
                                  c.id === slot.id ? { ...c, expectedGrade: g } : c,
                                ),
                              },
                            }));
                          }}
                          className="w-16 rounded border border-strong bg-surface px-1.5 py-1 font-dlsu-data text-xs text-ink"
                        >
                          {NUMERIC_OPTIONS.map((g) => (
                            <option key={g} value={g}>
                              {g.toFixed(1)}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. Extra GE / Free Elective Slots (Sandbox) */}
      <section
        aria-label="Extra GE / Free Elective Slots (Sandbox)"
        data-testid="extra-ge-section"
        className="rounded-2xl border border-emerald-800/70 bg-[#0b1f1a] p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-dlsu-header flex items-center gap-2 text-base font-bold text-emerald-50">
              <Layers size={17} className="text-emerald-300" />
              3 · Extra GE / Free Elective Slots (Sandbox)
            </h2>
            <p className="mt-0.5 text-xs text-emerald-200/80">
              Simulate nameless dummy GE or Free Elective courses on top of your
              flowchart (and optional minor). Never changes the main Flowchart view.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-800/70 bg-black/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-100">
            <span data-testid="extra-ge-summary">
              {sim.extraGeBreakdown.count} slot
              {sim.extraGeBreakdown.count === 1 ? '' : 's'} ·{' '}
              {sim.extraGeBreakdown.totalUnits}u
            </span>
          </span>
        </div>

        {/* Quick Add + Uniform Grade Override */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-800/70 bg-black/20 p-3">
          <button
            type="button"
            data-testid="extra-ge-add-3u"
            onClick={() => addGeSlot(3)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
          >
            <Plus size={13} />
            Add Dummy GE (3u)
          </button>
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-medium text-emerald-200/80">
              Custom Units:
            </span>
            {EXTRA_GE_UNIT_OPTIONS.map((u) => (
              <button
                key={u}
                type="button"
                data-testid={`extra-ge-custom-${u}u`}
                onClick={() => addGeSlot(u)}
                className="rounded-lg border border-emerald-800/70 bg-canvas px-2 py-1 font-dlsu-data text-xs font-medium text-emerald-100 transition-colors hover:bg-emerald-900/40"
              >
                {u}u
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-emerald-200/80">
            Set all to:
            <select
              aria-label="Set all extra GE grades"
              data-testid="extra-ge-uniform-grade"
              value={
                sim.extraGeBreakdown.count > 0
                  ? predictionConfig.extraGeSlots[0]?.expectedGrade ?? 4.0
                  : 4.0
              }
              onChange={(e) =>
                setAllGeGrades(
                  Number.parseFloat(e.target.value) as AcademicNumericGrade,
                )
              }
              className="rounded-lg border border-emerald-800/70 bg-canvas px-2 py-1 font-dlsu-data text-xs text-emerald-100 outline-none focus:border-emerald-400"
            >
              {NUMERIC_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g.toFixed(1)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {predictionConfig.extraGeSlots.length === 0 ? (
          <p className="mt-4 rounded-xl border border-emerald-800/70 bg-black/20 p-4 text-xs text-emerald-200/70">
            No extra GE slots yet. Use <strong>+ Add Dummy GE (3u)</strong> to drop a
            3-unit elective at 4.0, or pick a custom unit count.
          </p>
        ) : (
          <>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {predictionConfig.extraGeSlots.map((slot, idx) => (
                <div
                  key={slot.id}
                  className="flex flex-col gap-2 rounded-xl border border-emerald-800/70 bg-black/20 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      aria-label={`Extra GE ${idx + 1} label`}
                      data-testid={`extra-ge-label-${slot.id}`}
                      value={slot.label}
                      onChange={(e) => patchGeSlot(slot.id, { label: e.target.value })}
                      className="w-full min-w-0 rounded border border-emerald-800/70 bg-canvas px-2 py-1 font-dlsu-data text-xs font-semibold text-emerald-50 outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${slot.label}`}
                      data-testid={`extra-ge-remove-${slot.id}`}
                      onClick={() => removeGeSlot(slot.id)}
                      className="shrink-0 text-emerald-300/70 transition-colors hover:text-[var(--status-fail-text)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`${slot.label} units`}
                      data-testid={`extra-ge-units-${slot.id}`}
                      value={slot.units}
                      onChange={(e) =>
                        patchGeSlot(slot.id, {
                          units: Number.parseFloat(e.target.value),
                        })
                      }
                      className="rounded border border-emerald-800/70 bg-canvas px-1.5 py-1 font-dlsu-data text-xs text-emerald-100 outline-none focus:border-emerald-400"
                    >
                      {EXTRA_GE_UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u.toFixed(1)}u
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`${slot.label} expected grade`}
                      data-testid={`extra-ge-grade-${slot.id}`}
                      value={slot.expectedGrade}
                      onChange={(e) =>
                        patchGeSlot(slot.id, {
                          expectedGrade: Number.parseFloat(
                            e.target.value,
                          ) as AcademicNumericGrade,
                        })
                      }
                      className="w-16 rounded border border-emerald-800/70 bg-canvas px-1.5 py-1 font-dlsu-data text-xs text-emerald-100 outline-none focus:border-emerald-400"
                    >
                      {NUMERIC_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g.toFixed(1)}
                        </option>
                      ))}
                    </select>
                    {sortedTerms.length > 0 ? (
                      <select
                        aria-label={`${slot.label} target term`}
                        data-testid={`extra-ge-term-${slot.id}`}
                        value={slot.targetTermId ?? lastTermId ?? ''}
                        onChange={(e) =>
                          patchGeSlot(slot.id, { targetTermId: e.target.value })
                        }
                        className="min-w-0 flex-1 rounded border border-emerald-800/70 bg-canvas px-1.5 py-1 font-dlsu-data text-xs text-emerald-100 outline-none focus:border-emerald-400"
                      >
                        {sortedTerms.map((t) => (
                          <option key={t.termId} value={t.termId}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {/* Live combined total with extra GE layered on top of base + minor */}
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-800/70 bg-black/20 p-3 text-xs text-emerald-100">
              <span className="font-dlsu-data uppercase tracking-wider text-emerald-300/70">
                With Extra GEs
              </span>
              <span data-testid="extra-ge-combined-total" className="font-dlsu-data font-bold">
                {sim.extraGeBreakdown.combinedUnits} units →{' '}
                {sim.extraGeBreakdown.combinedCgpa.toFixed(3)}
              </span>
              <span
                data-testid="extra-ge-delta-badge"
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  sim.extraGeBreakdown.deltaCgpa >= 0
                    ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]'
                    : 'bg-[var(--status-fail-bg)] text-[var(--status-fail-text)]'
                }`}
              >
                {formatSignedDelta(sim.extraGeBreakdown.deltaCgpa)} extra GE
              </span>
            </div>
          </>
        )}
      </section>

      {/* 4. Interactive Remaining-Term Simulator */}
      <section
        aria-label="Interactive Remaining-Term Simulator"
        data-testid="remaining-term-simulator"
        className="rounded-2xl border border-strong bg-surface p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-dlsu-header flex items-center gap-2 text-base font-bold text-ink">
              <BookOpen size={16} className="text-brand" />
              4 · Interactive Remaining-Term Simulator
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Fine-tune individual predicted grades for remaining courses. Live
              totals update the Combined New Total above without touching your
              flowchart.
            </p>
          </div>
        </div>

        {groupedRemaining.length === 0 ? (
          <p className="mt-4 rounded-xl border border-strong bg-canvas p-4 text-xs text-ink-muted">
            No remaining PENDING or UNKNOWN academic courses in the flowchart.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {groupedRemaining.map((group) => (
              <div
                key={group.termId}
                className="rounded-xl border border-strong bg-canvas p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle pb-2">
                  <h3 className="font-dlsu-header text-sm font-bold text-ink">
                    {group.termLabel}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="mr-1 text-[11px] text-ink-muted">Set term:</span>
                    {[4.0, 3.5, 3.0, 2.5].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          updatePredictionConfig((prev) => {
                            const next = { ...prev.whatIfGrades };
                            for (const item of group.items) {
                              next[item.course.attemptId] = g as AcademicNumericGrade;
                            }
                            return { ...prev, whatIfGrades: next };
                          })
                        }
                        className="rounded border border-strong bg-surface px-2 py-0.5 font-dlsu-data text-[11px] text-ink-secondary hover:bg-elevated hover:text-ink"
                      >
                        {g.toFixed(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <ul className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map(({ course }) => {
                    const selected =
                      predictionConfig.whatIfGrades[course.attemptId] ?? '';
                    return (
                      <li
                        key={course.attemptId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-strong bg-surface px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-dlsu-data font-semibold text-ink">
                            {course.courseCode}{' '}
                            <span className="font-normal text-ink-muted">
                              ({course.units}u)
                            </span>
                          </p>
                          <p className="truncate text-[11px] text-ink-muted">
                            {course.title}
                          </p>
                        </div>
                        <select
                          aria-label={`Predicted grade for ${course.courseCode}`}
                          data-testid={`whatif-grade-${course.attemptId}`}
                          value={selected}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updatePredictionConfig((prev) => {
                              const next = { ...prev.whatIfGrades };
                              if (raw === '') {
                                delete next[course.attemptId];
                              } else {
                                next[course.attemptId] = Number.parseFloat(
                                  raw,
                                ) as AcademicNumericGrade;
                              }
                              return { ...prev, whatIfGrades: next };
                            });
                          }}
                          className="w-24 shrink-0 rounded border border-strong bg-canvas px-1.5 py-1 font-dlsu-data text-xs text-ink"
                        >
                          <option value="">
                            Avg ({predictionConfig.averageAssumedGrade.toFixed(1)})
                          </option>
                          {NUMERIC_OPTIONS.map((g) => (
                            <option key={g} value={g}>
                              {g.toFixed(1)}
                            </option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
