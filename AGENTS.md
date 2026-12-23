# AGENTS.md — Autonomous AI Agent Operating Protocol

> **System**: Department of Computer Science & Engineering Portal — P.A. College of Engineering (PACE), Mangaluru  
> **Source of Truth**: [pace.edu.in](https://pace.edu.in) · Established 2000  
> **Design Architecture**: Print Brutalism + 3D Three.js Astrolabe + Spotlight Search  
> **Target Audience**: Future AI coding agents, autonomous developer subagents, and LLMs pairing on this codebase.

---

## 1. Primary Mission & System Invariants

You are operating on the official web portal for the **Department of Computer Science & Engineering, P.A. College of Engineering (PACE)**, located in Nadupadav, Mangaluru, Karnataka (`12.85° N · 74.96° E`).

### Non-Negotiable Rules & Invariants
1. **Authentic Institutional Context (`pace.edu.in`)**:
   - The institution is **P.A. College of Engineering (PACE)** under the **P.A. Educational Trust** (founded in 1999 by Dr. P.A. Ibrahim Haji).
   - Principal: **Dr. Ramis M. K.**
   - Head of Department & Vice-Principal: **Dr. Sharmila Kumari M.** (`hod_cs@pace.edu.in`).
   - Student Bodies: **ASCII** (Association of Computer Science Students Innovative Intellectuals) and **GLUG PACE** (GNU/Linux Users Group).
   - Affiliations: Affiliated to **Visvesvaraya Technological University (VTU), Belagavi**, approved by **AICTE, New Delhi**, accredited by **NBA (National Board of Accreditation), Tier-1**.
   - The department offers **no specialization tracks**; do not add track sections, track labels or track filters.
   - **DO NOT** re-introduce generic hackathon boilerplate, tournament prize pools, team registrations, or fictional dates.

2. **Preserve the Print Brutalist Aesthetic (THEME.md)**:
   - **NEVER** convert this portal to generic SaaS dark mode, neon gradients, purple cards, or high-radius rounded buttons (`rounded-xl` / `rounded-2xl`).
   - Background canvas is warm newsprint paper (`#E6DED4`).
   - Cards are light cardstock (`#F6F2EB`).
   - Borders are strictly `2px solid #111111` with `rounded-[2px]`.
   - Shadows are hard drop-shadows with zero blur radius: `box-shadow: 4px 4px 0 0 #111111` (`.shadow-print`).
   - Typography uses the triple-tier hierarchy:
     - **Teko** for display numbers, colossal headings, and placards.
     - **Rajdhani** for technical metadata, badges, and uppercase navigation links.
     - **Inter** for legible body copy.

3. **Three.js WebGL Lifecycle Invariants**:
   - The 3D Astrolabe Observatory in [`src/components/TimelineObservatory3D.jsx`](src/components/TimelineObservatory3D.jsx) must properly dispose of all geometries, materials, event listeners, and render loops inside the `useEffect` cleanup return function.
   - Do not leak WebGL contexts or leave unbounded requestAnimationFrame loops running.

4. **Code Quality & Lint Standards**:
   - Oxlint must pass with **0 warnings and 0 errors** (`npm run lint`).
   - Build must succeed in `< 1000ms` (`npm run build`).
   - Remove unused imports and hoist impure calls outside of component render functions.

---

## 2. Component Map & Architecture

```
src/
├── main.jsx                          # Root React 19 entry & pathname router (/ · /lab · /faculty)
├── App.jsx                           # Master layout, Vision & Mission, Footer
├── index.css                         # Tailwind v4 import, theme CSS variables, shadow-print utilities
├── context/
│   ├── DepartmentContextCore.js      # Context hook (useDepartmentData)
│   └── DepartmentDataContext.jsx     # Bundled data defaults overlaid with /api/content
├── data/
│   ├── vtuSchemes.js                 # VTU 2022 & 2025 CSE courses per semester; semester 3-8 course codes must come from here
│   ├── cseData.js                    # Single Source of Truth: faculty, labs, courses, projects, guides, events, timeline
│   └── content/*.json                # Faculty-editable JSON collections (schema: shared/contentSchema.js)
├── components/
│   ├── HeroLanding.jsx               # Landing hero: print plate of one semester's courses (USN or year tab), ticker
│   ├── HeroStage3D.jsx               # Three.js hero scene: C·S·E keycaps + orbiting course objects (rebuilt per semester)
│   ├── LoadWhenNear.jsx              # Mounts heavy sections only when scrolled near (defers three.js)
│   ├── StudentLoginModal.jsx         # "Sign in with USN": browser-only; picks scheme & semester, no auth
│   ├── Navbar.jsx                    # Header with PACE seal, search omnibar launcher, navigation links
│   ├── SearchModal.jsx               # Spotlight search palette (Ctrl+K / /) with fuzzy scoring, /lab routes & keyboard nav
│   ├── StudentHubSection.jsx         # One-stop student notice board, quick portals & student chapters
│   ├── CurriculumSection.jsx         # Semesters 1–8 courses vault with type & semester filtering
│   ├── MaterialViewerModal.jsx       # In-site material viewer & 1-click downloader (Drive/PDF/Study Packs)
│   ├── LocalAISection.jsx            # Interactive Local AI configurator, scripts & localhost Ollama check
│   ├── TimelineObservatory3D.jsx     # Three.js 3D Astrolabe Clock + 2D historical chronicle toggle
│   ├── FacultySection.jsx            # Academic council & faculty directory with instant filter pills & search
│   ├── LabsSection.jsx               # Computing laboratories, CoEs, and hardware specs
│   └── ProjectsAndEventsSection.jsx  # Student research (ASCII / KSCST) and academic conferences/symposia
├── lab/
│   ├── LabRoute.jsx                  # Lazy route wrapper for /lab
│   ├── LabPage.jsx                   # Interactive CSE Lab shell (/lab?tab=code|sims|machines|sql|guides|exercises)
│   ├── LabTeaser.jsx                 # Home-page teaser section (#lab-section) linking to /lab
│   ├── CodeTab.jsx                   # Browser C, Python, JS & Java runner and step-through visualizer
│   ├── StepPlayer.jsx                # Reusable step-through player for execution traces & simulators
│   ├── FolderTabs.jsx                # Folder tabs that sit on a `.lab-desk` sheet (index.css); every lab tab uses that sheet
│   ├── draft.js                      # localStorage handoff for study-pack snippets into CodeTab
│   ├── runners/                      # Sandboxed workers & runners (C, Python, JS, Java)
│   ├── sims/                         # SimulatorsTab + OsSim, SortSim, GraphSim, AutomataSim, NetSim
│   ├── machines/                     # 3D Machines tab: models/ (pure logic, tested), details.js (how each part works), scenes/ (three.js; small detail is merged through batch.js), panels/ (controls), MachineStage (one shared renderer)
│   ├── sql/                          # SqlTab + sqlWorker (in-browser SQLite via sql.js)
│   └── guides/                       # GuidesTab: starter project guides with saved step checklists
└── faculty/
    ├── FacultyRoute.jsx              # Lazy route wrapper for /faculty
    ├── FacultyConsole.jsx            # AI-assisted content proposal, review & publish desk
    └── ProposalPreviewCard.jsx       # Diff preview card for pending faculty content proposals
```

---

### NBA records and portal extras (December 2026)

```
shared/nba.js                 # STUDENT_NAMES_APPROVED (false until written college approval), categories, CSV helper
shared/nbaRecords.js          # Achievements and outcomes helpers
shared/attainment.js          # CO-PO attainment maths (runs in the browser; marks never reach the server)
shared/labSims.js             # Simulator ids and exercise link checks (no React)
server/handlers/{version,contentReview,feedback,registrations,alumniSignup}.mjs
server/lib/{contentReview,feedback,registrations,alumni}.mjs   # feedback.db / registrations.db / JSON files in DATA_DIR
src/faculty/nba/*Panel.jsx    # Dashboard, Accuracy, Achievements, Placements, Outcomes, Attainment, Feedback,
                              # Lab exercises, Registrations, Alumni (lazy-loaded from FacultyPortal.jsx)
src/faculty/VersionBadge.jsx  # Site build vs college PC vs GitHub main
src/components/nba/*Section.jsx  # Public Outcomes, Achievements, Placements, Alumni (render nothing when empty)
src/feedback/                 # Public stakeholder feedback page at /feedback/<id>
src/certificates/             # Printable participation certificates (signature lines left blank)
src/lab/sims/simInputs.js     # Simulator inputs in the URL; /lab?tab=exercises lists published exercises
```

```
src/ui/                       # Shared Button, Card, Badge, Field, SectionHeader, FilterRow, Dialog
src/settings/displayPrefs.js  # Visitor display settings (text size, contrast, motion, spacing), saved in the browser
src/settings/appearance.js    # HOD `appearance` collection: accent, headline, banner, section order and hiding
scripts/tokenize-colors.mjs   # Turns raw hex colour classes into theme tokens (--check to verify)
```

- Use the colour tokens (`bg-paper`, `text-ink`, `bg-cobalt` ...), not hex classes: contrast and accent settings rely on them.
- A new home section needs an entry in `HOME_SECTIONS` (`shared/contentSchema.js`) and in `sections` in `src/App.jsx`. Links to sections go through `isTargetVisible`.
- Placement records hold counts only, never student names. Student names on achievements stay hidden while `STUDENT_NAMES_APPROVED` is false.
- Event registration is individual only (no teams).
- Every `/api` route and method must be listed with its roles in `server/lib/routePolicy.mjs`; anything unlisted is refused. `tests/routePolicy.test.mjs` checks each route for every role.
- `/api/content` is cut per viewer on the server. Never hide restricted content only in the browser.

## 3. Data Contracts & Canonical Schema (`src/data/cseData.js`)

All dynamic content is strictly governed by [`src/data/cseData.js`](src/data/cseData.js). Agents modifying or adding data must satisfy these TypeScript-equivalent shapes:

### Faculty Schema (`FACULTY_MEMBERS`)
```typescript
interface FacultyMember {
  id: string;                     // e.g., 'fac-1'
  name: string;                   // Official name with title (e.g., 'Dr. Sharmila Kumari M.')
  designation: string;            // Official institutional role
  department: string;             // Faculty subject area (drives the directory filter pills)
  qualification: string;          // e.g., 'B.E., M.Tech., Ph.D.'
  experience: string;             // e.g., '24+ Years Academic & Research'
  specialization: string;         // Comma-separated research areas
  email: string;                  // Official pace.edu.in email
  office: string;                 // Campus room location
  publications: number;           // Scopus/IEEE publication count
  tags: string[];                 // Searchable keyword badges
}
```

### Milestone Schema (`DEPARTMENT_MILESTONES`)
```typescript
interface Milestone {
  year: string;                   // e.g., '2000', '2012', '2026'
  title: string;                  // e.g., 'Department Foundation'
  phase: string;                  // e.g., 'Institutional Inception'
  desc: string;                   // Historical narrative summary
}
```

---

## 4. Search Engine Scoring Protocol (`SearchModal.jsx`)

When enhancing or refactoring [`src/components/SearchModal.jsx`](src/components/SearchModal.jsx), preserve the weighted scoring formula:

1. **Title Exact Match**: `+100` points
2. **Title Prefix / Starts With**: `+60` points
3. **Title Substring**: `+40` points
4. **Code / Identifier Exact Match**: `+80` points
5. **Code / Identifier Substring**: `+50` points
6. **Tag / Keyword Exact Match**: `+30` points
7. **Tag / Keyword Substring**: `+15` points
8. **Subtitle Substring**: `+20` points
9. **Description Substring**: `+10` points

Sorting is purely descending by `score`, sliced to the top 12 results for zero layout jitter.

---

## 5. Three.js 3D Astrolabe Operating Rules

The 3D Astrolabe in [`src/components/TimelineObservatory3D.jsx`](src/components/TimelineObservatory3D.jsx) uses:
- Canvas background: `0xE6DED4` (Warm print paper)
- Camera: `PerspectiveCamera(45, width / height, 0.1, 1000)` at `(0, 18, 38)` looking at `(0, 2, 0)`
- Materials:
  - Brass Gold (`0xC5A059`, roughness 0.3, metalness 0.8)
  - Heritage Cobalt (`0x102D69`, roughness 0.4, metalness 0.6)
  - Saffron Accent (`0xF5B700`, roughness 0.2, metalness 0.5)
  - Ink Rim Wireframe (`0x111111`)
- Gimbal physics: Pointer drag updates `rotation.y` by `deltaX * 0.008` and `rotation.x` by `deltaY * 0.005` (clamped between `-0.6` and `+0.6` radians).
- Cleanup: Every listener (`pointerdown`, `pointermove`, `pointerup`, `resize`) and `cancelAnimationFrame` must execute on unmount.

---

## 6. Verification Checklist for Agents

Before concluding any turn modifying this codebase:
- [ ] Run `npm run lint` and ensure 0 warnings and 0 errors.
- [ ] Run `npm run build` and ensure bundle output builds cleanly under 1 second.
- [ ] Verify that no stray hackathon terms ("prize pool", "admit one", "entry pass", "hackathon clock") are reintroduced.
- [ ] Ensure all hyperlinks use valid anchors (`#student-hub-section`, `#curriculum-section`, `#local-ai-section`, `#lab-section`, `#timeline-observatory`, `#faculty-section`, `#labs-section`, `#projects-section`, `#events-section`, `#gallery-section`, and, once their records are published, `#outcomes-section`, `#achievements-section`, `#placements-section`, `#alumni-section`).
- [ ] Ensure all file links in documentation are repository-relative Markdown links with forward slashes.
