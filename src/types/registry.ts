/**
 * ============================================================================
 * REGISTRY DATA CONTRACTS (src/types/registry.ts)
 * ----------------------------------------------------------------------------
 * Canonical TypeScript shapes for every file under `public/registry/`.
 * The Zod runtime validators (src/models/registrySchemas.ts) are guaranteed to
 * produce exactly these shapes. NO course codes live in TypeScript — they all
 * live in the registry JSON (Part 3/Part 4 MVC rule).
 * ============================================================================
 */

import type { CourseCategory, GradingType } from './curriculum';

/* ---------------------------------------------------------------------------
 * 1. manifest.json — master registry index (the only file juniors edit when
 *    adding a college or handbook version).
 * ------------------------------------------------------------------------- */

export interface ManifestCollegeEntry {
  collegeCode: string;
  collegeName: string;
  configPath: string;
  catalogPaths: string[];
  enabled: boolean;
}

export interface RegistryManifest {
  schemaVersion: string;
  activeHandbookPolicy: string;
  taxonomyPath: string;
  sharedCatalogPaths: string[];
  colleges: ManifestCollegeEntry[];
}

/* ---------------------------------------------------------------------------
 * 2. policies/handbook_2021_2025.json — swappable Student Handbook rules.
 * ------------------------------------------------------------------------- */

export interface HandbookGpaPolicy {
  scale: number[];
  passingMin: number;
  /** Sec. 10.6 — compute to `intermediateDecimals`, then round to `finalDecimals`. */
  intermediateDecimals: number;
  finalDecimals: number;
  deferredCode: '9.9';
  /** Sec. 10.3.1 — a 9.9 converts to 0.0 after this many unresolved terms. */
  deferredExpiryTerms: number;
}

export interface HandbookRetentionPolicy {
  /** Sec. 10.17.3 — retake grade that forgives prior failed units. */
  retakeRedemptionMinGrade: number;
  /** Sec. 10.17.5 — exemption when ≤ this ratio of academic units remains. */
  remainingUnitsExemptionRatio: number;
  /** Sec. 10.17.1 — per-college / degree-type accumulated failure caps. */
  defaultFailureCaps: Record<string, number>;
  /** Sec. 10.17 — ineligibility threshold (>= cap). */
  capInclusiveThreshold: boolean;
}

export interface HandbookDeansListPolicy {
  minAcademicLoadUnits: number;
  minCourseGrade: number;
  firstHonorsMinTGPA: number;
  secondHonorsMinTGPA: number;
  /** Sec. 11.5 — academic PASS/FAIL units count toward the load but not the GPA. */
  academicPassFailCountsTowardLoad: boolean;
  /** Sec. 11.1.3 — a non-academic FAIL disqualifies the term's Dean's List. */
  nonAcademicFailDisqualifies: boolean;
}

export interface HandbookUniversityHonorsPolicy {
  minCompletedTerms: number;
  minTGPA: number;
  minCGPA: number;
  minHistoricalCourseGrade: number;
}

export interface HandbookLatinHonorsTier {
  tier: string;
  label: string;
  minCGPA: number;
}

export interface HandbookHonorsPolicy {
  deansList: HandbookDeansListPolicy;
  universityHonors: HandbookUniversityHonorsPolicy;
  joseRizalHonorSociety: {
    /** Sec. 11.3 — consecutive First Honors terms for candidacy. */
    candidateConsecutiveFirstDL: number;
    /** Sec. 12.3 — First Honors in every term for full membership. */
    fullMemberAllTermsFirstDL: boolean;
    /** Sec. 12.3 — LOA / exchange terms are skipped in the streak. */
    excludeLOATermsFromStreak: boolean;
  };
  latinHonors: {
    tiers: HandbookLatinHonorsTier[];
    /** Sec. 12.4.4 — zero 0.0 / FAIL grades in the entire history. */
    zeroFailureRequirement: boolean;
    /** Sec. 12.4.1 — minimum ratio of credits earned in residence at DLSU. */
    minResidencyRatio: number;
    /** Sec. 10.17.2 / 10.19 — non-academic FAIL disqualifies Latin Honors. */
    nonAcademicFailDisqualifies: boolean;
  };
}

export interface HandbookPolicy {
  policyName: string;
  handbookEdition: string;
  gpa: HandbookGpaPolicy;
  retention: HandbookRetentionPolicy;
  honors: HandbookHonorsPolicy;
}

