import axios from "axios";

export const api = axios.create({
  baseURL: "/api/v1",
  withCredentials: true,
  timeout: 6000,
  headers: { "X-School-Request": "1" },
});

/* ── Coordinated silent refresh on 401 ───────────────────────────── */

let refreshPromise = null;

api.interceptors.response.use(undefined, async (error) => {
  const original = error.config;
  if (
    error.response?.status === 401 &&
    !original._retry &&
    !original.url.includes("/auth/login") &&
    !original.url.includes("/auth/refresh")
  ) {
    original._retry = true;
    if (!refreshPromise) {
      refreshPromise = api.post("/auth/refresh").finally(() => {
        refreshPromise = null;
      });
    }
    try {
      await refreshPromise;
      return api(original);
    } catch {
      return Promise.reject(error);
    }
  }
  return Promise.reject(error);
});
