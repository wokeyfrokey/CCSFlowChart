# DLSU Business Logic, Constants, Formulas & Update Architecture

> **Authoritative Sources:**
> 1. *De La Salle University Student Handbook (2021–2025)* — Sections 2, 10, 11, 12, and 13.
> 2. *DLSU CCS BSCS Program Flowchart for ID 124 (AY 2024–2028, Updated Sept. 22, 2024)*.

---

## 1. School-Mandated Constants (`src/constants/dlsuConstants.ts`)

Every rule in the calculation engine must reference these immutable constants rather than magic numbers.

```typescript
/**
 * ============================================================================
 * 1.1 GRADING SCALE CONSTANTS (Handbook Sec. 10.3 & 10.4)
 * ============================================================================
 */
export const NUMERIC_GRADE_SCALE = [4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0] as const;

export const GRADE_LABELS: Record<string, string> = {
  '4.0': 'Excellent',
  '3.5': 'Superior',
  '3.0': 'Very Good',
  '2.5': 'Good',
  '2.0': 'Satisfactory',
  '1.5': 'Fair',
  '1.0': 'Passed',
  '0.0': 'Failed',
  '9.9': 'Deferred (Thesis/Practicum Only)',
  'PASS': 'Passed (Non-Academic / P-F)',
  'FAIL': 'Failed (Non-Academic / P-F)',
  'DROPPED': 'Officially Dropped (Weeks 1–4)',
  'PENDING': 'Not Yet Graded / Planned',
};

export const PASSING_NUMERIC_MIN = 1.0;        // Lowest passing numeric grade
export const DEANS_LIST_MIN_COURSE_GRADE = 2.0;// Sec. 11.1.2 & 11.2.2: No grade below 2.0
export const RETAKE_REDEMPTION_MIN = 2.5;      // Sec. 10.17.3: Forgives failure from retention cap
export const DEFERRED_CODE = 9.9;              // Sec. 10.3.1: Converts to 0.0 after 1 term if unresolved

/**
 * ============================================================================
 * 1.2 CREDIT & ACADEMIC LOAD CONSTANTS (Handbook Sec. 10.1, 10.2 & BSCS ID 124)
 * ============================================================================
 */
export const FULL_TIME_MIN_ACADEMIC_UNITS = 12; // Sec. 10.1 & 11.1.1 (Required for Dean's List)
export const REGULAR_MAX_ACADEMIC_UNITS = 15;   // Sec. 10.2 (or prescribed flowchart term load)
export const LAST_TERM_MAX_OVERLOAD_UNITS = 6;  // Sec. 10.2.2

// BSCS ID 124 Flowchart Totals (2024–2028)
export const BSCS_124_TOTAL_ACADEMIC_UNITS = 181;
export const BSCS_124_TOTAL_NON_ACADEMIC_UNITS = 9; // NSTP-01(3), NSTP-02(3), LCLSONE(1), LCLSTWO(1), LCLSTRI(1)
export const BSCS_124_OPTIONAL_MINOR_UNITS = 12;    // MINOR1–4 (3 units each, starting Year 3)
export const BSCS_124_PRESCRIBED_TERMS = 12;        // 4 Years x 3 Trimesters (Sec. 10.18)

/**
 * ============================================================================
 * 1.3 RETENTION & INELIGIBILITY CONSTANTS (Handbook Sec. 10.17 & 2.5)
 * ============================================================================
 */
export const FAILURE_CAP_BY_COLLEGE = {
  CCS: 27,          // College of Computer Studies (Sec. 10.17.1)
  SINGLE_DEGREE: 24,// CLA, COS, RVRCOB, SOE, BAGCED
  DOUBLE_DEGREE: 30,// LIA-COM, GCOE, COM-COM, Double Ed
} as const;

export const RETENTION_REMAINING_UNITS_EXEMPTION_RATIO = 0.30; // Sec. 10.17.5 (<= 30% units left exempts from cap)
export const BSCS_124_EXEMPTION_REMAINING_UNITS = 54.3;       // 181 * 0.30 = 54.3 academic units
export const MAX_SHIFTING_ATTEMPTS = 2;                       // Sec. 2.5.1
export const MIN_TERMS_BEFORE_SHIFTING = 2;                   // Sec. 2.5

/**
 * ============================================================================
 * 1.4 TRIMESTRAL & GRADUATION HONORS THRESHOLDS (Handbook Sec. 11 & 12)
 * ============================================================================
 */
export const DEANS_HONORS_CUTOFFS = {
  FIRST_HONORS: 3.400,  // >= 3.400
  SECOND_HONORS: 3.000, // 3.000 – 3.399
} as const;

export const UNIVERSITY_HONORS_REQUIREMENTS = {
  MIN_COMPLETED_TERMS: 6, // Sec. 11.2.1
  MIN_TGPA: 3.400,        // Sec. 11.2.5
  MIN_CGPA: 3.400,        // Sec. 11.2.5
  MIN_COURSE_GRADE: 2.0,  // Sec. 11.2.2 (Never had < 2.0 in entire stay)
} as const;

export const JOSE_RIZAL_HONOR_SOCIETY = {
  CANDIDATE_CONSECUTIVE_FIRST_DL_TERMS: 6, // Sec. 11.3
  FULL_MEMBER_ALL_TERMS_FIRST_DL: true,    // Sec. 12.3
} as const;

export const LATIN_HONORS_CUTOFFS = [
  { tier: 'SUMMA_CUM_LAUDE', label: 'Summa Cum Laude', minCGPA: 3.800 },
  { tier: 'MAGNA_CUM_LAUDE', label: 'Magna Cum Laude', minCGPA: 3.600 },
  { tier: 'CUM_LAUDE', label: 'Cum Laude', minCGPA: 3.400 },
  { tier: 'HONORABLE_MENTION', label: 'Honorable Mention', minCGPA: 3.200 },
] as const;

export const MIN_RESIDENCY_RATIO_FOR_HONORS = 0.80; // Sec. 12.4.1 (80% of total credits earned at DLSU)
```

