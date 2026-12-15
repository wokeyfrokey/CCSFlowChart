# DLSU Grade Dashboard — Part 1 UI & Course Builder Architecture

> **Scope (Part 1):** Singular **4-Year × 3-Term Journey Page**, **Total Units & Curriculum Variables Tab Bar**, **DLSU Degree / Academic Plan Dropdowns**, and the **Model/Controller-Driven Course Code Token Builder (`[Prefix] + [Root/Stem] + [Suffix]`)** with cascading prefix-to-course filtering.
> **References:**
> - *DLSU Undergraduate Degree Codes & Academic Plans* (`admissions/undergraduate/undergraduate-degree-codes`)
> - *DLSU College of Computer Studies Undergraduate Degree Programs* (`colleges/ccs/undergraduate-degree-programs`)
> - *DLSU BSCS ID 124 Flowchart (AY 2024–2028)* & *Student Handbook (2021–2025)*

---

## 1. MVC Separation of Concerns (Keeping Course Rules Out of the View)

To prevent UI components from becoming bloated with DLSU naming exceptions (e.g., hyphenated codes like `CBEMC-1` vs. unhyphenated `CBPROG1`, parenthesized non-academic units `(3)`, or CBL `CB` vs. legacy `CC`/`CS` prefixes), all course-code grammar and program mappings live in the **Model & Controller**, never inside React JSX views:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ MODEL LAYER (src/models/)                                               │
│  • dlsuDegreePrograms.ts   -> Colleges, Degree Codes (BSCS-ST, BSDS...)   │
│  • courseTaxonomy.ts       -> Valid Prefixes, Stems, Suffixes, Units    │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ CONTROLLER LAYER (src/controllers/courseBuilderController.ts)           │
│  • getAvailablePrefixes(degreeCode)                                     │
│  • getValidStemsForPrefix(prefix)   <-- Cascading Filter Logic!         │
│  • getValidSuffixes(prefix, stem)                                       │
│  • assembleCourseCode({ prefix, stem, suffix }) -> "CBAPDEV" | "LCS-TWO"│
│  • validateCurriculumQuotas(terms, degreeRules) -> 181(9) unit check    │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ (Pure props & event callbacks only)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ VIEW LAYER (src/views/JourneyPlannerPage.tsx)                           │
│  • Header & Degree Selector Dropdowns                                   │
│  • Curriculum Variables & Total Units Tab Strip                         │
│  • Tokenized Course Builder Bar: [Prefix ▼] [Stem ▼] [Suffix ▼]         │
│  • 4-Year × 3-Term Journey Matrix (12 Term Columns / Tabs)              │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Model Layer: DLSU Degree Programs & Course Code Taxonomy

### 2.1 DLSU Academic Programs & Academic Plans (`src/models/dlsuDegreePrograms.ts`)

Per DLSU’s official degree structure, every student belongs to an **Academic Program** (degree earned) and an **Academic Plan** (major/specialization), which dictates their required unit breakdown:

