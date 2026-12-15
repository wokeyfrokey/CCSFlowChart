/**
 * Shared test fixture: hydrates the REAL shipped registry JSON through the
 * same Zod-guarded pipeline used by the browser loader.
 */

import manifestJson from '../../../public/registry/manifest.json';
import policyJson from '../../../public/registry/policies/handbook_2021_2025.json';
import grammarJson from '../../../public/registry/taxonomy/prefix_grammar.json';
import collegeJson from '../../../public/registry/colleges/ccs/college.config.json';
import flowchartJson from '../../../public/registry/colleges/ccs/flowcharts/bscs_st_id124.json';
import ccsCatalogJson from '../../../public/registry/colleges/ccs/catalog_ccs.json';
import sharedCatalogJson from '../../../public/registry/shared/lasallian_core.json';
import { hydrateRegistry, type HydratedRegistry } from '../RegistryLoader';

export function loadTestRegistry(): HydratedRegistry {
  return hydrateRegistry({
    manifest: manifestJson as unknown,
    policy: policyJson as unknown,
    grammar: grammarJson as unknown,
    college: collegeJson as unknown,
    flowchart: flowchartJson as unknown,
    catalogs: [ccsCatalogJson as unknown, sharedCatalogJson as unknown],
  });
}
