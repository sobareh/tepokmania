import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const resolveRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": resolveRoot("./"), "server-only": resolveRoot("./tests/server-only.ts") } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      { extends: true, test: { name: "integration", include: ["tests/integration/**/*.test.ts"], fileParallelism: false, testTimeout: 20_000 } },
    ],
  },
});
