# DLSU Grade Dashboard — Part 2: Auto-Unit Resolver & Supreme Grade Computer

> **Scope (Part 2):**
> 1. **Automatic Unit & Category Classifier (`courseUnitResolver.ts`)**: Automatically resolves credit units, academic vs. non-academic flags, grading scale type, and course category (`MAJOR`, `MINOR`, `LCC`, `LAB`, `PE`, `NON_ACAD_GRADED`, `NON_ACAD_ZERO`, `THESIS_PRACTICUM`) directly from DLSU Student Handbook (Sec. 10.1, 10.3–10.5, 11.5) and Flowchart conventions—with manual override support.
> 2. **Course Builder State & Requisite Wiring**: Attaching hard/soft/co-requisite tags and CBL group locks during creation.
> 3. **The "Supreme Grade Computer" Pipeline (`supremeGradeComputer.ts`)**: Reactive aggregation bridge that collects every course across all 12 Term Tabs, applies DLSU's exact unit-weighted math equations, 4-to-3 decimal rounding, 27-unit CCS failure cap with `2.5+` retake redemption, and updates the live UI telemetry.

---

## 1. Handbook-Driven Course Classification & Auto-Unit Rules

Per **DLSU Student Handbook Section 10.1, 10.4, 10.5, and 11.5**, a course's **unit weight** and **GPA inclusion** depend on its curricular category and contact-hour structure:

| Course Category | Token Signature / Examples | Auto-Fetched Units | `isAcademic` (In GPA?) | Grading Scale | Handbook Rule Reference |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Major / Core Lecture** | `CBPROG1`, `CBAPDEV`, `CC*`, `CS*`, `ST-*`, `DS*`, `IS*`, `IT*` | `3` | `true` | `0.0 – 4.0` | Sec. 10.1 (3 hrs/wk = 3 units) |
| **Foundation Math** | `MTH101A` | `5` | `true` | `0.0 – 4.0` | BSCS ID 124 Flowchart (`5` units) |
| **Minor Program Course** | `MINOR1`–`MINOR4`, or Minor-tagged elective | `3` | `true` | `0.0 – 4.0` | Flowchart Minor Note (`12` units = 4 × 3u) |
| **Lasallian Core (LCC / GE)** | `LCC..01`–`15`, `CBARTAP`, `CBSTSOC`, `CBWORLD`, `CBPCOMM`, `CBETHIC`, `CBASEAN` | `3` | `true` | `0.0 – 4.0` | Sec. 10.5 (Academic GE courses included in GPA) |
| **Laboratory Course** | `LBYCBC1`–`3` (`2u`), `LBY*` (`1u` default) | `2` or `1` | `true` | `0.0 – 4.0` | Sec. 10.1 (2–3 lab hrs = 1u) & Sec. 10.10 (Graded separately from lecture) |
| **Physical Education** | `PE1CRDO`, `PE2FTEX`, `PETHREE`, `PEDFOUR` | `2` | `true` | `0.0 – 4.0` | Flowchart & Sec. 10.2.1 (Academic units counted in GPA) |
| **Thesis / Practicum** | `THS-CB1`–`3` (`2u`), `PRCCC01` (`1u`), `PRCCSCI` (`2u`) | `1` or `2` | `true` | `0.0 – 4.0` + `9.9` | Sec. 10.3 & 10.3.1 (`9.9` Deferred valid for 1 term) |
| **Non-Academic (Graded Units)** | `NSTP-01 (3)`, `NSTP-02 (3)`, `LCLSONE (1)`, `LCLSTWO (1)`, `LCLSTRI (1)` | `(3)` or `(1)` | `false` | `PASS` / `FAIL` | Sec. 10.4 & 10.5 (Parenthesized units excluded from GPA; `FAIL` blocks honors) |
| **Non-Academic (Zero-Credit)** | `NSTP101 (0)`, `SAS1000`–`3000 (0)`, `LASARE1`–`3 (0)` | `(0)` | `false` | `PASS` / `FAIL` | Sec. 10.5 & 10.19 (0-unit mandatory milestones; `FAIL` blocks honors) |
| **Academic Pass/Fail Special** | Elective / Special Course graded `PASS`/`FAIL` | `3` (variable) | `true` *(Load)* / `false` *(GPA)* | `PASS` / `FAIL` | **Sec. 11.5 Edge Case:** Units excluded from TGPA denominator, **but counted** toward the 12-unit Dean's List minimum! |

