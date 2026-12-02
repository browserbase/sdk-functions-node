import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { deleteFunction } from "./index.js";

describe("deleteFunction", () => {
  it("sends an authenticated, encoded DELETE and accepts an empty response", async () => {
    const requests: Array<{
      apiKey: string | null;
      method: string;
      url: string;
    }> = [];
    const fetchImplementation: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      requests.push({
        apiKey: headers.get("x-bb-api-key"),
        method: init?.method ?? "GET",
        url: String(input),
      });
      return new Response(null, { status: 204 });
    };

    const options = {
      apiKey: "test-key",
      baseUrl: "https://functions.test",
      fetch: fetchImplementation,
      functionId: "9fa759af-4476-4c7b-8314-140d4f9f7019",
    };
    assert.equal(await deleteFunction(options), undefined);
    assert.deepEqual(requests, [
      {
        apiKey: "test-key",
        method: "DELETE",
        url: "https://functions.test/v1/functions/9fa759af-4476-4c7b-8314-140d4f9f7019",
      },
    ]);
  });

  it("requires an API key", async () => {
    await assert.rejects(
      deleteFunction({ env: {}, functionId: "fn_123" }),
      /Missing Browserbase API key/,
    );
  });

  it("reports unsuccessful API responses", async () => {
    await assert.rejects(
      deleteFunction({
        apiKey: "test-key",
        fetch: async () => new Response("not allowed", { status: 403 }),
        functionId: "fn_123",
      }),
      /not allowed/,
    );
  });
});
