# Development Handover

## Current State (29 November 2026)

**Active Phase**: 08 — Marks, publication and results (not started; awaiting review of Phase 07)

**Last Agent**: Claude Code (Claude Opus 5.5), 29 November 2026

## Phase 07 — completed

Server:

- `server/src/models/homework.js` — `Homework` (`homeworks`) and `HomeworkProgress` (`homeworkProgress`, unique homework + student)
- `server/src/{repositories,services,controllers,routes,validators}/homework.js`
- Dashboard adds `homeworkDue` for students and parents' children
- Outbox job types added: `homework.created`, `homework.updated`, `homework.removed`, `homework.progress`
- New setting `LOGIN_RATE_LIMIT` (default 20); `e2e/start.js` sets 500
- `npm run test:integration` runs two files at a time

Client:

- `client/src/features/Homework.jsx` (teacher list/detail/remove; student and parent list with filters)
- `client/src/features/homework/{HomeworkForm,parts}.jsx`; dashboard "homework to do" panel

Tests: `server/tests/homework.integration.js`, `client/tests/homework.test.jsx`, `e2e/homework.spec.js`, plus a rate-limit test in `server/tests/auth.integration.js`.
Results: lint 0, unit 52/52, integration 76/76 (twice), e2e 26/26 (twice, Chrome channel), build OK.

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

## Next Actions (Phase 08 — Marks & Results)

1. Models: `assessments` (class, subject, category, name, date, max marks, pass marks, draft/published, published snapshot) and `marks` (unique assessment + student; score, absent, or not entered — absent and unentered are not zero)
2. Teacher roster entry with score bounds, save draft, explicit publish; corrections keep the previous published snapshot visible until republished; audit every change
3. Students and parents see only published results: per-subject marks, weighted total (sum earned ÷ sum maximum), configurable grade and pass rules (no hard-coded official policy), history and trend
4. Report-card export (e.g. printable page/PDF) scoped to the student or verified child
5. Tests: bounds, absent vs zero vs unentered, weighted calculation, no draft leak, publish/correction flow, export access, cross-class and cross-family scope
