import nextEnvironment from "@next/env";

export function loadEnvironment(mode, directory = process.cwd()) {
  const previousMode = process.env.NODE_ENV;
  process.env.NODE_ENV = mode;
  try {
    nextEnvironment.loadEnvConfig(directory, mode === "development", {
      info() {},
      warn() {},
      error() { throw new Error("Could not load the environment configuration."); },
    });
  } finally {
    if (previousMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousMode;
  }
}
