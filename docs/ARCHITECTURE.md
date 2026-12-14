# Architecture & Engineering Guide: `PA-CSE-WEBSITE`

## 1. Overview

`PA-CSE-WEBSITE` is a high-performance departmental web application for the **Department of Computer Science & Engineering** at **P.A. College of Engineering (PACE)**, Mangaluru.

The application fuses **client-side reactivity (React 19 + Vite + Tailwind CSS v4)** with a **Print Brutalist visual system (`THEME.md`)**, a **3D WebGL Hero & Astrolabe Observatory (Three.js)**, an **in-browser CSE Lab (`/lab`)**, and a **schema-validated Faculty Desk (`/faculty`)**.

---

## 2. Component Hierarchy & Flow

```mermaid
flowchart TD
    Main["main.jsx (Pathname Router: / · /lab · /faculty)"]
    App["App.jsx (Home Portal)"]
    LabRoute["LabRoute.jsx -> LabPage.jsx (/lab?tab=code|sims|sql|guides)"]
    FacultyRoute["FacultyRoute.jsx -> FacultyConsole.jsx (/faculty)"]

    Main --> App
    Main --> LabRoute
    Main --> FacultyRoute

    Navbar["Navbar.jsx (Sticky Header & Search Trigger)"]
    SearchModal["SearchModal.jsx (Command Palette - Ctrl+K)"]
    Hero["HeroLanding.jsx + HeroStage3D.jsx (Semester Print Plate)"]
    StudentHub["StudentHubSection.jsx (Notices, Timetables & Tools)"]
    Curriculum["CurriculumSection.jsx (Semesters 1–8 Vault)"]
    LocalAI["LocalAISection.jsx (Offline Ollama Setup)"]
    LabTeaser["LabTeaser.jsx (#lab-section -> /lab)"]
    Timeline3D["TimelineObservatory3D.jsx (Lazy via LoadWhenNear)"]
    Faculty["FacultySection.jsx (Directory & Filters)"]
    Labs["LabsSection.jsx (Physical Labs & Hardware)"]
    Projects["ProjectsAndEventsSection.jsx (Research & Conferences)"]
    Footer["Footer (Coordinates, Links & Credits)"]

    App --> Navbar
    App --> SearchModal
    App --> Hero
    App --> StudentHub
    App --> Curriculum
    App --> LocalAI
    App --> LabTeaser
    App --> Timeline3D
    App --> Faculty
    App --> Labs
    App --> Projects
    App --> Footer

    CodeTab["CodeTab.jsx (C, Python, JS & Java)"]
    SimsTab["SimulatorsTab.jsx (OS, Sort, Graph, Automata, Net)"]
    SqlTab["SqlTab.jsx (SQLite via sql.js)"]
    GuidesTab["GuidesTab.jsx (Start a Project)"]

    LabRoute --> CodeTab
    LabRoute --> SimsTab
    LabRoute --> SqlTab
    LabRoute --> GuidesTab

    DataStore[("DepartmentDataContext.jsx + cseData.js / content/*.json")]
    DataStore -.-> SearchModal
    DataStore -.-> StudentHub
    DataStore -.-> Curriculum
    DataStore -.-> LabTeaser
    DataStore -.-> GuidesTab
    DataStore -.-> Timeline3D
    DataStore -.-> Faculty
    DataStore -.-> Labs
    DataStore -.-> Projects
```

---

## 3. Core Subsystems

### A. The Omnibar & Spotlight Search Subsystem (`SearchModal.jsx`)
* **State Management**:
  * Global window event listener capturing <kbd>Ctrl+K</kbd>, <kbd>Cmd+K</kbd>, and <kbd>/</kbd>.
  * Category filter pills (`all`, `notices`, `timetables`, `courses`, `cse lab`, `local ai`, `faculty`, `labs`, `projects`, `events`).
  * Weighted scoring protocol (`AGENTS.md` §4) returning up to the top 12 matches with keyboard arrow navigation (<kbd>↑</kbd> / <kbd>↓</kbd>) and <kbd>Enter</kbd> selection.
* **Navigation Actions**:
  * Home-page entries call `element.scrollIntoView({ behavior: 'smooth' })` using valid page section IDs (`student-hub-section`, `curriculum-section`, `local-ai-section`, `lab-section`, `timeline-observatory`, `faculty-section`, `labs-section`, `projects-section`, `events-section`, `timetable-panel`).
  * CSE Lab entries (the Code runner, each simulator, the SQL playground, and each guide from `useDepartmentData().guides`) navigate directly to `/lab?tab=code|sims|sql|guides`.