```typescript
export interface DegreeProgramSpec {
  collegeCode: 'CCS' | 'GCOE' | 'COS' | 'RVRCOB' | 'CLA' | 'SOE' | 'BAGCED';
  programCode: string;        // e.g., "BSCS", "BSDS", "BSIS", "BSIT", "BSIET"
  academicPlanCode: string;   // e.g., "BSCS-ST", "BSCS-CSE", "BSCS-NIS", "BSCS-MSCS"
  title: string;
  requiredAcademicUnits: number;     // e.g., 181 for BSCS
  requiredNonAcademicUnits: number;  // e.g., 9 -> NSTP(6) + LCLS(3)
  defaultPrefixes: string[];         // Priority course prefixes surfaced first
}

export const DLSU_CCS_PROGRAMS: DegreeProgramSpec[] = [
  {
    collegeCode: 'CCS',
    programCode: 'BSCS',
    academicPlanCode: 'BSCS-ST',
    title: 'BS in Computer Science — Major in Software Technology',
    requiredAcademicUnits: 181,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['CB', 'CC', 'CS', 'ST', 'LBY', 'MTH', 'STT', 'LCC', 'LCL', 'PE', 'NSTP', 'SAS', 'LASARE', 'THS', 'PRC'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSCS',
    academicPlanCode: 'BSCS-CSE',
    title: 'BS in Computer Science — Major in Computer Systems Engineering',
    requiredAcademicUnits: 181,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['CC', 'CS', 'CE', 'LBY', 'MTH', 'STT', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSCS',
    academicPlanCode: 'BSCS-NIS',
    title: 'BS in Computer Science — Major in Network and Information Security',
    requiredAcademicUnits: 181,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['CC', 'CS', 'NS', 'LBY', 'MTH', 'STT', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSCS-MSCS',
    academicPlanCode: 'BSCS-MSCS',
    title: 'BS (Honors) in Computer Science and MS in Computer Science (Ladderized)',
    requiredAcademicUnits: 199,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['CB', 'CC', 'CS', 'ST', 'LBY', 'MTH', 'STT', 'LCC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSDS',
    academicPlanCode: 'BSDS',
    title: 'BS in Data Science',
    requiredAcademicUnits: 180,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['DS', 'CC', 'CS', 'MTH', 'STT', 'LBY', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSIS',
    academicPlanCode: 'BSIS',
    title: 'BS in Information Systems',
    requiredAcademicUnits: 180,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['IS', 'CC', 'IT', 'ACC', 'MGT', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSIT',
    academicPlanCode: 'BSIT',
    title: 'BS in Information Technology',
    requiredAcademicUnits: 180,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['IT', 'CC', 'NS', 'LBY', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSIET',
    academicPlanCode: 'BSIET-GD',
    title: 'BS in Interactive Entertainment — Major in Game Development',
    requiredAcademicUnits: 180,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['GD', 'CC', 'CS', 'ART', 'LBY', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
  {
    collegeCode: 'CCS',
    programCode: 'BSIET',
    academicPlanCode: 'BSIET-GAD',
    title: 'BS in Interactive Entertainment — Major in Game Art and Design',
    requiredAcademicUnits: 180,
    requiredNonAcademicUnits: 9,
    defaultPrefixes: ['GA', 'CC', 'ART', 'GD', 'GE', 'LC', 'LCL', 'PE', 'NSTP', 'SAS'],
  },
];
```

### 2.2 DLSU Course Code Morphological Anatomy (`[Prefix] + [Stem] + [Suffix]`)

DLSU course codes follow a deterministic 3-part token structure (`7–8` characters total):

| Token Slot | Role in DLSU Nomenclature | Examples from CCS & Lasallian Core |
| :--- | :--- | :--- |
| **1. Prefix (`prefix`)** | College, Curriculum Track, or Delivery Mode | `CB` *(Challenge-Based)*, `CC` *(Common Computing)*, `CS` *(CompSci)*, `ST` *(Software Tech)*, `LBY` *(Laboratory)*, `MTH` *(Math)*, `STT` *(Statistics)*, `LCC` *(Lasallian Core)*, `LCL` *(Lasallian Studies)*, `PE` *(PhysEd)*, `NSTP`, `SAS`, `LASARE`, `THS`, `PRC` |
| **2. Root / Stem (`stem`)** | Subject Domain or Course Identifier | `PROG` *(Programming)*, `APDEV` *(Web App Dev)*, `EMC` *(Embodied/Circuits)*, `DSALG` *(Data Struct/Algo)*, `MATH` *(Calculus/Linear Alg)*, `SONE` / `STWO` / `STRI` *(Lasallian Studies)*, `..` *(Placeholder Slot)* |
| **3. Suffix / Affix (`suffix`)** | Sequence Number, Level, or Track Modifier | `1`, `2`, `3`, `-1`, `-2`, `A` *(Foundation)*, `01`, `03`, `1000`, `2000`, `3000`, `-CB1`, `-CB2`, `-CB3`, `SCI` |

