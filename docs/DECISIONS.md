# Decisions

## Clean job-portal look (30 November)

- At the owner's request the interface moved from navy gradients and glass to a clean, job-portal style: light grey page (`#f4f5f8`), flat white cards with thin borders, one bright blue for actions (`#2457e6`; dark mode `#7ea2ff`), dark navy text, pill-shaped buttons, a soft blue active menu item with a side bar, and a white hero card with a blue edge. The logo's orange stays for small accents. All colour pairs were checked for WCAG AA before use.
- Fixed during the change: the global `box-sizing: border-box` rule sat in the `components` layer above MUI and collapsed every text field (since the Tailwind refresh). It now lives in the lowest `base` layer. Native selects keep their label raised so an empty-value option ("Everyone") isn't drawn under it. A browser test now checks text field height.

## Admin role (30 November)

- At the owner's request, a fourth role, `admin`, manages accounts: list and search people, create teachers (class and subjects), students (class) and parents (linked children), and reset passwords for those three roles. A reset is either a one-time password shown once to the admin, which ends every session, or the normal emailed reset link.
- Admins have no access to school records. `authenticate()` defaults to school roles, so every existing route answers `403` to an admin; only `/auth/*` and `/profile` accept any role, and `/admin/*` accepts admins only. Admin passwords can't be reset from the page, and admins can't create admins: the first admin comes from `npm run accounts:add -- --role admin`.
- Account creation reuses `utils/addAccount.js` (one transaction). Every admin change is audited (`admin.account_created`, `admin.password_reset`).

## Brevo email provider (30 November)

- The hosted API (Render free plan) could not reach Gmail SMTP (`ETIMEDOUT`) while the same settings worked from a PC, so email can now go through Brevo's HTTPS API (`EMAIL_PROVIDER=brevo`). Gmail SMTP stays the default.
- `adapters/brevo.js` copies the Nodemailer transport's `sendMail`/`verify`/`close` interface and throws Nodemailer-shaped errors, so the queue, retries, pausing and quotas are unchanged. 401/403 or a rejected sender pause sending (settings problem); 402 and 429 count as rate limits; 5xx and network failures are retried; other 4xx fail that email.
- Brevo's API can't embed the logo as a cid attachment, so Brevo emails link `APP_BASE_URL/email-logo.png` (served from `client/public`). `SMTP_ENABLED` stays the single on/off switch for either provider.

## Visual refresh (30 November)

- New brand look ahead of Phase 12: transparent logo and emblem artwork in WebP with light and dark variants, Plus Jakarta Sans (bundled locally, replacing DM Sans), and a split-screen sign-in and password layout (`AuthLayout`) with a navy brand panel on wide screens.
- Tailwind CSS 4 is added for layout utilities alongside MUI. Cascade layers are ordered `theme, base, mui, components, utilities`, so Tailwind utilities override MUI and `base.css` component classes sit above MUI defaults.
- Toggle buttons use the muted text token and do not fade colour or background, so contrast never passes through a failing in-between state. Subject codes use `--brand-strong` for headroom during entrance motion.
- On phones (430px and narrower) the "Layout preview" chip is visually hidden in the top bar but stays readable by screen readers, because the wider typeface no longer fits the chip, Sign in and the bell beside the role name.
- Browser accessibility scans wait for finite animations to finish (`e2e/settle.js`), because the longer entrance motion (420ms with stagger) otherwise showed text mid-fade.

## Phase 10 (AI assistant)

- Two adapters over plain HTTPS (`fetch`, no SDK): Gemini `generateContent` with the key in the `x-goog-api-key` header (never the URL), and NVIDIA's OpenAI-compatible `/chat/completions` with a Bearer key. Model IDs come from `.env` (no built-in defaults, because model names change). `<think>` blocks from reasoning models are removed.
- Retrieval goes only through the existing services (`listHomework`, `listSessions`, `listAnnouncements`, `classSummary`, `authorizedAssignment`), so the AI sees exactly what the person could open in the app. Students: own homework (with their status), the next 14 days of classes and the last 30 days of teacher messages. Teachers: one own class–subject, with homework completion as counts and attendance as class totals. No names, emails or IDs are sent, and long texts are clipped.
- Records go to the model as JSON inside `<school_records>`, with `<` escaped so text can't close the fence. The system prompt says records are data, not instructions. The model has no tools.
- Answers cite refs (H homework, S class, M message, A attendance). Unknown refs are removed and known ones become source links. Temperature 0.2.
- Improve with AI returns a suggestion only. No announcement or outbox job is created; the teacher picks the wording and still sends through the normal preview and Send.
- Quota is per person per school day in `aiUsage` (atomic conditional upsert). Failed calls are given back. Timeouts use `AbortSignal.timeout`.
- Fallback is explicit: errors return `alternatives` and the UI offers "Try <other model>"; the server never silently switches provider.
- Only usage is audited (`ai.chat` / `ai.summarize` / `ai.rewrite` with the provider); prompts and answers are not stored.
- Parents get no assistant (403), matching the confirmed initial navigation.

