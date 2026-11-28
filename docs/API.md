# API contracts

Phase 01 exposes two public read-only probes under `/api/v1`. Neither endpoint takes parameters or needs a session. Responses are JSON with `Cache-Control: no-store`. No school record, database name, connection string or credential appears in the payload.

| Method and path      | Result                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/api/v1/health` | 200 `{"status":"ok"}` while Express can serve requests.                                                                                                                                         |
| GET `/api/v1/ready`  | 200 `{"status":"ready"}` after a current database command confirms a writable replica-set primary. 503 `{"status":"unavailable"}` if disconnected, read-only, standalone, or the command fails. |
| Unknown route        | 404 `{"error":"not_found"}`.                                                                                                                                                                    |

The API connects before it begins listening. A failed initial connection exits with a redacted error. After startup, readiness reflects changes in database availability. Credentials-enabled browser CORS allows the configured client origin. Vite proxies `/api` to Express during development.

Authentication and authorized academic endpoints are scheduled in the [phase tracker](PHASE_TRACKER.md).

Phase 02 uses browser routes for the role previews. `/preview/teacher/overview`, `/preview/student/overview` and `/preview/parent/overview` open the corresponding layouts. The root chooser uses the existing readiness API. Appearance preferences are local to the browser.
