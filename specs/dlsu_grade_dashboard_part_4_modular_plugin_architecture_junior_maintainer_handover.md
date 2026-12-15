# DLSU Grade Dashboard — Part 4: Modular Plugin Architecture & Junior Maintainer Handover

> **Design Philosophy (Part 4):** You are graduating next year, so your juniors must be able to add entire colleges (GCOE, RVRCOB, COS, CLA, SOE, BAGCED), onboard new ID batches (`ID 125`, `ID 126`+), or patch revised flowcharts **without reading or editing the core React/TypeScript engine**.
> **Core Rule:** *Configuration over Code.* Every university policy, college retention cap, degree flowchart, and course catalog is a self-contained **Curriculum Pack** registered via a manifest file.

---

## 1. The "Curriculum Pack" Plugin Architecture

Instead of one giant monolithic JSON file that causes merge conflicts when different college reps contribute, split the repository into **modular, plug-and-play folders** under `public/registry/`:

```text
public/registry/
├── manifest.json                     # Master index of active colleges, ID batches & handbook rules
├── policies/
│   └── handbook_2021_2025.json       # Swappable Student Handbook rules (cutoffs, caps, rounding)
├── shared/
│   ├── lasallian_core.json           # University-wide GE/LCC, LCLS, NSTP, SAS, LASARE, PE
│   └── prefix_grammar.json           # Fallback morphological rules for all DLSU prefixes
└── colleges/
    ├── CCS/
    │   ├── college.config.json       # CCS retention cap (27u), departments, degree list
    │   ├── catalog_ccs.json          # All CCS courses (CB*, CC*, CS*, ST*, DS*, IS*, IT*, GD*)
    │   └── flowcharts/
    │       ├── bscs_st_id124.json    # BSCS-ST ID 124 (2024–2028) preset template
    │       ├── bscs_st_id125.json    # <-- A junior drops a new file here for ID 125!
    │       └── bsds_id124.json
    ├── GCOE/
    │   ├── college.config.json       # GCOE retention cap (30u double / 24u single), board-exam flags
    │   ├── catalog_gcoe.json
    │   └── flowcharts/
    │       └── bsche_id124.json
    └── RVRCOB/
        ├── college.config.json       # RVRCOB retention cap (24u), modular accountancy rules
        ├── catalog_rvrcob.json
        └── flowcharts/
            └── bsa_id124.json
```

### Why This Structure Makes Handover Effortless
1. **Zero Merge Conflicts:** A GCOE contributor only touches `public/registry/colleges/GCOE/`. A CCS junior updating ID 125 only adds `bscs_st_id125.json` and registers one line in `manifest.json`.
2. **Lazy Loading (Fast Performance):** When a student selects `CCS` in the top dropdown, the app only fetches `catalog_ccs.json` + `shared/lasallian_core.json`—keeping bundle sizes tiny even if all 8 DLSU colleges are added.
3. **Handbook Version Swapping:** If DLSU publishes a *2026–2030 Student Handbook* changing Dean's List cutoffs or failure caps, juniors simply create `handbook_2026_2030.json` and point `manifest.json` to it.

---

## 2. Master Registry & Policy Schemas (`public/registry/`)

### 2.1 `public/registry/manifest.json` (The Only File Juniors Register New Packs In)

```json
{
  "schemaVersion": "1.0.0",
  "activeHandbookPolicy": "policies/handbook_2021_2025.json",
  "sharedCatalogs": [
    "shared/lasallian_core.json"
  ],
  "colleges": [
    {
      "collegeCode": "CCS",
      "collegeName": "College of Computer Studies",
      "configPath": "colleges/CCS/college.config.json",
      "catalogPath": "colleges/CCS/catalog_ccs.json",
      "enabled": true
    },
    {
      "collegeCode": "GCOE",
      "collegeName": "Gokongwei College of Engineering",
      "configPath": "colleges/GCOE/college.config.json",
      "catalogPath": "colleges/GCOE/catalog_gcoe.json",
      "enabled": false
    }
  ]
}
```

### 2.2 `public/registry/policies/handbook_2021_2025.json` (Externalized School Rules)

All numeric thresholds from **Part 2** live here so future maintainers never hunt through TypeScript files for magic numbers:

