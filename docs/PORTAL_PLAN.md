# Department portal plan

> Status (2026-12-15): all five phases are built and committed locally. Not yet deployed. Differences from
> this plan: AI question counts are not logged (the college PC cannot see them), and event posters are URL
> only. Real student data needs written college approval first.

Status: draft for approval (December 2026). Nothing here is built yet.

## 1. What is being built

- Profiles for faculty and students, with activity logs tied to them.
- A permission manager: who can do what, and for which courses.
- Course assignment to faculty.
- Form-based management of announcements, events, upcoming programmes, gallery and site content.

## 2. Ground rules

- The backend stays the Node server on the college PC, using built-in modules only.
- Public pages keep working when the PC is off (bundled content). Sign-in and admin screens do not.
- Student records never go to Gemini, never appear in a public API, and are never committed to git.
- Admin screens load only on `/faculty`, so the home page and build time are not affected.
- The rules in `AGENTS.md` still apply (print brutalist theme, no tracks, no invented dates).

## 3. Roles and permissions

Four roles. The HOD can also grant a person single extra permissions (for example `gallery.manage`).

| Action | HOD | Faculty | Coordinator | Student |
| --- | --- | --- | --- | --- |
| Manage accounts, roles, permissions | yes | no | no | no |
| Assign courses and class teachers | yes | no | no | no |
| Import and edit student profiles | all | own class | no | no |
| View student activity logs | all | own class | no | own |
| View faculty activity logs | all | own | own | no |
| Edit course materials | all | assigned courses | no | no |
| Publish notices and events | yes | yes | submit for approval | no |
| Upload gallery photos | publish | submit for approval | submit for approval | no |
| Edit college info, faculty directory, labs | yes | own directory entry, with approval | no | no |
| Delete or undo anyone's change | yes | own only | no | no |

"Coordinator" is for office staff or an ASCII / GLUG faculty-appointed student lead. They can only submit.

Today the roles are checked in `facultyLogin.mjs`, `auth.mjs`, `ops.mjs`, `contentSchema.js` and the console.
All of these move to one module, `shared/permissions.js`, used by server and browser.

## 4. Data

| Data | Where | Fields |
| --- | --- | --- |
| Faculty accounts | `allowlist.json` (kept) | existing fields, plus `active`, `mustChangePassword`, `permissions[]`, `directoryId` |
| Student profiles | `portal.db` (SQLite) | USN, name, scheme, semester, section, password hash, `active`, `mustChangePassword` |
| Teaching assignments | `portal.db` | academic term, scheme, semester, section, course code, faculty username |
| Class teachers | `portal.db` | academic term, semester, section, faculty username |
| Activity log | `portal.db` | time, who, action, target, result |
| Published content | `content.json` (kept) | notices, events, courses and so on |
| Gallery | `content.json` + `files/` | album, caption, date, event link, photo and thumbnail ids |

- SQLite comes with Node (`node:sqlite`), so there is no new dependency. The college PC needs Node 24 or later.
- Course codes come from `src/data/vtuSchemes.js`.
- A faculty account links to its public directory entry through `directoryId`, so names are not typed twice.

## 5. Activity logs

Logged: sign-in and failed sign-in, password change, account and permission changes, every content
submit / approve / undo, student profile imports and edits. For students also: material downloads and the
number of AI questions per day.

Not logged: passwords, chat question text, IP addresses (they are unreliable behind Vercel and Tailscale).

Logs are kept for 12 months, then deleted automatically. The log is append-only from the app: nobody can edit
it through the portal.

## 6. Sign-in

- Accounts are created by the HOD (faculty) or by roster import (students).
- The portal generates a temporary password for each new account; the user changes it at first sign-in.
- After a roster import, the class teacher downloads or prints the password slips once. The portal keeps only
  hashes, so the list cannot be shown again; a lost password gets a new one.