```typescript
export interface CourseTokenRule {
  prefix: string;
  prefixLabel: string;
  joiner: '' | '-'; // e.g., '' for CBAPDEV / LCLSTWO, '-' for ST-MATH / THS-CB1
  allowedStems: {
    stem: string;
    titleTemplate: string;
    defaultUnits: number;
    isAcademic: boolean;
    allowedSuffixes: string[];
    suffixJoiner?: '' | '-'; // Override joiner before suffix (e.g. CBEMC + '-' + '1')
  }[];
}

export const DLSU_COURSE_TAXONOMY: CourseTokenRule[] = [
  {
    prefix: 'CB',
    prefixLabel: 'CB — Challenge-Based Learning (ID 124)',
    joiner: '',
    allowedStems: [
      { stem: 'PROG', titleTemplate: 'Programming {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2', '3'] },
      { stem: 'APDEV', titleTemplate: 'Web Application Development', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'INFOM', titleTemplate: 'Information Management', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'DSALG', titleTemplate: 'Data Structures and Algorithms', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ALGCM', titleTemplate: 'Algorithms and Complexity', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ARCHI', titleTemplate: 'Computer Architecture and Organization', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'OPESY', titleTemplate: 'Introduction to Operating Systems', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'INTSY', titleTemplate: 'Introduction to Intelligent Systems', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ADVAI', titleTemplate: 'Advanced Intelligent Systems', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'DATSI', titleTemplate: 'Data Science', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'SWEG', titleTemplate: 'Software Engineering {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2'] },
      { stem: 'SECDV', titleTemplate: 'Secure Web Development', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'CLOUD', titleTemplate: 'Cloud Computing', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'RESME', titleTemplate: 'CS Research Methods', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'EMC', titleTemplate: 'CBL: Computing & Agents {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2', '3', '4', '5'], suffixJoiner: '-' },
      { stem: 'INOV', titleTemplate: 'Innovation & Design {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2', '3', '4'] },
      { stem: 'ELEC', titleTemplate: 'CS Elective {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2', '3'] },
      { stem: 'SELEC', titleTemplate: 'CS Free Elective', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ETHIC', titleTemplate: 'Ethics (LCC..07)', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ARTAP', titleTemplate: 'Art Appreciation (LCC..01)', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'STSOC', titleTemplate: 'Science, Technology, and Society (LCC..02)', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'WORLD', titleTemplate: 'The Contemporary World (LCC..04)', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'PCOMM', titleTemplate: 'Purposive Communication (LCC..05)', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ASEAN', titleTemplate: 'The Filipino and ASEAN (LCC..09)', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'PHYSX', titleTemplate: 'Physics for Electronics', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
    ],
  },
  {
    prefix: 'CS',
    prefixLabel: 'CS — Computer Science Core',
    joiner: '',
    allowedStems: [
      { stem: 'MATH', titleTemplate: 'CS Calculus / Linear Algebra {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2'] },
      { stem: 'ALGCM', titleTemplate: 'Algorithms and Complexity', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ARCH', titleTemplate: 'Computer Organization & Architecture {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['1', '2'] },
      { stem: 'OPESY', titleTemplate: 'Introduction to Operating Systems', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'INTSY', titleTemplate: 'Introduction to Intelligent Systems', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'NETWK', titleTemplate: 'Introduction to Computer Networks', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'SWENG', titleTemplate: 'Software Engineering', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'SECDV', titleTemplate: 'Secure Web Development', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'ADPRG', titleTemplate: 'Advanced Programming & Theory of Languages', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'MODEL', titleTemplate: 'Statistical Modeling and Simulation', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
    ],
  },
  {
    prefix: 'ST',
    prefixLabel: 'ST — Software Technology Track',
    joiner: '-',
    allowedStems: [
      { stem: 'MATH', titleTemplate: 'Integral Calculus for CS Students', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'SWENG', titleTemplate: 'Software Engineering Special Topics', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['', '1', '2'] },
      { stem: 'HCI', titleTemplate: 'Human-Computer Interaction', defaultUnits: 3, isAcademic: true, allowedSuffixes: [''] },
    ],
  },
  {
    prefix: 'LBY',
    prefixLabel: 'LBY — Laboratory Course',
    joiner: '',
    allowedStems: [
      { stem: 'CBC', titleTemplate: 'CBL Circuits / Networks / Digital Lab {suffix}', defaultUnits: 2, isAcademic: true, allowedSuffixes: ['1', '2', '3'] },
      { stem: 'ARCH', titleTemplate: 'Computer Architecture Lab', defaultUnits: 1, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'TRN', titleTemplate: 'Electronics Circuits Lab {suffix}', defaultUnits: 1, isAcademic: true, allowedSuffixes: ['1', '2', '3'] },
    ],
  },
  {
    prefix: 'LCL',
    prefixLabel: 'LCL — Lasallian Studies (Non-Academic)',
    joiner: '',
    allowedStems: [
      { stem: 'S', titleTemplate: 'Lasallian Studies ({suffix})', defaultUnits: 1, isAcademic: false, allowedSuffixes: ['ONE', 'TWO', 'TRI'] },
    ],
  },
  {
    prefix: 'LCC',
    prefixLabel: 'LCC — Lasallian Core Curriculum',
    joiner: '..',
    allowedStems: [
      { stem: '', titleTemplate: 'Lasallian Core Curriculum {suffix}', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'] },
    ],
  },
  {
    prefix: 'MTH',
    prefixLabel: 'MTH — Mathematics Department',
    joiner: '',
    allowedStems: [
      { stem: '101', titleTemplate: 'Foundation Course in Mathematics', defaultUnits: 5, isAcademic: true, allowedSuffixes: ['A'] },
    ],
  },
  {
    prefix: 'STT',
    prefixLabel: 'STT — Statistics Department',
    joiner: '',
    allowedStems: [
      { stem: '101', titleTemplate: 'Foundation Course in Statistics', defaultUnits: 3, isAcademic: true, allowedSuffixes: ['A'] },
    ],
  },
  {
    prefix: 'PE',
    prefixLabel: 'PE — Physical Education',
    joiner: '',
    allowedStems: [
      { stem: '1CRDO', titleTemplate: 'Cardio Fitness', defaultUnits: 2, isAcademic: true, allowedSuffixes: [''] },
      { stem: '2FTEX', titleTemplate: 'Functional Exercise', defaultUnits: 2, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'THREE', titleTemplate: 'Physical Education 3', defaultUnits: 2, isAcademic: true, allowedSuffixes: [''] },
      { stem: 'DFOUR', titleTemplate: 'Physical Education 4', defaultUnits: 2, isAcademic: true, allowedSuffixes: [''] },
    ],
  },
  {
    prefix: 'NSTP',
    prefixLabel: 'NSTP — National Service Training (Non-Academic)',
    joiner: '',
    allowedStems: [
      { stem: '101', titleTemplate: 'NSTP General Orientation', defaultUnits: 0, isAcademic: false, allowedSuffixes: [''] },
      { stem: '-0', titleTemplate: 'NSTP Phase {suffix}', defaultUnits: 3, isAcademic: false, allowedSuffixes: ['1', '2'] },
    ],
  },
  {
    prefix: 'SAS',
    prefixLabel: 'SAS — Student Affairs Services (Non-Academic)',
    joiner: '',
    allowedStems: [
      { stem: '', titleTemplate: 'Student Affairs Services {suffix}', defaultUnits: 0, isAcademic: false, allowedSuffixes: ['1000', '2000', '3000'] },
    ],
  },
  {
    prefix: 'LASARE',
    prefixLabel: 'LASARE — Lasallian Recollection (Non-Academic)',
    joiner: '',
    allowedStems: [
      { stem: '', titleTemplate: 'Lasallian Recollection {suffix}', defaultUnits: 0, isAcademic: false, allowedSuffixes: ['1', '2', '3'] },
    ],
  },
  {
    prefix: 'THS',
    prefixLabel: 'THS — Undergraduate Thesis',
    joiner: '-',
    allowedStems: [
      { stem: 'CB', titleTemplate: 'Thesis in Computer Science {suffix}', defaultUnits: 2, isAcademic: true, allowedSuffixes: ['1', '2', '3'] },
    ],
  },
  {
    prefix: 'PRC',
    prefixLabel: 'PRC — Practicum / Internship',
    joiner: '',
    allowedStems: [
      { stem: 'CC0', titleTemplate: 'Practicum Orientation', defaultUnits: 1, isAcademic: true, allowedSuffixes: ['1'] },
      { stem: 'CSCI', titleTemplate: 'Practicum for CS Students', defaultUnits: 2, isAcademic: true, allowedSuffixes: [''] },
    ],
  },
];
```

