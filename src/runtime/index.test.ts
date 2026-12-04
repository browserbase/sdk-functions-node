import { describe, test } from "node:test";
import assert from "node:assert";

import { RuntimeClient } from "./index.js";
import { FunctionRegistry } from "./registry.js";

import type { FunctionInvocationContext } from "../schemas/invocation.js";

describe("RuntimeClient.executeFunction", () => {
  test("does not pass the logs credentials to the handler", async () => {
    const registry = new FunctionRegistry();
    let handlerContext: FunctionInvocationContext | undefined;
    registry.register(
      "fn",
      async (context) => {
        handlerContext = context;
        return {};
      },
      {},
    );

    await new RuntimeClient(registry, "localhost:9001").executeFunction({
      functionName: "fn",
      params: {},
      context: {
        session: { id: "session-1", connectUrl: "ws://test" },
        secrets: { API_KEY: "value" },
        logs: {
          region: "us-west-2",
          group: "/functions/invocations/project-1/build-1",
          stream: "invocation-1",
          credentials: {
            accessKeyId: "AKIAEXAMPLE",
            secretAccessKey: "secret",
            sessionToken: "token",
            expiration: "2026-12-04T12:00:00Z",
          },
        },
      },
    });

    assert.deepStrictEqual(handlerContext, {
      session: { id: "session-1", connectUrl: "ws://test" },
      secrets: { API_KEY: "value" },
    });
  });
});
