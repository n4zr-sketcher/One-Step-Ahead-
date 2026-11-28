# Environment and deployment

## Local foundation

Use the [README setup](../README.md) for a persistent loopback replica set, synthetic seed, and API/client start. The root `.env.example` lists the required server configuration and future integrations. The API validates its port, MongoDB URI scheme, timezone and HTTP origins before connecting. Keep hosted credentials in the host's secret manager and local credentials in the ignored root `.env`. Client requests use a relative API path.

`npm ci` installs the lockfile. `npm run build` produces `client/dist/`. `npm start` starts the API using the configured database and port. The browser and Vite proxy are started locally with `npm run dev`.

## Release gates

The Phase 02 local preview uses the same Vite/Express setup. The root configuration stays outside the client source and Git. The build embeds the public school timezone for calendar display. Provider secrets belong only in server configuration. Configure a future SPA host to route direct `/preview/*` page requests to the client entry.

Public release is pending Phase 12 and explicit approval. The intended host serves the built SPA and `/api/v1` on one HTTPS origin. Configure private database access, a separate durable worker, and isolated development, staging and production replica sets. The current foundation provides the two [probes](API.md); static hosting, worker supervision and release CI are scheduled for later phases.

Before rollout, rehearse backup/restore on an isolated database, verify migration compatibility with the previous versioned artifact, and record the rollback procedure and results. Staging requires synthetic data and approved integration test accounts. Verify cookie/CSRF behavior, role isolation and worker processing at the corresponding gates. Production requires school privacy approval and a verified backup. Roll back to the previous compatible artifact if approved smoke checks fail.