---

## 3. Controller Layer: Cascading Dropdown & Code Assembly Logic (`src/controllers/courseBuilderController.ts`)

The View never filters arrays or concatenates strings directly. Instead, it calls pure controller functions whenever a dropdown selection changes:

```typescript
import { DLSU_COURSE_TAXONOMY, CourseTokenRule } from '../models/courseTaxonomy';

export interface TokenSelection {
  prefix: string;
  stem: string;
  suffix: string;
  customOverride?: string; // Fallback for unlisted electives/minors (e.g., "MINOR1")
}

/**
 * 1. Cascading Filter: Choosing [Prefix] returns ONLY valid [Stems] for that prefix.
 *    Example: prefix = "CB" -> returns ["PROG", "APDEV", "INFOM", "EMC", ...]
 *    Example: prefix = "LCL" -> returns ["S"] (which pairs with "ONE", "TWO", "TRI")
 */
export function getStemsForPrefix(prefix: string): CourseTokenRule['allowedStems'] {
  const rule = DLSU_COURSE_TAXONOMY.find((r) => r.prefix === prefix);
  return rule ? rule.allowedStems : [];
}

/**
 * 2. Cascading Filter: Choosing [Prefix] + [Stem] returns ONLY valid [Suffixes].
 *    Example: ("CB", "EMC") -> ["1", "2", "3", "4", "5"]
 *    Example: ("LCL", "S")  -> ["ONE", "TWO", "TRI"]
 *    Example: ("CB", "APDEV") -> [""] (no suffix needed)
 */
export function getSuffixesForPrefixAndStem(prefix: string, stem: string): string[] {
  const stems = getStemsForPrefix(prefix);
  const match = stems.find((s) => s.stem === stem);
  return match ? match.allowedSuffixes : [];
}

/**
 * 3. Deterministic Code & Metadata Assembler
 *    Combines (prefix, stem, suffix) using DLSU hyphenation/punctuation rules:
 *      • ("CB", "APDEV", "")      -> "CBAPDEV"
 *      • ("CB", "EMC", "1")       -> "CBEMC-1"
 *      • ("ST", "MATH", "")       -> "ST-MATH"
 *      • ("LCL", "S", "TWO")      -> "LCLSTWO"
 *      • ("LCC", "", "07")        -> "LCC..07"
 */
export function assembleCourseDraft(selection: TokenSelection) {
  if (selection.customOverride && selection.customOverride.trim().length > 0) {
    return {
      code: selection.customOverride.trim().toUpperCase(),
      suggestedTitle: 'Custom / Elective Course',
      defaultUnits: 3,
      isAcademic: true,
    };
  }

  const rule = DLSU_COURSE_TAXONOMY.find((r) => r.prefix === selection.prefix);
  if (!rule) {
    return { code: '', suggestedTitle: '', defaultUnits: 3, isAcademic: true };
  }

  const stemRule = rule.allowedStems.find((s) => s.stem === selection.stem) || rule.allowedStems[0];
  const stemPart = stemRule ? stemRule.stem : '';
  const suffixPart = selection.suffix ?? '';
  const suffixJoiner = stemRule?.suffixJoiner ?? '';

  const assembledCode = `${rule.prefix}${rule.joiner}${stemPart}${
    suffixPart ? `${suffixJoiner}${suffixPart}` : ''
  }`;

  const suggestedTitle = stemRule
    ? stemRule.titleTemplate.replace('{suffix}', suffixPart).trim()
    : '';

  return {
    code: assembledCode,
    suggestedTitle,
    defaultUnits: stemRule?.defaultUnits ?? 3,
    isAcademic: stemRule?.isAcademic ?? true,
  };
}
```

