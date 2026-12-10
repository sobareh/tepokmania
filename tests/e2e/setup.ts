import { spawnSync } from "node:child_process";

export default function setup() {
  const result = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/reset-e2e.ts"], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Failed to prepare the local E2E schema.");
}
