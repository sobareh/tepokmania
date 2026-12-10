import { spawnSync } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { assertLoopbackTestDatabase } from "../../scripts/local-database.mjs";

it("loads Next.js environment precedence and keeps mode-specific files separate", async () => {
  const parent = await realpath(tmpdir());
  const directory = await mkdtemp(join(parent, "tepokmania-env-test-"));
  const script = new URL("../../scripts/environment.mjs", import.meta.url).href;
  try {
    await writeFile(join(directory, ".env"), "TPK_ENV_LAYER=base\nTPK_ENV_SHELL=base\n");
    await writeFile(join(directory, ".env.local"), "TPK_ENV_LAYER=shared\nTPK_ENV_LOCAL_ONLY=yes\n");
    await writeFile(join(directory, ".env.production.local"), "TPK_ENV_LAYER=production\nTPK_ENV_SHELL=production\n");
    await writeFile(join(directory, ".env.test.local"), "TPK_ENV_LAYER=test\n");
    const isolated = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("TPK_ENV_") && key !== "__NEXT_PROCESSED_ENV"));
    for (const [mode, local] of [["production", "yes"], ["development", "yes"], ["test", null]] as const) {
      const command = `import { loadEnvironment } from '${script}'; loadEnvironment('${mode}'); process.stdout.write(JSON.stringify([process.env.TPK_ENV_LAYER, process.env.TPK_ENV_SHELL, process.env.TPK_ENV_LOCAL_ONLY]));`;
      const result = spawnSync(process.execPath, ["--input-type=module", "-e", command], {
        cwd: directory,
        env: { ...isolated, NODE_ENV: "test", TPK_ENV_SHELL: "shell" },
        encoding: "utf8",
      });
      expect(result.status, result.stderr).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual([mode === "development" ? "shared" : mode, "shell", local]);
    }
  } finally {
    if (dirname(await realpath(directory)) === parent) await rm(directory, { recursive: true });
  }
});

it("rejects a remote runtime URL even if it uses the name of a test schema", () => {
  expect(() => assertLoopbackTestDatabase("mysql://test:placeholder@db.example.net/tepokmania_test", "tepokmania_test")).toThrow("loopback");
  expect(() => assertLoopbackTestDatabase("mysql://test:placeholder@127.0.0.1/tepokmania_test", "tepokmania_test")).not.toThrow();
});