---

## 2. Controller Layer: Auto-Unit & Metadata Resolver (`src/controllers/courseUnitResolver.ts`)

Whenever the user selects `[Prefix] + [Stem] + [Suffix]` (or types a custom course code like `NSTP-01` or `MINOR1`), this controller automatically resolves units, academic flags, allowed grade options, and default requisites before the user even touches a number field.

```typescript
import { DLSU_COURSE_TAXONOMY } from '../models/courseTaxonomy';
import { GradeValue } from '../types/curriculum';

export type CourseCategory =
  | 'MAJOR_CORE'
  | 'MINOR_ELECTIVE'
  | 'LASALLIAN_CORE'
  | 'LABORATORY'
  | 'PHYSICAL_ED'
  | 'THESIS_PRACTICUM'
  | 'NON_ACADEMIC_UNIT'
  | 'NON_ACADEMIC_ZERO'
  | 'ACADEMIC_PASS_FAIL';

export interface ResolvedCourseProfile {
  code: string;
  name: string;
  category: CourseCategory;
  units: number;
  displayUnits: string;           // e.g., "3" for academic, "(3)" or "(0)" for non-academic
  isAcademic: boolean;            // True if counted in GPA honor points & denominator
  countsTowardDeansLoad: boolean; // True for academic courses (including Sec. 11.5 P/F academic)
  supportsDeferred99: boolean;    // True ONLY for Thesis / Practicum (Sec. 10.3)
  allowedGrades: GradeValue[];
  suggestedHardPrereqs: string[];
  suggestedCoReqs: string[];
}

/**
 * Resolves exact DLSU unit weight, GPA inclusion, and allowed grade options
 * from assembled tokens or raw/pasted course strings (e.g. "NSTP-01 (3)").
 */
export function resolveCourseProfile(input: {
  prefix?: string;
  stem?: string;
  suffix?: string;
  rawCode?: string;
  rawUnitsInput?: string | number; // Handles "3", 3, "(3)", "(0)"
  isMinorSlot?: boolean;
  isAcademicPassFail?: boolean;    // Sec. 11.5 toggle
}): ResolvedCourseProfile {
  // 1. Parse raw unit notation if provided (e.g., "(3)" -> units: 3, parenthesized: true)
  let parsedUnits: number | null = null;
  let hasParentheses = false;

  if (input.rawUnitsInput !== undefined && input.rawUnitsInput !== '') {
    const str = String(input.rawUnitsInput).trim();
    hasParentheses = /^\(\d+(\.\d+)?\)$/.test(str);
    const numeric = Number(str.replace(/[()]/g, ''));
    if (!Number.isNaN(numeric)) {
      parsedUnits = numeric;
    }
  }

  // 2. Match against Taxonomy Rules first
  const rule = DLSU_COURSE_TAXONOMY.find((r) => r.prefix === input.prefix);
  const stemRule = rule?.allowedStems.find((s) => s.stem === input.stem);

  const code = (
    input.rawCode ||
    `${input.prefix ?? ''}${rule?.joiner ?? ''}${input.stem ?? ''}${
      input.suffix ? `${stemRule?.suffixJoiner ?? ''}${input.suffix}` : ''
    }`
  )
    .trim()
    .toUpperCase();

  // 3. Classify Course Category & Default Units
  let category: CourseCategory = 'MAJOR_CORE';
  let units = parsedUnits ?? stemRule?.defaultUnits ?? 3;
  let isAcademic = hasParentheses ? false : (stemRule?.isAcademic ?? true);
  let supportsDeferred99 = false;

  if (input.isMinorSlot || code.startsWith('MINOR')) {
    category = 'MINOR_ELECTIVE';
    units = parsedUnits ?? 3;
    isAcademic = true;
  } else if (/^(NSTP|LCLS|SAS|LASARE)/.test(code) || hasParentheses || units === 0) {
    isAcademic = false;
    units = parsedUnits ?? (code.startsWith('LCLS') ? 1 : code === 'NSTP101' || code.startsWith('SAS') || code.startsWith('LASARE') ? 0 : 3);
    category = units === 0 ? 'NON_ACADEMIC_ZERO' : 'NON_ACADEMIC_UNIT';
  } else if (code.startsWith('LBY')) {
    category = 'LABORATORY';
    units = parsedUnits ?? (code.startsWith('LBYCBC') ? 2 : 1);
    isAcademic = true;
  } else if (code.startsWith('PE')) {
    category = 'PHYSICAL_ED';
    units = parsedUnits ?? 2;
    isAcademic = true;
  } else if (/^(THS|PRC)/.test(code)) {
    category = 'THESIS_PRACTICUM';
    units = parsedUnits ?? (code === 'PRCCC01' ? 1 : 2);
    isAcademic = true;
    supportsDeferred99 = true;
  } else if (
    code.startsWith('LCC') ||
    ['CBARTAP', 'CBSTSOC', 'CBWORLD', 'CBPCOMM', 'CBETHIC', 'CBASEAN'].includes(code)
  ) {
    category = 'LASALLIAN_CORE';
    units = parsedUnits ?? 3;
    isAcademic = true;
  } else if (code === 'MTH101A') {
    category = 'MAJOR_CORE';
    units = parsedUnits ?? 5;
    isAcademic = true;
  }

  // Handle Sec. 11.5 Academic Pass/Fail edge case
  if (input.isAcademicPassFail && isAcademic) {
    category = 'ACADEMIC_PASS_FAIL';
  }

  // 4. Determine Allowed Grade Scale (Sec. 10.3 & 10.4)
  let allowedGrades: GradeValue[];
  if (!isAcademic || category === 'ACADEMIC_PASS_FAIL') {
    allowedGrades = ['PENDING', 'PASS', 'FAIL', 'DROPPED'];
  } else if (supportsDeferred99) {
    allowedGrades = ['PENDING', 4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0, '9.9', 'DROPPED'];
  } else {
    allowedGrades = ['PENDING', 4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0, 'DROPPED'];
  }

  const name = stemRule
    ? stemRule.titleTemplate.replace('{suffix}', input.suffix ?? '').trim()
    : code;

  return {
    code,
    name,
    category,
    units,
    displayUnits: isAcademic ? `${units}` : `(${units})`,
    isAcademic: category === 'ACADEMIC_PASS_FAIL' ? false : isAcademic,
    countsTowardDeansLoad: isAcademic || category === 'ACADEMIC_PASS_FAIL',
    supportsDeferred99,
    allowedGrades,
    suggestedHardPrereqs: [],
    suggestedCoReqs: [],
  };
}
```