/* ---------------------------------------------------------------------------
 * 3. taxonomy/prefix_grammar.json — explicit, longest-match-first prefixes.
 * ------------------------------------------------------------------------- */

export interface PrefixDefaultRule {
  label: string;
  defaultUnits: number;
  isAcademic: boolean;
  category: CourseCategory;
  gradingType: GradingType;
}

export interface CourseCodeToken {
  prefix: string;
  stem: string;
  suffix: string;
}

export interface CascadingStemRule {
  /** Allowed raw suffix tokens, e.g. CB+EMC → ["-1","-2","-3","-4","-5"]. */
  suffixes: string[];
  /** Optional stem-specific joiners overriding the prefix rule. */
  prefixJoiner?: string;
  suffixJoiner?: string;
  /** Optional human title pattern with `{suffix}` placeholder. */
  titleTemplate?: string;
}

export interface CascadingPrefixRule {
  /** Joiner between prefix and stem, e.g. THS + "-" + CB + 1. */
  prefixJoiner: string;
  /** Default joiner between stem and suffix (when suffix has no leading joiner). */
  suffixJoiner: string;
  /** Ordered/available stems and their cascading suffix options. */
  stems: Record<string, CascadingStemRule>;
}

export interface PrefixGrammar {
  grammarVersion: string;
  /** Ordered longest-match-first known DLSU prefixes (Devil's Advocate §2.1). */
  knownPrefixes: string[];
  /** Special stem carve-outs, e.g. LCL::S (LCLSONE/TWO/TRI), LCC::.. (LCC..01). */
  specialTokenPatterns: Array<{
    pattern: string;
    tokens: CourseCodeToken;
  }>;
  prefixDefaults: Record<string, PrefixDefaultRule>;
  /** Data-driven cascading dropdown definitions (prefix → stems → suffixes). */
  cascading?: Record<string, CascadingPrefixRule>;
}

/* ---------------------------------------------------------------------------
 * 4. Catalog files (shared/lasallian_core.json, per-college catalogs).
 * ------------------------------------------------------------------------- */

export interface CourseDefinition {
  code: string;
  /** Explicit morphological tokens (authoritative over heuristics). */
  tokens: CourseCodeToken;
  title: string;
  department: string;
  units: number;
  isAcademic: boolean;
  category: CourseCategory;
  gradingType: GradingType;
  cblGroup?: string;
  /** Legacy/renamed equivalents, e.g. CCPROG1 on CBPROG1 (audit §1.4). */
  equivalents: string[];
  requisites: {
    hard: string[];
    soft: string[];
    co: string[];
  };
}

export interface CatalogFile {
  catalogVersion: string;
  /** Human label of the owning scope, e.g. "CCS" or "SHARED". */
  scope: string;
  courses: CourseDefinition[];
}

/* ---------------------------------------------------------------------------
 * 5. College config + flowchart files.
 * ------------------------------------------------------------------------- */

export interface AvailableFlowchart {
  idBatch: string;
  academicYears: string;
  lastUpdated: string;
  flowchartPath: string;
}

export interface DegreePlanSpec {
  academicPlanCode: string;
  planTitle: string;
  requiredAcademicUnits: number;
  requiredNonAcademicUnits: number;
  optionalMinorUnits: number;
  prescribedTerms: number;
  priorityPrefixes: string[];
  availableFlowcharts: AvailableFlowchart[];
}

export interface DegreeProgramSpec {
  programCode: string;
  programTitle: string;
  plans: DegreePlanSpec[];
}

export interface CollegeConfig {
  collegeCode: string;
  collegeName: string;
  failureUnitCap: number;
  programs: DegreeProgramSpec[];
}

/** A single preset row inside a flowchart file. Units/requisites live in the
 *  catalogs; the flowchart pins courses to prescribed terms. */
export interface FlowchartCourseRef {
  code: string;
  /** Optional per-plan override of the catalog's academic flag/equivalents. */
  note?: string;
}

export interface FlowchartTermSpec {
  termId: string;
  label: string;
  order: number;
  courses: FlowchartCourseRef[];
}

export interface FlowchartFile {
  flowchartId: string;
  collegeCode: string;
  programCode: string;
  academicPlanCode: string;
  idBatch: string;
  academicYears: string;
  lastUpdated: string;
  /** Provenance note for maintainers (which official document this mirrors). */
  provenance: string;
  /** Quota targets — audited by scripts/validateRegistry.ts. */
  requiredAcademicUnits: number;
  requiredNonAcademicUnits: number;
  terms: FlowchartTermSpec[];
}
