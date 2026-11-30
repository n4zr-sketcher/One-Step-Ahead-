# Phase tracker

Build and verify one phase at a time. Review the evidence at each gate before beginning the next phase.

| Phase | Work                                                           | Status               |
| ----- | -------------------------------------------------------------- | -------------------- |
| 01    | Foundation, local configuration, database and synthetic school | Passed               |
| 02    | UI system, themes, forms and role navigation                   | Passed               |
| 03    | Authentication, record authorization and profile               | Passed               |
| 04    | Role dashboards and subject catalogue                          | Passed               |
| 05    | Classes and sessions                                           | Passed               |
| 06    | Attendance                                                     | Passed               |
| 07    | Homework and individual progress                               | Passed               |
| 08    | Marks, publication and results                                 | Passed               |
| 09    | Messages, notifications, Google and email integrations         | Passed               |
| 10    | Authorized AI assistance                                       | Passed (Gemini only) |
| 11    | Animation and accessible loading states                        | Passed               |
| 12    | Full QA, operational rehearsal and deployment review           | Passed (owner call)  |

Phase 01 plan: establish a locked npm workspace, implement the two service probes, seed the school relationships in a transaction, and verify the clean install against a real isolated replica set and browser.

Phases 01 and 02 passed their local gates on 28 November 2026. Phase 03 passed its local gate on 28 November 2026. Phase 04 passed its local gate on 28 November 2026. Phase 05 passed its local gate on 29 November 2026. Phase 06 passed its local gate on 29 November 2026. Phase 07 passed its local gate on 29 November 2026. Phase 08 passed its local gate on 29 November 2026. See the [test report](TEST_REPORT.md) for command results, seed counts, browser journeys and accessibility checks. Phase 09 is in progress. The Gmail SMTP part (29 November 2026) passed lint, 79 unit/component, 106 integration and 29 browser tests, and a live check against smtp.gmail.com with deliberately invalid credentials. On 29 November 2026 a real test email was accepted by Gmail (`SMTP 250`); the owner confirmed it arrived, so Gmail SMTP email is verified. The in-app bell was added the same day (82 unit/component, 107 integration, 32 browser tests passing). Google Calendar and Tasks were added the same day (94 unit/component, 125 integration, 36 browser tests passing; the live check accepted the OAuth client). On 29 November the real-account Google test passed: connect, calendar and task creation, app → Google and Google → app completion (see the test report). At the owner's instruction, Phase 10 started before that last step, which departs from the one-phase-at-a-time rule.

Phase 10 was built on 29 November 2026 (108 unit/component, 135 integration, 39 browser tests passing). It closes after smoke tests against both configured providers once `GEMINI_*` and `NVIDIA_*` are set. Phase 09 passed its real-account Google test the same day.

Phase 10 passed on 30 November 2026 with a real Gemini smoke test (`gemini-3.5-flash`). At the owner's instruction it closed without an NVIDIA test. The run found and fixed answers being cut short by Gemini's thinking tokens (new `GEMINI_THINKING_LEVEL` setting). See the [test report](TEST_REPORT.md).

Phase 11 passed on 30 November 2026: skeleton loaders, page loader, button spinners, entrance motion, sliding snackbars, the bell ring with a spoken announcement, and reduced-motion support (117 unit/component tests; 42 browser tests, the one slow-run timeout passing on its own). See the [test report](TEST_REPORT.md).

Phase 12 started on 30 November 2026. Full local regression passed (117 unit/component, 141 integration, 42 browser tests; audit clean), backup and restore were rehearsed with the new `db:backup`/`db:restore` tools, a CI workflow was added and the hosted demo passed read-only smoke checks. It closes after the owner-only steps in the [test report](TEST_REPORT.md): the first CI run, the hosted real-account walk-through, Gemini key rotation, a real Atlas backup and explicit deploy approval.

Phase 12 passed on 30 November 2026 at the owner's instruction. CI passed on `952e4da` after the browser job was removed from CI by the owner's decision (it failed on GitHub's Linux runner; browser tests run locally, 42 passed). The owner approved the pushes to `main` that deployed the visual refresh. Not confirmed at close: the hosted real-account walk-through, Gemini key rotation and a real Atlas backup. These, plus privacy approval and a separate staging database, remain required before real school data. See the [test report](TEST_REPORT.md).

After Phase 12 (30 November 2026), at the owner's request: hosted email moved to Brevo; `npm run accounts:add` was added; and an **admin role** with an Accounts page lets an admin add teachers, students and parents and reset their passwords, with no access to school records. Tests at that point: 131 unit/component, 155 integration and 45 browser tests passed. See the [test report](TEST_REPORT.md).
