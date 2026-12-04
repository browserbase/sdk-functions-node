import { describe, test, mock } from "node:test";
import assert from "node:assert";
import {
  CloudWatchLogsClient,
  CreateLogStreamCommand,
  PutLogEventsCommand,
  ResourceAlreadyExistsException,
} from "@aws-sdk/client-cloudwatch-logs";

import {
  createCloudWatchLogsClient,
  shipInvocationLogs,
} from "./log-shipping.js";
import { MAX_BATCH_EVENTS } from "./log-batches.js";

import type { LogsClient } from "./log-shipping.js";
import type { FunctionInvocationLogs } from "../schemas/invocation.js";

const target: FunctionInvocationLogs = {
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

const events = [{ timestamp: 1, message: "hello" }];

type Command = CreateLogStreamCommand | PutLogEventsCommand;

function createClient(send: (command: Command) => Promise<unknown>) {
  const client = {
    send: mock.fn(send),
    destroy: mock.fn(),
  } satisfies LogsClient;
  return client;
}

function sentCommands(client: ReturnType<typeof createClient>) {
  return client.send.mock.calls.map((call) => call.arguments[0]);
}

function silenceStderr(t: { mock: typeof mock }) {
  return t.mock.method(process.stderr, "write", () => true);
}

describe("shipInvocationLogs", () => {
  test("creates the stream and then puts the events", async () => {
    const client = createClient(async () => ({}));

    await shipInvocationLogs(target, events, () => client);

    assert.deepStrictEqual(
      sentCommands(client).map((command) => command.constructor),
      [CreateLogStreamCommand, PutLogEventsCommand],
    );
  });

  test("writes to the group and stream of the target", async () => {
    const client = createClient(async () => ({}));

    await shipInvocationLogs(target, events, () => client);

    assert.deepStrictEqual(sentCommands(client)[1]?.input, {
      logGroupName: target.group,
      logStreamName: target.stream,
      logEvents: events,
    });
  });

  test("sends one put for each batch", async () => {
    const client = createClient(async () => ({}));
    const manyEvents = Array.from({ length: MAX_BATCH_EVENTS + 1 }, () => ({
      timestamp: 1,
      message: "line",
    }));

    await shipInvocationLogs(target, manyEvents, () => client);

    assert.strictEqual(client.send.mock.callCount(), 3);
  });

  test("puts the events when the stream already exists", async (t) => {
    const stderrWrite = silenceStderr(t);
    const client = createClient(async (command) => {
      if (command instanceof CreateLogStreamCommand) {
        throw new ResourceAlreadyExistsException({
          message: "The specified log stream already exists",
          $metadata: {},
        });
      }
      return {};
    });

    await shipInvocationLogs(target, events, () => client);

    assert.deepStrictEqual(
      [client.send.mock.callCount(), stderrWrite.mock.callCount()],
      [2, 0],
    );
  });

  test("writes one line to stderr when it cannot create the stream", async (t) => {
    const stderrWrite = silenceStderr(t);
    const client = createClient(async () => {
      throw new Error("AccessDenied");
    });

    await shipInvocationLogs(target, events, () => client);

    assert.strictEqual(stderrWrite.mock.callCount(), 1);
  });

  test("does not put events when it cannot create the stream", async (t) => {
    silenceStderr(t);
    const client = createClient(async () => {
      throw new Error("AccessDenied");
    });

    await shipInvocationLogs(target, events, () => client);

    assert.strictEqual(client.send.mock.callCount(), 1);
  });

  test("resolves when a put fails", async (t) => {
    const stderrWrite = silenceStderr(t);
    const client = createClient(async (command) => {
      if (command instanceof PutLogEventsCommand) {
        throw new Error("ExpiredTokenException");
      }
      return {};
    });

    await shipInvocationLogs(target, events, () => client);

    assert.match(
      String(stderrWrite.mock.calls[0]?.arguments[0]),
      /^Failed to ship invocation logs: Error: ExpiredTokenException\n$/,
    );
  });

  test("resolves when it cannot make the client", async (t) => {
    const stderrWrite = silenceStderr(t);

    await shipInvocationLogs(target, events, () => {
      throw new Error("Region is missing");
    });

    assert.strictEqual(stderrWrite.mock.callCount(), 1);
  });

  test("destroys the client after it ships", async () => {
    const client = createClient(async () => ({}));

    await shipInvocationLogs(target, events, () => client);

    assert.strictEqual(client.destroy.mock.callCount(), 1);
  });
});

describe("createCloudWatchLogsClient", () => {
  test("uses the region of the target", async () => {
    const client = createCloudWatchLogsClient(target) as CloudWatchLogsClient;

    assert.strictEqual(await client.config.region(), target.region);
  });

  test("uses the static credentials of the target", async () => {
    const client = createCloudWatchLogsClient(target) as CloudWatchLogsClient;
    const credentials = await client.config.credentials();

    assert.deepStrictEqual(
      [
        credentials.accessKeyId,
        credentials.secretAccessKey,
        credentials.sessionToken,
        credentials.expiration?.toISOString(),
      ],
      ["AKIAEXAMPLE", "secret", "token", "2026-12-04T12:00:00.000Z"],
    );
  });
});
