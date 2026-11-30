# Development handover

## Current state (30 November 2026)

- **Phases 01–11 passed.** Phase 10 closed with a real Gemini smoke test (`gemini-3.5-flash`, `GEMINI_THINKING_LEVEL=minimal`); NVIDIA was skipped by the owner's decision.
- **Phase 11 (animation and accessible loading states) passed** on 30 November 2026: `client/src/components/Loading.jsx` (skeleton `LoadingBlock`, `PageLoader`, `ThinkingDots`), skeletons in place of every "Loading…" text, button spinners, page and list entrance motion, sliding snackbars, and the bell ring with an `aria-live` "N new notifications" announcement (`useBellRing` in `features/Notifications.jsx`). All motion is in `theme/base.css` behind `prefers-reduced-motion: no-preference`. Tests: `client/tests/loading.test.jsx`, `e2e/motion.spec.js`. The same work fixed a 320px top-bar overflow on preview pages and made two browser tests wait for animations.
- **Phase 12 (full QA, operational rehearsal, deployment review)** is in progress. Done: full regression, `npm run db:backup` / `db:restore` with a rehearsal test (`server/tests/backup.integration.js`), CI workflow (`.github/workflows/ci.yml`, not yet run), release and rollback runbook in [deployment](DEPLOYMENT.md), read-only hosted smoke checks.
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
- The message journey in `e2e/messages.spec.js` can hit its time limit on a slow, low-memory run while the worker catches up; rerun it alone before treating it as a failure.
- `npm run email:test` needs the local database running (`npm start` or `npm run db:dev`).

## Next actions

1. Phase 12 owner steps: approve the push to `main` (first CI run, deploys the refresh), walk through each role on phone and desktop on the hosted site with real accounts, rotate the Gemini key, take a real Atlas backup, then follow the release checklist in [deployment](DEPLOYMENT.md#release-and-rollback).
