import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { recoverFunction } from "./index.js";

describe("recoverFunction", () => {
  it("sends an authenticated, encoded POST and returns the Function", async () => {
    const requests: Array<{
      apiKey: string | null;
      method: string;
      url: string;
    }> = [];
    const recovered = {
      id: "9fa759af-4476-4c7b-8314-140d4f9f7019",
      projectId: "787b2b42-0f35-4caa-b88e-e0196d839404",
      name: "recovered-function",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    };
    const fetchImplementation: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      requests.push({
        apiKey: headers.get("x-bb-api-key"),
        method: init?.method ?? "GET",
        url: String(input),
      });
      return Response.json(recovered);
    };

    const options = {
      apiKey: "test-key",
      baseUrl: "https://functions.test",
      fetch: fetchImplementation,
      functionId: recovered.id,
    };
    assert.deepEqual(await recoverFunction(options), recovered);
    assert.deepEqual(requests, [
      {
        apiKey: "test-key",
        method: "POST",
        url: `https://functions.test/v1/functions/${recovered.id}/recover`,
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
