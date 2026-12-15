import { describe, expect, it } from 'vitest';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import { buildCourseEntry } from '../../controllers/courseBuilderController';
import { resolveCourseProfile } from '../../controllers/courseUnitResolver';
import type { CourseEntry, GradeValue, StudentPlan, TermTab } from '../../types/curriculum';
import {
  buildFlowchartLayout,
  buildRequisiteGraph,
  computeBarycenterOrder,
  detectCycles,
  evaluateCourseLocks,
  findPrerequisiteCycles,
  getLockStatusMap,
  transitiveReduction,
  transitiveReductionAdjacency,
} from '../graphEngine';

const registry = loadTestRegistry();
const repository = registry.repository;

let attemptCounter = 0;
function entry(code: string, grade: GradeValue = 'PENDING'): CourseEntry {
  attemptCounter += 1;
  const profile = resolveCourseProfile(repository, { rawCode: code });
  return buildCourseEntry(profile, {
    attemptId: `attempt-${attemptCounter}`,
    grade,
    recordedAt: '2026-01-01T00:00:00.000Z',
  });
}

function term(
  termId: string,
  order: number,
  courses: CourseEntry[],
  isLOA = false,
): TermTab {
  return {
    termId,
    label: termId,
    order,
    isLOA,
    courses,
  };
}

function plan(terms: TermTab[]): StudentPlan {
  return {
    collegeCode: 'CCS',
    programCode: 'BSCS',
    academicPlanCode: 'BSCS-ST',
    idBatch: '124',
    mode: 'ACTUAL',
    terms,
  };
}

describe('graphEngine — DFS cycle detection', () => {
  it('returns an empty list for a DAG', () => {
    expect(
      detectCycles([
        { from: 'A', to: 'B' },
        { from: 'B', to: 'C' },
        { from: 'A', to: 'C' },
      ]),
    ).toEqual([]);
  });

  it('finds directed cycles in the graph', () => {
    const cycles = detectCycles([
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'C', to: 'A' },
      { from: 'D', to: 'E' },
    ]);
    expect(cycles).toHaveLength(1);
    expect(cycles[0]).toHaveLength(4);
    expect(cycles[0]![0]).toBe(cycles[0]![cycles[0]!.length - 1]);
    expect(new Set(cycles[0]!.slice(0, -1))).toEqual(new Set(['A', 'B', 'C']));
  });

  it('reports no hard-prerequisite cycles in the shipped registry', () => {
    expect(findPrerequisiteCycles(repository)).toEqual([]);
  });
});

describe('graphEngine — transitive reduction', () => {
  it('removes redundant direct edges with an indirect path', () => {
    const edges = [
      { from: 'A', to: 'B', kind: 'HARD' as const },
      { from: 'B', to: 'C', kind: 'HARD' as const },
      { from: 'A', to: 'C', kind: 'HARD' as const },
      { from: 'B', to: 'D', kind: 'HARD' as const },
      { from: 'A', to: 'D', kind: 'HARD' as const },
      { from: 'C', to: 'E', kind: 'HARD' as const },
      { from: 'D', to: 'E', kind: 'HARD' as const },
    ];
    const reduced = transitiveReduction(edges);
    const pairs = reduced.map((e) => `${e.from}->${e.to}`).sort();
    expect(pairs).toEqual(['A->B', 'B->C', 'B->D', 'C->E', 'D->E']);
    expect(reduced.every((e) => e.kind === 'HARD')).toBe(true);
  });

  it('keeps parallel-kinded edges unless a genuine indirect path exists', () => {
    const edges = [
      { from: 'A', to: 'B', kind: 'HARD' as const },
      { from: 'A', to: 'B', kind: 'SOFT' as const },
      { from: 'B', to: 'C', kind: 'HARD' as const },
    ];
    expect(transitiveReduction(edges)).toHaveLength(3);
  });

  it('reduces an adjacency map', () => {
    expect(
      transitiveReductionAdjacency({
        A: ['B', 'C'],
        B: ['C'],
        C: [],
      }),
    ).toEqual({ A: ['B'], B: ['C'], C: [] });
  });

  it('builds a hard/soft requisite graph from the repository', () => {
    const graph = buildRequisiteGraph(repository);
    expect(graph.some((e) => e.from === 'CBPROG1' && e.to === 'CBPROG2' && e.kind === 'HARD')).toBe(
      true,
    );
    expect(graph.some((e) => e.from === 'CBPROG2' && e.to === 'CBEMC-2' && e.kind === 'SOFT')).toBe(
      true,
    );
  });
});

describe('graphEngine — barycenter row sorting', () => {
  it('sorts a term by average prerequisite row in earlier terms', () => {
    const courses = [
      { courseCode: 'X', attemptId: 'x' },
      { courseCode: 'Y', attemptId: 'y' },
    ];
    const ordered = computeBarycenterOrder(
      courses,
      [
        { from: 'B', to: 'X' },
        { from: 'A', to: 'Y' },
      ],
      new Map([
        ['A', 0],
        ['B', 1],
      ]),
    );
    expect(ordered.map((c) => c.courseCode)).toEqual(['Y', 'X']);
  });

  it('computes flowchart columns with barycenter rows and reduced edges', () => {
    const layout = buildFlowchartLayout(
      plan([
        term('y1-t1', 1, [
          entry('CBPROG1', 3.5),
          entry('CBEMC-1', 3.0),
          entry('LBYCBC1', 3.0),
        ]),
        term('y1-t2', 2, [
          entry('CBEMC-2'),
          entry('CBPROG2'),
          entry('LBYCBC2'),
        ]),
      ]),
      repository,
    );
    expect(layout.cycles).toEqual([]);
    const t1 = layout.columns[0]!;
    expect(t1.nodes.map((n) => n.courseCode)).toEqual([
      'CBPROG1',
      'CBEMC-1',
      'LBYCBC1',
    ]);
    const t2 = layout.columns[1]!;
    // CBPROG2 depends on CBPROG1 (row 0), CBEMC-2 depends on CBEMC-1 (row 1),
    // so CBPROG2 floats above CBEMC-2 even though CBEMC-2 was listed first.
    expect(t2.nodes.map((n) => n.courseCode)).toEqual([
      'CBPROG2',
      'CBEMC-2',
      'LBYCBC2',
    ]);
    expect(t2.nodes.map((n) => n.row)).toEqual([0, 1, 2]);
    expect(t2.nodes[0]!.barycenter).toBe(0);
    expect(t2.nodes[1]!.barycenter).toBe(1);
    expect(layout.reducedEdges.length).toBeLessThanOrEqual(layout.edges.length);
  });
});

