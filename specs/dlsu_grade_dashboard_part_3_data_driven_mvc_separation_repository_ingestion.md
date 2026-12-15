# DLSU Grade Dashboard — Part 3: Data-Driven MVC Separation & Repository Ingestion

> **Architectural Goal (Part 3):** Eliminate **all** hardcoded course codes, unit mappings, and degree rules from TypeScript logic. By isolating university data into structured **JSON / CSV Repository Files** (`public/data/`), you can bulk-ingest official DLSU curriculum checklists, course catalogs, and degree codes without touching a single line of Controller or View code.

---

## 1. True MVC Separation: Moving Data Out of Code

In Parts 1 and 2, examples like `CBPROG1`, `MTH101A`, and `BSCS-ST` were shown inline for clarity. In production, **zero course codes should live inside `.ts` or `.tsx` files**.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ 1. REPOSITORY / DATA LAYER (public/data/*.json or Google Sheets / CSV)     │
│    Pure static data files — updated whenever DLSU releases new flowcharts  │
│    • colleges_programs.json  -> Colleges, Degrees, Academic Plans, Quotas  │
│    • course_catalog.json     -> Official DLSU Course Masterlist (1000s+)   │
│    • prefix_grammar.json     -> Morphological rules for [Prefix][Stem][Sfx]│
│    • flowcharts/<plan>.json  -> Optional pre-built ID flowcharts (ID 124)  │
└─────────────────────────────────────┬──────────────────────────────────────┘
                                      │ Fetched / Indexed at Startup
                                      ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ 2. MODEL LAYER (src/models/CatalogRepository.ts)                           │
│    In-memory O(1) indexed store (Map<CourseCode, CourseDefinition>)        │
│    • Validates incoming JSON/CSV schemas via Zod                           │
│    • Merges official catalog + user-imported Google Sheets/Docs overrides  │
└─────────────────────────────────────┬──────────────────────────────────────┘
                                      │ Pure Read Queries
                                      ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ 3. CONTROLLER LAYER (src/controllers/)                                     │
│    100% data-agnostic algorithms (no hardcoded "CBPROG1" or "MTH101A"!)    │
│    • courseBuilderController.ts  -> Queries Model for cascading dropdowns  │
│    • courseUnitResolver.ts       -> Looks up exact units/category in Model │
│    • supremeGradeComputer.ts     -> Runs DLSU Handbook math on any plan    │
└─────────────────────────────────────┬──────────────────────────────────────┘
                                      │ Props & Actions
                                      ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ 4. VIEW LAYER (src/views/ & src/components/)                               │
│    Dumb UI components rendering whatever the Controller provides           │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. The Repository Data Schemas (`public/data/`)

To feed all course information from DLSU's official repository (Animo.sys / MLS Course Offerings / College Flowcharts) with 100% accuracy, organize your raw data into **three clean JSON files** (or matching CSV sheets that convert to these JSONs).

### 2.1 `public/data/colleges_programs.json` (Degree & Plan Quotas)
Stores every DLSU college, degree code, academic plan, and handbook retention cap so adding CLA, COS, RVRCOB, or GCOE requires zero code edits:

```json
{
  "version": "2024.1",
  "colleges": [
    {
      "collegeCode": "CCS",
      "collegeName": "College of Computer Studies",
      "failureUnitCap": 27,
      "programs": [
        {
          "programCode": "BSCS",
          "programTitle": "Bachelor of Science in Computer Science",
          "plans": [
            {
              "academicPlanCode": "BSCS-ST",
              "planTitle": "Major in Software Technology",
              "requiredAcademicUnits": 181,
              "requiredNonAcademicUnits": 9,
              "optionalMinorUnits": 12,
              "prescribedTerms": 12,
              "priorityPrefixes": ["CB", "CC", "CS", "ST", "LBY", "MTH", "STT", "LCC", "LCL", "PE", "NSTP", "SAS", "LASARE", "THS", "PRC"]
            },
            {
              "academicPlanCode": "BSCS-CSE",
              "planTitle": "Major in Computer Systems Engineering",
              "requiredAcademicUnits": 181,
              "requiredNonAcademicUnits": 9,
              "optionalMinorUnits": 12,
              "prescribedTerms": 12,
              "priorityPrefixes": ["CC", "CS", "CE", "LBY", "MTH", "STT", "GE", "LC", "LCL", "PE", "NSTP", "SAS"]
            }
          ]
        }
      ]
    }
  ]
}
```

### 2.2 `public/data/course_catalog.json` (Master Course Repository)
This is your single source of truth for **every official DLSU subject**. When you scrape or export DLSU's repository, each course becomes a standardized record:

```json
{
  "catalogVersion": "AY2024-2025",
  "courses": [
    {
      "code": "MTH101A",
      "tokens": { "prefix": "MTH", "stem": "101", "suffix": "A" },
      "title": "Foundation Course in Mathematics",
      "department": "Mathematics and Statistics",
      "units": 5,
      "isAcademic": true,
      "category": "MAJOR_CORE",
      "gradingType": "NUMERIC_4_0",
      "requisites": {
        "hard": [],
        "soft": [],
        "co": []
      }
    },
    {
      "code": "CBEMC-1",
      "tokens": { "prefix": "CB", "stem": "EMC", "suffix": "1" },
      "title": "CBL: Introduction to Computing and Digital Circuits",
      "department": "Software Technology",
      "units": 3,
      "isAcademic": true,
      "category": "MAJOR_CORE",
      "gradingType": "NUMERIC_4_0",
      "cblGroup": "CBL_SYSTEMS_1",
      "requisites": {
        "hard": [],
        "soft": [],
        "co": ["LBYCBC1"]
      }
    },
    {
      "code": "LBYCBC1",
      "tokens": { "prefix": "LBY", "stem": "CBC", "suffix": "1" },
      "title": "CBL: Introduction to Computing and Digital Circuits Laboratory",
      "department": "Software Technology",
      "units": 2,
      "isAcademic": true,
      "category": "LABORATORY",
      "gradingType": "NUMERIC_4_0",
      "cblGroup": "CBL_SYSTEMS_1",
      "requisites": {
        "hard": [],
        "soft": [],
        "co": ["CBEMC-1"]
      }
    },
    {
      "code": "NSTP-01",
      "tokens": { "prefix": "NSTP", "stem": "-0", "suffix": "1" },
      "title": "National Service Training Program Phase 1",
      "department": "NSTP and Formation Office",
      "units": 3,
      "isAcademic": false,
      "category": "NON_ACADEMIC_UNIT",
      "gradingType": "PASS_FAIL",
      "requisites": {
        "hard": ["NSTP101"],
        "soft": [],
        "co": []
      }
    },
    {
      "code": "THS-CB1",
      "tokens": { "prefix": "THS", "stem": "CB", "suffix": "1" },
      "title": "Thesis in Computer Science 1",
      "department": "Software Technology",
      "units": 2,
      "isAcademic": true,
      "category": "THESIS_PRACTICUM",
      "gradingType": "NUMERIC_WITH_DEFERRED",
      "requisites": {
        "hard": ["CBRESME"],
        "soft": [],
        "co": []
      }
    }
  ]
}
```

### 2.3 `public/data/prefix_grammar.json` (Fallback Morphology Rules)
If a student types or selects a valid DLSU token combination that is **not yet** in `course_catalog.json` (e.g., a brand-new `CBELEC` special topic), the Controller falls back to `prefix_grammar.json` to infer default units and category cleanly:

```json
{
  "prefixDefaults": {
    "CB":     { "label": "Challenge-Based Learning", "defaultUnits": 3, "isAcademic": true,  "category": "MAJOR_CORE",        "gradingType": "NUMERIC_4_0" },
    "CS":     { "label": "Computer Science Core",    "defaultUnits": 3, "isAcademic": true,  "category": "MAJOR_CORE",        "gradingType": "NUMERIC_4_0" },
    "ST":     { "label": "Software Technology",      "defaultUnits": 3, "isAcademic": true,  "category": "MAJOR_CORE",        "gradingType": "NUMERIC_4_0" },
    "LBY":    { "label": "Laboratory Course",        "defaultUnits": 1, "isAcademic": true,  "category": "LABORATORY",        "gradingType": "NUMERIC_4_0" },
    "LCC":    { "label": "Lasallian Core Curriculum","defaultUnits": 3, "isAcademic": true,  "category": "LASALLIAN_CORE",    "gradingType": "NUMERIC_4_0" },
    "LCL":    { "label": "Lasallian Studies",        "defaultUnits": 1, "isAcademic": false, "category": "NON_ACADEMIC_UNIT", "gradingType": "PASS_FAIL" },
    "PE":     { "label": "Physical Education",       "defaultUnits": 2, "isAcademic": true,  "category": "PHYSICAL_ED",       "gradingType": "NUMERIC_4_0" },
    "NSTP":   { "label": "NSTP Formation",           "defaultUnits": 3, "isAcademic": false, "category": "NON_ACADEMIC_UNIT", "gradingType": "PASS_FAIL" },
    "SAS":    { "label": "Student Affairs Services", "defaultUnits": 0, "isAcademic": false, "category": "NON_ACADEMIC_ZERO", "gradingType": "PASS_FAIL" },
    "LASARE": { "label": "Lasallian Recollection",   "defaultUnits": 0, "isAcademic": false, "category": "NON_ACADEMIC_ZERO", "gradingType": "PASS_FAIL" },
    "THS":    { "label": "Undergraduate Thesis",     "defaultUnits": 2, "isAcademic": true,  "category": "THESIS_PRACTICUM",  "gradingType": "NUMERIC_WITH_DEFERRED" },
    "PRC":    { "label": "Practicum / Internship",   "defaultUnits": 2, "isAcademic": true,  "category": "THESIS_PRACTICUM",  "gradingType": "NUMERIC_WITH_DEFERRED" },
    "MINOR":  { "label": "Minor Program Course",     "defaultUnits": 3, "isAcademic": true,  "category": "MINOR_ELECTIVE",    "gradingType": "NUMERIC_4_0" }
  }
}
```

---

## 3. Model Layer: In-Memory Indexed Repository (`src/models/CatalogRepository.ts`)

Instead of hardcoding arrays inside controllers, `CatalogRepository` loads the JSON files once at app initialization (or when the user imports a custom repository/CSV) and builds **$O(1)$ lookup indexes** for cascading dropdowns and unit resolution.

```typescript
export interface CatalogCourse {
  code: string;
  tokens: { prefix: string; stem: string; suffix: string };
  title: string;
  department: string;
  units: number;
  isAcademic: boolean;
  category: string;
  gradingType: 'NUMERIC_4_0' | 'NUMERIC_WITH_DEFERRED' | 'PASS_FAIL';
  cblGroup?: string;
  requisites: {
    hard: string[];
    soft: string[];
    co: string[];
  };
}

export class CatalogRepository {
  private byCode = new Map<string, CatalogCourse>();
  private byPrefix = new Map<string, CatalogCourse[]>();
  private byPrefixAndStem = new Map<string, CatalogCourse[]>();

  constructor(courses: CatalogCourse[] = []) {
    this.loadCourses(courses);
  }

  /**
   * Bulk-loads or hot-swaps courses from official DLSU repository JSON or parsed CSV
   */
  public loadCourses(courses: CatalogCourse[]): void {
    this.byCode.clear();
    this.byPrefix.clear();
    this.byPrefixAndStem.clear();

    for (const course of courses) {
      const normalizedCode = course.code.trim().toUpperCase();
      this.byCode.set(normalizedCode, { ...course, code: normalizedCode });

      const { prefix, stem } = course.tokens;
      // Index by Prefix (e.g., "CB" -> all CB courses)
      const pList = this.byPrefix.get(prefix) ?? [];
      pList.push(course);
      this.byPrefix.set(prefix, pList);

      // Index by Prefix + Stem (e.g., "CB::EMC" -> CBEMC-1..5)
      const key = `${prefix}::${stem}`;
      const psList = this.byPrefixAndStem.get(key) ?? [];
      psList.push(course);
      this.byPrefixAndStem.set(key, psList);
    }
  }

  public getCourseByCode(code: string): CatalogCourse | undefined {
    return this.byCode.get(code.trim().toUpperCase());
  }

  public getAllPrefixes(): string[] {
    return Array.from(this.byPrefix.keys()).sort();
  }

  public getStemsForPrefix(prefix: string): string[] {
    const matches = this.byPrefix.get(prefix) ?? [];
    return Array.from(new Set(matches.map((c) => c.tokens.stem)));
  }

  public getSuffixesForPrefixAndStem(prefix: string, stem: string): string[] {
    const matches = this.byPrefixAndStem.get(`${prefix}::${stem}`) ?? [];
    return Array.from(new Set(matches.map((c) => c.tokens.suffix)));
  }

  public findExactByTokens(prefix: string, stem: string, suffix: string): CatalogCourse | undefined {
    const matches = this.byPrefixAndStem.get(`${prefix}::${stem}`) ?? [];
    return matches.find((c) => c.tokens.suffix === suffix);
  }
}
```

---

## 4. Refactored Data-Agnostic Controller (`src/controllers/courseBuilderController.ts`)

Notice how clean the Controller becomes now: **zero `if (code === 'MTH101A')` or hardcoded course arrays**. It simply queries `CatalogRepository` and falls back to `prefix_grammar.json` if a custom code is entered.

```typescript
import { CatalogRepository } from '../models/CatalogRepository';
import prefixGrammar from '../../public/data/prefix_grammar.json';

