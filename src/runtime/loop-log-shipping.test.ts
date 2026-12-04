import { describe, test, mock } from "node:test";
import assert from "node:assert";

import { waitForAndHandleInvocation } from "./loop.js";
import { shipInvocationLogs } from "./log-shipping.js";

import type { IRuntimeClient } from "./index.js";
import type { InvocationLogShipper } from "./log-shipping.js";
import type { LogEvent } from "./output-capture.js";
import type { RuntimeInvocationContext } from "../schemas/invocation.js";
import type { FunctionHandlerCallbackReturnValue } from "../types/handler.js";

const logsTarget = {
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

const contextWithLogs: RuntimeInvocationContext = {
  session: { id: "session-1", connectUrl: "ws://test" },
  secrets: {},
  logs: logsTarget,
};

type Handler = () => Promise<FunctionHandlerCallbackReturnValue>;

function createRuntimeClient(
  handler: Handler,
  steps: string[],
  context: RuntimeInvocationContext = contextWithLogs,
): IRuntimeClient {
  return {
    waitForNextInvocation: async () => ({
      requestId: "request-1",
      event: { functionName: "fn", params: {}, context },
    }),
    getFunctionDefinitionByName: () => ({
      name: "fn",
      handler: async () => ({}),
      config: {},
    }),
    executeFunction: handler,
    handleSuccess: async () => {
      steps.push("success");
    },
    handleFailure: async () => {
      steps.push("failure");
    },
  };
}

function createShipper(steps: string[] = []) {
  const shipped: LogEvent[][] = [];
  const shipLogs: InvocationLogShipper = async (_target, events) => {
    steps.push("ship");
    shipped.push(events);
  };
  return { shipLogs, shipped };
}

function markedMessages(events: LogEvent[] | undefined) {
  return (events ?? [])
    .map((event) => event.message)
    .filter((message) => message.startsWith("marker"));
}

async function runInvocation(
  handler: Handler,
  shipLogs: InvocationLogShipper,
  steps: string[] = [],
  context?: RuntimeInvocationContext,
) {
  const handleFatalError = mock.fn();
  await waitForAndHandleInvocation(
    createRuntimeClient(handler, steps, context),
    handleFatalError,
    shipLogs,
  );
  return { handleFatalError };
}

describe("waitForAndHandleInvocation log shipping", () => {
  test("ships console, stdout and stderr output of the handler", async () => {
    const { shipLogs, shipped } = createShipper();

    await runInvocation(async () => {
      console.log("marker console");
      process.stdout.write("marker stdout\n");
      process.stderr.write("marker stderr\n");
      return {};
    }, shipLogs);

    assert.deepStrictEqual(markedMessages(shipped[0]), [
      "marker console",
      "marker stdout",
      "marker stderr",
    ]);
  });

  test("ships the logs before it posts the response", async () => {
    const steps: string[] = [];
    const { shipLogs } = createShipper(steps);

    await runInvocation(async () => ({}), shipLogs, steps);

    assert.deepStrictEqual(steps, ["ship", "success"]);
  });

  test("ships the logs before it posts the error", async () => {
    const steps: string[] = [];
    const { shipLogs } = createShipper(steps);

    await runInvocation(
      async () => {
        throw new Error("boom");
      },
      shipLogs,
      steps,
    );

    assert.deepStrictEqual(steps, ["ship", "failure"]);
  });

  test("ships the handler error line", async () => {
    const { shipLogs, shipped } = createShipper();

    await runInvocation(async () => {
      throw new Error("boom");
    }, shipLogs);

    assert(
      shipped[0]?.some(
        (event) => event.message === "Handler error: Error: boom",
      ),
    );
  });

  test("ships only the output of each invocation", async () => {
    const { shipLogs, shipped } = createShipper();

    await runInvocation(async () => {
      console.log("marker first");
      return {};
    }, shipLogs);
    console.log("marker between");
    await runInvocation(async () => {
      console.log("marker second");
      return {};
    }, shipLogs);

    assert.deepStrictEqual(shipped.map(markedMessages), [
      ["marker first"],
      ["marker second"],
    ]);
  });

  test("restores stdout after the invocation", async () => {
    const originalWrite = process.stdout.write;
    const { shipLogs } = createShipper();

    await runInvocation(async () => ({}), shipLogs);

    assert.strictEqual(process.stdout.write, originalWrite);
  });

  test("does not capture or ship without a logs target", async () => {
    const originalWrite = process.stdout.write;
    const { shipLogs, shipped } = createShipper();
    let writeDuringHandler: unknown;

    await runInvocation(
      async () => {
        writeDuringHandler = process.stdout.write;
        return {};
      },
      shipLogs,
      [],
      { session: { id: "session-1", connectUrl: "ws://test" }, secrets: {} },
    );

    assert.deepStrictEqual(
      [writeDuringHandler === originalWrite, shipped.length],
      [true, 0],
    );
  });

  test("posts the response when shipping fails", async (t) => {
    t.mock.method(process.stderr, "write", () => true);
    const steps: string[] = [];
    const failingShipper: InvocationLogShipper = (target, events) =>
      shipInvocationLogs(target, events, () => ({
        send: async () => {
          throw new Error("AccessDenied");
        },
        destroy: () => {},
      }));

    const { handleFatalError } = await runInvocation(
      async () => ({}),
      failingShipper,
      steps,
    );

    assert.deepStrictEqual(
      [steps, handleFatalError.mock.callCount()],
      [["success"], 0],
    );
  });
});