---

## 2. Exact Mathematical Formulas (`src/engine/formulas.ts`)

### 2.1 DLSU 4-to-3 Decimal Rounding Rule (Handbook Sec. 10.6)
DLSU does not truncate or use single-pass rounding. Indices are computed to **4 decimal places** and then rounded off to **3 decimal places**:

$$\text{GPA}_{\text{4dec}} = \frac{\text{round}\left(\text{GPA}_{\text{raw}} \times 10000\right)}{10000}$$

$$\text{GPA}_{\text{official}} = \frac{\text{round}\left(\text{GPA}_{\text{4dec}} \times 1000\right)}{1000}$$

*Example:* A raw GPA of `3.39946` rounds to `3.3995` at 4 decimal places, which then rounds up to **`3.400`** (qualifying for First Honors).

---

### 2.2 Honor Points, TGPA, and CGPA (Handbook Sec. 10.5 & 10.6)
Let $\mathcal{E}$ be the set of all graded enrollment entries (excluding `DROPPED`, `PENDING`, `9.9`, `PASS`, `FAIL`, and any course where `isAcademic === false`):

$$\text{Honor Points}_i = \text{Grade}_i \times \text{Units}_i$$

$$\text{TGPA}_t = \text{roundDLSU}\left(\frac{\sum_{i \in \mathcal{E}_t} (\text{Grade}_i \times \text{Units}_i)}{\sum_{i \in \mathcal{E}_t} \text{Units}_i}\right)$$

$$\text{CGPA} = \text{roundDLSU}\left(\frac{\sum_{i \in \mathcal{E}_{\text{all}}} (\text{Grade}_i \times \text{Units}_i)}{\sum_{i \in \mathcal{E}_{\text{all}}} \text{Units}_i}\right)$$

* **Critical Retake Rule (Sec. 10.9 & 10.17.3):** Every numeric grade earned at DLSU remains in $\mathcal{E}_{\text{all}}$ permanently. If a 3-unit course is failed (`0.0`) and retaken (`3.0`), **both** entries contribute $3$ units to the denominator ($6$ total attempted units) and $(0.0 \times 3) + (3.0 \times 3) = 9.0$ honor points to the numerator.

