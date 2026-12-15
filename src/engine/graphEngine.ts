/**
 * ============================================================================
 * GRAPH ENGINE (src/engine/graphEngine.ts) — Engine layer
 * ----------------------------------------------------------------------------
 * Pure prerequisite / co-requisite / CBL graph utilities:
 *  1. DFS cycle detection (3-color iterative-recursive traversal).
 *  2. Transitive reduction (drop direct edges with an indirect path).
 *  3. Barycenter row sorting within each term column of a flowchart.
 *  4. Live lock status (hard/soft prereqs, co-requisites, CBL triads, labs)
 *     across an arbitrary number of dynamic term tabs.
 * Zero React / UI / framework imports (MVC boundary rule).
 * ============================================================================
 */

import type { CatalogRepository } from '../models/CatalogRepository';
import type { CourseEntry, StudentPlan, TermTab } from '../types/curriculum';

export type PrerequisiteKind = 'HARD' | 'SOFT' | 'CO_REQ';

export interface DirectedEdge {
  from: string;
  to: string;
}

export interface GraphEdge extends DirectedEdge {
  kind: PrerequisiteKind;
}

export interface GraphOptions {
  includeSoft?: boolean;
  includeCoReqs?: boolean;
}

function canonicalCode(repository: CatalogRepository | undefined, raw: string): string {
  const trimmed = raw.trim();
  if (repository) {
    const canonical = repository.canonicalize(trimmed);
    if (canonical) return canonical;
  }
  return trimmed.toUpperCase();
}

/* ---------------------------------------------------------------------------
 * 1. Graph construction + DFS cycle detection
 * ------------------------------------------------------------------------- */

/** Build canonical prerequisite edges from the catalog. */
export function buildRequisiteGraph(
  repository: CatalogRepository,
  options: GraphOptions = {},
): GraphEdge[] {
  const includeSoft = options.includeSoft ?? true;
  const includeCoReqs = options.includeCoReqs ?? false;
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const addEdge = (from: string, to: string, kind: PrerequisiteKind): void => {
    if (from === '' || to === '') return;
    const key = `${from}\u0000${to}\u0000${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, kind });
  };

  for (const def of repository.all()) {
    const target = canonicalCode(repository, def.code);
    for (const req of def.requisites.hard) {
      addEdge(canonicalCode(repository, req), target, 'HARD');
    }
    if (includeSoft) {
      for (const req of def.requisites.soft) {
        addEdge(canonicalCode(repository, req), target, 'SOFT');
      }
    }
    if (includeCoReqs) {
      for (const req of def.requisites.co) {
        addEdge(canonicalCode(repository, req), target, 'CO_REQ');
      }
    }
  }
  return edges;
}

function canonicalCycleKey(cycle: readonly string[]): string {
  const body = cycle.length > 1 && cycle[0] === cycle[cycle.length - 1]
    ? cycle.slice(0, -1)
    : [...cycle];
  if (body.length === 0) return '';
  let best = body.join('\u0000');
  for (let i = 1; i < body.length; i += 1) {
    const rotated = [...body.slice(i), ...body.slice(0, i)].join('\u0000');
    if (rotated < best) best = rotated;
  }
  return best;
}

/** DFS cycle detection returning closed cycle paths (e.g. ["A","B","A"]). */
export function detectCycles(edges: readonly DirectedEdge[]): string[][] {
  const adjacency = new Map<string, string[]>();
  const nodes = new Set<string>();
  for (const edge of edges) {
    nodes.add(edge.from);
    nodes.add(edge.to);
    const list = adjacency.get(edge.from) ?? [];
    if (!list.includes(edge.to)) list.push(edge.to);
    adjacency.set(edge.from, list);
  }
  for (const list of adjacency.values()) list.sort();

  const color = new Map<string, 0 | 1 | 2>();
  for (const node of nodes) color.set(node, 0);
  const path: string[] = [];
  const pathIndex = new Map<string, number>();
  const cycles: string[][] = [];
  const seenCycles = new Set<string>();

  const visit = (node: string): void => {
    color.set(node, 1);
    pathIndex.set(node, path.length);
    path.push(node);
    for (const next of adjacency.get(node) ?? []) {
      const state = color.get(next) ?? 0;
      if (state === 0) {
        visit(next);
      } else if (state === 1) {
        const start = pathIndex.get(next) ?? 0;
        const cycle = [...path.slice(start), next];
        const key = canonicalCycleKey(cycle);
        if (!seenCycles.has(key)) {
          seenCycles.add(key);
          cycles.push(cycle);
        }
      }
    }
    path.pop();
    pathIndex.delete(node);
    color.set(node, 2);
  };

  for (const node of [...nodes].sort()) {
    if ((color.get(node) ?? 0) === 0) visit(node);
  }
  return cycles;
}

/** Hard-prerequisite cycle check for the loaded registry. */
export function findPrerequisiteCycles(repository: CatalogRepository): string[][] {
  return detectCycles(buildRequisiteGraph(repository, { includeSoft: false }).filter((e) => e.kind === 'HARD'));
}

/* ---------------------------------------------------------------------------
 * 2. Transitive reduction
 * ------------------------------------------------------------------------- */

/**
 * Removes every direct edge u→v for which an indirect path (length ≥ 2)
 * from u to v exists. Preserves edge objects and kind metadata.
 */
export function transitiveReduction<T extends DirectedEdge>(edges: readonly T[]): T[] {
  const unique: T[] = [];
  const seen = new Set<string>();
  for (const edge of edges) {
    const kind = (edge as { kind?: string }).kind ?? '';
    const key = `${edge.from}\u0000${edge.to}\u0000${kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(edge);
  }

  const adjacency = new Map<string, number[]>();
  unique.forEach((edge, index) => {
    const list = adjacency.get(edge.from) ?? [];
    list.push(index);
    adjacency.set(edge.from, list);
  });

  const hasIndirectPath = (from: string, to: string, skipIndex: number): boolean => {
    const visited = new Set<string>();
    const stack: string[] = [];
    for (const index of adjacency.get(from) ?? []) {
      if (index === skipIndex) continue;
      const neighbor = unique[index]!.to;
      if (neighbor === to) continue; // a parallel direct edge is not "indirect"
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      stack.push(neighbor);
    }
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === to) return true;
      for (const index of adjacency.get(current) ?? []) {
        if (index === skipIndex) continue;
        const next = unique[index]!.to;
        if (visited.has(next)) continue;
        visited.add(next);
        stack.push(next);
      }
    }
    return false;
  };

  return unique.filter((edge, index) => !hasIndirectPath(edge.from, edge.to, index));
}

