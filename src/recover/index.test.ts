import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { recoverFunction } from "./index.js";

describe("recoverFunction", () => {
  it("sends an authenticated, encoded POST and preserves the result", async () => {
    const requests: Array<{
      apiKey: string | null;
      method: string;
      url: string;
    }> = [];
    const responses = [true, false];
    const fetchImplementation: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      requests.push({
        apiKey: headers.get("x-bb-api-key"),
        method: init?.method ?? "GET",
        url: String(input),
      });
      return Response.json({ recovered: responses.shift() });
    };

    const options = {
      apiKey: "test-key",
      baseUrl: "https://functions.test",
      fetch: fetchImplementation,
      functionId: "9fa759af-4476-4c7b-8314-140d4f9f7019",
    };
    assert.deepEqual(await recoverFunction(options), { recovered: true });
    assert.deepEqual(await recoverFunction(options), { recovered: false });
    assert.deepEqual(requests, [
      {
        apiKey: "test-key",
        method: "POST",
        url: "https://functions.test/v1/functions/9fa759af-4476-4c7b-8314-140d4f9f7019/recover",
      },
      {
        apiKey: "test-key",
        method: "POST",
        url: "https://functions.test/v1/functions/9fa759af-4476-4c7b-8314-140d4f9f7019/recover",
      },
    ]);
  });

  it("requires an API key", async () => {
    await assert.rejects(
      recoverFunction({ env: {}, functionId: "fn_123" }),
      /Missing Browserbase API key/,
    );
  });

  it("reports unsuccessful API responses", async () => {
    await assert.rejects(
      recoverFunction({
        apiKey: "test-key",
        fetch: async () => new Response("not allowed", { status: 403 }),
        functionId: "fn_123",
      }),
      /not allowed/,
    );
  });
});
