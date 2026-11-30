import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const envPath = new URL("../.env", import.meta.url);
export default defineConfig(() => {
  // Read server settings without applying its NODE_ENV to the client build.
  const local = existsSync(envPath)
    ? parseEnv(readFileSync(envPath, "utf8"))
    : {};
  const port = process.env.PORT || local.PORT || "4000";
  const zone =
    process.env.SCHOOL_TIMEZONE || local.SCHOOL_TIMEZONE || "Asia/Kolkata";
  return {
    define: { "import.meta.env.VITE_SCHOOL_TIMEZONE": JSON.stringify(zone) },
    plugins: [react(), tailwindcss()],
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: { "/api": "http://127.0.0.1:" + port },
    },
  };
});