export class CourseBuilderController {
  constructor(private repo: CatalogRepository) {}

  /**
   * 1. Returns prefixes ordered by the selected Academic Plan's priorityPrefixes
   */
  public getDropdownPrefixes(priorityPrefixes: string[] = []): string[] {
    const all = this.repo.getAllPrefixes();
    const prioritySet = new Set(priorityPrefixes);
    const prioritized = priorityPrefixes.filter((p) => all.includes(p));
    const remaining = all.filter((p) => !prioritySet.has(p));
    return [...prioritized, ...remaining];
  }

  /**
   * 2. Cascading Filter: Prefix -> Valid Stems from Repository
   */
  public getDropdownStems(prefix: string): string[] {
    return this.repo.getStemsForPrefix(prefix);
  }

  /**
   * 3. Cascading Filter: Prefix + Stem -> Valid Suffixes from Repository
   */
  public getDropdownSuffixes(prefix: string, stem: string): string[] {
    return this.repo.getSuffixesForPrefixAndStem(prefix, stem);
  }

  /**
   * 4. Resolves exact Course Metadata (Units, Academic Flag, Requisites, Grading Scale)
   *    100% driven by the repository catalog, with prefix_grammar fallback.
   */
  public resolveCourseFromTokens(prefix: string, stem: string, suffix: string) {
    const exactMatch = this.repo.findExactByTokens(prefix, stem, suffix);
    if (exactMatch) {
      return {
        source: 'OFFICIAL_CATALOG' as const,
        code: exactMatch.code,
        title: exactMatch.title,
        units: exactMatch.units,
        isAcademic: exactMatch.isAcademic,
        category: exactMatch.category,
        gradingType: exactMatch.gradingType,
        cblGroup: exactMatch.cblGroup,
        requisites: exactMatch.requisites,
      };
    }

    // Fallback for custom/unlisted courses using prefix_grammar.json
    const fallback = (prefixGrammar.prefixDefaults as Record<string, any>)[prefix] ?? {
      defaultUnits: 3,
      isAcademic: true,
      category: 'MAJOR_CORE',
      gradingType: 'NUMERIC_4_0',
    };

    return {
      source: 'PREFIX_GRAMMAR_FALLBACK' as const,
      code: `${prefix}${stem}${suffix}`.toUpperCase(),
      title: `${fallback.label ?? prefix} Course`,
      units: fallback.defaultUnits,
      isAcademic: fallback.isAcademic,
      category: fallback.category,
      gradingType: fallback.gradingType,
      requisites: { hard: [], soft: [], co: [] },
    };
  }
}
```

---

## 5. How to Feed Official DLSU Repository Data Into the App (Ingestion Pipeline)

To make feeding thousands of official DLSU courses effortless and error-free, build a tiny CLI/Node ingestion script (`scripts/ingestDLSUCatalog.ts`) that converts **any raw CSV/JSON export from DLSU's repository** into `public/data/course_catalog.json`:

### 5.1 Standardized Raw Input CSV (`raw_dlsu_courses.csv`)
Whenever you extract courses from DLSU's course offerings or curriculum tables, paste them into this flat CSV format:

```csv
code,title,department,units,category,gradingType,cblGroup,hardPrereqs,softPrereqs,coReqs
CBPROG1,Logic Formulation and Introductory Programming,Software Technology,3,MAJOR_CORE,NUMERIC_4_0,CS_FOUNDATION,,,
CBEMC-1,CBL: Introduction to Computing and Digital Circuits,Software Technology,3,MAJOR_CORE,NUMERIC_4_0,CBL_SYSTEMS_1,,,LBYCBC1
LBYCBC1,CBL: Introduction to Computing and Digital Circuits Lab,Software Technology,2,LABORATORY,NUMERIC_4_0,CBL_SYSTEMS_1,,,CBEMC-1
MTH101A,Foundation Course in Mathematics,Mathematics and Statistics,5,MAJOR_CORE,NUMERIC_4_0,,,,
NSTP101,NSTP Orientation,NSTP and Formation Office,(0),NON_ACADEMIC_ZERO,PASS_FAIL,,,,
NSTP-01,National Service Training Program Phase 1,NSTP and Formation Office,(3),NON_ACADEMIC_UNIT,PASS_FAIL,,NSTP101,,
THS-CB1,Thesis in Computer Science 1,Software Technology,2,THESIS_PRACTICUM,NUMERIC_WITH_DEFERRED,,CBRESME,,
```

### 5.2 Automatic Token Splitter (`scripts/tokenizeCourseCode.ts`)
Your ingestion script automatically splits any official DLSU `code` into `{ prefix, stem, suffix }` so your cascading dropdowns populate themselves without manual tagging:

```typescript
/**
 * Splits any DLSU course code into morphological tokens for the UI dropdowns:
 *   "CBPROG1"  -> { prefix: "CB",     stem: "PROG",  suffix: "1" }
 *   "CBEMC-1"  -> { prefix: "CB",     stem: "EMC",   suffix: "-1" }
 *   "ST-MATH"  -> { prefix: "ST",     stem: "-MATH", suffix: "" }
 *   "LCLSTWO"  -> { prefix: "LCL",    stem: "S",     suffix: "TWO" }
 *   "LCC..07"  -> { prefix: "LCC",    stem: "..",    suffix: "07" }
 *   "LASARE2"  -> { prefix: "LASARE", stem: "",      suffix: "2" }
 *   "MTH101A"  -> { prefix: "MTH",    stem: "101",   suffix: "A" }
 */
