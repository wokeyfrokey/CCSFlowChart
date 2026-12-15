/**
 * ============================================================================
 * CATALOG REPOSITORY (src/models/CatalogRepository.ts) — Model layer
 * ----------------------------------------------------------------------------
 * Pure data-access + indexing over every registry document. Zero React, zero DOM.
 *
 * Key contract (Devil's Advocate §1.4 / Part 3):
 *  - Lookups resolve BOTH the canonical code and every alias/equivalent, so
 *    `CCPROG1` on an old transcript finds `CBPROG1` in the catalog and
 *    requisite matching never silently fails.
 *  - Cascading dropdowns (prefix → stem → suffix) are indexed from catalog
 *    tokens and grammar rules; controllers never hardcode course codes.
 *  - Repository metadata (manifest, policy, colleges, flowcharts) is loaded
 *    dynamically from registry packs and exposed through read-only getters.
 * ============================================================================
 */

import type {
  CascadingPrefixRule,
  CollegeConfig,
  CourseCodeToken,
  CourseDefinition,
  DegreeProgramSpec,
  FlowchartFile,
  HandbookPolicy,
  PrefixDefaultRule,
  PrefixGrammar,
  RegistryManifest,
} from '../types/registry';

/** Optional metadata bundle hydrated alongside the course catalogs. */
export interface RepositoryBundle {
  manifest?: RegistryManifest;
  policy?: HandbookPolicy;
  colleges?: readonly CollegeConfig[];
  flowcharts?: readonly FlowchartFile[];
}

export class CatalogRepository {
  /** canonical code (uppercased) -> definition */
  private readonly byCode = new Map<string, CourseDefinition>();
  /** alias/equivalent (uppercased) -> canonical code */
  private readonly aliasIndex = new Map<string, string>();
  /** canonical code -> set of all accepted spellings (canonical + aliases) */
  private readonly spellings = new Map<string, ReadonlySet<string>>();
  /** prefix (uppercased) -> definitions (catalog order) */
  private readonly byPrefix = new Map<string, CourseDefinition[]>();
  /** "PREFIX::STEM" (uppercased) -> definitions */
  private readonly byPrefixAndStem = new Map<string, CourseDefinition[]>();

  private readonly manifest?: RegistryManifest;
  private readonly policy?: HandbookPolicy;
  private readonly collegesById = new Map<string, CollegeConfig>();
  private readonly collegesList: CollegeConfig[] = [];
  private readonly flowchartsById = new Map<string, FlowchartFile>();
  private readonly flowchartsList: FlowchartFile[] = [];

  readonly grammar: PrefixGrammar;

  constructor(
    catalogs: readonly CourseDefinition[],
    grammar: PrefixGrammar,
    bundle: RepositoryBundle = {},
  ) {
    this.grammar = grammar;
    this.manifest = bundle.manifest;
    this.policy = bundle.policy;

    for (const def of catalogs) {
      const code = def.code.toUpperCase();
      const existing = this.byCode.get(code);
      if (existing) {
        if (JSON.stringify(existing) === JSON.stringify(def)) continue;
        throw new Error(`Duplicate conflicting course definition in registry: ${code}`);
      }
      this.byCode.set(code, def);
    }

    // Second pass: aliases may point at codes defined in other catalogs.
    for (const def of this.byCode.values()) {
      const code = def.code.toUpperCase();
      const accepted = new Set<string>([code, ...def.equivalents.map((e) => e.toUpperCase())]);
      for (const alias of accepted) {
        if (alias === code) continue;
        const existing = this.aliasIndex.get(alias);
        if (existing !== undefined && existing !== code) {
          throw new Error(
            `Ambiguous course alias "${alias}" maps to both ${existing} and ${code}`,
          );
        }
        this.aliasIndex.set(alias, code);
      }
      this.spellings.set(code, accepted);

      // Cascading token indexes (catalog tokens are authoritative).
      const prefix = def.tokens.prefix.toUpperCase();
      const stem = def.tokens.stem.toUpperCase();
      const prefixList = this.byPrefix.get(prefix) ?? [];
      prefixList.push(def);
      this.byPrefix.set(prefix, prefixList);

      const combinedKey = this.prefixStemKey(prefix, stem);
      const combinedList = this.byPrefixAndStem.get(combinedKey) ?? [];
      combinedList.push(def);
      this.byPrefixAndStem.set(combinedKey, combinedList);
    }

    for (const college of bundle.colleges ?? []) {
      const key = college.collegeCode.toUpperCase();
      if (!this.collegesById.has(key)) {
        this.collegesById.set(key, college);
        this.collegesList.push(college);
      }
    }
    for (const flowchart of bundle.flowcharts ?? []) {
      if (!this.flowchartsList.includes(flowchart)) this.flowchartsList.push(flowchart);
      const keys = new Set<string>([
        flowchart.flowchartId.toLowerCase(),
        `${flowchart.collegeCode}.${flowchart.programCode}.${flowchart.academicPlanCode}.${flowchart.idBatch}`.toLowerCase(),
        `${flowchart.collegeCode}/${flowchart.programCode}/${flowchart.academicPlanCode}/${flowchart.idBatch}`.toLowerCase(),
      ]);
      for (const key of keys) {
        if (!this.flowchartsById.has(key)) this.flowchartsById.set(key, flowchart);
      }
    }
  }

