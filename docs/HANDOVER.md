# Development handover

## Current state (30 November 2026)

- **Phases 01–11 passed.** Phase 10 closed with a real Gemini smoke test (`gemini-3.5-flash`, `GEMINI_THINKING_LEVEL=minimal`); NVIDIA was skipped by the owner's decision.
- **Phase 11 (animation and accessible loading states) passed** on 30 November 2026: `client/src/components/Loading.jsx` (skeleton `LoadingBlock`, `PageLoader`, `ThinkingDots`), skeletons in place of every "Loading…" text, button spinners, page and list entrance motion, sliding snackbars, and the bell ring with an `aria-live` "N new notifications" announcement (`useBellRing` in `features/Notifications.jsx`). All motion is in `theme/base.css` behind `prefers-reduced-motion: no-preference`. Tests: `client/tests/loading.test.jsx`, `e2e/motion.spec.js`. The same work fixed a 320px top-bar overflow on preview pages and made two browser tests wait for animations.
- **Phase 12 (full QA, operational rehearsal, deployment review) passed** on 30 November 2026 at the owner's instruction: full regression, `npm run db:backup` / `db:restore` with a rehearsal test (`server/tests/backup.integration.js`), CI (`.github/workflows/ci.yml`: lint, format, unit, build, audit, integration; browser tests run locally), release and rollback runbook in [deployment](DEPLOYMENT.md), read-only hosted smoke checks. **All twelve phases are complete.**
- **After Phase 12 (30 November 2026):**
  - **Email:** a Brevo provider (`EMAIL_PROVIDER=brevo`, `server/src/adapters/brevo.js`), because Render's free plan blocks SMTP. The hosted site sends through Brevo.
  - **Accounts:** `npm run accounts:add` creates teachers, students, parents and admins (`server/src/utils/addAccount.js`).
  - **Admin role:** an **Accounts** page (`client/src/features/AdminAccounts.jsx`; API `server/src/routes/admin.js`, `services/admin.js`) to list and search people, add teachers/students/parents and reset their passwords. `authenticate(accounts, access)` in `middleware/auth.js` keeps admins out of every school-record route. Tests: `server/tests/admin.integration.js`, `e2e/admin.spec.js` (the e2e server creates `admin.office@example.invalid`).
  - **Tidy-up:** the original brief and `.docx` documents moved to `docs/project/`; unused logo PNGs removed.
- **Hosted demo** is live with an admin account, three real accounts and the demo school; see [deployment](DEPLOYMENT.md).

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

1. Owner: change the hosted admin password (it was shared in a chat) with **Forgot password**, add the real people from the Accounts page, and walk through each role on a phone. Gemini key rotation is not needed (the owner confirmed the key was never shared). A real Atlas backup was taken on 30 November; repeat weekly.
2. Before real school data: privacy approval (including AI), a separate staging database, and the release checklist in [deployment](DEPLOYMENT.md#release-and-rollback).
