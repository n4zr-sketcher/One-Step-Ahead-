# Progress

## Completed

- **Phase 01 — Foundation**: npm workspace, Vite + Express dev server, MongoDB replica set helper,
  health/readiness probes, school data models (User, Subject, SchoolClass, Student, Teacher, Parent),
  synthetic seed with 8 users/5 subjects/2 classes, validated config with Zod, ESLint + Prettier.
- **Phase 02 — UI/UX System**: MUI theme (light/dark/system), role-aware navigation catalogue,
  responsive sidebar + bottom bar + More drawer, calendar component, day stamp, school brand,
  overview page with shortcuts, profile page with appearance selector, confirm dialog, snackbar
  feedback with undo, skip-to-content link, WCAG AA accessibility, reduced-motion support.

## Completed (continued)

- **Phase 03 — Auth & Authorization**: Full backend auth (login, refresh rotation with
  replay detection, logout, forgot-password, reset-password, profile CRUD, children,
  authorized assignments). Frontend: login page, forgot-password page, reset-password page,
  Redux auth slice with session restore, Axios interceptor for silent refresh, route guards
  (RequireAuth/RequireGuest), authenticated workspace routing, profile page with name editing.
  19 auth integration tests passing.

- **Phase 04 — Role Dashboards**: role-scoped `GET /api/v1/dashboard` and `GET /api/v1/subjects`.
  Teacher overview with class, subject and student counts plus quick actions. Student overview
  with own class and subject teachers. Parent overview with a switcher for verified children.
  Loading, empty and error-with-retry states. 8 integration, 6 component and 4 browser tests.

- **Phase 05 — Classes & Sessions**: `sessions` collection with school-timezone instants,
  weekly recurrence, class and teacher conflict checks under timetable locks, optimistic
  versioning, reschedule and cancel, audit log and durable outbox jobs. Day/Week/Month/List
  calendar, teacher schedule/edit/cancel dialogs, read-only student/parent views, dashboard
  "Next classes". 14 integration, 5 time unit, 8 component and 3 browser tests (incl. axe).

- **Phase 06 — Attendance**: `attendance` collection with separate unique daily (student/date/class)
  and session (student/session) records, `holidays` collection, configurable formula, register
  read/save with versioned corrections, audit before/after values and reason, absence and
  low-attendance outbox jobs, student/parent and class summaries. Teacher daily/session register
  with "Mark everyone present", class summary, student/parent calendar with month/year filter.
  14 integration, 5 formula unit, 6 component and 3 browser tests (incl. axe).

- **Phase 07 — Homework**: `homeworks` (assignment, due date/time, optional session link, soft
  removal) and `homeworkProgress` (unique homework + student). Teacher set/edit/remove with
  versioning, audit and outbox jobs for Google Tasks sync; student mark done/reopen with versioned
  progress; derived overdue and late completion; parent read-only; completion counts; dashboard
  "homework to do". 13 integration, 5 component and 3 browser tests (incl. axe).

- **Phase 08 — Marks & Results**: `assessments` (with a frozen published snapshot) and `marks`
  (unique assessment + student; absent, zero and not entered kept distinct). Teacher create/edit,
  bounded draft marks entry, explicit publish (all students entered), corrections hidden until
  republished, delete never-published drafts, audit of every change, `results.published` /
  `results.corrected` outbox jobs. Families see published snapshots only: weighted subject and
  overall totals, configurable grades and pass rules, trend chart, printable report card.
  4 unit, 11 integration, 6 component and 3 browser tests (incl. axe).

- **Phase 09 (part) — Gmail SMTP email and teacher messages**: Nodemailer over free
  personal Gmail (App Password, port 465). Outbox worker turns `session.*`, `homework.*`,
  `attendance.*`, `results.*` and `message.announcement` jobs into per-recipient
  `emailDeliveries` with idempotency keys; scheduled session and homework reminders; rolling
  24-hour quota in `emailQuota` (default 400, 20 reserved for password reset); retries with
  exponential backoff; sender pause on Gmail rate limits or rejected login (`mailerState`);
  responsive branded templates with plain-text twin and escaping; per-topic preferences in
  Profile; password reset through the same service (body never stored); `announcements` with
  teacher compose, preview and send; `npm run email:test` and `npm run email:worker`.
  12 unit, 18 integration and 5 component tests. Not yet verified with a real Gmail send.

- **Phase 09 (part) — In-app notification bell**: `notifications` collection fed by the same
  outbox events and idempotency keys as email; unread badge in the top bar; inbox with
  All/Unread, open-to-read with deep links and Mark all as read; `inAppUpdates` switch in Profile;
  works without SMTP. 1 integration, 3 component and 3 browser tests (incl. axe).

- **Phase 09 (part) — Google Calendar and Tasks**: OAuth (PKCE, state bound to user, session
  and browser), encrypted tokens with refresh/rotation and reconnect, one event per person per
  class in a dedicated calendar, one task per student per homework in a dedicated list,
  two-way completion by polling with a deterministic tie-break, remote-deletion handling,
  retries, uncertain-create reconciliation, Resync and Disconnect; Profile section;
  `npm run google:check`. 8 unit, 18 integration, 4 component and 4 browser tests.
  Real-account sign-in test pending.

- **Phase 10 — AI assistant**: Gemini and NVIDIA Nemotron adapters (server-only keys, configurable
  models), authorized minimized retrieval through existing services, fenced untrusted records,
  cited sources, student questions and summaries, teacher class summaries, Improve with AI
  (suggestion only, explicit Send), timeouts, per-person daily quota, explicit fallback, usage audit.
  10 unit, 10 integration, 4 component and 3 browser tests. Passed a real Gemini smoke test on
  30 November 2026 (`gemini-3.5-flash`, `GEMINI_THINKING_LEVEL=minimal`); NVIDIA skipped by owner decision.

## Pending

- Phase 09 — remaining: real-account Google sign-in smoke test
- Phase 11 — Animations & Skeleton Loaders
- Phase 12 — QA & Deployment
