# DLSU Grade Dashboard — Devil's Advocate Audit & Blind Spots

> **Purpose:** Stress-test our architecture *before* writing production code. Every item below is a real-world failure mode—either a subtle **DLSU Student Handbook edge case**, a **technical/UX trap**, or a **junior-handover bottleneck**—that could silently corrupt a student's GPA or break the app when other colleges are added.

---

## 1. DLSU Handbook & Academic Edge Cases You May Have Missed

### 1.1 The "4-Year × 3-Term" Grid Breaks for Irregulars, Shiftees & Delayed Students
* **Severity:** 🔴 High
* **What Was Missed:** Designing the singular Journey Page around a fixed **4-Year × 3-Term (12-column)** matrix assumes every student graduates on time in 12 terms.
* **Why It Breaks:** Many DLSU students (especially in CCS and GCOE) take **Term 13–15 (Year 5 / Terminal Year)**, take **Summer Terms**, file a **Leave of Absence (LOA)**, or are **Double-Degree / Ladderized (`BSCS-MSCS`)** students who have 14–16 terms.
* **Concrete Fix:** Make the 12-term grid the *default starting template*, but allow **`+ Add Term` / `+ Add Year 5` / `+ Add Summer Term`** dynamically. Also add an **`isLOA: boolean`** toggle on any term so LOA terms don't break the **Jose Rizal Honor Society** residency check (Sec. 12.3 explicitly excludes LOA and academic exchange terms!).

### 1.2 Shiftee Failure Exclusion Rule (Handbook Sec. 2.5.2)
* **Severity:** 🔴 High
* **What Was Missed:** Our failure cap counter currently sums all `0.0` academic courses in the student's history.
* **Why It Breaks:** Under **Sec. 2.5.2**, when a student shifts to a new program, failures in courses that are **not part of the new curriculum** are **excluded from the 27-unit / 24-unit failure cap**, *but they MUST still remain in the CGPA computation*!
* **Concrete Fix:** Add a boolean flag `countsTowardCurrentCurriculum: boolean` (default `true`) on `CourseEntry`. When `false` (e.g., a failed Engineering course after shifting to BSCS), include it in `CGPA` and `anyFailureInHistory`, but **skip it** in `accumulatedFailedUnits`.

### 1.3 Transferees & Cross-Enrolled Courses (Handbook Sec. 10.7, 10.8 & 12.4.1)
* **Severity:** 🟠 Medium
* **What Was Missed:** The current schema assumes every passed course was taken at DLSU and contributes to CGPA.
* **Why It Breaks:** Credited transfer courses (up to 20% of curriculum) and cross-enrolled courses **satisfy prerequisites and earned units**, but are **excluded from DLSU CGPA**. Furthermore, **Sec. 12.4.1** requires **$\ge 80\%$ of total credits** to be earned in residence at DLSU to qualify for Latin Honors.
* **Concrete Fix:** Add `creditOrigin: 'DLSU' | 'TRANSFER_CREDITED' | 'CROSS_ENROLLED'` to `CourseEntry`. Exclude non-DLSU origins from GPA math, count them toward earned units and prerequisites, and compute a live **Residency Ratio** (`dlsuEarnedUnits / totalEarnedUnits >= 0.80`) for Latin Honors.

### 1.4 Course Equivalents & Curriculum Renames (`CCPROG1` vs. `CBPROG1`)
* **Severity:** 🟠 Medium
* **What Was Missed:** Prerequisite matching currently checks exact string equality (`reqCode === course.code`).
* **Why It Breaks:** DLSU frequently renames courses across ID batches (e.g., `CCPROG1` $\rightarrow$ `CBPROG1`, `GEETHIC` $\rightarrow$ `CBETHIC`, `CCDSALG` $\rightarrow$ `CBDSALG`). If a shiftee or returning student took `CCPROG1` and switches to the ID 124 flowchart, `CBPROG2` will falsely show as **Locked**.
* **Concrete Fix:** Add an optional `equivalents: string[]` array to `CourseDefinition` in `catalog_*.json` (e.g., `"CBPROG1": { equivalents: ["CCPROG1", "COMPRO1"] }`). The prerequisite checker passes if *either* the course code *or* any of its equivalents has been passed.

