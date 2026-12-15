/**
 * ============================================================================
 * npm run validate:registry
 * ----------------------------------------------------------------------------
 * Offline gate over `public/registry/` (Part 4 DoD):
 *  1. Every JSON file parses and satisfies its Zod schema (via hydrateRegistry).
 *  2. No dangling requisites: every hard/soft/co-requisite + alias resolves
 *     to a known course code (canonical or equivalent).
 *  3. The requisite DAG is acyclic (iterative 3-color DFS over hard edges).
 *  4. Co-requisite + CBL group members exist in the catalog.
 *  5. Flowchart quota audit: prescribed terms sum to EXACTLY the required
 *     academic + non-academic unit totals; every flowchart row resolves.
 *  6. Manifest paths all exist; enabled colleges are fully wired.
 * Exit code 1 with a readable report on any violation.
 * ============================================================================
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

import { hydrateRegistry } from '../src/models/RegistryLoader';
import { registryManifestSchema } from '../src/models/registrySchemas';
import type { CourseDefinition, FlowchartFile, RegistryManifest } from '../src/types/registry';

const REGISTRY_ROOT = resolve(process.cwd(), 'public/registry');
const errors: string[] = [];
const notes: string[] = [];

async function readJson(relativePath: string): Promise<unknown> {
  const abs = resolve(REGISTRY_ROOT, relativePath);
  try {
    return JSON.parse(await readFile(abs, 'utf8')) as unknown;
  } catch (e) {
    errors.push(`Cannot read/parse registry file "${relativePath}": ${(e as Error).message}`);
    return null;
  }
}

function fail(msg: string): void {
  errors.push(msg);
}

/* --------------------------------------------------------------------------- */

const rawManifest = await readJson('manifest.json');
if (rawManifest === null) {
  console.error('✖ public/registry/manifest.json missing or unparseable');
  process.exit(1);
}
const manifest = registryManifestSchema.parse(rawManifest);

const rawPolicy = await readJson(manifest.activeHandbookPolicy);
const rawGrammar = await readJson(manifest.taxonomyPath);

/* Enabled colleges must be fully wired; disabled ones are stubs. */
const enabledColleges = manifest.colleges.filter((c) => c.enabled);
if (enabledColleges.length === 0) fail('manifest.json enables zero colleges');

/* Load policy/grammar/college/catalogs/flowcharts and validate each flowchart. */
const pending: Array<{ entry: (typeof enabledColleges)[number]; rawCollege: unknown; rawCatalogs: unknown[]; fcPath: string }> = [];
for (const entry of enabledColleges) {
  const rawCollege = await readJson(entry.configPath);
  if (rawCollege === null) continue;
  const rawCatalogs = [
    ...(await Promise.all(manifest.sharedCatalogPaths.map(readJson))),
    ...(await Promise.all(entry.catalogPaths.map(readJson))),
  ].filter((x) => x !== null);
  const college = rawCollege as {
    programs?: Array<{ plans?: Array<{ availableFlowcharts?: Array<{ flowchartPath: string }> }> }>;
  };
  for (const program of college.programs ?? []) {
    for (const plan of program.plans ?? []) {
      for (const fc of plan.availableFlowcharts ?? []) {
        pending.push({ entry, rawCollege, rawCatalogs, fcPath: fc.flowchartPath });
      }
    }
  }
}

for (const { entry, rawCollege, rawCatalogs, fcPath } of pending) {
  const rawFlowchart = await readJson(fcPath);
  if (rawFlowchart === null) continue;
  validateCollege(entry, rawCollege, rawGrammar, rawCatalogs, fcPath, rawFlowchart);
}

/* --------------------------------------------------------------------------- */

