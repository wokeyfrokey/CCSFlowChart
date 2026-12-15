# src/controllers/ — Controller Layer (framework-free)

Stateful orchestration between Model (`src/models`, `src/engine`) and View
(`src/ui`). Delivered modules:

- `courseBuilderController.ts` — Tier-1/Tier-2 catalog cascades
  (prefix → stem → suffix), draft assembly, and the pure plan reducers
  (add/remove/update course, retake, add/remove term, LOA).
- `courseUnitResolver.ts` — auto unit resolution per Part 2 spec:
  parenthesized `( )` non-academic detection, grade-option sets per
  `GradingType`.
- `planMetrics.ts` — `computeDashboardMetrics()` (CGPA strip, unit meters,
  CCS failure-cap telemetry, honors pills, per-term standing) and
  `summarizePlanPreview()` for the importer preview.
- `planFactory.ts` — `createDefaultSetup`, `buildPlanFromFlowchart`,
  `createSamplePlan`, `createBlankPlan` (all sample rows start `PENDING`).
- `smartAdvisorController.ts` — Milestone 4 Smart Advisor: dual-layer
  `computeDualStanding` (ACTUAL vs PREDICTOR snapshots), severity presets
  (`BEST_CASE` / `AVERAGE` / `WORST_CASE`), the discrete 0.5-step
  `solveForTargetCGPA` honors solver with Handbook advisories, and the
  prediction lifecycle (`setPrediction`, `applyPredictions`,
  `clearPredictions`, `promotePredictedToActual`).

**Cardinal invariant:** nothing here may mutate a course row with
`isHardTruth: true` except the explicit `promotePredictedToActual` and
manual grade-correction reducers.

**Rule:** controllers import from `src/models`, `src/engine`, `src/types`,
`src/constants`, `src/parser` ONLY. Never from `src/ui` or any framework.