/** Adjacency-map convenience wrapper around `transitiveReduction`. */
export function transitiveReductionAdjacency(
  adjacency: Readonly<Record<string, readonly string[]>>,
): Record<string, string[]> {
  const edges: DirectedEdge[] = [];
  for (const [from, targets] of Object.entries(adjacency)) {
    for (const to of targets) edges.push({ from, to });
  }
  const reduced = transitiveReduction(edges);
  const result: Record<string, string[]> = {};
  for (const key of Object.keys(adjacency)) result[key] = [];
  for (const edge of reduced) {
    const list = result[edge.from] ?? [];
    list.push(edge.to);
    result[edge.from] = list;
  }
  return result;
}

/* ---------------------------------------------------------------------------
 * 3. Barycenter row sorting within each term column
 * ------------------------------------------------------------------------- */

export interface FlowchartLayoutNode {
  courseCode: string;
  rawCourseCode: string;
  attemptId: string;
  termId: string;
  termOrder: number;
  row: number;
  barycenter: number;
}

export interface FlowchartLayoutColumn {
  termId: string;
  label: string;
  order: number;
  isLOA: boolean;
  nodes: FlowchartLayoutNode[];
}

export interface FlowchartLayout {
  columns: FlowchartLayoutColumn[];
  nodes: FlowchartLayoutNode[];
  edges: GraphEdge[];
  /** Co-requisite / CBL-lab grouping connectors for the overlay. */
  coReqEdges: GraphEdge[];
  reducedEdges: GraphEdge[];
  cycles: string[][];
}

/**
 * Sorts a term's courses by the average row of their prerequisites in earlier
 * terms (barycenter), falling back to original index when no predecessor has
 * been placed yet. Stable for ties.
 */
export function computeBarycenterOrder<
  T extends Pick<CourseEntry, 'courseCode' | 'attemptId'>,
