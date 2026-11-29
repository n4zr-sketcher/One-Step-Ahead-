# Development Handover

## Current State (29 November 2026)

**Active Phase**: 09 — Messages, notifications, Google and email integrations (not started; awaiting review of Phase 08)

**Last Agent**: Claude Code (Claude Opus 5.5), 29 November 2026

## Phase 08 — completed

Server:

- `server/src/models/results.js` — `Assessment` (`assessments`, with `published` snapshot) and `Mark` (`marks`)
- `server/src/utils/results.js` — arithmetic (`assessmentResult`, `weightedTotal`, `gradeFor`)
- `server/src/services/assessments.js` (teacher) and `server/src/services/results.js` (families, published snapshots only)
- `server/src/{repositories,controllers,routes,validators}/results.js`
- Config: `GRADE_SCALE`, `RESULT_PASS_PERCENT`, `RESULT_ABSENT_POLICY` (parsed in `config/env.js`)
- Outbox job types added: `results.published`, `results.corrected`; dashboard adds `recentResults`

Client:

- `client/src/features/Results.jsx` (teacher assessment list) and `client/src/features/results/{AssessmentForm,MarksSheet,LearnerResults,SubjectTable,ReportCard,TrendChart,parts}.jsx`
- Print styles in `theme/base.css` (`body.printing-report`)

Tests: `server/tests/results.test.js`, `server/tests/results.integration.js`, `client/tests/results.test.jsx`, `e2e/results.spec.js`.
Results: lint 0, unit 62/62, integration 88/88 (twice), e2e 29/29 (twice, Chrome channel), build OK.

Outbox jobs now waiting for the Phase 09 worker: `session.*`, `attendance.absent`, `attendance.low`, `homework.*`, `results.published`, `results.corrected`.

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

## Next Actions (Phase 09 — Messaging & Integrations)

1. Messages: teacher chooses authorized recipients (own classes' students/parents), preview and explicit Send; read state and history; no open chat
2. Notifications collection + inbox (bell): deep links, read/unread, deduplication; built from outbox jobs
3. Outbox worker (separate process): leases, retries with backoff, stale-job suppression, redacted errors; in-app delivery first
4. SMTP adapter for email (mock in tests; real smoke test only with approved credentials — currently blocked)
5. Google OAuth (Calendar for students/parents, Tasks for students): encrypted refresh tokens, one mapped event/task, update/cancel same IDs, Tasks polling; mock adapters in tests, real-account smoke tests only with approved test accounts
6. Profile: email/in-app preferences already exist; add Google connect/disconnect and status
