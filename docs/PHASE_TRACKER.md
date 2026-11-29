# Phase tracker

Build and verify one phase at a time. Review the evidence at each gate before beginning the next phase.

| Phase | Work                                                           | Status                                                                                          |
| ----- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 01    | Foundation, local configuration, database and synthetic school | Passed                                                                                          |
| 02    | UI system, themes, forms and role navigation                   | Passed                                                                                          |
| 03    | Authentication, record authorization and profile               | Passed                                                                                          |
| 04    | Role dashboards and subject catalogue                          | Passed                                                                                          |
| 05    | Classes and sessions                                           | Passed                                                                                          |
| 06    | Attendance                                                     | Passed                                                                                          |
| 07    | Homework and individual progress                               | Passed                                                                                          |
| 08    | Marks, publication and results                                 | Passed                                                                                          |
| 09    | Messages, notifications, Google and email integrations         | Built and checked in the running app; real-account Google consent outstanding (owner to finish) |
| 10    | Authorized AI assistance                                       | Built and tested with fake providers; real Gemini/NVIDIA smoke tests waiting for keys           |
| 11    | Animation and accessible loading states                        | Pending                                                                                         |
| 12    | Full QA, operational rehearsal and deployment review           | Pending                                                                                         |

Phase 01 plan: establish a locked npm workspace, implement the two service probes, seed the school relationships in a transaction, and verify the clean install against a real isolated replica set and browser.

Phases 01 and 02 passed their local gates on 28 November 2026. Phase 03 passed its local gate on 28 November 2026. Phase 04 passed its local gate on 28 November 2026. Phase 05 passed its local gate on 29 November 2026. Phase 06 passed its local gate on 29 November 2026. Phase 07 passed its local gate on 29 November 2026. Phase 08 passed its local gate on 29 November 2026. See the [test report](TEST_REPORT.md) for command results, seed counts, browser journeys and accessibility checks. Phase 09 is in progress. The Gmail SMTP part (29 November 2026) passed lint, 79 unit/component, 106 integration and 29 browser tests, and a live check against smtp.gmail.com with deliberately invalid credentials. On 29 November 2026 a real test email was accepted by Gmail (`SMTP 250`); the owner confirmed it arrived, so Gmail SMTP email is verified. The in-app bell was added the same day (82 unit/component, 107 integration, 32 browser tests passing). Google Calendar and Tasks were added the same day (94 unit/component, 125 integration, 36 browser tests passing; the live check accepted the OAuth client). On 29 November the full flow was checked in the running app up to Google's consent page; finishing consent with a real test account is outstanding. At the owner's instruction, Phase 10 started before that last step, which departs from the one-phase-at-a-time rule.

Phase 10 was built on 29 November 2026 (108 unit/component, 135 integration, 39 browser tests passing). It closes after smoke tests against both configured providers once `GEMINI_*` and `NVIDIA_*` are set. Phase 09's real-account Google consent is also still outstanding.
