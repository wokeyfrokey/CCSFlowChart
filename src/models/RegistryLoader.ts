/**
 * ============================================================================
 * REGISTRY LOADER (src/models/RegistryLoader.ts) — Model layer
 * ----------------------------------------------------------------------------
 * Fetches + Zod-validates every registry document for one (college, program,
 * plan, idBatch) selection and hydrates a CatalogRepository + policy bundle.
 * Used at runtime by controllers (fetch over /registry/*.json) and in tests /
 * validateRegistry.ts via `loadRegistryFromJson` (pure, no network).
 * ============================================================================
 */

import type {
  CollegeConfig,
  CourseDefinition,
  FlowchartFile,
  HandbookPolicy,
  PrefixGrammar,
  RegistryManifest,
} from '../types/registry';
import { CatalogRepository } from './CatalogRepository';
import {
  catalogFileSchema,
  collegeConfigSchema,
  flowchartFileSchema,
  handbookPolicySchema,
  prefixGrammarSchema,
  registryManifestSchema,
} from './registrySchemas';

export interface HydratedRegistry {
  manifest: RegistryManifest;
  policy: HandbookPolicy;
  grammar: PrefixGrammar;
  college: CollegeConfig;
  flowchart: FlowchartFile;
  repository: CatalogRepository;
}

/** Validate raw JSON values (unknown) into a hydrated registry. Pure — shared
 *  by the browser loader and the node-side validator script. */
export function hydrateRegistry(raw: {
  manifest: unknown;
  policy: unknown;
  grammar: unknown;
  college: unknown;
  flowchart: unknown;
  catalogs: readonly unknown[];
}): HydratedRegistry {
  const manifest = registryManifestSchema.parse(raw.manifest);
  const policy = handbookPolicySchema.parse(raw.policy);
  const grammar = prefixGrammarSchema.parse(raw.grammar);
  const college = collegeConfigSchema.parse(raw.college);
  const flowchart = flowchartFileSchema.parse(raw.flowchart);

  const courses = raw.catalogs.flatMap((c) => catalogFileSchema.parse(c).courses);
  const repository = new CatalogRepository(courses, grammar, {
    manifest,
    policy,
    colleges: [college],
    flowcharts: [flowchart],
  });
  return { manifest, policy, grammar, college, flowchart, repository };
}

/**
 * Resolve registry assets against the DEPLOY BASE, never a hardcoded root
 * '/'. Vite injects `import.meta.env.BASE_URL` at build time ('./' for this
 * project), so preview URLs, GitHub Pages subpaths and Cloudflare custom
 * domains all resolve `registry/**` next to the deployed index.html.
 *
 * Anchoring rules:
 *  - absolute BASE_URL ('/subpath/') → resolved against the origin,
 *  - relative BASE_URL ('./')        → resolved against the document's
 *    directory, so Pages preview URLs & custom domains work identically.
 */
function registryUrl(path: string): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const raw = env?.BASE_URL ?? './';
  // Access browser globals through globalThis so this model-layer file also
  // compiles under the DOM-free node tsconfig used by scripts/ tests.
  const host = globalThis as unknown as {
    window?: { location?: { origin?: string } };
    document?: { baseURI?: string };
  };
  const origin = host.window?.location?.origin ?? 'http://localhost';
  const documentBase = host.document?.baseURI ?? `${origin}/`;
  const base = raw.startsWith('/')
    ? new URL(raw, origin)
    : new URL(raw, new URL('.', documentBase));
  return new URL(`registry/${path.replace(/^\/+/, '')}`, base).href;
}

function friendlyFetchError(path: string, cause: unknown): Error {
  if (cause instanceof TypeError) {
    // fetch() network failure — offline, DNS, or aborted edge deploy.
    return new Error(
      `Could not reach the curriculum pack "${path}" — you appear to be ` +
        `offline or the registry folder was not deployed. Check your ` +
        `connection and retry.`,
      { cause },
    );
  }
  return new Error(`Failed to read "${path}": ${String(cause)}`, { cause });
}

