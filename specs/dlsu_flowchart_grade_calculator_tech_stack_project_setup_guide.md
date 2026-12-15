# DLSU Flowchart Grade Calculator — Tech Stack & Project Setup Guide

> **Architecture Goal:** A curriculum-agnostic, zero-server-cost DLSU Manila academic planner & GPA engine featuring manual **Term Tabs**, a **Standardized Google Sheets / Google Docs Parser**, a **DLSU Student Handbook (2021–2025) Rules Engine**, and a **DAG Flowchart Visualizer** with automatic edge cleanup.

---

## 1. Full-Stack Breakdown

### A. Frontend & UI Layer
* **Framework:** **React 18+ with TypeScript (`react-ts`)**
  * *Why:* Changing one course grade cascades across prerequisite locks, TGPA, CGPA, CCS 27-unit failure caps, and 4 honors tiers. React's reactive state model + TypeScript's strict unions (`GradeValue`, `CourseEntry`) prevent unit/grade type bugs.
* **Build Tool:** **Vite**
  * *Why:* Sub-second HMR (Hot Module Replacement), native TypeScript support, and clean static bundle output for Vercel / GitHub Pages.
* **Styling & Design System:** **Tailwind CSS v3/v4**
  * *Why:* Rapidly builds dense, responsive Term Tab tables and DLSU Green (`#006937`) status indicators without CSS bloat.
* **UI Primitives & Icons:** **Lucide React** + **Radix UI** (optional for accessible modals/dropdowns)
  * *Why:* Crisp icons for prerequisite locks, CBL co-requisite badges, retake logs, and honors medals.

### B. Client-Side "Backend", Storage & Parser Layer
*(Zero external database required—100% private in-browser execution with optional cloud file import)*
* **State Management:** **Zustand** (with `persist` middleware) or **React `useReducer` + Context**
  * *Why:* Decouples UI components from the DLSU math engine and automatically syncs Term Tabs to `localStorage`.
* **Google Sheets / CSV Parser:** **PapaParse (`papaparse`)**
  * *Why:* Handles quoted commas in course titles (e.g., `"Science, Technology, and Society"`), strips parenthesized non-academic units like `(3)` or `(0)`, and maps rows into `TermTab[]`.
* **Google Docs / Markdown Parser:** **Custom Regex + Table Tokenizer (`templateParser.ts`)**
  * *Why:* Parses pasted Google Docs tables or `## Y1 - T1` Markdown headings and tokenizes DLSU's official requisite shorthand (`h: CBPROG2`, `s: STT101A`, `co: LBYCBC1`).
* **Export / Backup:** **Native Browser `Blob` JSON & CSV Export**
  * *Why:* Lets students export their entire Term Tabs state or download a pre-formatted `.csv` template for Google Sheets.

### C. Animations & Micro-Interactions
* **UI & Tab Transitions:** **Framer Motion (`framer-motion`)**
  * *Why:* Smooth `layoutId` sliding underline for the Term Tabs strip (`[All Terms]` | `[Y1 T1]` | `[Y1 T2]` | `[+ Add Term]`), spring animations for modals/drawers, and staggered card entrances.
* **SVG Edge & Path Animations:** **CSS `stroke-dashoffset` + Hardware-Accelerated Opacity/Transform**
  * *Why:* Animates prerequisite flow lines smoothly on hover without causing main-thread React re-render lag.

### D. Graphs, DAG Layout & Graph Cleanup Layer
* **Graph Engine Choice:** **Custom Chronological Column Grid + Dynamic SVG Overlay** *(or **React Flow (`@xyflow/react`)** if you want zoom/pan minimaps)*
  * *Why Custom Grid + SVG wins for DLSU Flowcharts:* Unlike free-floating mind maps, a DLSU curriculum is a **strict chronological matrix** (Term 1 $\rightarrow$ Term 12). Pinning nodes into Term Columns with an SVG Bezier layer guarantees exact term alignment.
