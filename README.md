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

## Deploying to Cloudflare Pages (Stateless)

The app is **100% static** — no server runtime, SSR, KV or D1. Cloudflare
just serves the hashed `dist/` bundle from its edge CDN; every byte of user
state lives in browser `localStorage`, with explicit JSON / Sheets CSV /
Docs Markdown export & import as the only sync mechanism.

One-time setup: `npm i -D wrangler` (or `npm install -g wrangler`) and
`npx wrangler login`.

**Option A — CLI (fastest):**

```bash
npm run deploy:pages     # = validate:registry + typecheck + vite build
                         #   + npx wrangler pages deploy dist
```

**Option B — Git integration (recommended for the team):**
in *Cloudflare Pages → (re)create project → Build and deployment settings*:

| Setting | Value |
|---|---|
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | `/` |

Leave **deploy commands empty** — Pages uploads `dist/` itself. Do **not**
set a custom deploy command like `npx wrangler deploy`: that is the
*Workers* verb and ignores Pages config (it fails with "could not detect a
directory containing static files"). If your project uses Build system v2
with a custom deploy command, it must be `npx wrangler pages deploy dist`.

Node version comes from `.nvmrc`. Because `npm run build` chains
`validate:registry` and `tsc -b`, **any broken curriculum PR fails the
Pages build and is never published** — each PR also gets an isolated
preview URL.

Edge policies ship from the repo itself:

- `public/_redirects` — `/* /index.html 200` SPA fallback.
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
