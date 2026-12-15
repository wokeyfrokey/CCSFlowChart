/**
 * ============================================================================
 * SETUP VARIABLES STRIP (src/ui/SetupVariablesStrip.tsx)
 * ----------------------------------------------------------------------------
 * Live telemetry ribbon: CGPA, academic/non-academic/minor unit progress,
 * zero-unit milestones, CCS failure-cap meter (with 30% remaining-units safety
 * net), and honors eligibility pills — all pre-computed by planMetrics. The
 * collapsible panel edits setup variables and per-course Sec. 2.5.2 shiftee
 * flags through provider actions only; no math lives here.
 * ============================================================================
 */

import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { CreditOrigin } from '../types/curriculum';
import { DLSU_MOTION } from './motionTokens';
import { AnimatedStatNumber } from './AnimatedStatNumber';
import {
  badgeToneClasses,
  formatGpa,
  isFailedAttempt,
  shortTermLabel,
} from './presenters';
import { usePlan } from './PlanProvider';

const RETENTION_LABEL: Record<string, string> = {
  GOOD_STANDING: 'Good standing',
  AT_RISK: 'At risk',
  EXCEEDS_CAP_EXEMPT: 'Over cap — exempt (30% rule)',
  DISQUALIFIED: 'Exceeds cap — disqualified',
};

