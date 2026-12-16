/**
 * Course-management UI tests (RTL):
 *  Feature 1 — inline "+ Add Course" ghost/expanded card under each term tab.
 *  Feature 2 — two-step course deletion with an inline confirmation bar
 *              (never window.confirm; only one card confirms at a time).
 * Assertion style: plain Vitest matchers (no jest-dom in this repo).
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import { PlanProvider, usePlan } from '../PlanProvider';
import { JourneyTabs } from '../JourneyTabs';

const registry = loadTestRegistry();

function PlanProbe() {
  const { plan } = usePlan();
  const y1t1 = plan.terms.find((t) => t.termId === 'y1-t1');
  const codes = plan.terms.flatMap((t) => t.courses.map((c) => c.courseCode));
  return (
    <div data-testid="probe">
      {`y1t1=${y1t1?.courses.length ?? -1};courses=${codes.length};codes=${codes.join(',')}`}
    </div>
  );
}

function probeText(): string {
  return screen.getByTestId('probe').textContent ?? '';
}

function y1t1Count(text = probeText()): number {
  return Number(/y1t1=(\d+)/.exec(text)?.[1] ?? -1);
}

function setup() {
  render(
    <PlanProvider repository={registry.repository} persist={false}>
      <JourneyTabs />
      <PlanProbe />
    </PlanProvider>,
  );
}

async function openFirstTermTab(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('journey-tab-y1-t1'));
}

/* ---------------------------------------------------------------------------
 * Feature 1: inline add-course card
 * ------------------------------------------------------------------------- */

describe('InlineAddCourseCard (per-term)', () => {
  it('is hidden on the All Terms matrix and shown on an active term tab', async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.queryByTestId(/^inline-add-course-/)).toBeNull();

    await openFirstTermTab(user);
    const ghost = screen.getByTestId('inline-add-course-y1-t1');
    expect(ghost.textContent).toContain('Add a course to Y1·T1');
  });

  it('expands into the cascading builder and adds a catalog course to the term', async () => {
    const user = userEvent.setup();
    setup();
    await openFirstTermTab(user);

    await user.click(screen.getByTestId('inline-add-course-y1-t1'));
    expect(screen.queryByTestId('inline-add-form-y1-t1')).not.toBeNull();
    // Primary action is disabled until the cascade resolves a real code.
    const addBtn = screen.getByTestId(
      'inline-add-confirm-y1-t1',
    ) as HTMLButtonElement;
    expect(addBtn.disabled).toBe(true);

    await user.selectOptions(screen.getByTestId('inline-prefix-select-y1-t1'), 'CB');
    await user.selectOptions(screen.getByTestId('inline-stem-select-y1-t1'), 'APDEV');
    expect(
      screen.getByTestId('inline-add-draft-y1-t1').textContent,
    ).toContain('CBAPDEV');
    expect(
      (screen.getByTestId('inline-add-confirm-y1-t1') as HTMLButtonElement).disabled,
    ).toBe(false);

    const before = probeText();
    await user.click(screen.getByTestId('inline-add-confirm-y1-t1'));
    expect(probeText()).toContain('CBAPDEV');
    expect(probeText()).not.toBe(before);
    expect(y1t1Count()).toBe(y1t1Count(before) + 1);
    // Collapses back to the ghost card and resets the dropdowns.
    expect(screen.queryByTestId('inline-add-form-y1-t1')).toBeNull();
    await user.click(screen.getByTestId('inline-add-course-y1-t1'));
    expect(
      (screen.getByTestId('inline-prefix-select-y1-t1') as HTMLSelectElement).value,
    ).toBe('');
  });

  it('Cancel collapses without mutating the plan', async () => {
    const user = userEvent.setup();
    setup();
    await openFirstTermTab(user);
    const before = probeText();

    await user.click(screen.getByTestId('inline-add-course-y1-t1'));
    await user.selectOptions(screen.getByTestId('inline-prefix-select-y1-t1'), 'CB');
    await user.click(screen.getByTestId('inline-add-cancel-y1-t1'));

    expect(screen.queryByTestId('inline-add-form-y1-t1')).toBeNull();
    expect(probeText()).toBe(before);
  });
});

/* ---------------------------------------------------------------------------
 * Feature 2: two-step deletion
 * ------------------------------------------------------------------------- */

describe('CourseCard two-step deletion', () => {
  it('trash shows a confirmation bar instead of deleting; No cancels, Yes removes', async () => {
    const user = userEvent.setup();
    setup();
    await openFirstTermTab(user);

    const requests = screen.getAllByTestId(/^delete-request-/);
    const first = requests[0] as HTMLButtonElement;
    const attemptId = first.getAttribute('data-testid')!.replace('delete-request-', '');
    const before = probeText();

    await user.click(first);
    const bar = screen.getByTestId(`delete-confirm-${attemptId}`);
    expect(bar.textContent).toMatch(/^Delete .+\?/);
    // Idle trash is gone while confirming, and nothing was removed yet.
    expect(screen.queryByTestId(`delete-request-${attemptId}`)).toBeNull();
    expect(probeText()).toBe(before);

    await user.click(screen.getByTestId(`delete-no-${attemptId}`));
    expect(screen.queryByTestId(`delete-confirm-${attemptId}`)).toBeNull();
    expect(screen.queryByTestId(`delete-request-${attemptId}`)).not.toBeNull();
    expect(probeText()).toBe(before);

    await user.click(screen.getByTestId(`delete-request-${attemptId}`));
    await user.click(screen.getByTestId(`delete-yes-${attemptId}`));
    expect(screen.queryByTestId(`delete-confirm-${attemptId}`)).toBeNull();
    expect(screen.queryByTestId(`delete-request-${attemptId}`)).toBeNull();
    expect(probeText()).not.toBe(before);
    expect(y1t1Count()).toBe(y1t1Count(before) - 1);
  });

  it('only one card can be in the confirming state at a time', async () => {
    const user = userEvent.setup();
    setup();
    await openFirstTermTab(user);

    const requests = screen.getAllByTestId(/^delete-request-/) as HTMLButtonElement[];
    const a = requests[0] as HTMLButtonElement;
    const b = requests[1] as HTMLButtonElement;
    const idA = a.getAttribute('data-testid')!.replace('delete-request-', '');
    const idB = b.getAttribute('data-testid')!.replace('delete-request-', '');

    await user.click(a);
    expect(screen.queryByTestId(`delete-confirm-${idA}`)).not.toBeNull();

    await user.click(screen.getByTestId(`delete-request-${idB}`));
    expect(screen.queryByTestId(`delete-confirm-${idA}`)).toBeNull();
    expect(screen.queryByTestId(`delete-confirm-${idB}`)).not.toBeNull();
  });
});