---

## 3. UI Interaction Flow: From Token Builder to Live Grade Card

When a student builds a subject in **Part 1's Course Code Token Builder** and assigns a grade, the UI automatically adapts its inputs and visual badges based on `ResolvedCourseProfile`:

```
[1] User picks Prefix [CB ▼] -> Stem [PROG ▼] -> Suffix [1 ▼]
       │
       ▼  resolveCourseProfile() runs instantaneously:
[2] Builder Preview Pill auto-updates:
       • Code: "CBPROG1"
       • Category Badge: [MAJOR / CORE] (Emerald)
       • Units Input: auto-set to [ 3 ] (Academic)
       • Grade Dropdown: auto-populated with [ PENDING | 4.0 | 3.5 | 3.0 | 2.5 | 2.0 | 1.5 | 1.0 | 0.0 ]
       │
       ▼  User selects Grade [ 3.0 ] and clicks [ + Add to Term ]
[3] Course Card renders inside Target Term Column:
       ┌───────────────────────────────────────────┐
       │ CBPROG1   [MAJOR]   3u       Grade: [3.0▼]│
       │ Logic Formulation & Intro Programming     │
       │ Honor Pts: 3.0 × 3u = 9.00 pts            │
       └───────────────────────────────────────────┘
       │
       ▼  What if user picks [NSTP ▼] -> [-0 ▼] -> [1 ▼]?
[4] Builder Preview Pill switches to Non-Academic Mode:
       • Code: "NSTP-01"
       • Category Badge: [NON-ACAD] (Slate)
       • Units Display: "(3)" (Parenthesized — excluded from GPA math)
       • Grade Dropdown: auto-switches to [ PENDING | PASS | FAIL ]
```