function Meter({
  label,
  value,
  target,
  tone = 'brand',
}: {
  label: string;
  value: number;
  target: number;
  tone?: 'brand' | 'fail' | 'defer';
}) {
  const pct = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  const fillClass =
    tone === 'fail'
      ? 'bg-[var(--status-fail-border)]'
      : tone === 'defer'
        ? 'bg-[var(--status-defer-border)]'
        : 'bg-brand-secondary';
  return (
    <div className="min-w-40 flex-1" data-testid={`meter-${label}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
          {label}
        </span>
        <span className="font-dlsu-data text-sm tabular-nums text-ink">
          {Number.isInteger(value) ? value : value.toFixed(1)} / {target}
        </span>
      </div>
      <div
        className="mt-1 h-2 overflow-hidden rounded-full bg-elevated"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemax={target}
        aria-label={label}
      >
        <motion.div
          className={`h-full rounded-full ${fillClass}`}
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={DLSU_MOTION.tactileSpring}
        />
      </div>
    </div>
  );
}

export function SetupVariablesStrip() {
  const { metrics, updateSetup, updateCourse, setup, plan } = usePlan();
  const reduced = useReducedMotion();
  const [panelOpen, setPanelOpen] = useState(false);

  const attempts = useMemo(
    () =>
      [...plan.terms]
        .sort((a, b) => a.order - b.order)
        .flatMap((term) =>
          term.courses
            .filter((c) => c.isHardTruth)
            .map((c) => ({
              termId: term.termId,
              termLabel: shortTermLabel(term),
              attemptId: c.attemptId,
              code: c.courseCode,
              title: c.title,
              failed: isFailedAttempt(c),
              shifted: c.isShiftedOutCourse,
              origin: c.creditOrigin,
            })),
        ),
    [plan.terms],
  );

  const retention = metrics.retention;
  const capTone =
    retention.status === 'DISQUALIFIED'
      ? 'fail'
      : retention.status === 'GOOD_STANDING'
        ? 'brand'
        : 'defer';

  return (
    <section
      className="rounded-2xl border border-subtle bg-surface p-4"
      aria-label="Standing dashboard telemetry"
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <div data-testid="cgpa-display">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
            CGPA
          </p>
          <AnimatedStatNumber
            value={metrics.cgpa}
            format={formatGpa}
            className="font-dlsu-data text-3xl font-semibold tabular-nums text-ink"
          />
          <p className="text-[11px] text-ink-muted">
            {metrics.completedTermCount} complete term
            {metrics.completedTermCount === 1 ? '' : 's'} ·{' '}
            {metrics.deansListCount} Dean&apos;s List
          </p>
        </div>
        <Meter
          label="Academic units"
          value={metrics.earnedAcademicUnits}
          target={metrics.targetAcademicUnits}
        />
        <Meter
          label="Non-academic ( ) units"
          value={metrics.earnedNonAcademicUnits}
          target={metrics.targetNonAcademicUnits}
        />
        {setup.includeMinor ? (
          <Meter
            label="Minor units"
            value={metrics.earnedMinorUnits}
            target={metrics.minorTargetUnits}
          />
        ) : null}
        <div className="min-w-40 flex-1" data-testid="failure-cap-meter">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
              CCS failure cap
            </span>
            <span
              className={`font-dlsu-data text-sm tabular-nums ${
                capTone === 'fail'
                  ? 'text-[var(--status-fail-text)]'
                  : capTone === 'defer'
                    ? 'text-[var(--status-defer-text)]'
                    : 'text-ink'
              }`}
            >
              {retention.activeFailedUnits} / {retention.failureCap} u
              {retention.forgivenFailedUnits > 0
                ? ` · ${retention.forgivenFailedUnits} redeemed`
                : ''}
            </span>
          </div>
          <Meter label="Failed units" value={retention.activeFailedUnits} target={retention.failureCap} tone={capTone === 'brand' ? 'brand' : capTone} />
          <p className="mt-1 text-[11px] text-ink-muted">
            {RETENTION_LABEL[retention.status] ?? retention.status}
            {metrics.remainingUnitsExempt
              ? ' · ≤30% remaining-unit safety net (Sec. 10.17.5)'
              : ''}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="dlsu-micro-badge rounded-full border border-subtle bg-elevated px-2 py-0.5 text-ink-secondary">
          0-u courses: {metrics.zeroUnitCompleted}/{metrics.zeroUnitPlanned} done
        </span>
        <span className="dlsu-micro-badge rounded-full border border-subtle bg-elevated px-2 py-0.5 text-ink-secondary">
          {metrics.remainingAcademicUnits} academic units to go
        </span>
        {metrics.honorsPills.map((pill) => (
          <span
            key={pill.id}
            title={pill.detail}
            data-testid={`honors-pill-${pill.id}`}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeToneClasses(pill.status)}`}
          >
            {pill.label}
          </span>
        ))}
      </div>

      <div className="mt-3 border-t border-subtle pt-2">
        <button
          type="button"
          onClick={() => setPanelOpen((o) => !o)}
          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-secondary transition-colors hover:text-ink"
          aria-expanded={panelOpen}
          data-testid="setup-panel-toggle"
        >
          <SlidersHorizontal size={13} />
          Flowchart setup &amp; variables
          <ChevronDown
            size={14}
            className={`transition-transform ${reduced ? '' : panelOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {panelOpen ? (
          <motion.div
            initial={reduced ? undefined : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
            className="mt-3 grid gap-4 md:grid-cols-2"
            data-testid="setup-panel"
          >
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                Academic unit target
                <input
                  type="number"
                  min={0}
                  className="w-24 rounded-lg border border-strong bg-surface px-2 py-1 font-dlsu-data text-sm tabular-nums text-ink"
                  value={setup.targetAcademicUnits}
                  onChange={(e) =>
                    updateSetup({
                      targetAcademicUnits: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  data-testid="target-academic-input"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                Non-academic unit target
                <input
                  type="number"
                  min={0}
                  className="w-24 rounded-lg border border-strong bg-surface px-2 py-1 font-dlsu-data text-sm tabular-nums text-ink"
                  value={setup.targetNonAcademicUnits}
                  onChange={(e) =>
                    updateSetup({
                      targetNonAcademicUnits: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  data-testid="target-nonacademic-input"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                Include optional Minor
                <input
                  type="checkbox"
                  checked={setup.includeMinor}
                  onChange={(e) => updateSetup({ includeMinor: e.target.checked })}
                  data-testid="minor-toggle"
                />
              </label>
              {setup.includeMinor ? (
                <label className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                  Minor units
                  <input
                    type="number"
                    min={0}
                    className="w-24 rounded-lg border border-strong bg-surface px-2 py-1 font-dlsu-data text-sm tabular-nums text-ink"
                    value={setup.minorUnits}
                    onChange={(e) =>
                      updateSetup({ minorUnits: Math.max(0, Number(e.target.value) || 0) })
                    }
                    data-testid="minor-units-input"
                  />
                </label>
              ) : null}
              <label className="flex items-center justify-between gap-3 text-sm text-ink-secondary">
                Default credit origin
                <select
                  className="rounded-lg border border-strong bg-surface px-2 py-1 font-dlsu-data text-sm text-ink"
                  value={setup.defaultCreditOrigin}
                  onChange={(e) =>
                    updateSetup({
                      defaultCreditOrigin: e.target.value as CreditOrigin,
                    })
                  }
                  data-testid="credit-origin-select"
                >
                  <option value="DLSU">DLSU</option>
                  <option value="TRANSFER_CREDITED">Transfer credited</option>
                  <option value="CROSS_ENROLLED">Cross enrolled</option>
                </select>
              </label>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Graded attempts — Sec. 2.5.2 shiftee flags
              </p>
              <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto pr-1">
                {attempts.length === 0 ? (
                  <li className="text-xs text-ink-muted">
                    No graded (hard-truth) attempts yet.
                  </li>
                ) : null}
                {attempts.map((a) => (
                  <li
                    key={a.attemptId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas px-2 py-1 text-xs"
                  >
                    <span className="min-w-0 truncate text-ink-secondary">
                      <span className="font-dlsu-data font-semibold text-ink tabular-nums">
                        {a.code}
                      </span>{' '}
                      · {a.termLabel}
                      {a.failed ? (
                        <span className="ml-1 text-[var(--status-fail-text)]">failed</span>
                      ) : null}
                    </span>
                    <label className="flex shrink-0 items-center gap-1 text-ink-muted">
                      shifted-out
                      <input
                        type="checkbox"
                        checked={a.shifted}
                        onChange={(e) =>
                          updateCourse(a.termId, a.attemptId, {
                            isShiftedOutCourse: e.target.checked,
                          })
                        }
                        data-testid={`shifted-toggle-${a.attemptId}`}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        ) : null}
      </div>
    </section>
  );
}
