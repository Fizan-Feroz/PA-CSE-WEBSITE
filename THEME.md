# THEME.md — Print Brutalist Visual Design System

> **Style Identity**: Indian Silkscreen Print Brutalism + Precision Engineering Artifact  
> **Inspired By**: INNOVEX '26 Poster Architecture & Technical Broadside Aesthetics  
> **Institution**: Department of Computer Science & Engineering, P.A. College of Engineering (PACE), Mangaluru  
> **Color Model**: Pigment Ink on High-Fiber Newsprint Paper  

---

## 1. Design Philosophy

The visual design system of the PA-CSE portal rejects sterile SaaS templates, translucent blur cards, and generic dark mode. Instead, it is built on the philosophy of **tactile print brutalism**:

1. **Pigment over Light**: Surfaces feel like heavy woodblock or silkscreen ink pressed onto warm, unbleached kraft paper (`#E6DED4`).
2. **Structural Honesty**: Linework is visible, uncompromising, and functional. Elements are demarcated with crisp `2px solid #111111` ink strokes.
3. **Heritage Palettes**: Grounded in deep Indian academic cobalt (`#102D69`) and vivid marigold/saffron (`#F5B700`), reminiscent of historical engineering institutions, government gazettes, and technical broadsides.
4. **Mechanical Physics**: Buttons and interactive placards do not float with soft shadows; they behave like spring-loaded physical keys with hard, 0-blur ink drop-shadows that displace upon press.

---

## 2. Color Palette & Token Registry

| Token Name | Hex Code | RGB | Role / Usage |
| :--- | :--- | :--- | :--- |
| `--paper` | `#E6DED4` | `rgb(230, 222, 212)` | Main viewport canvas, body background, neutral container fill |
| `--paper-50` | `#F6F2EB` | `rgb(246, 242, 235)` | Elevated card surfaces, search omnibar, modal dialog backgrounds |
| `--paper-200` | `#DCD2C6` | `rgb(220, 210, 198)` | Secondary card wells, inactive filter tabs, subtle divider fills |
| `--ink` | `#111111` | `rgb(17, 17, 17)` | Primary typography, structural 2px borders, mechanical drop-shadows |
| `--cobalt` | `#102D69` | `rgb(16, 45, 105)` | Institutional heritage brand color, active buttons, selection highlights |
| `--cobalt-light`| `#163A96` | `rgb(22, 58, 150)` | Hover state for cobalt buttons, secondary ring geometry |
| `--saffron` | `#F5B700` | `rgb(245, 183, 0)` | High-voltage focal accent, active milestone nodes, badge highlights |

### CSS Variables (`src/index.css`)
```css
@layer base {
  :root {
    --paper: #E6DED4;
    --paper-50: #F6F2EB;
    --paper-200: #DCD2C6;
    --ink: #111111;
    --cobalt: #102D69;
    --cobalt-light: #163A96;
    --saffron: #F5B700;
    --saffron-dark: #E0A800;
    --danger: #991B1B;        /* --danger-bg #FEE2E2, --danger-bg-soft #FEF2F2 */
    --success: #166534;       /* --success-bg #F0FDF4, --success-bright #15803D, --success-bg-strong #DCFCE7 */
    --warning: #B45309;       /* --warning-bg #FEF3C7 */
  }
}
```

All colours in JSX are Tailwind tokens (`bg-ink`, `text-paper-50/70`, `border-cobalt`), declared in an `@theme inline` block that reads these variables, so they can change at runtime. Run `node scripts/tokenize-colors.mjs` after merging a branch to convert stray `text-[#111111]`-style classes (it also keeps faint ink text at `/65` or above, 4.5:1 on paper, and body text at 12px or larger). Shared pieces live in `src/ui/`.

---

## 3. Typography Hierarchy

The portal combines three deliberate typographic families imported via Google Fonts:

```html
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Rajdhani:wght@500;600;700&family=Teko:wght@500;600;700&display=swap" rel="stylesheet">
```

### 1. Colossal Display Headings: `Teko` (`.font-heading`)
- **Character**: Ultra-condensed, tall, monumental woodblock letterforms.
- **Weights**: 500 (Medium), 600 (SemiBold), 700 (Bold).
- **Transform**: Strictly `uppercase` with tight tracking (`tracking-tight`) and compressed line height (`leading-[0.88]` to `leading-none`).
- **Usage**: Department hero banner (`COMPUTER SCIENCE & ENGINEERING`), statistics numbers (`NBA`, `94.8%`, `06`), major section headlines.

### 2. Technical Metadata & Navigation: `Rajdhani` (`.font-tech`)
- **Character**: Squared industrial geometric curves, aerospace/circuit-board character.
- **Weights**: 600 (SemiBold), 700 (Bold).
- **Transform**: Strictly `uppercase` with wide letter-spacing (`tracking-wider` or `tracking-widest`).
- **Usage**: Navigation bar links, filter pills, circuit-tree labels, card subheadings, coordinates strips, action button labels.

### 3. Body Prose: `Inter` (`font-sans`)
- **Character**: High-legibility neutral humanist sans-serif with tall x-height.
- **Weights**: 400 (Regular), 500 (Medium), 600 (SemiBold).
- **Usage**: Multi-line descriptions, syllabus topic lists, faculty research summaries, vision & mission statements.

