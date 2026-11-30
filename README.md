# One Step Ahead

A school communication and academic tracking web app for one school. Teachers, students and parents each get their own workspace for classes, attendance, homework, results, messages and notifications. An admin manages accounts. Email (Gmail or Brevo), Google Calendar/Tasks sync and an AI assistant are optional.

- **Roles:** teacher, student, parent, plus admin (accounts only)
- **Subjects:** Mathematics (`MAT`), Science (`SCI`), Social Science (`SST`), English (`ENG`), Tamil (`TAM`)
- **Live demo:** <https://one-step-ahead-5xj8.vercel.app> (backup: <https://one-step-ahead-1.onrender.com>). The free server sleeps when idle, so the first visit can take up to a minute.
- **Status:** all 12 phases passed, plus the admin page. See the [phase tracker](docs/PHASE_TRACKER.md).

## Features

| Area                   | Teacher                                                                              | Student                                                        | Parent                                |
| ---------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------- |
| **Overview**           | Assigned classes, student counts, quick actions                                      | Own class, subjects and their teachers                         | Linked children (switcher if several) |
| **Classes & sessions** | Schedule, repeat weekly, reschedule, cancel; clash checks; Day/Week/Month/List views | Read-only timetable                                            | Child's timetable                     |
| **Attendance**         | Daily or per-session register, corrections with audit, class summary                 | Calendar, totals and percentage                                | Child's attendance                    |
| **Homework**           | Set, edit, remove; see who is done or overdue                                        | To do / Overdue / Done; mark own work done                     | Child's homework, read-only           |
| **Marks & results**    | Draft marks, then publish; audited corrections                                       | Published results, grades, trend chart, printable report card  | Child's published results             |
| **Messages**           | Write to a class; **Important** ones are also emailed                                | Messages for own class                                         | Messages for child's class            |
| **Notifications**      | —                                                                                    | Bell with unread count; email by topic                         | Same                                  |
| **Google**             | —                                                                                    | Classes in Google Calendar, homework in Google Tasks (two-way) | Classes in Google Calendar            |
| **AI assistant**       | Class summary, questions, **Improve with AI** for message drafts                     | "What do I need to do?" and questions about own work           | —                                     |

**Admin:** an **Accounts** page to search everyone, add a teacher (class and subjects), student (class) or parent (their children), and reset a teacher's, student's or parent's password, either with a one-time password or a reset email. Admins never see marks, attendance or other school records, and every change they make is logged.

Every page works in light, dark or system theme, on phone, tablet and desktop, with skeleton loaders, gentle animations (switched off when the device asks for reduced motion) and WCAG AA accessibility checks.

## Tech stack

| Layer    | Technology                                                                                                  |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| Client   | React 19, Vite 7, MUI 7, Tailwind CSS 4, Redux Toolkit 2, React Router 7, Axios, Plus Jakarta Sans          |
| Server   | Node.js 24/26 LTS, Express 5, Mongoose 9, MongoDB (replica set)                                             |
| Testing  | Vitest 4, React Testing Library 16, Supertest 7, Node test runner, Playwright with axe accessibility checks |
| Security | jsonwebtoken, bcrypt, helmet, cors, express-rate-limit, zod                                                 |
| Hosting  | Vercel (web), Render (API), MongoDB Atlas (data), Brevo (email), GitHub Actions (CI)                        |

JavaScript only (no TypeScript), ES modules throughout. The server follows a Controller–Service–Repository structure.

## Quick start

You need **Node.js 24 or 26** and Git. MongoDB Server is recommended; if it isn't installed, a copy is downloaded on first run.

```powershell
npm install

# Terminal 1: API + database
npm start

# Terminal 2: web app
npm run dev
```

Open <http://127.0.0.1:5173> and sign in as `teacher.mira@example.invalid`. The password is `DEMO_SEED_PASSWORD` in the root `.env`.

On the first run, `npm start` (development only):

