import { defineConfig } from "prisma/config";
import { databaseConnectionMode, parseDatabaseAddress } from "./lib/db/options";
import { loadEnvironment } from "./scripts/environment.mjs";

loadEnvironment(process.env.NODE_ENV === "test" ? "test" : process.env.NODE_ENV === "production" ? "production" : "development");

function datasourceUrl() {
  const verified = process.env.TPK_VERIFIED_PRISMA_URL;
  if (verified) {
    const invalid = "Prisma DDL requires a verified target from db:deploy.";
    if (!URL.canParse(verified)) throw new Error(invalid);
    const url = new URL(verified);
    const address = new URL(url);
    address.search = "";
    const mode = databaseConnectionMode(parseDatabaseAddress(address.toString()));
    if (mode === "local" && !url.search) {
      url.hostname = "127.0.0.1";
      return url.toString();
    }
    if (mode === "tls" && url.searchParams.size === 2 && url.searchParams.get("sslaccept") === "strict" && url.searchParams.get("sslcert")) {
      return verified;
    }
    throw new Error(invalid);
  }
  try {
    const local = parseDatabaseAddress(process.env.DATABASE_URL);
    if (databaseConnectionMode(local) === "local") {
      local.url.hostname = "127.0.0.1";
      return local.url.toString();
    }
  } catch {
    // Client generation works without a datasource URL.
  }
  return undefined;
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: datasourceUrl() },
});