  private prefixStemKey(prefix: string, stem: string): string {
    return `${prefix.toUpperCase()}::${stem.toUpperCase()}`;
  }

  /* -------------------------------------------------------------------------
   * Course lookups (canonical + aliases)
   * ------------------------------------------------------------------------- */

  /** Resolve a code or alias to its canonical definition (case-insensitive). */
  find(rawCode: string): CourseDefinition | undefined {
    const code = rawCode.trim().toUpperCase();
    const direct = this.byCode.get(code);
    if (direct) return direct;
    const canonical = this.aliasIndex.get(code);
    return canonical ? this.byCode.get(canonical) : undefined;
  }

  /** Explicit alias for `find` used by the controller/parser layer. */
  findCourse(codeOrAlias: string): CourseDefinition | undefined {
    return this.find(codeOrAlias);
  }

  /** Spec-compatible alias for `findCourse` (Part 3 §3). */
  getCourseByCode(codeOrAlias: string): CourseDefinition | undefined {
    return this.find(codeOrAlias);
  }

  /** Canonical code for any accepted spelling (identity when already canonical). */
  canonicalize(rawCode: string): string | undefined {
    const code = rawCode.trim().toUpperCase();
    if (this.byCode.has(code)) return code;
    return this.aliasIndex.get(code);
  }

  require(rawCode: string): CourseDefinition {
    const def = this.find(rawCode);
    if (!def) throw new Error(`Unknown course code (not in any catalog): ${rawCode}`);
    return def;
  }

  all(): readonly CourseDefinition[] {
    return [...this.byCode.values()];
  }

  getAllCourses(): readonly CourseDefinition[] {
    return this.all();
  }

  /** All accepted spellings for a canonical code (canonical first). */
  getSpellings(rawCode: string): string[] {
    const canonical = this.canonicalize(rawCode);
    if (!canonical) return [];
    return [...(this.spellings.get(canonical) ?? new Set([canonical]))];
  }

  /** True when `candidate` is the canonical code or an alias of `wanted`. */
  matches(candidate: string, wanted: string): boolean {
    const c = this.canonicalize(candidate);
    const w = this.canonicalize(wanted);
    return c !== undefined && c === w;
  }

  /* -------------------------------------------------------------------------
   * Cascading dropdown indexes
   * ------------------------------------------------------------------------- */

  getAllPrefixes(): string[] {
    return [...this.byPrefix.keys()].sort();
  }

  getDefinitionsByPrefix(prefix: string): readonly CourseDefinition[] {
    return this.byPrefix.get(prefix.trim().toUpperCase()) ?? [];
  }

  getStemsForPrefix(prefix: string): string[] {
    const matches = this.getDefinitionsByPrefix(prefix);
    const out: string[] = [];
    for (const c of matches) {
      const stem = c.tokens.stem.toUpperCase();
      if (!out.includes(stem)) out.push(stem);
    }
    return out;
  }

  getSuffixesForPrefixAndStem(prefix: string, stem: string): string[] {
    const matches =
      this.byPrefixAndStem.get(this.prefixStemKey(prefix, stem)) ?? [];
    const out: string[] = [];
    for (const c of matches) {
      const suffix = c.tokens.suffix.toUpperCase();
      if (!out.includes(suffix)) out.push(suffix);
    }
    return out;
  }

  findExactByTokens(
    prefix: string,
    stem: string,
    suffix: string,
  ): CourseDefinition | undefined {
    const matches =
      this.byPrefixAndStem.get(this.prefixStemKey(prefix, stem)) ?? [];
    const wanted = suffix.trim().toUpperCase();
    return matches.find((c) => {
      const actual = c.tokens.suffix.toUpperCase();
      if (actual === wanted) return true;
      // Tolerate callers passing "1" for a stored "-1" suffix token.
      if (wanted !== '' && !wanted.startsWith('-') && actual === `-${wanted}`) return true;
      return false;
    });
  }

