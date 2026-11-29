# Development Handover

## Current State (29 November 2026)

**Active Phase**: 09 — Messages, notifications, Google and email integrations (in progress: email, messages and in-app bell done; Google Calendar/Tasks pending)

**Last Agent**: Claude Code (Claude Opus 5.5), 29 November 2026

## Phase 09 — In-app notification bell

- `models/notifications.js`: `Notification` (`notifications`, TTL 180 days); `services/notifications.js` adds an `inApp` entry to every delivery; `services/email.js` `queue()` stores bell entries first (works without SMTP); reminders feed the bell too
- `services/inbox.js`, `controllers/inbox.js`; routes in `routes/messages.js`: `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`
- Client: `features/Notifications.jsx` (inbox + `useUnreadCount`), bell badge in `layouts/RoleWorkspace.jsx`, in-app switch in Profile
- `e2e/start.js` forces `SMTP_ENABLED=false` and a 5-second worker interval
- Tests: inbox block in `notifications.integration.js`, `client/tests/notifications.test.jsx`, `e2e/messages.spec.js`. Results: lint 0, unit 82/82, integration 107/107, e2e 32/32, build OK.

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
- Gmail SMTP: real test email accepted by Gmail (`SMTP 250`) on 29 November 2026. The owner confirmed it arrived: Gmail SMTP is verified. `npm run email:test` needs the local database ready (start it with `npm run db:dev` or `npm start`).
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

1. Done: Gmail SMTP verified with a real send (29 November 2026)
2. Messages: done (class-level announcements with preview and explicit Send). Still open: read state
3. Done: in-app notification bell
4. Done: browser and axe test for the Messages page (`e2e/messages.spec.js`)
5. Google OAuth (Calendar for students/parents, Tasks for students): encrypted refresh tokens, one mapped event/task, update/cancel same IDs, Tasks polling; mock adapters in tests, real-account smoke tests only with approved test accounts
6. Profile: email/in-app preferences already exist; add Google connect/disconnect and status
