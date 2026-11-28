# Development Handover

## Current State (29 November 2026)

**Active Phase**: 06 — Attendance (not started; awaiting review of Phase 05)

**Last Agent**: Claude Code (Claude Opus 5.5), 29 November 2026

## Phase 05 — completed

Server:

- `server/src/models/schedule.js` — `ClassSession` (`sessions`) and `ScheduleLock` (`scheduleLocks`)
- `server/src/models/outbox.js` — `OutboxJob` (`outboxJobs`), written in the same transaction; the Phase 09 worker consumes it
- `server/src/utils/schoolTime.js` — local date/time to UTC, date keys, overlap, derived status
- `server/src/{repositories,services,controllers,routes,validators}/sessions.js`
- `server/src/middleware/auth.js` — shared `authenticate`, `sameOrigin` (CSRF) and `noQuery`; account routes use it too.
  `sessionRoutes` is mounted before `accountRoutes`, so its middleware is per route, not `router.use`.
- `HttpError` takes optional `details` (e.g. `dates` on `session_conflict`); `AuditLog` has `entityType`/`entityId`
- The dashboard adds `upcomingSessions`

Client:

- `client/src/features/Sessions.jsx` (Day/Week/Month/List) and `features/sessions/{parts,SessionForm,SessionDetail}.jsx`
- `client/src/components/ChildSwitcher.jsx` (shared by Dashboard and Sessions) and `client/src/utils/schoolDates.js`
- `sessions` Redux slice: `fetchSessions` (stale responses ignored), `createSession`, `updateSession`, `cancelSession`

Tests: `server/tests/schoolTime.test.js`, `server/tests/sessions.integration.js`, `client/tests/sessions.test.jsx`, `e2e/sessions.spec.js`.
Results: lint 0, unit 36/36, integration 47/47, e2e 20/20 (Chrome channel), build OK.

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

## Next Actions (Phase 06 — Attendance)

1. Models: daily attendance (unique student + local date + class) and session attendance (unique student + session), statuses Present/Absent/Late/Leave, audit on corrections
2. Teacher roster for own class (daily) or own session (from Phase 05); bulk "mark all present"; save and correct
3. Configurable late/leave denominator and low-attendance threshold; document the percentage formula; exclude holidays and unmarked days; never double count daily and session records
4. Student/parent read-only calendar with month/year filter, counts and percentages
5. Tests: uniqueness, audit, formula, holiday/unmarked exclusion, cross-class and cross-family scope