## Test infrastructure (29 November)

- `scripts/replica.js` now deletes a throwaway replica's `%TEMP%\mongo-mem-*` folder after stopping it, retrying for up to about 15 seconds. On Windows the library's own clean-up often ran while mongod still held the files, and 68 leftover folders (about 13.7 GB) had filled the disk. Persistent replicas (`db:dev`) are never touched. Playwright force-kills its test server on Windows, so one folder per browser run can remain; README shows how to remove them.
- Browser tests force `SMTP_ENABLED=false`, a fake Google client and empty AI keys, whatever the developer's `.env` holds.

## Phase 09 (Google Calendar and Tasks)

- Official per-API client libraries (`google-auth-library`, `@googleapis/calendar`, `@googleapis/tasks`) instead of the full `googleapis` bundle: same project and API, a fraction of the size.
- Scopes: `calendar.app.created` (only calendars this app creates) for students and parents, `tasks` for students, plus `openid email` to show which Google account is linked. Parents are never asked for Tasks.
- OAuth: authorization code with PKCE. The state is random, stored hashed, single use and valid for 10 minutes, and is bound to the user, their sign-in session and an HttpOnly SameSite=Lax browser cookie. Lax is needed because school cookies are SameSite=Strict and are not sent on the redirect back from Google. The callback path comes from `GOOGLE_REDIRECT_URI`.
- Refresh and access tokens are AES-256-GCM encrypted with `TOKEN_ENCRYPTION_KEY`, which is generated into `.env` on first start only when empty. Refreshed or rotated tokens are saved encrypted. A changed key, `invalid_grant`, 401 or a missing scope marks the connection `reconnect_required` and posts one bell notification a day. Nothing is lost while waiting.
- Sync is desired-state: each outbox job marks `externalMappings` rows (unique user + kind + record) `pending`, and the worker writes the record's current state. A hash of the last write skips unchanged records without an API call.
- Events use a fixed ID (`osa` + session id), so a retried create gets 409 and becomes an update. Cancelled classes stay as "Cancelled: …" with no reminders. Reminders follow each person's own Google settings. If the calendar is deleted in Google, a new one is made and refilled.
- Tasks: one per student per homework. The due date only (Google Tasks has no time); the exact time is in the notes. A create whose response was lost (`uncertain`) is looked up by its `Ref: osa-<homeworkId>` line before creating again.
- Two-way completion: polling every `GOOGLE_TASKS_POLL_MINUTES` with `updatedMin` (2-minute overlap), all pages, completed, hidden and deleted. The later change wins; on a tie the school record wins. Google-made changes go through the normal progress service (version check, audit `source:google`) and aren't pushed back. Title, notes and date edits in Google are put back. A task deleted in Google stays deleted (homework untouched) until Resync. Teacher removal deletes the task.
- Disconnect deletes the app's own calendar and task list, then revokes the grant. Reconnecting the same Google account keeps the calendar and list, so nothing is duplicated.
- Calendar invitations for people who haven't connected are not sent (the master prompt makes them optional), so no one ever gets both a copy and an invite.

## Phase 09 (email)

