/**
 * ============================================================================
 * MLS IMPORT SUMMARY BANNER (src/ui/MlsImportSummaryBanner.tsx)
 * ----------------------------------------------------------------------------
 * Post-import summary card showing:
 *   - Total courses imported & terms populated (e.g., Y1 · T1–Y4 · T3)
 *   - Official vs. Calculated CGPA verification check
 *   - List of auto-solved NGS courses (e.g., Y3 · T1: LCLSTWO -> 3.0)
 * ============================================================================
 */

import { CheckCircle2, Info, Sparkles, X } from 'lucide-react';
import { usePlan } from './PlanProvider';

export function MlsImportSummaryBanner() {
  const { mlsImportSummary, dismissMlsSummary } = usePlan();
  if (!mlsImportSummary) return null;

  const {
    totalCoursesImported,
    termRangeLabel,
    officialCGPA,
    officialCGPAText,
    calculatedCGPA,
    cgpaVerified,
    autoSolvedTerms,
    unsolvedTermLabels,
  } = mlsImportSummary;

  return (
    <section
      aria-label="MLS Import Summary"
      data-testid="mls-import-summary"
      className="rounded-2xl border border-brand-secondary/50 bg-surface p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-dlsu-header text-sm font-bold text-ink">
              <Sparkles size={15} className="text-brand" />
              MLS Import Complete
            </span>
            <span className="font-dlsu-data rounded-full border border-strong bg-canvas px-2.5 py-0.5 text-xs text-ink-secondary">
              {totalCoursesImported} courses · {termRangeLabel}
            </span>
            {officialCGPA !== null ? (
              <span
                data-testid="mls-cgpa-verification"
                className={`font-dlsu-data inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  cgpaVerified
                    ? 'border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]'
                    : 'border-[var(--status-defer-border)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]'
                }`}
              >
                {cgpaVerified ? <CheckCircle2 size={12} /> : <Info size={12} />}
                {cgpaVerified
                  ? `CGPA Verified: ${officialCGPAText ?? officialCGPA.toFixed(3)}`
                  : `Official CGPA ${officialCGPAText ?? officialCGPA.toFixed(3)} · Calculated ${calculatedCGPA?.toFixed(3) ?? '—'}`}
              </span>
            ) : null}
          </div>

          {autoSolvedTerms.length > 0 ? (
            <ul className="space-y-1 text-xs text-ink-secondary" data-testid="mls-autosolved-list">
              {autoSolvedTerms.map((term) => (
                <li key={term.termId} className="flex flex-wrap items-center gap-1.5">
                  <span className="font-dlsu-data font-semibold text-ink">
                    Auto-solved {term.termLabel}:
                  </span>
                  <span className="font-dlsu-data">
                    {term.appliedCourses
                      .map((c) => `${c.courseCode} → ${c.grade.toFixed(1)}`)
                      .join(', ')}
                  </span>
                  <span className="text-ink-muted">
                    (matched SGPA {term.officialSGPAText}
                    {term.combinationCount > 1
                      ? ` · ${term.combinationCount} combinations possible`
                      : ''}
                    )
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {unsolvedTermLabels.length > 0 ? (
            <p className="text-xs text-[var(--status-defer-text)]">
              Could not auto-solve NGS grades for: {unsolvedTermLabels.join(', ')}.
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={dismissMlsSummary}
          aria-label="Dismiss MLS import summary"
          className="rounded-lg border border-strong p-1 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
    </section>
  );
}
