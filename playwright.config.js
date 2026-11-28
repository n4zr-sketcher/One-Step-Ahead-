import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.js",
  workers: 1,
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
      command: "npm run dev:client -- --port 5189",
      env: { PORT: "4319" },
      url: "http://127.0.0.1:5189",
      timeout: 120000,
    },
  ],
});
