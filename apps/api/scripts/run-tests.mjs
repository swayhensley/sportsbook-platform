import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function collectTests(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) return collectTests(path);
    return entry.endsWith(".test.ts") ? [path] : [];
  });
}

const requestedFiles = process.argv.slice(2);
const testFiles = requestedFiles.length > 0 ? requestedFiles.map((file) => join(process.cwd(), file)) : collectTests(join(process.cwd(), "src", "test"));
if (testFiles.length === 0) {
  console.error("No API test files found");
  process.exit(1);
}

const result = spawnSync(process.execPath, [
  "--import",
  "tsx",
  "--import",
  "./src/test/setup-env.ts",
  "--import",
  "./src/test/teardown.ts",
  "--test",
  // Run integration files one at a time. They share a single Postgres, and
  // admin-api.integration's "bets today" aggregates race other files' fixtures
  // under parallel execution (pre-existing flake, unrelated to OTP). Serial
  // execution makes the suite deterministic regardless of runner core count.
  "--test-concurrency=1",
  ...testFiles,
], { stdio: "inherit", env: { ...process.env, NODE_ENV: "test" } });

process.exit(result.status ?? 1);