- There is no email or SMS reset; the class teacher or HOD resets.
- Sessions last 12 hours. A disabled account or changed role takes effect on the next request.
- The last active HOD cannot be removed or demoted.
- The current browser-only "Sign in with USN" is replaced. Visitors can still browse everything public
  without signing in, and the USN box wording changes to say what is now stored.

## 7. Screens

`/faculty` gets a sidebar; each person sees only what they may use.

- **Dashboard**: my courses, waiting approvals, recent activity.
- **People**: faculty profiles, student profiles, CSV import, password reset (HOD, class teacher).
- **Courses**: assignments and class teachers.
- **Announcements**: title, category, audience (everyone / semester / section), publish and expiry dates, pin.
- **Events and programmes**: type (event, workshop, seminar, upcoming programme), start and end date, venue,
  poster. "Upcoming" and "past" follow from the date.
- **Gallery**: albums, multi-photo upload, captions.
- **Site content**: college info, vision and mission, labs, quick links, milestones.
- **Logs**: filter by person, action, date; export CSV.
- **AI assistant**: the current chat, limited to what the signed-in person may do.

Public site gains: upcoming programmes, a gallery section, and a student profile page (own details and log).

## 8. Server routes

| Route | Purpose |
| --- | --- |
| `GET /api/me`, `POST /api/me/password` | who am I, what may I do; change password |
| `/api/accounts` | faculty accounts and permissions |
| `/api/students`, `/api/students/import` | student profiles |
| `POST /api/student-login` | student session |
| `/api/assignments` | teaching assignments and class teachers |
| `GET /api/logs` | filtered by the caller's permissions |
| `/api/proposals`, `/api/decide` (existing) | forms and AI chat both submit through these |
| `/api/uploads` | gallery photos |

## 9. Phases

Each phase ships on its own with tests.

| Phase | Contents | Main files |
| --- | --- | --- |
| 1. Accounts and logs | permissions module, `portal.db`, account manager, faculty profiles, password change, activity log, sidebar | `shared/permissions.js`, `server/lib/{db,auth,ops}.mjs`, `server/handlers/{accounts,logs}.mjs`, `src/faculty/` |
| 2. Classes and students | course assignment, class teachers, roster import, student sign-in, student profile page | `server/handlers/{students,assignments}.mjs`, `src/faculty/people/`, `src/components/StudentLoginModal.jsx` |
| 3. Announcements and events | forms, audience, expiry, ISO event dates (migrate `events.json`), upcoming list | `shared/contentSchema.js`, `src/data/content/`, `src/faculty/content/`, hub and events sections |
| 4. Gallery | albums, upload, public gallery, file delete, storage limit | `server/handlers/uploads.mjs`, `server/lib/store.mjs`, `src/components/GallerySection.jsx` |
| 5. Site content and polish | labs, links, milestones editable; AI chat on new permissions; faculty first-login tour | `src/data/cseData.js`, `src/context/`, `src/faculty/` |

## 10. Risks to handle

- **Personal data.** Get the college's written approval before importing real students, and show a notice saying
  what is stored and why. India's DPDP Act applies, and students under 18 need a parent's consent.
- **Photos of students** on a public site: HOD approval by default, and a way to remove a photo on request.
  The browser resizes photos before upload, which also strips location data.
- **Backups.** Gallery photos would be copied 14 times. Back up the database daily with `VACUUM INTO`, and
  photos once, without repeated copies.
- **Uploaded files are reachable by anyone who has the link.** Do not use them for private documents.
- **USNs are easy to guess.** Lock-outs must slow an attacker without letting them lock out a whole class.
- **The PC is a single point.** If it is off, nobody can sign in.
- **Netlify** has no backend, so accounts work only on the Vercel + college PC setup.

## 11. Assumptions to confirm

1. Students sign in with their USN and a password the portal generates (agreed).
2. No marks or attendance. The college's own system stays the record for those.
3. Logs are kept 12 months.
4. Faculty publish notices and events without HOD approval, as they do today.