describe('graphEngine — live lock status across dynamic term tabs', () => {
  it('unlocks passed hard prerequisites, co-requisites in the same term and CBL groups', () => {
    const statuses = evaluateCourseLocks(
      plan([
        term('y1-t1', 1, [entry('CBPROG1', 3.0)]),
        term('y1-t2', 2, [
          entry('CBPROG2', 3.0),
          entry('CBEMC-1', 3.0),
          entry('LBYCBC1', 3.0),
        ]),
        term('y1-t3', 3, [
          entry('CBEMC-2'),
          entry('LBYCBC2'),
          entry('CBPROG3'),
        ]),
      ]),
      repository,
    );
    expect(statuses.every((s) => !s.locked)).toBe(true);
    const byId = getLockStatusMap(
      plan([
        term('y1-t1', 1, [entry('CBPROG1', 3.0)]),
      ]),
      repository,
    );
    expect(byId.size).toBe(1);
  });

  it('locks a course when a hard prerequisite failed or is still pending', () => {
    const statuses = evaluateCourseLocks(
      plan([
        term('y1-t1', 1, [entry('CBPROG1', 0.0)]),
        term('y1-t2', 2, [entry('CBPROG2')]),
      ]),
      repository,
    );
    const prog2 = statuses.find((s) => s.courseCode === 'CBPROG2')!;
    expect(prog2.locked).toBe(true);
    expect(prog2.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'HARD_PREREQ_NOT_PASSED', code: 'CBPROG1' }),
      ]),
    );
  });

  it('locks lecture/lab pairs when the co-requisite is scheduled in another term', () => {
    const split = evaluateCourseLocks(
      plan([
        term('y1-t1', 1, [entry('CBEMC-1')]),
        term('y1-t2', 2, [entry('LBYCBC1')]),
      ]),
      repository,
    );
    for (const status of split) {
      expect(status.locked).toBe(true);
      expect(
        status.reasons.some(
          (r) => r.kind === 'CO_REQ_NOT_SCHEDULED',
        ),
      ).toBe(true);
    }

    const paired = evaluateCourseLocks(
      plan([
        term('y1-t1', 1, [entry('CBEMC-1'), entry('LBYCBC1')]),
      ]),
      repository,
    );
    expect(paired.every((s) => !s.locked)).toBe(true);
  });

  it('requires the lab co-requisite of a prerequisite lecture to be passed downstream', () => {
    const statuses = evaluateCourseLocks(
      plan([
        term('y1-t1', 1, [
          entry('CBEMC-1', 3.0),
          entry('LBYCBC1', 0.0),
        ]),
        term('y1-t2', 2, [
          entry('CBEMC-2'),
          entry('LBYCBC2'),
        ]),
      ]),
      repository,
    );
    const emc2 = statuses.find((s) => s.courseCode === 'CBEMC-2')!;
    expect(emc2.locked).toBe(true);
    expect(emc2.reasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'LAB_PREREQ_NOT_PASSED', code: 'LBYCBC1' }),
      ]),
    );
  });

  it('locks a CBL triad split across terms and unlocks it when kept together', () => {
    const split = evaluateCourseLocks(
      plan([
        term('y2-t1', 1, [entry('CBPROG3', 3.0), entry('CBINFOM', 3.0)]),
        term('y3-t1', 2, [entry('CBAPDEV'), entry('CBETHIC')]),
      ]),
      repository,
    );
    for (const code of ['CBAPDEV', 'CBETHIC']) {
      const status = split.find((s) => s.courseCode === code)!;
      expect(status.locked).toBe(true);
      expect(status.reasons).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'CBL_GROUP_INCOMPLETE', code: 'CBINOV3' }),
          expect.objectContaining({ kind: 'CO_REQ_NOT_SCHEDULED', code: 'CBINOV3' }),
        ]),
      );
    }

    const together = evaluateCourseLocks(
      plan([
        term('y2-t1', 1, [entry('CBPROG3', 3.0), entry('CBINFOM', 3.0)]),
        term('y3-t1', 2, [
          entry('CBAPDEV'),
          entry('CBETHIC'),
          entry('CBINOV3'),
        ]),
      ]),
      repository,
    );
    const triadStatuses = together.filter((s) => s.termId === 'y3-t1');
    expect(triadStatuses).toHaveLength(3);
    expect(triadStatuses.every((s) => !s.locked)).toBe(true);
  });

  it('resolves hard prerequisites across dynamic retake and extra terms', () => {
    const statuses = evaluateCourseLocks(
      plan([
        term('y1-t1', 1, [entry('CBPROG1', 0.0)]),
        term('y1-summer', 2, [entry('CBPROG1', 3.0)], false),
        term('y5-t1', 13, [entry('CBPROG2')]),
      ]),
      repository,
    );
    const prog2 = statuses.find((s) => s.courseCode === 'CBPROG2')!;
    expect(prog2.locked).toBe(false);
  });
});