function validateCollege(
  entry: RegistryManifest['colleges'][number],
  rawCollege: unknown,
  rawGrammar: unknown,
  rawCatalogs: readonly unknown[],
  fcPath: string,
  rawFlowchart: unknown,
): void {
  const tag = `[${entry.collegeCode} :: ${fcPath}]`;
  let hydrated;
  try {
    hydrated = hydrateRegistry({
      manifest: rawManifest,
      policy: rawPolicy,
      grammar: rawGrammar,
      college: rawCollege,
      flowchart: rawFlowchart,
      catalogs: rawCatalogs,
    });
  } catch (e) {
    fail(`${tag} Zod validation failed: ${(e as Error).message.split('\n').slice(0, 6).join(' | ')}`);
    return;
  }
  const { repository, flowchart } = hydrated;

  /* 2. Dangling requisites across ALL catalog definitions. */
  for (const def of repository.all()) {
    const edges = [...def.requisites.hard, ...def.requisites.soft, ...def.requisites.co];
    for (const req of edges) {
      if (!repository.find(req)) {
        fail(`${tag} ${def.code} references unknown requisite "${req}"`);
      }
    }
    for (const alias of def.equivalents) {
      const hit = repository.find(alias);
      if (hit && hit.code.toUpperCase() !== def.code.toUpperCase()) {
        fail(`${tag} alias "${alias}" on ${def.code} collides with ${hit.code}`);
      }
    }
  }

  /* 3. Acyclic hard-prerequisite DAG (iterative 3-color DFS). */
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const def of repository.all()) {
    const code = def.code.toUpperCase();
    color.set(code, WHITE);
    adjacency.set(
      code,
      def.requisites.hard
        .map((r) => repository.canonicalize(r))
        .filter((r): r is string => r !== undefined),
    );
  }
  for (const start of color.keys()) {
    if (color.get(start) !== WHITE) continue;
    const stack: Array<{ node: string; peek: number }> = [{ node: start, peek: 0 }];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = adjacency.get(frame.node) ?? [];
      if (frame.peek < neighbors.length) {
        const next = neighbors[frame.peek]!;
        frame.peek += 1;
        const c = color.get(next);
        if (c === GRAY) {
          fail(`${tag} hard-prerequisite CYCLE detected at ${next} → ${frame.node}`);
          color.set(next, BLACK);
        } else if (c === WHITE) {
          color.set(next, GRAY);
          stack.push({ node: next, peek: 0 });
        }
      } else {
        color.set(frame.node, BLACK);
        stack.pop();
      }
    }
  }

  /* 4. Co-requisite + CBL members exist (already covered by find()); verify
        every co-requisite edge is symmetric enough to be meaningful. */
  for (const def of repository.all()) {
    for (const co of def.requisites.co) {
      const coDef = repository.find(co);
      if (coDef && !coDef.requisites.co.some((c) => repository.matches(c, def.code))) {
        notes.push(`${tag} co-requisite ${def.code} → ${coDef.code} is declared one-way`);
      }
    }
  }

  /* 5. Flowchart quota audit. */
  validateFlowchartQuotas(tag, repository, flowchart);
}

function validateFlowchartQuotas(
  tag: string,
  repository: { find(code: string): CourseDefinition | undefined },
  flowchart: FlowchartFile,
): void {
  let academic = 0;
  let nonAcademic = 0;
  const seenAttempts = new Set<string>();
  const orders = new Set<number>();

  for (const term of flowchart.terms) {
    if (orders.has(term.order)) fail(`${tag} duplicate term order ${term.order}`);
    orders.add(term.order);
    for (const ref of term.courses) {
      const def = repository.find(ref.code);
      if (!def) {
        fail(`${tag} flowchart row "${ref.code}" (term ${term.termId}) not found in any catalog`);
        continue;
      }
      const key = def.code.toUpperCase();
      if (seenAttempts.has(key)) fail(`${tag} course ${def.code} prescribed twice in flowchart`);
      seenAttempts.add(key);
      if (def.isAcademic) academic += def.units;
      else nonAcademic += def.units;
    }
  }

  if (academic !== flowchart.requiredAcademicUnits) {
    fail(`${tag} academic unit audit: prescribed ${academic} ≠ required ${flowchart.requiredAcademicUnits}`);
  }
  if (nonAcademic !== flowchart.requiredNonAcademicUnits) {
    fail(`${tag} non-academic unit audit: prescribed ${nonAcademic} ≠ required ${flowchart.requiredNonAcademicUnits}`);
  }
  notes.push(`${tag} quota audit: ${academic} academic + ${nonAcademic} non-academic units ✓`);
}

/* --------------------------------------------------------------------------- */

if (errors.length > 0) {
  console.error(`\n✖ Registry validation FAILED (${errors.length} error(s)):\n`);
  for (const e of errors) console.error(`  • ${e}`);
  process.exit(1);
}
console.log(`✔ Registry validation passed.`);
for (const n of notes) console.log(`  ✓ ${n}`);
