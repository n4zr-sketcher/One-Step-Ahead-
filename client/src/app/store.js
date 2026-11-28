import {
  configureStore,
  createAsyncThunk,
  createSlice,
} from "@reduxjs/toolkit";
import { api } from "../services/api.js";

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

export const createStore = () =>
  configureStore({ reducer: { connection: connection.reducer } });
