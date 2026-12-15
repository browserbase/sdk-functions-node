import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

// Shell ** expansion differs between platforms and can silently omit test files.
function discover(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? discover(path)
      : entry.name.endsWith(".test.js")
        ? [path]
        : [];
  });
}

const [directory, ...options] = process.argv.slice(2);
assert.ok(directory, "Provide the compiled test directory");
const files = discover(directory).sort();
assert.ok(files.length, `No test files found in ${directory}`);
const result = spawnSync(process.execPath, ["--test", ...options, ...files], {
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
