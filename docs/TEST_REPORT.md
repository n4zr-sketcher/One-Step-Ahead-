# Test report

## Phase 04 role dashboards and subject catalogue

Verified on 28 November 2026 on Windows with Node 26.10.0, MongoDB 9.0.4 and Chrome. All records were synthetic.

| Command or check                                        | Result                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd run lint`                                      | Exit 0. No errors or warnings.                                                                                                                                                                                                                 |
| `npm.cmd test`                                          | Exit 0. 23 unit and component tests passed. The 6 new dashboard tests cover teacher counts, the teacher empty state, student subjects and teacher gaps, the parent child switcher, a parent with no linked child, and load failure with retry. |
| `npm.cmd run test:integration`                          | Exit 0. 33 tests passed, including 8 new dashboard subtests on an isolated replica set.                                                                                                                                                        |
| `npm.cmd run test:e2e` with `PLAYWRIGHT_CHANNEL=chrome` | Exit 0. 17 browser tests passed, including 4 new signed-in dashboard journeys against a seeded throwaway replica. Phone and desktop screenshots were reviewed. No horizontal overflow.                                                         |
| `npm.cmd run build`                                     | Exit 0. Entry 163.49 kB gzipped. Role workspace 14.12 kB gzipped.                                                                                                                                                                              |

Seeded counts matched. Mira sees one class (8A), two subjects (MAT, SCI) and two students. Ravi sees 8B with SST, ENG and TAM and two students. Anu sees all five subjects, with Mira named for MAT and SCI and the other three marked unassigned. Kavi sees exactly Anu and Ila. Leela sees only Tej. Isolation checks confirmed no other student names, no email addresses and no credential fields in any dashboard response. Deactivated students drop out of teacher counts, and a teacher with no assignments gets an empty overview. Unauthenticated requests return 401 and query parameters return 422.

The default Playwright browser is not installed on this machine, so the suite was run with the installed Chrome as in earlier phases.

## Phase 03 authentication and authorization

Verified on 28 November 2026 on Windows with Node 26.10.0 and MongoDB 9.0.4.

| Command or check                                       | Result                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd run lint`                                     | Exit 0. No errors or warnings.                                                                                                                    |
| `npm.cmd test`                                         | Exit 0. All 17 unit and component tests passed.                                                                                                   |
| `node --test "server/tests/auth.integration.js"`       | Exit 0. All 19 auth subtests passed on an isolated replica set.                                                                                   |
| `node --test "server/tests/foundation.integration.js"` | Exit 0. All 5 foundation subtests passed (unchanged).                                                                                             |
| `npm.cmd run build`                                    | Exit 0. Production entry 163 kB gzipped. Auth pages code-split: LoginPage 0.88 kB, ForgotPasswordPage 0.78 kB, ResetPasswordPage 1.01 kB gzipped. |

### Auth integration test coverage

| Test                         | Assertion                                           |
| ---------------------------- | --------------------------------------------------- |
| Wrong password rejected      | 401 unauthenticated with timing-safe dummy hash     |
| Invalid email format         | 422 invalid_input                                   |
| Wrong Origin header          | 403 request_not_allowed (CSRF)                      |
| Missing X-School-Request     | 403 request_not_allowed (CSRF)                      |
| Teacher login                | 200 with user object (no passwordHash), cookies set |
| GET /auth/me authenticated   | 200 with correct role and email                     |
| GET /auth/me no cookies      | 401 unauthenticated                                 |
| GET /auth/me forged token    | 401 unauthenticated                                 |
| Refresh token rotation       | New tokens issued, old token rejected               |
| Refresh token replay         | Entire session family revoked on replay detection   |
| Student login                | 200 with student role                               |
| Parent login                 | 200 with parent role                                |
| Profile (teacher)            | Returns assignments array                           |
| Profile (student)            | Returns enrollment object                           |
| Profile (parent)             | Returns children array (2 linked students)          |
| PATCH /profile name          | Allows name change, rejects extra fields            |
| GET /children role check     | 200 for parent, 403 for teacher and student         |
| Forgot-password no SMTP      | 503 reset_delivery_unavailable                      |
| Reset-password invalid token | 400 invalid_reset_link                              |
| Logout                       | 204, session revoked, old access token rejected     |
| Query params rejected        | 422 on any query parameters                         |

