/**
 * MLS Excel / Table Auto-Importer & Auto-Solver UI integration tests.
 * Assertion style: plain Vitest matchers (no jest-dom in this repo).
 */

import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loadTestRegistry } from '../../models/__tests__/registryFixture';
import { PlanProvider } from '../PlanProvider';
import { MlsImportModal } from '../MlsImportModal';
import { MlsImportSummaryBanner } from '../MlsImportSummaryBanner';
import { JourneyTabs } from '../JourneyTabs';

const { repository: registry } = loadTestRegistry();

function MlsTestHarness() {
  const [open, setOpen] = useState(true);
  return (
    <PlanProvider repository={registry} persist={false}>
      <button type="button" onClick={() => setOpen(true)}>
        Open MLS Import
      </button>
      <MlsImportSummaryBanner />
      <JourneyTabs />
      {open ? <MlsImportModal onClose={() => setOpen(false)} /> : null}
    </PlanProvider>
  );
}

const PER_COURSE_HTML = `<html xmlns:x="urn:schemas-microsoft-com:office:excel">
<table>
  <thead>
    <tr>
      <th>Term</th>
      <th>College/School Code</th>
      <th>Course</th>
      <th>Credits</th>
      <th>Grades</th>
      <th>Status</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Trimester 1</td>
      <td>CBPROG1</td>
      <td>Prog 1</td>
      <td>3.0</td>
      <td>4.00</td>
      <td>Passed</td>
    </tr>
    <tr>
      <td>Trimester 2</td>
      <td>COURSE1</td>
      <td>Elective 1</td>
      <td>3.0</td>
      <td>NGS</td>
      <td>Registered</td>
    </tr>
    <tr>
      <td>Trimester 2</td>
      <td>COURSE2</td>
      <td>Elective 2</td>
      <td>3.0</td>
      <td>NGS</td>
      <td>Registered</td>
    </tr>
  </tbody>
</table>
</html>`;

const PER_TERM_HTML = `<html xmlns:x="urn:schemas-microsoft-com:office:excel">
<table>
  <thead>
    <tr>
      <th>Term</th>
      <th>Reg. Cred.</th>
      <th>SGPA / GA</th>
      <th>CGPA/Overall GA</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Trimester 1</td>
      <td>3.0</td>
      <td>4.000</td>
      <td>4.000</td>
    </tr>
    <tr>
      <td>Trimester 2</td>
      <td>6.0</td>
      <td>3.000</td>
      <td>3.333</td>
    </tr>
  </tbody>
</table>
</html>`;

describe('MLS Import & Auto-Solver UI', () => {
  it('uploads both .xls files, auto-solves NGS, shows summary banner, INFERRED (NGS) badge, and combo switcher', async () => {
    const user = userEvent.setup();
    render(<MlsTestHarness />);

    const input = screen.getByTestId('mls-file-input') as HTMLInputElement;
    const perCourseFile = new File([PER_COURSE_HTML], 'SampleTableExport(perCourse).xls', {
      type: 'application/vnd.ms-excel',
    });
    const perTermFile = new File([PER_TERM_HTML], 'SampleTableExport(perTerm).xls', {
      type: 'application/vnd.ms-excel',
    });

    await user.upload(input, [perCourseFile, perTermFile]);

    await waitFor(() => {
      expect(screen.getByTestId('mls-status-percourse').textContent).toContain('3 courses');
      expect(screen.getByTestId('mls-status-perterm').textContent).toContain('2 terms');
    });

    await user.click(screen.getByTestId('mls-import-submit'));

    // Summary banner appears with CGPA verification + auto-solved details
    const summary = screen.getByTestId('mls-import-summary');
    expect(summary.textContent).toContain('3 courses');
    expect(screen.getByTestId('mls-cgpa-verification').textContent).toContain(
      'CGPA Verified: 3.333',
    );
    expect(screen.getByTestId('mls-autosolved-list').textContent).toContain('Auto-solved Y1 · T2');

    // Navigate to Y1·T2 tab to inspect INFERRED (NGS) badges & switcher
    await user.click(screen.getByTestId('journey-tab-y1-t2'));

    const badges = screen.getAllByTestId('inferred-badge');
    expect(badges.length).toBe(2);
    expect(badges[0]?.textContent).toBe('INFERRED (NGS)');

    const switchLink = screen.getByTestId('switch-solver-combos-y1-t2');
    expect(switchLink.textContent).toContain('combinations possible — click to switch');

    // Clicking the link opens the GpaSolverModal pre-populated with 3.000 SGPA
    await user.click(switchLink);
    const dialog = screen.getByTestId('gpa-solver-dialog');
    expect(dialog).toBeDefined();
    const gpaInput = screen.getByTestId('gpa-solver-input') as HTMLInputElement;
    expect(gpaInput.value).toBe('3.000');
    expect(screen.getByTestId('gpa-solver-combo-0')).toBeDefined();
  });
});
