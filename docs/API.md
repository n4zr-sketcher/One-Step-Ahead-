# API contracts

Phase 01 exposes two public read-only probes under `/api/v1`. Neither endpoint takes parameters or needs a session. Responses are JSON with `Cache-Control: no-store`. No school record, database name, connection string or credential appears in the payload.

| Method and path      | Result                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/api/v1/health` | 200 `{"status":"ok"}` while Express can serve requests.                                                                                                                                         |
| GET `/api/v1/ready`  | 200 `{"status":"ready"}` after a current database command confirms a writable replica-set primary. 503 `{"status":"unavailable"}` if disconnected, read-only, standalone, or the command fails. |
| Unknown route        | 404 `{"error":"not_found"}`.                                                                                                                                                                    |

The API connects before it begins listening. A failed initial connection exits with a redacted error. After startup, readiness reflects changes in database availability. Credentials-enabled browser CORS allows the configured client origin. Vite proxies `/api` to Express during development.

## Phase 03 authentication and profile

All auth and profile endpoints require `Content-Type: application/json`, the configured `Origin` header and `X-School-Request: 1` for state-changing requests. Cookies are `HttpOnly`, `Secure` in production, `SameSite=Strict`. No query parameters are accepted.

| Method | Path                                 | Auth                           | Description                                                                                                      |
| ------ | ------------------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/auth/login`                 | None                           | Email/password login. Returns `{user}` and sets `osa_access` and `osa_refresh` cookies. Rate limited (20/15min). |
| POST   | `/api/v1/auth/refresh`               | Refresh cookie                 | Rotates tokens. Returns `{user}`. Detects replay and revokes entire session family. Rate limited (120/15min).    |
| POST   | `/api/v1/auth/logout`                | Any cookie                     | Revokes session, clears cookies. Returns 204.                                                                    |
| GET    | `/api/v1/auth/me`                    | Access cookie                  | Returns `{user}` for the current session.                                                                        |
| POST   | `/api/v1/auth/forgot-password`       | None                           | Accepts `{email}`. Returns 202. Sends reset link if SMTP configured. Rate limited (10/15min).                    |
| POST   | `/api/v1/auth/reset-password`        | None                           | Accepts `{token, password}`. Resets password, revokes all sessions. Returns 204. Rate limited.                   |
| GET    | `/api/v1/profile`                    | Access cookie                  | Returns role-scoped profile with assignments (teacher), enrollment (student), or children (parent).              |
| PATCH  | `/api/v1/profile`                    | Access cookie                  | Updates `{name?, emailUpdates?, inAppUpdates?}`. Returns updated profile.                                        |
| GET    | `/api/v1/children`                   | Access cookie (parent)         | Returns `{children}` with student name, class and enrollment.                                                    |
| GET    | `/api/v1/students/:id`               | Access cookie (student/parent) | Returns student record. Parent can only access linked children.                                                  |
| GET    | `/api/v1/classes/:id/subjects/:code` | Access cookie (teacher)        | Returns authorized teacher assignment.                                                                           |

User object: `{id, name, email, role}`. Never returns `passwordHash`.

Error responses: `401 {error:"unauthenticated"}`, `403 {error:"forbidden"|"request_not_allowed"}`, `404 {error:"not_found"}`, `422 {error:"invalid_input"}`, `429 {error:"too_many_requests"}`, `503 {error:"reset_delivery_unavailable"}`.

All auth and profile endpoints require `Content-Type: application/json`, the configured `Origin` header and `X-School-Request: 1` for state-changing requests. Cookies are `HttpOnly`, `Secure` in production, `SameSite=Strict`. No query parameters are accepted.

