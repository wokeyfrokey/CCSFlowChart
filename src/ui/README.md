# src/ui/ — Presentational Layer

React components ONLY: no GPA math, no business constants — everything
flows from `src/controllers` via `PlanProvider` context (`usePlan()`).

Key pieces:

- `PlanProvider.tsx` — single store: plan + setup + derived
  `report / layout / lockMap / metrics`, persistence auto-save, and all
  mutation actions including the Milestone 4 predictor API (`setMode`,
  `setPrediction`, `applyScenario`, `applyPredictions`, `clearPredictions`,
  `promotePredictedToActual`).
- `SmartAdvisorHud.tsx` — persistent "God UI" command bar + solver drawer.
- `JourneyTabs.tsx` — animated tabs, 4×3 matrix with SVG requisite overlay,
  term standing cards.
- `CourseCard.tsx` / `RetakeModal.tsx` — mode-aware grade rows; hard truths
  require an explicit unlock, untaken rows show dashed prediction styling
  with delta badges.
- `CourseTokenBuilder.tsx`, `SetupVariablesStrip.tsx`,
  `TemplateSyncModal.tsx`, `HeaderBar.tsx`, `planPersistence.ts`,
  `presenters.ts`, `motionTokens.ts`.

Styling contract: dual-serif tokens + CSS status vars (see root README).
Every motion primitive honors `prefers-reduced-motion`.

Tests live in `src/ui/__tests__/` (RTL, jsdom via `vitest.config.ts`).
