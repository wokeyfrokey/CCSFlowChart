/**
 * Milestone 4 — Smart Advisor "God UI" HUD integration tests:
 * mode toggle, severity presets, honors solver apply, promote/clear —
 * all flowing through PlanProvider with the real registry fixture.
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import { createDefaultSetup, createSamplePlan } from '../../controllers/planFactory';
import { PlanProvider } from '../PlanProvider';
import { SmartAdvisorHud } from '../SmartAdvisorHud';
import { JourneyTabs } from '../JourneyTabs';

const registry = loadTestRegistry();

function setup() {
  const plan = createSamplePlan(registry.repository);
  const setupState = createDefaultSetup(registry.flowchart);
  return render(
    <PlanProvider
      repository={registry.repository}
      initialPlan={plan}
      initialSetup={setupState}
      persist={false}
    >
      <JourneyTabs />
      <SmartAdvisorHud />
    </PlanProvider>,
  );
}

describe('SmartAdvisorHud', () => {
  it('renders the dual readout starting in Actual mode', () => {
    setup();
    expect(screen.getByTestId('hud-mode-actual').getAttribute('aria-pressed')).toBe(
      'true',
    );
    // Sample flowchart is all-PENDING → neither snapshot has a CGPA yet.
    expect(screen.getByTestId('hud-actual-cgpa').textContent).toBe('—');
    expect(screen.getByTestId('hud-projected-cgpa').textContent).toBe('—');
  });

  it('switching to Prediction mode makes untaken cards editable, keeps cards live', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByTestId('hud-mode-predictor'));
    expect(
      screen.getByTestId('hud-mode-predictor').getAttribute('aria-pressed'),
    ).toBe('true');
    // Open Y1·T1 — its untaken rows now carry editable prediction selects.
    await user.click(screen.getByTestId('journey-tab-y1-t1'));
    const firstCard = screen.getAllByTestId(/^course-card-/)[0]!;
    expect(firstCard.getAttribute('data-mode')).toBe('predictor');
    const select = firstCard.querySelector('select');
    expect(select).not.toBeNull();
    expect((select as HTMLSelectElement).disabled).toBe(false);
    await user.selectOptions(select!, '3.5');
    expect(screen.getByTestId('prediction-badge')).toBeTruthy();
  });

  it('applies a severity preset and shows the projected lift live', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByTestId('hud-scenario-best'));

    // Every academic row at 4.0 → projected CGPA exactly 4.000, actual still —.
    // (With no hard truths at all the delta stays em-dash: nothing to compare.)
    expect(screen.getByTestId('hud-actual-cgpa').textContent).toBe('—');
    expect(screen.getByTestId('hud-projected-cgpa').textContent).toBe('4.000');

    // Course cards across tabs reflect the canvas.
    await user.click(screen.getByTestId('journey-tab-y1-t1'));
    expect(screen.getAllByTestId('prediction-badge').length).toBeGreaterThan(0);

    // Clear resets the canvas without touching hard truths.
    await user.click(screen.getByTestId('hud-clear-predictions'));
    expect(screen.getByTestId('hud-projected-cgpa').textContent).toBe('—');
  });

  it('runs the honors solver drawer and applies recommended grades', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByTestId('hud-expand'));
    const drawer = screen.getByTestId('hud-solver-drawer');
    expect(drawer.getAttribute('data-open')).toBe('true');

    await user.click(screen.getByTestId('hud-target-3.4'));
    const result = screen.getByTestId('hud-solver-result');
    // Feasible from scratch: a concrete discrete plan is produced.
    expect(result.textContent).toContain('Achievable');
    const apply = screen.getByTestId('hud-apply-solver') as HTMLButtonElement;
    expect(apply.disabled).toBe(false);
    await user.click(apply);

    // Mode flipped to predictor + advisor-target badges rendered.
    expect(
      screen.getByTestId('hud-mode-predictor').getAttribute('aria-pressed'),
    ).toBe('true');
    const projected = screen.getByTestId('hud-projected-cgpa').textContent ?? '';
    expect(projected).toMatch(/^\d\.\d{3}$/);
    expect(Number(projected)).toBeGreaterThanOrEqual(3.4);
  });

  it('promotes locked-in predictions when official grades release', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByTestId('hud-scenario-average'));
    const promote = screen.getByTestId('hud-promote-predictions');
    await user.click(promote);
    // Promotions become hard truths → no prediction overlays left.
    expect(screen.getByTestId('hud-projected-cgpa').textContent).toBe(
      screen.getByTestId('hud-actual-cgpa').textContent,
    );
    expect(
      screen.queryByTestId('hud-promote-predictions'),
    ).toBeNull();
  });
});