### Live Card Feedback Rules
* **Inline Grade Change:** Changing `[3.0 ▼]` directly on any course card immediately recalculates:
  1. That card's **Honor Points** (`grade × units`, e.g., `3.0 × 3 = 9.0`).
  2. That Term Column's **TGPA** and **Dean's List Eligibility Badge** (`1st DL`, `2nd DL`, or exact disqualifier reason).
  3. The global **Supreme Grade Computer** telemetry bar (**CGPA**, **Earned Units**, **CCS 27-Unit Failure Meter**, and **Graduation Honors**).
* **Category Pill Color Coding:**
  * `MAJOR_CORE` $\rightarrow$ DLSU Emerald (`bg-emerald-100 text-emerald-900`)
  * `LASALLIAN_CORE` $\rightarrow$ Teal (`bg-teal-100 text-teal-900`)
  * `MINOR_ELECTIVE` $\rightarrow$ Purple (`bg-purple-100 text-purple-900`)
  * `LABORATORY` $\rightarrow$ Sky Blue (`bg-sky-100 text-sky-900`)
  * `NON_ACADEMIC_UNIT` / `NON_ACADEMIC_ZERO` $\rightarrow$ Neutral Slate (`bg-slate-200 text-slate-700`) with `(units)` parentheses.

---

## 4. The "Supreme Grade Computer" (`src/engine/supremeGradeComputer.ts`)

The **Supreme Grade Computer** is the single pure function that ingests the user's entire `TermTab[]` state and executes every DLSU Handbook equation in one deterministic pass.

### 4.1 Complete Data Pipeline & Equations