---

## 4. Singular Page Layout Blueprint (4 Years × 3 Terms Journey)

This single-page workspace uses a **3-tier vertical layout** so students can configure their degree, inspect total units & setup variables via tabs, build subjects using the `[Prefix][Stem][Suffix]` bar, and view their entire **12-term Lasallian journey** at once.

```
+---------------------------------------------------------------------------------------------------+
| TIER 1: GLOBAL HEADER & DEGREE CONTEXT BAR                                                        |
| [DLSU Green Crest]  College: [CCS ▼]   Degree Program: [BSCS ▼]   Academic Plan: [BSCS-ST ▼]      |
|                     ID Batch: [ID 124 (2024–2028) ▼]              [Import Sheet/Doc] [Export]     |
+---------------------------------------------------------------------------------------------------+
| TIER 2: SETUP VARIABLES & TOTAL UNITS TAB BAR (Switchable Inspector Strip)                        |
| [ 📊 Total Units & Quotas ]  [ 🧩 Course Code Builder ]  [ 🎓 Honors & Retention ]  [ ⚡ Quick Fill ]|
| ------------------------------------------------------------------------------------------------- |
| Active Tab Content (Example: "Total Units & Quotas" + "Course Code Builder" docked side-by-side):  |
|  • Academic Units: 156 / 181 u  |  Non-Acad Units: (9) / (9) u  |  Minor Units: 0 / 12 u          |
|  • CGPA: 3.542 (Cum Laude Track)|  CCS Failure Cap: 0 / 27 u    |  Remaining Units: 25 u          |
|  • Add Subject Bar: Target Term [Y2•T1 ▼] | [CB ▼] + [APDEV ▼] + [— ▼] => "CBAPDEV" (3u Acad) [+] |
+---------------------------------------------------------------------------------------------------+
| TIER 3: THE 4-YEAR × 3-TERM LASALLIAN JOURNEY MATRIX (Full 12-Term Horizontal / Grouped Grid)     |
|                                                                                                   |
|  ┌─────────── YEAR 1 (AY 2024–2025) ───────────┐  ┌─────────── YEAR 2 (AY 2025–2026) ───────────┐  |
|  │ [Term 1: 15u]  [Term 2: 19(3)] [Term 3: 17(3)] │  │ [Term 1: 17u]  [Term 2: 17(1)] [Term 3: 18u] │  |
|  │  TGPA: 3.600    TGPA: 3.474     TGPA: 3.529  │  │  TGPA: 3.412    TGPA: —         TGPA: —    │  |
|  │  ★ 1st DL       ★ 1st DL        ★ 1st DL     │  │  ★ 1st DL       Pending         Pending    │  |
|  │  ┌──────────┐   ┌──────────┐    ┌──────────┐ │  │  ┌──────────┐   ┌──────────┐    ┌──────────┐ │  |
|  │  │CBPROG1 3u│   │CBPROG2 3u│    │CBDSALG 3u│ │  │  │CBPROG3 3u│   │CBCLOUD 3u│    │CBOPESY 3u│ │  |
|  │  │   [3.5]  │   │   [3.5]  │    │   [4.0]  │ │  │  │   [3.5]  │   │  [PEND]  │    │  [PEND]  │ │  |
|  │  └──────────┘   └──────────┘    └──────────┘ │  │  └──────────┘   └──────────┘    └──────────┘ │  |
|  │  ...            ...             ...          │  │  ...            ...             ...          │  |
|  └──────────────────────────────────────────────┘  └──────────────────────────────────────────────┘  |
|  ┌─────────── YEAR 3 (AY 2026–2027) ───────────┐  ┌───────── FINAL YEAR (AY 2027–2028) ─────────┐  |
|  │ [Term 1: 18(1)] [Term 2: 15u]  [Term 3: 14u] │  │ [Term 1: 14u]  [Term 2: 15(1)] [Term 3: 2u]  │  |
|  └──────────────────────────────────────────────┘  └──────────────────────────────────────────────┘  |
+---------------------------------------------------------------------------------------------------+
```