- Free personal Gmail over SMTP (Nodemailer, port 465, App Password). No paid provider, Workspace or extra accounts. Email is off unless `SMTP_ENABLED=true`; missing settings never stop the API.
- The existing outbox is the source of events. The worker leases jobs, turns each into one `emailDeliveries` row per recipient (idempotency key = job key + user), and marks the job `done`, or `superseded` when a newer version of the record has its own job. Content comes from the record's current state at that point.
- Each recipient gets their own message (no shared To/BCC), so addresses never leak and quota counts recipients.
- `accepted` is the strongest state: Gmail SMTP acceptance is not inbox delivery, so there is no "delivered" state.
- Rolling 24-hour application limit (default 400) is counted from `emailQuota` rows inside a transaction that bumps a lock document, so parallel workers can't overshoot. 20 are reserved for password reset.
- Auth failures and Gmail rate limits pause the whole sender (`mailerState`) and keep emails queued; network and 4xx errors retry with exponential backoff; other 5xx fail permanently.
- Emails carry no marks and no other family's data. Results emails only say results are ready. Absence emails name only the child.
- Weekly series send one email. Reminders skip records changed within the reminder window (families were just told). Topic-only session edits don't email; reschedules do.
- Password-reset email is sent immediately through the same service; its delivery row stores no body, so the reset link never sits in the database.
- Reserved demo domains (`.invalid`, `.test`, `example.com`…) are skipped, so the seeded school can never spend Gmail quota.
- The bell reuses the email pipeline: each event produces an in-app entry in `notifications` with the same idempotency key as its email, so it appears once per person. In-app entries ignore email topic choices and SMTP state, and respect `inAppUpdates`. Links are app paths only (`/workspace/<section>`). Kept for 180 days.
- The bell badge only renders when there are unread notifications, and the button's label includes the count, so the visible number is always part of its accessible name.
- Browser tests force `SMTP_ENABLED=false`, whatever the developer's `.env` holds.
- Announcements are class-level (one class and subject, audience students/parents/both). Only those marked important are emailed.

## Phase 08

