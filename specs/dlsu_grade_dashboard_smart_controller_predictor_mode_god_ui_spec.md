# DLSU Grade Dashboard — Smart Controller, Predictor Mode & "God UI" Spec

> **Architectural Goal:** Build a **Canvas-style "What-If" Grade Predictor** paired with an intelligent **Smart Controller** that lives in a persistent **"God UI"** (accessible across every Term Tab and Flowchart view). It strictly protects past **Hard Truths** while advising and simulating concrete future grades across **Best Case**, **Average**, and **Worst Case** scenarios.

---

## 1. Dual-Mode State Model: Actual Mode vs. Prediction Mode

Never overwrite a student's real transcript when they experiment with "What-If" grades. Maintain a **two-layer grade state** per course attempt so switching between **Actual Mode** and **Prediction Mode** is instant and non-destructive.

### 1.1 Course Attempt State (`src/types/predictor.ts`)

```typescript
export type DashboardMode = 'ACTUAL' | 'PREDICTOR';
export type ScenarioSeverity = 'BEST_CASE' | 'AVERAGE' | 'WORST_CASE';

export interface SmartCourseEntry {
  id: string;
  code: string;
  units: number;
  isAcademic: boolean;
  termOrder: number;

  // 1. HARD TRUTH LAYER (Immutable to Smart Controller advice)
  actualGrade: GradeValue;       // e.g., 3.5, 0.0, 'PASS', or 'PENDING' (not yet taken)
  isHardTruth: boolean;          // true if actualGrade !== 'PENDING' (past completed course)

  // 2. CANVAS-STYLE PREDICTOR LAYER (Sandbox overlay)
  predictedGrade: GradeValue | null; // User manual tweak OR Smart Controller suggestion
  predictionSource: 'NONE' | 'USER_WHAT_IF' | 'SMART_ADVISOR';
}
```

### 1.2 UI Rendering Rules by Mode

| Course State | **Actual Mode** (Reality View) | **Prediction Mode** (Canvas "What-If" Sandbox) |
| :--- | :--- | :--- |
| **Past / Completed (`isHardTruth: true`)** | Full color, crisp border, shows `actualGrade`. | Full color with subtle **Lock icon (`🔒`)**. Smart Controller **never** modifies these. *(User can still toggle a "Manual Override" if simulating a grade petition, clearly badged as `Simulated`.)* |
| **Untaken / Future (`actualGrade === 'PENDING'`)** | **Grayed out / Muted** (`opacity: 0.45`, dashed border, `Untaken` pill). Excluded from Actual CGPA. | **Active & Interactive**. Shows `predictedGrade` with a **cyan-teal dotted ring** (`Predicted`) or **amber sparkle** (`Advisor Target`). Included in Projected CGPA. |

---

## 2. The Smart Controller Engine (`src/controllers/smartGradeController.ts`)

The Smart Controller answers two core questions:
1. **Target Seeking:** *"I want to graduate Cum Laude (`3.400`) / hit First Honors (`3.400`) this term — what exact grades do I need in my remaining subjects?"*
2. **Scenario Stress-Testing:** *"What happens to my CGPA and honors under Best Case, Average, or Worst Case performance?"*

### 2.1 Core Feasibility Equation (Protecting Hard Truths)

Let $\mathcal{H}$ be the set of all **Hard Truth** academic courses (already taken) and $\mathcal{F}$ be the set of all **Future / Untaken** academic courses:

$$H_{\text{actual}} = \sum_{i \in \mathcal{H}} (\text{actualGrade}_i \times \text{units}_i), \qquad U_{\text{actual}} = \sum_{i \in \mathcal{H}} \text{units}_i$$

$$U_{\text{future}} = \sum_{j \in \mathcal{F}} \text{units}_j$$

To achieve a target CGPA $G_{\text{target}}$ (e.g., `3.400` for Cum Laude, `3.600` for Magna, `3.800` for Summa), the **minimum required average** across all remaining future academic units is:

$$G_{\text{req}} = \frac{G_{\text{target}} \times (U_{\text{actual}} + U_{\text{future}}) - H_{\text{actual}}}{U_{\text{future}}}$$

### 2.2 Discrete `0.5`-Step Target Allocator (DLSU Reality Check)

