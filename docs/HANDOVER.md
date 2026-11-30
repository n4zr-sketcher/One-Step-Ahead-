# Development Handover

## Current State (30 November 2026)

**Active Phase**: 11 — Animation and accessible loading states (not started). Phase 10 passed on 30 November 2026 with a real Gemini smoke test (NVIDIA skipped by owner decision).

**Deployment**: web on Vercel (`https://one-step-ahead-5xj8.vercel.app`, forwards `/api` to Render), API and backup web on Render `One-Step-Ahead--1` (`https://one-step-ahead-1.onrender.com`), data on MongoDB Atlas `Cluster0`. `CLIENT_ORIGIN` lists both web addresses. The duplicate Render service `One-Step-Ahead-` is suspended. Real-account testing on the hosted site is still to do.

**Last Agent**: Claude Code (Claude Opus 5.5), 30 November 2026

## Phase 10 — AI assistant

- `adapters/ai.js` (Gemini and NVIDIA over fetch, `AiError`, `stripThinking`), `services/aiContext.js` (authorized, minimized records via existing services), `services/ai.js` (prompts, fence, citations, quota, timeouts, error mapping, rewrite), `models/ai.js` (`aiUsage`), `repositories/ai.js`, `validators/ai.js`, `controllers/ai.js`, `routes/ai.js`
- Config: `GEMINI_API_KEY`, `GEMINI_MODEL`, `NVIDIA_API_KEY`, `NVIDIA_MODEL`, `NVIDIA_BASE_URL`, `GEMINI_THINKING_LEVEL`, `AI_TIMEOUT_MS`, `AI_DAILY_LIMIT`, `AI_RATE_LIMIT`, `AI_MAX_OUTPUT_TOKENS`
- Client: `features/Assistant.jsx` (also exports `useAiStatus`), Improve with AI in `features/Messages.jsx`
- Tests: `server/tests/ai.test.js`, `server/tests/ai.integration.js`, `client/tests/assistant.test.jsx`, `e2e/assistant.spec.js`
- `scripts/replica.js` deletes temporary test databases after stopping

**Phase 10 closed** on 30 November 2026 (Gemini only); see TEST_REPORT. To smoke-test NVIDIA later, set `NVIDIA_API_KEY` and `NVIDIA_MODEL` and repeat the same student and teacher requests.

## Phase 09 — Google Calendar and Tasks

- `adapters/google.js` (real Google: OAuth with PKCE, Calendar, Tasks; error classes), `models/google.js` (`googleConnections`, `oauthStates`, `externalMappings`), `repositories/google.js`, `services/google.js` (connect, backfill, outbox hook, sync worker, Tasks polling, token refresh/reconnect), `utils/tokenCipher.js` (AES-256-GCM)
- `controllers/google.js`, `routes/google.js` (status/authorize/disconnect/resync and the callback at the `GOOGLE_REDIRECT_URI` path)
- `services/email.js` takes `jobHooks`; `jobs/emailWorker.js` runs `google.processPending()` each cycle and `google.pollTasks()` every `GOOGLE_TASKS_POLL_MINUTES`; `setProgress` takes `{source}`
- `config/localDev.js` generates `TOKEN_ENCRYPTION_KEY` only when empty; `jobs/googleCheck.js` = `npm run google:check`
- Client: `features/GoogleConnection.jsx` in Profile (students and parents)
- `e2e/start.js` uses a fake Google client so tests never reach Google
- Tests: `server/tests/google.test.js`, `server/tests/google.integration.js` + `fakeGoogle.js`, `client/tests/google.test.jsx`, `e2e/google.spec.js`. Results: lint 0, unit 94/94, integration 125/125, e2e 36/36 (twice), build OK; `npm run google:check` passed against Google.

**Real-account smoke test: passed on 29 November 2026** (see TEST_REPORT). Steps, for repeating it:

1. In Google Cloud → Google Auth Platform → Audience, add the test Google account under Test users. Calendar and Tasks APIs must be enabled.
2. `npm.cmd start` (API on port 4000, matching `GOOGLE_REDIRECT_URI`) and `npm.cmd run dev`.
3. Sign in as `student.anu@example.invalid` → Profile → Connect Google account → choose the test account → allow Calendar and Tasks.
4. Back in Profile: Status "Up to date" within a minute. In Google Calendar a "One Step Ahead" calendar shows 8A classes; in Google Tasks a "One Step Ahead" list shows 8A homework.
5. Tick a task done in Google Tasks; within `GOOGLE_TASKS_POLL_MINUTES` the app shows it done. Then reschedule a class as `teacher.mira` and see the same event move.
6. Optionally repeat 3–4 as `parent.kavi@example.invalid` (Calendar only), then Disconnect.
   Record the results in TEST_REPORT. Only then mark Phase 09 passed.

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
5. Done (built and tested with a fake Google; real-account sign-in test pending): Google OAuth, Calendar and Tasks
6. Done: Profile has Google connect, status, Resync and Disconnect
