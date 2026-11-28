# Development Handover

## Current State (29 November 2026)

**Active Phase**: 07 — Homework and individual progress (not started; awaiting review of Phase 06)

**Last Agent**: Claude Code (Claude Opus 5.5), 29 November 2026

## Phase 06 — completed

Server:

- `server/src/models/attendance.js` — `Attendance` (`attendance`, partial unique indexes for daily and session rows) and `Holiday` (`holidays`)
- `server/src/utils/attendanceMath.js` — the formula (`tally`, `isLow`, `policyFrom`)
- `server/src/{repositories,services,controllers,routes,validators}/attendance.js`
- Config: `ATTENDANCE_LATE_COUNTS_PRESENT`, `ATTENDANCE_LEAVE_POLICY`, `ATTENDANCE_LOW_THRESHOLD`, `ATTENDANCE_LOW_MIN_DAYS`, `ATTENDANCE_NOTIFY`
- `AuditLog` gained `changes` and `reason`; the seed adds four synthetic holidays
- Outbox job types added: `attendance.absent`, `attendance.low`

Client:

- `client/src/features/Attendance.jsx` (teacher: daily register, class session, summary)
- `client/src/features/attendance/{Register,LearnerAttendance,parts}.jsx`

Tests: `server/tests/attendanceMath.test.js`, `server/tests/attendance.integration.js`, `client/tests/attendance.test.jsx`, `e2e/attendance.spec.js`.
Results: lint 0, unit 47/47, integration 62/62, e2e 23/23 (twice, Chrome channel), build OK.

Also fixed: `e2e/start.js` seeds asynchronously (a blocking `spawnSync` could hang mongod); the long journeys have a 90-second limit.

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

## Next Actions (Phase 07 — Homework)

1. Models: `homeworks` (class, subject, title, description, due date, optional due time and session) and `homeworkProgress` (unique homeworkId + studentId; pending/completed; overdue derived from due date)
2. Teacher create/edit/assign/remove for own class and subject, optional link to a Phase 05 session; versioning and audit
3. Students mark their own progress complete/reopen; one student's status never affects another; parents read-only
4. Pending/completed/overdue filters; dashboard "due soon"; outbox jobs for Google Tasks sync (Phase 09)
5. Tests: individual status isolation, valid dates/times, edit/delete, parent read-only, cross-class scope
