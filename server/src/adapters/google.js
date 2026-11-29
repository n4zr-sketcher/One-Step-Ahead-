import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { calendar } from "@googleapis/calendar";
import { tasks } from "@googleapis/tasks";

// Least privilege: a calendar this app creates (and its events), and Google
// Tasks for students. openid/email only show which Google account is linked.
export const scopes = {
  identity: ["openid", "email"],
  calendar: "https://www.googleapis.com/auth/calendar.app.created",
  tasks: "https://www.googleapis.com/auth/tasks",
};
export const scopesFor = (role) => [
  ...scopes.identity,
  scopes.calendar,
  ...(role === "student" ? [scopes.tasks] : []),
];

/** Whether Google is configured, naming (never printing) missing variables. */
export function googleSettings(config) {
  const missing = [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
    "TOKEN_ENCRYPTION_KEY",
  ].filter((k) => !config[k]);
  return { available: missing.length === 0, missing };
}

const statusOf = (e) =>
  Number(e?.status || e?.response?.status || e?.code) || 0;
const reasonOf = (e) =>
  String(
    e?.response?.data?.error?.errors?.[0]?.reason ||
      e?.response?.data?.error?.status ||
      e?.response?.data?.error ||
      e?.errors?.[0]?.reason ||
      "",
  );

/**
 * auth      — the grant was revoked/expired or lacks a scope: user must reconnect
 * retry     — 429, 5xx, rate limits, network: try again later
 * notfound  — 404/410
 * conflict  — 409 (e.g. an event ID that already exists)
 * permanent — anything else
 */
export function classifyGoogleError(e) {
  const status = statusOf(e);
  const reason = reasonOf(e);
  const text = String(e?.message || "");
  if (
    /invalid_grant|unauthorized_client|invalid_client/.test(reason + " " + text)
  )
    return "auth";
  if (status === 401) return "auth";
  if (
    status === 403 &&
    /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reason)
  )
    return "auth";
  if (status === 429 || status >= 500) return "retry";
  if (
    status === 403 &&
    /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/.test(reason)
  )
    return "retry";
  if (status === 404 || status === 410) return "notfound";
  if (status === 409) return "conflict";
  if (
    !status &&
    /ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|network/i.test(
      String(e?.code) + text,
    )
  )
    return "retry";
  return "permanent";
}
/** Short, log-safe error code (never tokens or response bodies). */
export const googleErrorCode = (e) =>
  [statusOf(e) || e?.code || "ERROR", reasonOf(e)]
    .filter(Boolean)
    .join(" ")
    .slice(0, 80);

/** Real Google APIs through the official client libraries. */
export function googleAdapter(config) {
  const client = () =>
    new OAuth2Client({
      clientId: config.GOOGLE_CLIENT_ID,
      clientSecret: config.GOOGLE_CLIENT_SECRET,
      redirectUri: config.GOOGLE_REDIRECT_URI,
    });
  return {
    async authUrl({ state, scopes: wanted }) {
      const c = client();
      const { codeVerifier, codeChallenge } =
        await c.generateCodeVerifierAsync();
      const url = c.generateAuthUrl({
        access_type: "offline",
        prompt: "consent",
        scope: wanted,
        state,
        code_challenge_method: CodeChallengeMethod.S256,
        code_challenge: codeChallenge,
      });
      return { url, codeVerifier };
    },
    async exchange({ code, codeVerifier }) {
      const c = client();
      const { tokens: t } = await c.getToken({ code, codeVerifier });
      let email = null;
      if (t.id_token) {
        const ticket = await c.verifyIdToken({
          idToken: t.id_token,
          audience: config.GOOGLE_CLIENT_ID,
        });
        email = ticket.getPayload()?.email ?? null;
      }
      return {
        refreshToken: t.refresh_token,
        accessToken: t.access_token,
        expiry: t.expiry_date,
        scopes: String(t.scope || "")
          .split(/\s+/)
          .filter(Boolean),
        email,
      };
    },
    async revoke(token) {
      await client().revokeToken(token);
    },
    /** API calls for one connection; `onTokens` receives refreshed tokens. */
    session({ refreshToken, accessToken, expiry }, onTokens) {
      const c = client();
      c.setCredentials({
        refresh_token: refreshToken,
        access_token: accessToken,
        expiry_date: expiry,
      });
      c.on("tokens", (t) => onTokens(t));
      const cal = calendar({ version: "v3", auth: c });
      const tk = tasks({ version: "v1", auth: c });
      return {
        async createCalendar(body) {
          return (await cal.calendars.insert({ requestBody: body })).data.id;
        },
        async deleteCalendar(calendarId) {
          await cal.calendars.delete({ calendarId });
        },
        async updateEvent(calendarId, eventId, body) {
          return (
            await cal.events.update({ calendarId, eventId, requestBody: body })
          ).data;
        },
        async insertEvent(calendarId, body) {
          return (await cal.events.insert({ calendarId, requestBody: body }))
            .data;
        },
        async deleteEvent(calendarId, eventId) {
          await cal.events.delete({ calendarId, eventId });
        },
        async createTaskList(body) {
          return (await tk.tasklists.insert({ requestBody: body })).data.id;
        },
        async deleteTaskList(tasklist) {
          await tk.tasklists.delete({ tasklist });
        },
        async insertTask(tasklist, body) {
          return (await tk.tasks.insert({ tasklist, requestBody: body })).data;
        },
        async patchTask(tasklist, task, body) {
          return (await tk.tasks.patch({ tasklist, task, requestBody: body }))
            .data;
        },
        async deleteTask(tasklist, task) {
          await tk.tasks.delete({ tasklist, task });
        },
        /** Every task changed since `updatedMin` (all pages, incl. completed/hidden/deleted). */
        async listTasks(tasklist, { updatedMin } = {}) {
          const items = [];
          let pageToken;
          do {
            const { data } = await tk.tasks.list({
              tasklist,
              updatedMin,
              showCompleted: true,
              showHidden: true,
              showDeleted: true,
              maxResults: 100,
              pageToken,
            });
            items.push(...(data.items || []));
            pageToken = data.nextPageToken;
          } while (pageToken);
          return items;
        },
      };
    },
  };
}