```json
{
  "policyName": "DLSU Student Handbook 2021–2025",
  "gpa": {
    "scale": [4.0, 3.5, 3.0, 2.5, 2.0, 1.5, 1.0, 0.0],
    "passingMin": 1.0,
    "intermediateDecimals": 4,
    "finalDecimals": 3,
    "deferredCode": "9.9",
    "deferredExpiryTerms": 1
  },
  "retention": {
    "retakeRedemptionMinGrade": 2.5,
    "remainingUnitsExemptionRatio": 0.30,
    "defaultFailureCaps": {
      "CCS": 27,
      "SINGLE_DEGREE": 24,
      "DOUBLE_DEGREE": 30
    }
  },
  "honors": {
    "deansList": {
      "minAcademicLoadUnits": 12,
      "minCourseGrade": 2.0,
      "firstHonorsMinTGPA": 3.400,
      "secondHonorsMinTGPA": 3.000
    },
    "universityHonors": {
      "minCompletedTerms": 6,
      "minTGPA": 3.400,
      "minCGPA": 3.400,
      "minHistoricalCourseGrade": 2.0
    },
    "joseRizalHonorSociety": {
      "candidateConsecutiveFirstDL": 6
    },
    "latinHonors": [
      { "tier": "SUMMA_CUM_LAUDE", "label": "Summa Cum Laude", "minCGPA": 3.800 },
      { "tier": "MAGNA_CUM_LAUDE", "label": "Magna Cum Laude", "minCGPA": 3.600 },
      { "tier": "CUM_LAUDE", "label": "Cum Laude", "minCGPA": 3.400 },
      { "tier": "HONORABLE_MENTION", "label": "Honorable Mention", "minCGPA": 3.200 }
    ]
  }
}
```

### 2.3 `public/registry/colleges/CCS/college.config.json` (College-Specific Rules & Flowcharts)

Each college defines its own retention cap, special flags (like GCOE's non-exemption board courses or RVRCOB's modular courses), and available ID flowcharts:

```json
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
          "priorityPrefixes": ["CB", "CC", "CS", "ST", "LBY", "MTH", "STT", "LCC", "LCL", "PE", "NSTP", "SAS", "LASARE", "THS", "PRC"],
          "availableFlowcharts": [
            {
              "idBatch": "ID 124",
              "academicYears": "2024–2028",
              "lastUpdated": "2024-09-22",
              "flowchartPath": "colleges/CCS/flowcharts/bscs_st_id124.json"
            }
          ]
        }
      ]
    }
  ]
}
```

---

## 3. Dynamic Registry Loader & Schema Validator (`src/models/RegistryLoader.ts`)

