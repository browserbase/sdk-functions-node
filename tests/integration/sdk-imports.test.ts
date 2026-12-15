import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { promisify } from "node:util";

import { getTarballPath } from "./helpers.js";

const execute = promisify(execFile);

describe("SDK package imports", () => {
  let directory: string;

  before(() => {
    directory = mkdtempSync(join(tmpdir(), "bb-sdk-imports-"));
    writeFileSync(
      join(directory, "package.json"),
      JSON.stringify({ name: "sdk-import-test", private: true }),
    );
    execFileSync(
      "npm",
      ["install", "--no-audit", "--no-fund", getTarballPath()],
      {
        cwd: directory,
        stdio: "pipe",
      },
    );
  });

  after(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  for (const format of ["esm", "cjs"] as const) {
    const importSdk =
      format === "esm"
        ? 'await import("@browserbasehq/sdk-functions")'
        : 'require("@browserbasehq/sdk-functions")';

    async function run(source: string, environment: NodeJS.ProcessEnv = {}) {
      const filename = format === "esm" ? "index.mjs" : "index.cjs";
      writeFileSync(
        join(directory, filename),
        `(async () => { ${source} })().catch(error => { console.error(error); process.exitCode = 1; });`,
      );
      const env = { ...process.env, ...environment };
      // Test the public default, independent of the surrounding test runner.
      if (!environment["BB_FUNCTIONS_PHASE"]) delete env["BB_FUNCTIONS_PHASE"];
      return execute(process.execPath, [filename], {
        cwd: directory,
        env,
        timeout: 10_000,
      });
    }

    it(`${format}: management calls work without starting the runtime`, async () => {
      const resource = {
        id: "00000000-0000-4000-8000-000000000001",
        projectId: "00000000-0000-4000-8000-000000000002",
        name: "import-regression",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      };
      const requests: string[] = [];
      const server = createServer((request, response) => {
        const route = `${request.method} ${request.url}`;
        requests.push(route);
        if (route === `DELETE /v1/functions/${resource.id}`) {
          response.writeHead(204).end();
        } else if (route === `POST /v1/functions/${resource.id}/recover`) {
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify(resource));
        } else {
          response.writeHead(500).end("Unexpected runtime request");
        }
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const host = `127.0.0.1:${address.port}`;
      try {
        const { stdout, stderr } = await run(
          `const { deleteFunction, recoverFunction } = ${importSdk};
           const options = ${JSON.stringify({ functionId: resource.id, apiKey: "local-test", baseUrl: `http://${host}` })};
           if (await deleteFunction(options) !== undefined) throw new Error("Expected void deletion");
           const recovered = await recoverFunction(options);
           if (recovered.id !== options.functionId) throw new Error("Unexpected recovered Function");
           console.log("MANAGEMENT_OK");`,
          // Even a host with a runtime endpoint must allow management-only use.
          { AWS_LAMBDA_RUNTIME_API: host },
        );
        assert.match(stdout, /MANAGEMENT_OK/);
        assert.equal(stderr, "");
        assert.deepEqual(requests, [
          `DELETE /v1/functions/${resource.id}`,
          `POST /v1/functions/${resource.id}/recover`,
        ]);
      } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    for (const phase of ["runtime", "introspect"] as const) {
      it(`${format}: defineFn starts one loop only in runtime phase (${phase})`, async () => {
        const { stdout, stderr } = await run(
          `let polls = 0;
           globalThis.fetch = async (url) => {
             if (url !== "http://127.0.0.1:14113/2018-06-01/runtime/invocation/next") {
               throw new Error("Unexpected runtime URL: " + url);
             }
             polls++;
             // Model a pending long poll without keeping the child process alive.
             return new Promise(() => {});
           };
           const { defineFn, functionsRegistry } = ${importSdk};
           if (polls !== 0) throw new Error("Import started the runtime");
           defineFn("first", async () => ({ ok: true }));
           defineFn("second", async () => ({ ok: true }));
           if (functionsRegistry.size !== 2) throw new Error("Functions were not registered");
           if (polls !== ${phase === "runtime" ? 1 : 0}) throw new Error("Unexpected loop count: " + polls);
           console.log("REGISTRATION_OK");`,
          {
            NODE_ENV: "production",
            AWS_LAMBDA_RUNTIME_API: "127.0.0.1:14113",
            ...(phase === "introspect" ? { BB_FUNCTIONS_PHASE: phase } : {}),
          },
        );
        assert.match(stdout, /REGISTRATION_OK/);
        assert.equal(stderr, "");
      });
    }
  }
});
