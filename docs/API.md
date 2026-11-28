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
