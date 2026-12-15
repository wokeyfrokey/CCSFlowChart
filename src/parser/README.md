# src/parser/ — Ingestion Layer (Milestone 3)

Turns foreign artifacts into canonical `src/types` contracts:

- `enrollmentListParser.ts` — REGEX ingestion of the official DLSU Enrollment
  List slip (course lines like `CBPROG2 3 2.5`, parenthesized `(3)` non-academic
  units, `9.9` deferred marks, `P`/`F`/`W` normalization to `PASS`/`FAIL`/`DROPPED`).
- `transcriptCsvParser.ts` — official transcript CSV rows → `CourseEntry[]`
  with fresh `attemptId`s (retakes become separate rows, never merged).
- `codeTokenizer.ts` — longest-match prefix tokenization via
  `CatalogRepository.tokenize()` (Devil's Advocate §2.1).

**Rule:** the parser may import `src/models` + `src/types` only. No engine,
no React. Output must round-trip through Zod-validated registry lookups.
