import { describe, expect, it } from 'vitest';
import { buildPlanFromMls, parseMlsFile } from '../../parser/mlsParser';
import { runMlsAutoSolve } from '../mlsAutoSolver';
import { loadTestRegistry } from '../../models/__tests__/registryFixture';

describe('mlsAutoSolver', () => {
  it('auto-solves a unique NGS course (LCLSTWO -> 3.0 for SGPA 2.917) and verifies CGPA', async () => {
    const { repository: repo } = loadTestRegistry();
    const policy = repo.getPolicy()!;

    // Y3·T1 (Trimester 7): 3 courses of 3u, 3u, 3u, 3u = 12u total
    // Known: 3.5 (3u), 2.5 (3u), 2.667? No, discrete: 3.5 (3u) + 3.0 (3u) + 2.0 (3u) + X (3u)
    // (3.5 + 3.5 + 2.0 + 3.0) / 4 = 12 / 4 = 3.0
    // Let's hit 2.917 exact: (3.5*3 + 3.0*3 + 2.0*3 + 3.0*3) / 12 = 34.5/12 = 2.875
    // (3.5*3 + 3.5*3 + 2.0*3 + 2.5*3) / 12 = 2.875
    // (4.0*3 + 2.5*3 + 2.0*3 + 3.0*3) / 12 = 34.5/12 = 2.875
    // For 2.917: 35 / 12 = 2.916666... -> 2.917!
    // e.g. 3u*3.5 + 3u*3.0 + 3u*2.5 + 3u*2.5 = 34.5;
    // With a 2u course or 1u course: 3u*3.0 + 3u*3.0 + 3u*3.0 + 3u*X:
    // 12u total -> 35/12 = 2.917: e.g. 3u(3.5) + 3u(3.0) + 2u(2.0) + 1u(3.0) + 3u(LCLSTWO=3.0)
    // = (10.5 + 9.0 + 4.0 + 3.0 + 9.0) / 12 = 35.5 / 12 = 2.958
    // 3u(3.5) + 3u(3.0) + 2u(2.5) + 1u(2.0) + 3u(LCLSTWO=3.0) = (10.5 + 9.0 + 5.0 + 2.0 + 9.0)/12 = 35.5/12
    // 3u(3.0) + 3u(3.0) + 2u(3.0) + 1u(2.0) + 3u(LCLSTWO=3.0) = (9 + 9 + 6 + 2 + 9)/12 = 35/12 = 2.91666 -> 2.917!
    const perCourseHtml = `<html><table>
      <thead><tr><th>Term</th><th>College/School Code</th><th>Course</th><th>Credits</th><th>Grades</th><th>Status</th></tr></thead>
      <tbody>
        <tr><td>Trimester 1</td><td>CBPROG1</td><td>Prog 1</td><td>3.0</td><td>2.50</td><td>Passed</td></tr>
        <tr><td>Trimester 7</td><td>CSALGCM</td><td>Algos</td><td>3.0</td><td>3.00</td><td>Passed</td></tr>
        <tr><td>Trimester 7</td><td>CSOPESY</td><td>OS</td><td>3.0</td><td>3.00</td><td>Passed</td></tr>
        <tr><td>Trimester 7</td><td>PE1CRDO</td><td>PE</td><td>2.0</td><td>3.00</td><td>Passed</td></tr>
        <tr><td>Trimester 7</td><td>LCLSONE</td><td>Lasallian 1</td><td>1.0</td><td>2.00</td><td>Passed</td></tr>
        <tr><td>Trimester 7</td><td>LCLSTWO</td><td>Lasallian 2</td><td>3.0</td><td>NGS</td><td>Registered</td></tr>
      </tbody>
    </table></html>`;

    // Overall CGPA after Y3·T1 = (2.5*3 + 35) / 15 = 42.5 / 15 = 2.83333 -> 2.833
    const perTermHtml = `<html><table>
      <thead><tr><th>Term</th><th>Reg. Cred.</th><th>SGPA / GA</th><th>CGPA/Overall GA</th></tr></thead>
      <tbody>
        <tr><td>Trimester 1</td><td>3.0</td><td>2.500</td><td>2.500</td></tr>
        <tr><td>Trimester 7</td><td>12.0</td><td>2.917</td><td>2.833</td></tr>
      </tbody>
    </table></html>`;

    const c = await parseMlsFile({ name: 'perCourse.xls', text: perCourseHtml });
    const t = await parseMlsFile({ name: 'perTerm.xls', text: perTermHtml });
    if (c.kind !== 'PER_COURSE' || t.kind !== 'PER_TERM') throw new Error('Bad parse');

    const built = buildPlanFromMls(c.rows, t.rows, repo);
    const result = runMlsAutoSolve(built, policy, repo, 181, 27);

    expect(result.summary.autoSolvedTerms).toHaveLength(1);
    const solvedTerm = result.summary.autoSolvedTerms[0]!;
    expect(solvedTerm.termId).toBe('y3-t1');
    expect(solvedTerm.combinationCount).toBe(1);
    expect(solvedTerm.appliedCourses[0]?.courseCode).toBe('LCLSTWO');
    expect(solvedTerm.appliedCourses[0]?.grade).toBe(3.0);
    expect(result.summary.cgpaVerified).toBe(true);

    const y3t1 = result.plan.terms.find((term) => term.termId === 'y3-t1');
    const lclstwo = y3t1?.courses.find((course) => course.courseCode === 'LCLSTWO');
    expect(lclstwo?.actualGrade).toBe(3.0);
    expect(lclstwo?.isInferred).toBe(true);
  });

  it('auto-applies lowest-variance combo when multiple NGS combinations exist', async () => {
    const { repository: repo } = loadTestRegistry();
    const policy = repo.getPolicy()!;

    // Two 3u NGS courses summing to 6.0 QP average (3.0 + 3.0 vs 3.5 + 2.5 vs 4.0 + 2.0) -> SGPA = 3.000
    const perCourseHtml = `<html><table>
      <thead><tr><th>Term</th><th>College/School Code</th><th>Course</th><th>Credits</th><th>Grades</th><th>Status</th></tr></thead>
      <tbody>
        <tr><td>Trimester 2</td><td>COURSE1</td><td>Course 1</td><td>3.0</td><td>NGS</td><td>Registered</td></tr>
        <tr><td>Trimester 2</td><td>COURSE2</td><td>Course 2</td><td>3.0</td><td>NGS</td><td>Registered</td></tr>
      </tbody>
    </table></html>`;
    const perTermHtml = `<html><table>
      <thead><tr><th>Term</th><th>Reg. Cred.</th><th>SGPA / GA</th><th>CGPA/Overall GA</th></tr></thead>
      <tbody>
        <tr><td>Trimester 2</td><td>6.0</td><td>3.000</td><td>3.000</td></tr>
      </tbody>
    </table></html>`;

    const c = await parseMlsFile({ name: 'perCourse.xls', text: perCourseHtml });
    const t = await parseMlsFile({ name: 'perTerm.xls', text: perTermHtml });
    if (c.kind !== 'PER_COURSE' || t.kind !== 'PER_TERM') throw new Error('Bad parse');

    const built = buildPlanFromMls(c.rows, t.rows, repo);
    const result = runMlsAutoSolve(built, policy, repo, 181, 27);

    const solvedTerm = result.summary.autoSolvedTerms[0]!;
    expect(solvedTerm.combinationCount).toBeGreaterThan(1);
    // Lowest-variance combo for mean 3.0 is (3.0, 3.0)
    expect(solvedTerm.appliedCourses.map((x) => x.grade)).toEqual([3.0, 3.0]);
    expect(result.termSolverMeta['y1-t2']?.combinationCount).toBe(solvedTerm.combinationCount);
  });
});
