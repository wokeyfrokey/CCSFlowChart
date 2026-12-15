/**
 * ============================================================================
 * TEMPLATE SYNC MODAL (src/ui/TemplateSyncModal.tsx)
 * ----------------------------------------------------------------------------
 * Google Sheets / Google Docs bridge. Paste or upload a CSV / Markdown flowchart
 * export, watch a live parse preview (term counts, unit rollups) produced by
 * the framework-free templateParser, then import it into the dashboard. Also
 * generates copyable/downloadable blank or current-state templates so students
 * can round-trip their plan through Sheets/Docs.
 * ============================================================================
 */

import { useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import type { StudentPlan } from '../types/curriculum';
import {
  generateDocMarkdownTemplate,
  generateSheetCSVTemplate,
  parseGoogleDocMarkdown,
  parseGoogleSheetCSV,
} from '../parser/templateParser';
import { summarizePlanPreview } from '../controllers/planMetrics';
import { DLSU_MOTION } from './motionTokens';
import { copyTextToClipboard, downloadTextFile } from './download';
import { usePlan } from './PlanProvider';

type SourceTab = 'CSV' | 'MARKDOWN';

interface ParseOutcome {
  plan: StudentPlan | null;
  error: string | null;
}

export function TemplateSyncModal({ onClose }: { onClose: () => void }) {
  const { repository, plan, importParsedPlan } = usePlan();
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<SourceTab>('CSV');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [imported, setImported] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const outcome: ParseOutcome = useMemo(() => {
    if (text.trim() === '') return { plan: null, error: null };
    try {
      const parsed =
        tab === 'CSV'
          ? parseGoogleSheetCSV(text, repository, {
              collegeCode: plan.collegeCode,
              programCode: plan.programCode,
              academicPlanCode: plan.academicPlanCode,
              idBatch: plan.idBatch,
            })
          : parseGoogleDocMarkdown(text, repository, {
              collegeCode: plan.collegeCode,
              programCode: plan.programCode,
              academicPlanCode: plan.academicPlanCode,
              idBatch: plan.idBatch,
            });
      return { plan: parsed, error: null };
    } catch (err) {
      return {
        plan: null,
        error: err instanceof Error ? err.message : 'Unparsable template.',
      };
    }
  }, [text, tab, repository, plan]);

  const preview = outcome.plan ? summarizePlanPreview(outcome.plan) : null;

  const handleFile = (file: File): void => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setText(typeof reader.result === 'string' ? reader.result : '');
      setTab(file.name.toLowerCase().endsWith('.md') ? 'MARKDOWN' : 'CSV');
    };
    reader.readAsText(file);
  };

  const doImport = (): void => {
    if (!outcome.plan) return;
    importParsedPlan(outcome.plan);
    setImported(true);
  };

  const copy = async (key: string, value: string): Promise<void> => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1500);
    }
  };

  const exportButtons: {
    key: string;
    label: string;
    build: () => string;
    filename: string;
    mime: string;
  }[] = [
    {
      key: 'csv-blank',
      label: 'Blank Sheets CSV',
      build: () => generateSheetCSVTemplate(null),
      filename: 'dlsu-flowchart-template.csv',
      mime: 'text/csv',
    },
    {
      key: 'csv-current',
      label: 'Current plan → CSV',
      build: () => generateSheetCSVTemplate(plan),
      filename: 'dlsu-flowchart-export.csv',
      mime: 'text/csv',
    },
    {
      key: 'md-blank',
      label: 'Blank Docs Markdown',
      build: () => generateDocMarkdownTemplate(null),
      filename: 'dlsu-flowchart-template.md',
      mime: 'text/markdown',
    },
    {
      key: 'md-current',
      label: 'Current plan → Markdown',
      build: () => generateDocMarkdownTemplate(plan),
      filename: 'dlsu-flowchart-export.md',
      mime: 'text/markdown',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Google Sheets & Docs import/export"
      onClick={onClose}
    >
      <motion.div
        initial={reduced ? undefined : { opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-strong bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b border-subtle px-5 py-4">
          <h2 className="font-header text-xl font-semibold text-ink">
            <FileSpreadsheet size={18} className="mr-1.5 inline-block text-brand" />
            Sheets / Docs Template Sync
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template sync"
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* ---- Import ---- */}
          <section>
            <div className="flex flex-wrap items-center gap-2">
              {(['CSV', 'MARKDOWN'] as const).map((source) => (
                <button
                  key={source}
                  type="button"
                  onClick={() => setTab(source)}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    tab === source
                      ? 'border-brand bg-brand text-white'
                      : 'border-strong bg-canvas text-ink-secondary hover:bg-elevated'
                  }`}
                  data-testid={`sync-tab-${source.toLowerCase()}`}
                >
                  {source === 'CSV' ? (
                    <FileSpreadsheet size={12} />
                  ) : (
                    <FileText size={12} />
                  )}
                  {source === 'CSV' ? 'Google Sheets CSV' : 'Google Docs Markdown'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ml-auto flex items-center gap-1.5 rounded-lg border border-strong px-3 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-elevated"
                data-testid="sync-upload-button"
              >
                <Upload size={12} />
                {fileName ?? 'Upload file…'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.md,.markdown"
                className="hidden"
                aria-label="Upload template file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              spellCheck={false}
              placeholder={
                tab === 'CSV'
                  ? 'Paste the CSV export from Google Sheets (File → Download → CSV). Needs a "Course Code" header…'
                  : 'Paste the flowchart table from Google Docs (Markdown table with a "Code" column)…'
              }
              className="mt-3 w-full rounded-xl border border-strong bg-canvas p-3 font-dlsu-data text-xs text-ink outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-secondary"
              data-testid="sync-paste-area"
            />

            <div className="mt-2 min-h-16" aria-live="polite" data-testid="sync-preview">
              {outcome.error ? (
                <p className="rounded-lg border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-3 py-2 text-xs text-[var(--status-fail-text)]">
                  {outcome.error}
                </p>
              ) : preview ? (
                <div className="rounded-lg border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-3 py-2 text-xs text-[var(--status-pass-text)]">
                  <p className="font-semibold">
                    Parsed {preview.termCount} term{preview.termCount === 1 ? '' : 's'} ·{' '}
                    {preview.courseCount} course attempt
                    {preview.courseCount === 1 ? '' : 's'} ·{' '}
                    {preview.academicUnits} academic u · ({preview.nonAcademicUnits})
                    non-academic u
                  </p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                    {preview.terms
                      .filter((t) => t.courseCount > 0)
                      .slice(0, 12)
                      .map((t) => (
                        <span key={t.termId} className="font-dlsu-data tabular-nums">
                          {t.label}: {t.courseCount}
                        </span>
                      ))}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-ink-muted">
                  Paste or upload a template to see a live preview before importing.
                </p>
              )}
            </div>

            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-strong px-4 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-elevated"
              >
                Close
              </button>
              <button
                type="button"
                onClick={doImport}
                disabled={!outcome.plan}
                data-testid="sync-import-button"
                className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {imported ? <Check size={14} /> : <FileText size={14} />}
                {imported ? 'Imported!' : 'Import into dashboard'}
              </button>
            </div>
          </section>

          {/* ---- Export ---- */}
          <section className="border-t border-subtle pt-4">
            <h3 className="font-header text-sm font-semibold text-ink">
              Generate templates for Google Sheets / Docs
            </h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {exportButtons.map((btn) => {
                const value = btn.build();
                return (
                  <div
                    key={btn.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-subtle bg-canvas px-3 py-2"
                  >
                    <span className="text-xs font-medium text-ink-secondary">
                      {btn.label}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => void copy(btn.key, value)}
                        aria-label={`Copy ${btn.label}`}
                        className="rounded-lg border border-strong p-1.5 text-ink-secondary transition-colors hover:bg-elevated"
                        data-testid={`copy-${btn.key}`}
                      >
                        {copied === btn.key ? (
                          <Check size={13} className="text-[var(--status-pass-text)]" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadTextFile(btn.filename, value, btn.mime)}
                        aria-label={`Download ${btn.label}`}
                        className="rounded-lg border border-strong p-1.5 text-ink-secondary transition-colors hover:bg-elevated"
                        data-testid={`download-${btn.key}`}
                      >
                        <Download size={13} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-ink-muted">
              Tip: paste a generated template into Google Sheets/Docs, edit it
              there, then paste or upload it back above — grades, units, ( )
              non-academic marks and requisites all round-trip.
            </p>
          </section>
        </div>
      </motion.div>
    </div>
  );
}