- Two collections: `assessments` and `marks` (unique assessment + student). A marks row is the teacher's draft; no row means "not entered". Absent (`absent: true`, no score), zero (`score: 0`) and not entered are distinct everywhere, including totals.
- Publishing copies the assessment details and every student's mark into `assessments.published` (a snapshot with its own version). Students and parents are served only from that snapshot — their query loads only `subjectCode` and `published`, so draft fields are never read. Draft edits after publishing set `unpublishedChanges` and stay hidden until the teacher publishes again. A republish audits exactly what changed (fields and per-student before/after) and queues `results.corrected`; the first publish queues `results.published` (delivery in Phase 09).
- Publishing requires a mark or Absent for every student on the roster (`422 marks_incomplete` with the count). There is no unpublish; corrections are republished. Only never-published assessments can be deleted.
- Scores must be between 0 and the maximum, with at most two decimals. Maximum marks are whole numbers from 1 to 1000; pass marks can't exceed the maximum, and the maximum can't drop below an entered score. Class and subject can't change after creation.
- Results arithmetic: assessment % = score ÷ maximum; subject and overall % = Σ earned ÷ Σ maximum (weighted by maximum marks, so a 100-mark exam counts five times a 20-mark test), rounded to one decimal for display only. Absent assessments are left out by default (`RESULT_ABSENT_POLICY=exclude`) or counted as zero (`zero`). Pass: subject/overall % ≥ `RESULT_PASS_PERCENT` (demo 33); assessment: score ≥ its pass marks. Grade: first `GRADE_SCALE` band at or below the percentage. These are demo defaults, not an official school policy, and are explained to families in plain language on the page and report card.
- The report card is a printable page of published results; "Print or save as PDF" uses the browser's print dialog, and print styles show only the card. It's scoped like results (own record or verified child); teachers get 403.
- The trend chart is a single series (each published assessment's percentage, in date order) with a labelled pass-mark line, 2px line and 8px ringed markers, a crosshair tooltip on hover and arrow-key reading on focus. Its colours were checked with the dataviz palette validator against each theme's paper surface: the light theme's brand blue passes, the dark theme's `#9fc5ff` failed (too light, too little chroma) so the chart uses `#4f97f2` in dark mode. The subject tables are the chart's table view.
- Marks entry is assessment-level versioned: saving marks or details bumps the version, and stale saves return `409 version_conflict`.

## Phase 07

- Homework is two collections: `homeworks` (what the teacher set) and `homeworkProgress` (one row per student, unique on homework + student). A student's change updates only their row, so it can never affect another student. Progress rows are created for the class roster when homework is set; a student who joins later has no row and is treated as "to do" until they act, when their row is created.
- Due: `dueAt` is the due time in the school timezone, or the end of the due date when no time is given. "Overdue" is not stored: it's unfinished work after `dueAt`. Completing late is allowed and flagged `completedLate`. Homework can't be set or moved to a due time that has passed.
- Only a teacher assigned to the class and subject can set, edit or remove its homework. Class and subject can't change after it's set. A linked class must be a non-cancelled session of the same class and subject.
- Removing homework is a soft delete (`status: removed`): students and parents stop seeing it, edits and progress changes are refused, and progress rows stay for the record and for Google Tasks clean-up.
- Edits and progress changes are versioned (`version_conflict` / `progress_conflict` on stale or simultaneous changes). Teacher changes and student completions are audited.
- Outbox jobs `homework.created`, `homework.updated`, `homework.removed` and `homework.progress` are written in the same transaction for the Phase 09 Google Tasks sync. Exact due times stay in the app, because Google Tasks only stores dates.
- Lists show homework due in the last 180 days onward (teachers: up to 200 items). Homework data stays in component state, like attendance.
- The sign-in rate limit (20 per 15 minutes per address) is now the `LOGIN_RATE_LIMIT` setting. The browser-test server raises it to 500 because the suite signs in about 27 times from one address; a test confirms the limit still blocks.
- Integration test files now run two at a time (`--test-concurrency=2`), because starting six temporary replica sets at once occasionally missed MongoDB's 10-second startup window.

## Phase 06

- Daily register rows and per-session rows live in one `attendance` collection, separated by `kind` with two partial unique indexes: daily (student, date, class) and session (student, session). The daily percentage uses daily rows only; session rows are reported per subject. Nothing is counted twice.
- Percentage formula (demo defaults, configurable in `.env`): attended = Present (+ Late when `ATTENDANCE_LATE_COUNTS_PRESENT=true`); counted = Present + Late + Absent (+ Leave when `ATTENDANCE_LEAVE_POLICY=absent`); percentage = attended ÷ counted × 100, rounded to one decimal, or none when nothing is counted. The same sentence is shown to students and parents.
- Holidays are stored in a `holidays` collection (four synthetic 2026–27 dates are seeded; there is no admin role to edit them, so the school supplies its calendar through the seed or a database change). Attendance can't be taken on a holiday, and any mark on a holiday date is ignored in summaries. Days without a mark are never counted, so weekends need no special rule.
- Any teacher assigned to a class (in any subject) keeps its daily register. Session attendance is taken by a teacher assigned to that session's class and subject, only once the session has started and if it wasn't cancelled. Daily registers can't be taken for future dates. Students and parents are read-only.
- Each save sends the version of every row it changes. Stale versions, or two teachers saving the same new row at once, return `409 attendance_conflict`. Saves of a register are serialised with a lock document. Saving unchanged values writes nothing.
- Every save that changes something writes one audit entry: `attendance.mark` for new marks, `attendance.correct` when any saved status changes, with `changes` (student, from, to) and the optional reason.
- When `ATTENDANCE_NOTIFY=true`, daily absences queue `attendance.absent` (one per record version), and a student whose monthly percentage falls below `ATTENDANCE_LOW_THRESHOLD` after at least `ATTENDANCE_LOW_MIN_DAYS` counted days queues one `attendance.low` per month. Session marks don't raise notices. Delivery is Phase 09.
- Register, summary and calendar data stay in component state rather than Redux: they are page-local and not shared across pages.

## Phase 05

- Sessions store a local date key and `HH:mm` start/finish in the school timezone, plus UTC `startsAt`/`endsAt` instants computed with `Intl` (no date library). Local times that don't exist (daylight-saving gaps) are rejected. Asia/Kolkata has no DST, but the code doesn't assume that.
- Only `scheduled` and `cancelled` are stored. `ongoing` and `completed` come from the clock at read time, so no background job is needed to move statuses along.
- A class section can't have two overlapping lessons (any subject), and a teacher can't be double-booked across classes. Touching slots (one ends at 10:00, the next starts at 10:00) are allowed. Checks run in a transaction that first bumps a per-class and per-teacher `scheduleLocks` document, so two concurrent bookings of the same slot conflict and exactly one wins.
- Weekly repeats create up to 13 occurrences in one transaction. If any week clashes, none are created and the response lists the clashing dates. Occurrences share a `recurrenceId` but are edited and cancelled one at a time.
- Edits and cancellations send the version the client last saw. A stale version returns `409 version_conflict` instead of silently overwriting another tab or teacher.
- Cancelled sessions are kept and shown, labelled Cancelled with the reason. There is no hard delete, because attendance and homework will link to sessions in later phases. A started class can still have its topic and notes corrected, but not its time. A finished or cancelled class is locked.
- Any teacher currently assigned to the class and subject may manage its sessions. Students see their class's sessions. Parents see their verified children's classes and may narrow to one child with `studentId`. Sessions outside scope return 404.
- Every create, update and cancel writes an `outboxJobs` document (`session.created`/`updated`/`cancelled`, unique `operationKey` = type:id:version) and an audit entry in the same transaction. Delivery to in-app notifications, email and Google Calendar is Phase 09.
- Status chips colour only the border. The label uses body text colour so it meets WCAG AA contrast in both themes. The month grid is a list of days with spoken labels rather than an ARIA table.

## Phase 04

- Dashboards are built only from records that exist now: assignments, enrollments, verified parent links and the subject catalogue. Session, homework, attendance and results figures join the dashboard in their own phases, so the overview shows no placeholder numbers.
- Students and parents see each assigned teacher's name (never the email), so they know who teaches each subject. A subject without an assigned teacher reads "Teacher not assigned yet" instead of being hidden.
- The parent's selected child lives in the Redux `dashboard` slice (`selectedChildId`), so later pages can reuse the same choice. It resets on logout and only accepts IDs from the authorized dashboard response. The server still checks every child ID.
- The browser suite seeds the synthetic demo school into its throwaway replica set with a random per-run password (`E2E_SEED_PASSWORD`), so signed-in journeys can be tested.

## Phase 02

- Until school sign-in is implemented, `/preview/:role/:section` presents data-free layouts. Choosing a preview changes the navigation and copy only. Menus come from one role-aware catalogue shared by the sidebar, bottom bar and More sheet. Preview pages make no academic API requests.
- The approved school logo sits on white in both themes. A planner date card uses the logo’s navy and orange, paired with locally hosted DM Sans. The calendar uses the configured school timezone, with Monday as the first day of the week for this demo.
- Display preferences initially follow the device. My Profile can persist a light or dark override in browser storage. If storage is unavailable, the change applies for the visit and the feedback explains this.
- The private local environment contains independently generated JWT secrets, a base64-encoded 32-byte encryption key and a random demo seed password. Provider credentials remain empty. The frontend receives only the school timezone from the server environment at build time.

## Phase 01

- The initial workspace contained the two project documents and approved logo. The master prompt's twelve review gates govern delivery. The original inputs stay in place and the client uses a byte-for-byte copy of the logo.
- Use a single npm workspace and root lockfile for the JavaScript client and API. Supported development runtimes are Node 24 and 26 LTS.
- Model the school in MongoDB with unique normalized emails, subject codes, year/grade/section tuples and one profile per user per role collection. Teachers reference class/subject pairs. Parent links reference student profiles. Phase 01 creates only the collections it uses.
- Demo values are academic year 2026–27, Grade 8, sections A and B. They are seed data in `server/src/seeds/school.js`; grade, section and academic year remain data fields. The school timezone defaults to Asia/Kolkata and is configurable in the environment. School grading and attendance policies await their corresponding phases.
- Use a writable replica set for readiness and transactional seeding. Primary checks return only an availability label. Identifiable school records have no public route.
- Use a single local seed password supplied by the developer. The seed hashes it with bcrypt, using cost 12 by default. Reruns preserve existing password hashes. Seed and provider configuration are server-side.
- The Phase 01 screen is a local connection check. Following Anthropic's frontend-design guidance, the approved school mark anchors a white panel beside left-aligned navy status content. The layout stacks on narrow screens. DM Sans is bundled locally, and status text accompanies the indicator. Palette: navy `#132c59`, blue `#095aba`, white `#ffffff`, page blue `#edf3f9`, focus orange `#ffab57`. Full role navigation and theme preferences belong to Phase 02. [Anthropic frontend-design skill](https://github.com/anthropics/skills/tree/main/skills/frontend-design)