```typescript
import { TermTab, CourseEntry, GradeValue } from '../types/curriculum';
import {
  FAILURE_CAP_BY_COLLEGE,
  RETENTION_REMAINING_UNITS_EXEMPTION_RATIO,
  RETAKE_REDEMPTION_MIN,
  DEANS_HONORS_CUTOFFS,
  UNIVERSITY_HONORS_REQUIREMENTS,
  LATIN_HONORS_CUTOFFS,
  FULL_TIME_MIN_ACADEMIC_UNITS,
  DEANS_LIST_MIN_COURSE_GRADE,
} from '../constants/dlsuConstants';

/**
 * Handbook Sec. 10.6:
 * Compute to 4 decimal places, then round off to 3 decimal places.
 */
export function roundDLSUGPA(raw: number | null): number | null {
  if (raw === null || Number.isNaN(raw)) return null;
  const fourDec = Math.round(raw * 10000) / 10000;
  return Math.round(fourDec * 1000) / 1000;
}

export interface SupremeGradeOutput {
  // Global GPA & Honor Points
  cgpa: number | null;
  rawCGPA: number | null;
  totalHonorPoints: number;
  totalGpaUnits: number;

  // Units Breakdown (Matching Flowchart "181(9)" format)
  earnedAcademicUnits: number;
  earnedNonAcademicUnits: number;
  earnedMinorUnits: number;
  remainingAcademicUnits: number;
  formattedUnitsProgress: string; // e.g., "156/181 (9/9)"

  // CCS Retention & 2.5 Retake Forgiveness (Sec. 10.17)
  accumulatedFailedUnits: number;
  forgivenFailedUnits: number;
  retentionCap: number;
  isRetentionIneligible: boolean;
  inThirtyPercentSafetyNet: boolean;

  // Per-Term Breakdown
  terms: {
    termId: string;
    label: string;
    tgpa: number | null;
    termHonorPoints: number;
    termGpaUnits: number;
    termDeansLoadUnits: number; // Includes Sec. 11.5 P/F academic units
    termNonAcadUnits: number;
    deansListTier: 'FIRST_HONORS' | 'SECOND_HONORS' | 'INELIGIBLE' | 'PENDING';
    deansDisqualifiers: string[];
  }[];

  // Cumulative Honors Standing (Sec. 11 & 12)
  universityHonorsEligible: boolean;
  joseRizalStreakTerms: number;
  joseRizalStatus: 'FULL_MEMBER' | 'CANDIDATE' | 'ON_TRACK' | 'DISQUALIFIED';
  latinHonorsProjection: {
    tier: string;
    label: string;
    disqualified: boolean;
    reason: string;
  };
}

export function computeSupremeGrades(
  terms: TermTab[],
  config: {
    requiredAcademicUnits: number;    // e.g., 181 (or 193 with 12u Minor)
    requiredNonAcademicUnits: number; // e.g., 9
    college: keyof typeof FAILURE_CAP_BY_COLLEGE; // 'CCS' -> 27
  }
): SupremeGradeOutput {
  const sortedTerms = [...terms].sort((a, b) => a.order - b.order);

  let totalHonorPoints = 0;
  let totalGpaUnits = 0;
  let earnedAcademicUnits = 0;
  let earnedNonAcademicUnits = 0;
  let earnedMinorUnits = 0;

  let anyFailureInHistory = false;
  let anyGradeBelow2InHistory = false;

  // Track chronological attempts per courseCode for Sec. 10.17.3 (2.5 retake redemption)
  const attemptsByCode = new Map<string, { termOrder: number; units: number; isAcademic: boolean; grade: GradeValue }[]>();

  // Pass 1: Term-level computation
  const computedTerms = sortedTerms.map((term) => {
    let termHonorPoints = 0;
    let termGpaUnits = 0;
    let termDeansLoadUnits = 0;
    let termNonAcadUnits = 0;
    const disqualifiers: string[] = [];

    for (const course of term.courses) {
      if (course.grade === 'DROPPED' || course.grade === 'PENDING') continue;

      // Record attempt for global retention & retake analysis
      const list = attemptsByCode.get(course.code) ?? [];
      list.push({
        termOrder: term.order,
        units: course.units,
        isAcademic: course.isAcademic,
        grade: course.grade,
      });
      attemptsByCode.set(course.code, list);

      // Non-Academic Courses (NSTP, LCLS, SAS, LASARE)
      if (!course.isAcademic && course.category !== 'ACADEMIC_PASS_FAIL') {
        termNonAcadUnits += course.units;
        if (course.grade === 'PASS') {
          earnedNonAcademicUnits += course.units;
        } else if (course.grade === 'FAIL') {
          anyFailureInHistory = true;
          disqualifiers.push(`Failed non-academic course ${course.code}`);
        }
        continue;
      }

      // Sec. 11.5: Academic course graded PASS/FAIL counts toward 12u load, excluded from GPA
      if (course.category === 'ACADEMIC_PASS_FAIL') {
        termDeansLoadUnits += course.units;
        if (course.grade === 'PASS') {
          earnedAcademicUnits += course.units;
        } else if (course.grade === 'FAIL') {
          anyFailureInHistory = true;
          disqualifiers.push(`Failed ${course.code}`);
        }
        continue;
      }

      // Deferred 9.9 (Thesis / Practicum)
      if (course.grade === '9.9') {
        termDeansLoadUnits += course.units;
        disqualifiers.push(`Unresolved 9.9 (Deferred) in ${course.code}`);
        continue;
      }

      // Standard Numeric Academic Course (0.0 – 4.0)
      if (typeof course.grade === 'number') {
        const pts = course.grade * course.units;
        termHonorPoints += pts;
        termGpaUnits += course.units;
        termDeansLoadUnits += course.units;

        totalHonorPoints += pts;
        totalGpaUnits += course.units;

        if (course.grade >= 1.0) {
          earnedAcademicUnits += course.units;
          if (course.category === 'MINOR_ELECTIVE') {
            earnedMinorUnits += course.units;
          }
        }
        if (course.grade < DEANS_LIST_MIN_COURSE_GRADE) {
          anyGradeBelow2InHistory = true;
          disqualifiers.push(`${course.code} grade (${course.grade.toFixed(1)}) < 2.0`);
        }
        if (course.grade === 0.0) {
          anyFailureInHistory = true;
        }
      }
    }

    const rawTGPA = termGpaUnits > 0 ? termHonorPoints / termGpaUnits : null;
    const tgpa = roundDLSUGPA(rawTGPA);

    let deansListTier: SupremeGradeOutput['terms'][number]['deansListTier'] = 'PENDING';
    if (tgpa !== null) {
      if (termDeansLoadUnits < FULL_TIME_MIN_ACADEMIC_UNITS) {
        disqualifiers.unshift(`Load is ${termDeansLoadUnits}u (min 12u required)`);
      }
      if (disqualifiers.length > 0 || tgpa < DEANS_HONORS_CUTOFFS.SECOND_HONORS) {
        deansListTier = 'INELIGIBLE';
      } else if (tgpa >= DEANS_HONORS_CUTOFFS.FIRST_HONORS) {
        deansListTier = 'FIRST_HONORS';
      } else {
        deansListTier = 'SECOND_HONORS';
      }
    }

    return {
      termId: term.termId,
      label: term.label,
      tgpa,
      termHonorPoints,
      termGpaUnits,
      termDeansLoadUnits,
      termNonAcadUnits,
      deansListTier,
      deansDisqualifiers: disqualifiers,
    };
  });

  // Pass 2: CCS 27-Unit Failure Cap & 2.5 Retake Forgiveness (Sec. 10.17.3)
  let accumulatedFailedUnits = 0;
  let forgivenFailedUnits = 0;

  attemptsByCode.forEach((attempts) => {
    let unredeemed = 0;
    for (const att of attempts) {
      if (!att.isAcademic) continue;
      if (att.grade === 0.0) {
        unredeemed += att.units;
      } else if (typeof att.grade === 'number' && att.grade >= RETAKE_REDEMPTION_MIN && unredeemed > 0) {
        forgivenFailedUnits += unredeemed;
        unredeemed = 0;
      }
    }
    accumulatedFailedUnits += unredeemed;
  });

  const rawCGPA = totalGpaUnits > 0 ? totalHonorPoints / totalGpaUnits : null;
  const cgpa = roundDLSUGPA(rawCGPA);

  const remainingAcademicUnits = Math.max(0, config.requiredAcademicUnits - earnedAcademicUnits);
  const retentionCap = FAILURE_CAP_BY_COLLEGE[config.college];
  const inThirtyPercentSafetyNet =
    remainingAcademicUnits <= config.requiredAcademicUnits * RETENTION_REMAINING_UNITS_EXEMPTION_RATIO;
  const isRetentionIneligible = accumulatedFailedUnits >= retentionCap && !inThirtyPercentSafetyNet;

  // Pass 3: University Honors, Jose Rizal Honor Society & Latin Honors (Sec. 11 & 12)
  const gradedTerms = computedTerms.filter((t) => t.tgpa !== null);
  const latestGradedTerm = gradedTerms[gradedTerms.length - 1] ?? null;

  const universityHonorsEligible =
    gradedTerms.length >= UNIVERSITY_HONORS_REQUIREMENTS.MIN_COMPLETED_TERMS &&
    latestGradedTerm !== null &&
    (latestGradedTerm.tgpa ?? 0) >= UNIVERSITY_HONORS_REQUIREMENTS.MIN_TGPA &&
    (cgpa ?? 0) >= UNIVERSITY_HONORS_REQUIREMENTS.MIN_CGPA &&
    !anyGradeBelow2InHistory &&
    !anyFailureInHistory;

  let joseRizalStreakTerms = 0;
  for (const t of gradedTerms) {
    if (t.deansListTier === 'FIRST_HONORS') joseRizalStreakTerms++;
    else break;
  }

  let joseRizalStatus: SupremeGradeOutput['joseRizalStatus'] = 'DISQUALIFIED';
  if (gradedTerms.length === 0) {
    joseRizalStatus = 'ON_TRACK';
  } else if (gradedTerms.length >= 12 && joseRizalStreakTerms === gradedTerms.length) {
    joseRizalStatus = 'FULL_MEMBER';
  } else if (joseRizalStreakTerms >= 6) {
    joseRizalStatus = 'CANDIDATE';
  } else if (joseRizalStreakTerms === gradedTerms.length) {
    joseRizalStatus = 'ON_TRACK';
  }

  // Latin Honors Projection
  let latinHonorsProjection: SupremeGradeOutput['latinHonorsProjection'] = {
    tier: 'NONE',
    label: 'Awaiting Grades',
    disqualified: false,
    reason: 'Add courses and grades to compute graduation standing.',
  };

  if (cgpa !== null) {
    if (anyFailureInHistory) {
      latinHonorsProjection = {
        tier: 'DISQUALIFIED',
        label: 'Disqualified (Sec. 12.4.4)',
        disqualified: true,
        reason: 'Incurred a 0.0 or FAIL grade during stay.',
      };
    } else {
      const matched = LATIN_HONORS_CUTOFFS.find((c) => cgpa >= c.minCGPA);
      latinHonorsProjection = matched
        ? {
            tier: matched.tier,
            label: matched.label,
            disqualified: false,
            reason: `CGPA ${cgpa.toFixed(3)} ≥ ${matched.minCGPA.toFixed(3)} with zero failures`,
          }
        : {
            tier: 'REGULAR',
            label: 'Regular Graduation',
            disqualified: false,
            reason: `CGPA ${cgpa.toFixed(3)} (below 3.200 Honorable Mention cutoff)`,
          };
    }
  }

  return {
    cgpa,
    rawCGPA,
    totalHonorPoints,
    totalGpaUnits,
    earnedAcademicUnits,
    earnedNonAcademicUnits,
    earnedMinorUnits,
    remainingAcademicUnits,
    formattedUnitsProgress: `${earnedAcademicUnits}/${config.requiredAcademicUnits} (${earnedNonAcademicUnits}/${config.requiredNonAcademicUnits})`,
    accumulatedFailedUnits,
    forgivenFailedUnits,
    retentionCap,
    isRetentionIneligible,
    inThirtyPercentSafetyNet,
    terms: computedTerms,
    universityHonorsEligible,
    joseRizalStreakTerms,
    joseRizalStatus,
    latinHonorsProjection,
  };
}
```

