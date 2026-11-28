import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

// Shared with the seeded E2E server and the login specs; workers inherit it.
process.env.E2E_SEED_PASSWORD ||= randomBytes(18).toString("base64url");

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.js",
  workers: 1,
  // Signing in several accounts per journey can be slow on a busy machine.
  expect: { timeout: 10000 },
  use: {
    baseURL: "http://127.0.0.1:5189",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: [
    {
      command: "node e2e/start.js",
      url: "http://127.0.0.1:4319/api/v1/ready",
      timeout: 120000,
    },
    {
      command: "npm run dev --workspace client -- --port 5189",
      env: { PORT: "4319" },
      url: "http://127.0.0.1:5189",
      timeout: 120000,
    },
  ],
});