To protect the app from crashing if a junior makes a typo in a JSON file (such as forgetting a comma, entering `"3"` as a string instead of a number, or referencing a typo'd prerequisite), use **Zod** to validate every loaded pack and surface a human-friendly error banner:

```typescript
import { z } from 'zod';

// 1. Strict Zod Schema for Individual Course Definitions
export const CourseDefinitionSchema = z.object({
  code: z.string().min(2).transform((s) => s.trim().toUpperCase()),
  tokens: z.object({
    prefix: z.string(),
    stem: z.string(),
    suffix: z.string(),
  }),
  title: z.string().min(1),
  department: z.string().default('General'),
  units: z.number().min(0).max(12),
  isAcademic: z.boolean(),
  category: z.enum([
    'MAJOR_CORE',
    'MINOR_ELECTIVE',
    'LASALLIAN_CORE',
    'LABORATORY',
    'PHYSICAL_ED',
    'THESIS_PRACTICUM',
    'NON_ACADEMIC_UNIT',
    'NON_ACADEMIC_ZERO',
    'ACADEMIC_PASS_FAIL',
  ]),
  gradingType: z.enum(['NUMERIC_4_0', 'NUMERIC_WITH_DEFERRED', 'PASS_FAIL']),
  cblGroup: z.string().optional(),
  requisites: z.object({
    hard: z.array(z.string()).default([]),
    soft: z.array(z.string()).default([]),
    co: z.array(z.string()).default([]),
  }),
});

export const CatalogFileSchema = z.object({
  catalogVersion: z.string(),
  courses: z.array(CourseDefinitionSchema),
});

export type CourseDefinition = z.infer<typeof CourseDefinitionSchema>;

/**
 * 2. RegistryLoader: Dynamically fetches, validates, and merges
 *    Shared Lasallian Core + Selected College Catalog + Optional Flowchart Template.
 */
export class RegistryLoader {
  private cache = new Map<string, unknown>();

  private async fetchJSON<T>(relativePath: string, schema?: z.ZodType<T>): Promise<T> {
    const url = `/registry/${relativePath}`;
    if (this.cache.has(url)) {
      return this.cache.get(url) as T;
    }

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load registry file: ${url} (HTTP ${res.status})`);
    }

    const raw = await res.json();
    const parsed = schema ? schema.parse(raw) : (raw as T);
    this.cache.set(url, parsed);
    return parsed;
  }

  public async loadManifest() {
    return this.fetchJSON<any>('manifest.json');
  }

  public async loadHandbookPolicy(policyPath: string) {
    return this.fetchJSON<any>(policyPath);
  }

  public async loadCollegePack(collegeEntry: { configPath: string; catalogPath: string }, sharedPaths: string[]) {
    const [config, collegeCatalog, ...sharedCatalogs] = await Promise.all([
      this.fetchJSON<any>(collegeEntry.configPath),
      this.fetchJSON(collegeEntry.catalogPath, CatalogFileSchema),
      ...sharedPaths.map((p) => this.fetchJSON(p, CatalogFileSchema)),
    ]);

    // Merge shared GE/Lasallian Core courses with College-specific courses (college overrides shared if duplicate)
    const mergedMap = new Map<string, CourseDefinition>();
    for (const sc of sharedCatalogs) {
      for (const course of sc.courses) mergedMap.set(course.code, course);
    }
    for (const cc of collegeCatalog.courses) {
      mergedMap.set(cc.code, cc);
    }

    return {
      config,
      courses: Array.from(mergedMap.values()),
    };
  }
}
```

---

## 4. Automated Validation CLI for Juniors (`npm run validate:registry`)

Before a junior commits a new flowchart or college pack to GitHub, they run **one single command** (`npm run validate:registry`). This script audits all JSON files in `public/registry/` and prints exact line-item diagnostics:

### What `scripts/validateRegistry.ts` Checks Automatically:
1. **Zod Schema Compliance:** Ensures every course has valid `units`, `isAcademic`, and `gradingType`.
2. **Dangling Prerequisite Check:** Verifies that every `hard`, `soft`, or `co` course code referenced in a flowchart actually exists in either that college's catalog or `shared/lasallian_core.json` (catching typos like `CCAPDEV` instead of `CBAPDEV`).
3. **Cycle Detection (DAG Check):** Runs a 3-color DFS across every flowchart preset to guarantee zero circular prerequisite loops.
4. **Unit Quota Audit:** Sums all `isAcademic: true` and `isAcademic: false` courses in every `flowcharts/*.json` file and verifies they match `requiredAcademicUnits` and `requiredNonAcademicUnits` in `college.config.json` (e.g., `181(9)` for BSCS ID 124).

```json
// Add to package.json scripts:
{
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "ingest:csv": "tsx scripts/ingestDLSUCatalog.ts",
    "validate:registry": "tsx scripts/validateRegistry.ts"
  }
}
```

---

## 5. Junior Maintainer Playbooks (Step-by-Step SOPs)

Include this quick-reference guide in your repository's `CONTRIBUTING.md` so future batches can maintain the app in under 10 minutes:

### Playbook A: "A New ID Batch Flowchart Just Came Out (e.g., BSCS ID 125)"
1. Export the new curriculum table into a CSV using the standardized columns (`Term, Code, Title, Units, Academic, HardPrereqs, SoftPrereqs, CoReqs`).
2. Run `npm run ingest:csv -- --input bscs_id125.csv --college CCS --flowchart bscs_st_id125` to auto-generate `public/registry/colleges/CCS/flowcharts/bscs_st_id125.json` and append any brand-new course codes to `catalog_ccs.json`.
3. Open `public/registry/colleges/CCS/college.config.json` and add the `ID 125` entry under `availableFlowcharts`.
4. Run `npm run validate:registry` to confirm unit totals (`181(9)`) and prerequisite integrity, then push!

### Playbook B: "Adding a Brand-New College (e.g., GCOE or RVRCOB)"
1. Copy `public/registry/colleges/CCS/` to `public/registry/colleges/GCOE/`.
2. Edit `GCOE/college.config.json`: update `collegeCode` (`"GCOE"`), set `failureUnitCap` (`30` for double-degree or `24` for single-degree per Handbook Sec. 10.17.1), and list GCOE programs (`BSCHE`, `BSCE`, `BSECE`, `BSIE`, `BSMEM`, `BSME`).
3. Populate `GCOE/catalog_gcoe.json` via `npm run ingest:csv`.
4. Flip `"enabled": true` for `GCOE` in `public/registry/manifest.json`.
5. Run `npm run validate:registry` — GCOE immediately appears in the app's College Dropdown with zero React code changes.

### Playbook C: "Updating a Single Course's Units or Prerequisites"
1. Locate the course code in `colleges/<COLLEGE>/catalog_<college>.json` (or `shared/lasallian_core.json` for GE/NSTP/PE).
2. Update `units`, `isAcademic`, or `requisites`.
3. Run `npm run validate:registry` to ensure no downstream flowchart breaks.

---

## 6. Complete 4-Part Architecture Summary

| Part | Document | Core Deliverable |
| :--- | :--- | :--- |
| **Part 1** | `UI_SPEC_PART1_JOURNEY_AND_BUILDER.md` | 4-Year × 3-Term Journey layout, Total Units & Setup Tabs, and `[Prefix][Stem][Suffix]` cascading course builder. |
| **Part 2** | `UI_SPEC_PART2_AUTO_UNITS_AND_SUPREME_ENGINE.md` | Handbook-accurate auto-unit classifier (`Major`, `Minor`, `LCC`, `Lab`, `PE`, `Non-Acad`) & the **Supreme Grade Computer** math engine. |
| **Part 3** | `UI_SPEC_PART3_DATA_DRIVEN_MVC_SEPARATION.md` | Stripping all hardcoded course lists out of TypeScript into indexed repositories & CSV/Docs ingestion scripts. |
| **Part 4** | `UI_SPEC_PART4_PLUGIN_MODULARITY_AND_HANDOVER.md` | Multi-college plugin registry (`manifest.json`), Zod schema guardrails, automated CLI validator, and Junior Maintainer SOPs. |