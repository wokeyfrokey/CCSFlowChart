/**
 * ============================================================================
 * MLS EXCEL / TABLE IMPORT MODAL (src/ui/MlsImportModal.tsx)
 * ----------------------------------------------------------------------------
 * Dual-file dropzone & uploader for DLSU MLS / Animo.sys exports:
 *   - SampleTableExport(perCourse).xls / .xlsx / .html
 *   - SampleTableExport(perTerm).xls / .xlsx / .html
 * Accepts one or both files simultaneously (drag-and-drop or file picker),
 * auto-detects file type by header signature, and triggers the automatic
 * Term GPA Reverse-Solver pipeline on import.
 * ============================================================================
 */

import { useRef, useState, type DragEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  parseMlsFile,
  type MlsCourseRow,
  type MlsTermRow,
} from '../parser/mlsParser';
import { DLSU_MOTION } from './motionTokens';
import { usePlan } from './PlanProvider';

export interface MlsImportModalProps {
  onClose: () => void;
}

interface LoadedPerCourse {
  fileName: string;
  rows: MlsCourseRow[];
}

interface LoadedPerTerm {
  fileName: string;
  rows: MlsTermRow[];
}

export function MlsImportModal({ onClose }: MlsImportModalProps) {
  const { importMlsData } = usePlan();
  const reduced = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [perCourse, setPerCourse] = useState<LoadedPerCourse | null>(null);
  const [perTerm, setPerTerm] = useState<LoadedPerTerm | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const processFiles = async (files: FileList | File[]): Promise<void> => {
    const list = Array.from(files);
    if (list.length === 0) return;

    setIsParsing(true);
    setError(null);
    try {
      for (const file of list) {
        const parsed = await parseMlsFile({ name: file.name, file });
        if (parsed.kind === 'PER_COURSE') {
          setPerCourse({ fileName: parsed.fileName, rows: parsed.rows });
        } else {
          setPerTerm({ fileName: parsed.fileName, rows: parsed.rows });
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not parse the selected MLS export file.',
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    setIsDragging(false);
    void processFiles(e.dataTransfer.files);
  };

  const handleImport = (): void => {
    if (!perCourse) return;
    importMlsData(perCourse.rows, perTerm?.rows ?? []);
    onClose();
  };

  const ngsCount =
    perCourse?.rows.filter((r) => r.status === 'UNKNOWN').length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Import MLS Excel / Table Exports"
      data-testid="mls-import-dialog"
      onClick={onClose}
    >
      <motion.div
        initial={reduced ? undefined : { opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-strong bg-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-dlsu-header flex items-center gap-2 text-lg font-bold text-ink">
              <FileSpreadsheet size={18} className="text-brand" />
              Import MLS Excel / Table Exports
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Drop one or both MLS exports (
              <code className="font-dlsu-data">SampleTableExport(perCourse).xls</code>{' '}
              and{' '}
              <code className="font-dlsu-data">SampleTableExport(perTerm).xls</code>
              , or <code className="font-dlsu-data">.xlsx</code> /{' '}
              <code className="font-dlsu-data">.html</code>). Any{' '}
              <code className="font-dlsu-data">NGS</code> courses are automatically
              reverse-solved against your official Term SGPA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MLS import modal"
            className="rounded-lg border border-strong p-1.5 text-ink-muted transition-colors hover:bg-elevated hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        {/* Drag-and-drop dual-file zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          data-testid="mls-dropzone"
          className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
            isDragging
              ? 'border-brand bg-brand-tint'
              : 'border-strong bg-canvas hover:border-brand/60'
          }`}
        >
          <Upload size={24} className="text-brand" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-ink">
            Drag &amp; drop MLS <code className="font-dlsu-data">.xls</code> /{' '}
            <code className="font-dlsu-data">.xlsx</code> /{' '}
            <code className="font-dlsu-data">.html</code> files here
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            You can select both <code className="font-dlsu-data">perCourse</code>{' '}
            and <code className="font-dlsu-data">perTerm</code> at once.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isParsing}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
          >
            <Upload size={14} />
            {isParsing ? 'Parsing files…' : 'Choose MLS Files'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".xls,.xlsx,.html,.htm"
            aria-label="Select MLS export files"
            data-testid="mls-file-input"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void processFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </div>

        {/* Detected file status cards */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div
            className={`rounded-xl border p-3 ${
              perCourse
                ? 'border-[var(--status-pass-border)] bg-[var(--status-pass-bg)]'
                : 'border-strong bg-canvas'
            }`}
            data-testid="mls-status-percourse"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-dlsu-data text-xs font-semibold uppercase tracking-wider text-ink">
                Per-Course Export
              </span>
              {perCourse ? (
                <button
                  type="button"
                  onClick={() => setPerCourse(null)}
                  aria-label="Clear per-course file"
                  className="text-ink-muted hover:text-ink"
                >
                  <Trash2 size={13} />
                </button>
              ) : null}
            </div>
            {perCourse ? (
              <div className="mt-1.5 space-y-0.5 text-xs text-[var(--status-pass-text)]">
                <p className="flex items-center gap-1 font-medium">
                  <CheckCircle2 size={13} />
                  {perCourse.fileName}
                </p>
                <p className="font-dlsu-data text-[11px]">
                  {perCourse.rows.length} courses · {ngsCount} NGS flagged
                </p>
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-ink-muted">
                Required · <code className="font-dlsu-data">perCourse.xls</code>
              </p>
            )}
          </div>

          <div
            className={`rounded-xl border p-3 ${
              perTerm
                ? 'border-[var(--status-pass-border)] bg-[var(--status-pass-bg)]'
                : 'border-strong bg-canvas'
            }`}
            data-testid="mls-status-perterm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-dlsu-data text-xs font-semibold uppercase tracking-wider text-ink">
                Per-Term Export
              </span>
              {perTerm ? (
                <button
                  type="button"
                  onClick={() => setPerTerm(null)}
                  aria-label="Clear per-term file"
                  className="text-ink-muted hover:text-ink"
                >
                  <Trash2 size={13} />
                </button>
              ) : null}
            </div>
            {perTerm ? (
              <div className="mt-1.5 space-y-0.5 text-xs text-[var(--status-pass-text)]">
                <p className="flex items-center gap-1 font-medium">
                  <CheckCircle2 size={13} />
                  {perTerm.fileName}
                </p>
                <p className="font-dlsu-data text-[11px]">
                  {perTerm.rows.length} terms · Enables NGS Auto-Solver &amp; CGPA check
                </p>
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-ink-muted">
                Optional · <code className="font-dlsu-data">perTerm.xls</code> for
                SGPA auto-solve
              </p>
            )}
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            data-testid="mls-import-error"
            className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] p-3 text-xs text-[var(--status-fail-text)]"
          >
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-strong px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-elevated"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={!perCourse || isParsing}
            data-testid="mls-import-submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Sparkles size={14} />
            {perTerm && ngsCount > 0
              ? `Import & Auto-Solve (${ngsCount} NGS)`
              : 'Import Flowchart'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
