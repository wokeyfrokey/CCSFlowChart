import { describe, expect, it } from 'vitest';

import { loadTestRegistry } from './registryFixture';

const registry = loadTestRegistry();
const repository = registry.repository;

describe('CatalogRepository — data-driven registry indexing', () => {
  it('resolves canonical codes and renamed aliases case-insensitively', () => {
    expect(repository.findCourse('CBPROG1')?.code).toBe('CBPROG1');
    expect(repository.findCourse('cbprog1')?.code).toBe('CBPROG1');
    expect(repository.findCourse('CCPROG1')?.code).toBe('CBPROG1');
    expect(repository.findCourse('COMPRO1')?.code).toBe('CBPROG1');
    expect(repository.findCourse('CCDSALG')?.code).toBe('CBDSALG');
    expect(repository.findCourse('GEETHIC')?.code).toBe('CBETHIC');
    expect(repository.canonicalize('CCAPDEV')).toBe('CBAPDEV');
    expect(repository.matches('CCINFOM', 'CBINFOM')).toBe(true);
  });

  it('indexes curated CCS catalog codes and units from the signed ID 124 checklist', () => {
    const expectations: Array<[string, number, boolean]> = [
      ['MTH101A', 5, true],
      ['NSTP101', 0, false],
      ['NSTP-01', 3, false],
      ['LCLSONE', 1, false],
      ['LASARE1', 0, false],
      ['SAS1000', 0, false],
      ['CBEMC-5', 3, true],
      ['CBADVAI', 3, true],
      ['CSMATH2', 3, true],
      ['ST-MATH', 3, true],
      ['THS-CB3', 2, true],
      ['PRCCC01', 1, true],
      ['PRCCSCI', 2, true],
      ['LCC..15', 3, true],
      ['CBSELEC', 3, true],
    ];
    for (const [code, units, isAcademic] of expectations) {
      const def = repository.findCourse(code);
      expect(def, `expected ${code} in catalog`).toBeDefined();
      expect(def?.units).toBe(units);
      expect(def?.isAcademic).toBe(isAcademic);
    }
  });

  it('exposes college / program / flowchart / policy metadata dynamically', () => {
    const colleges = repository.getColleges();
    expect(colleges.map((c) => c.collegeCode)).toEqual(['CCS']);
    const programs = repository.getProgramsByCollege('ccs');
    expect(programs[0]?.programCode).toBe('BSCS');
    expect(programs[0]?.plans[0]?.academicPlanCode).toBe('BSCS-ST');

    const flowchart = repository.getFlowchart('CCS.BSCS-ST.ID124');
    expect(flowchart?.flowchartId).toBe('CCS.BSCS-ST.ID124');
    expect(flowchart?.idBatch).toBe('124');
    expect(repository.getPolicy()?.policyName).toBeTruthy();
    expect(repository.getManifest()?.colleges[0]?.collegeCode).toBe('CCS');
  });

  it('provides cascading token indexes for CB / LBY / LCL / LCC', () => {
    expect(repository.getStemsForPrefix('CB')).toEqual(
      expect.arrayContaining(['PROG', 'EMC', 'APDEV', 'INFOM', 'SWEG']),
    );
    expect(repository.getSuffixesForPrefixAndStem('CB', 'EMC')).toEqual([
      '-1',
      '-2',
      '-3',
      '-4',
      '-5',
    ]);
    expect(repository.getSuffixesForPrefixAndStem('LCL', 'S')).toEqual([
      'ONE',
      'TWO',
      'TRI',
    ]);
    expect(repository.findExactByTokens('CB', 'EMC', '-1')?.code).toBe('CBEMC-1');
    expect(repository.findExactByTokens('CB', 'EMC', '1')?.code).toBe('CBEMC-1');
    expect(repository.findExactByTokens('CB', 'APDEV', '')?.code).toBe('CBAPDEV');
    expect(repository.findExactByTokens('LCC', '..', '03')?.code).toBe('LCC..03');
  });

  it('tokenizes irregular codes using catalog tokens, special patterns and cascade rules', () => {
    expect(repository.tokenizeTokens('CBPROG1')).toEqual({
      prefix: 'CB',
      stem: 'PROG',
      suffix: '1',
    });
    expect(repository.tokenizeTokens('CBEMC-1')).toEqual({
      prefix: 'CB',
      stem: 'EMC',
      suffix: '-1',
    });
    expect(repository.tokenizeTokens('LCLSTWO')).toEqual({
      prefix: 'LCL',
      stem: 'S',
      suffix: 'TWO',
    });
    expect(repository.tokenizeTokens('LCC..07')).toEqual({
      prefix: 'LCC',
      stem: '..',
      suffix: '07',
    });
    expect(repository.tokenizeTokens('LASARE2')).toEqual({
      prefix: 'LASARE',
      stem: '',
      suffix: '2',
    });
    expect(repository.tokenizeTokens('MTH101A')).toEqual({
      prefix: 'MTH',
      stem: '101',
      suffix: 'A',
    });
    expect(repository.tokenizeTokens('ST-MATH')).toEqual({
      prefix: 'ST',
      stem: 'MATH',
      suffix: '',
    });
  });

  it('matches the reconciled ID 124 flowchart quota (181 academic + 9 non-academic)', () => {
    const flowchart = repository.getFlowchart('CCS.BSCS-ST.ID124');
    expect(flowchart).toBeDefined();
    expect(flowchart!.terms).toHaveLength(12);
    let academic = 0;
    let nonAcademic = 0;
    for (const term of flowchart!.terms) {
      for (const ref of term.courses) {
        const def = repository.require(ref.code);
        if (def.isAcademic) academic += def.units;
        else nonAcademic += def.units;
      }
    }
    expect(academic).toBe(181);
    expect(nonAcademic).toBe(9);
  });
});