---

## 2. Technical & UX Architecture Traps

### 2.1 `tokenizeDLSUCode()` Will Mangle Non-CCS Course Codes
* **Severity:** 🔴 High
* **What Was Missed:** Part 3's regex assumes a 2-letter prefix + stem + numeric suffix (`CB` + `PROG` + `1`).
* **Why It Breaks:** Across DLSU's other colleges, course codes do **not** follow one uniform pattern:
  * **CLA / GE:** `GEMATMW`, `GEPCOMM`, `LCFAITH`, `LCASEAN`, `GESTSOC` (2-letter `GE`/`LC` + 5-letter word, zero numbers).
  * **RVRCOB:** `ACYAVA1`, `COBLAW1`, `FDNACCT`, `MADMKT1` (3-letter prefixes like `ACY`, `COB`, `FDN`, `MAD`).
  * **GCOE:** `ENGALG1`, `CALENG1`, `LBYEC2A`, `EMATH11` (3–5 letter prefixes + alphanumeric suffixes like `2A`).
  * **COS:** `MTH101A`, `CHM1101`, `BIO101M`.
* **Concrete Fix:** Never rely solely on a heuristic regex for the official dropdowns. Instead, let `public/registry/shared/prefix_grammar.json` declare an **explicit ordered list of known DLSU prefixes** (longest-match-first: `LASARE`, `NSTP`, `LBY`, `ACY`, `COB`, `FDN`, `ENG`, `MTH`, `STT`, `GE`, `LC`, `CB`, `CC`, `CS`, `ST`, `PE`), and allow `catalog_*.json` to explicitly override `tokens: { prefix, stem, suffix }` whenever a code is irregular.

### 2.2 SVG Prerequisite Lines Will Lag or Break During Animations & Mobile Scroll
* **Severity:** 🟠 Medium
* **What Was Missed:** Measuring `getBoundingClientRect()` for 40+ SVG Bezier paths while Framer Motion is animating card positions (`y`, `scale`, `layout`) causes the SVG arrows to detach or jitter mid-animation. On mobile screens (`< 768px`), a 12-column horizontal SVG overlay is nearly unreadable.
* **Concrete Fix:**
  1. **Hide SVG lines by default on mobile (`< 768px`)** and default mobile users to the **Single-Term Tab View** with clickable "Prereqs / Unlocks" chips instead of arrows.
  2. On desktop, **fade SVG arrows out (`opacity: 0`) during layout transitions** (e.g., toggling Minor or adding a course) and recalculate once `onLayoutAnimationComplete` fires, rather than recalculating on every animation frame.

### 2.3 `localStorage` Alone = Inevitable Student Data Loss
* **Severity:** 🟠 Medium
* **What Was Missed:** Students will input 3–4 years of grades into `localStorage`, then clear browser cookies, use Incognito, or switch from laptop to phone—losing all their work.
* **Concrete Fix:** Add a subtle **"Last backed up: Never" / "Export Backup (.json)"** reminder pill in the header once a student has entered $\ge 5$ courses, plus a **"Share / Sync via Compressed URL Hash"** option (using `lz-string` to encode the compact grade map into a bookmarkable URL) so they can open their exact grades on another device without needing a backend database.

### 2.4 Dual-Serif Legibility Risk at Micro Sizes (`10px–11px`)
* **Severity:** 🟡 Low–Medium
* **What Was Missed:** Using serifs (`Source Serif 4`) for *everything*—including tiny `9px–10px` status pills (`1st DL`, `CBL Systems 1`, `Needs: CBPROG2`)—can look muddy on low-DPI Windows laptops compared to Retina displays.
* **Concrete Fix:** Keep **`Fraunces`** for headers and **`Source Serif 4`** (`tabular-nums`) for **all primary data, GPAs, units, and course codes (`12px+`)**, but enforce a minimum font size of `11px` for serif text and slightly increased letter-spacing (`tracking-wide`) on micro-badges so strokes never bleed together on non-Retina screens.

