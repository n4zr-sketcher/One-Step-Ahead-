# One Step Ahead

A school communication and academic tracking web app for one school. Teachers, students and parents each get their own workspace for classes, attendance, homework, results, messages and notifications, with optional Gmail email, Google Calendar/Tasks sync and an AI assistant.

- **Roles:** teacher, student, parent
- **Subjects:** Mathematics (`MAT`), Science (`SCI`), Social Science (`SST`), English (`ENG`), Tamil (`TAM`)
- **Live demo:** <https://one-step-ahead-5xj8.vercel.app> (backup: <https://one-step-ahead-1.onrender.com>). The free server sleeps when idle, so the first visit can take up to a minute.
- **Status:** phases 01–11 passed; 12 (final QA, rehearsal and deployment review) is next. See the [phase tracker](docs/PHASE_TRACKER.md).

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

Every page also works in light, dark or system theme, on phone, tablet and desktop, with skeleton loaders, gentle animations (switched off when the device asks for reduced motion) and WCAG AA accessibility checks.

## Tech stack

| Layer    | Technology                                                                    |
| -------- | ----------------------------------------------------------------------------- |
| Client   | React 19, Vite 7, MUI 7, Redux Toolkit 2, React Router 7, Axios               |
| Server   | Node.js 24/26 LTS, Express 5, Mongoose 9, MongoDB (replica set)               |
| Testing  | Vitest 4, React Testing Library 16, Supertest 7, Node test runner, Playwright |
| Security | jsonwebtoken, bcrypt, helmet, cors, express-rate-limit, zod                   |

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

The seed only runs against a database named `one_step_ahead_demo` and refuses production. Without signing in, the home page also offers data-free **layout previews** of each role.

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

### Email (free Gmail account)

1. On the sending Gmail account, turn on **2-Step Verification**, then create an **App Password** at <https://myaccount.google.com/apppasswords>.
2. In `.env`:

   ```env
   SMTP_ENABLED=true
   SMTP_USER=your.school.account@gmail.com
   SMTP_PASS=your16charapppassword
   SMTP_FROM_EMAIL=your.school.account@gmail.com
   SMTP_TEST_RECIPIENT=an inbox you own
   ```

3. Run `npm run email:test` to send one test email.

