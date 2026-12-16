/**
 * ============================================================================
 * JOURNEY TABS (src/ui/JourneyTabs.tsx)
 * ----------------------------------------------------------------------------
 * The 4-year × 3-term academic journey view. "All Terms" renders a
 * horizontally scrollable year-grouped matrix with a live SVG prerequisite
 * overlay (solid = HARD, dashed = SOFT, dotted = co-req/CBL). Hovering or
 * tapping a course illuminates its full requisite chain (amber upstream,
 * cyan downstream via graphEngine.traceRequisiteChain). Individual term tabs
 * show editable CourseCards plus a Term Standing Card. Overlay geometry is
 * measured from the DOM (ResizeObserver) — no layout math is faked.
 * ============================================================================
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  CalendarRange,
  Calculator,
  Moon,
  Plus,
  Trash2,
  UserMinus,
} from 'lucide-react';
import type { CourseEntry } from '../types/curriculum';
import type { GraphEdge } from '../engine/graphEngine';
import { traceRequisiteChain } from '../engine/graphEngine';
import { DLSU_MOTION } from './motionTokens';
import { CourseCard } from './CourseCard';
import { GpaSolverModal } from './GpaSolverModal';
import { InlineAddCourseCard } from './InlineAddCourseCard';
import { RetakeModal } from './RetakeModal';
import { AnimatedStatNumber } from './AnimatedStatNumber';
import { formatGpa, shortTermLabel } from './presenters';
import { usePlan } from './PlanProvider';

interface NodeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Geometry {
  width: number;
  height: number;
  rects: Record<string, NodeRect>;
}

type EdgeStatus = 'default' | 'upstream' | 'downstream';

function edgeStroke(kind: GraphEdge['kind'], status: EdgeStatus): string {
  if (status === 'upstream') return 'var(--edge-upstream)';
  if (status === 'downstream') return 'var(--edge-downstream)';
  if (kind === 'CO_REQ') return 'var(--edge-coreq)';
  return 'var(--edge-default)';
}

function edgeDash(kind: GraphEdge['kind']): string | undefined {
  if (kind === 'SOFT') return '7 5';
  if (kind === 'CO_REQ') return '2 5';
  return undefined;
}

function bezierPath(a: NodeRect, b: NodeRect): string {
  const x1 = a.x + a.w;
  const y1 = a.y + a.h / 2;
  const x2 = b.x;
  const y2 = b.y + b.h / 2;
  if (x2 <= x1 + 4) {
    // Same/earlier column (co-req pairs): arc around the right edge.
    const bulge = Math.max(x1, x2) + 34;
    return `M ${x1} ${y1} C ${bulge} ${y1}, ${bulge} ${y2}, ${x2} ${y2}`;
  }
  const dx = Math.max(26, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

/* ---------------------------------------------------------------------------
 * All-terms matrix with SVG overlay
 * ------------------------------------------------------------------------- */

