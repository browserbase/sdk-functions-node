import { describe, test } from "node:test";
import assert from "node:assert";

import { RuntimeEventPayload } from "./events.js";

const session = { id: "session-1", connectUrl: "ws://test" };

const logs = {
  region: "us-west-2",
  group: "/functions/invocations/project-1/build-1",
  stream: "invocation-1",
  credentials: {
    accessKeyId: "AKIAEXAMPLE",
    secretAccessKey: "secret",
    sessionToken: "token",
    expiration: "2026-12-04T12:00:00Z",
  },
};

function parseContext(context: object) {
  return RuntimeEventPayload.parse({ functionName: "fn", params: {}, context })
    .context;
}

describe("RuntimeEventPayload", () => {
  test("reads the logs target of the context", () => {
    assert.deepStrictEqual(parseContext({ session, logs }).logs, logs);
  });

  test("accepts a context without a logs target", () => {
    assert.strictEqual(parseContext({ session }).logs, undefined);
  });

  test("ignores a logs target that is not complete", () => {
    const incompleteLogs = { ...logs, credentials: undefined };

    assert.strictEqual(
      parseContext({ session, logs: incompleteLogs }).logs,
      undefined,
    );
  });
});