---

## 5. Detailed UI Component Specifications

### 5.1 Tier 1 — Cascading DLSU Degree & Plan Dropdowns
* **Dropdown 1 — College:** Defaults to `College of Computer Studies (CCS)` (extensible to `GCOE`, `COS`, `RVRCOB`, `CLA`, `SOE`, `BAGCED`).
* **Dropdown 2 — Degree Program:** Filters by selected College (`BSCS`, `BSCS-MSCS`, `BSDS`, `BSIS`, `BSIT`, `BSIET`).
* **Dropdown 3 — Academic Plan / Specialization:** Filters by Degree Program (e.g., selecting `BSCS` populates `Software Technology (BSCS-ST)`, `Computer Systems Engineering (BSCS-CSE)`, and `Network & Information Security (BSCS-NIS)`).
* **Automatic Re-Calibration:** Changing the Academic Plan automatically updates the **Target Academic Units** (`181` vs. `180` vs. `199`) and re-orders the Course Code Builder’s priority prefixes (`CB` first for ID 124 `BSCS-ST`; `CC`/`CS`/`CE` first for `BSCS-CSE`).

### 5.2 Tier 2 — Setup Variables & Total Units Tab Strip
Instead of cluttering the screen with static boxes, Tier 2 provides **4 focused configuration & telemetry tabs** right above the 4-year grid:

