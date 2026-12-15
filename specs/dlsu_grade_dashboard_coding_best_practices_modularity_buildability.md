# DLSU Grade Dashboard — Coding Best Practices, Modularity & Buildability

> **Purpose:** Engineering standards for your team and future junior maintainers. Following these rules guarantees that **UI changes never break DLSU GPA math**, **new college packs never break TypeScript compilation**, and **every build compiles cleanly** (`tsc --noEmit && vite build`) in CI/CD.

---

## 1. Architectural Golden Rules (Strict Dependency Boundaries)

To keep the codebase modular across years of student maintainers, enforce a **strict one-way dependency graph**. Lower layers may **never** import from higher layers:

```
[1. Registry JSON / CSV]  (public/registry/*)
          │
          ▼
[2. Domain Models & Constants]  (src/types/, src/models/)   <-- Zero React, Zero DOM
          │
          ▼
[3. Pure Engines & Controllers] (src/engine/, src/controllers/, src/parser/, src/graph/)
          │
          ▼
[4. State Store / Adapters]     (src/store/)                <-- Connects Engines to React
          │
          ▼
[5. Views & UI Components]      (src/views/, src/components/) <-- Pure rendering + callbacks
```

### Forbidden Imports (Enforce via ESLint `no-restricted-imports`)
* ❌ `src/engine/*` importing from `react` or `src/components/*` (The **Supreme Grade Computer** must be 100% pure TypeScript so you can run Vitest unit tests in 50ms without mounting a browser).
* ❌ `src/views/*` or `src/components/*` performing raw GPA math (`.reduce(...)`), rounding (`Math.round`), or hardcoded course checks (`code === 'NSTP-01'`).
* ❌ Hardcoding DLSU course arrays inside `.ts` files—always load from `public/registry/` via `CatalogRepository`.

---

## 2. TypeScript Strictness & Domain Modeling Best Practices

Enable `"strict": true` and `"noUncheckedIndexedAccess": true` in `tsconfig.json`. In an academic calculator, silent `undefined` values or string/number mix-ups cause subtle GPA bugs.

### 2.1 Discriminated Unions Over Loose Strings
Never represent a grade or course status as a plain `string`. Use discriminated unions so TypeScript forces exhaustive `switch` checks:

```typescript
// ✅ GOOD: Impossible states are unrepresentable
export type AcademicNumericGrade = 4.0 | 3.5 | 3.0 | 2.5 | 2.0 | 1.5 | 1.0 | 0.0;
export type SpecialGradeMark = '9.9' | 'PASS' | 'FAIL' | 'DROPPED' | 'PENDING';
export type GradeValue = AcademicNumericGrade | SpecialGradeMark;

// Exhaustive helper ensures every grade variant is handled at compile time
export function assertNever(x: never): never {
  throw new Error(`Unhandled DLSU grade variant: ${String(x)}`);
}
```

### 2.2 Separate `attemptId` from `courseCode`
* **Rule:** Never use `course.code` (e.g., `"CBPROG1"`) as a React `key` or database primary key.
* **Why:** Under DLSU Handbook Sec. 10.17.3, a student who fails `CBPROG1` (`0.0`) in Term 1 and retakes it (`3.0`) in Term 2 has **two distinct records** for the same `courseCode`. Always key rows by a unique `attemptId` (`crypto.randomUUID()`), and group by `courseCode` only inside the retention/prerequisite engine.

### 2.3 Branded / Explicit Units Semantics
Always pair `units: number` with `isAcademic: boolean` (or a `CreditSpec` object) so non-academic courses like `NSTP-01 (3)` and `LCLSONE (1)` are never accidentally added to the GPA denominator.

---

## 3. Component Modularity & React Best Practices

### 3.1 The "3-Part Component Split"
Keep every UI feature split into three small, single-responsibility files:
1. **Container / Page (`src/views/JourneyPlannerPage.tsx`):** Subscribes to the store, runs memoized controllers, and passes clean props down.
2. **Presentational Sub-Components (`src/components/TermColumn.tsx`, `CourseCard.tsx`):** Pure, stateless components wrapped in `React.memo` where appropriate.
3. **Custom Hooks (`src/hooks/usePrerequisiteTrace.ts`, `useSvgConnectors.ts`):** Encapsulates DOM measurements (`ResizeObserver`, `getBoundingClientRect`) and hover state outside JSX.