---

## 5. End-to-End Worked Example (Verification Test Case)

To verify your implementation of the **Supreme Grade Computer**, feed these exact Year 1 Term 1 entries into `computeSupremeGrades()`:

| Course Code | Auto-Resolved Category | Units | Grade | Honor Points (`Grade × Units`) | Included in TGPA? |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `CBPROG1` | `MAJOR_CORE` | `3` | `3.5` | `10.5` | Yes |
| `CBEMC-1` | `MAJOR_CORE` | `3` | `3.0` | `9.0` | Yes |
| `LBYCBC1` | `LABORATORY` | `2` | `3.5` | `7.0` | Yes |
| `MTH101A` | `MAJOR_CORE` | `5` | `3.0` | `15.0` | Yes |
| `PE1CRDO` | `PHYSICAL_ED` | `2` | `4.0` | `8.0` | Yes |
| `NSTP101` | `NON_ACADEMIC_ZERO` | `(0)` | `PASS` | `0.0` | **No** (Sec. 10.5) |

* **Total Honor Points:** $10.5 + 9.0 + 7.0 + 15.0 + 8.0 = \mathbf{49.5}$
* **Total Academic Units:** $3 + 3 + 2 + 5 + 2 = \mathbf{15\text{ units}}$
* **Raw TGPA:** $\frac{49.5}{15} = \mathbf{3.3000}$
* **Official TGPA (Sec. 10.6):** **`3.300`**
* **Dean's Honors List (Sec. 11.1):** Load is $15\text{u} \ge 12\text{u}$, lowest grade is `3.0` ($\ge 2.0$), `NSTP101` is `PASS`, and TGPA is `3.300` ($3.000\text{–}3.399$) $\implies$ **`SECOND_HONORS` (Dean's Second Honors)**.