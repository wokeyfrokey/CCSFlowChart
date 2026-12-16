# DLSU Flowchart Grade Calculator & Academic Standing Dashboard

A data-driven MVC dashboard for DLSU students: paste or build a program
flowchart, record real MLS grades, and stress-test the road to graduation
with a canvas-style what-if grade predictor — all computed strictly against
the *DLSU Student Handbook (2021–2025)* and the CCS BSCS ID-124 flowchart.

No backend. Everything runs in the browser and persists to `localStorage`
(key `dlsu-flowchart-dashboard-plan-v1`, versioned envelope + JSON backup
export/import).

## Quick start

```bash
npm install
npm run dev            # local dashboard
npm run validate:registry   # audit every curriculum pack (unit quotas, refs)
npm test               # Vitest (engine, controllers, parser, RTL UI)
npm run typecheck && npm run lint && npm run build
```

## Architecture (MVC, enforced by `scripts/checkBoundaries.ts`)

```text
src/
├── constants/dlsuConstants.ts   # Handbook scale, honors presets, caps (fallbacks)
├── types/                       # Shared contracts (curriculum, registry, predictor)
├── models/      (Pure data)     # CatalogRepository + RegistryLoader (public/registry/**)
├── engine/      (Pure math)     # Supreme Grade Computer, graph engine, unit resolver
├── controllers/ (Pure state)    # Course builder reducers, plan metrics,
│                                #   plan factory, Smart Advisor predictor/solver
├── parser/                      # Google Sheets CSV & Docs Markdown importers
└── ui/          (React only)    # Presentational components; zero GPA math in JSX
```

- **Framework-free layers**: `engine/`, `models/`, `controllers/`, `parser/`
  must never import React/Framer/Lucide. The lint gate fails the build if they do.
- **Hard-Truth Immutability (cardinal rule)**: any `CourseEntry` with
  `isHardTruth: true` is official transcript data. Prediction Mode, scenario
  presets and the honors solver may only write `predictedGrade` overlays on
  rows where `isHardTruth === false`. `promotePredictedToActual()` is the
  single sanctioned path that converts an overlay into a locked hard truth.

## The Smart Advisor "God UI" HUD

Persistent bottom command bar (`src/ui/SmartAdvisorHud.tsx`) available on
every tab:

- **Actual ⇄ Prediction** dual-layer snapshots (`computeDualStanding`).
- **Best / Average / Worst** severity presets (`applyScenario`) applied only
  to untaken courses; Average snaps your historical CGPA onto the 0.5 grid.
- **Honors solver** (`solveForTargetCGPA`): pick Summa 3.800 / Magna 3.600 /
  Cum Laude 3.400 / Honorable Mention 3.200 (or a custom CGPA) and get a
  concrete discrete 0.5-step grade plan — never impossible continuous
  numbers — plus Handbook advisories (Sec. 10.6 ceilings, Sec. 12.4.4
  failure disqualifier, Dean's 2.0 floor traps, 27-unit cap proximity).

## Adding a college or flowchart (no engine edits)

Configuration over code — drop files under `public/registry/` and register them:

1. `public/registry/colleges/<code>/courses.json` — catalog units/titles/requisites.
2. `public/registry/colleges/<code>/flowcharts/*.json` — term-prescribed plan.
3. Register the college in `public/registry/manifest.json`.
4. Shared taxonomy lives in `public/registry/taxonomy/prefix_grammar.json`
   (prefix → stem → suffix cascades, default units, grading type).
5. Verify: `npm run validate:registry` (quotas, dangling course refs, term
   ordering) then `npm test`.

Policy thresholds (grade scale, caps, honors cuts) live in
`public/registry/policies/handbook_*.json`; `src/constants/dlsuConstants.ts`
only holds the stable fallbacks and label presets.

## Testing conventions

- Test config lives in **`vitest.config.ts`** (not `vite.config.ts`);
  jsdom is global, `src/test/setup.ts` stubs `matchMedia`/`ResizeObserver`.
- `@testing-library/jest-dom` is deliberately **not** installed (peer-conflicts
  with Vitest 4) — write plain `expect` assertions.
- UI tests use `data-testid` hooks and the shared `loadTestRegistry()` fixture
  (`src/models/__tests__/registryFixture.ts`).
- Tailwind tokens: `canvas surface elevated subtle strong brand brand-hover
  brand-secondary brand-tint brand-tintText ink ink-secondary ink-muted`.
  Status colors use CSS vars, e.g. `border-[var(--status-fail-border)]`.

## Deploying to Cloudflare (Stateless Workers Static Assets)

The app is **100% static** — no server code, SSR, KV or D1. Cloudflare
serves the hashed `dist/` bundle straight from its edge CDN via **Workers
Static Assets**; every byte of user state lives in browser `localStorage`,
with explicit JSON / Sheets CSV / Docs Markdown export & import as the only
sync mechanism. `public/_headers` ships the edge policy (supported on Workers
Static Assets); SPA routing is handled by `not_found_handling` in
`wrangler.toml` — there is deliberately **no** `_redirects` file: a Pages-style
catch-all loops against Workers html_handling (deploy API error 100324).

`wrangler` is pinned as a devDependency, so CI and local deploys always use
the same version.

**Option A — CLI (fastest):**

```bash
npx wrangler login       # one-time interactive auth
npm run deploy           # = validate:registry + typecheck + vite build
                         #   + npx wrangler deploy
```

**Option B — Git integration (recommended for the team):**
connect the repo to the Cloudflare *Workers* project (Build settings):

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Node version | from `.nvmrc` (24.x) |

The deploy target is defined entirely by `wrangler.toml`
(`[assets] directory = "./dist"` + `not_found_handling =
"single-page-application"`). Do **not** put build output settings anywhere
else — and never mix a Pages key (`pages_build_output_dir`) into this file:
`wrangler deploy` is the Workers verb and rejects it.

Because `npm run build` chains `validate:registry` and `tsc -b`, **any
broken curriculum PR fails the build and is never published**.

Edge policies ship from the repo itself (supported on Workers Static
Assets):

- SPA fallback: `not_found_handling = "single-page-application"` in
  `wrangler.toml` (this replaces the old Pages `_redirects` catch-all, which
  Workers rejects as an infinite loop).
- `public/_headers` — security headers on everything (`nosniff`,
  `X-Frame-Options: DENY`, strict referrer policy); hashed `/assets/*`
  cached **immutable for 1 year**; `/registry/**` revalidated every
  **5 minutes** so junior-maintainer curriculum updates propagate fast;
  `index.html` always revalidated.

All registry fetches resolve through `import.meta.env.BASE_URL` (`base: './'`),
so custom domains, project pages *and* branch-preview subpaths work without
config changes. Production build is split into cache-friendly vendor chunks
(`vendor-react` / `vendor-motion` / `vendor-lucide`), each well under 500 kB.

## Typography & theming

Dual-serif contract: **Fraunces** (headers) + **Source Serif 4** (data, with
`tabular-nums`). Light/dark via CSS variables in `src/index.css`; every
Framer Motion transition honors `prefers-reduced-motion`.
