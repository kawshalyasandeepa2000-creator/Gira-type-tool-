const { spawnSync } = require("node:child_process");

const result = spawnSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build", "--webpack", ...process.argv.slice(2)],
  { env: { ...process.env, NODE_ENV: "production" }, stdio: "inherit" },
);

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