---

## 3. Smart Controller & "God UI" Blind Spots

### 3.1 The "False Hope" Latin Honors Trap
* **Severity:** 🔴 High
* **What Was Missed:** If a student failed a 3-unit course (`0.0`) in Year 1 and uses the Smart Controller to target `3.400`, the discrete allocator might happily tell them: *"Get 3.5 in your next 12 courses to hit 3.400!"*—misleading them into thinking they can still graduate **Cum Laude**.
* **Concrete Fix:** Whenever `anyFailureInHistory === true`, the Smart Controller **must** display a persistent, unmistakable warning banner: *"Your CGPA can still reach 3.400, but per Handbook Sec. 12.4.4, Latin Honors is permanently disqualified due to a prior 0.0 / FAIL."*

### 3.2 "God UI" Screen Real Estate Bloat
* **Severity:** 🟠 Medium
* **What Was Missed:** Putting a persistent "God UI" HUD + Tier 1 Degree Header + Tier 2 Setup Variables Tabs all pinned at the top of the screen will eat **40–50% of a 13-inch laptop's vertical height**, leaving almost no room to actually see the 12-term flowchart!
* **Concrete Fix:** Keep the persistent **God UI** as a **slim, single-row docked bar (`48px–56px` tall)** at the bottom or top of the viewport showing only `[Actual vs. Predictor Toggle] | [Actual CGPA -> Projected CGPA] | [Severity Pill] | [Expand Advisor ▲]`. The full Target Allocator and Scenario controls expand as a **floating slide-up drawer/popover** only when clicked.

---

## 4. Junior Maintainer & Handover Blind Spots

### 4.1 Non-CS Juniors Won't Run `tsx` CLI Scripts
* **Severity:** 🟡 Medium
* **What Was Missed:** Requiring juniors to clone the repo, install Node 20, and run `npm run ingest:csv` works great for CCS juniors—but if a **RVRCOB, CLA, or GCOE** student org wants to contribute their college's flowchart, the terminal barrier will stop them.
* **Concrete Fix:** Expose the exact same **CSV-to-JSON Converter & Zod Validator** right inside the web app's **"Developer / Maintainer Mode"** modal (e.g., `?maintainer=true` or a footer link). A non-technical contributor can upload their Google Sheet CSV in the browser, see live Zod validation errors, and click **"Download Ready-to-PR `catalog.json`"** to submit directly on GitHub's web UI!

---

## 5. Priority Action Summary (What to Patch Before Milestone 1)

| Priority | Blind Spot Caught | Required Schema / Architecture Patch |
| :--- | :--- | :--- |
| **P0** | Shiftee failures & Transferee credits | Add `countsTowardCurrentCurriculum: boolean` and `creditOrigin: 'DLSU' \| 'TRANSFER_CREDITED' \| 'CROSS_ENROLLED'` to `CourseEntry`. |
| **P0** | Irregulars / Year 5 / LOA terms | Make `TermTab[]` dynamically expandable (`+ Add Term`, `isLOA: boolean`). |
| **P0** | Non-CCS course code tokenization | Use longest-match-first prefix list in `prefix_grammar.json` + explicit `tokens` in `catalog_*.json`. |
| **P1** | Course renames (`CCPROG1` vs `CBPROG1`) | Add `equivalents: string[]` to `CourseDefinition`. |
| **P1** | God UI vertical height on 13" laptops | Make God UI a slim `52px` docked bar with an expandable Advisor drawer. |
| **P2** | Browser `localStorage` data loss | Add backup reminder pill + optional compressed URL-hash export. |