1. creates `.env` from `.env.example` with random secrets and a random demo password,
2. starts a local MongoDB replica set (port 27018, data in `.local/mongo`),
3. loads the synthetic demo school if the database is empty.

> **Windows:** if PowerShell blocks `npm`, type `npm.cmd` instead.

## Demo accounts

All accounts are fake. Every password is `DEMO_SEED_PASSWORD`.

| Email                          | Role    | Sees                               |
| ------------------------------ | ------- | ---------------------------------- |
| `teacher.mira@example.invalid` | Teacher | 8A: Mathematics, Science           |
| `teacher.ravi@example.invalid` | Teacher | 8B: Social Science, English, Tamil |
| `student.anu@example.invalid`  | Student | Self, class 8A                     |
| `student.dev@example.invalid`  | Student | Self, class 8A (no linked parent)  |
| `student.ila@example.invalid`  | Student | Self, class 8B                     |
| `student.tej@example.invalid`  | Student | Self, class 8B                     |
| `parent.kavi@example.invalid`  | Parent  | Children Anu (8A) and Ila (8B)     |
| `parent.leela@example.invalid` | Parent  | Child Tej (8B)                     |

The seed only runs against a database named `one_step_ahead_demo` and refuses production. Without signing in, the home page also offers data-free **layout previews** of each role. The demo has no admin; create one as below.

## Accounts

### The admin

Create the admin from the command line (no one can become an admin from the website):

```powershell
npm.cmd run accounts:add -- --role admin --name "School Office" --email office@school.in
```

It prints a temporary password once (or add `--password <12+ characters>` to choose one). The admin then signs in and adds everyone else from the **Accounts** page. An admin's own password is changed with **Forgot password** on the sign-in page.

### Adding people from the command line

The same command can add teachers, students and parents. Add students before their parents:

```powershell
npm.cmd run accounts:add -- --role teacher --name "Mira Shah" --email mira@school.in --class 8A --subjects MAT,SCI
npm.cmd run accounts:add -- --role student --name "Anu Shah" --email anu@school.in --class 8A
npm.cmd run accounts:add -- --role parent --name "Kavi Shah" --email kavi@gmail.com --children anu@school.in
```