### 3.2 Performance Rules for the 12-Term Matrix & SVG Graph
A 4-year flowchart renders **60–75 course cards** plus **40+ SVG Bezier curves** simultaneously:
* **Memoize the Supreme Grade Computer:** Wrap `computeSupremeGrades(terms, policy)` in `useMemo` keyed only on `[terms, activePolicy, activeCollegeConfig]`. Hovering a card or toggling Dark Mode must **never** re-run GPA calculations.
* **Use `ResizeObserver` instead of `window.resize`:** Attach a `ResizeObserver` to the flowchart container so SVG prerequisite arrows automatically realign when a user adds a subject, expands a Minor track, or collapses a sidebar.
* **Animate via GPU Properties Only:** In Framer Motion, animate `transform` (`x`, `y`, `scale`) and `opacity`. Avoid animating `width`, `height`, or `top/left` on course cards, which triggers expensive layout reflows across all 12 columns.

---

## 4. Buildability, CI/CD & Repository Hygiene

To guarantee that your juniors can clone the repo next year and build it on the first try without dependency rot or broken JSON registries:

### 4.1 Lockfile & Node Version Pinning
* Commit `package-lock.json` (or `pnpm-lock.yaml`) to Git—**never** `.gitignore` the lockfile.
* Add an `.nvmrc` (e.g., `20.18.0`) and `"engines": { "node": ">=20.0.0" }` in `package.json`.
* Use **relative paths** (`./registry/...` or `import.meta.env.BASE_URL`) when fetching files from `public/registry/` so the app builds and deploys cleanly both at root domains (Vercel) and subpath URLs (GitHub Pages `/dlsu-flowchart/`).

### 4.2 Pre-Build Registry & Type Gate (`package.json`)
Wire the registry validator directly into the `build` script so a broken JSON file in `public/registry/` fails the build immediately with a clear error message:

```json
{
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src scripts --max-warnings=0",
    "test": "vitest run",
    "validate:registry": "tsx scripts/validateRegistry.ts",
    "build": "npm run validate:registry && npm run typecheck && vite build"
  }
}
```

### 4.3 Mandatory Unit Test Suite (`src/engine/__tests__/dlsuRules.test.ts`)
Before handing over the repository, lock in **automated unit tests** for every tricky DLSU Student Handbook rule so future edits cannot silently break calculations:
1. **4-to-3 Decimal Rounding (Sec. 10.6):** Verify `3.39946` $\rightarrow$ `3.3995` $\rightarrow$ `3.400` (First Honors), whereas `3.39944` $\rightarrow$ `3.3994` $\rightarrow$ `3.399` (Second Honors).
2. **Retake CGPA vs. Retention Cap (Sec. 10.17.3):** Verify failing a 3u course (`0.0`) and retaking it for `2.5` removes the 3 units from the 27-unit CCS failure cap, while **both** `0.0` (3u) and `2.5` (3u) remain in the CGPA calculation.
3. **30% Remaining Units Safety Net (Sec. 10.17.5):** Verify a BSCS student (181u) with $\ge 27$ failed units is flagged ineligible when $> 54.3$ academic units remain, and eligible when $\le 54.3$ units remain.
4. **Non-Academic & Academic Pass/Fail Rules (Sec. 10.5 & 11.5):**
   * `NSTP-01 (3)` `PASS`/`FAIL` is excluded from TGPA/CGPA, but `FAIL` disqualifies Dean's List and Latin Honors.
   * Academic `PASS`/`FAIL` course units are excluded from TGPA denominator, **but counted** toward the 12-unit Dean's List load requirement.
5. **Lecture + Lab Co-Requisite Lock (Sec. 10.10.5):** Passing `CBEMC-1` while failing `LBYCBC1` keeps `CBEMC-2` locked.
6. **Deferred `9.9` Expiration (Sec. 10.3.1):** Verify `9.9` is allowed on `THS-CB1` / `PRCCSCI` and flagged if unresolved after 1 term.

---

## 5. Pull Request & Junior Maintainer Checklist

Include this checklist in `.github/pull_request_template.md`:

- [ ] **Zero Hardcoded Data:** Any new courses, prefixes, or degree quotas were added to `public/registry/`, not hardcoded in `src/`.
- [ ] **Handbook Compliance:** All GPA/Honors/Retention logic lives in `src/engine/` and references `handbook_2021_2025.json`.
- [ ] **Theme Parity:** New UI elements use CSS custom properties (`--bg-surface`, `--brand-primary`, `--text-primary`) and were verified in both **Light Mode** and **Dark Mode**.
- [ ] **Serif Hierarchy:** Headers use `font-header` (`Fraunces`) and all numbers/GPAs/course codes use `font-data` (`Source Serif 4` with `tabular-nums`).
- [ ] **Build Gate Passes:** `npm run build` (`validate:registry` + `typecheck` + `vite build`) and `npm test` pass with zero warnings.