**On a host that blocks SMTP** (such as Render's free plan), send through [Brevo](https://www.brevo.com) over HTTPS instead: create a free Brevo account, verify your sender address under **Senders, domains & dedicated IPs**, create an API key under **SMTP & API → API keys**, then set:

```env
SMTP_ENABLED=true
EMAIL_PROVIDER=brevo
BREVO_API_KEY=xkeysib-...
SMTP_FROM_EMAIL=the.verified.sender@example.com
```

Emails cover class changes and reminders, homework, absences, published results, important messages and password reset. Families choose topics in **Profile**. Sending is queued, retried and capped at 400 recipients a day, so a Gmail problem never blocks saving. Details: [decisions](docs/DECISIONS.md).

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
| `npm run email:test`       | Sends one test email                                                        |
| `npm run google:check`     | Checks the Google OAuth client                                              |
| `npm run accounts:add`     | Creates one real account (see below)                                        |
| `npm run db:backup`        | Backs up the database in `MONGODB_URI` to `backups/`                        |
| `npm run db:restore`       | Restores a backup (see [deployment](docs/DEPLOYMENT.md#backup-and-restore)) |

Run `npm run format` and `npm run lint` before committing. Integration and browser tests use their own temporary databases and never touch your data. Results for each phase are in the [test report](docs/TEST_REPORT.md).

### Admin page

An admin signs in like everyone else and gets an **Accounts** page: search everyone, **Add person** (teacher with class and subjects, student with class, parent with their children), and **Reset password** for any teacher, student or parent, either as a one-time password shown to the admin or as a reset email. Admins can't see marks, attendance or other school records. Create the admin from the command line (there is no way to become one from the website):

```powershell
npm.cmd run accounts:add -- --role admin --name "School Office" --email office@school.in
```

### Adding real accounts

Point `MONGODB_URI` at the target database (for Atlas, as in the backup steps in [deployment](docs/DEPLOYMENT.md#backup-and-restore)), then add students before their parents:

```powershell
npm.cmd run accounts:add -- --role teacher --name "Mira Shah" --email mira@school.in --class 8A --subjects MAT,SCI
npm.cmd run accounts:add -- --role student --name "Anu Shah" --email anu@school.in --class 8A
npm.cmd run accounts:add -- --role parent --name "Kavi Shah" --email kavi@gmail.com --children anu@school.in
```

Each command prints a temporary password once. Give it to the person privately; they can change it with **Forgot password** when email is configured on the server. Names can be changed in **My Profile**.

## Project structure

```
client/src/
  components/   Shared UI (controls, calendar, loaders)
  features/     Pages: overview, sessions, attendance, homework, results, messages, assistant, profile…
  layouts/      Role workspace shell (sidebar, top bar, bottom bar)
  routes/       Routes, guards, navigation catalogue
  services/     API client with automatic session refresh
  theme/        MUI theme and global CSS
server/src/
  config/       Validated settings and database connection
  routes/ → controllers/ → services/ → repositories/ → models/
  middleware/   Authentication and CSRF checks
  validators/   Zod input schemas
  adapters/     Gmail, Google and AI providers
  jobs/         Email queue worker and check scripts
  seeds/        Synthetic demo school
client/tests/, server/tests/, e2e/   Tests
docs/           API, decisions, deployment, test report, phase tracker, handover
```

## Security

- Sign-in uses short-lived access tokens (15 min) and rotating refresh tokens (7 days) in HttpOnly cookies; reusing an old refresh token ends the session.
- State-changing requests must come from an allowed origin with the `X-School-Request` header (CSRF protection), and sign-in is rate-limited.
- The server checks role **and** record ownership on every request: teachers see only their classes, students only themselves, parents only linked children.
- Unknown fields are rejected, and responses never include password hashes or tokens.

## Deployment

The hosted demo runs on free tiers: **Vercel** serves the web app and forwards `/api` to **Render**, which runs the API, with data in **MongoDB Atlas**. Step-by-step setup: [deployment guide](docs/DEPLOYMENT.md).

## Troubleshooting

| Problem                                   | Fix                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| `Invalid configuration: …`                | The named `.env` values are missing or invalid.                                   |
| Can't sign in with the demo password      | Use the exact `DEMO_SEED_PASSWORD` from `.env`.                                   |
| Readiness returns 503 / API can't connect | Keep the `npm start` terminal running; check `MONGODB_URI`.                       |
| `Port … already in use`                   | The app is already running in another terminal.                                   |
| Playwright: `Executable doesn't exist`    | Run `npx playwright install chromium`.                                            |
| Forgot password shows an error            | Email isn't configured (see [Email](#email-free-gmail-account)).                  |
| Google: `redirect_uri_mismatch`           | `GOOGLE_REDIRECT_URI` must exactly match the URI in Google Cloud.                 |
| AI assistant says "not set up yet"        | Set `GEMINI_API_KEY` and `GEMINI_MODEL`, then restart the API.                    |
| Tests report low disk space               | Delete old test databases: `Remove-Item "$env:TEMP\mongo-mem-*" -Recurse -Force`. |

## Documentation

- [Phase tracker](docs/PHASE_TRACKER.md): status of the 12 phases
- [API reference](docs/API.md): endpoints, permissions and error codes
- [Decisions](docs/DECISIONS.md): design choices and how email, Google and AI work inside
- [Deployment](docs/DEPLOYMENT.md): hosting on Vercel, Render and MongoDB Atlas
- [Test report](docs/TEST_REPORT.md): commands and results for each phase
- [Handover](docs/HANDOVER.md): current state and next steps for developers
