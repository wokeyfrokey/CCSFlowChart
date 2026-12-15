# DLSU Grade Dashboard — Project Milestones & Roadmap

> **Overview:** This roadmap breaks the **DLSU Flowchart Grade Calculator & Academic Standing Dashboard** into **8 incremental, testable milestones**. Each milestone maps directly to our MVC architecture, DLSU Student Handbook (2021–2025) rules, and Junior Maintainer handover goals, with clear **Deliverables** and **Definition of Done (DoD)** checklists.

---

## Milestone 0: Project Scaffolding, Toolchain & Theme Foundation
**Goal:** Establish a rock-solid, strictly typed Vite + React + TypeScript workspace with the Dark Cyan-Green Light/Dark theme and Dual-Serif typography wired up from day one.

### Deliverables
- [ ] Initialize `vite` (`react-ts`) project with `.nvmrc` (Node `>= 20.18.0`) and committed lockfile.
- [ ] Configure `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `@/*` path aliases).
- [ ] Install core dependencies: `zustand`, `framer-motion`, `lucide-react`, `papaparse`, `zod`, `vitest`, `tsx`.
- [ ] Configure Tailwind CSS + `src/styles/theme.css` with **Dark Cyan-Green** Light Mode (`#064E40` / `#F4F7F6`) and Dark Mode (`#0A5C4C` / `#071311`) CSS custom properties.
- [ ] Load **Fraunces** (headers) and **Source Serif 4** (data/numbers/course codes with `tabular-nums lining-nums`).
- [ ] Set up `ESLint` import boundary rules (preventing `src/engine/*` from importing React) and `Prettier`.

### Definition of Done (DoD)
- `npm run dev`, `npm run typecheck`, `npm run lint`, and `npm run build` all pass with zero warnings.
- Light/Dark mode toggle switches `--bg-canvas` and `--bg-surface` cleanly without layout flicker.

---

## Milestone 1: Modular Registry & Data-Driven Model Layer
**Goal:** Separate all university data from TypeScript code using the plug-and-play `public/registry/` architecture.

### Deliverables
- [ ] Create `public/registry/manifest.json` and `public/registry/policies/handbook_2021_2025.json`.
- [ ] Create `public/registry/shared/lasallian_core.json` (LCC, LCLS, NSTP, SAS, LASARE, PE) and `prefix_grammar.json`.
- [ ] Create the first College Pack: `public/registry/colleges/CCS/` (`college.config.json`, `catalog_ccs.json`, `flowcharts/bscs_st_id124.json`).
- [ ] Implement `src/models/RegistryLoader.ts` with **Zod** runtime schema validation.
- [ ] Implement `src/models/CatalogRepository.ts` with $O(1)$ lookup maps (`byCode`, `byPrefix`, `byPrefixAndStem`).
- [ ] Build CLI validator `scripts/validateRegistry.ts` (`npm run validate:registry`) checking Zod schemas, dangling prereqs, DAG cycles, and `181(9)` unit quotas.

### Definition of Done (DoD)
- Zero hardcoded course codes exist inside `src/`.
- `npm run validate:registry` passes on the CCS pack and fails with a clear message when tested with an intentional typo.

---

## Milestone 2: DLSU Business Logic & Supreme Grade Computer
**Goal:** Implement the 100% pure TypeScript calculation engine compliant with the DLSU Student Handbook (2021–2025).

### Deliverables
- [ ] Implement `roundDLSUGPA()` (Sec. 10.6: 4-decimal intermediate $\rightarrow$ 3-decimal final rounding).
- [ ] Implement `src/engine/supremeGradeComputer.ts`:
  - Per-term **TGPA** and cumulative **CGPA** (excluding non-academic `(3)`/`(0)` courses, preserving failed attempts in CGPA).
  - **CCS 27-Unit Failure Cap** & **2.5+ Retake Redemption** (Sec. 10.17.3) + **30% Remaining Units Safety Net** (Sec. 10.17.5).
  - **Lecture + Lab Co-Requisite** unlock logic (Sec. 10.10.5) & **9.9 Deferred** 1-term expiry warning (Sec. 10.3.1).
  - **Honors Evaluators** (Sec. 11 & 12): Dean's First/Second Honors (including Sec. 11.5 academic P/F load rule), University Honors (Term 6+), Jose Rizal Honor Society streak, and Latin Honors (zero-failure constraint).
- [ ] Write comprehensive Vitest unit tests in `src/engine/__tests__/dlsuRules.test.ts` covering all edge cases.

### Definition of Done (DoD)
- `npm run test` passes 100% of Handbook edge-case tests (including `3.39946 -> 3.400`, retake forgiveness vs. CGPA retention, and non-academic `FAIL` disqualifiers).

---

## Milestone 3: MVC Course Builder & Google Sheets / Docs Parser
**Goal:** Enable both effortless manual subject entry via cascading tokens and bulk curriculum imports from Google Sheets/Docs.

### Deliverables
- [ ] Implement `src/controllers/courseBuilderController.ts`:
  - Cascading dropdown queries: `College -> Degree -> Academic Plan` and `Prefix -> Stem -> Suffix`.
  - Priority prefix ordering based on the selected Academic Plan.
- [ ] Implement `src/controllers/courseUnitResolver.ts` to auto-resolve units, `isAcademic` flags, category badges (`MAJOR_CORE`, `MINOR_ELECTIVE`, `LASALLIAN_CORE`, `LABORATORY`, `NON_ACADEMIC`), and allowed grade scales.
- [ ] Implement `src/parser/templateParser.ts` using **PapaParse** (Google Sheets CSV) and a Markdown/Table tokenizer (Google Docs `## Term` tables + `h:/s:/co:` requisite shorthand).
- [ ] Build `scripts/ingestDLSUCatalog.ts` (`npm run ingest:csv`) with `tokenizeDLSUCode()` for bulk-feeding official DLSU course repositories.
- [ ] Add 1-click "Copy Blank Sheet/Doc Template" and JSON/CSV Export in `src/parser/templates.ts`.

### Definition of Done (DoD)
- Pasting a standardized Google Docs table or uploading a CSV cleanly generates `TermTab[]` with parenthesized units `(3)`/`(0)` automatically marked non-academic.
- Selecting `CB` in the Course Builder only surfaces valid `CB` stems/suffixes from `CatalogRepository`.

---

## Milestone 4: 4-Year × 3-Term Journey UI & Term Tabs
**Goal:** Build the singular interactive Journey workspace with Zustand persistence and Framer Motion micro-interactions.

### Deliverables
- [ ] Implement `src/store/usePlanStore.ts` (Zustand + `localStorage` persistence, unique `attemptId` per row for retake support).
- [ ] Build **Tier 1 Header:** Cascading College / Degree / Academic Plan / ID Batch selectors, Import/Export buttons, and Light/Dark theme toggle.
- [ ] Build **Tier 2 Setup Variables & Total Units Tab Strip:** Switchable tabs (`Total Units & Quotas`, `Course Code Builder`, `Honors & Retention`, `Templates & Import`) with Framer Motion `layoutId` gliding pill.
- [ ] Build **Tier 3 4-Year × 3-Term Journey Matrix:**
  - Macro 12-Term horizontal board + Focused Single-Term Tab editor view.
  - Inline grade dropdowns on course cards, rolling `AnimatedStatNumber` TGPA/CGPA readouts, and retake/inspector modal.

### Definition of Done (DoD)
- Updating any course grade updates its card honor points, Term TGPA, Dean's List badge, and global CGPA instantaneously with zero page reload.
- All user edits persist across browser refreshes via `localStorage`.

---

## Milestone 5: Interactive DAG Flowchart & Graph Cleanup
**Goal:** Render clean, readable prerequisite arrows across the 12-term grid without "spaghetti" line crossings.

### Deliverables
- [ ] Implement `src/graph/graphCleanup.ts`:
  - **3-Color DFS Cycle Detection** (flags accidental circular prereqs from custom imports).
  - **Transitive Reduction** (hides redundant long-jump edges while preserving reachability).
  - **Barycenter Row Ordering** (sorts courses vertically per term to minimize edge crossings).
- [ ] Implement `src/graph/bezierRouting.ts` and `useSvgConnectors.ts` using `ResizeObserver` for responsive SVG cubic Bezier overlays.
- [ ] Add hover/focus **Prerequisite Chain Illumination**: upstream prerequisites glow amber, downstream unlocked courses glow cyan-emerald, and unrelated cards dim to `opacity: 0.28`.

### Definition of Done (DoD)
- Resizing the window, toggling the 12-unit Minor, or adding a new course realigns all SVG arrows cleanly with zero visual drift.

---

## Milestone 6: Smart Controller, Predictor Mode & "God UI" HUD
**Goal:** Deliver the Canvas-style "What-If" Grade Predictor and persistent Smart Advisor that protects past Hard Truths.

### Deliverables
- [ ] Upgrade course state to dual-layer (`actualGrade` + `isHardTruth` vs. `predictedGrade` + `predictionSource`).
- [ ] Implement `src/controllers/smartGradeController.ts`:
  - **Actual Mode** (grays out untaken courses) vs. **Predictor Mode** (interactive sandbox with locked past Hard Truths).
  - **Discrete `0.5`-Step Target Allocator** (calculates exact future `3.5`/`3.0` distributions needed to hit a target CGPA).
  - **3 Severity Engines:** `BEST_CASE` (4.0 ceiling), `AVERAGE` (historical/balanced path), and `WORST_CASE` (survival floor & retention stress test).
- [ ] Build the persistent **"God UI" HUD** docked across every tab, showing Actual vs. Projected CGPA diffs, scenario switcher, target selector, and 1-click "Apply Advisor Plan" / "Reset Predictions".

### Definition of Done (DoD)
- Smart Controller **never** mutates `actualGrade` on any `isHardTruth: true` course.
- Switching back to Actual Mode immediately restores the student's true transcript state.

---

## Milestone 7: QA, Junior Maintainer Handover & Deployment
**Goal:** Polish accessibility, lock in CI/CD guardrails, and package the repository for seamless handover to next year's batch.

### Deliverables
- [ ] Full Light Mode & Dark Mode contrast audit (WCAG AA) across all status badges (Pass, Fail, Deferred `9.9`, Dean's List Gold).
- [ ] Add `CONTRIBUTING.md` with Junior Maintainer SOPs (Playbooks A, B, C from Part 4) and `.github/pull_request_template.md`.
- [ ] Configure `.github/workflows/ci.yml` running `validate:registry`, `typecheck`, `lint`, `test`, and `build` on every PR.
- [ ] Deploy production build to **Vercel** (or **GitHub Pages** using `base: './'`).

### Definition of Done (DoD)
- A junior maintainer can clone the repo, run `npm ci && npm run build`, add a mock `ID 125` flowchart JSON, pass `npm run validate:registry`, and see it live without editing any `.ts`/`.tsx` files.