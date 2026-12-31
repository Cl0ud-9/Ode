import { defineConfig } from "vitest/config";

// Unit tests live in test/; the browser tests in e2e/ are run by Playwright (npm run test:e2e).
export default defineConfig({ test: { include: ["test/**/*.test.{ts,mjs}"] } });
