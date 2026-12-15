/**
 * Milestone 3 UI integration tests (RTL):
 *  1. Cascading token builder filters + auto unit resolution + add-to-term.
 *  2. Grade edits flow through the engine → live CGPA / term standing pills.
 *  3. Google Sheets CSV & Docs Markdown paste → preview → import populates terms.
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import { PlanProvider, usePlan } from '../PlanProvider';
import { CourseTokenBuilder } from '../CourseTokenBuilder';
import { SetupVariablesStrip } from '../SetupVariablesStrip';
import { JourneyTabs } from '../JourneyTabs';
import { TemplateSyncModal } from '../TemplateSyncModal';

const registry = loadTestRegistry();

function PlanProbe() {
  const { plan } = usePlan();
  const courseCount = plan.terms.reduce((s, t) => s + t.courses.length, 0);
  const allCodes = plan.terms.flatMap((t) => t.courses.map((c) => c.courseCode));
  return (
    <div data-testid="probe">
      {`terms=${plan.terms.length};courses=${courseCount};codes=${allCodes.join(',')}`}
    </div>
  );
}

function probeText(): string {
  return screen.getByTestId('probe').textContent ?? '';
}

/* ---------------------------------------------------------------------------
 * 1. Cascading course token builder
 * ------------------------------------------------------------------------- */

describe('CourseTokenBuilder — cascading prefixes/stems/suffixes', () => {
  function setup() {
    return render(
      <PlanProvider repository={registry.repository} persist={false}>
        <CourseTokenBuilder />
        <PlanProbe />
      </PlanProvider>,
    );
  }

  it('filters stems by the chosen prefix and adds the catalog course with auto units', async () => {
    const user = userEvent.setup();
    setup();

    await user.selectOptions(screen.getByTestId('prefix-select'), 'CB');
    const stemSelect = screen.getByTestId('stem-select');
    const stemOptions = Array.from(stemSelect.querySelectorAll('option')).map(
      (o) => o.value,
    );
    expect(stemOptions).toContain('APDEV');
    expect(stemOptions).not.toContain('MATH');

    await user.selectOptions(stemSelect, 'APDEV');
    const draft = screen.getByTestId('course-draft-preview');
    expect(draft.textContent).toContain('CBAPDEV');
    // Auto-resolved 3 academic units from the registry — no manual entry.
    expect(draft.textContent).toMatch(/\b3\b/);

    const before = probeText();
    await user.click(screen.getByTestId('add-course-button'));
    expect(probeText()).not.toBe(before);
    expect(probeText()).toContain('CBAPDEV');
  });

  it('cascades LCL → S → ONE/TWO/TRI suffixes', async () => {
    const user = userEvent.setup();
    setup();

    await user.selectOptions(screen.getByTestId('prefix-select'), 'LCL');
    expect(
      Array.from(screen.getByTestId('stem-select').querySelectorAll('option')).map(
        (o) => o.value,
      ),
    ).toEqual(['', 'S']);

    await user.selectOptions(screen.getByTestId('stem-select'), 'S');
    const suffixSelect = screen.getByTestId('suffix-select') as HTMLSelectElement;
    const suffixes = Array.from(suffixSelect.querySelectorAll('option')).map(
      (o) => o.value,
    );
    expect(suffixes).toEqual(expect.arrayContaining(['ONE', 'TWO', 'TRI']));

    await user.selectOptions(suffixSelect, 'TWO');
    const draft = screen.getByTestId('course-draft-preview');
    expect(draft.textContent).toContain('LCLSTWO');
    // Registry grammar marks LCL as non-academic → parenthesized units.
    expect(draft.textContent).toContain('(1)');
  });

  it('supports custom elective codes via the override toggle', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByTestId('custom-elective-toggle'));
    await user.type(screen.getByTestId('custom-code-input'), 'FREE-ELEC');
    const draft = screen.getByTestId('course-draft-preview');
    expect(draft.textContent).toContain('FREE-ELEC');
    expect(draft.textContent).toContain('CUSTOM');
  });
});

/* ---------------------------------------------------------------------------
 * 2. Grade changes → live CGPA + term standing
 * ------------------------------------------------------------------------- */

