import { useRef } from 'react';
import {
  Download,
  FileSpreadsheet,
  GraduationCap,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AvailableFlowchart,
  CollegeConfig,
  DegreePlanSpec,
  DegreeProgramSpec,
} from '../types/registry';
import { ThemeToggle } from './ThemeToggle';
import { formatBackupTimestamp } from './presenters';

export interface HeaderBarProps {
  colleges: readonly CollegeConfig[];
  programs: readonly DegreeProgramSpec[];
  plans: readonly DegreePlanSpec[];
  flowcharts: readonly AvailableFlowchart[];
  selectedCollege: string;
  selectedProgram: string;
  selectedPlan: string;
  selectedBatch: string;
  onCollegeChange: (collegeCode: string) => void;
  onProgramChange: (programCode: string) => void;
  onPlanChange: (planCode: string) => void;
  onBatchChange: (batch: string) => void;
  onLoadSample: () => void;
  onResetBlank: () => void;
  onExportJson: () => void;
  onImportJson: (rawText: string) => void;
  onOpenTemplates: () => void;
  onOpenMlsImport: () => void;
  activePage?: 'FLOWCHART' | 'PREDICTION';
  onPageChange?: (page: 'FLOWCHART' | 'PREDICTION') => void;
  lastBackupAt: string | null;
  courseCount: number;
}

const selectClass =
  'font-dlsu-data w-full rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs text-white outline-none transition-colors focus:border-white/60 focus:bg-white/15';

const actionButtonClass =
  'font-dlsu-data inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20';

export function HeaderBar({
  colleges,
  programs,
  plans,
  flowcharts,
  selectedCollege,
  selectedProgram,
  selectedPlan,
  selectedBatch,
  onCollegeChange,
  onProgramChange,
  onPlanChange,
  onBatchChange,
  onLoadSample,
  onResetBlank,
  onExportJson,
  onImportJson,
  onOpenTemplates,
  onOpenMlsImport,
  activePage = 'FLOWCHART',
  onPageChange,
  lastBackupAt,
  courseCount,
}: HeaderBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupNeeded = courseCount >= 5 && lastBackupAt === null;

  const handleFileChange = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const text = await file.text();
      onImportJson(text);
    } catch {
      onImportJson('');
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-black/10 bg-brand text-white shadow-md backdrop-blur-md">
      <div className="mx-auto flex max-w-[1680px] flex-col gap-3 px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white">
            <GraduationCap size={22} aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-dlsu-header text-xl font-bold leading-tight tracking-tight sm:text-2xl">
              DLSU Flowchart Grade Calculator
            </h1>
            <p className="font-dlsu-data mt-0.5 text-[12px] text-emerald-50/80">
              Academic Standing Dashboard · Student Handbook 2021–2025
            </p>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2 xl:items-end">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:min-w-[620px]">
            <label className="flex flex-col gap-1">
              <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-emerald-50/70">
                College
              </span>
              <select
                aria-label="College"
                className={selectClass}
                value={selectedCollege}
                onChange={(e) => onCollegeChange(e.target.value)}
              >
                {colleges.map((c) => (
                  <option key={c.collegeCode} value={c.collegeCode} className="text-ink">
                    {c.collegeCode} — {c.collegeName}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-emerald-50/70">
                Degree Program
              </span>
              <select
                aria-label="Degree Program"
                className={selectClass}
                value={selectedProgram}
                onChange={(e) => onProgramChange(e.target.value)}
              >
                {programs.map((p) => (
                  <option key={p.programCode} value={p.programCode} className="text-ink">
                    {p.programCode} — {p.programTitle}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-emerald-50/70">
                Academic Plan
              </span>
              <select
                aria-label="Academic Plan"
                className={selectClass}
                value={selectedPlan}
                onChange={(e) => onPlanChange(e.target.value)}
              >
                {plans.map((p) => (
                  <option
                    key={p.academicPlanCode}
                    value={p.academicPlanCode}
                    className="text-ink"
                  >
                    {p.academicPlanCode} — {p.planTitle}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-dlsu-data text-[11px] uppercase tracking-wider text-emerald-50/70">
                ID Batch
              </span>
              <select
                aria-label="ID Batch"
                className={selectClass}
                value={selectedBatch}
                onChange={(e) => onBatchChange(e.target.value)}
              >
                {flowcharts.map((f) => (
                  <option key={f.idBatch} value={f.idBatch} className="text-ink">
                    ID {f.idBatch} ({f.academicYears})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onPageChange ? (
              <div
                role="tablist"
                aria-label="Workspace view"
                className="inline-flex items-center rounded-full border border-emerald-800/70 bg-[#0b1f1a] p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activePage === 'FLOWCHART'}
                  data-testid="nav-tab-flowchart"
                  onClick={() => onPageChange('FLOWCHART')}
                  className={`font-dlsu-data rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    activePage === 'FLOWCHART'
                      ? 'bg-white text-brand shadow-sm'
                      : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  Flowchart
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activePage === 'PREDICTION'}
                  data-testid="nav-tab-prediction"
                  onClick={() => onPageChange('PREDICTION')}
                  className={`font-dlsu-data rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    activePage === 'PREDICTION'
                      ? 'bg-white text-brand shadow-sm'
                      : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  Prediction
                </button>
              </div>
            ) : null}
            <span
              className={`font-dlsu-data dlsu-micro-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${
                backupNeeded
                  ? 'border-amber-300/60 bg-amber-400/20 text-amber-50'
                  : 'border-white/20 bg-white/10 text-emerald-50/80'
              }`}
              title="Plans are auto-saved locally; export a JSON backup to survive browser storage wipes."
            >
              <span className={backupNeeded ? 'font-semibold' : ''}>
                {backupNeeded ? 'Backup recommended' : 'Last backed up'}:
              </span>{' '}
              {formatBackupTimestamp(lastBackupAt)}
            </span>

            <button
              type="button"
              onClick={onOpenMlsImport}
              className={actionButtonClass}
              data-testid="open-mls-import-button"
            >
              <FileSpreadsheet size={14} aria-hidden="true" />
              Import MLS XLS
            </button>
            <button type="button" onClick={onOpenTemplates} className={actionButtonClass}>
              <FileSpreadsheet size={14} aria-hidden="true" />
              Sheets / Docs Import
            </button>
            <button type="button" onClick={onExportJson} className={actionButtonClass}>
              <Download size={14} aria-hidden="true" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={actionButtonClass}
            >
              <Upload size={14} aria-hidden="true" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-label="Import JSON backup"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleFileChange(file);
                e.target.value = '';
              }}
            />
            <button type="button" onClick={onLoadSample} className={actionButtonClass}>
              <Sparkles size={14} aria-hidden="true" />
              Load BSCS ID 124 Sample
            </button>
            <button type="button" onClick={onResetBlank} className={actionButtonClass}>
              <RotateCcw size={14} aria-hidden="true" />
              Reset Blank
            </button>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  );
}
