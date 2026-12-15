// Exercise the built SDK and CLI against real local Core routes, never mocked responses.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const fixturePath = process.env.FUNCTIONS_LOCAL_FIXTURES;
assert.ok(
  fixturePath,
  "Set FUNCTIONS_LOCAL_FIXTURES to a synthetic local fixture JSON file.",
);
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const base = new URL(fixture.apiUrl);
assert.equal(base.protocol, "http:");
assert.ok(
  ["127.0.0.1", "[::1]"].includes(base.hostname),
  "Only literal loopback API addresses are allowed.",
);
assert.equal(base.username + base.password + base.search + base.hash, "");
assert.equal(base.pathname, "/");
for (const key of [
  "functionId",
  "cliFunctionId",
  "expiredFunctionId",
  "conflictFunctionId",
]) {
  assert.match(fixture[key], /^[0-9a-f-]{36}$/i);
}
assert.ok(fixture.apiKey && fixture.otherApiKey);

const results = [];
const execute = promisify(execFile);
const cwd = await mkdtemp(join(tmpdir(), "sdk-functions-local-"));
const cliPath = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));
let unexpectedRequests = 0;
const trap = createServer((_request, response) => {
  unexpectedRequests++;
  response.writeHead(500).end();
});
const proxy = createServer(async (request, response) => {
  try {
    assert.ok(
      request.url.startsWith("/gateway/"),
      "SDK lost the gateway prefix",
    );
    const upstream = await fetch(
      new URL(request.url.slice("/gateway".length), base),
      {
        method: request.method,
        headers: { "x-bb-api-key": request.headers["x-bb-api-key"] ?? "" },
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      },
    );
    response.writeHead(upstream.status, {
      "content-type":
        upstream.headers.get("content-type") ?? "application/json",
    });
    response.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    response.writeHead(502).end("Local gateway forwarding failed");
  }
});
async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}
const trapUrl = await listen(trap);
const gatewayUrl = `${await listen(proxy)}/gateway/`;
// Exercise ordinary SDK imports; the introspection phase used to hide runtime startup.
delete process.env.BB_FUNCTIONS_PHASE;
process.env.AWS_LAMBDA_RUNTIME_API = new URL(trapUrl).host;
process.env.BROWSERBASE_API_KEY = fixture.apiKey;
process.env.BROWSERBASE_API_BASE_URL = gatewayUrl;
process.env.BROWSERBASE_BASE_URL = trapUrl;
const { deleteFunction, recoverFunction, FunctionApiError } = await import(
  "../../dist/index.js"
);