## Phase 03 authentication and authorization

Verified on 28 November 2026 on Windows with Node 26.10.0 and MongoDB 9.0.4.

| Command or check                                       | Result                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd run lint`                                     | Exit 0. No errors or warnings.                                                                                                                    |
| `npm.cmd test`                                         | Exit 0. All 17 unit and component tests passed.                                                                                                   |
| `node --test "server/tests/auth.integration.js"`       | Exit 0. All 19 auth subtests passed on an isolated replica set.                                                                                   |
| `node --test "server/tests/foundation.integration.js"` | Exit 0. All 5 foundation subtests passed (unchanged).                                                                                             |
| `npm.cmd run build`                                    | Exit 0. Production entry 163 kB gzipped. Auth pages code-split: LoginPage 0.88 kB, ForgotPasswordPage 0.78 kB, ResetPasswordPage 1.01 kB gzipped. |

### Auth integration test coverage

| Test                         | Assertion                                           |
| ---------------------------- | --------------------------------------------------- |
| Wrong password rejected      | 401 unauthenticated with timing-safe dummy hash     |
| Invalid email format         | 422 invalid_input                                   |
| Wrong Origin header          | 403 request_not_allowed (CSRF)                      |
| Missing X-School-Request     | 403 request_not_allowed (CSRF)                      |
| Teacher login                | 200 with user object (no passwordHash), cookies set |
| GET /auth/me authenticated   | 200 with correct role and email                     |
| GET /auth/me no cookies      | 401 unauthenticated                                 |
| GET /auth/me forged token    | 401 unauthenticated                                 |
| Refresh token rotation       | New tokens issued, old token rejected               |
| Refresh token replay         | Entire session family revoked on replay detection   |
| Student login                | 200 with student role                               |
| Parent login                 | 200 with parent role                                |
| Profile (teacher)            | Returns assignments array                           |
| Profile (student)            | Returns enrollment object                           |
| Profile (parent)             | Returns children array (2 linked students)          |
| PATCH /profile name          | Allows name change, rejects extra fields            |
| GET /children role check     | 200 for parent, 403 for teacher and student         |
| Forgot-password no SMTP      | 503 reset_delivery_unavailable                      |
| Reset-password invalid token | 400 invalid_reset_link                              |
| Logout                       | 204, session revoked, old access token rejected     |
| Query params rejected        | 422 on any query parameters                         |

## Phase 02 UI system and local environment

Verified on 28 November 2026 on Windows with Node 26.10.0, Chrome and MongoDB 9.0.4.

| Command or check                                            | Result                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd run format` and `npm.cmd run lint`                 | Both exited 0. Lint found no errors or warnings.                                                                                                                                                                                                        |
| `npm.cmd test`                                              | Exit 0. All 17 unit and component tests passed, including loading, failed readiness and retry.                                                                                                                                                          |
| `npm.cmd run test:integration`                              | Exit 0. Four integration subtests passed on an isolated replica set.                                                                                                                                                                                    |
| `npm.cmd run test:e2e` with `PLAYWRIGHT_CHANNEL=chrome`     | Exit 0. All 13 browser tests passed. They cover every specified destination for all three roles, notification access, logout confirmation and cancellation, keyboard navigation, calendar month changes, unavailable pages, theme persistence and Undo. |
| axe WCAG A/AA checks within the browser suite               | No automated violations in the tested light and dark views. Checked the desktop overview and the narrow-screen chooser, profile and More sheet in both themes. Also checked phone, tablet and desktop navigation at 390, 768 and 1280 pixels.           |
| `npm.cmd run build`                                         | Exit 0. Production entry 162.03 kB gzipped. Role workspace loads separately at 34.46 kB gzipped.                                                                                                                                                        |
| `npm.cmd audit --fetch-retries=0`                           | Exit 0. Zero known vulnerabilities reported.                                                                                                                                                                                                            |
| `npm.cmd run db:dev`, `npm.cmd run seed`, `npm.cmd run dev` | Development replica and servers started, seed exited 0, role preview returned HTTP 200, and the proxied readiness endpoint returned ready.                                                                                                              |
| Local configuration and client output checks                | The root environment passed server and seed validation and Git ignore checks. A scan of built HTML, CSS and JS found none of the local demo password, JWT secrets, encryption key or MongoDB URI.                                                       |

