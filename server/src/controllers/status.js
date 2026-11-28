import { isReady } from "../services/readiness.js";

export function health(_req, res) {
  res.json({ status: "ok" });
}

export async function readiness(_req, res) {
  const ready = await isReady();
  res
    .status(ready ? 200 : 503)
    .json({ status: ready ? "ready" : "unavailable" });
}
