# One Step Ahead

A single-school communication and academic tracking app for teachers, students and parents. The workspace includes the MERN foundation, a repeatable synthetic school dataset, and responsive previews of the three role layouts. The [phase tracker](docs/PHASE_TRACKER.md) records implementation and review status.

## Run locally on Windows

Use Node.js 24 or 26 LTS and npm. Run these commands in PowerShell from the repository root.

```powershell
npm.cmd ci
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
npm.cmd run db:dev
```

Keep the database terminal open. The helper starts a real single-node replica set named `osa-dev` on loopback port 27018. It keeps development records in the ignored `.local/mongo` directory. It detects a standard Windows MongoDB Server installation. For another installation, set `MONGOMS_SYSTEM_BINARY` to the absolute path of your `mongod` executable before running the helper or the tests. Without an installed binary the helper may download a MongoDB binary on first use.

The current workspace has a private root `.env` with a generated demo password. In a fresh checkout, set `DEMO_SEED_PASSWORD` in that file to a unique local password (12 or more characters, at most 72 UTF-8 bytes). The foundation and layout previews run with empty provider credentials. In a second terminal:

```powershell
npm.cmd run seed
npm.cmd run dev
```

Open [the local school workspace](http://127.0.0.1:5173). The screen checks the Express API through Vite’s same-origin proxy. **Check connection** runs the check again. To smoke-test the API directly, run `Invoke-RestMethod http://127.0.0.1:4000/api/v1/ready`. Use Ctrl+C in each terminal when finished.

## Review the three layouts

1. On the local school workspace, select **Teacher**, **Student** or **Parent**. Each link opens a clearly labeled layout preview.
2. Navigate using the desktop sidebar or the mobile bottom bar and **More**. Open the bell to visit the notification inbox. Each role has its specified homework label. AI Assistant is available in the teacher and student menus.
3. Open **My Profile** and change **Appearance**. Light, Dark and Use system setting apply throughout the client. Undo restores the previous choice. The browser remembers the preference after reload.
4. Open **Logout** and choose **Leave preview** to return to the chooser. The previews contain navigation, date browsing and display settings. School login belongs to Phase 03, and authorized dashboard records belong to Phase 04.

## Synthetic school

The development seed only accepts a loopback database named `one_step_ahead_demo`. It preserves existing accounts, hashes and identifiers on rerun. Demo year and grade are values on class records. Both teacher assignments and verified child links are stored as references.

| Record   | Synthetic accounts and relationships                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------- |
| Teachers | `teacher.mira` teaches MAT and SCI in 8A. `teacher.ravi` teaches SST, ENG and TAM in 8B.                               |
| Students | `student.anu` and `student.dev` belong to 8A. `student.ila` and `student.tej` belong to 8B.                            |
| Parents  | `parent.kavi` links to Anu and Ila. `parent.leela` links to Tej. Dev provides an unrelated record for isolation tests. |

All aliases use the domain `@example.invalid`. School sign-in is scheduled for Phase 03.

## Development checks

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
# Use an installed Chrome, or omit this setting and run npx.cmd playwright install chromium.
$env:PLAYWRIGHT_CHANNEL = "chrome"
npm.cmd run test:e2e
```

Integration and browser checks create independent temporary replica sets and do not use the development database. Browser checks need available loopback ports 4319 and 5189. `npm.cmd run format` formats the project sources.

## Project map

- `client/` contains the Vite/React entry, Redux connection state, Axios API client, MUI screen and approved logo.
- `server/src/` contains Express routing and controllers, a readiness service, database repository, Mongoose school models, validated configuration and seed.
- `client/tests/`, `server/tests/` and `e2e/` contain component, configuration, integration and browser checks.
- [API contracts](docs/API.md), [design and architecture decisions](docs/DECISIONS.md), [test evidence](docs/TEST_REPORT.md) and the [deployment runbook](docs/DEPLOYMENT.md) accompany the tracker.
