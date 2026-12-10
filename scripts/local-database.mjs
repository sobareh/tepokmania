export function localDatabaseUrl(databaseUrl, schema = "tepokmania") {
  if (!databaseUrl || !URL.canParse(databaseUrl)) throw new Error("DATABASE_URL is missing or invalid.");
  const url = new URL(databaseUrl);
  if (url.protocol !== "mysql:" || !["127.0.0.1", "localhost"].includes(url.hostname.toLowerCase())
      || url.pathname !== "/tepokmania" || url.search || url.hash || process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new Error("This command requires the local Tepokmania MySQL database.");
  }
  if (!["tepokmania", "tepokmania_test", "tepokmania_e2e"].includes(schema)) throw new Error("Invalid local schema.");
  url.pathname = `/${schema}`;
  return url.toString();
}

export function assertLoopbackTestDatabase(databaseUrl, schema) {
  if (!databaseUrl || !URL.canParse(databaseUrl)) throw new Error("A loopback test database must be configured.");
  const url = new URL(databaseUrl);
  if (url.protocol !== "mysql:" || !["127.0.0.1", "localhost"].includes(url.hostname.toLowerCase())
      || url.pathname !== `/${schema}` || url.search || url.hash || process.env.VERCEL) {
    throw new Error("This test requires its dedicated loopback MySQL schema.");
  }
}
