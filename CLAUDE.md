# One Step Ahead — Project Instructions

## Project

Single-school AI-powered communication and academic tracking web app.
Three school roles: teacher, student, parent, plus an admin role that manages accounts only (no school records). Five subjects: MAT, SCI, SST, ENG, TAM.

## Stack

- **Client**: React 19 + Vite 7 + MUI 7 + Redux Toolkit 2 + React Router 7 + Axios + Tailwind CSS 4 + Plus Jakarta Sans
- **Server**: Node.js 24/26 LTS + Express 5 + Mongoose 9 + MongoDB 9
- **Testing**: Vitest 4, React Testing Library 16, Supertest 7, Playwright 1.55
- **Security**: jsonwebtoken, bcrypt, cookie-parser, helmet, cors, express-rate-limit, zod

## Conventions

- **JavaScript only** — no TypeScript. ESM everywhere (`"type": "module"`).
- **JSX** for React components. File extension: `.jsx` for JSX, `.js` for pure JS.
- **Controller–Service–Repository** pattern. Thin routes with validators.
- **8px spacing**, border-radius 12, MUI theme tokens for colors.
- **No `any` types**, no default exports except for lazy-loaded route chunks.
- Run `npm run format` and `npm run lint` before committing.
- Run `npm test` for unit/component tests, `npm run test:integration` for MongoDB tests,
  `npm run test:e2e` for browser tests with Playwright.

## File Layout

```
client/src/{app,components,features,layouts,routes,services,hooks,theme,assets,utils}
server/src/{config,routes,controllers,services,repositories,models,middleware,validators,adapters,jobs,seeds,utils}
server/tests/     — Vitest unit + Node test runner integration tests
client/tests/     — Vitest + RTL component tests
e2e/              — Playwright browser specs
docs/             — API, decisions, test report, deployment, phase tracker
```

## Environment

Root `.env` with server config. Never commit secrets. `.env.example` documents all variables.
Client receives only `VITE_SCHOOL_TIMEZONE` at build time. API proxy on `/api` during dev.

## Database

MongoDB replica set required (even dev uses a single-node RS). Collections named in plural lowercase.
Seed: `npm run seed` with `DEMO_SEED_PASSWORD` set. Only local `one_step_ahead_demo` database.

## Auth

JWT access (15 min) + refresh (7 day) in HttpOnly cookies. HS256, issuer/audience validated.
Refresh rotation with replay detection. CSRF via origin + X-School-Request header.
Rate limiting on auth endpoints. bcrypt cost 12 (configurable).

## 12-Phase Development

See docs/PHASE_TRACKER.md. Complete one phase fully before starting the next.