>(
  courses: readonly T[],
  edges: readonly DirectedEdge[],
  placedRows: ReadonlyMap<string, number>,
  repository?: CatalogRepository,
): T[] {
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.from === edge.to) continue;
    const from = canonicalCode(repository, edge.from);
    const to = canonicalCode(repository, edge.to);
    const list = incoming.get(to) ?? [];
    list.push(from);
    incoming.set(to, list);
  }

  const items = courses.map((course, index) => {
    const target = canonicalCode(repository, course.courseCode);
    const predecessors = (incoming.get(target) ?? []).filter((p) => placedRows.has(p));
    let barycenter = index;
    if (predecessors.length > 0) {
      const total = predecessors.reduce((sum, p) => sum + (placedRows.get(p) ?? 0), 0);
      barycenter = total / predecessors.length;
    }
    return { course, index, barycenter };
  });

  items.sort((a, b) => a.barycenter - b.barycenter || a.index - b.index);
  return items.map((item) => item.course);
}

/** Alias for `computeBarycenterOrder` (roadmap wording). */
export const sortCoursesByBarycenter = computeBarycenterOrder;

function sortTermsChronologically(terms: readonly TermTab[]): TermTab[] {
  return terms
    .map((term, index) => ({ term, index }))
    .sort((a, b) => a.term.order - b.term.order || a.index - b.index)
    .map((item) => item.term);
}