1. **`Total Units & Curriculum Setup` Tab:**
   * Displays live counters vs. curriculum requirements:
     * **Academic Units:** `Earned / Required` (e.g., `181` default, editable if student shifts or takes a `12-unit` Minor).
     * **Non-Academic Units `( )`:** `Earned / Required` (e.g., `(9)` covering `NSTP-01 (3)`, `NSTP-02 (3)`, `LCLSONE (1)`, `LCLSTWO (1)`, `LCLSTRI (1)`).
     * **Zero-Unit Milestones:** Tracks completion of `NSTP101 (0)`, `SAS1000–3000 (0)`, and `LASARE1–3 (0)`.
     * **Optional Minor Toggle:** Checkbox (`+12 Units`) that unlocks `MINOR1`–`MINOR4` slots in Year 3–4.
2. **`Course Code Token Builder` Tab (Always pinned or 1-click accessible):**
   * **Step 1 — Target Term Selector:** `[Year 1 • T1 ▼]` through `[Final Year • T3 ▼]`.
   * **Step 2 — Token Dropdown Triad:**
     * `[Prefix ▼]`: e.g., `CB`, `CS`, `ST`, `LBY`, `LCC`, `LCL`, `MTH`, `STT`, `PE`, `NSTP`, `SAS`, `LASARE`, `THS`, `PRC` *(plus a `Custom` option)*.
     * `[Root / Stem ▼]`: Dynamically populated via `getStemsForPrefix(prefix)`. Disabled until a Prefix is chosen; auto-selects the first valid stem when Prefix changes.
     * `[Suffix / Affix ▼]`: Dynamically populated via `getSuffixesForPrefixAndStem(prefix, stem)`. Automatically hides or shows `(None)` if the course takes no suffix (like `CBAPDEV`).
   * **Step 3 — Live Preview Pill & Unit/Grade Initializer:**
     * Shows assembled code badge (`CBAPDEV` or `LCLSTWO`), auto-filled course title, editable **Units** input (with `Academic` vs. `(Non-Academic)` toggle), and initial **Grade** selector (`PENDING` or `4.0`–`0.0` / `P` / `F`).
     * Clicking **`+ Add to Term`** dispatches `addCourseToTerm()` to the store.
