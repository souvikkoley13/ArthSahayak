import path from "node:path";
import { defineConfig } from "vitest/config";

// Unit tests for the pure logic in lib/ (QR rules, diary maths, wishlist timing, the API contract). No DOM needed:
// tests/helpers.ts gives them a fake window + localStorage.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