function collectLayoutEdges(
  plan: StudentPlan,
  repository: CatalogRepository,
): GraphEdge[] {
  const edges = buildRequisiteGraph(repository, { includeSoft: true, includeCoReqs: false });
  const seen = new Set(edges.map((e) => `${e.from}\u0000${e.to}\u0000${e.kind}`));
  const add = (fromRaw: string, toRaw: string, kind: PrerequisiteKind): void => {
    const from = canonicalCode(repository, fromRaw);
    const to = canonicalCode(repository, toRaw);
    if (from === '' || to === '') return;
    const key = `${from}\u0000${to}\u0000${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, kind });
  };
  for (const term of plan.terms) {
    for (const course of term.courses) {
      for (const req of course.hardPrereqs) add(req, course.courseCode, 'HARD');
      for (const req of course.softPrereqs) add(req, course.courseCode, 'SOFT');
    }
  }
  return edges;
}

/** Co-requisite + CBL/Lab grouping connectors between scheduled courses. */
function collectCoReqEdges(
  plan: StudentPlan,
  repository: CatalogRepository,
): GraphEdge[] {
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const add = (fromRaw: string, toRaw: string): void => {
    const from = canonicalCode(repository, fromRaw);
    const to = canonicalCode(repository, toRaw);
    if (from === '' || to === '' || from === to) return;
    const key = `${from}\u0000${to}\u0000CO_REQ`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, kind: 'CO_REQ' });
  };

  for (const term of plan.terms) {
    for (const course of term.courses) {
      const def = repository.find(course.courseCode);
      const coReqs = def?.requisites.co ?? course.coReqs;
      for (const req of coReqs) add(course.courseCode, req);
    }
  }

  // CBL triad/group members are grouped regardless of explicit co-req entries.
  const groups = new Map<string, Set<string>>();
  for (const term of plan.terms) {
    for (const course of term.courses) {
      const def = repository.find(course.courseCode);
      const group = def?.cblGroup ?? course.cblGroup;
      if (!group) continue;
      const code = canonicalCode(repository, course.courseCode);
      const set = groups.get(group) ?? new Set<string>();
      set.add(code);
      groups.set(group, set);
    }
  }
  for (const members of groups.values()) {
    const sorted = [...members].sort();
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        add(sorted[i]!, sorted[j]!);
      }
    }
  }
  return edges;
}

/** Computes term columns, barycenter row ordering, reduced edges & cycles. */
export function buildFlowchartLayout(
  plan: StudentPlan,
  repository: CatalogRepository,
): FlowchartLayout {
  const edges = collectLayoutEdges(plan, repository);
  const reducedEdges = transitiveReduction(edges);
  const cycles = detectCycles(edges.filter((e) => e.kind === 'HARD'));
  const terms = sortTermsChronologically(plan.terms);
  const placedRows = new Map<string, number>();
  const columns: FlowchartLayoutColumn[] = [];
  const allNodes: FlowchartLayoutNode[] = [];

  for (const term of terms) {
    const incomingByTarget = new Map<string, string[]>();
    for (const edge of edges) {
      if (edge.from === edge.to) continue;
      const list = incomingByTarget.get(edge.to) ?? [];
      list.push(edge.from);
      incomingByTarget.set(edge.to, list);
    }

    const items = term.courses.map((course, index) => {
      const canonical = canonicalCode(repository, course.courseCode);
      const predecessors = (incomingByTarget.get(canonical) ?? []).filter((p) =>
        placedRows.has(p),
      );
      const barycenter =
        predecessors.length > 0
          ? predecessors.reduce((sum, p) => sum + (placedRows.get(p) ?? 0), 0) /
            predecessors.length
          : index;
      return { course, canonical, index, barycenter };
    });
    items.sort((a, b) => a.barycenter - b.barycenter || a.index - b.index);

    const nodes: FlowchartLayoutNode[] = items.map((item, row) => ({
      courseCode: item.canonical,
      rawCourseCode: item.course.courseCode,
      attemptId: item.course.attemptId,
      termId: term.termId,
      termOrder: term.order,
      row,
      barycenter: item.barycenter,
    }));

    for (const node of nodes) {
      placedRows.set(node.courseCode, node.row);
      allNodes.push(node);
    }
    columns.push({
      termId: term.termId,
      label: term.label,
      order: term.order,
      isLOA: term.isLOA,
      nodes,
    });
  }

  const coReqEdges = collectCoReqEdges(plan, repository);
  return { columns, nodes: allNodes, edges, coReqEdges, reducedEdges, cycles };
}

/**
 * Traces prerequisite chain illumination sets for a hovered/clicked course:
 *  - upstream: every course that transitively feeds into `focusCode`
 *  - downstream: every course transitively unlocked by `focusCode`
 */
export function traceRequisiteChain(
  edges: readonly DirectedEdge[],
  focusCode: string,
): { upstream: string[]; downstream: string[] } {
  const focus = focusCode.trim().toUpperCase();
  const forward = new Map<string, Set<string>>();
  const backward = new Map<string, Set<string>>();
  for (const edge of edges) {
    const from = edge.from.trim().toUpperCase();
    const to = edge.to.trim().toUpperCase();
    if (from === '' || to === '') continue;
    if (!forward.has(from)) forward.set(from, new Set());
    forward.get(from)!.add(to);
    if (!backward.has(to)) backward.set(to, new Set());
    backward.get(to)!.add(from);
  }

  const collect = (adjacency: Map<string, Set<string>>, start: string): string[] => {
    const visited = new Set<string>();
    const stack = [...(adjacency.get(start) ?? [])];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === start || visited.has(current)) continue;
      visited.add(current);
      for (const next of adjacency.get(current) ?? []) {
        if (!visited.has(next)) stack.push(next);
      }
    }
    return [...visited].sort();
  };

  return {
    upstream: collect(backward, focus),
    downstream: collect(forward, focus),
  };
}

/* ---------------------------------------------------------------------------
 * 4. Live prerequisite / co-requisite / CBL lock status
 * ------------------------------------------------------------------------- */

export type LockReasonKind =
  | 'HARD_PREREQ_NOT_PASSED'
  | 'SOFT_PREREQ_NOT_ATTEMPTED'
  | 'CO_REQ_NOT_SCHEDULED'
  | 'CBL_GROUP_INCOMPLETE'
  | 'LAB_PREREQ_NOT_PASSED';

export interface LockReason {
  kind: LockReasonKind;
  code: string;
  detail: string;
}

export interface CourseLockStatus {
  attemptId: string;
  /** Canonicalized course code when resolvable. */
  courseCode: string;
  originalCourseCode: string;
  termId: string;
  termOrder: number;
  locked: boolean;
  reasons: LockReason[];
}

function isPassedGrade(grade: CourseEntry['actualGrade']): boolean {
  if (typeof grade === 'number') return grade >= 1.0;
  return grade === 'PASS';
}

function isAttemptedGrade(grade: CourseEntry['actualGrade']): boolean {
  return grade !== 'PENDING' && grade !== 'DROPPED';
}

/**
 * Evaluates live enrollment locks for every course attempt across dynamic
 * term tabs, processing terms in chronological order.
 */
export function evaluateCourseLocks(
  plan: StudentPlan,
  repository: CatalogRepository,
): CourseLockStatus[] {
  const terms = sortTermsChronologically(plan.terms);
  const passed = new Set<string>();
  const attempted = new Set<string>();
  const statuses: CourseLockStatus[] = [];

  for (const term of terms) {
    const enrolledInTerm = new Set<string>();
    for (const course of term.courses) {
      enrolledInTerm.add(canonicalCode(repository, course.courseCode));
    }

    for (const course of term.courses) {
      const def = repository.find(course.courseCode);
      const canonical = def ? canonicalCode(repository, def.code) : canonicalCode(repository, course.courseCode);
      const hardReqs = def ? def.requisites.hard : course.hardPrereqs;
      const softReqs = def ? def.requisites.soft : course.softPrereqs;
      const coReqs = def ? def.requisites.co : course.coReqs;
      const cblGroup = def?.cblGroup ?? course.cblGroup;

      const reasons: LockReason[] = [];
      const pushReason = (reason: LockReason): void => {
        if (
          reasons.some((r) => r.kind === reason.kind && r.code === reason.code)
        ) {
          return;
        }
        reasons.push(reason);
      };

      for (const reqRaw of hardReqs) {
        const reqKey = canonicalCode(repository, reqRaw);
        if (reqKey === canonical) continue;
        if (!passed.has(reqKey)) {
          pushReason({
            kind: 'HARD_PREREQ_NOT_PASSED',
            code: reqKey,
            detail: `Hard prerequisite ${reqKey} must be passed before this term`,
          });
          continue;
        }
        // Sec. 10.10: lab co-requisites of a prerequisite lecture must also pass.
        const reqDef = repository.find(reqKey);
        if (reqDef) {
          for (const labRaw of reqDef.requisites.co) {
            const labDef = repository.find(labRaw);
            if (!labDef || labDef.category !== 'LABORATORY') continue;
            const labKey = canonicalCode(repository, labDef.code);
            if (labKey === canonical) continue;
            if (!passed.has(labKey)) {
              pushReason({
                kind: 'LAB_PREREQ_NOT_PASSED',
                code: labKey,
                detail: `Laboratory co-requisite ${labKey} of ${reqKey} must also be passed`,
              });
            }
          }
        }
      }

      for (const reqRaw of softReqs) {
        const reqKey = canonicalCode(repository, reqRaw);
        if (reqKey === canonical) continue;
        if (!attempted.has(reqKey) && !passed.has(reqKey)) {
          pushReason({
            kind: 'SOFT_PREREQ_NOT_ATTEMPTED',
            code: reqKey,
            detail: `Soft prerequisite ${reqKey} must have been attempted before this term`,
          });
        }
      }

      for (const reqRaw of coReqs) {
        const reqKey = canonicalCode(repository, reqRaw);
        if (reqKey === canonical) continue;
        const sameTerm = enrolledInTerm.has(reqKey);
        const satisfiedEarlier = passed.has(reqKey);
        if (!sameTerm && !satisfiedEarlier) {
          pushReason({
            kind: 'CO_REQ_NOT_SCHEDULED',
            code: reqKey,
            detail: `Co-requisite ${reqKey} is not scheduled in the same term`,
          });
        }
      }

      if (cblGroup) {
        const members = new Set<string>();
        for (const other of repository.all()) {
          if (other.cblGroup === cblGroup) {
            members.add(canonicalCode(repository, other.code));
          }
        }
        members.delete(canonical);
        for (const member of members) {
          const sameTerm = enrolledInTerm.has(member);
          const satisfiedEarlier = passed.has(member);
          if (!sameTerm && !satisfiedEarlier) {
            pushReason({
              kind: 'CBL_GROUP_INCOMPLETE',
              code: member,
              detail: `CBL group ${cblGroup} requires ${member} in the same term`,
            });
          }
        }
      }

      statuses.push({
        attemptId: course.attemptId,
        courseCode: canonical,
        originalCourseCode: course.courseCode,
        termId: term.termId,
        termOrder: term.order,
        locked: reasons.length > 0,
        reasons,
      });
    }

    // Record hard-truth outcomes for later terms only.
    for (const course of term.courses) {
      if (!course.isHardTruth && course.actualGrade === 'PENDING') continue;
      const grade = course.actualGrade;
      if (!isAttemptedGrade(grade)) continue;
      const key = canonicalCode(repository, course.courseCode);
      if (isPassedGrade(grade)) passed.add(key);
      attempted.add(key);
    }
  }

  return statuses;
}

/** Alias for UI terminology. */
export const evaluateFlowchartLocks = evaluateCourseLocks;

/** Map lock statuses by attemptId for O(1) card lookups. */
export function getLockStatusMap(
  plan: StudentPlan,
  repository: CatalogRepository,
): Map<string, CourseLockStatus> {
  return new Map(
    evaluateCourseLocks(plan, repository).map((status) => [
      status.attemptId,
      status,
    ]),
  );
}
