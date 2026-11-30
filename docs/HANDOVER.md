# Development handover

## Current state (30 November 2026)

- **Phases 01–10 passed.** Phase 10 closed with a real Gemini smoke test (`gemini-3.5-flash`, `GEMINI_THINKING_LEVEL=minimal`); NVIDIA was skipped by the owner's decision.
- **Phase 11 (animation and accessible loading states) is in progress.** Built and pushed: `client/src/components/Loading.jsx` (skeleton `LoadingBlock`, `PageLoader`, `ThinkingDots`), skeletons in place of every "Loading…" text, button spinners, page and list entrance motion, sliding snackbars, and the bell ring with an `aria-live` "N new notifications" announcement (`useBellRing` in `features/Notifications.jsx`). All motion is in `theme/base.css` behind `prefers-reduced-motion: no-preference`. Tests: `client/tests/loading.test.jsx`, `e2e/motion.spec.js`. The same work fixed a 320px top-bar overflow on preview pages and made two browser tests wait for animations. Remaining: a full browser-suite pass recorded in the test report.
- **Phase 12 (full QA, operational rehearsal, deployment review)** is next. It includes real-account testing on the hosted site.
- **Hosted demo** is live; see [deployment](DEPLOYMENT.md).

## How to resume

```powershell
npm install
npm start      # Terminal 1: creates .env, starts MongoDB, seeds if empty
npm run dev    # Terminal 2: open http://127.0.0.1:5173
```

First-run setup lives in `server/src/config/localDev.js` (development only). Before committing: `npm run format`, `npm run lint`, `npm test`; for wider changes also `npm run test:integration` and `npm run test:e2e`.

## Known notes

- Browser tests start their own API (port 4319) and Vite (port 5189) with a fake Google client, email off and no AI keys, whatever `.env` holds.
- Entrance animations start at partial opacity, which axe reads as low contrast. Browser accessibility checks must wait for animations to finish or use reduced motion (see the `settled` helper in `e2e/sessions.spec.js`).
- `npm run email:test` needs the local database running (`npm start` or `npm run db:dev`).
- Prettier flags `server/src/index.js`; run `npm run format` to tidy it.
- `docs/TEST_REPORT.md` and `docs/API.md` each contain a duplicated Phase 03 section from an earlier agent.

## Next actions

1. Record the Phase 11 browser-suite results in the test report and mark Phase 11 passed.
2. Phase 12: full test run, manual walk-through of each role on phone and desktop, real accounts on the hosted site (check whether Atlas holds the demo accounts), backup/restore rehearsal, secret rotation (the Gemini key was shared in a chat), and the release checklist in [deployment](DEPLOYMENT.md).
