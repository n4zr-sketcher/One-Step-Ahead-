# Development Handover

## Current State (28 November 2026)

**Active Phase**: 04 — Role Dashboards and Subject Catalogue

**Last Agent**: OpenAI Codex (stopped due to usage limit)

**What was completed by the previous agent**:

- Phases 01 and 02 fully passed with all tests green.
- Phase 03 backend fully implemented:
  - Security models: `AuthSession`, `PasswordReset`, `AuditLog`
  - Account service: login (bcrypt + dummy hash timing), refresh (rotation + replay detection),
    logout (session revocation), forgot-password, reset-password (transaction + session revocation)
  - Token service: JWT HS256 with issuer/audience, access/refresh pair generation
  - Auth controller: HttpOnly cookie management, CSRF via origin + header
  - Profile service: role-scoped profile, teacher assignments, parent children, audit log
  - Account routes: rate limiting, CSRF enforcement, all endpoints wired
  - Reset mail adapter: Nodemailer (gracefully skips when SMTP not configured)
  - Validators: Zod schemas for all auth/profile inputs

**Phase 03 completed by**: Google Antigravity (Claude Opus 4.6) on 28 November 2026.

**What was completed in Phase 03**:

1. Frontend login page (`client/src/features/LoginPage.jsx`)
2. Redux auth slice in `client/src/app/store.js` — login, refresh, fetchMe, logout, forgotPassword, resetPassword thunks
3. Axios interceptor for coordinated silent refresh on 401 (`client/src/services/api.js`)
4. Route guards: `RequireAuth` and `RequireGuest` (`client/src/routes/guards.jsx`)
5. Authenticated workspace routing (`/workspace/:section`) in `AppRoutes.jsx`
6. Forgot-password page (`client/src/features/ForgotPasswordPage.jsx`)
7. Reset-password page (`client/src/features/ResetPasswordPage.jsx`)
8. Authenticated profile page with name editing (Account section + Appearance)
9. Updated `RoleWorkspace` to support authenticated mode (sign out, real routing)
10. 19 auth integration tests in `server/tests/auth.integration.js`
11. All Phase 01/02 tests still pass (17 unit, 5 foundation integration)

**What was NOT completed** (not in Phase 03 scope):

- E2E browser tests for the login flow (recommended for Phase 04 or Phase 12)
- SMTP email delivery (requires real SMTP credentials — documented as blocked)

## Environment Requirements

- Node.js 24 or 26 LTS
- MongoDB 9 installed (for replica set)
- Root `.env` with `JWT_ACCESS_SECRET` (min 32 chars), `JWT_REFRESH_SECRET` (min 32 chars, different),
  `DEMO_SEED_PASSWORD` (12+ chars), plus standard vars from `.env.example`

## How to Resume

```powershell
npm.cmd ci
npm.cmd run db:dev          # Terminal 1 — keep open
npm.cmd run seed            # Terminal 2
npm.cmd run dev             # Terminal 2
# Open http://127.0.0.1:5173
```

## Next Actions (Phase 04 — Role Dashboards)

1. Build dashboard API endpoints returning role-scoped overview data
2. Implement subject catalogue endpoint
3. Build teacher dashboard with class/subject summary, quick actions
4. Build student dashboard with today-first tasks, upcoming sessions
5. Build parent dashboard with child switcher, linked child overview
6. Add empty state and error handling for each dashboard
7. Write dashboard tests (seeded records match counts, no cross-role data)
8. Pass Phase 04 gate