It works on the database in `MONGODB_URI`. For the hosted Atlas database, set it as in the [backup steps](docs/DEPLOYMENT.md#backup-and-restore). Each person can change their name in **My Profile** and their password with **Forgot password**.

## Configuration

All server settings live in the root `.env` (never commit it). [`.env.example`](.env.example) lists every variable with comments; the server validates them at start-up and names any invalid key without printing its value.

The ones you are most likely to change:

| Variable                                  | Purpose                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| `MONGODB_URI`                             | Database (must be a replica set)                                          |
| `CLIENT_ORIGIN`                           | Web address(es) allowed to sign in; several are separated by commas       |
| `APP_BASE_URL`                            | Address used in email links (password reset)                              |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two different random strings, 32+ characters                              |
| `DEMO_SEED_PASSWORD`                      | Password for the demo accounts                                            |
| `SCHOOL_TIMEZONE`                         | Default `Asia/Kolkata`                                                    |
| `ATTENDANCE_*`, `GRADE_SCALE`, `RESULT_*` | School policy: attendance formula, grade bands, pass mark (demo defaults) |

In production, `CLIENT_ORIGIN` and `APP_BASE_URL` must use `https://`. The web app receives only the school time zone, never secrets.

## Optional integrations

Each one is off until configured, and the app works normally without it.

### Email

Emails cover class changes and reminders, homework, absences, published results, important messages and password reset. Families choose topics in **Profile**. Sending is queued, retried and capped at 400 recipients a day, so an email problem never blocks saving. `SMTP_ENABLED=true` switches email on; `EMAIL_PROVIDER` picks how it is sent.

**Brevo (use this on Render, whose free plan blocks SMTP):** create a free [Brevo](https://www.brevo.com) account, verify your sender under **Senders, domains & dedicated IPs**, and create an API key under **SMTP & API → API keys**:

```env
SMTP_ENABLED=true
EMAIL_PROVIDER=brevo
BREVO_API_KEY=xkeysib-...
SMTP_FROM_EMAIL=the.verified.sender@example.com
```

**Gmail SMTP (default, for your own PC or hosts that allow SMTP):** turn on 2-Step Verification on the Gmail account and create an [App Password](https://myaccount.google.com/apppasswords):

```env
SMTP_ENABLED=true
SMTP_USER=your.school.account@gmail.com
SMTP_PASS=your16charapppassword
SMTP_FROM_EMAIL=your.school.account@gmail.com
```

Set `SMTP_TEST_RECIPIENT` to an inbox you own and run `npm run email:test` to send one test email.

### Google Calendar and Tasks

1. In [Google Cloud Console](https://console.cloud.google.com), enable **Google Calendar API** and **Google Tasks API**, set up the consent screen (add your test accounts under **Audience → Test users**), and create a **Web application** OAuth client with the redirect URI `http://127.0.0.1:4000/api/v1/google/callback` (on the hosted site, use its own address).
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI` in `.env`.
3. Run `npm run google:check`, then connect from **Profile**.

The app only asks for calendars it creates and (for students) Tasks. Tokens are encrypted and never reach the browser; marks and attendance are never shared with Google.

### AI assistant (Gemini)

```env
GEMINI_API_KEY=...            # from aistudio.google.com/apikey
GEMINI_MODEL=gemini-3.5-flash
GEMINI_THINKING_LEVEL=minimal # stops the model using its answer budget on thinking
```

NVIDIA Nemotron can be added as a second provider (`NVIDIA_API_KEY`, `NVIDIA_MODEL`). The assistant only sees records the person can already open, sends no names or emails, cites its sources, can't change anything, and has a daily limit per person. Use the demo school until the school approves sending data to an AI provider.

## Scripts

Run from the project root.

| Command                    | What it does                                                                |
| -------------------------- | --------------------------------------------------------------------------- |
| `npm start`                | API on port 4000 (with first-run setup)                                     |
| `npm run dev`              | Web app on port 5173                                                        |
| `npm run dev:all`          | Both in one terminal                                                        |
| `npm run build`            | Builds the web app into `client/dist/`                                      |
| `npm run seed`             | Loads the demo school by hand (normally automatic)                          |
| `npm run lint`             | ESLint, zero warnings allowed                                               |
| `npm run format`           | Prettier                                                                    |
| `npm test`                 | Unit and component tests                                                    |
| `npm run test:integration` | API tests against a temporary MongoDB replica set                           |
| `npm run test:e2e`         | Browser tests (Playwright) with accessibility checks                        |
| `npm run accounts:add`     | Creates one account (see [Accounts](#accounts))                             |
| `npm run db:backup`        | Backs up the database in `MONGODB_URI` to `backups/`                        |
| `npm run db:restore`       | Restores a backup (see [deployment](docs/DEPLOYMENT.md#backup-and-restore)) |
| `npm run email:test`       | Sends one test email                                                        |
| `npm run google:check`     | Checks the Google OAuth client                                              |

Run `npm run format` and `npm run lint` before committing. Integration and browser tests use their own temporary databases and never touch your data. GitHub Actions runs lint, formatting, unit tests, build, audit and integration tests on every push; run the browser tests locally. Results are in the [test report](docs/TEST_REPORT.md).

## Project structure

```
client/                 React web app (Vite)
  public/               Favicon and the email logo
  src/
    app/                Redux store
    assets/             Logo and emblem (light and dark)
    components/         Shared UI: controls, calendar, loaders, auth layout
    features/           Pages: overview, sessions, attendance, homework, results,
                        messages, assistant, notifications, profile, admin accounts
    layouts/            Role workspace shell (sidebar, top bar, bottom bar)
    routes/             Routes, guards, navigation catalogue
    services/           API client with automatic session refresh
    theme/              MUI theme, Tailwind entry and global CSS
    utils/              School dates and time zone helpers
  tests/                Component tests (Vitest + React Testing Library)
server/                 Express API
  src/
    config/             Validated settings, database, local first-run setup
    routes/ → controllers/ → services/ → repositories/ → models/
    middleware/         Authentication, role access and CSRF checks
    validators/         Zod input schemas
    adapters/           Gmail SMTP, Brevo, Google and AI providers
    jobs/               Email worker and command-line tools (accounts, backup, checks)
    seeds/              Synthetic demo school
    utils/              Backup/restore, account creation, HTTP helpers
    assets/             Email logo
  tests/                Unit (*.test.js) and MongoDB integration (*.integration.js) tests
e2e/                    Playwright browser journeys
scripts/                Local MongoDB replica set helpers
docs/                   API, decisions, deployment, test report, phase tracker, handover
  project/              Original project brief, documentation and setup checklist
.github/workflows/      CI
```

## Security

- Sign-in uses short-lived access tokens (15 min) and rotating refresh tokens (7 days) in HttpOnly cookies; reusing an old refresh token ends the session.
- State-changing requests must come from an allowed origin with the `X-School-Request` header (CSRF protection), and sign-in is rate-limited.
- The server checks role **and** record ownership on every request: teachers see only their classes, students only themselves, parents only linked children, and admins only accounts.
- Unknown fields are rejected, and responses never include password hashes or tokens.
- Backups (`backups/`) contain password hashes: they are ignored by Git; keep them private.

## Deployment

The hosted demo runs on free tiers: **Vercel** serves the web app and forwards `/api` to **Render**, which runs the API, with data in **MongoDB Atlas** and email through **Brevo**. A push to `main` redeploys both. Setup, backup/restore and rollback: [deployment guide](docs/DEPLOYMENT.md).

## Troubleshooting

| Problem                                   | Fix                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `Invalid configuration: …`                | The named `.env` values are missing or invalid.                                      |
| Can't sign in with the demo password      | Use the exact `DEMO_SEED_PASSWORD` from `.env`.                                      |
| Readiness returns 503 / API can't connect | Keep the `npm start` terminal running; check `MONGODB_URI`.                          |
| `Port … already in use`                   | The app is already running in another terminal.                                      |
| Playwright: `Executable doesn't exist`    | Run `npx playwright install chromium`.                                               |
| Forgot password shows an error            | Email isn't configured (see [Email](#email)).                                        |
| Emails don't arrive from the hosted site  | Use `EMAIL_PROVIDER=brevo` on Render; check the sender is verified in Brevo.         |
| Google: `redirect_uri_mismatch`           | `GOOGLE_REDIRECT_URI` must exactly match the URI in Google Cloud.                    |
| AI assistant says "not set up yet"        | Set `GEMINI_API_KEY` and `GEMINI_MODEL`, then restart the API.                       |
| Tests report low disk space               | Delete old test databases: `Remove-Item "$env:TEMP\mongo-mem-*" -Recurse -Force`.    |
| Atlas: "Could not connect to any servers" | Usually a brief network hiccup: try again. Otherwise check Atlas **Network Access**. |

## Documentation

- [Phase tracker](docs/PHASE_TRACKER.md): status of the 12 phases
- [API reference](docs/API.md): endpoints, permissions and error codes
- [Decisions](docs/DECISIONS.md): design choices and how email, Google, AI and the admin role work
- [Deployment](docs/DEPLOYMENT.md): hosting, backup/restore, release and rollback
- [Test report](docs/TEST_REPORT.md): commands and results for each phase
- [Handover](docs/HANDOVER.md): current state and next steps for developers
- [Project brief](docs/project/): the original master prompt, project documentation and setup checklist
