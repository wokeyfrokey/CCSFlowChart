# DLSU Grade Dashboard — UI Theme, Typography & Motion Design Specs

> **Design Direction:** *Editorial Academic Precision meets Modern Lasallian Heritage.*
> Combines authoritative **editorial serifs** for headers with a **rounded, high-legibility humanist/transitional serif** for tabular figures, GPAs, and course codes—wrapped in a deep **Dark Cyan-Green** palette with seamless **Light Mode**, **Dark Mode**, and tactile **Framer Motion** physics.

---

## 1. Typography System (Dual-Serif Architecture)

Using two distinct serif personalities creates an unmistakable academic, ledger-like clarity without sacrificing screen legibility at small sizes (`11px–13px`):

### 1.1 Font Pairings & Google Fonts Import
```css
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700;9..144,800&family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600;8..60,700&display=swap');
```

| Role | Primary Font | Fallback Stack | Characteristics & Why It Works |
| :--- | :--- | :--- | :--- |
| **Display & Section Headers** (`--font-header`) | **`Fraunces`** *(Optical size 9–144, SemiBold/Bold)* | `'Playfair Display', Georgia, serif` | Warm, authoritative editorial serif with soft organic terminals—gives the 4-Year Journey header, Year banners, and modal titles classic university prestige. |
| **Data, Numbers, GPAs & Course Codes** (`--font-data`) | **`Source Serif 4`** *(or **`Newsreader`**)* | `'Lora', 'Charter', Georgia, serif` | Open counters, rounded apertures, and crisp tabular numerals (`font-variant-numeric: tabular-nums lining-nums`). Keeps `3.400`, `181(9)`, `CBPROG1`, and `LBYCBC1` effortlessly scannable even in dense 12-term grids. |

### 1.2 Mandatory OpenType Numeric Rules
To prevent GPA numbers and unit counters from jittering horizontally when grades update, apply this utility class across all grade pills, TGPA/CGPA counters, and course codes:

```css
.font-dlsu-header {
  font-family: 'Fraunces', Georgia, serif;
  letter-spacing: -0.02em;
}

.font-dlsu-data {
  font-family: 'Source Serif 4', 'Newsreader', Georgia, serif;
  font-variant-numeric: tabular-nums lining-nums;
  font-feature-settings: "tnum" 1, "lnum" 1, "cv01" 1;
}
```

### 1.3 Typographic Scale
* **Hero / Global CGPA Readout:** `1.875rem` (`30px`), `Source Serif 4`, Weight `700`, `tabular-nums`.
* **Page & Modal Titles:** `1.25rem–1.5rem` (`20px–24px`), `Fraunces`, Weight `700`.
* **Year & Term Column Headers:** `0.95rem` (`15px`), `Fraunces`, Weight `700`.
* **Course Code Badge (`CBAPDEV`, `LCLSTWO`):** `0.8125rem` (`13px`), `Source Serif 4`, Weight `700`, `tracking-wide` (`0.03em`).
* **Course Title & Metadata:** `0.75rem` (`12px`), `Source Serif 4`, Weight `400` / `500`, `leading-snug` (`1.35`).

---

## 2. Dark Cyan-Green Color System (Light Mode & Dark Mode)

Instead of bright neon green, the palette anchors on a rich **Deep Cyan-Green (`#064E40` / `#085F4E`)**—evoking classic library desk lamps, botanical cyan, and DLSU's academic gravitas—paired with warm alabaster surfaces in Light Mode and deep pine-slate surfaces in Dark Mode.

### 2.1 CSS Custom Properties (`src/styles/theme.css`)

