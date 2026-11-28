import {
  configureStore,
  createAsyncThunk,
  createSlice,
} from "@reduxjs/toolkit";
import { api } from "../services/api.js";

/* ── connection (unchanged) ──────────────────────────────────────── */

export const checkConnection = createAsyncThunk(
  "connection/check",
  async () => {
    const { data } = await api.get("/ready");
    if (data?.status !== "ready") throw new Error("Workspace unavailable");
  },
  { condition: (_, { getState }) => getState().connection !== "checking" },
);

const connection = createSlice({
  name: "connection",
  initialState: "idle",
  reducers: {},
  extraReducers: (builder) =>
    builder
      .addCase(checkConnection.pending, () => "checking")
      .addCase(checkConnection.fulfilled, () => "ready")
      .addCase(checkConnection.rejected, () => "unavailable"),
});

/* ── auth ─────────────────────────────────────────────────────────── */

export const login = createAsyncThunk("auth/login", async (credentials) => {
  const { data } = await api.post("/auth/login", credentials);
  return data.user;
});

export const refreshSession = createAsyncThunk(
  "auth/refresh",
  async () => {
    const { data } = await api.post("/auth/refresh");
    return data.user;
  },
  { condition: (_, { getState }) => getState().auth.refreshing !== true },
);

export const fetchMe = createAsyncThunk("auth/me", async () => {
  const { data } = await api.get("/auth/me");
  return data.user;
});

export const logout = createAsyncThunk("auth/logout", async () => {
  await api.post("/auth/logout");
});

export const forgotPassword = createAsyncThunk(
  "auth/forgotPassword",
  async (email) => {
    await api.post("/auth/forgot-password", { email });
  },
);

export const resetPassword = createAsyncThunk(
  "auth/resetPassword",
  async ({ token, password }) => {
    await api.post("/auth/reset-password", { token, password });
  },
);

const auth = createSlice({
  name: "auth",
  initialState: {
    user: null,
    status: "idle", // idle | loading | ready | failed
    refreshing: false,
    error: null,
  },
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) =>
    builder
      // login
      .addCase(login.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(login.fulfilled, (state, action) => {
        state.status = "ready";
        state.user = action.payload;
      })
      .addCase(login.rejected, (state, action) => {
        state.status = "failed";
        state.user = null;
        state.error = action.error?.message || "Login failed";
      })
      // refresh
      .addCase(refreshSession.pending, (state) => {
        state.refreshing = true;
      })
      .addCase(refreshSession.fulfilled, (state, action) => {
        state.refreshing = false;
        state.status = "ready";
        state.user = action.payload;
      })
      .addCase(refreshSession.rejected, (state) => {
        state.refreshing = false;
        state.status = "failed";
        state.user = null;
      })
      // me
      .addCase(fetchMe.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchMe.fulfilled, (state, action) => {
        state.status = "ready";
        state.user = action.payload;
      })
      .addCase(fetchMe.rejected, (state) => {
        state.status = "failed";
        state.user = null;
      })
      // logout
      .addCase(logout.fulfilled, (state) => {
        state.status = "idle";
        state.user = null;
      })
      .addCase(logout.rejected, (state) => {
        state.status = "idle";
        state.user = null;
      }),
});

export const { clearAuthError } = auth.actions;

/* ── dashboard ────────────────────────────────────────────────────── */

export const fetchDashboard = createAsyncThunk(
  "dashboard/fetch",
  async () => {
    const { data } = await api.get("/dashboard");
    return data.dashboard;
  },
  { condition: (_, { getState }) => getState().dashboard.status !== "loading" },
);

const dashboardInitial = { status: "idle", data: null, selectedChildId: null };
const dashboard = createSlice({
  name: "dashboard",
  initialState: dashboardInitial,
  reducers: {
    selectChild(state, action) {
      if (state.data?.children?.some((c) => c.id === action.payload))
        state.selectedChildId = action.payload;
    },
  },
  extraReducers: (builder) =>
    builder
      .addCase(fetchDashboard.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchDashboard.fulfilled, (state, action) => {
        state.status = "ready";
        state.data = action.payload;
        const kids = action.payload.children || [];
        if (!kids.some((c) => c.id === state.selectedChildId))
          state.selectedChildId = kids[0]?.id || null;
      })
      .addCase(fetchDashboard.rejected, (state) => {
        state.status = "failed";
      })
      .addCase(logout.fulfilled, () => dashboardInitial)
      .addCase(logout.rejected, () => dashboardInitial),
});

export const { selectChild } = dashboard.actions;

/* ── sessions ─────────────────────────────────────────────────────── */

const apiError = (error) =>
  error.response?.data?.error
    ? error.response.data
    : { error: error.response ? "request_failed" : "network_error" };

export const fetchSessions = createAsyncThunk(
  "sessions/fetch",
  async (range) => {
    const { data } = await api.get("/sessions", { params: range });
    return data.sessions;
  },
);

const mutation = (type, send) =>
  createAsyncThunk(
    type,
    async (arg, { dispatch, getState, rejectWithValue }) => {
      try {
        const result = await send(arg);
        const { range } = getState().sessions;
        if (range) dispatch(fetchSessions(range));
        dispatch(fetchDashboard());
        return result;
      } catch (error) {
        return rejectWithValue(apiError(error));
      }
    },
  );

export const createSession = mutation("sessions/create", async (body) => {
  const { data } = await api.post("/sessions", body);
  return data.sessions;
});
export const updateSession = mutation(
  "sessions/update",
  async ({ id, ...body }) => {
    const { data } = await api.patch("/sessions/" + id, body);
    return data.session;
  },
);
export const cancelSession = mutation(
  "sessions/cancel",
  async ({ id, ...body }) => {
    const { data } = await api.post("/sessions/" + id + "/cancel", body);
    return data.session;
  },
);

const sessionsInitial = {
  status: "idle",
  items: [],
  range: null,
  requestId: null,
};
const sessions = createSlice({
  name: "sessions",
  initialState: sessionsInitial,
  reducers: {},
  extraReducers: (builder) =>
    builder
      .addCase(fetchSessions.pending, (state, action) => {
        state.status = "loading";
        state.range = action.meta.arg;
        state.requestId = action.meta.requestId;
      })
      .addCase(fetchSessions.fulfilled, (state, action) => {
        // Ignore responses for a range the user has already moved away from.
        if (action.meta.requestId !== state.requestId) return;
        state.status = "ready";
        state.items = action.payload;
      })
      .addCase(fetchSessions.rejected, (state, action) => {
        if (action.meta.requestId !== state.requestId) return;
        state.status = "failed";
      })
      .addCase(logout.fulfilled, () => sessionsInitial)
      .addCase(logout.rejected, () => sessionsInitial),
});

/* ── store ────────────────────────────────────────────────────────── */

export const createStore = () =>
  configureStore({
    reducer: {
      connection: connection.reducer,
      auth: auth.reducer,
      dashboard: dashboard.reducer,
      sessions: sessions.reducer,
    },
  });
