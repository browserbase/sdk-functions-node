import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../helpers.js";

const CLI = join(PROJECT_ROOT, "dist", "cli.js");

function run(args: string[]) {
  return spawnSync("node", [CLI, ...args], { encoding: "utf-8" });
}

describe("bb deprecation warning", () => {
  it("prints the warning to stderr and keeps stdout clean", () => {
    const { version } = JSON.parse(
      readFileSync(join(PROJECT_ROOT, "package.json"), "utf-8"),
    ) as { version: string };
    const result = run(["--version"]);

    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), version);
    assert.match(result.stderr, /`bb` CLI .* is deprecated/);
    assert.match(result.stderr, /2\.0\.0/);
    assert.match(result.stderr, /npm i -g browse/);
    assert.match(result.stderr, /browse functions init/);
  });

  it("does not change exit codes for failing commands", () => {
    const result = run(["not-a-command"]);

    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /is deprecated/);
  });
});
