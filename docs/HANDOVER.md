# Development Handover

## Current State (29 November 2026)

**Active Phase**: 09 — Messages, notifications, Google and email integrations (in progress: Gmail SMTP email and teacher messages done; real send, in-app inbox and Google pending)

**Last Agent**: Claude Code (Claude Opus 5.5), 29 November 2026

## Phase 09 — Gmail SMTP email (built; not yet verified with a real send)

Server:

- `adapters/mailTransport.js` (replaces `resetMail.js`): `mailSettings`, `createMailTransport` (Gmail, pooled, one connection), `classifySmtpError` (auth / ratelimit / transient / permanent), `errorCode`
- `models/notifications.js`: `EmailDelivery` (`emailDeliveries`), `EmailQuota` (`emailQuota`, TTL 25 h), `MailerState` (`mailerState`); `models/messages.js`: `Announcement`
- `services/emailTemplates.js` (layout, escaping, date formats), `services/notifications.js` (event handlers, recipients, preferences, reminders), `services/email.js` (queue, quota, retries, pause, password reset, test send), `services/messages.js`
- `jobs/emailWorker.js` (in-API timers), `jobs/emailWorkerMain.js` (`npm run email:worker`), `jobs/emailTest.js` (`npm run email:test`)
- Routes: `GET/POST /announcements`, `GET /email/status` (teacher). `PATCH /profile` accepts `emailPreferences`; profile returns `emailDelivery`.
- `session.updated` payload now carries `rescheduled` and `previous` times.
- `createApp(config, { email })` replaces `{ sendReset }`.

Client: `features/Messages.jsx`; Profile "Email notifications" section (`EmailSettings`).

Tests: `server/tests/email.test.js`, `server/tests/notifications.integration.js`, `client/tests/messages.test.jsx`. Results: lint 0, unit 79/79, integration 106/106, e2e 29/29, build OK.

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
- Real Gmail delivery is still unverified: add SMTP settings and `SMTP_TEST_RECIPIENT` to `.env`, then run `npm.cmd run email:test`. Only mark Gmail SMTP verified after Gmail accepts that message and it arrives.
- Playwright Chromium was installed on 29 November 2026, so `npm run test:e2e` now works without `PLAYWRIGHT_CHANNEL`.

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

1. Real Gmail smoke test with approved credentials (`npm run email:test`) and record the result in TEST_REPORT
2. Messages: done (class-level announcements with preview and explicit Send). Still open: read state
3. Notifications collection + inbox (bell): deep links, read/unread, deduplication; add an in-app handler beside the email handler in `services/notifications.js` (the outbox worker, leases, retries and stale-job suppression already exist)
4. Browser and axe test for the Messages page
5. Google OAuth (Calendar for students/parents, Tasks for students): encrypted refresh tokens, one mapped event/task, update/cancel same IDs, Tasks polling; mock adapters in tests, real-account smoke tests only with approved test accounts
6. Profile: email/in-app preferences already exist; add Google connect/disconnect and status