3. **`Honors & Retention Telemetry` Tab:**
   * Displays live **CGPA** (4-to-3 decimal rounded), **CCS 27-Unit Failure Meter** (with `2.5+` retake forgiveness indicator and `≤ 30%` remaining units safety net), **Dean's List** count, **University Honors** eligibility, **Jose Rizal Honor Society** streak, and **Latin Honors** projection.
4. **`Templates & Import/Export` Tab:**
   * One-click presets (e.g., *Load Blank 4-Year Grid*, *Load BSCS ID 124 Template*), **Google Sheets CSV Importer**, and **Google Docs Table Importer**.

### 5.3 Tier 3 — The 4-Year × 3-Term Journey Grid
* **Visual Hierarchy:** Grouped into **4 Year Super-Headers** (`Year 1`, `Year 2`, `Year 3`, `Final Year`), each subdivided into **3 Term Columns** (`T1`, `T2`, `T3`) = **12 Term Columns total**.
* **Responsive View Toggle:**
  * **Macro Matrix Mode (Default):** Side-by-side horizontal board showing all 4 years and 12 terms simultaneously with SVG prerequisite arrows.
  * **Focused Year / Term Mode:** Collapses to a single Year (3 columns) or single Term tab for distraction-free mobile/laptop grade entry.
* **Course Card Anatomy (Inside Each Term Column):**
  * **Left Accent Stripe:** Emerald (`Passed`), Rose (`Failed 0.0`), Amber (`Deferred 9.9`), Slate (`Pending`), or Dashed (`Locked — Missing Hard Prereq`).
  * **Header Line:** `Course Code` (bold monospace, e.g., `CBEMC-1`) + `Units` (`3u` or `(3u)`).
  * **Body Line:** Truncated Course Title with hover tooltip.
  * **Inline Grade Selector:** Direct dropdown on the card (`4.0`, `3.5`, `3.0`, `2.5`, `2.0`, `1.5`, `1.0`, `0.0`, `9.9`, `P`, `F`, `PENDING`) so students can update grades without opening a modal—while clicking the card's **Inspect/Retake** icon opens the detailed prerequisite & retake log drawer.

---

## 6. View-to-Controller Interaction Contract (React Props Interface)

To enforce strict separation between View and Controller, `CourseTokenBuilderBar.tsx` only receives pure data and callbacks:

```typescript
export interface CourseTokenBuilderProps {
  selectedPlan: DegreeProgramSpec;
  terms: { termId: string; label: string }[];
  availablePrefixes: { prefix: string; prefixLabel: string }[];
  // Controller-resolved options based on current prefix/stem selection
  availableStems: { stem: string; titleTemplate: string }[];
  availableSuffixes: string[];
  // Current controlled token state
  selection: TokenSelection;
  assembledPreview: {
    code: string;
    suggestedTitle: string;
    defaultUnits: number;
    isAcademic: boolean;
  };
  // Event handlers delegated back to Controller/Store
  onPrefixChange: (newPrefix: string) => void;
  onStemChange: (newStem: string) => void;
  onSuffixChange: (newSuffix: string) => void;
  onCustomCodeChange: (rawCode: string) => void;
  onSubmitCourse: (payload: {
    termId: string;
    code: string;
    name: string;
    units: number;
    isAcademic: boolean;
    grade: GradeValue;
  }) => void;
}
```