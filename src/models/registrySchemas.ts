/**
 * ============================================================================
 * ZOD RUNTIME VALIDATORS (src/models/registrySchemas.ts)
 * ----------------------------------------------------------------------------
 * Boundary enforcement for every JSON document under `public/registry/`.
 * These schemas are the ONLY sanctioned cast from `unknown` JSON into the
 * canonical `src/types` contracts (Part 4: "junior edits JSON, Zod guards it").
 * ============================================================================
 */

import { z } from 'zod';

/* ---------------------------------------------------------------------------
 * Shared fragments
 * ------------------------------------------------------------------------- */

export const courseCategorySchema = z.enum([
  'MAJOR_CORE',
  'PROGRAM_ELECTIVE',
  'MINOR_ELECTIVE',
  'LASALLIAN_CORE',
  'LABORATORY',
  'PHYSICAL_ED',
  'THESIS_PRACTICUM',
  'NON_ACADEMIC_UNIT',
  'NON_ACADEMIC_ZERO',
  'ACADEMIC_PASS_FAIL',
]);

export const gradingTypeSchema = z.enum([
  'NUMERIC_4_0',
  'NUMERIC_WITH_DEFERRED',
  'PASS_FAIL',
]);

const nonNegativeUnits = z.number().min(0).max(10);

/* ---------------------------------------------------------------------------
 * 1. manifest.json
 * ------------------------------------------------------------------------- */

export const manifestCollegeEntrySchema = z.object({
  collegeCode: z.string().min(1),
  collegeName: z.string().min(1),
  configPath: z.string().min(1),
  catalogPaths: z.array(z.string().min(1)).min(1),
  enabled: z.boolean(),
});

export const registryManifestSchema = z.object({
  schemaVersion: z.string().min(1),
  activeHandbookPolicy: z.string().min(1),
  taxonomyPath: z.string().min(1),
  sharedCatalogPaths: z.array(z.string()),
  colleges: z.array(manifestCollegeEntrySchema).min(1),
});

/* ---------------------------------------------------------------------------
 * 2. policies/handbook_2021_2025.json
 * ------------------------------------------------------------------------- */

export const handbookPolicySchema = z.object({
  policyName: z.string().min(1),
  handbookEdition: z.string().min(1),
  gpa: z.object({
    scale: z.array(z.number().min(0).max(4)).min(2),
    passingMin: z.number().min(0).max(4),
    intermediateDecimals: z.number().int().min(2).max(6),
    finalDecimals: z.number().int().min(1).max(4),
    deferredCode: z.literal('9.9'),
    deferredExpiryTerms: z.number().int().min(0),
  }),
  retention: z.object({
    retakeRedemptionMinGrade: z.number().min(0).max(4),
    remainingUnitsExemptionRatio: z.number().min(0).max(1),
    defaultFailureCaps: z.record(z.string(), z.number().int().positive()),
    capInclusiveThreshold: z.boolean(),
  }),
  honors: z.object({
    deansList: z.object({
      minAcademicLoadUnits: z.number().int().positive(),
      minCourseGrade: z.number().min(0).max(4),
      firstHonorsMinTGPA: z.number().min(0).max(4),
      secondHonorsMinTGPA: z.number().min(0).max(4),
      academicPassFailCountsTowardLoad: z.boolean(),
      nonAcademicFailDisqualifies: z.boolean(),
    }),
    universityHonors: z.object({
      minCompletedTerms: z.number().int().positive(),
      minTGPA: z.number().min(0).max(4),
      minCGPA: z.number().min(0).max(4),
      minHistoricalCourseGrade: z.number().min(0).max(4),
    }),
    joseRizalHonorSociety: z.object({
      candidateConsecutiveFirstDL: z.number().int().positive(),
      fullMemberAllTermsFirstDL: z.boolean(),
      excludeLOATermsFromStreak: z.boolean(),
    }),
    latinHonors: z.object({
      tiers: z
        .array(
          z.object({
            tier: z.string().min(1),
            label: z.string().min(1),
            minCGPA: z.number().min(0).max(4),
          }),
        )
        .min(1),
      zeroFailureRequirement: z.boolean(),
      minResidencyRatio: z.number().min(0).max(1),
      nonAcademicFailDisqualifies: z.boolean(),
    }),
  }),
});

/* ---------------------------------------------------------------------------
 * 3. taxonomy/prefix_grammar.json
 * ------------------------------------------------------------------------- */

export const cascadingStemRuleSchema = z.object({
  suffixes: z.array(z.string()),
  prefixJoiner: z.string().optional(),
  suffixJoiner: z.string().optional(),
  titleTemplate: z.string().optional(),
});