During verification, loading the root development environment with Vite's env helper also selected React development code for the production build. The Vite config now reads the API port and school timezone without changing the build mode. The rebuilt output contains production React. Desktop and phone screenshots were reviewed. Academic records, authenticated role access and provider integrations remain scheduled for later gates.

## Phase 01 foundation

Verified on 28 November 2026 on Windows with Node 26.10.0, npm 11.19.1, installed MongoDB Server 9.0.4 and Chrome. Database and browser checks used isolated, real single-node replica sets. All test records were synthetic.

| Command                                                              | Exit | Evidence                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd ci --no-audit --no-fund --prefer-offline --fetch-retries=0` | 0    | Fresh install completed from the root workspace lockfile.                                                                                                                                                                                                                    |
| `npm.cmd run format`                                                 | 0    | Prettier formatted the project sources and documentation.                                                                                                                                                                                                                    |
| `npm.cmd run lint`                                                   | 0    | Zero lint errors and warnings.                                                                                                                                                                                                                                               |
| `npm.cmd test`                                                       | 0    | 17 configuration, model and React component tests passed. Includes pending state, failure, retry and successful reconnection.                                                                                                                                                |
| `npm.cmd run test:integration`                                       | 0    | Four integration subtests passed (Node reports five including the parent). Health remained live when disconnected, readiness returned 503 when disconnected and 200 on the writable primary. CORS allowlisting and school relationships passed.                              |
| `npm.cmd run build`                                                  | 0    | Vite produced the client bundle, local font and approved logo under `client/dist/`.                                                                                                                                                                                          |
| `npm.cmd run test:e2e` with `PLAYWRIGHT_CHANNEL=chrome`              | 0    | Both browser tests passed at 390 × 820 and 1280 × 820. The real server entry and normal Vite client command served the UI. Chrome confirmed live readiness, keyboard retry, no horizontal overflow and no page exceptions. Screenshots under `test-results/` were inspected. |
| `npm.cmd audit --fetch-retries=0`                                    | 0    | npm reported zero known vulnerabilities in the locked dependency tree.                                                                                                                                                                                                       |

The integration test ran a seed and repeated it through the seed CLI. The before/after snapshots matched for all users, hashed passwords, subjects, classes and profiles. Final counts were eight users, five subjects, two classes, two teacher profiles, four student profiles and two parent profiles. A default user query omitted the password hash.

Git ignore checks covered the local environment file, nested private environment files, built client and local database directory. SHA-256 checks matched for the supplied logo and its client copy.

## Issues resolved during verification

- The initial registry request returned ENOTFOUND in the sandbox. The permitted registry-backed install and subsequent clean install succeeded.
- The browser assertions initially lacked browser globals in the lint configuration. The revised test-file settings passed lint.
- MongoDB 9 rejected the test helper's short election timeout. Setting an explicit 10-second timeout allowed primary election, transactions and the repeat seed to pass. The helper reports the local binary version differs from its download default.
- Vite's configuration bundler could not traverse the sandboxed parent directory. The approved local build and test runs passed with normal filesystem access.
- The browser fixture initially polled Vite's API proxy while Express was starting. Separate readiness checks now wait for both processes. The final browser run passed.
- npm flagged ESLint 9 as outside its support window. The current lint configuration works with the locked React plugin and the audit was clean. Revisit the lint toolchain at the release gate.

Live provider checks, role authorization and deployment rehearsal belong to later phases. Phase 01 has no outstanding gate blocker.
