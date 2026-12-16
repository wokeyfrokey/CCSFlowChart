/**
 * Dedicated Prediction Page & Minor Simulator UI tests.
 * Verifies non-destructive sandbox behavior, Minor simulator calculations,
 * JSON persistence round-trip, and explicit "Commit to Flowchart".
 * Assertion style: plain Vitest matchers (no jest-dom in this repo).
 */

import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import { PlanProvider, usePlan } from '../PlanProvider';
import { HeaderBar } from '../HeaderBar';
import { PredictionPage } from '../PredictionPage';
import { parsePersistedEnvelope } from '../planPersistence';

const { repository: registry } = loadTestRegistry();

function PredictionHarness() {
  const [page, setPage] = useState<'FLOWCHART' | 'PREDICTION'>('FLOWCHART');
  const { plan, exportBackupJson } = usePlan();
  const pendingCount = plan.terms
    .flatMap((t) => t.courses)
    .filter((c) => c.actualGrade === 'PENDING').length;

  return (
    <div>
      <HeaderBar
        colleges={[]}
        programs={[]}
        plans={[]}
        flowcharts={[]}
        selectedCollege="CCS"
        selectedProgram="BSCS"
        selectedPlan="BSCS-ST"
        selectedBatch="124"
        onCollegeChange={() => {}}
        onProgramChange={() => {}}
        onPlanChange={() => {}}
        onBatchChange={() => {}}
        onLoadSample={() => {}}
        onResetBlank={() => {}}
        onExportJson={() => {}}
        onImportJson={() => {}}
        onOpenTemplates={() => {}}
        onOpenMlsImport={() => {}}
        activePage={page}
        onPageChange={setPage}
        lastBackupAt={null}
        courseCount={0}
      />
      <div data-testid="pending-count">{pendingCount}</div>
      <div data-testid="export-json">{exportBackupJson()}</div>
      {page === 'PREDICTION' ? (
        <PredictionPage />
      ) : (
        <div data-testid="flowchart-view">Flowchart Intact</div>
      )}
    </div>
  );
}

describe('PredictionPage & Minor Simulator UI', () => {
  it('switches to Prediction page, simulates Minor non-destructively, persists in JSON, and commits on click', async () => {
    const user = userEvent.setup();
    render(
      <PlanProvider repository={registry} persist={false}>
        <PredictionHarness />
      </PlanProvider>,
    );

    // Default view is Flowchart
    expect(screen.getByTestId('flowchart-view')).toBeDefined();
    const initialPending = Number(screen.getByTestId('pending-count').textContent);
    expect(initialPending).toBeGreaterThan(0);

    // Switch to Prediction page
    await user.click(screen.getByTestId('nav-tab-prediction'));
    expect(screen.getByTestId('prediction-page')).toBeDefined();

    // Enable Minor Simulation (Standard 12u default) + set overlap 3u -> +9u net
    await user.click(screen.getByTestId('minor-enable-toggle'));
    const overlapInput = screen.getByTestId('minor-overlap-input') as HTMLInputElement;
    await user.clear(overlapInput);
    await user.type(overlapInput, '3');

    expect(screen.getByTestId('minor-combined-total').textContent).toContain(
      'academic units',
    );
    expect(screen.getByTestId('minor-delta-badge')).toBeDefined();

    // Verify Flowchart baseline has NOT been mutated yet
    expect(Number(screen.getByTestId('pending-count').textContent)).toBe(
      initialPending,
    );

    // Verify prediction config is persisted in exported JSON envelope
    const jsonText = screen.getByTestId('export-json').textContent ?? '';
    const parsed = parsePersistedEnvelope(jsonText);
    expect(parsed?.prediction?.minor.enabled).toBe(true);
    expect(parsed?.prediction?.minor.overlapUnits).toBe(3);

    // Explicit "Commit to Flowchart" adds the 4 minor courses to the plan
    const beforeCommitCourses = parsed!.plan.terms.reduce(
      (s, t) => s + t.courses.length,
      0,
    );
    await user.click(screen.getByTestId('prediction-commit-button'));
    expect(screen.getByTestId('commit-success-badge')).toBeDefined();

    const afterJsonText = screen.getByTestId('export-json').textContent ?? '';
    const afterParsed = parsePersistedEnvelope(afterJsonText);
    const afterCommitCourses = afterParsed!.plan.terms.reduce(
      (s, t) => s + t.courses.length,
      0,
    );
    expect(afterCommitCourses).toBe(beforeCommitCourses + 4);
  });
});