async function check(name, action) {
  await action();
  results.push({ name, passed: true });
  console.log(`PASS ${name}`);
}
async function get(id) {
  return fetch(new URL(`/v1/functions/${id}`, base), {
    headers: { "x-bb-api-key": fixture.apiKey },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
}
async function httpError(action, status) {
  await assert.rejects(action, (error) => {
    assert.ok(error instanceof FunctionApiError);
    assert.equal(error.status, status);
    return true;
  });
}
async function cli(
  command,
  id,
  { status = 0, apiKey = fixture.apiKey, extra = [], environment = {} } = {},
) {
  let result;
  try {
    result = {
      ...(await execute(process.execPath, [cliPath, command, id, ...extra], {
        cwd,
        timeout: 30_000,
        env: {
          PATH: process.env.PATH,
          BROWSERBASE_API_KEY: apiKey,
          BROWSERBASE_API_BASE_URL: gatewayUrl,
          BROWSERBASE_BASE_URL: trapUrl,
          NO_COLOR: "1",
          ...environment,
        },
      })),
      code: 0,
    };
  } catch (error) {
    result = error;
  }
  assert.equal(result.code, status, result.stderr);
  assert.doesNotMatch(result.stderr, /\n\s+at |\{"statusCode"/);
  return result;
}

try {
  await check("fixtures belong to the synthetic test namespace", async () => {
    for (const id of [fixture.functionId, fixture.cliFunctionId]) {
      const response = await get(id);
      assert.equal(response.status, 200);
      assert.match((await response.json()).name, /^sdk-contract-/);
    }
  });
  await check("SDK: wrong project receives 404", async () => {
    for (const call of [deleteFunction, recoverFunction]) {
      await httpError(
        call({ functionId: fixture.functionId, apiKey: fixture.otherApiKey }),
        404,
      );
    }
    assert.equal((await get(fixture.functionId)).status, 200);
  });
  await check(
    "SDK: delete accepts real 204 through a prefixed gateway",
    async () => {
      assert.equal(
        await deleteFunction({ functionId: fixture.functionId }),
        undefined,
      );
      assert.equal((await get(fixture.functionId)).status, 404);
    },
  );
  await check("SDK: repeated delete reports 404", () =>
    httpError(deleteFunction({ functionId: fixture.functionId }), 404),
  );
  await check("SDK: recovery returns the real Function", async () => {
    const result = await recoverFunction({ functionId: fixture.functionId });
    assert.equal(result.id, fixture.functionId);
    assert.match(result.name, /^sdk-contract-/);
    assert.equal(typeof result.projectId, "string");
    assert.equal(typeof result.createdAt, "string");
    assert.equal(typeof result.updatedAt, "string");
  });
  await check("SDK: repeated recovery returns the same Function", async () => {
    assert.equal(
      (await recoverFunction({ functionId: fixture.functionId })).id,
      fixture.functionId,
    );
  });
  await check("SDK: expired recovery reports 404", () =>
    httpError(recoverFunction({ functionId: fixture.expiredFunctionId }), 404),
  );
  await check("SDK: conflicting recovery reports 409", () =>
    httpError(recoverFunction({ functionId: fixture.conflictFunctionId }), 409),
  );
  await check("SDK: invalid credentials report 401", () =>
    httpError(
      deleteFunction({
        functionId: fixture.functionId,
        apiKey: "synthetic-invalid-key",
      }),
      401,
    ),
  );
  await check("SDK: malformed UUID reports 400", () =>
    httpError(deleteFunction({ functionId: "not-a-uuid" }), 400),
  );
  await check(
    "CLI: delete succeeds and removes the Function from reads",
    async () => {
      const result = await cli("delete", fixture.cliFunctionId);
      assert.match(result.stdout, /✓ Function deleted/);
      assert.equal((await get(fixture.cliFunctionId)).status, 404);
    },
  );
  await check("CLI: repeated delete exits 1 with a readable 404", async () => {
    assert.match(
      (await cli("delete", fixture.cliFunctionId, { status: 1 })).stderr,
      /HTTP 404.*Function not found/,
    );
  });
  await check(
    "CLI: recovery and repeated recovery both report success",
    async () => {
      for (let i = 0; i < 2; i++) {
        assert.match(
          (await cli("recover", fixture.cliFunctionId)).stdout,
          /✓ Function recovered/,
        );
      }
    },
  );
  await check(
    "CLI: --api-url overrides conflicting environment variables",
    async () => {
      assert.match(
        (
          await cli("recover", fixture.cliFunctionId, {
            extra: ["--api-url", gatewayUrl],
            environment: { BROWSERBASE_API_BASE_URL: trapUrl },
          })
        ).stdout,
        /✓ Function recovered/,
      );
    },
  );
  await check(
    "CLI: 401, expired 404, conflict 409, and malformed 400 exit nonzero",
    async () => {
      for (const [id, status, apiKey] of [
        [fixture.cliFunctionId, 401, "synthetic-invalid-key"],
        [fixture.expiredFunctionId, 404, fixture.apiKey],
        [fixture.conflictFunctionId, 409, fixture.apiKey],
        ["not-a-uuid", 400, fixture.apiKey],
      ]) {
        assert.ok(
          (await cli("recover", id, { status: 1, apiKey })).stderr.includes(
            `HTTP ${status}`,
          ),
        );
      }
    },
  );
  await check(
    "both lifecycle Functions finish active; unused URL alias receives no requests",
    async () => {
      assert.equal((await get(fixture.functionId)).status, 200);
      assert.equal((await get(fixture.cliFunctionId)).status, 200);
      assert.equal(unexpectedRequests, 0);
    },
  );
  console.log(`${results.length} local Core contract scenarios passed`);
} finally {
  await Promise.all([
    new Promise((resolve) => proxy.close(resolve)),
    new Promise((resolve) => trap.close(resolve)),
  ]);
  await rm(cwd, { recursive: true, force: true });
  if (process.env.FUNCTIONS_LOCAL_RESULTS) {
    await writeFile(
      process.env.FUNCTIONS_LOCAL_RESULTS,
      JSON.stringify({ apiUrl: base.origin, results }, null, 2),
    );
  }
}
