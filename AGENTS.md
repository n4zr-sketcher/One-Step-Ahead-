# Shared Instructions for Coding Agents

## Mission

Continue building **One Step Ahead** — a MERN school communication and academic tracking app.
Follow the 12-phase plan in `docs/PHASE_TRACKER.md`. Never restart from scratch.

## Before You Code

1. Read `CLAUDE.md` for conventions.
2. Read `docs/PHASE_TRACKER.md` for current phase status.
3. Read `docs/HANDOVER.md` for the last agent's stopping point and next actions.
4. Run `npm run lint` and `npm test` to confirm the codebase is healthy.
5. Check `git status` for uncommitted changes.

## Rules

- JavaScript + JSX only. No TypeScript.
- Preserve all existing working code. Do not delete files or reset Git.
- Do not install duplicate dependencies. Check `package.json` first.
- Do not expose secrets in code, logs, or API responses.
- Do not fabricate test results. Run the actual tests.
- Do not deploy without explicit user approval.
- Do not change approved architecture (Controller–Service–Repository).
- Complete the current phase before starting another.
- Update `docs/PHASE_TRACKER.md` and `docs/HANDOVER.md` after each phase.

## Workflow Per Phase

Inspect → Plan → Build → Validate → Test → Debug → Retest → Document

## Three Roles

teacher, student, parent (no admin, no additional roles)

## Five Subjects

MAT (Mathematics), SCI (Science), SST (Social Science), ENG (English), TAM (Tamil)

## Key Files

- `server/src/models/school.js` — School data models
- `server/src/models/security.js` — Auth models
- `server/src/config/env.js` — Validated env config
- `client/src/routes/catalogue.js` — Navigation menu structure
- `client/src/theme/Appearance.jsx` — MUI theme provider
- `.env.example` — Environment variable template