---

### 2.3 CCS 27-Unit Failure Cap & 2.5 Redemption Math (Handbook Sec. 10.17)
For each unique academic course code $c$ with chronological attempts $a_1, a_2, \dots, a_k$:

1. Initialize $\text{UnredeemedFailures}(c) = 0$.
2. Iterate through attempts $a_j$ in chronological order (`termOrder` ascending):
   * If $a_j.\text{grade} = 0.0$:
     $$\text{UnredeemedFailures}(c) \leftarrow \text{UnredeemedFailures}(c) + \text{Units}(c)$$
   * Else if $a_j.\text{grade} \ge 2.5$:
     $$\text{ForgivenUnits}(c) \leftarrow \text{ForgivenUnits}(c) + \text{UnredeemedFailures}(c)$$
     $$\text{UnredeemedFailures}(c) \leftarrow 0$$
3. Sum across all curriculum courses:
   $$\text{AccumulatedFailedUnits} = \sum_{c} \text{UnredeemedFailures}(c)$$
4. **Ineligibility Check (Sec. 10.17.1 & 10.17.5):**
   $$\text{RemainingUnits} = \text{TotalCurriculumAcademicUnits} - \text{EarnedAcademicUnits}$$
   $$\text{IsIneligible} = \left(\text{AccumulatedFailedUnits} \ge 27\right) \land \left(\text{RemainingUnits} > 0.30 \times \text{TotalCurriculumAcademicUnits}\right)$$

---

### 2.4 Prerequisite, Co-Requisite & Lecture/Lab Unlock Logic (Flowchart + Sec. 10.10)
For any target course $X$:
* **Hard Prerequisites (`hardPrereqs`):** Every course $P \in X.\text{hardPrereqs}$ must have at least one attempt with `isPassing(grade) === true` ($\ge 1.0$ for academic, `PASS` for non-academic).
  * *Lecture + Lab Rule (Sec. 10.10.5):* Paired courses like `CBEMC-1` (3u) and `LBYCBC1` (2u) are both listed in `CBEMC-2`'s `hardPrereqs`. Passing one and failing the other still leaves `CBEMC-2` locked.
* **Soft Prerequisites (`softPrereqs`):** Every course $S \in X.\text{softPrereqs}$ must have been **taken** (`grade !== 'PENDING' && grade !== 'DROPPED'`), even if the grade was `0.0`.
* **Co-Requisites & CBL Blocks (`coReqs`):** All courses in a co-requisite pair or Challenge-Based Learning (CBL) triad (e.g., `CBAPDEV` + `CBETHIC` + `CBINOV3`) must be scheduled in the **same `termId`**.

---

### 2.5 Target CGPA & Honors Feasibility Formula
Given current honor points $H_{\text{curr}}$, current attempted academic units $U_{\text{curr}}$, remaining academic units $U_{\text{rem}}$, and target CGPA $G_{\text{target}}$:

$$G_{\text{required}} = \frac{G_{\text{target}} \times (U_{\text{curr}} + U_{\text{rem}}) - H_{\text{curr}}}{U_{\text{rem}}}$$

* If $G_{\text{required}} > 4.000$: Target is mathematically unreachable; max possible CGPA is $\text{roundDLSU}\left(\frac{H_{\text{curr}} + 4.0 \times U_{\text{rem}}}{U_{\text{curr}} + U_{\text{rem}}}\right)$.
* If $\exists \text{ attempt with grade } 0.0 \text{ or } \text{FAIL}$: Flag Latin Honors as **Disqualified** per Sec. 12.4.4 regardless of $G_{\text{required}}$.

---

## 3. Function Architecture for Updating Grades (`src/store/` & `src/engine/`)

To ensure zero desynchronization between **Term Tabs**, the **SVG Flowchart**, and the **Honors/Retention Bar**, grade updates follow a strict **Unidirectional Data Flow**:

```
User Action (Term Tab Dropdown / Inline Add / Sheets-Docs Parser)
       │
       ▼
1. Store Action Reducer (usePlanStore.ts)
   ├── Mutates canonical `terms: TermTab[]` immutably
   ├── Auto-tags `isRetake = true` if `course.code` already has a prior `0.0` / `FAIL` in an earlier term
   ├── Enforces Sec. 10.3.1: flags `9.9` grades older than 1 term as expired (`0.0` warning)
   └── Persists updated JSON snapshot to `localStorage`
       │
       ▼
2. Pure Evaluation Pipeline (evaluateStudentPlan.ts — memoized via useMemo)
   ├── Pass 1: buildCourseHistoryIndex(terms) -> maps each courseCode to chronological attempts
   ├── Pass 2: evaluateRequisites(terms, historyIndex) -> computes `unlocked`, `missingHard`, `missingSoft`, `missingCoReqs`
   ├── Pass 3: computeTermMetrics(terms) -> computes per-term `TGPA`, `academicLoad`, `deansListStatus`
   ├── Pass 4: computeCumulativeMetrics(terms, historyIndex) -> computes `CGPA`, `earnedUnits`, `accumulatedFailedUnits`, `forgivenUnits`, `isRetentionIneligible`
   └── Pass 5: evaluateGraduationHonors(termMetrics, cumulativeMetrics) -> computes `universityHonors`, `joseRizalStreak`, `latinHonors`
       │
       ▼
3. Reactive UI Subscribers
   ├── TopStandingBar (CGPA, Units X/181, Failure Meter X/27, Honors Badge)
   ├── TermEditorView (Active Term Tab TGPA, DL Badge, Row Status Pills)
   └── FlowchartGraphView (Node colors, lock icons, SVG edge highlights)
```

### Core Function Signatures (`src/engine/evaluateStudentPlan.ts`)

```typescript
// 1. State Mutators (Zustand / Reducer Actions)
export interface PlanActions {
  addTermTab: (label: string) => void;
  removeTermTab: (termId: string) => void;
  addCourseToTerm: (termId: string, course: Omit<CourseEntry, 'id'>) => void;
  updateCourseGrade: (termId: string, courseId: string, newGrade: GradeValue) => void;
  updateCourseMeta: (termId: string, courseId: string, patch: Partial<CourseEntry>) => void;
  removeCourse: (termId: string, courseId: string) => void;
  importParsedTerms: (parsedTerms: TermTab[], mode: 'REPLACE' | 'MERGE') => void;
}

// 2. Pure Calculation Functions (Zero React/DOM dependencies)
export function roundDLSUGPA(raw: number | null): number | null;
export function calculateHonorPoints(grade: GradeValue, units: number, isAcademic: boolean): number;
export function evaluateCourseRequisites(
  course: CourseEntry,
  termOrder: number,
  allTerms: TermTab[]
): RequisiteEvaluation;
export function evaluateTermStanding(term: TermTab): TermStandingResult;
export function evaluateCumulativeStanding(terms: TermTab[]): CumulativeStandingResult;
```

### Edge-Case Guardrails Built Into `updateCourseGrade`
1. **Parenthesized Unit Auto-Detection:** When a user types `(3)` or `(0)` in a Term Tab unit field (or imports it from Sheets/Docs), the mutator parses `units = 3` and automatically sets `isAcademic = false` and switches valid grade options to `['PASS', 'FAIL', 'DROPPED', 'PENDING']`.
2. **Non-Academic Honors Impact:** Setting a non-academic course (`NSTP-01`, `LCLSONE`, `SAS1000`) to `FAIL` leaves `TGPA` and `CGPA` untouched (Sec. 10.5), but immediately sets `deansListStatus = 'INELIGIBLE'` for that term (Sec. 11.1.3) and `latinHonors.disqualified = true` (Sec. 12.4.4).
3. **Pass/Fail Academic Course Load Rule (Sec. 11.5):** If an academic course is graded `PASS`/`FAIL`, its units are excluded from the `TGPA` denominator, **but included** in `termAcademicLoadUnits` when checking the 12-unit full-time minimum for Dean's Honors List.