  /* -------------------------------------------------------------------------
   * Grammar helpers
   * ------------------------------------------------------------------------- */

  getGrammar(): PrefixGrammar {
    return this.grammar;
  }

  getPrefixDefault(prefix: string): PrefixDefaultRule | undefined {
    return this.grammar.prefixDefaults[prefix.trim().toUpperCase()];
  }

  getCascadingRule(prefix: string): CascadingPrefixRule | undefined {
    return this.grammar.cascading?.[prefix.trim().toUpperCase()];
  }

  /** Longest-match prefix tokenization for the parser layer (audit §2.1):
   *  "CBEMC-1" prefers prefix "CB" over "CBE" if only CB is registered. */
  tokenize(rawCode: string): { prefix: string; rest: string } | undefined {
    const code = rawCode.trim().toUpperCase();
    let best = '';
    const prefixes = new Set<string>([
      ...this.grammar.knownPrefixes,
      ...Object.keys(this.grammar.cascading ?? {}),
      ...Object.keys(this.grammar.prefixDefaults),
    ]);
    for (const prefix of prefixes) {
      const p = prefix.toUpperCase();
      if (code.startsWith(p) && p.length > best.length) best = p;
    }
    return best === '' ? undefined : { prefix: best, rest: code.slice(best.length) };
  }

  /** Full `{prefix, stem, suffix}` tokenization:
   *  1) exact catalog tokens, 2) grammar special regex patterns,
   *  3) longest-match cascading prefix/stem split. */
  tokenizeTokens(rawCode: string): CourseCodeToken | undefined {
    const code = rawCode.trim().toUpperCase();
    const catalogDef = this.find(code);
    if (catalogDef) {
      return {
        prefix: catalogDef.tokens.prefix.toUpperCase(),
        stem: catalogDef.tokens.stem.toUpperCase(),
        suffix: catalogDef.tokens.suffix.toUpperCase(),
      };
    }

    for (const special of this.grammar.specialTokenPatterns) {
      let regex: RegExp;
      try {
        regex = new RegExp(special.pattern, 'i');
      } catch {
        continue;
      }
      const match = regex.exec(code);
      if (!match) continue;
      const expand = (value: string): string =>
        value.replace(/\$(\d+)/g, (_all, idx: string) => match[Number(idx)] ?? '').toUpperCase();
      return {
        prefix: expand(special.tokens.prefix),
        stem: expand(special.tokens.stem),
        suffix: expand(special.tokens.suffix),
      };
    }

    const longest = this.tokenize(code);
    if (!longest) return undefined;
    const prefix = longest.prefix;
    const rule = this.getCascadingRule(prefix);
    if (!rule) return { prefix, stem: longest.rest, suffix: '' };

    let remainder = longest.rest;
    if (rule.prefixJoiner !== '' && remainder.startsWith(rule.prefixJoiner)) {
      remainder = remainder.slice(rule.prefixJoiner.length);
    }
    const stems = Object.keys(rule.stems).sort((a, b) => b.length - a.length);
    for (const stem of stems) {
      const normalizedStem = stem.toUpperCase();
      if (normalizedStem === '' || remainder.startsWith(normalizedStem)) {
        return {
          prefix,
          stem: normalizedStem,
          suffix: remainder.slice(normalizedStem.length),
        };
      }
    }
    return { prefix, stem: remainder, suffix: '' };
  }

  /* -------------------------------------------------------------------------
   * Dynamic registry bundles (manifest / policy / colleges / flowcharts)
   * ------------------------------------------------------------------------- */

  getManifest(): RegistryManifest | undefined {
    return this.manifest;
  }

  getPolicy(): HandbookPolicy | undefined {
    return this.policy;
  }

  getColleges(): readonly CollegeConfig[] {
    return this.collegesList;
  }

  getCollege(collegeId: string): CollegeConfig | undefined {
    return this.collegesById.get(collegeId.trim().toUpperCase());
  }

  getProgramsByCollege(collegeId: string): readonly DegreeProgramSpec[] {
    return this.getCollege(collegeId)?.programs ?? [];
  }

  getFlowchart(flowchartId: string): FlowchartFile | undefined {
    return this.flowchartsById.get(flowchartId.trim().toLowerCase());
  }

  getFlowcharts(): readonly FlowchartFile[] {
    return this.flowchartsList;
  }

  getDefaultFlowchart(): FlowchartFile | undefined {
    return this.flowchartsList[0];
  }
}