```css
:root,
[data-theme="light"] {
  /* Core Surfaces */
  --bg-canvas: #F4F7F6;             /* Soft cool-mist alabaster */
  --bg-surface: #FFFFFF;            /* Crisp card & column surface */
  --bg-surface-elevated: #EBF2F0;   /* Subtle cyan-tinted hover/tab well */
  --border-subtle: #D1DFDC;         /* Muted sage-slate border */
  --border-strong: #9BB8B2;

  /* Brand Dark Cyan-Green Accents */
  --brand-primary: #064E40;         /* Deep Dark Cyan-Green (Header, Primary CTA) */
  --brand-primary-hover: #086654;   /* Interactive hover state */
  --brand-secondary: #0F766E;       /* Rich Teal-Cyan (Active tabs, links) */
  --brand-tint: #E0F2EE;            /* Soft cyan-green pill fill */
  --brand-tint-text: #04392F;

  /* Typography */
  --text-primary: #0D1F1C;          /* Deep forest-charcoal ink */
  --text-secondary: #3E5652;        /* Muted slate-pine */
  --text-muted: #68807C;

  /* Semantic Academic Status (Handbook Rules) */
  --status-pass-bg: #E6F5F0;
  --status-pass-border: #0D7A5F;
  --status-pass-text: #064E40;

  --status-fail-bg: #FDF0F0;
  --status-fail-border: #C83E3E;
  --status-fail-text: #8F1D1D;

  --status-defer-bg: #FEF7E6;       /* 9.9 Deferred / Soft Prereq Warning */
  --status-defer-border: #C98218;
  --status-defer-text: #7C4A03;

  --status-honor-bg: #FBF5E4;       /* Dean's List / Latin Honors Gold Accent */
  --status-honor-border: #B88924;
  --status-honor-text: #6E4F0B;

  /* SVG Graph Connectors */
  --edge-default: #B6CBC6;
  --edge-upstream: #D97706;
  --edge-downstream: #0D7A5F;
  --edge-coreq: #0284C7;
}

[data-theme="dark"] {
  /* Core Surfaces */
  --bg-canvas: #071311;             /* Deep obsidian-pine canvas */
  --bg-surface: #0D1F1C;            /* Elevated dark cyan-slate card */
  --bg-surface-elevated: #142D29;   /* Hover / interactive wells */
  --border-subtle: #1E3E38;
  --border-strong: #2E5C53;

  /* Brand Dark Cyan-Green Accents */
  --brand-primary: #0A5C4C;         /* Rich Dark Cyan-Green header bar */
  --brand-primary-hover: #0E7561;
  --brand-secondary: #2DD4BF;       /* Luminous seafoam-cyan highlights */
  --brand-tint: #113831;
  --brand-tint-text: #99F6E4;

  /* Typography */
  --text-primary: #ECF5F3;          /* Soft warm off-white ink */
  --text-secondary: #A3C2BC;
  --text-muted: #6C8F89;

  /* Semantic Academic Status (Dark Mode Calibrated) */
  --status-pass-bg: #0C2E27;
  --status-pass-border: #10B981;
  --status-pass-text: #6EE7B7;

  --status-fail-bg: #2E1114;
  --status-fail-border: #F43F5E;
  --status-fail-text: #FDA4AF;

  --status-defer-bg: #2D200B;
  --status-defer-border: #F59E0B;
  --status-defer-text: #FCD34D;

  --status-honor-bg: #29210D;
  --status-honor-border: #EAB308;
  --status-honor-text: #FDE047;

  /* SVG Graph Connectors */
  --edge-default: #254A43;
  --edge-upstream: #F59E0B;
  --edge-downstream: #2DD4BF;
  --edge-coreq: #38BDF8;
}
```

### 2.2 Tailwind CSS Token Mapping (`tailwind.config.js`)
Bind Tailwind utility classes directly to those CSS variables so switching `data-theme="dark"` updates every card, border, and SVG arrow instantaneously without component re-renders:

```javascript
export default {
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        header: ['Fraunces', 'Georgia', 'serif'],
        data: ['"Source Serif 4"', 'Newsreader', 'Georgia', 'serif'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-surface-elevated)',
        subtle: 'var(--border-subtle)',
        brand: {
          DEFAULT: 'var(--brand-primary)',
          hover: 'var(--brand-primary-hover)',
          secondary: 'var(--brand-secondary)',
          tint: 'var(--brand-tint)',
          tintText: 'var(--brand-tint-text)',
        },
      },
    },
  },
};
```

---

## 3. Smooth & Interactable Motion System (`Framer Motion`)

Every animation serves a **functional comprehension goal**—showing how grades ripple into CGPA, how prerequisites unlock downstream courses, and how Term Tabs transition smoothly—while respecting `prefers-reduced-motion`.

### 3.1 Physics & Easing Constants (`src/styles/motionTokens.ts`)