* **Graph Layout & Cleanup Algorithms (Crucial for User-Generated Flowcharts):**
  When users manually add subjects or import custom Sheets/Docs, raw dependency graphs can quickly become messy ("spaghetti arrows"). Implement these three graph cleanup passes in `src/graph/graphCleanup.ts`:
  1. **Cycle Detection (DFS 3-Color Check):** Detects accidental circular prerequisites (e.g., `A -> B -> A` entered by mistake in a Sheet) and flags them before rendering so layout never enters an infinite loop.
  2. **Transitive Reduction (Redundant Edge Removal):** If `CBPROG1 -> CBPROG2` and `CBPROG2 -> CBPROG3` exist, and a user also adds `CBPROG1 -> CBPROG3`, transitive reduction hides the redundant long-jump arrow while preserving reachability.
  3. **Barycenter Row Ordering (Crossing Minimization):** Within each Term Column, sorts course cards vertically based on the average vertical row index of their prerequisite parents in the previous term—dramatically reducing criss-crossing SVG lines.

---

## 2. Project Folder Architecture

```text
dlsu-flowchart-calculator/
├── index.html
├── package.json
├── tailwind.config.js
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── types/
    │   └── curriculum.ts         # Canonical StudentPlan, TermTab, CourseEntry, GradeValue types
    ├── engine/
    │   ├── dlsuRules.ts          # Pure DLSU Handbook math (4->3 rounding, 27u cap, 2.5 retake, Honors)
    │   └── targetSimulator.ts    # Remaining units & Latin Honors feasibility calculator
    ├── parser/
    │   ├── templateParser.ts     # Google Sheets (CSV) & Google Docs (Markdown/Table) parser
    │   └── templates.ts          # Blank & sample CSV / Google Docs templates for 1-click copy
    ├── graph/
    │   ├── graphCleanup.ts       # Cycle detection, transitive reduction, barycenter row sorting
    │   └── bezierRouting.ts      # SVG cubic bezier path & port-offset calculator
    ├── store/
    │   └── usePlanStore.ts       # Zustand state + localStorage persistence + undo/redo
    └── components/
        ├── TopStandingBar.tsx    # Global CGPA, Units (Acad vs Non-Acad), 27u Failure Meter, Honors
        ├── TermTabStrip.tsx      # Animated horizontal tabs ([Flowchart View] | [Y1 T1] | [+ Add Term])
        ├── TermEditorView.tsx    # Single-term subject table, inline "+ Add Subject", TGPA & DL card
        ├── FlowchartGraphView.tsx# Macro 12-term DAG view with cleaned SVG prerequisite connectors
        └── ImportTemplateModal.tsx# Paste Google Docs / upload Google Sheets CSV + copy templates
```

---

## 3. Step-by-Step Project Setup Commands

Run these commands in your terminal to scaffold the project from scratch:

```bash
# 1. Create Vite + React + TypeScript project
npm create vite@latest dlsu-flowchart-calculator -- --template react-ts
cd dlsu-flowchart-calculator

# 2. Install core UI, state, animation, and parser dependencies
npm install zustand lucide-react framer-motion papaparse

# 3. Install TypeScript types for PapaParse
npm install -D @types/papaparse

# 4. Install and initialize Tailwind CSS
npm install -D tailwindcss postcss autoprefixer
npx tailwindcss init -p

# 5. Start development server
npm run dev
```

---

## 4. Standardized Google Sheets & Google Docs Parser Contract

Both manual entry in **Term Tabs** and imported files normalize into the same canonical schema:

### A. Canonical TypeScript Interface (`src/types/curriculum.ts`)
```typescript
export type GradeValue =
  | 4.0 | 3.5 | 3.0 | 2.5 | 2.0 | 1.5 | 1.0 | 0.0
  | '9.9' | 'P' | 'F' | 'W' | 'PENDING';

export interface CourseEntry {
  id: string;             // Unique UUID per enrollment attempt (supports retakes of same code)
  code: string;           // e.g., "CBDSALG"
  name: string;           // e.g., "CBL: Data Structures and Algorithms"
  units: number;          // Numeric value (e.g., 3)
  isAcademic: boolean;    // false if units were in parentheses e.g. "(3)" or "(0)"
  grade: GradeValue;
  hardPrereqs: string[];  // Must pass (>= 1.0 or 'P')
  softPrereqs: string[];  // Must have taken (attempted)
  coReqs: string[];       // Must enroll in the same term
}

export interface TermTab {
  termId: string;         // e.g., "y1-t1"
  label: string;          // e.g., "Y1 · T1 (2024–2025)"
  order: number;          // Chronological index (0, 1, 2...)
  courses: CourseEntry[];
}
```

### B. Standardized Google Sheets CSV Template
Users can maintain a single sheet with these exact headers and export as `.csv` (or paste directly):

```csv
Term,Course Code,Course Title,Units,Academic,Grade,Requisites
Y1-T1,CBPROG1,Logic Formulation and Introductory Programming,3,TRUE,3.5,
Y1-T1,CBEMC-1,CBL: Introduction to Computing and Digital Circuits,3,TRUE,3.0,"co: LBYCBC1"
Y1-T1,LBYCBC1,CBL: Introduction to Computing and Digital Circuits Lab,2,TRUE,3.0,"co: CBEMC-1"
Y1-T1,NSTP101,NSTP Orientation,(0),FALSE,P,
Y1-T2,CBPROG2,Programming with Structured Data Types,3,TRUE,PENDING,"h: CBPROG1"
```

### C. Standardized Google Docs Table Template
Users can paste a Google Docs table structured with `## Term Name` headings:

```markdown
## Y1 - T1 (2024–2025)
| Code | Course Title | Units | Grade | Requisites |
| :--- | :--- | :--- | :--- | :--- |
| CBPROG1 | Logic Formulation and Introductory Programming | 3 | 3.5 | - |
| CBEMC-1 | CBL: Introduction to Computing and Digital Circuits | 3 | 3.0 | co: LBYCBC1 |
| LBYCBC1 | CBL: Introduction to Computing and Digital Circuits Lab | 2 | 3.0 | co: CBEMC-1 |
| NSTP101 | NSTP Orientation | (0) | P | - |
```

---

## 5. Key DLSU Handbook (2021–2025) Rules Checklist for `dlsuRules.ts`

1. **4-to-3 Decimal Rounding (Sec. 10.6):** Round raw GPA to 4 decimal places first (`Math.round(raw * 10000) / 10000`), then round to 3 decimal places (`Math.round(fourDec * 1000) / 1000`).
2. **Academic vs. Non-Academic Units (Sec. 10.5):** Units written in parentheses `(3)` or `(0)` have `isAcademic: false` and are excluded from TGPA/CGPA calculations, though failing them (`F`) still disqualifies a student from Dean's List and Latin Honors.
3. **CCS 27-Unit Failure Cap & 2.5 Redemption (Sec. 10.17):**
   * Accumulate failed academic units (`0.0`). Ineligible at **27 units** (unless $\le 30\%$ of curriculum academic units remain).
   * If a failed course is retaken and earns **$\ge 2.5$**, subtract the original failed units from the 27-unit retention counter—**but keep the original `0.0` inside the CGPA calculation**.
4. **Lecture & Lab Co-Requisites (Sec. 10.10):** Graded separately, but **both** must be passed to unlock downstream prerequisites.
5. **Deferred `9.9` Rule (Sec. 10.3.1):** Valid only for Thesis/Practicum; converts to `0.0` if not completed within 1 term.
6. **Honors Eligibility (Sec. 11 & 12):**
   * **Dean's List:** $\ge 12$ academic units in the term, no academic grade $< 2.0$, no non-academic `F` (`First Honors` $\ge 3.400$; `Second Honors` $3.000\text{–}3.399$).
   * **Latin Honors:** `Summa` ($3.800$), `Magna` ($3.600$), `Cum Laude` ($3.400$), `Honorable Mention` ($3.200$), with **zero** `0.0` or `F` grades in entire history.