DLSU does **not** give continuous grades like `3.42`. If $G_{\text{req}} = 3.42$, telling a student *"get 3.42 in everything"* is useless. The Smart Controller runs a **Discrete `0.5`-Step Allocator** on $\mathcal{F}$:

1. **Base Floor:** Set every future academic course $j \in \mathcal{F}$ to the nearest `0.5` step below $G_{\text{req}}$:
   $$g_{\text{base}} = \max\left(1.0,\ \frac{\lfloor G_{\text{req}} \times 2 \rfloor}{2}\right)$$
2. **Greedy Step-Up:** While $\text{roundDLSU}\left(\frac{H_{\text{actual}} + \sum_{j \in \mathcal{F}} g_j u_j}{U_{\text{actual}} + U_{\text{future}}}\right) < G_{\text{target}}$:
   * Bump one future course $j$ up by `+0.5` (capped at `4.0`).
   * **Priority heuristic:** Bump **higher-unit courses** (`5u`, `3u`) first if minimizing the *number* of high grades needed, or **major/easier-to-ace courses** depending on the active severity mode.
3. **Output Concrete Advice:**
   * *Example Output:* *"To hit **3.400 (Cum Laude)** from your current **3.285**, you cannot change your past 102 units. Across your remaining 79 units, you need **18 courses at 3.5** and **8 courses at 3.0** (or higher)."*

---

## 3. Severity / Scenario Modes

The Smart Controller exposes **three preset simulation modes** that instantly populate `predictedGrade` **only on future (`!isHardTruth`) courses**:

| Scenario Mode | Logic & Grade Distribution | What It Tells the Student |
| :--- | :--- | :--- |
| **1. Best Case (`BEST_CASE`)** | Sets all future academic courses to **`4.0`** (and future non-academic courses to **`PASS`**). | Computes your **Theoretical Maximum Ceiling CGPA** and the highest possible Latin Honor tier still mathematically reachable. |
| **2. Average / Realistic (`AVERAGE`)** | Computes the student's **historical actual CGPA**, snaps it to the nearest `0.5` band (e.g., alternating `3.5` and `3.0` to match their real trend), OR if a Target is active, applies the **minimum balanced `0.5`-step mix** needed to hit $G_{\text{target}}$ without burning out. | Shows your **most probable graduation trajectory** if you maintain your current pace—or the smoothest path to your target. |
| **3. Worst Case (`WORST_CASE`)** | Stress-tests your floor. Two sub-profiles:<br>• **Safe Survival Floor:** Sets future courses to **`2.0`** (minimum to keep Dean's List / University Honors alive) or **`1.0`** (bare passing).<br>• **Risk Stress Test:** Simulates failing (`0.0`) high-risk bottleneck courses to check how close you get to the **27-unit CCS failure cap**. | Shows your **margin of safety**—how low your grades can dip before losing Cum Laude, Dean's List, or hitting retention danger. |

---

## 4. Comprehensive DLSU Handbook Edge-Case Matrix

The Smart Controller automatically intercepts and flags every DLSU Student Handbook (2021–2025) trap:

| Edge Case | Detection Rule | Smart Controller Advice / Action |
| :--- | :--- | :--- |
| **1. Unreachable Target ($G_{\text{req}} > 4.000$)** | Even in `BEST_CASE` (all `4.0`s), projected CGPA $< G_{\text{target}}$. | Displays **"Target Unreachable"**, shows exact **Max Possible CGPA**, and suggests the next highest achievable honor tier. |
| **2. Hard-Truth Failure Disqualifier (Sec. 12.4.4)** | `anyHardTruthFailure === true` (`0.0` or `FAIL` in past terms) AND target is Latin Honors ($\ge 3.200$). | Allows CGPA calculation, but pins a **crimson warning**: *"Your CGPA can reach 3.400, but a past 0.0/FAIL permanently disqualifies Latin Honors per Sec. 12.4.4. Focus on Trimestral Dean's List instead!"* |
| **3. CCS 27-Unit Failure Cap & `2.5` Redemption (Sec. 10.17.3)** | `accumulatedFailedUnits >= 18` (warning) or `>= 27` (ineligible, unless $\le 30\%$ units left). | Identifies which failed courses have **not yet been retaken for $\ge 2.5$** and recommends scheduling retakes: *"Retaking `CBDSALG` (3u) and scoring ≥ 2.5 removes 3 failed units from your 27u cap."* |
| **4. Dean's List `< 2.0` Trap (Sec. 11.1.2)** | Term TGPA $\ge 3.000$, but a single predicted course in that term is `1.5` or `1.0`. | Flags that specific course: *"Bumping `CSMATH1` from 1.5 → 2.0 unlocks Dean's Second Honors for this term (and unlimited academic absences next term)."* |
| **5. `< 12` Academic Units Load Trap (Sec. 11.1.1)** | Active term has $< 12$ academic units (e.g., Final Year T3 `PRCCSCI` 2u). | Notes that the term is **not eligible for Trimestral Dean's List** due to $< 12\text{u}$ load (unless prescribed/graduating rules apply). |
| **6. Non-Academic `FAIL` Trap (Sec. 10.5 & 11.1.3)** | Future `NSTP-01`, `LCLSTWO`, or `SAS3000` is set to `FAIL`. | Keeps CGPA unchanged, but immediately warns that `FAIL` breaks **both** Dean's List and Latin Honors. |
| **7. Unresolved `9.9` Deferred (Sec. 10.3.1)** | `THS-CB1`–`3` or `PRCCSCI` has `9.9` for $> 1$ term. | Warns that `9.9` auto-converts to `0.0` after 1 term—and simulates the `0.0` impact in `WORST_CASE` mode. |
| **8. 4-to-3 Decimal Rounding Boundary (Sec. 10.6)** | Raw CGPA is `3.39946` vs `3.39944`. | Always runs `roundDLSUGPA()` (4-decimal intermediate $\rightarrow$ 3-decimal final) so boundary targets like `3.400` are 100% Registrar-accurate. |

---

## 5. The "God UI" — Persistent Universal Command Dock

Because students switch constantly between **Macro Flowchart**, **Term 1–12 Tabs**, and the **Course Builder**, the Smart Controller should never be buried inside a sub-page. It lives as a **persistent, collapsible "God UI" HUD** anchored at the bottom (or right rail on ultrawide monitors) of **every tab**.

```
+===================================================================================================+
| ⚡ SMART CONTROLLER (GOD UI) — Always Visible Across All Tabs                   [Collapse ▼]       |
+---------------------------------------------------------------------------------------------------+
| MODE:  ( ● Actual Mode | ○ Prediction Mode [Canvas What-If] )     HARD TRUTHS: 102u Locked 🔒     |
|---------------------------------------------------------------------------------------------------|
| SCENARIO:  [ ★ Best Case (3.712) ]   [ ≈ Average (3.428) ]   [ ⚠ Worst Case (2.940) ]             |
|---------------------------------------------------------------------------------------------------|
| TARGET GOAL:  [ Cum Laude (3.400) ▼ ]  or Custom [ 3.500 ]   -->  [ ✨ Auto-Advise Future Terms ]  |
|                                                                                                   |
| ADVISOR VERDICT:                                                                                  |
|  ✅ ACHIEVABLE — You need a 3.462 avg across 79 remaining academic units.                         |
|  📋 Concrete Plan: Aim for [3.5] in 17 courses and [3.0] in 9 courses. (Past grades untouched 🔒) |
|                                                                                                   |
|  [ Reset Predictions to Actuals ]   [ Save What-If Snapshot ]   [ View Edge-Case Alerts (1) ]     |
+===================================================================================================+
```

### Key UX Interactions of the God UI
1. **Collapsed Pill Bar (Default while browsing):** A sleek `48px` Dark Cyan-Green bar showing:
   `Mode Toggle [Actual / Predictor]` • `Actual CGPA: 3.310` • `Projected CGPA: 3.452 (+0.142)` • `Target: Cum Laude ✅` • `[Expand Advisor ▲]`.
2. **One-Click Mode Switch (`Actual` $\leftrightarrow$ `Predictor`):**
   * Switching to **Actual Mode** immediately hides all `predictedGrade` overlays and grays out untaken future courses.
   * Switching to **Prediction Mode** wakes up all future courses in color so you can click any grade dropdown—just like Canvas—or click **Auto-Advise Future Terms** to let the Smart Controller fill them in.
3. **Instant Diff Feedback:** Whenever `Prediction Mode` is active, the God UI displays a live delta badge next to your CGPA (e.g., `3.310 → 3.452 (+0.142)`) and highlights which honors tier was gained or lost.