| Method | Path                                 | Auth                           | Description                                                                                                      |
| ------ | ------------------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/auth/login`                 | None                           | Email/password login. Returns `{user}` and sets `osa_access` and `osa_refresh` cookies. Rate limited (20/15min). |
| POST   | `/api/v1/auth/refresh`               | Refresh cookie                 | Rotates tokens. Returns `{user}`. Detects replay and revokes entire session family. Rate limited (120/15min).    |
| POST   | `/api/v1/auth/logout`                | Any cookie                     | Revokes session, clears cookies. Returns 204.                                                                    |
| GET    | `/api/v1/auth/me`                    | Access cookie                  | Returns `{user}` for the current session.                                                                        |
| POST   | `/api/v1/auth/forgot-password`       | None                           | Accepts `{email}`. Returns 202. Sends reset link if SMTP configured. Rate limited (10/15min).                    |
| POST   | `/api/v1/auth/reset-password`        | None                           | Accepts `{token, password}`. Resets password, revokes all sessions. Returns 204. Rate limited.                   |
| GET    | `/api/v1/profile`                    | Access cookie                  | Returns role-scoped profile with assignments (teacher), enrollment (student), or children (parent).              |
| PATCH  | `/api/v1/profile`                    | Access cookie                  | Updates `{name?, emailUpdates?, inAppUpdates?}`. Returns updated profile.                                        |
| GET    | `/api/v1/children`                   | Access cookie (parent)         | Returns `{children}` with student name, class and enrollment.                                                    |
| GET    | `/api/v1/students/:id`               | Access cookie (student/parent) | Returns student record. Parent can only access linked children.                                                  |
| GET    | `/api/v1/classes/:id/subjects/:code` | Access cookie (teacher)        | Returns authorized teacher assignment.                                                                           |

User object: `{id, name, email, role}`. Never returns `passwordHash`.

Error responses: `401 {error:"unauthenticated"}`, `403 {error:"forbidden"|"request_not_allowed"}`, `404 {error:"not_found"}`, `422 {error:"invalid_input"}`, `429 {error:"too_many_requests"}`, `503 {error:"reset_delivery_unavailable"}`.

Phase 02 uses browser routes for the role previews. `/preview/teacher/overview`, `/preview/student/overview` and `/preview/parent/overview` open the corresponding layouts. The root chooser uses the existing readiness API. Appearance preferences are local to the browser.

Phase 03 adds `/login`, `/forgot-password` and `/reset-password` browser routes, plus `/workspace/:section` for authenticated role navigation.

## Phase 04 dashboards and subjects

Both endpoints need the access cookie and reject query parameters (422).

| Method | Path                | Auth                     | Description                                                                                           |
| ------ | ------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/subjects`  | Access cookie (any role) | Returns `{subjects:[{code,name}]}`: the five catalogue subjects in the order MAT, SCI, SST, ENG, TAM. |
| GET    | `/api/v1/dashboard` | Access cookie (any role) | Returns `{dashboard}` scoped to the signed-in role (shapes below).                                    |

- Teacher: `{role:"teacher", classes:[{id, grade, section, academicYear, studentCount, subjects:[{code,name}]}], totals:{classes, subjects, assignments, students}}`. Only assigned classes and subjects. `studentCount` counts active students only. No student names are returned.
- Student: `{role:"student", student:{id, name, schoolClass, subjects:[{code, name, teacher}]} | null}`. `teacher` is the assigned teacher's name, or `null` when no teacher is assigned.
- Parent: `{role:"parent", children:[{id, name, schoolClass, subjects:[{code, name, teacher}]}]}`. Verified linked children only.

Dashboard responses never include email addresses or credential fields. Sessions, homework, attendance and results join the dashboard in their own phases.

## Phase 05 classes and sessions

