import { defineConfig } from "prisma/config";
import { parseDatabaseAddress } from "./lib/db/options";
import { loadEnvironment } from "./scripts/environment.mjs";

loadEnvironment(process.env.NODE_ENV === "test" ? "test" : process.env.NODE_ENV === "production" ? "production" : "development");

function datasourceUrl() {
  const verified = process.env.TPK_VERIFIED_PRISMA_URL;
  if (verified) {
    if (!URL.canParse(verified)) throw new Error("Prisma DDL requires the verified TLS deployment workflow.");
    const url = new URL(verified);
    if (url.protocol !== "mysql:" || url.searchParams.get("sslaccept") !== "strict" || !url.searchParams.get("sslcert")) {
      throw new Error("Prisma DDL requires the verified TLS deployment workflow.");
    }
    return verified;
  }
  try {
    const local = parseDatabaseAddress(process.env.DATABASE_URL);
    if (local.loopback) return local.url.toString();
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
