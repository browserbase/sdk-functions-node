import { startOutputCapture } from "./output-capture.js";
import { shipInvocationLogs } from "./log-shipping.js";

import type { IRuntimeClient } from "./index.js";
import type { InvocationLogShipper } from "./log-shipping.js";
import type { RuntimeEventPayload } from "../schemas/events.js";
import type { FunctionHandlerCallbackReturnValue } from "../types/handler.js";

type InvocationOutcome =
  | { status: "success"; result: FunctionHandlerCallbackReturnValue }
  | { status: "failure"; error: unknown };

export async function waitForAndHandleInvocation(
  runtimeClient: IRuntimeClient,
  handleFatalError: (error: unknown) => void,
  shipLogs: InvocationLogShipper = shipInvocationLogs,
) {
  // Any errors caught by this block will be considered fatal system errors
  try {
    const { requestId, event } = await runtimeClient.waitForNextInvocation();
    console.log(`Received invocation with requestId: ${requestId}`);
    const { functionName } = event;

    // Validate that the specified function is in the registry.
    // If not, throw a system error as this means we've set up the DB wrong
    // and that the system thinks that function is here when it's not.
    // NOTE: If the user finds a way to circumvent the SDK setup intentionally,
    // NOTE: we could see this error when the DB is correct.
    const functionDefinition =
      runtimeClient.getFunctionDefinitionByName(functionName);

    console.log(
      `Found definition for "${functionName}": ${JSON.stringify(functionDefinition)}`,
    );

    // TODO: type this error
    if (!functionDefinition) {
      throw new Error(`Function "${functionName}" not found in registry`);
    }

    const outcome = await executeWithLogShipping(
      runtimeClient,
      event,
      shipLogs,
    );

    if (outcome.status === "failure") {
      await runtimeClient.handleFailure(requestId, outcome.error);
      return;
    }

    await runtimeClient.handleSuccess(requestId, outcome.result);
    console.log(`Function "${functionName}" completed successfully`);
  } catch (error: unknown) {
    console.error("Fatal error in runtime loop:", error);
    handleFatalError(error);
  }
}

async function executeWithLogShipping(
  runtimeClient: IRuntimeClient,
  event: RuntimeEventPayload,
  shipLogs: InvocationLogShipper,
): Promise<InvocationOutcome> {
  const logsTarget = event.context.logs;
  if (!logsTarget) {
    return execute(runtimeClient, event);
  }

  const capture = startOutputCapture();
  const outcome = await execute(runtimeClient, event);
  await shipLogs(logsTarget, capture.stop());
  return outcome;
}

// Any errors caught by this block will be considered user code errors
async function execute(
  runtimeClient: IRuntimeClient,
  event: RuntimeEventPayload,
): Promise<InvocationOutcome> {
  try {
    console.log(`Executing function: ${event.functionName}`);
    const result = await runtimeClient.executeFunction(event);
    console.log(`Received result: ${JSON.stringify(result)}`);
    return { status: "success", result };
  } catch (error: unknown) {
    console.error("Handler error:", error);
    return { status: "failure", error };
  }
}

export async function runInvocationLoop(
  runtimeClient: IRuntimeClient,
  handleProductionFailure: (error: unknown) => void,
): Promise<void> {
  while (true) {
    await waitForAndHandleInvocation(runtimeClient, handleProductionFailure);
  }
}