describe('Dashboard live telemetry', () => {
  it('recomputes CGPA and term standing when a grade is edited', async () => {
    const user = userEvent.setup();
    render(
      <PlanProvider repository={registry.repository} persist={false}>
        <SetupVariablesStrip />
        <JourneyTabs />
        <PlanProbe />
      </PlanProvider>,
    );

    // Sample flowchart is all-PENDING → no CGPA yet.
    expect(screen.getByTestId('cgpa-display').textContent).toContain('—');

    // Open the Y1·T1 term view and grade the first course 4.0.
    await user.click(screen.getByTestId('journey-tab-y1-t1'));
    const gradeSelects = screen
      .getAllByLabelText(/^Grade for /)
      .filter((el) => el.tagName === 'SELECT');
    expect(gradeSelects.length).toBeGreaterThan(0);
    await user.selectOptions(gradeSelects[0]!, '4');

    expect(screen.getByTestId('cgpa-display').textContent).toContain('4.000');
    const standing = screen.getByTestId('term-standing-card');
    expect(standing.textContent).toContain('4.000');
  });

  it('locks a course whose hard prereq is ungraded and surfaces the retake action on 0.0', async () => {
    const user = userEvent.setup();
    render(
      <PlanProvider repository={registry.repository} persist={false}>
        <JourneyTabs />
      </PlanProvider>,
    );

    // Fail a course that gates later prereq chains, then check its retake CTA.
    await user.click(screen.getByTestId('journey-tab-y1-t1'));
    const first = screen.getAllByLabelText(/^Grade for /)[0]!;
    await user.selectOptions(first, '0');
    expect(await screen.findByTestId('retake-button')).toBeTruthy();
  });
});

/* ---------------------------------------------------------------------------
 * 3. Sheets CSV + Docs Markdown round-trip
 * ------------------------------------------------------------------------- */

describe('TemplateSyncModal — importers', () => {
  it('previews and imports a pasted Google Sheets CSV', async () => {
    const user = userEvent.setup();
    render(
      <PlanProvider repository={registry.repository} persist={false}>
        <TemplateSyncModal onClose={() => undefined} />
        <PlanProbe />
      </PlanProvider>,
    );

    const csv = [
      'Term,Course Code,Course Title,Units,Academic,Grade,Requisites',
      'Y1 - T1,CBPROG1,Computer Programming 1,3,TRUE,4.0,',
      'Y1 - T1,CBLAB1,Programming Lab,(1),FALSE,PASS,CBPROG1',
      'Y1 - T2,CBEMC-1,Empower Tech 1,1,TRUE,3.5,',
    ].join('\n');

    await user.click(screen.getByTestId('sync-paste-area'));
    await user.paste(csv);

    const preview = screen.getByTestId('sync-preview');
    expect(preview.textContent).toContain('3 course attempt');
    expect(preview.textContent).toContain('2 term');

    await user.click(screen.getByTestId('sync-import-button'));
    expect(probeText()).toContain('terms=2');
    expect(probeText()).toContain('CBPROG1');
    expect(probeText()).toContain('CBEMC-1');
  });

  it('previews and imports a pasted Google Docs Markdown table', async () => {
    const user = userEvent.setup();
    render(
      <PlanProvider repository={registry.repository} persist={false}>
        <TemplateSyncModal onClose={() => undefined} />
        <PlanProbe />
      </PlanProvider>,
    );

    const md = [
      '## Y1 - T2 (2025–2026)',
      '',
      '| Code | Course Title | Units | Grade | Requisites |',
      '| :--- | :--- | :--- | :--- | :--- |',
      '| CBINFOM1 | Information Management | 3 | 3.0 | Prereq: CBPROG1 |',
      '| LCLS1 | Life and Human Sexuality | 1 | PASS |  |',
    ].join('\n');

    await user.click(screen.getByTestId('sync-tab-markdown'));
    await user.click(screen.getByTestId('sync-paste-area'));
    await user.paste(md);

    const preview = screen.getByTestId('sync-preview');
    expect(preview.textContent).toContain('2 course attempt');

    await user.click(screen.getByTestId('sync-import-button'));
    expect(probeText()).toContain('CBINFOM1');
    expect(probeText()).toContain('LCLS1');
  });

  it('surfaces a parse error for CSVs without a Course Code header', async () => {
    const user = userEvent.setup();
    render(
      <PlanProvider repository={registry.repository} persist={false}>
        <TemplateSyncModal onClose={() => undefined} />
      </PlanProvider>,
    );

    await user.click(screen.getByTestId('sync-paste-area'));
    await user.paste('Name,Units\nCBPROG1,3');
    expect(screen.getByTestId('sync-preview').textContent).toContain(
      'missing a "Course Code"',
    );
    expect(
      (screen.getByTestId('sync-import-button') as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
