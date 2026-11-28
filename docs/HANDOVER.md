# Development Handover

## Current State (28 November 2026)

**Active Phase**: 05 — Classes and Sessions (not started; awaiting review of Phase 04)

**Last Agent**: Claude Code (Claude Opus 5.5), 28 November 2026

## Phase 04 — completed

Server (Controller–Service–Repository):

- `server/src/repositories/school.js` — subject catalogue, active-student counts per class,
  teachers assigned to given classes (name only)
- `server/src/services/dashboard.js` — `catalogue()` and role-scoped `dashboard(user)`, built on
  the Phase 03 `assignments` / `children` / `profile` services so the same authorization applies
- `server/src/controllers/dashboard.js`; routes `GET /api/v1/dashboard` and `GET /api/v1/subjects`
  added to `server/src/routes/accounts.js` (same identify, CSRF and no-query guard)

Client:

- `client/src/app/store.js` — `dashboard` slice (`fetchDashboard`, `selectChild`,
  `selectedChildId`), reset on logout
- `client/src/features/Dashboard.jsx` — teacher (counts + class cards), student (own subjects and
  teachers), parent (child switcher + child's subjects); loading, empty and error/retry states
- `client/src/features/Overview.jsx` — renders `Dashboard` when signed in; preview mode unchanged
- `client/src/theme/base.css` — stat tiles, class cards, subject list, child switcher

Tests:

- `server/tests/dashboard.integration.js` — 8 subtests (counts, isolation, no secrets, inactive
  students, teacher without assignments, 401, 422)
- `client/tests/dashboard.test.jsx` — 6 component tests
- `e2e/dashboard.spec.js` — 4 signed-in browser journeys. `e2e/start.js` now seeds the demo school
  into the throwaway replica using `E2E_SEED_PASSWORD` (random per run, set in
  `playwright.config.js`)

Results: lint 0, unit 23/23, integration 33/33, e2e 17/17 (Chrome channel), build OK.
See `docs/TEST_REPORT.md`.

## Known notes

- Playwright's bundled Chromium is not installed here; run E2E with `$env:PLAYWRIGHT_CHANNEL = "chrome"`
  or run `npx.cmd playwright install chromium`.
- `docs/TEST_REPORT.md` and `docs/API.md` contain a duplicated Phase 03 section/table from an
  earlier agent. Left in place; tidy when convenient.
- SMTP delivery remains blocked on real credentials (from Phase 03).

## Environment Requirements

- Node.js 24 or 26 LTS
- MongoDB 9 installed (recommended; otherwise a binary is downloaded on first run)
- Root `.env` is created automatically by the first `npm start` in development

## How to Resume

```powershell
npm install
cd server; npm start      # Terminal 1: creates .env, starts MongoDB, seeds if empty
cd client; npm run dev    # Terminal 2
# Open http://127.0.0.1:5173 and sign in as teacher.mira@example.invalid
```

First-run setup lives in `server/src/config/localDev.js` (development only).

## Next Actions (Phase 05 — Classes & Sessions)

1. `ClassSession` model (`sessions` collection): classId, subjectCode, teacherId, topic,
   description, local date key + start/end instants (Asia/Kolkata), status
   (scheduled/ongoing/completed/cancelled), recurrence, version
2. Service: create/edit/reschedule/cancel only for the teacher's own class+subject; overlap
   conflict (409) and chronological validation; students/parents read-only
3. Prepare durable outbox events for create/reschedule/cancel (delivery is Phase 09)
4. Calendar day/week/month + list UI; extend the dashboard with today's/upcoming sessions
5. Tests: CRUD, cross-teacher/cross-class authorization, conflicts, timezone edges