export const cascadingPrefixRuleSchema = z.object({
  prefixJoiner: z.string(),
  suffixJoiner: z.string(),
  stems: z.record(z.string(), cascadingStemRuleSchema),
});

export const prefixGrammarSchema = z.object({
  grammarVersion: z.string().min(1),
  knownPrefixes: z.array(z.string().min(1)).min(1),
  specialTokenPatterns: z.array(
    z.object({
      pattern: z.string().min(1),
      tokens: z.object({
        prefix: z.string(),
        stem: z.string(),
        suffix: z.string(),
      }),
    }),
  ),
  prefixDefaults: z.record(
    z.string(),
    z.object({
      label: z.string().min(1),
      defaultUnits: nonNegativeUnits,
      isAcademic: z.boolean(),
      category: courseCategorySchema,
      gradingType: gradingTypeSchema,
    }),
  ),
  cascading: z.record(z.string(), cascadingPrefixRuleSchema).optional(),
});

/* ---------------------------------------------------------------------------
 * 4. Catalog files
 * ------------------------------------------------------------------------- */

export const courseDefinitionSchema = z.object({
  code: z.string().min(3),
  tokens: z.object({
    prefix: z.string().min(1),
    stem: z.string(),
    suffix: z.string(),
  }),
  title: z.string().min(1),
  department: z.string().min(1),
  units: nonNegativeUnits,
  isAcademic: z.boolean(),
  category: courseCategorySchema,
  gradingType: gradingTypeSchema,
  cblGroup: z.string().optional(),
  equivalents: z.array(z.string()),
  requisites: z.object({
    hard: z.array(z.string()),
    soft: z.array(z.string()),
    co: z.array(z.string()),
  }),
});

export const catalogFileSchema = z.object({
  catalogVersion: z.string().min(1),
  scope: z.string().min(1),
  courses: z.array(courseDefinitionSchema).min(1),
});

/* ---------------------------------------------------------------------------
 * 5. College config + flowchart
 * ------------------------------------------------------------------------- */

export const collegeConfigSchema = z.object({
  collegeCode: z.string().min(1),
  collegeName: z.string().min(1),
  failureUnitCap: z.number().int().positive(),
  programs: z
    .array(
      z.object({
        programCode: z.string().min(1),
        programTitle: z.string().min(1),
        plans: z
          .array(
            z.object({
              academicPlanCode: z.string().min(1),
              planTitle: z.string().min(1),
              requiredAcademicUnits: z.number().int().positive(),
              requiredNonAcademicUnits: z.number().int().min(0),
              optionalMinorUnits: z.number().int().min(0),
              prescribedTerms: z.number().int().positive(),
              priorityPrefixes: z.array(z.string()),
              availableFlowcharts: z.array(
                z.object({
                  idBatch: z.string().min(1),
                  academicYears: z.string().min(1),
                  lastUpdated: z.string().min(1),
                  flowchartPath: z.string().min(1),
                }),
              ),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export const flowchartFileSchema = z.object({
  flowchartId: z.string().min(1),
  collegeCode: z.string().min(1),
  programCode: z.string().min(1),
  academicPlanCode: z.string().min(1),
  idBatch: z.string().min(1),
  academicYears: z.string().min(1),
  lastUpdated: z.string().min(1),
  provenance: z.string().min(1),
  requiredAcademicUnits: z.number().int().positive(),
  requiredNonAcademicUnits: z.number().int().min(0),
  terms: z
    .array(
      z.object({
        termId: z.string().min(1),
        label: z.string().min(1),
        order: z.number().int().positive(),
        courses: z
          .array(
            z.object({
              code: z.string().min(3),
              note: z.string().optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

/* Type-compatibility assertions: schema outputs must satisfy src/types. */
const _assertManifest: (x: z.infer<typeof registryManifestSchema>) => import('../types/registry').RegistryManifest = (
  x,
) => x;
const _assertPolicy: (x: z.infer<typeof handbookPolicySchema>) => import('../types/registry').HandbookPolicy = (
  x,
) => x;
const _assertGrammar: (x: z.infer<typeof prefixGrammarSchema>) => import('../types/registry').PrefixGrammar = (
  x,
) => x;
const _assertCatalog: (x: z.infer<typeof catalogFileSchema>) => import('../types/registry').CatalogFile = (x) => x;
const _assertCollege: (x: z.infer<typeof collegeConfigSchema>) => import('../types/registry').CollegeConfig = (
  x,
) => x;
const _assertFlowchart: (x: z.infer<typeof flowchartFileSchema>) => import('../types/registry').FlowchartFile = (
  x,
) => x;
void [_assertManifest, _assertPolicy, _assertGrammar, _assertCatalog, _assertCollege, _assertFlowchart];