### B. Hero Print Plate & USN Personalization (`HeroLanding.jsx` + `HeroStage3D.jsx`)
* **Course Plate**: Displays one semester's courses from `src/data/vtuSchemes.js` (VTU 2022 or 2025 scheme), selected via visitor year tabs or `StudentLoginModal.jsx` (`localStorage` key `pace-cse-student`). The department offers no specialization tracks.
* **Deferred 3D Stage**: Renders an SVG print poster first and mounts the Three.js `HeroStage3D` scene at idle with `MeshToonMaterial` silkscreen shading and `#111111` ink outlines.

### C. Interactive CSE Lab Subsystem (`src/lab/`)
* **Home-Page Discovery**: `LabTeaser.jsx` (`id="lab-section"`) sits immediately after `LocalAISection` on the homepage, linking to `/lab` and deep-linking each tab (`/lab?tab=code|sims|sql|guides`) without pulling heavy lab chunks into the main landing bundle.
* **Tab Architecture (`LabPage.jsx`)**: Reads `?tab=code|sims|sql|guides`, updates `window.history.replaceState` on switch, and keeps opened tabs mounted so code and results persist across tab changes:
  * **`CodeTab.jsx` (`?tab=code`)**: Runs C, Python, JavaScript, and Java in isolated browser runners/workers (`src/lab/runners/`) with `stdin` support and step-through variable/call-stack playback (`StepPlayer.jsx`).
  * **`SimulatorsTab.jsx` (`?tab=sims`)**: Hosts five interactive CS simulators — CPU & Paging (`OsSim.jsx`), Sorting & Search (`SortSim.jsx`), Graph Algorithms (`GraphSim.jsx`), DFA / NFA Automata (`AutomataSim.jsx`), and Networking (`NetSim.jsx`).
  * **`SqlTab.jsx` (`?tab=sql`)**: Runs SQLite queries in a dedicated `sqlWorker.js` Web Worker against sample DBMS tables (`students`, `courses`, `enrollments`).
  * **`GuidesTab.jsx` (`?tab=guides`)**: Renders starter project walkthroughs from `useDepartmentData().guides` (`src/data/content/guides.json`) with per-step completion checkboxes persisted in `localStorage`.

### D. The 3D Astrolabe Observatory Subsystem (`TimelineObservatory3D.jsx`)
* **Deferred Mounting (`LoadWhenNear.jsx`)**: Defers downloading and initializing the `three-vendor` WebGL bundle until the visitor scrolls near `#timeline-observatory`, keeping `#timeline-observatory` on the placeholder for anchor scrolling.
* **Three.js WebGL Lifecycle**: Renders a mechanical armillary astrolabe with 12 pillars, nested brass rings, 8 milestone medallions, pointer drag rotation, and a `3D · OBSERVATORY` / `2D · JOURNEY` toggle, disposing geometries, materials, and listeners on unmount.

### E. Content Schema & Proposal Pipeline (`shared/contentSchema.js` + `server/`)
* **Single Schema**: `shared/contentSchema.js` validates `notices`, `events`, `timetables`, `projects`, `guides`, `faculty`, `courses`, and `collegeInfo` across both client and server, enforcing safe URLs, banned-term checks, and `NOTICE_TARGETS` (including `lab-section`).
* **AI Proposal Agent**: `server/lib/agent.mjs` proposes structured JSON operations constrained by `NOTICE_TARGETS` and valid homepage `#anchor` targets.

---

## 4. Performance & Bundle Architecture

* **Route & Lazy Chunk Splitting (`vite.config.js`)**:
  * `react-vendor` and `three-vendor` are isolated into dedicated vendor chunks.
  * Heavy interactive views (`HeroStage3D`, `TimelineObservatory3D`, `AcademicChatbotModal`, `FacultyConsole`, `LabPage`, and each `/lab` tab `CodeTab`, `SimulatorsTab`, `SqlTab`, `GuidesTab`) are lazily loaded on demand so the initial homepage bundle stays compact.
* **Build & Lint Targets**:
  * `npx oxlint` passes with 0 warnings and 0 errors.
  * `npm run build` compiles cleanly in `< 1000ms`.
