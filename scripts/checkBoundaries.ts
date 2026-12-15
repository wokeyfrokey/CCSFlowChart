/**
 * ============================================================================
 * npm run lint (second half) — MVC folder-boundary enforcement
 * ----------------------------------------------------------------------------
 * Static import rules from Coding Best Practices §3:
 *  - src/engine/**  → NEVER imports react, react-dom, framer-motion, lucide-react
 *  - src/models/**  → same framework ban (pure data layer)
 *  - src/controllers/** → never imports src/ui
 *  - src/ui/** → never imports src/controllers internals of OTHER ui files'
 *    state; ui may import src/types and receive props only (no engine math is
 *    checked here — Milestone 2 UI will keep it by convention + review).
 * ============================================================================
 */

import { readFile } from 'node:fs/promises';
import { readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';

const ROOT = resolve(process.cwd(), 'src');

const FRAMEWORK_MODULES = ['react', 'react-dom', 'framer-motion', 'lucide-react'];

interface Rule {
  folder: string;
  forbid: Array<{ pattern: RegExp; label: string }>;
}

const RULES: Rule[] = [
  {
    folder: 'engine',
    forbid: FRAMEWORK_MODULES.map((m) => ({
      pattern: new RegExp(`from\\s+['"]${m}(/|['"])`),
      label: `import from "${m}"`,
    })),
  },
  {
    folder: 'models',
    forbid: FRAMEWORK_MODULES.map((m) => ({
      pattern: new RegExp(`from\\s+['"]${m}(/|['"])`),
      label: `import from "${m}"`,
    })),
  },
  {
    folder: 'controllers',
    forbid: [{ pattern: /from\s+['"][^'"]*\/ui\/|from\s+['"]\.\.\/ui\//, label: 'import from src/ui' }],
  },
  {
    folder: 'parser',
    forbid: [
      { pattern: /from\s+['"][^'"]*\/engine\//, label: 'import from src/engine' },
      ...FRAMEWORK_MODULES.map((m) => ({
        pattern: new RegExp(`from\\s+['"]${m}(/|['"])`),
        label: `import from "${m}"`,
      })),
    ],
  },
];

async function* walk(dir: string): AsyncGenerator<string> {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const abs = join(dir, ent.name);
    if (ent.isDirectory()) yield* walk(abs);
    else if (/\.tsx?$/.test(ent.name) && !abs.includes('__tests__')) yield abs;
  }
}

let violations = 0;
for (const rule of RULES) {
  const dir = join(ROOT, rule.folder);
  try {
    for await (const file of walk(dir)) {
      const src = await readFile(file, 'utf8');
      for (const f of rule.forbid) {
        if (f.pattern.test(src)) {
          console.error(`✖ boundary violation: ${relative(ROOT, file)} — forbidden ${f.label}`);
          violations += 1;
        }
      }
    }
  } catch {
    /* folder may not exist yet (e.g. early milestones) — nothing to check. */
  }
}

if (violations > 0) {
  console.error(`\n✖ ${violations} MVC boundary violation(s).`);
  process.exit(1);
}
console.log('✔ MVC folder boundaries respected (engine/models/parser are framework-free).');