```typescript
export const DLSU_MOTION = {
  // Snappy, tactile spring for tabs, pills, and card lifts (zero mushy bounce)
  tactileSpring: {
    type: 'spring',
    stiffness: 420,
    damping: 32,
    mass: 0.8,
  },
  // Smooth deceleration curve for drawers, modals, and SVG path drawing
  editorialEase: [0.22, 1, 0.36, 1] as const,
  // Micro-interaction hover lift
  cardHover: {
    y: -2,
    transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
  },
  cardTap: {
    scale: 0.985,
    transition: { duration: 0.08 },
  },
};
```

### 3.2 Signature Interactive Animations

1. **Sliding Tab Indicator (`layoutId` Shared Element):**
   * Both the **Setup Variables Tab Strip** (`Total Units` | `Course Builder` | `Honors` | `Templates`) and **Term Tabs** (`All 12 Terms` | `Y1•T1` | `Y1•T2`...) use Framer Motion's `<motion.div layoutId="activeTabPill" transition={DLSU_MOTION.tactileSpring} />` so the Dark Cyan-Green pill glides fluidly between tabs.
2. **Rolling Numeric Counters (`AnimatedStatNumber`):**
   * When a user changes a grade on any course card, the **CGPA (`3.400`)**, **Term TGPA**, and **Accumulated Failure Units (`0 / 27`)** smoothly interpolate from old value to new value over `280ms` using `requestAnimationFrame` + `editorialEase`, giving immediate tactile feedback on how much a single subject moves the needle.
3. **Interactive Prerequisite Chain Illumination (SVG + Card Dimming):**
   * **Hovering or focusing** a course card (e.g., `CBDSALG`):
     * Upstream prerequisites (`CBPROG2`, `CCDSTRU`) illuminate with a warm **amber** ring and animated SVG flow dashes (`stroke-dashoffset` marching forward).
     * Downstream unlocked courses (`CBALGCM`, `CBINTSY`) illuminate with a **cyan-emerald** ring.
     * Unrelated courses smoothly dim to `opacity: 0.28` (`180ms` transition), turning a dense 60-course flowchart into an effortless visual trace.
4. **Cascading Token Dropdowns (`AnimatePresence`):**
   * In the `[Prefix ▼] + [Stem ▼] + [Suffix ▼]` Course Builder bar, changing `Prefix` triggers a crisp `140ms` horizontal slide-fade (`x: -6 -> 0, opacity: 0 -> 1`) on the `Stem` and `Suffix` selectors so the user visually notices the filtered options updating.
5. **Theme Toggle Micro-Animation (Light $\leftrightarrow$ Dark Mode):**
   * Clicking the Sun/Moon toggle rotates the icon (`rotate: 180deg`) with `tactileSpring` while a `250ms` CSS color transition (`transition-colors duration-200`) cross-fades `--bg-canvas` and `--bg-surface` without flashing.

---

## 4. Component-Level Visual & Interaction Checklist

| UI Element | Typography | Dark Cyan-Green Styling (Light / Dark) | Interactive Motion |
| :--- | :--- | :--- | :--- |
| **Global Top Bar** | `Fraunces` Bold title + `Source Serif 4` batch tag | Deep `#064E40` / `#0A5C4C` banner with crisp white/mint serif contrast | Sticky backdrop blur on scroll (`backdrop-blur-md`) |
| **CGPA & Units KPI Cards** | `Source Serif 4` `700` `tabular-nums` | `--bg-surface` with `1px solid --border-subtle` and left accent bar | Smooth numeric count-up/down tween on grade edit |
| **Course Code Pill** | `Source Serif 4` `700` (`CBEMC-1`, `LCLSTWO`) | `--brand-tint` fill + `--brand-tint-text` | Subtle scale pulse (`1.04`) when assembled in Builder |
| **Course Card** | `Source Serif 4` for code, units `(3)`, and title | Status-tinted border (`--status-pass-border`, `--status-fail-border`, or dashed locked border) | `whileHover={{ y: -2 }}`, `whileTap={{ scale: 0.985 }}`, highlights DAG chain |
| **Dean's List / Honors Badge** | `Fraunces` `600` (`1st DL`, `Cum Laude`) | Warm academic gold (`--status-honor-bg` + `--status-honor-border`) | Spring pop-in (`scale: 0.85 -> 1`) when threshold is crossed |