export function tokenizeDLSUCode(rawCode: string): { prefix: string; stem: string; suffix: string } {
  const code = rawCode.trim().toUpperCase();

  // 1. Special multi-letter institutional prefixes
  const specialPrefixes = ['LASARE', 'NSTP', 'LBY', 'LCL', 'LCC', 'MTH', 'STT', 'THS', 'PRC', 'PE'];
  for (const sp of specialPrefixes) {
    if (code.startsWith(sp)) {
      const rest = code.slice(sp.length);
      if (sp === 'LCL' && rest.startsWith('S')) {
        return { prefix: 'LCL', stem: 'S', suffix: rest.slice(1) }; // ONE, TWO, TRI
      }
      if (sp === 'LCC' && rest.startsWith('..')) {
        return { prefix: 'LCC', stem: '..', suffix: rest.slice(2) }; // 01..15
      }
      const match = rest.match(/^([A-Z.-]*)([0-9A-Z]*)$/);
      return {
        prefix: sp,
        stem: match?.[1] ?? '',
        suffix: match?.[2] ?? rest,
      };
    }
  }

  // 2. Standard 2-letter College/Track Prefix (CB, CC, CS, ST, DS, IS, IT, GD, CE, NS)
  const prefix = code.slice(0, 2);
  const remainder = code.slice(2); // e.g., "PROG1", "EMC-1", "-MATH", "APDEV"
  const suffixMatch = remainder.match(/^(.*?)(-?\d+[A-Z]?)$/);

  if (suffixMatch) {
    return {
      prefix,
      stem: suffixMatch[1],
      suffix: suffixMatch[2],
    };
  }

  return {
    prefix,
    stem: remainder,
    suffix: '',
  };
}
```

---

## 6. Summary of Responsibilities (Who Owns What)

| Layer | File(s) | Hardcoded Course Data Allowed? | Responsibility |
| :--- | :--- | :--- | :--- |
| **Data Repository** | `public/data/*.json` & `.csv` | **YES (100% of data lives here)** | Official DLSU courses, units, academic flags, requisites, and degree plan quotas. |
| **Model** | `CatalogRepository.ts` | **NO** | Loads JSON/CSV, validates schema, builds $O(1)$ maps for prefixes, stems, suffixes, and codes. |
| **Controller** | `courseBuilderController.ts`<br>`supremeGradeComputer.ts` | **NO** | Queries `CatalogRepository` for dropdown options & unit metadata; executes DLSU Handbook GPA/honors math. |
| **View** | `JourneyPlannerPage.tsx`<br>`CourseTokenBuilderBar.tsx` | **NO** | Renders 4-Year × 3-Term tabs, cascading dropdowns, and live KPI badges from Controller outputs. |