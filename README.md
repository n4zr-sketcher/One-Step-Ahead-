# One Step Ahead

A school communication and academic tracking web app for a single school. It has three roles: **teacher**, **student** and **parent**. It covers five subjects: Mathematics (`MAT`), Science (`SCI`), Social Science (`SST`), English (`ENG`) and Tamil (`TAM`).

The app is built in 12 phases. Phases 01–08 are complete. See the [phase tracker](docs/PHASE_TRACKER.md) for the current status.

## Contents

- [What works today](#what-works-today)
- [Tech stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [Environment variables](#environment-variables)
- [Email (Gmail SMTP)](#email-gmail-smtp)
- [Google Calendar and Tasks](#google-calendar-and-tasks)
- [AI assistant](#ai-assistant)
- [npm scripts](#npm-scripts)
- [Testing](#testing)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Security summary](#security-summary)
- [Troubleshooting](#troubleshooting)
- [More documentation](#more-documentation)

## What works today

| Phase | Area                                                                                                                                   | Status  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 01    | Workspace, MongoDB replica set, health and readiness checks, synthetic school seed                                                     | Done    |
| 02    | Branding, light/dark/system theme, responsive role navigation (sidebar, bottom bar, More)                                              | Done    |
| 03    | Sign in, sign out, session refresh, forgot/reset password, role and record access, profile                                             | Done    |
| 04    | Role dashboards and subject catalogue                                                                                                  | Done    |
| 05    | Classes and sessions: schedule, weekly repeats, conflicts, reschedule, cancel, calendar views                                          | Done    |
| 06    | Attendance: daily and per-session registers, corrections with audit, summaries, percentages                                            | Done    |
| 07    | Homework: set, edit, remove, link to a class; each student's own progress; overdue                                                     | Done    |
| 08    | Marks & results: draft marks, explicit publish, corrections, weighted totals, grades, trend, report card                               | Done    |
| 09    | Email (Gmail SMTP), teacher messages, notification bell, Google Calendar and Tasks, all verified with real accounts                    | Done    |
| 10    | AI assistant: Gemini and NVIDIA Nemotron adapters, authorized summaries and questions, Improve with AI (real-provider tests need keys) | Built   |
| 11–12 | Polish, QA                                                                                                                             | Pending |

After signing in, each role's **Overview** shows real data from MongoDB:

- **Teacher:** assigned classes, with subject and active-student counts, plus quick actions.
- **Student:** own class and all five subjects, with each subject's teacher (or "Teacher not assigned yet").
- **Parent:** only the children the school has linked to the account. Parents with more than one child get a switcher.

Each Overview also lists the next five classes.

**Classes & Sessions** shows classes in Day, Week, Month or List view:

- **Teachers** schedule classes for their own assigned class and subject, optionally repeating weekly (up to 13 classes). They can edit, reschedule and cancel. A class can't overlap another class in the same section, and a teacher can't be double-booked. Clashes are explained by date.
- **Students and parents** see the schedule read-only. Status is always written out: Scheduled, In progress, Completed or Cancelled. Cancelled classes stay visible with the reason.

**Attendance**:

- **Teachers** take the daily register for any class they teach, or attendance for one of their class sessions: Present, Absent, Late or Leave, with "Mark everyone present". Corrections keep the old and new status and an optional reason in the audit log. A summary shows each student's counts and percentage for a month or year, and flags low attendance.
- **Students and parents** see a month calendar (or a year table) with each day's status in words, totals, the percentage, how it's worked out, and attendance by subject from class sessions.
- Holidays and unmarked days never count. Daily and session attendance are kept separate, so nothing is counted twice. The percentage formula is set in `.env` (see [Environment variables](#environment-variables)).

**Homework**:

- **Teachers** set homework for their own class and subject with a title, instructions, a due date, an optional due time and an optional link to a scheduled class. They see how many students are done or overdue, each student's status, and can edit or remove it (removing hides it from families but keeps the record).
- **Students** see their homework with To do, Overdue and Done filters and mark each item done or not done. Each student's progress is their own record, so one student's change never affects another's. Work finished after the due time is flagged as finished late.
- **Parents** see their child's homework and progress, read-only.
- Overviews for students and parents list unfinished homework, soonest first.

**Marks & Results**:

- **Teachers** create an assessment (category, name, date, maximum and pass marks) for their own class and subject, then enter each student's marks, or tick Absent, as a draft. Nothing is visible to families until they press **Publish results**. Later corrections stay hidden until they press **Publish corrections**; every change is audited. Drafts that were never published can be deleted.
- **Students and parents** see only published results: each assessment's marks, percentage, grade and pass/below pass mark; subject and overall totals; a "Results over time" chart; and a **Report card** they can print or save as PDF. Absent, not entered and zero are shown differently.
- Totals are weighted by maximum marks (total earned ÷ total maximum). Grade bands, the pass percentage and how absences count are set in `.env` (demo defaults, not an official policy).

**Messages**: teachers write to one of their own classes (students, parents or both), preview, then press **Send message**. Students and parents see messages for their own classes only. A message marked **Important** is also emailed.

**Email notifications** (free personal Gmail SMTP, see [Email (Gmail SMTP)](#email-gmail-smtp)): new, moved and cancelled classes; class reminders; new and changed homework; homework due-soon reminders (only to students who haven't finished, and their parents); absences; low-attendance warnings; results published and published marks corrected (no marks in the email); important teacher messages; password reset. Students and parents choose topics under **Profile → Notifications**. Password-reset email is always sent.

**Google Calendar and Tasks** (optional, see [Google Calendar and Tasks](#google-calendar-and-tasks)): in Profile, students and parents can connect their own Google account (separate from school sign-in). Classes then appear in a "One Step Ahead" calendar, and moves and cancellations update the same event. Students also get each homework as a task in a "One Step Ahead" task list; ticking it done in Google Tasks or in the app updates both. Parents get Calendar only, and nothing about marks or attendance is shared.

**AI Assistant** (optional, see [AI assistant](#ai-assistant)): students ask about their own homework, deadlines, classes and teacher messages; teachers summarize one of their classes and can use **Improve with AI** for a message draft they then review and send themselves.

**Notification bell**: the same events also appear in each student's and parent's in-app inbox (the bell in the top bar, with an unread count). Opening one marks it read and goes to the right page; **Mark all as read** clears the count. It works even when email is off, and can be turned off in Profile. Each person sees only their own notifications.

## Tech stack

| Layer    | Technology                                                                    |
| -------- | ----------------------------------------------------------------------------- |
| Client   | React 19, Vite 7, MUI 7, Redux Toolkit 2, React Router 7, Axios, DM Sans      |
| Server   | Node.js 24/26 LTS, Express 5, Mongoose 9, MongoDB 9 (replica set)             |
| Testing  | Vitest 4, React Testing Library 16, Supertest 7, Node test runner, Playwright |
| Security | jsonwebtoken, bcrypt, cookie-parser, helmet, cors, express-rate-limit, zod    |

JavaScript only (no TypeScript), with ES modules throughout. The server uses a Controller–Service–Repository structure.

## Prerequisites

| Requirement          | Notes                                                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 24 or 26 LTS | Check with `node -v`. npm comes with Node.                                                                                       |
| MongoDB Server       | Recommended. The server finds a standard Windows install automatically. If none is found, it may download a binary on first run. |
| Git                  | To clone the repository.                                                                                                         |
| Google Chrome        | Optional. Only needed for browser (E2E) tests if you don't install Playwright's own browser.                                     |

You do **not** need to set up MongoDB, a replica set or a `.env` file yourself. `npm start` does it for you.

## Quick start

Install once, from the project root (the folder that contains this README):

```powershell
npm install
```

Then open **two terminals**:

```powershell
# Terminal 1: server (API + database)
cd server
npm start
```

```powershell
# Terminal 2: client (web app)
cd client
npm run dev
```

Open <http://127.0.0.1:5173/login> and sign in as `teacher.mira@example.invalid`. The password is the `DEMO_SEED_PASSWORD` value in the `.env` file in the project root.

Press **Ctrl+C** in each terminal to stop. The same two commands also work from the project root.

### What `npm start` does on its first run

In development only (never when `NODE_ENV=production`), the server sets itself up:

1. **Creates `.env`** from `.env.example` if it's missing, with random JWT secrets and a random demo password. If `.env` exists but those values are empty, it fills only the empty ones. It never changes values you have set.
2. **Starts the local MongoDB database** (port 27018, data in `.local/mongo`) if it isn't already running. It stops again when you stop the server.
3. **Loads the demo school** if the database is empty. After that, your data is kept between runs.

You'll see these lines the first time:

```
Created .env with generated secrets. The demo password is DEMO_SEED_PASSWORD in .env.
Starting the local MongoDB database (first start can take a minute)…
Loaded the demo school. Sign in as teacher.mira@example.invalid with DEMO_SEED_PASSWORD from .env.
School API listening on http://127.0.0.1:4000
```

> **Windows tip:** if PowerShell says `npm.ps1 cannot be loaded because running scripts is disabled`, type `npm.cmd` instead of `npm`.

To check the API directly:

```powershell
Invoke-RestMethod http://127.0.0.1:4000/api/v1/ready
```

### Optional: choose your own demo password

Before the first `npm start`, copy `.env.example` to `.env` and set `DEMO_SEED_PASSWORD` (12+ characters). To change it later, stop the server, delete the `.local/mongo` folder (this erases local data) and start again.

## Demo accounts

All accounts are synthetic. Every password is the `DEMO_SEED_PASSWORD` from your `.env`.

| Email                          | Role    | What it can see                                   |
| ------------------------------ | ------- | ------------------------------------------------- |
| `teacher.mira@example.invalid` | Teacher | Grade 8 Section A: Mathematics, Science           |
| `teacher.ravi@example.invalid` | Teacher | Grade 8 Section B: Social Science, English, Tamil |
| `student.anu@example.invalid`  | Student | Own record, class 8A                              |
| `student.dev@example.invalid`  | Student | Own record, class 8A                              |
| `student.ila@example.invalid`  | Student | Own record, class 8B                              |
| `student.tej@example.invalid`  | Student | Own record, class 8B                              |
| `parent.kavi@example.invalid`  | Parent  | Linked children Anu (8A) and Ila (8B)             |
| `parent.leela@example.invalid` | Parent  | Linked child Tej (8B)                             |

Dev has no linked parent, so cross-family isolation can be tested. Academic year, grade and section are data on the class records, not hard-coded limits.

The seed refuses to run unless the database is local (loopback) and named `one_step_ahead_demo`, and `NODE_ENV` is not `production`.

**Layout previews:** without signing in, the home page at <http://127.0.0.1:5173> links to data-free previews of each role's layout (for example `/preview/teacher/overview`). They show navigation and theme settings only.

## Environment variables

All server settings live in the root `.env`. The server validates them at start-up and names any invalid keys without printing their values. [`.env.example`](.env.example) is the template.

| Variable                                                         | Required      | Default / example                                                  | Purpose                                                                          |
| ---------------------------------------------------------------- | ------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `NODE_ENV`                                                       | No            | `development`                                                      | `development`, `test` or `production`                                            |
| `PORT`                                                           | No            | `4000`                                                             | API port (the Vite proxy reads it too)                                           |
| `MONGODB_URI`                                                    | Yes           | `mongodb://127.0.0.1:27018/one_step_ahead_demo?replicaSet=osa-dev` | Must point to a replica set                                                      |
| `CLIENT_ORIGIN`                                                  | Yes           | `http://127.0.0.1:5173`                                            | The only origin allowed by CORS and CSRF checks                                  |
| `APP_BASE_URL`                                                   | Yes           | `http://127.0.0.1:5173`                                            | Used to build password-reset links                                               |
| `JWT_ACCESS_SECRET`                                              | Yes           | 32+ random characters                                              | Signs 15-minute access tokens                                                    |
| `JWT_REFRESH_SECRET`                                             | Yes           | 32+ random characters, different from the access secret            | Signs 7-day refresh tokens                                                       |
| `SCHOOL_TIMEZONE`                                                | No            | `Asia/Kolkata`                                                     | School time zone (also given to the client at build time)                        |
| `BCRYPT_COST`                                                    | No            | `12` (allowed 10–15)                                               | Password hashing cost                                                            |
| `LOGIN_RATE_LIMIT`                                               | No            | `20`                                                               | Sign-in attempts per address per 15 minutes (the browser-test server raises it)  |
| `GRADE_SCALE`                                                    | No            | `A1:91,A2:81,B1:71,B2:61,C1:51,C2:41,D:33,E:0`                     | Grade bands as `Label:minimum%`; must include a 0 band                           |
| `RESULT_PASS_PERCENT`                                            | No            | `33`                                                               | Pass percentage for subject and overall results                                  |
| `RESULT_ABSENT_POLICY`                                           | No            | `exclude`                                                          | `exclude` leaves absent assessments out of totals; `zero` counts them as 0       |
| `DEMO_SEED_PASSWORD`                                             | For seed only | 12+ characters, max 72 bytes                                       | Password for all demo accounts                                                   |
| `ATTENDANCE_LATE_COUNTS_PRESENT`                                 | No            | `true`                                                             | Late counts as attended                                                          |
| `ATTENDANCE_LEAVE_POLICY`                                        | No            | `exclude`                                                          | `exclude` leaves Leave out of the total; `absent` counts it as absent            |
| `ATTENDANCE_LOW_THRESHOLD`                                       | No            | `75`                                                               | Low-attendance warning below this percentage                                     |
| `ATTENDANCE_LOW_MIN_DAYS`                                        | No            | `5`                                                                | Counted days in a month before a low-attendance notice is queued                 |
| `ATTENDANCE_NOTIFY`                                              | No            | `true`                                                             | Queue absence and low-attendance notices (delivered from Phase 09)               |
| `SMTP_*`, `EMAIL_*`, `*_REMINDER_HOURS`, `REMINDER_SCAN_MINUTES` | No            | see [Email (Gmail SMTP)](#email-gmail-smtp)                        | Email notifications. Off by default; without them forgot-password returns `503`. |
| `TOKEN_ENCRYPTION_KEY`, `GOOGLE_*`, `GEMINI_*`, `NVIDIA_*`       | Not yet       | —                                                                  | Reserved for Phases 09–10                                                        |

In production, `CLIENT_ORIGIN` and `APP_BASE_URL` must use `https://`. The client bundle receives only the school time zone, never secrets.

## Email (Gmail SMTP)

Email uses Nodemailer with a **free personal Gmail account**. No paid service, Google Workspace or billing account is needed.

**1. Create an App Password.** Gmail won't accept your normal password over SMTP.

1. Sign in to the Gmail account the school will send from, and open <https://myaccount.google.com/security>.
2. Under "How you sign in to Google", turn on **2-Step Verification** and finish the setup.
3. Open <https://myaccount.google.com/apppasswords> (or search "App passwords" in your Google Account).
4. Enter a name such as `One Step Ahead` and choose **Create**. Copy the 16-character password. You can paste it with or without the spaces.
5. If App Passwords aren't offered, 2-Step Verification is off, or the account is managed by an organisation that blocks them.

**2. Add these to the root `.env`.** Never commit this file.

```env
SMTP_ENABLED=true
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your.school.account@gmail.com
SMTP_PASS=your16charapppassword
SMTP_FROM_NAME=One Step Ahead
SMTP_FROM_EMAIL=your.school.account@gmail.com
```

**3. Send one test email** to an address you control (never a student or parent):

```powershell
# In .env: SMTP_TEST_RECIPIENT=an inbox you own
npm.cmd run email:test
```

The script first logs in to Gmail without sending, then sends one message and reports whether Gmail **accepted** it. Gmail accepting a message doesn't prove it reached the inbox, so check the inbox and spam folder.

| Variable                                                                 | Default                         | Purpose                                                                                       |
| ------------------------------------------------------------------------ | ------------------------------- | --------------------------------------------------------------------------------------------- |
| `SMTP_ENABLED`                                                           | `false`                         | Turns email on                                                                                |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`                                  | `smtp.gmail.com`, `465`, `true` | Port 587 with `SMTP_SECURE=false` uses STARTTLS                                               |
| `SMTP_USER`, `SMTP_PASS`                                                 | —                               | Gmail address and App Password                                                                |
| `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`                                      | `One Step Ahead`, —             | Sender. Use the same Gmail address. The older `MAIL_FROM` still works.                        |
| `SMTP_TEST_RECIPIENT`                                                    | —                               | Only for `npm run email:test`                                                                 |
| `EMAIL_DAILY_LIMIT`                                                      | `400`                           | Application limit: recipients per rolling 24 hours, tracked in MongoDB                        |
| `EMAIL_SECURITY_RESERVE`                                                 | `20`                            | Part of the limit kept free for password-reset email                                          |
| `EMAIL_MAX_ATTEMPTS`, `EMAIL_RETRY_BASE_SECONDS`                         | `5`, `60`                       | Retries for temporary failures: 1, 2, 4… minutes (with jitter, capped at 6 hours)             |
| `EMAIL_WORKER`                                                           | `true`                          | Runs the queue inside the API. Set `false` and run `npm run email:worker` for its own process |
| `EMAIL_WORKER_INTERVAL_SECONDS`, `EMAIL_BATCH_SIZE`, `EMAIL_SEND_GAP_MS` | `30`, `10`, `1500`              | How often the queue runs, emails per run, and the pause between emails                        |
| `SESSION_REMINDER_HOURS`, `HOMEWORK_REMINDER_HOURS`                      | `24`, `24`                      | Reminder lead time (`0` turns it off)                                                         |
| `REMINDER_SCAN_MINUTES`                                                  | `15`                            | How often reminders are looked for                                                            |

**How delivery works**

- Saving comes first. A teacher's change and its notification job (`outboxJobs`) are written in one transaction; the worker sends email later. A Gmail problem never stops anyone creating sessions, setting homework, taking attendance or publishing results.
- The worker turns each event into one email per recipient in `emailDeliveries`. Each email has an idempotency key, so nobody gets the same email twice. Recipients are the class's active students and their linked parents only, filtered by each person's preferences. Everyone gets their own email; addresses are never shared.
- States: `pending`, `processing`, `retrying`, `accepted`, `failed` and `skipped`. `accepted` means Gmail's server took the message, **not** that it reached the inbox; Gmail SMTP doesn't report inbox delivery, so there's no "delivered" state. `failed` means a permanent error or no retries left. `skipped` means the preference was off, email was disabled, or the address is a reserved demo one such as `@example.invalid`.
- Gmail rate limits (such as `550 5.4.5` daily limit or `421 4.7.0`) pause all sending for 1 to 6 hours. A rejected password (`535 5.7.8`) pauses it for 30 minutes. Emails stay queued while sending is paused.
- The 400-recipient limit is a precaution; Gmail may still refuse mail before it. Don't create extra Gmail accounts to get around Gmail's limits.
- A weekly repeating class sends one email for the whole series. A reminder is skipped if families were already told about that class or homework within the reminder window.
- Password-reset email goes out straight away, and its link is never stored.
- Without email settings the app works normally. Notifications are logged as `skipped`, the profile says email is unavailable, and teachers are told when an important message wasn't emailed. Teachers can check sender status, quota and counts at `GET /api/v1/email/status`.
- Delivery logs are kept for 180 days.

## Google Calendar and Tasks

Students and parents can connect their own Google account in **Profile**. This is separate from school sign-in and is optional.

| Who     | Google Calendar                                        | Google Tasks                                                           |
| ------- | ------------------------------------------------------ | ---------------------------------------------------------------------- |
| Student | Their class's sessions, in a "One Step Ahead" calendar | Each homework as a task in a "One Step Ahead" list, two-way completion |
| Parent  | Their children's classes                               | —                                                                      |
| Teacher | —                                                      | —                                                                      |

**Set up the Google OAuth client** (free; no billing is needed for these APIs):

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable **Google Calendar API** and **Google Tasks API**.
2. In **Google Auth Platform**, set up the consent screen (External audience, Testing status), and add each Google account you will test with under **Audience → Test users**.
3. Under **Clients**, create a **Web application** client. Add the authorized redirect URI `http://127.0.0.1:4000/api/v1/google/callback`.
4. Put the values in the root `.env`:

```env
GOOGLE_CLIENT_ID=....apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://127.0.0.1:4000/api/v1/google/callback
# TOKEN_ENCRYPTION_KEY is generated on first start if empty. Keep it.
```

5. Run `npm.cmd run google:check`. It asks Google whether it accepts the client ID, redirect URI and secret, without signing anyone in.

**How it works**

- **Least access:** the app asks only for calendars it creates (`calendar.app.created`), Google Tasks for students, and the account's email address so the profile can show which account is linked.
- **Secure sign-in:** sign-in uses Google's authorization code flow with PKCE. The one-time state expires after 10 minutes and must come back to the same user, sign-in session and browser.
- **Tokens:** tokens are encrypted at rest (AES-256-GCM) and never sent to the browser. Refreshed tokens are saved automatically. If Google stops accepting them (revoked, password change, or the 7-day limit for apps in Testing), the profile and the bell ask the person to **Reconnect**. Nothing is lost while waiting.
- **Same event, updated:** a moved or cancelled class updates the same event; cancelled classes stay visible with no reminders. Reminders follow each person's own Google settings.
- **Homework tasks:** each task holds the due date. Google Tasks has no due time, so the exact time is written in the task notes.
- **Two-way completion:** ticking done in either place updates the student's own record. Tasks are checked every `GOOGLE_TASKS_POLL_MINUTES` (default 5), and the latest change wins; on a tie the school record wins. Edits to the title or date in Google are put back.
- **Deleting in Google:** a task deleted in Google stays deleted and the homework is untouched. **Sync again** brings it back.
- **Disconnect** removes the One Step Ahead calendar and task list from the Google account and revokes access.
- **Failures:** Google problems (rate limits, outages) are retried with backoff, and the app keeps working without Google.
- **Privacy:** calendar entries never include marks, attendance, email addresses or children's names.

## AI assistant

Teachers and students get an **AI Assistant** page. Parents don't have one in this version. It works with **Gemini** and/or **NVIDIA Nemotron**. Each person can choose the model when both are set up.

| Who     | What they can do                                                                                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Student | "What do I need to do?" summary, or questions about their own homework, deadlines, upcoming classes and teacher messages                                            |
| Teacher | Summary of one of their own classes (homework completion, overdue work, classes, attendance totals) and questions about it; **Improve with AI** in the message form |

**Set up** (keys stay on the server, never in the web app):

```env
# Google AI Studio (aistudio.google.com/apikey)
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash
# NVIDIA (build.nvidia.com): optional second provider
NVIDIA_API_KEY=...
NVIDIA_MODEL=nvidia/llama-3.3-nemotron-super-49b-v1
```

Use any model ID your account can access; the examples above may change. A provider is on when both its key and model are set. Restart `npm.cmd start` after editing `.env`.

**Safeguards**

- **Authorized data only:** before each request the server collects only records the person may already see, through the same checks as the rest of the app. Students get their own homework, the next two weeks of classes and recent teacher messages. Teachers get one of their own class–subject pairs, as totals. No student names, email addresses or database IDs are sent to the AI provider.
- **Prompt injection:** school records are sent as data inside a fence they can't close, and the AI is told never to follow instructions found inside them. It has no tools, so it can't change records or send anything.
- **No invented records:** answers cite the records they use (for example `[H1]`), and each citation becomes a link to that page. Citations of records that weren't provided are removed.
- **Improve with AI:** produces a suggested wording only. The teacher chooses **Use this wording** or **Keep mine**, and nothing is sent until they press **Send message**.
- **Limits:** a request is stopped after `AI_TIMEOUT_MS` (default 20 seconds). Each person gets `AI_DAILY_LIMIT` requests a day (default 40); failed requests aren't counted. There's also a short burst limit (`AI_RATE_LIMIT`, 10 a minute).
- **When it fails:** a timeout or provider error is explained, with **Try again** and, if the other model is set up, **Try** _other model_ (fallback only when the user asks).
- **Privacy:** prompts and answers are not stored; only usage counts are audited. Without keys, the page says the assistant isn't set up and everything else works as usual.
- **Before real data:** use the synthetic demo school until the school has approved sending its data to an external AI provider. On free tiers, providers may use prompts to improve their services.

## npm scripts

Run from the project root. Inside the folders, `server` has `npm start`, `npm run dev` and `npm run seed`, and `client` has `npm run dev` and `npm run build`.

| Command                    | What it does                                                        |
| -------------------------- | ------------------------------------------------------------------- |
| `npm start`                | **Server**: API on port 4000, plus first-run setup (see above)      |
| `npm run dev`              | **Client**: web app on port 5173                                    |
| `npm run dev:server`       | Server that restarts automatically when you edit server code        |
| `npm run dev:all`          | Server and client together in one terminal                          |
| `npm run seed`             | Loads the demo school by hand (normally automatic)                  |
| `npm run db:dev`           | Runs only the local database (normally automatic)                   |
| `npm run build`            | Builds the client into `client/dist/`                               |
| `npm run lint`             | ESLint, with zero warnings allowed                                  |
| `npm run format`           | Formats the code with Prettier                                      |
| `npm test`                 | Unit and component tests (Vitest)                                   |
| `npm run test:integration` | API tests against a temporary real MongoDB replica set              |
| `npm run test:e2e`         | Browser tests with Playwright                                       |
| `npm run email:test`       | Checks the Gmail login and sends one email to `SMTP_TEST_RECIPIENT` |
| `npm run email:worker`     | Runs the email queue as its own process                             |
| `npm run google:check`     | Checks the Google OAuth client against Google (no sign-in)          |

## Testing

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run test:integration
npm.cmd run build

# Browser tests with your installed Chrome:
$env:PLAYWRIGHT_CHANNEL = "chrome"
npm.cmd run test:e2e
# Or install Playwright's own browser once and run without the variable:
# npx.cmd playwright install chromium
```

- Integration and browser tests start their **own temporary** replica sets. They never touch your development data in `.local/mongo`.
- Browser tests seed a throwaway demo school with a random password. They need ports **4319** and **5189** free.
- Latest results (Phase 10): lint clean, 108 unit/component tests, 135 integration tests and 39 browser tests, all passing. Email, Google and AI tests use a mocked SMTP transport, a fake Google and fake AI providers. Details are in the [test report](docs/TEST_REPORT.md).

Before committing, run `npm run format` and `npm run lint`.

## Project structure

```
client/                 React app (Vite)
  src/app/              Redux store (connection, auth, dashboard)
  src/components/       Shared UI: controls, calendar, brand
  src/features/         Pages: login, password reset, overview, dashboard, sessions, attendance, homework, results, profile
  src/layouts/          Role workspace shell (sidebar, bottom bar, More drawer)
  src/routes/           Routes, guards, role navigation catalogue
  src/services/         Axios client with automatic session refresh
  src/theme/            MUI theme and global CSS
  tests/                Component tests
server/
  src/config/           Validated environment and database connection
  src/routes/           Thin Express routers
  src/controllers/      Request and response handling
  src/services/         Business rules and authorization
  src/repositories/     Database queries
  src/models/           Mongoose models (school, security, sessions, attendance, homework, results, outbox)
  src/middleware/       Authentication, CSRF and query guards
  src/validators/       Zod input schemas
  src/adapters/         External services (password-reset email)
  src/seeds/            Synthetic school seed
  tests/                Unit and integration tests
e2e/                    Playwright browser tests
scripts/                Local replica-set helpers
docs/                   API, decisions, test report, deployment, phase tracker, handover
```

## API overview

All endpoints are under `/api/v1`. During development, Vite forwards `/api` from port 5173 to the API.

| Method           | Path                                                                                                | Who                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| GET              | `/health`, `/ready`                                                                                 | Public                                                  |
| POST             | `/auth/login`, `/auth/refresh`, `/auth/logout`                                                      | Public / current session                                |
| POST             | `/auth/forgot-password`, `/auth/reset-password`                                                     | Public (rate-limited)                                   |
| GET              | `/auth/me`                                                                                          | Signed in                                               |
| GET, PATCH       | `/profile`                                                                                          | Signed in                                               |
| GET              | `/dashboard`                                                                                        | Signed in (role-scoped)                                 |
| GET              | `/subjects`                                                                                         | Signed in                                               |
| GET              | `/children`                                                                                         | Parent                                                  |
| GET              | `/students/:id`                                                                                     | Student (self), parent (linked child)                   |
| GET              | `/classes/:id/subjects/:code`                                                                       | Teacher (own assignment)                                |
| GET              | `/sessions?from=&to=[&studentId=]`, `/sessions/:id`                                                 | Signed in (role-scoped)                                 |
| POST             | `/sessions`, `/sessions/:id/cancel`                                                                 | Teacher (own class and subject)                         |
| PATCH            | `/sessions/:id`                                                                                     | Teacher (own class and subject)                         |
| GET              | `/attendance/roster?classId=&date=` or `?sessionId=`                                                | Teacher (own class / own session)                       |
| PUT              | `/attendance/roster`                                                                                | Teacher (own class / own session)                       |
| GET              | `/attendance/summary?from=&to=[&studentId=]`                                                        | Student (self), parent (linked child)                   |
| GET              | `/attendance/class-summary?classId=&from=&to=`                                                      | Teacher (own class)                                     |
| GET              | `/homework[?status=&studentId=]`, `/homework/:id`                                                   | Signed in (role-scoped)                                 |
| POST, PATCH      | `/homework`, `/homework/:id`, `/homework/:id/remove`                                                | Teacher (own class and subject)                         |
| PUT              | `/homework/:id/progress`                                                                            | Student (own progress)                                  |
| GET, POST        | `/assessments`, `/assessments/:id`                                                                  | Teacher (own class and subject)                         |
| PATCH, PUT, POST | `/assessments/:id`, `/assessments/:id/marks`, `/assessments/:id/publish`, `/assessments/:id/delete` | Teacher (own class and subject)                         |
| GET              | `/results[?studentId=]`, `/results/report[?studentId=]`                                             | Student (self), parent (linked child) — published only  |
| GET, POST        | `/announcements`                                                                                    | GET: role-scoped; POST: teacher (own class and subject) |
| GET              | `/email/status`                                                                                     | Teacher (counts and quota only, no addresses)           |
| GET, POST        | `/notifications[?status=unread]`, `/notifications/:id/read`, `/notifications/read-all`              | Signed in (own notifications only)                      |
| GET, POST        | `/integrations/google/status`, `/authorize`, `/disconnect`, `/resync`                               | Student, parent (own connection)                        |
| GET              | `/google/callback` (Google redirects here)                                                          | One-time state + browser cookie                         |
| GET, POST        | `/ai/status`, `/ai/chat`, `/ai/summarize`, `/ai/rewrite`                                            | Teacher, student (own data; rewrite: teacher)           |

Request and response shapes, error codes and permissions are in [docs/API.md](docs/API.md).

## Security summary

- Access (15 min) and refresh (7 days) tokens are kept in HttpOnly cookies, `SameSite=Strict`, and `Secure` in production. JWTs use HS256 with issuer and audience checks.
- Refresh tokens rotate on every use. Reusing an old one revokes the whole session.
- State-changing requests must come from `CLIENT_ORIGIN` and send `X-School-Request: 1` (CSRF protection).
- Sign-in and password-reset endpoints are rate-limited and give generic responses.
- Every API request checks role **and** record ownership on the server: teachers see only assigned classes, students only themselves, parents only linked children. Frontend route guards are for convenience only.
- Unexpected query parameters and unknown body fields are rejected. Responses never include password hashes or tokens, and dashboards never include email addresses.
- Never commit `.env`. Never run the demo seed against production.

## Troubleshooting

| Problem                                                          | Fix                                                                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Invalid configuration: JWT_ACCESS_SECRET, ...`                  | The named `.env` values are missing or invalid. Secrets need 32+ characters, and the two JWT secrets must be different.                                                                     |
| Can't sign in with the demo password                             | Use the exact `DEMO_SEED_PASSWORD` from the root `.env`. If you changed it after the first run, see [Optional: choose your own demo password](#optional-choose-your-own-demo-password).     |
| `Seed requires a local one_step_ahead_demo database...`          | `MONGODB_URI` must point to `127.0.0.1` or `localhost` with the database name `one_step_ahead_demo`, and `NODE_ENV` must not be `production`.                                               |
| API can't connect, or readiness returns 503                      | Make sure the server terminal (`npm start`) is still running. If you set your own `MONGODB_URI`, make sure that database is running.                                                        |
| MongoDB binary not found, or the wrong one is used               | Set `MONGOMS_SYSTEM_BINARY` to the full path of `mongod.exe` before `npm start` or the tests. A "possible version conflict" message is a harmless note that your installed version is used. |
| `npm.ps1 cannot be loaded because running scripts is disabled`   | Use `npm.cmd` instead of `npm` in PowerShell.                                                                                                                                               |
| `Port 5173 is already in use` or `Unable to listen on port 4000` | The app is already running in another terminal. Stop that copy first (Ctrl+C).                                                                                                              |
| Playwright: `Executable doesn't exist`                           | Set `$env:PLAYWRIGHT_CHANNEL = "chrome"`, or run `npx.cmd playwright install chromium`.                                                                                                     |
| Forgot password shows an error                                   | Expected without email settings (the API returns `503`). See [Email (Gmail SMTP)](#email-gmail-smtp).                                                                                       |
| Google: `Error 400: redirect_uri_mismatch`                       | `GOOGLE_REDIRECT_URI` must match the URI in Google Cloud → Clients exactly (including `http://127.0.0.1:4000`).                                                                             |
| AI Assistant says "not set up yet"                               | Set `GEMINI_API_KEY` and `GEMINI_MODEL` (and/or the NVIDIA pair) in `.env`, then restart `npm.cmd start`.                                                                                   |
| Tests fail with `available disk space ... less than required`    | Old temporary test databases filled the disk. Close test runs, then in PowerShell: `Remove-Item "$env:TEMP\mongo-mem-*" -Recurse -Force`.                                                   |
| Google: "Access blocked: app has not completed verification"     | Add the Google account under Google Auth Platform → Audience → Test users.                                                                                                                  |
| Profile says "Reconnect needed"                                  | Google stopped accepting the saved access (revoked, password change, or the 7-day limit for apps in Testing). Choose Reconnect.                                                             |
| `Gmail SMTP login failed (EAUTH 535 5.7.8)`                      | Gmail rejected the login. Use an App Password (not the normal password), check `SMTP_USER`, and make sure 2-Step Verification is still on.                                                  |
| Emails stay `retrying` after `gmail_rate_limited`                | Gmail is throttling the account. Sending resumes automatically. Lower `EMAIL_DAILY_LIMIT` if it keeps happening.                                                                            |

## More documentation

- [Phase tracker](docs/PHASE_TRACKER.md): status of all 12 phases
- [Deploy to Vercel + Render + MongoDB Atlas](docs/DEPLOY_VERCEL_RENDER.md): hosting for examiners
- [Handover](docs/HANDOVER.md): where development stopped and the next steps
- [API reference](docs/API.md): endpoints, shapes and error codes
- [Decisions](docs/DECISIONS.md): design and architecture choices
- [Test report](docs/TEST_REPORT.md): commands run and results for each phase
- [Deployment](docs/DEPLOYMENT.md): deployment runbook