function JourneyMatrix({
  onFocusCode,
  focusedCode,
}: {
  onFocusCode: (code: string | null) => void;
  focusedCode: string | null;
}) {
  const { layout, plan, repository } = usePlan();
  const reduced = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());
  const [geometry, setGeometry] = useState<Geometry>({
    width: 0,
    height: 0,
    rects: {},
  });

  const courseByAttempt = useMemo(() => {
    const map = new Map<string, CourseEntry>();
    for (const term of plan.terms) {
      for (const course of term.courses) map.set(course.attemptId, course);
    }
    return map;
  }, [plan.terms]);

  const registerChip = useCallback(
    (attemptId: string) => (el: HTMLButtonElement | null) => {
      if (el) chipRefs.current.set(attemptId, el);
      else chipRefs.current.delete(attemptId);
    },
    [],
  );

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const base = canvas.getBoundingClientRect();
    const rects: Record<string, NodeRect> = {};
    for (const [attemptId, el] of chipRefs.current) {
      const r = el.getBoundingClientRect();
      rects[attemptId] = {
        x: r.left - base.left,
        y: r.top - base.top,
        w: r.width,
        h: r.height,
      };
    }
    const next: Geometry = {
      width: canvas.scrollWidth,
      height: canvas.scrollHeight,
      rects,
    };
    setGeometry((prev) =>
      JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, layout, plan.terms]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(canvas);
    for (const [, el] of chipRefs.current) observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, geometry.rects]);

  const chain = useMemo(() => {
    if (!focusedCode) return null;
    const all: GraphEdge[] = [...layout.edges, ...layout.coReqEdges];
    const traced = traceRequisiteChain(all, focusedCode);
    return {
      upstream: new Set(traced.upstream.map((c) => c.toUpperCase())),
      downstream: new Set(traced.downstream.map((c) => c.toUpperCase())),
    };
  }, [focusedCode, layout.edges, layout.coReqEdges]);

  const edgeStatus = useCallback(
    (edge: GraphEdge): EdgeStatus => {
      if (!chain || !focusedCode) return 'default';
      const from = edge.from.toUpperCase();
      const to = edge.to.toUpperCase();
      const focus = focusedCode.toUpperCase();
      if (from === focus || to === focus) {
        return (from === focus ? 'downstream' : 'upstream');
      }
      if (chain.upstream.has(from) && chain.upstream.has(to)) return 'upstream';
      if (chain.downstream.has(from) && chain.downstream.has(to))
        return 'downstream';
      return 'default';
    },
    [chain, focusedCode],
  );

  const hardEdges = useMemo(
    () => layout.reducedEdges.filter((e) => e.kind === 'HARD'),
    [layout.reducedEdges],
  );
  const softEdges = useMemo(
    () => layout.edges.filter((e) => e.kind === 'SOFT'),
    [layout.edges],
  );
  const drawnEdges: GraphEdge[] = useMemo(
    () => [...hardEdges, ...softEdges, ...layout.coReqEdges],
    [hardEdges, softEdges, layout.coReqEdges],
  );

  const years = useMemo(() => {
    const byYear = new Map<number, typeof layout.columns>();
    for (const column of layout.columns) {
      const year = Math.max(1, Math.ceil(column.order / 3));
      const list = byYear.get(year) ?? [];
      list.push(column);
      byYear.set(year, list);
    }
    return [...byYear.entries()].sort((a, b) => a[0] - b[0]);
  }, [layout.columns]);

  const anyDim = focusedCode !== null;

  return (
    <div
      ref={scrollRef}
      className="overflow-x-auto rounded-2xl border border-subtle bg-canvas p-4"
      data-testid="journey-matrix"
    >
      <div ref={canvasRef} className="relative">
        {/* SVG requisite overlay — hidden on small screens by design. */}
        <svg
          className="pointer-events-none absolute inset-0 hidden md:block"
          width={geometry.width}
          height={geometry.height}
          aria-hidden="true"
          data-testid="requisite-overlay"
        >
          {drawnEdges.map((edge, index) => {
            const fromNode = layout.nodes.find(
              (n) => n.courseCode === edge.from || n.rawCourseCode === edge.from,
            );
            const toNode = layout.nodes.find(
              (n) => n.courseCode === edge.to || n.rawCourseCode === edge.to,
            );
            if (!fromNode || !toNode) return null;
            const a = geometry.rects[fromNode.attemptId];
            const b = geometry.rects[toNode.attemptId];
            if (!a || !b) return null;
            const status = edgeStatus(edge);
            const highlighted = status !== 'default';
            return (
              <path
                key={`${edge.kind}-${edge.from}-${edge.to}-${index}`}
                d={bezierPath(a, b)}
                fill="none"
                stroke={edgeStroke(edge.kind, status)}
                strokeWidth={highlighted ? 2.4 : edge.kind === 'HARD' ? 1.6 : 1.2}
                strokeDasharray={edgeDash(edge.kind)}
                strokeLinecap="round"
                opacity={anyDim ? (highlighted ? 0.95 : 0.12) : 0.75}
                style={
                  reduced
                    ? undefined
                    : {
                        transition: `opacity 180ms ${DLSU_MOTION.editorialEase.join(',')}, stroke-width 180ms`,
                      }
                }
              />
            );
          })}
        </svg>

        <div className="flex gap-6">
          {years.map(([year, columns]) => (
            <section key={year} className="shrink-0" aria-label={`Year ${year}`}>
              <h3 className="font-header text-sm font-semibold text-brand">
                Year {year}
              </h3>
              <div className="mt-2 flex gap-3">
                {columns.map((column) => (
                  <div
                    key={column.termId}
                    className="w-44 shrink-0 rounded-xl border border-subtle bg-surface p-2"
                    data-testid={`matrix-column-${column.termId}`}
                  >
                    <p className="truncate px-1 pb-2 font-dlsu-data text-xs font-semibold tabular-nums text-ink-secondary">
                      {shortTermLabel({
                        termId: column.termId,
                        label: column.label,
                        isLOA: column.isLOA,
                      })}
                      {column.isLOA ? ' · LOA' : ''}
                      <span className="ml-1 font-normal text-ink-muted">
                        ({column.nodes.length})
                      </span>
                    </p>
                    <div className="space-y-1.5">
                      {column.nodes.map((node) => {
                        const course = courseByAttempt.get(node.attemptId);
                        if (!course) return null;
                        const canonical =
                          repository.canonicalize(node.rawCourseCode) ??
                          node.courseCode;
                        const upper = canonical.toUpperCase();
                        const isFocus = focusedCode?.toUpperCase() === upper;
                        const isUp = chain?.upstream.has(upper) ?? false;
                        const isDown = chain?.downstream.has(upper) ?? false;
                        // Prediction-mode overlay styling (spec §1.2): untaken
                        // rows carrying a predictedGrade get a dashed cyan ring.
                        const isPredicted =
                          plan.mode === 'PREDICTOR' &&
                          !course.isHardTruth &&
                          course.predictedGrade !== null;
                        const tone = isFocus
                          ? 'border-brand bg-brand text-white'
                          : isUp
                            ? 'border-[var(--edge-upstream)] bg-[var(--status-defer-bg)] text-[var(--status-defer-text)]'
                            : isDown
                              ? 'border-[var(--edge-downstream)] bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]'
                              : isPredicted
                                ? 'border-dashed border-brand-secondary bg-brand-tint text-brand-tintText'
                                : 'border-strong bg-elevated text-ink-secondary';
                        return (
                          <motion.button
                            key={node.attemptId}
                            type="button"
                            layout={!reduced}
                            transition={
                              reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring
                            }
                            ref={registerChip(node.attemptId)}
                            onClick={() =>
                              onFocusCode(isFocus ? null : canonical)
                            }
                            title={`${course.courseCode} — ${course.title}`}
                            className={`block w-full truncate rounded-lg border px-2 py-1 text-left font-dlsu-data text-xs tabular-nums transition-opacity ${tone} ${
                              anyDim && !isFocus && !isUp && !isDown
                                ? 'opacity-30'
                                : ''
                            }`}
                            data-testid={`matrix-chip-${course.courseCode}`}
                          >
                            {course.courseCode}
                            <span className="ml-1 opacity-70">
                              {course.isAcademic
                                ? course.units
                                : `(${course.units})`}
                            </span>
                          </motion.button>
                        );
                      })}
                      {column.nodes.length === 0 ? (
                        <p className="px-1 py-2 text-center text-[11px] text-ink-muted">
                          Empty term
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-muted">
        <span>
          <span className="mr-1 inline-block h-0.5 w-6 bg-[var(--edge-default)] align-middle" />
          Hard prereq
        </span>
        <span>
          <span
            className="mr-1 inline-block w-6 align-middle"
            style={{
              borderTop: '2px dashed var(--edge-default)',
            }}
          />
          Soft prereq
        </span>
        <span>
          <span
            className="mr-1 inline-block w-6 align-middle"
            style={{ borderTop: '2px dotted var(--edge-coreq)' }}
          />
          Co-req / CBL
        </span>
        <span className="ml-auto">Tap a course to trace its chain · tap again to clear</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Single-term view (editable list + Term Standing Card)
 * ------------------------------------------------------------------------- */

function TermStandingCard({ termId }: { termId: string }) {
  const { metrics, plan, mlsTermSolverMeta, setTermLOA, removeTerm } = usePlan();
  const [solverOpen, setSolverOpen] = useState(false);
  const summary = metrics.terms.find((t) => t.termId === termId);
  const term = plan.terms.find((t) => t.termId === termId);
  if (!summary || !term) return null;

  const solverMeta = mlsTermSolverMeta[termId];
  const hasMultipleCombos =
    Boolean(solverMeta && solverMeta.combinationCount > 1) &&
    term.courses.some((c) => c.isInferred);

  const tierClass =
    summary.deansList === 'FIRST_HONORS'
      ? 'border-[var(--status-honor-border)] bg-[var(--status-honor-bg)] text-[var(--status-honor-text)]'
      : summary.deansList === 'SECOND_HONORS'
        ? 'border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] text-[var(--status-pass-text)]'
        : 'border-subtle bg-elevated text-ink-secondary';

  return (
    <aside
      className="h-fit rounded-2xl border border-strong bg-canvas p-4"
      aria-label={`Term standing for ${summary.label}`}
      data-testid="term-standing-card"
    >
      <h3 className="font-header text-base font-semibold text-ink">
        Term Standing — {shortTermLabel(term)}
      </h3>
      {hasMultipleCombos && solverMeta ? (
        <button
          type="button"
          onClick={() => setSolverOpen(true)}
          data-testid={`switch-solver-combos-${termId}`}
          className="mt-1 text-left font-dlsu-data text-[11px] font-medium text-brand underline decoration-dotted underline-offset-2 hover:text-brand-hover"
        >
          {solverMeta.combinationCount} combinations possible — click to switch
        </button>
      ) : null}
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-xs uppercase tracking-wide text-ink-secondary">TGPA</span>
        <AnimatedStatNumber
          value={summary.tgpa}
          format={formatGpa}
          className="font-dlsu-data text-2xl font-semibold tabular-nums text-ink"
        />
        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tierClass}`}>
          {summary.deansList === 'NONE'
            ? summary.standingLabel
            : `${summary.standingLabel} · ${summary.deansList.replace(/_/g, ' ').toLowerCase()}`}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-secondary">
        <div className="flex justify-between">
          <dt>Academic units</dt>
          <dd className="font-dlsu-data tabular-nums text-ink">
            {summary.academicUnits}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Non-academic</dt>
          <dd className="font-dlsu-data tabular-nums text-ink">
            ({summary.nonAcademicUnits})
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Dean&apos;s load</dt>
          <dd className="font-dlsu-data tabular-nums text-ink">
            {summary.loadUnits}u
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>GPA denominator</dt>
          <dd className="font-dlsu-data tabular-nums text-ink">
            {summary.gpaUnits}u
          </dd>
        </div>
      </dl>
      {summary.disqualifiers.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-[11px] text-[var(--status-fail-text)]" role="list">
          {summary.disqualifiers.map((reason) => (
            <li key={reason}>· {reason}</li>
          ))}
        </ul>
      ) : summary.isComplete ? (
        <p className="mt-2 text-[11px] text-[var(--status-pass-text)]">
          Fully graded — no Dean&apos;s List disqualifiers.
        </p>
      ) : (
        <p className="mt-2 text-[11px] text-ink-muted">
          Term not complete — pending grades remain.
        </p>
      )}
      <button
        type="button"
        onClick={() => setSolverOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-secondary/60 bg-brand-tint px-2 py-1.5 text-xs font-semibold text-brand-tintText transition-colors hover:bg-elevated"
        title="Missing grades? Infer every valid DLSU grade combination from your official Term GPA"
        data-testid={`solve-grades-button-${termId}`}
      >
        <Calculator size={13} />
        Solve Missing Grades
      </button>
      {solverOpen ? (
        <GpaSolverModal
          term={term}
          {...(solverMeta
            ? {
                initialUnknownIds: solverMeta.unknownAttemptIds,
                initialGpaText: solverMeta.officialSGPAText,
              }
            : {})}
          onClose={() => setSolverOpen(false)}
        />
      ) : null}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setTermLOA(termId, !term.isLOA)}
          className="flex items-center gap-1 rounded-lg border border-strong px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-elevated"
        >
          <Moon size={12} />
          {term.isLOA ? 'End LOA' : 'Mark LOA'}
        </button>
        <button
          type="button"
          onClick={() => removeTerm(termId)}
          className="flex items-center gap-1 rounded-lg border border-strong px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:border-[var(--status-fail-border)] hover:text-[var(--status-fail-text)]"
        >
          <Trash2 size={12} />
          Remove term
        </button>
      </div>
    </aside>
  );
}

function TermDetail({ termId }: { termId: string }) {
  const { plan } = usePlan();
  const term = plan.terms.find((t) => t.termId === termId);
  const [retakeTarget, setRetakeTarget] = useState<{
    termId: string;
    course: CourseEntry;
  } | null>(null);
  // Two-step delete gate: at most ONE card may show the confirm bar at a
  // time — requesting deletion on another card swaps the confirmation over.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  if (!term) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]" data-testid={`term-view-${termId}`}>
      <div className="space-y-2">
        <p className="text-xs text-ink-muted">
          {term.courses.length} course attempt
          {term.courses.length === 1 ? '' : 's'} · {term.label}
        </p>
        {term.courses.length === 0 ? (
          <p className="rounded-xl border border-dashed border-strong p-6 text-center text-sm text-ink-muted">
            Empty term — add courses with the card below or the token builder
            above.
          </p>
        ) : null}
        {term.courses.map((course) => (
          <CourseCard
            key={course.attemptId}
            termId={termId}
            course={course}
            onRetake={(c) => setRetakeTarget({ termId, course: c })}
            deleteConfirming={confirmDeleteId === course.attemptId}
            onAskDelete={(attemptId) =>
              setConfirmDeleteId((prev) => (prev === attemptId ? null : attemptId))
            }
          />
        ))}
        <InlineAddCourseCard term={term} />
      </div>
      <TermStandingCard termId={termId} />
      {retakeTarget ? (
        <RetakeModal
          sourceTermId={retakeTarget.termId}
          course={retakeTarget.course}
          onClose={() => setRetakeTarget(null)}
        />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Tab shell
 * ------------------------------------------------------------------------- */

export function JourneyTabs() {
  const { plan, addTerm, addLOATerm } = usePlan();
  const reduced = useReducedMotion();
  const [activeTab, setActiveTab] = useState<string>('all');
  const [focusedCode, setFocusedCode] = useState<string | null>(null);

  const sortedTerms = useMemo(
    () => [...plan.terms].sort((a, b) => a.order - b.order),
    [plan.terms],
  );

  // If the active term is removed, fall back to the matrix view.
  useEffect(() => {
    if (activeTab !== 'all' && !plan.terms.some((t) => t.termId === activeTab)) {
      setActiveTab('all');
    }
  }, [activeTab, plan.terms]);

  const tabButton = (id: string, label: string) => {
    const active = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setActiveTab(id)}
        className={`relative rounded-t-lg px-3 py-2 text-sm transition-colors ${
          active ? 'font-semibold text-brand' : 'text-ink-secondary hover:text-ink'
        }`}
        data-testid={`journey-tab-${id}`}
      >
        {label}
        {active ? (
          <motion.span
            layoutId="journey-tab-underline"
            transition={reduced ? { duration: 0 } : DLSU_MOTION.tactileSpring}
            className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-brand"
          />
        ) : null}
      </button>
    );
  };

  return (
    <section aria-label="Academic journey" className="min-w-0">
      <div
        className="flex flex-wrap items-center gap-1 border-b border-subtle"
        role="tablist"
      >
        <span className="mr-1 text-brand">
          <CalendarRange size={15} className="inline-block align-[-2px]" />
        </span>
        {tabButton('all', 'All Terms (Journey)')}
        {sortedTerms.map((term) =>
          tabButton(
            term.termId,
            `${term.isLOA ? '☾ ' : ''}${shortTermLabel(term)}`,
          ),
        )}
        <div className="ml-2 flex gap-1 pb-1">
          <button
            type="button"
            onClick={() => addTerm()}
            className="flex items-center gap-0.5 rounded-lg border border-dashed border-strong px-2 py-1 text-xs text-ink-secondary transition-colors hover:border-brand hover:text-brand"
            data-testid="add-term-button"
          >
            <Plus size={12} /> Term
          </button>
          <button
            type="button"
            onClick={() => addLOATerm()}
            className="flex items-center gap-0.5 rounded-lg border border-dashed border-strong px-2 py-1 text-xs text-ink-secondary transition-colors hover:border-brand hover:text-brand"
            data-testid="add-loa-term-button"
          >
            <UserMinus size={12} /> LOA
          </button>
        </div>
      </div>
      <div className="pt-4">
        {activeTab === 'all' ? (
          <JourneyMatrix
            focusedCode={focusedCode}
            onFocusCode={setFocusedCode}
          />
        ) : (
          <TermDetail key={activeTab} termId={activeTab} />
        )}
      </div>
    </section>
  );
}
