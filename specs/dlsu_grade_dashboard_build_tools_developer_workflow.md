# DLSU Grade Dashboard — Build Tools & Developer Workflow

> **Goal:** A fast, zero-config-headache toolchain that guarantees **sub-second local development**, **strict TypeScript & JSON registry validation before every build**, and **one-command deployment** for future junior maintainers.

---

## 1. Core Toolchain Stack

| Category | Tool | Version / Spec | Purpose in This Project |
| :--- | :--- | :--- | :--- |
| **Runtime & Package Manager** | **Node.js + pnpm** *(or npm)* | Node `>= 20.18.0` (`.nvmrc`) | Fast deterministic installs via lockfile (`pnpm-lock.yaml` / `package-lock.json`). |
| **Bundler & Dev Server** | **Vite** | `v5+` / `v6+` | Instant HMR for React + Tailwind, native ESM, and optimized static production bundles (`dist/`). |
| **Type Checker** | **TypeScript (`tsc`)** | `v5.5+` (`strict: true`) | Catches grade-type mismatches (`GradeValue`), unit/academic bugs, and controller contract breaks at compile time. |
| **CSS Pipeline** | **Tailwind CSS + PostCSS** | `v3.4+` or `v4` | Compiles Dark Cyan-Green theme tokens, dual-serif utilities, and purges unused styles for tiny CSS bundles. |
| **Unit Testing** | **Vitest** | `v2+` | Runs pure TypeScript unit tests for `supremeGradeComputer.ts`, `smartGradeController.ts`, and `templateParser.ts` in milliseconds. |
| **CLI Script Runner** | **tsx** | `v4+` | Executes TypeScript maintenance scripts (`scripts/ingestDLSUCatalog.ts`, `scripts/validateRegistry.ts`) directly without a separate build step. |
| **Linting & Formatting** | **ESLint (Flat Config) + Prettier** | ESLint `v9+` | Enforces architectural import boundaries (e.g., preventing `src/engine/` from importing React) and consistent code style. |

---

## 2. `package.json` Scripts Blueprint

Every developer and junior maintainer interacts with the project through these standardized commands:

```json
{
  "name": "dlsu-flowchart-grade-calculator",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "engines": {
    "node": ">=20.0.0"
  },
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src scripts --max-warnings=0",
    "format": "prettier --write \"src/**/*.{ts,tsx,css}\" \"public/registry/**/*.json\"",
    "test": "vitest run",
    "test:watch": "vitest",
    "ingest:csv": "tsx scripts/ingestDLSUCatalog.ts",
    "validate:registry": "tsx scripts/validateRegistry.ts",
    "prebuild": "npm run validate:registry && npm run typecheck",
    "build": "vite build",
    "preview": "vite preview"
  }
}
```

### Why `prebuild` Matters
Whenever someone runs `npm run build` (locally or in CI/CD), npm automatically runs **`validate:registry`** and **`typecheck`** first. If a junior accidentally introduces a typo in `public/registry/colleges/CCS/catalog_ccs.json` or breaks a prerequisite link, **the build fails immediately with an exact error message** instead of deploying a broken app.

---

## 3. Vite & TypeScript Configuration

### 3.1 `vite.config.ts` (Deploy-Anywhere Base Path & Chunk Splitting)
```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  // Uses './' so static assets & public/registry/*.json work on both Vercel root and GitHub Pages subpaths
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Keep vendor libraries cached separately from app logic
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-motion': ['framer-motion', 'lucide-react'],
          'vendor-data': ['zustand', 'papaparse', 'zod'],
        },
      },
    },
  },
});
```

### 3.2 `tsconfig.json` (Strict Domain Safety)
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",

    /* Strictness & Guardrails */
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,

    /* Path Aliases */
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    }
  },
  "include": ["src", "scripts"]
}
```

---

## 4. Custom CLI Maintenance Tools (`scripts/`)

These two Node/TypeScript utilities make maintaining DLSU curriculum data effortless:

1. **`scripts/ingestDLSUCatalog.ts` (`npm run ingest:csv`)**
   * Reads a flat CSV exported from Google Sheets or DLSU's course offerings.
   * Runs `tokenizeDLSUCode()` to split codes into `{ prefix, stem, suffix }`.
   * Parses parenthesized non-academic units (`(3)` $\rightarrow$ `units: 3, isAcademic: false`).
   * Outputs clean, formatted JSON directly into `public/registry/colleges/<COLLEGE>/`.

2. **`scripts/validateRegistry.ts` (`npm run validate:registry`)**
   * Validates every JSON file in `public/registry/` against **Zod** schemas.
   * Checks for **dangling prerequisites** (e.g., referencing a course code that doesn't exist in the college or shared catalog).
   * Runs **3-color DFS cycle detection** on every flowchart preset.
   * Audits **unit totals** against `college.config.json` (e.g., verifying `181(9)` for BSCS ID 124).

---

## 5. Automated CI/CD Pipeline (`.github/workflows/ci.yml`)

Every Pull Request and push to `main` runs this lightweight GitHub Actions workflow so no broken curriculum pack or math regression ever reaches production:

```yaml
name: Build, Validate Registry & Test

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: '.nvmrc'
          cache: 'npm'
      - run: npm ci
      - run: npm run validate:registry
      - run: npm run typecheck
      - run: npm run lint
      - run: npm test
      - run: npm run build
```

---

## 6. Deployment Options (Zero-Backend Static Hosting)

Because the entire app—including `public/registry/*.json`, the Supreme Grade Computer, and the Smart Controller—runs 100% client-side:

* **Vercel (Recommended):** Connect the GitHub repo $\rightarrow$ Framework Preset: `Vite` $\rightarrow$ Build Command: `npm run build` $\rightarrow$ Output Directory: `dist`. Automatic preview URLs for every PR!
* **GitHub Pages:** Works out of the box with `base: './'` in `vite.config.ts` and `actions/deploy-pages@v4`.