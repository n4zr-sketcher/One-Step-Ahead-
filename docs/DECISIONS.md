# Decisions

## Phase 04

- Dashboards are built only from records that exist now: assignments, enrollments, verified parent links and the subject catalogue. Session, homework, attendance and results figures join the dashboard in their own phases, so the overview shows no placeholder numbers.
- Students and parents see each assigned teacher's name (never the email), so they know who teaches each subject. A subject without an assigned teacher reads "Teacher not assigned yet" instead of being hidden.
- The parent's selected child lives in the Redux `dashboard` slice (`selectedChildId`), so later pages can reuse the same choice. It resets on logout and only accepts IDs from the authorized dashboard response. The server still checks every child ID.
- The browser suite seeds the synthetic demo school into its throwaway replica set with a random per-run password (`E2E_SEED_PASSWORD`), so signed-in journeys can be tested.

## Phase 02

- Until school sign-in is implemented, `/preview/:role/:section` presents data-free layouts. Choosing a preview changes the navigation and copy only. Menus come from one role-aware catalogue shared by the sidebar, bottom bar and More sheet. Preview pages make no academic API requests.
- The approved school logo sits on white in both themes. A planner date card uses the logo’s navy and orange, paired with locally hosted DM Sans. The calendar uses the configured school timezone, with Monday as the first day of the week for this demo.
- Display preferences initially follow the device. My Profile can persist a light or dark override in browser storage. If storage is unavailable, the change applies for the visit and the feedback explains this.
- The private local environment contains independently generated JWT secrets, a base64-encoded 32-byte encryption key and a random demo seed password. Provider credentials remain empty. The frontend receives only the school timezone from the server environment at build time.

## Phase 01

- The initial workspace contained the two project documents and approved logo. The master prompt's twelve review gates govern delivery. The original inputs stay in place and the client uses a byte-for-byte copy of the logo.
- Use a single npm workspace and root lockfile for the JavaScript client and API. Supported development runtimes are Node 24 and 26 LTS.
- Model the school in MongoDB with unique normalized emails, subject codes, year/grade/section tuples and one profile per user per role collection. Teachers reference class/subject pairs. Parent links reference student profiles. Phase 01 creates only the collections it uses.
- Demo values are academic year 2026–27, Grade 8, sections A and B. They are seed data in `server/src/seeds/school.js`; grade, section and academic year remain data fields. The school timezone defaults to Asia/Kolkata and is configurable in the environment. School grading and attendance policies await their corresponding phases.
- Use a writable replica set for readiness and transactional seeding. Primary checks return only an availability label. Identifiable school records have no public route.
- Use a single local seed password supplied by the developer. The seed hashes it with bcrypt, using cost 12 by default. Reruns preserve existing password hashes. Seed and provider configuration are server-side.
- The Phase 01 screen is a local connection check. Following Anthropic's frontend-design guidance, the approved school mark anchors a white panel beside left-aligned navy status content. The layout stacks on narrow screens. DM Sans is bundled locally, and status text accompanies the indicator. Palette: navy `#132c59`, blue `#095aba`, white `#ffffff`, page blue `#edf3f9`, focus orange `#ffab57`. Full role navigation and theme preferences belong to Phase 02. [Anthropic frontend-design skill](https://github.com/anthropics/skills/tree/main/skills/frontend-design)
