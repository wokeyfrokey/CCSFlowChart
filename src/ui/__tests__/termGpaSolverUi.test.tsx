/**
 * Term GPA Reverse-Solver UI tests: UNKNOWN dropdown option, auto-checked
 * selection in the modal, float-target solve → Apply → INFERRED badge, manual
 * override clearing the flag, impossible-target range message, and the
 * UNKNOWN/isInferred export-import persistence round-trip.
 * Assertion style: plain Vitest matchers (no jest-dom in this repo).
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import type { CourseEntry, StudentPlan } from '../../types/curriculum';
import {
  parsePersistedEnvelope,
  serializePlanEnvelope,
} from '../planPersistence';
import { PlanProvider, usePlan } from '../PlanProvider';
import { JourneyTabs } from '../JourneyTabs';

const registry = loadTestRegistry();

interface Row {
  attemptId: string;
  code: string;
  units: number;
  academic: boolean;
  grade: string;
}

function PlanProbe() {
  const { plan } = usePlan();
  const term = plan.terms.find((t) => t.termId === 'y1-t1');
  const rows = (term?.courses ?? [])
    .map((c) => `${c.attemptId}|${c.courseCode}|${c.units}|${c.isAcademic}|${c.actualGrade}`)
    .join(';');
  return <div data-testid="probe">{rows}</div>;
}

function rows(): Row[] {
  return (screen.getByTestId('probe').textContent ?? '')
    .split(';')
    .filter(Boolean)
    .map((r) => {
      const [attemptId, code, units, academic, grade] = r.split('|');
      return {
        attemptId: attemptId ?? '',
        code: code ?? '',
        units: Number(units),
        academic: academic === 'true',
        grade: grade ?? '',
      };
    });
}

function setup() {
  render(
    <PlanProvider repository={registry.repository} persist={false}>
      <JourneyTabs />
      <PlanProbe />
    </PlanProvider>,
  );
}

async function openY1T1(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('journey-tab-y1-t1'));
}

async function setGrade(
  user: ReturnType<typeof userEvent.setup>,
  code: string,
  value: string,
) {
  await user.selectOptions(screen.getByLabelText(`Grade for ${code}`), value);
}

describe('Term GPA reverse-solver flow', () => {
  it('UNKNOWN is selectable, auto-checks in the modal, and Apply writes INFERRED grades', async () => {
    const user = userEvent.setup();
    setup();
    await openY1T1(user);

    const academicRows = rows().filter((r) => r.academic);
    const threes = academicRows.filter((r) => r.units === 3);
    expect(threes.length).toBeGreaterThanOrEqual(2);
    const a = threes[0] as Row;
    const cRow = threes[1] as Row;

    // Official GPA build-up: A=3.5 (3u), C=true 4.0 (3u).
    // Q = 10.5 + 12 = 22.5 over U = 6 → exactly 3.75 → entered "3.750".
    await setGrade(user, a.code, '3.5');
    await setGrade(user, cRow.code, 'UNKNOWN'); // solver must rediscover 4.0

    const nonAcad = rows().find((r) => !r.academic);
    expect(rows().find((r) => r.attemptId === cRow.attemptId)?.grade).toBe('UNKNOWN');

    await user.click(screen.getByTestId('solve-grades-button-y1-t1'));
    expect(screen.getByTestId('gpa-solver-dialog')).toBeTruthy();

    // UNKNOWN row arrives pre-checked; non-academic (NSTP-style) rows never do.
    const cCheck = screen.getByTestId(
      `gpa-solver-check-${cRow.attemptId}`,
    ) as HTMLInputElement;
    expect(cCheck.checked).toBe(true);
    if (nonAcad) {
      expect(
        screen.queryByTestId(`gpa-solver-check-${nonAcad.attemptId}`),
      ).toBeNull();
    }

    await user.clear(screen.getByTestId('gpa-solver-input'));
    await user.type(screen.getByTestId('gpa-solver-input'), '3.750');

    // Meta line shows U_total 6u and the 3-dp tolerance ε = 0.0005.
    expect(screen.getByTestId('gpa-solver-meta').textContent).toContain('±0.0005');
    expect(screen.getByTestId('gpa-solver-meta').textContent).toContain('U_total 6u');

    const apply0 = screen.getByTestId('gpa-solver-apply-0');
    const combo0 = screen.getByTestId('gpa-solver-combo-0');
    // Only one candidate reaches 3.750 with these locked grades: C = 4.0.
    expect(combo0.textContent).toContain(`${cRow.code} = 4.0`);

    await user.click(apply0);

    // Modal closed; C now carries 4.0 + INFERRED badge; plan data in sync.
    expect(screen.queryByTestId('gpa-solver-dialog')).toBeNull();
    expect(rows().find((r) => r.attemptId === cRow.attemptId)?.grade).toBe('4');
    expect(screen.getAllByTestId('inferred-badge').length).toBe(1);
    expect(
      screen.getByTestId(`course-card-${cRow.code}`).textContent,
    ).toContain('INFERRED');

    // Manual dropdown override clears isInferred (unlock the hard truth first).
    await user.click(screen.getByTestId(`unlock-actual-${cRow.attemptId}`));
    await setGrade(user, cRow.code, '3');
    expect(screen.queryByTestId('inferred-badge')).toBeNull();
    expect(rows().find((r) => r.attemptId === cRow.attemptId)?.grade).toBe('3');
  });

  it('impossible targets report the exact achievable float range', async () => {
    const user = userEvent.setup();
    setup();
    await openY1T1(user);

    const academics = rows().filter((r) => r.academic && r.units === 3);
    const [a, b] = academics as [Row, Row];
    await setGrade(user, a.code, '4');
    await setGrade(user, b.code, 'UNKNOWN');

    await user.click(screen.getByTestId('solve-grades-button-y1-t1'));
    await user.type(screen.getByTestId('gpa-solver-input'), '1.500');
    const range = screen.getByTestId('gpa-solver-range');
    // Unknown carries 3u: min = 12/6 = 2.000, max = (12+12)/6 = 4.000.
    expect(range.textContent).toContain('2.000');
    expect(range.textContent).toContain('4.000');
  });
});

describe('UNKNOWN + isInferred persistence round-trip', () => {
  it('survives Export JSON → Import JSON via sanitize', () => {
    const course: CourseEntry = {
      attemptId: 'at-1',
      courseCode: 'CBTEST1',
      courseCodeAliases: [],
      title: 'Test',
      units: 3,
      isAcademic: true,
      category: 'MAJOR_CORE',
      gradingType: 'NUMERIC_4_0',
      hardPrereqs: [],
      softPrereqs: [],
      coReqs: [],
      actualGrade: 'UNKNOWN',
      isHardTruth: false,
      predictedGrade: null,
      predictionSource: 'NONE',
      isShiftedOutCourse: false,
      countsTowardCurrentCurriculum: true,
      creditOrigin: 'DLSU',
      isCrossEnrolledOrTransfer: false,
      isInferred: true,
    };
    const plan: StudentPlan = {
      collegeCode: 'CCS',
      programCode: 'BSCS',
      academicPlanCode: 'ST',
      idBatch: 'ID124',
      mode: 'ACTUAL',
      terms: [
        { termId: 'y1-t1', label: 'Y1 · T1', order: 0, isLOA: false, courses: [course] },
      ],
    };
    const json = serializePlanEnvelope(plan, {
      targetAcademicUnits: 181,
      targetNonAcademicUnits: 9,
      includeMinor: false,
      minorUnits: 0,
      defaultCreditOrigin: 'DLSU',
    }, null);
    const parsed = parsePersistedEnvelope(json);
    const restored = parsed?.plan.terms[0]?.courses[0];
    expect(restored?.actualGrade).toBe('UNKNOWN');
    expect(restored?.isHardTruth).toBe(false);
    expect(restored?.isInferred).toBe(true);
  });
});
