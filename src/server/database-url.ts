export function databaseUrl() {
  const { DATABASE_URL, DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = process.env;
  if (DATABASE_URL) return DATABASE_URL;
  if (!DB_HOST || !DB_NAME || !DB_USER || DB_PASSWORD === undefined) return undefined;
  const url = new URL("mysql://localhost");
  url.hostname = DB_HOST;
  url.port = DB_PORT || "3306";
  url.username = DB_USER;
  url.password = DB_PASSWORD;
  url.pathname = "/" + encodeURIComponent(DB_NAME);
  return url.href;
}