| Method | Path                                                          | Auth                           | Description                                                                                                                                                                                                               |
| ------ | ------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/sessions?from=YYYY-MM-DD&to=YYYY-MM-DD[&studentId=]` | Access cookie (any role)       | Sessions in scope whose local date is in the range (at most 62 days). `studentId` is parent-only and must be a verified child. Other query parameters return 422. Returns `{sessions}` sorted by start.                   |
| GET    | `/api/v1/sessions/:id`                                        | Access cookie (any role)       | One session in scope, else 404. Returns `{session}`.                                                                                                                                                                      |
| POST   | `/api/v1/sessions`                                            | Access cookie (teacher) + CSRF | Body `{classId, subjectCode, date, startTime, endTime, topic, description?, repeatWeeks? (0–12)}`. The teacher must be assigned to the class and subject (else 404). Returns `201 {sessions}`, one per weekly occurrence. |
| PATCH  | `/api/v1/sessions/:id`                                        | Access cookie (teacher) + CSRF | Body `{version, topic?, description?, date?, startTime?, endTime?}`. Returns `{session}`.                                                                                                                                 |
| POST   | `/api/v1/sessions/:id/cancel`                                 | Access cookie (teacher) + CSRF | Body `{version, reason?}`. Returns `{session}` with status `cancelled`.                                                                                                                                                   |

Session object: `{id, schoolClass:{id, grade, section, academicYear}, subjectCode, subjectName, teacher, topic, description, date, startTime, endTime, startsAt, endsAt, status, cancelReason?, recurring, version}`. `date`, `startTime` and `endTime` are in the school timezone. `startsAt` and `endsAt` are UTC ISO instants. `status` is `scheduled`, `ongoing`, `completed` or `cancelled`.

| Status | `error`                                                                     | When                                                                                      |
| ------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 401    | `unauthenticated`                                                           | No or invalid access cookie                                                               |
| 403    | `forbidden` / `request_not_allowed`                                         | Student or parent writing / failed CSRF check                                             |
| 404    | `not_found`                                                                 | Session, class/subject assignment or child outside scope                                  |
| 409    | `session_conflict` (with `dates`)                                           | Overlaps a class or teacher booking                                                       |
| 409    | `version_conflict`                                                          | `version` is stale                                                                        |
| 409    | `session_started` / `session_ended` / `session_cancelled`                   | Time change or cancel after the start; any edit after the end or after cancelling         |
| 422    | `invalid_input`                                                             | Schema failure, unknown subject, bad ObjectId or date, extra fields                       |
| 422    | `invalid_time_range` / `invalid_time` / `session_in_past` / `invalid_range` | Finish not after start / local time doesn't exist / start already passed / bad list range |

The dashboard now includes `upcomingSessions` (the next five scheduled classes that haven't ended): at the top level for teachers, on `student` for students and on each child for parents.

## Phase 06 attendance

| Method | Path                                                  | Auth                                                                | Description                                                                                                                                                                                                                       |
| ------ | ----------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/attendance/roster?classId=&date=`            | Access cookie (teacher assigned to the class)                       | Daily register. Returns `{roster}`.                                                                                                                                                                                               |
| GET    | `/api/v1/attendance/roster?sessionId=`                | Access cookie (teacher assigned to the session's class and subject) | Session register. Returns `{roster}`.                                                                                                                                                                                             |
| PUT    | `/api/v1/attendance/roster`                           | Same as above + CSRF                                                | Body: the same target (`classId`+`date` or `sessionId`) plus `entries:[{studentId, status, version}]` (1–200) and optional `reason`. `version` is the row's current version, or 0 for a new mark. Returns the updated `{roster}`. |
| GET    | `/api/v1/attendance/summary?from=&to=[&studentId=]`   | Access cookie (student: self; parent: a verified child)             | Daily totals and percentage, marked days, holidays and per-subject session totals for the range (at most 366 days). Returns `{summary}`.                                                                                          |
| GET    | `/api/v1/attendance/class-summary?classId=&from=&to=` | Access cookie (teacher assigned to the class)                       | Per-student daily totals and percentage. Returns `{summary}`.                                                                                                                                                                     |

Roster: `{kind, date, schoolClass, session?, holiday, editable, closedReason?, students:[{id, name, status|null, version}], counts}`. Statuses: `present`, `absent`, `late`, `leave`.

Summary: `{student, policy:{lateCountsAsPresent, leave, lowThreshold, lowMinDays}, from, to, days:[{date, status}], holidays:[{date, name}], daily:{present, late, absent, leave, marked, attended, counted, percentage, low}, sessions:[{code, name, …totals}]}`. Class summary: `{schoolClass, policy, from, to, markedDays, holidays, students:[{id, name, …totals, low}]}`.

| Status | `error`                                           | When                                                                                                     |
| ------ | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 403    | `forbidden` / `request_not_allowed`               | Wrong role / failed CSRF check                                                                           |
| 404    | `not_found`                                       | Class, session or child outside scope                                                                    |
| 409    | `attendance_conflict`                             | A row's `version` is stale, or another save created it first                                             |
| 409    | `session_cancelled`                               | Session register for a cancelled session                                                                 |
| 422    | `holiday` / `future_date` / `session_not_started` | Marking on a holiday, a future day, or before the session starts                                         |
| 422    | `unknown_student`                                 | A student isn't in the class                                                                             |
| 422    | `invalid_input` / `invalid_range`                 | Schema failure, duplicate students, bad target, extra query parameters / range reversed or over 366 days |

## Phase 07 homework

| Method | Path                                                                      | Auth           | Description                                                                                                                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/homework[?status=all\|pending\|overdue\|completed][&studentId=]` | Access cookie  | Teacher: homework set for their classes and subjects with `counts:{students, completed, pending, overdue}` (no query allowed). Student: own class's homework with own `progress`. Parent: a verified child's (`studentId`, default first child). Returns `{homework}`. |
| GET    | `/api/v1/homework/:id[?studentId=]`                                       | Access cookie  | Teacher: with `students:[{id, name, status, completedAt, completedLate, version}]`. Student/parent: with `progress`. 404 outside scope or when removed.                                                                                                                |
| POST   | `/api/v1/homework`                                                        | Teacher + CSRF | Body `{classId, subjectCode, title, description?, dueDate, dueTime?, sessionId?}`. Returns `201 {homework}` with the class's progress rows.                                                                                                                            |
| PATCH  | `/api/v1/homework/:id`                                                    | Teacher + CSRF | Body `{version, title?, description?, dueDate?, dueTime?\|null, sessionId?\|null}` (`null` clears). Returns `{homework}`.                                                                                                                                              |
| POST   | `/api/v1/homework/:id/remove`                                             | Teacher + CSRF | Body `{version}`. Returns `{id, removed: true}`.                                                                                                                                                                                                                       |
| PUT    | `/api/v1/homework/:id/progress`                                           | Student + CSRF | Body `{status: "completed"\|"pending", version}` (`version` 0 when there's no row yet). Returns `{homework}` with `progress`.                                                                                                                                          |

Homework object: `{id, schoolClass, subjectCode, subjectName, teacher, title, description, dueDate, dueTime|null, dueAt, sessionId|null, version}`. Progress: `{status: "pending"|"overdue"|"completed", completedAt|null, completedLate, version}`.

| Status | `error`                                            | When                                                                                                      |
| ------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 403    | `forbidden` / `request_not_allowed`                | Wrong role (e.g. a parent changing progress) / failed CSRF                                                |
| 404    | `not_found`                                        | Homework, assignment or child outside scope, or removed homework                                          |
| 409    | `version_conflict` / `progress_conflict`           | Stale or simultaneous change                                                                              |
| 409    | `homework_removed`                                 | Editing or removing removed homework                                                                      |
| 422    | `due_in_past` / `invalid_time` / `invalid_session` | Due time passed / time doesn't exist / linked class isn't a scheduled class of the same class and subject |
| 422    | `invalid_input`                                    | Schema failure, unknown subject, bad id, extra fields or query parameters                                 |

The dashboard adds `homeworkDue` (up to five unfinished items, soonest first, including overdue from the last 30 days) on `student` and on each parent's child.

## Phase 08 marks and results

| Method | Path                                          | Auth                                     | Description                                                                                                                              |
| ------ | --------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/assessments[?classId=&subjectCode=]` | Teacher                                  | Own classes and subjects, newest first, with `entered` and `students` counts.                                                            |
| POST   | `/api/v1/assessments`                         | Teacher + CSRF                           | Body `{classId, subjectCode, category, name, date, maxMarks, passMarks}`. Returns `201 {assessment}` (draft, with the roster).           |
| GET    | `/api/v1/assessments/:id`                     | Teacher                                  | `{assessment}` with `students:[{id, name, score, absent, entered}]` and `summary:{students, entered, absent, average, highest, passed}`. |
| PATCH  | `/api/v1/assessments/:id`                     | Teacher + CSRF                           | Body `{version, category?, name?, date?, maxMarks?, passMarks?}`.                                                                        |
| PUT    | `/api/v1/assessments/:id/marks`               | Teacher + CSRF                           | Body `{version, entries:[{studentId, score                                                                                               | null, absent}]}`. `score: null, absent: false` clears back to not entered. |
| POST   | `/api/v1/assessments/:id/publish`             | Teacher + CSRF                           | Body `{version}`. First publish or correction; requires every student entered.                                                           |
| POST   | `/api/v1/assessments/:id/delete`              | Teacher + CSRF                           | Body `{version}`. Never-published drafts only. Returns `{id, deleted: true}`.                                                            |
| GET    | `/api/v1/results[?studentId=]`                | Student (self) / parent (verified child) | Published results only. Returns `{results}`.                                                                                             |
| GET    | `/api/v1/results/report[?studentId=]`         | Student / parent                         | Same data plus `generatedAt`, for the printable report card. Returns `{report}`.                                                         |

Assessment (teacher): `{id, schoolClass, subjectCode, subjectName, category, categoryLabel, name, date, maxMarks, passMarks, version, status: "draft"|"published", unpublishedChanges, published:{version, at}|null}`.

Results: `{student, policy:{passPercent, absent, gradeScale}, subjects:[{code, name, total, assessments:[{id, name, category, categoryLabel, date, maxMarks, passMarks, publishedAt, status: "scored"|"absent"|"not_entered", score, percentage, grade, passed}]}], overall:{earned, maximum, counted, percentage, grade, passed, allSubjectsPassed}, trend:[{id, date, name, subjectCode, percentage}]}`. Totals: `{earned, maximum, counted, percentage, grade, passed}`.

| Status | `error`                                                         | When                                                                                                                       |
| ------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 403    | `forbidden`                                                     | Students/parents on assessment routes; teachers on results routes                                                          |
| 404    | `not_found`                                                     | Assessment, assignment or child outside scope                                                                              |
| 409    | `version_conflict` / `nothing_to_publish` / `already_published` | Stale save / no changes since last publish / deleting a published assessment                                               |
| 422    | `marks_incomplete` (with `missing`)                             | Publishing before every student has a mark or Absent                                                                       |
| 422    | `score_out_of_range` / `invalid_pass_marks` / `unknown_student` | Score above maximum (or maximum below a score) / pass above maximum / student not in class                                 |
| 422    | `invalid_input`                                                 | Schema failure, absent with a score, more than two decimals, unknown category or subject, extra fields or query parameters |

The dashboard adds `recentResults` (latest three published marks) on `student` and on each parent's child.

## Messages and email (Phase 09)

| Method | Path                    | Who                             | Notes                                                                                                                                                                                                            |
| ------ | ----------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/announcements` | Signed in                       | Teachers: their own messages. Students: own class, audience `everyone`/`students`. Parents: linked children's classes, audience `everyone`/`parents`.                                                            |
| POST   | `/api/v1/announcements` | Teacher (own class and subject) | `{classId, subjectCode, title (≤120), body (≤2000), audience?, important?}`. 201 `{announcement, emailDelivery}`. 404 for another teacher's class, 403 for other roles. Important messages are queued for email. |
| GET    | `/api/v1/email/status`  | Teacher                         | `{email: {state, reason, paused, pausedUntil, pauseReason, lastVerifiedAt, lastVerifyResult, quota: {used, limit, securityReserve, windowHours}, deliveries: {status: count}}}`. No addresses.                   |

`GET/PATCH /api/v1/profile` also returns `emailPreferences` (`sessions`, `homework`, `attendance`, `results`, `messages`) and `emailDelivery` (`ready`, `disabled` or `unavailable`). PATCH accepts a partial `emailPreferences` object; unknown keys return 422.

### Notifications (the bell)

| Method | Path                                         | Who       | Notes                                                                                                                                                      |
| ------ | -------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/notifications[?status=all\|unread]` | Signed in | Own notifications, newest 50: `{notifications: [{id, category, title, body, link, read, createdAt}], unread}`. Other query values return 422.              |
| POST   | `/api/v1/notifications/:id/read`             | Signed in | Marks one of your own notifications read (repeat calls are harmless). Someone else's id returns 404; a malformed id 422. Returns `{notification, unread}`. |
| POST   | `/api/v1/notifications/read-all`             | Signed in | Marks all your notifications read. Returns `{unread: 0}`.                                                                                                  |

`PATCH /api/v1/profile` with `{inAppUpdates: false}` stops new bell entries. Both POST routes need the CSRF headers and allow 120 requests a minute.

## Google Calendar and Tasks (Phase 09)

Students and parents only (teachers get 403). When Google isn't configured, status returns `{available: false, connected: false}` and the actions return 503 `google_unavailable`.

| Method | Path                                     | Notes                                                                                                                                                                                                                                                                   |
| ------ | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/integrations/google/status`     | `{google: {available, connected, status, googleEmail, services: {calendar, tasks}, connectedAt, lastSyncAt, sync: {pending, synced, failed, removedInGoogle}}}`. `status` is `connected` or `reconnect_required`. Never returns tokens.                                 |
| POST   | `/api/v1/integrations/google/authorize`  | CSRF headers required; 30 per minute. Returns `{url}` (Google's consent page) and sets the HttpOnly, SameSite=Lax `osa_google_oauth` cookie for 10 minutes. Scopes: `openid email calendar.app.created`, plus `tasks` for students. PKCE (S256), `access_type=offline`. |
| GET    | `/api/v1/google/callback?state&code      | error`                                                                                                                                                                                                                                                                  | Path taken from `GOOGLE_REDIRECT_URI`. Always answers 303 to `/workspace/profile?google=<result>`: `connected`, `denied`, `no_access` (Calendar and Tasks unticked), `expired` (unknown, used or older than 10 minutes), `invalid` (cookie or user mismatch), `signed_out`, `failed`, `unavailable`. |
| POST   | `/api/v1/integrations/google/resync`     | Re-sends everything, including items deleted in Google. 404 `not_connected`; 409 `reconnect_required`.                                                                                                                                                                  |
| POST   | `/api/v1/integrations/google/disconnect` | Deletes the app's calendar and task list in Google, revokes access, removes the stored connection. Harmless when not connected.                                                                                                                                         |

## AI assistant (Phase 10)

Teachers and students only (parents 403). Writes need the CSRF headers. Burst limit `AI_RATE_LIMIT` per minute; daily per-person limit `AI_DAILY_LIMIT`.

| Method | Path                   | Body                                                                       | Response                                                                                 |
| ------ | ---------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| GET    | `/api/v1/ai/status`    | —                                                                          | `{ai: {available, providers: [{id, label, model}], dailyLimit, usedToday}}` (never keys) |
| POST   | `/api/v1/ai/chat`      | `{provider: "gemini"\|"nvidia", message (1–1000), classId?, subjectCode?}` | `{result: {answer, sources: [{ref, label, link, type}], provider, model, recordsUsed}}`  |
| POST   | `/api/v1/ai/summarize` | `{provider, classId?, subjectCode?}`                                       | same as chat                                                                             |
| POST   | `/api/v1/ai/rewrite`   | `{provider, draft (1–2000)}` — teachers only                               | `{result: {draft, provider, model}}`; nothing is saved or sent                           |

Teachers must give `classId` and `subjectCode` for one of their own assignments (another class or subject → 404; missing → 422). Students must not send them (422).

Errors: 503 `ai_unavailable` (no provider configured); 422 `unknown_provider` (not configured), `ai_blocked` (provider safety block) or `invalid_input`; 429 `ai_quota` with `dailyLimit`; 504 `ai_timeout`; 503 `ai_busy` (provider rate limit); 502 `ai_provider_error`. Provider errors include `{provider, alternatives}` so the client can offer the other model. Failed requests don't count towards the daily limit.
