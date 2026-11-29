// In-memory stand-in for Google OAuth, Calendar and Tasks (same interface as
// server/src/adapters/google.js). `plan` queues failures for the next calls.

const gErr = (status, reason) =>
  Object.assign(new Error("google " + status + " " + (reason || "")), {
    status,
    response: {
      status,
      data: { error: reason ? { errors: [{ reason }] } : undefined },
    },
  });
export const googleError = gErr;
export const invalidGrant = () =>
  Object.assign(new Error("invalid_grant"), {
    status: 400,
    response: { status: 400, data: { error: "invalid_grant" } },
  });

export function fakeGoogle() {
  let seq = 0;
  const next = (p) => p + ++seq;
  const now = () => new Date(Date.now() + seq).toISOString();
  const g = {
    calendars: new Map(), // calendarId -> Map(eventId -> event)
    taskLists: new Map(), // listId -> Map(taskId -> task)
    grant: null, // what the next code exchange returns
    authRequests: [],
    exchanges: [],
    revoked: [],
    plan: [], // [{ op, error, afterWrite }]
    refreshes: 0,
    rotateRefreshTo: null,
    revokedGrant: false,
    calls: [],
    async authUrl({ state, scopes }) {
      g.authRequests.push({ state, scopes });
      const url = new URL("https://accounts.google.test/o/oauth2/v2/auth");
      url.searchParams.set("state", state);
      url.searchParams.set("scope", scopes.join(" "));
      url.searchParams.set("access_type", "offline");
      return { url: url.href, codeVerifier: next("verifier-") };
    },
    async exchange({ code, codeVerifier }) {
      g.exchanges.push({ code, codeVerifier });
      if (code !== "good-code") throw invalidGrant();
      return { ...g.grant };
    },
    async revoke(token) {
      g.revoked.push(token);
    },
    tasksIn(listId) {
      return [...(g.taskLists.get(listId)?.values() || [])].filter(
        (t) => !t.deleted,
      );
    },
    session(creds, onTokens) {
      const call = async (op, fn) => {
        g.calls.push(op);
        if (g.revokedGrant) throw invalidGrant();
        if (!creds.accessToken || creds.expiry < Date.now()) {
          // Like google-auth-library: refresh, then report new tokens.
          g.refreshes++;
          creds.accessToken = next("access-");
          creds.expiry = Date.now() + 3600 * 1000;
          onTokens({
            access_token: creds.accessToken,
            expiry_date: creds.expiry,
            ...(g.rotateRefreshTo ? { refresh_token: g.rotateRefreshTo } : {}),
          });
        }
        const i = g.plan.findIndex((p) => p.op === op);
        if (i >= 0) {
          const [p] = g.plan.splice(i, 1);
          if (p.afterWrite) {
            await fn();
          }
          throw p.error;
        }
        return fn();
      };
      const list = (id) => {
        const l = g.taskLists.get(id);
        if (!l) throw gErr(404, "notFound");
        return l;
      };
      const cal = (id) => {
        const c = g.calendars.get(id);
        if (!c) throw gErr(404, "notFound");
        return c;
      };
      return {
        createCalendar: (body) =>
          call("createCalendar", async () => {
            const id = next("cal-") + "@group.calendar.google.test";
            g.calendars.set(id, new Map());
            g.lastCalendarBody = body;
            return id;
          }),
        deleteCalendar: (id) =>
          call("deleteCalendar", async () => {
            cal(id);
            g.calendars.delete(id);
          }),
        updateEvent: (calendarId, eventId, body) =>
          call("updateEvent", async () => {
            const c = cal(calendarId);
            if (!c.has(eventId)) throw gErr(404, "notFound");
            const e = { ...body, id: eventId, updated: now() };
            c.set(eventId, e);
            return e;
          }),
        insertEvent: (calendarId, body) =>
          call("insertEvent", async () => {
            const c = cal(calendarId);
            if (c.has(body.id)) throw gErr(409, "duplicate");
            const e = { ...body, updated: now() };
            c.set(body.id, e);
            return e;
          }),
        deleteEvent: (calendarId, eventId) =>
          call("deleteEvent", async () => {
            const c = cal(calendarId);
            if (!c.delete(eventId)) throw gErr(410, "deleted");
          }),
        createTaskList: (body) =>
          call("createTaskList", async () => {
            const id = next("list-");
            g.taskLists.set(id, new Map());
            g.lastListBody = body;
            return id;
          }),
        deleteTaskList: (id) =>
          call("deleteTaskList", async () => {
            list(id);
            g.taskLists.delete(id);
          }),
        insertTask: (listId, body) =>
          call("insertTask", async () => {
            const t = { ...body, id: next("task-"), updated: now() };
            list(listId).set(t.id, t);
            return t;
          }),
        patchTask: (listId, taskId, body) =>
          call("patchTask", async () => {
            const l = list(listId);
            const t = l.get(taskId);
            if (!t || t.deleted) throw gErr(404, "notFound");
            const merged = { ...t, ...body, updated: now() };
            l.set(taskId, merged);
            return merged;
          }),
        deleteTask: (listId, taskId) =>
          call("deleteTask", async () => {
            const l = list(listId);
            const t = l.get(taskId);
            if (!t || t.deleted) throw gErr(404, "notFound");
            l.set(taskId, { ...t, deleted: true, updated: now() });
          }),
        listTasks: (listId, { updatedMin } = {}) =>
          call("listTasks", async () =>
            [...list(listId).values()].filter(
              (t) => !updatedMin || t.updated >= updatedMin,
            ),
          ),
      };
    },
  };
  return g;
}