async function fetchJson(path: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(registryUrl(path), { cache: 'default' });
  } catch (err) {
    throw friendlyFetchError(path, err);
  }
  if (res.status === 404) {
    throw new Error(
      `Curriculum pack "${path}" is missing from this deployment (404). ` +
        `If a junior just edited public/registry/, the deployment may ` +
        `still be building — or the manifest references a stale file.`,
    );
  }
  if (!res.ok) {
    throw new Error(`Registry fetch failed (${res.status}) for "${path}"`);
  }
  // On Workers Static Assets a missing file is answered by the SPA fallback
  // (200 + index.html), never a 404 — so sniff the content type to give the
  // accurate "missing pack" message instead of "invalid JSON".
  const ctype = res.headers.get('content-type') ?? '';
  if (ctype && !ctype.includes('json')) {
    throw new Error(
      `Curriculum pack "${path}" is missing from this deployment — the ` +
        `server answered with ${ctype || 'a non-JSON type'} (SPA fallback ` +
        `served index.html). If a junior just edited public/registry/, the ` +
        `deployment may still be building — or the manifest references a ` +
        `stale file.`,
    );
  }
  try {
    return (await res.json()) as unknown;
  } catch (err) {
    throw new Error(
      `"${path}" is served but is not valid JSON — fix the file content. ` +
        `(Registry files must be plain .json documents.)`,
      { cause: err },
    );
  }
}

/** Browser-side loader: manifest → policy → grammar → college → catalogs →
 *  flowchart, all Zod-guarded. Controllers never touch fetch() themselves. */
export async function loadRegistry(options: {
  collegeCode: string;
  programCode: string;
  academicPlanCode: string;
  idBatch: string;
}): Promise<HydratedRegistry> {
  const manifest = registryManifestSchema.parse(await fetchJson('manifest.json'));
  const policy = handbookPolicySchema.parse(await fetchJson(manifest.activeHandbookPolicy));
  const grammar = prefixGrammarSchema.parse(await fetchJson(manifest.taxonomyPath));

  const entry = manifest.colleges.find((c) => c.collegeCode === options.collegeCode);
  if (!entry || !entry.enabled) {
    throw new Error(`College not available in registry: ${options.collegeCode}`);
  }
  const college = collegeConfigSchema.parse(await fetchJson(entry.configPath));

  const flowchartRef = college.programs
    .find((p) => p.programCode === options.programCode)
    ?.plans.find((pl) => pl.academicPlanCode === options.academicPlanCode)
    ?.availableFlowcharts.find((f) => f.idBatch === options.idBatch);
  if (!flowchartRef) {
    throw new Error(
      `No flowchart for ${options.collegeCode}/${options.programCode}/` +
        `${options.academicPlanCode} ID ${options.idBatch}`,
    );
  }
  const flowchart = flowchartFileSchema.parse(await fetchJson(flowchartRef.flowchartPath));

  const rawCatalogs: unknown[] = [];
  for (const sharedPath of manifest.sharedCatalogPaths) rawCatalogs.push(await fetchJson(sharedPath));
  for (const catalogPath of entry.catalogPaths) rawCatalogs.push(await fetchJson(catalogPath));

  return hydrateRegistry({
    manifest,
    policy,
    grammar,
    college: college as unknown,
    flowchart: flowchart as unknown,
    catalogs: rawCatalogs,
  });
}

/**
 * Browser-side full repository loader: manifest → policy → grammar → all
 * enabled colleges' configs + catalogs + flowcharts. Used by the data-driven
 * builder/dropdown layer when the user has not picked a single flowchart yet.
 */
export async function loadFullCatalogRepository(options?: {
  collegeCodes?: readonly string[];
}): Promise<CatalogRepository> {
  const manifest = registryManifestSchema.parse(await fetchJson('manifest.json'));
  const policy = handbookPolicySchema.parse(await fetchJson(manifest.activeHandbookPolicy));
  const grammar = prefixGrammarSchema.parse(await fetchJson(manifest.taxonomyPath));

  const requested = options?.collegeCodes
    ? new Set(options.collegeCodes.map((c) => c.toUpperCase()))
    : null;
  const entries = manifest.colleges.filter(
    (c) => c.enabled && (requested === null || requested.has(c.collegeCode.toUpperCase())),
  );

  const sharedCatalogs: CourseDefinition[] = [];
  for (const path of manifest.sharedCatalogPaths) {
    sharedCatalogs.push(...catalogFileSchema.parse(await fetchJson(path)).courses);
  }

  const colleges: CollegeConfig[] = [];
  const flowcharts: FlowchartFile[] = [];
  const courses: CourseDefinition[] = [...sharedCatalogs];

  for (const entry of entries) {
    const college = collegeConfigSchema.parse(await fetchJson(entry.configPath));
    colleges.push(college);
    for (const path of entry.catalogPaths) {
      courses.push(...catalogFileSchema.parse(await fetchJson(path)).courses);
    }
    for (const program of college.programs) {
      for (const plan of program.plans) {
        for (const fc of plan.availableFlowcharts) {
          flowcharts.push(flowchartFileSchema.parse(await fetchJson(fc.flowchartPath)));
        }
      }
    }
  }

  return new CatalogRepository(courses, grammar, {
    manifest,
    policy,
    colleges,
    flowcharts,
  });
}
