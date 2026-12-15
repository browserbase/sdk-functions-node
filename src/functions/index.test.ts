import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";

import { deleteFunction, recoverFunction, FunctionApiError } from "./index.js";

const functionId = "00000000-0000-4000-8000-000000000001";
const resource = {
  id: functionId,
  projectId: "00000000-0000-4000-8000-000000000002",
  name: "example-function",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function environment(
  t: TestContext,
  values: Record<string, string | undefined>,
) {
  const previous = new Map(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

const operations = [
  {
    name: "delete",
    call: deleteFunction,
    method: "DELETE",
    suffix: "",
    response: () => new Response(null, { status: 204 }),
  },
  {
    name: "recover",
    call: recoverFunction,
    method: "POST",
    suffix: "/recover",
    response: () => Response.json(resource),
  },
];

describe("Function requests", () => {
  for (const operation of operations) {
    describe(operation.name, () => {
      const urlCases = [
        {
          name: "explicit override wins",
          override: "http://localhost:1001",
          env: "http://localhost:1002",
          extra: "http://localhost:1003",
          expected: "http://localhost:1001",
        },
        {
          name: "canonical environment variable wins over the unused alias",
          env: "http://localhost:1002",
          extra: "http://localhost:1003",
          expected: "http://localhost:1002",
        },
        {
          name: "empty override falls back to environment",
          override: "",
          env: "http://localhost:1002",
          expected: "http://localhost:1002",
        },
        {
          name: "empty environment falls back to default",
          env: "",
          expected: "https://api.browserbase.com",
        },
        {
          name: "unused alias does not change the default",
          extra: "http://localhost:1003",
          expected: "https://api.browserbase.com",
        },
        {
          name: "missing configuration uses the default",
          expected: "https://api.browserbase.com",
        },
        {
          name: "gateway prefix and trailing slashes are preserved correctly",
          override: "http://localhost:1001/gateway///",
          expected: "http://localhost:1001/gateway",
        },
      ];
      for (const testCase of urlCases) {
        it(testCase.name, async (t) => {
          environment(t, {
            BROWSERBASE_API_BASE_URL: testCase.env,
            BROWSERBASE_BASE_URL: testCase.extra,
            BROWSERBASE_API_KEY: "environment-key",
          });
          let requests = 0;
          await operation.call({
            functionId,
            ...(testCase.override === undefined
              ? {}
              : { baseUrl: testCase.override }),
            fetch: async (url, init) => {
              requests++;
              assert.equal(
                String(url),
                `${testCase.expected}/v1/functions/${functionId}${operation.suffix}`,
              );
              assert.equal(init?.method, operation.method);
              assert.equal(
                new Headers(init?.headers).get("x-bb-api-key"),
                "environment-key",
              );
              assert.equal(init?.body, undefined);
              return operation.response();
            },
          });
          assert.equal(requests, 1);
        });
      }

      it("encodes an ID as one path segment and uses an explicit API key", async (t) => {
        environment(t, { BROWSERBASE_API_KEY: "environment-key" });
        await operation.call({
          functionId: "a/b ?#%",
          apiKey: "explicit-key",
          baseUrl: "http://localhost:1001",
          fetch: async (url, init) => {
            assert.equal(
              String(url),
              `http://localhost:1001/v1/functions/a%2Fb%20%3F%23%25${operation.suffix}`,
            );
            assert.equal(
              new Headers(init?.headers).get("x-bb-api-key"),
              "explicit-key",
            );
            return operation.response();
          },
        });
      });

      it("rejects unsafe IDs without sending a request", async () => {
        for (const invalid of ["", " ", ".", ".."]) {
          await assert.rejects(
            operation.call({
              functionId: invalid,
              apiKey: "test-key",
              fetch: async () => {
                assert.fail("Unexpected request");
              },
            }),
            /Function ID/,
          );
        }
      });

      it("rejects missing credentials before fetching", async (t) => {
        environment(t, { BROWSERBASE_API_KEY: undefined });
        await assert.rejects(
          operation.call({
            functionId,
            fetch: async () => {
              assert.fail("Unexpected request");
            },
          }),
          /Missing Browserbase API key/,
        );
      });

      it("exposes structured HTTP errors with a parsed message", async () => {
        for (const status of [400, 401, 403, 404, 409, 500]) {
          const response = Response.json(
            { message: "Example failure", error: "Fallback error" },
            { status },
          );
          await assert.rejects(
            operation.call({
              functionId,
              apiKey: "test-key",
              fetch: async () => response,
            }),
            (error) => {
              assert.ok(error instanceof FunctionApiError);
              assert.equal(error.status, status);
              assert.match(error.message, /Example failure/);
              assert.ok(error.message.includes(`HTTP ${status}`));
              assert.doesNotMatch(error.message, /Fallback error|\{"message"/);
              assert.ok(response.bodyUsed);
              return true;
            },
          );
        }
      });

      it("handles text, empty, malformed, and HTML error bodies", async () => {
        const cases = [
          {
            response: Response.json({ error: "Forbidden" }, { status: 403 }),
            message: "Forbidden",
          },
          {
            response: Response.json(
              { message: 123, error: "Forbidden" },
              { status: 403 },
            ),
            message: "Forbidden",
          },
          {
            response: new Response("not allowed", { status: 403 }),
            message: "not allowed",
          },
          {
            response: new Response("", {
              status: 502,
              statusText: "Bad Gateway",
            }),
            message: "Bad Gateway",
          },
          {
            response: new Response("<html>proxy details</html>", {
              status: 502,
              statusText: "Bad Gateway",
            }),
            message: "Bad Gateway",
          },
          {
            response: Response.json(
              { other: "private payload" },
              { status: 500 },
            ),
            message: "Request failed",
          },
        ];
        for (const { response, message } of cases) {
          await assert.rejects(
            operation.call({
              functionId,
              apiKey: "test-key",
              fetch: async () => response,
            }),
            (error) => {
              assert.ok(error instanceof FunctionApiError);
              assert.ok(error.message.endsWith(message));
              assert.doesNotMatch(
                error.message,
                /proxy details|private payload/,
              );
              return true;
            },
          );
        }
      });
    });
  }

  it("accepts an empty 204 deletion response without reading JSON", async () => {
    const response = new Response(null, { status: 204 });
    assert.equal(
      await deleteFunction({
        functionId,
        apiKey: "test-key",
        fetch: async () => response,
      }),
      undefined,
    );
  });

  it("rejects the obsolete delete boolean contract", async () => {
    await assert.rejects(
      deleteFunction({
        functionId,
        apiKey: "test-key",
        fetch: async () => Response.json({ deleted: true }),
      }),
      /expected HTTP 204/,
    );
  });

  it("returns the Function for successful and repeated recovery", async () => {
    const options = {
      functionId,
      apiKey: "test-key",
      fetch: async () => Response.json(resource),
    };
    assert.deepEqual(await recoverFunction(options), resource);
    assert.deepEqual(await recoverFunction(options), resource);
  });

  it("rejects invalid recovery resources without echoing their contents", async () => {
    for (const body of [
      {},
      { recovered: true },
      { data: resource },
      { ...resource, id: "invalid" },
      { ...resource, createdAt: "invalid" },
      { ...resource, name: "" },
    ]) {
      await assert.rejects(
        recoverFunction({
          functionId,
          apiKey: "test-key",
          fetch: async () => Response.json(body),
        }),
        /expected HTTP 200 with a Function resource/,
      );
    }
  });

  it("reports empty and non-JSON recovery responses clearly", async () => {
    for (const response of [
      new Response(null, { status: 204 }),
      new Response("<html>private</html>", { status: 200 }),
    ]) {
      await assert.rejects(
        recoverFunction({
          functionId,
          apiKey: "test-key",
          fetch: async () => response,
        }),
        (error) => {
          assert.ok(error instanceof Error);
          assert.match(
            error.message,
            /expected HTTP 200 with a Function resource/,
          );
          assert.doesNotMatch(error.message, /private|Unexpected end/);
          return true;
        },
      );
    }
  });
});
