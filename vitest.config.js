import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    include: ["server/tests/**/*.test.js", "client/tests/**/*.test.jsx"],
  },
});