### 4. Machine Coordinates & Timestamps: `Monospace` (`font-mono`)
- **Character**: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.
- **Usage**: Course codes (`21CS401`), lab numbers (`LAB-204`), geo-coordinates (`12.85° N · 74.96° E`), keyboard shortcut badges (`CTRL + K`).

---

## 4. Brutalist Geometry & Shadow Math

### The 2px Border Rule
Every structural element (cards, buttons, inputs, modals, badges) must feature:
```css
border: 2px solid #111111;
border-radius: 2px; /* Never use rounded-lg, rounded-xl, or rounded-full for cards */
```

### Zero-Blur Drop Shadow Matrix
All shadows are hard offset blocks without Gaussian blur:

```css
/* Standard Print Shadow (Cards, Hero Buttons, Modals) */
.shadow-print {
  box-shadow: 4px 4px 0 0 #111111;
}

/* Compact Print Shadow (Badges, Small Buttons, In-Card Tiles) */
.shadow-print-sm {
  box-shadow: 2px 2px 0 0 #111111;
}

/* Cobalt Accent Shadow (Active Primary CTA Buttons, Search Dialog) */
.shadow-print-cobalt {
  box-shadow: 4px 4px 0 0 #102D69;
}

/* Saffron Accent Shadow (Gold Milestones, Awards) */
.shadow-print-saffron {
  box-shadow: 4px 4px 0 0 #F5B700;
}
```

---

## 5. Physical Interaction & Button Physics

Interactive elements simulate spring-loaded mechanical printing stamps:

### Hover State
Translates up and left by 1px, increasing visual depth:
```css
hover:-translate-x-px hover:-translate-y-px hover:shadow-print
```

### Active / Click State
Displaces down and right by 1px to 2px, compressing the shadow into the surface:
```css
active:translate-x-0.5 active:translate-y-0.5 active:shadow-print-sm
```

---

## 6. Motion & Visual Animation Protocols

### 1. Hero Print Plate (`HeroLanding.jsx` + `HeroStage3D.jsx`)
The landing hero pairs poster type with a framed "Fig. 01" plate holding a Three.js scene:
- **Centrepiece**: three keycaps (cobalt `C`, saffron `S`, paper `E`) on a keyboard plate that "type" in sequence.
- **Orbiters**: one semester's courses from `src/data/vtuSchemes.js` (VTU 2022 or 2025 scheme), chosen by the student's USN or, for visitors, a 2nd/3rd/4th-year tab. Each course's `kind` picks its object: sorting bars (algo), shell window (terminal), database drum (data), cloud over server blades (network), neural lattice (ai), padlock (security), microchip (hardware), drafting solids (math), kanban board (project). The department offers no specialization tracks, so the hero must not present any.
- **Print rendering**: `MeshToonMaterial` with a three-step gradient for silkscreen banding, inverted-hull `#111111` outlines, and hard ink shadows on a transparent `ShadowMaterial` floor. Plate has a halftone dot field and registration crosshairs.
- **Interaction**: drag to spin, hover or focus a legend entry to lift and label a course, click to open the AI tutor on it.
- **USN sign-in**: stored only in `localStorage` (`pace-cse-student`); it is personalisation, not authentication. Admission year and lateral entry (roll 400–499) give the batch; the term (odd Aug–Jan, even Feb–Jul) gives the semester; students can override scheme and semester.
- **Loading**: headline and an SVG poster (SMIL orbits) render first; the 3D stage loads at idle and fades in. No WebGL keeps the SVG. `prefers-reduced-motion` stops typing, orbiting and the ticker.

### 2. Three.js 3D Astrolabe Gimbal
Located in [`src/components/TimelineObservatory3D.jsx`](src/components/TimelineObservatory3D.jsx):
- Base cylinder with 12 cobalt pillars and saffron finials.
- 3 nested concentric brass rings counter-rotating in 3 axes (`elapsed * 0.15`, `0.2`, `0.18`).
- Interactive mouse/pointer drag allowing horizontal and clamped vertical tilt rotation.
- Pulsing active milestone disc (`scale = 1.0 + Math.sin(t * 4) * 0.08`).

---

## 7. Anti-Patterns (What NEVER To Do)

1. ❌ **No Translucent Glassmorphism**: Do not use `backdrop-blur-xl bg-white/10` or frosted glass effects. Use opaque paper `#E6DED4` or `#F6F2EB`.
2. ❌ **No Blurred Shadows**: Never use standard Tailwind `shadow-lg`, `shadow-xl`, or `shadow-2xl`. Always use `.shadow-print` or `.shadow-print-sm`.
3. ❌ **No Rounded Bubble Cards**: Never use `rounded-2xl`, `rounded-3xl`, or `rounded-full` for cards or containers. Only `rounded-[2px]`.
4. ❌ **No Dark Mode Overrides**: Do not add dark mode toggle classes (`dark:bg-slate-900`) that revert the design to standard modern tech SaaS.
5. ❌ **No Fictional Boilerplate**: Do not insert arbitrary hackathon countdown timers or generic lorem ipsum; ground all copy in authentic `pace.edu.in` facts.
