import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // `bun run test:coverage`; figures are reported in docs/technical-evaluation.md
    coverage: { provider: "v8", include: ["src/lib/**"], reporter: ["text", "json-summary"], reportsDirectory: "coverage" },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
