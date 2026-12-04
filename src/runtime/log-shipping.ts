import {
  CloudWatchLogsClient,
  CreateLogStreamCommand,
  PutLogEventsCommand,
  ResourceAlreadyExistsException,
} from "@aws-sdk/client-cloudwatch-logs";

import { batchLogEvents } from "./log-batches.js";

import type { LogEvent } from "./output-capture.js";
import type { FunctionInvocationLogs } from "../schemas/invocation.js";

export interface LogsClient {
  send(command: CreateLogStreamCommand | PutLogEventsCommand): Promise<unknown>;
  destroy(): void;
}

export type LogsClientFactory = (target: FunctionInvocationLogs) => LogsClient;

export type InvocationLogShipper = (
  target: FunctionInvocationLogs,
  events: LogEvent[],
) => Promise<void>;

export function createCloudWatchLogsClient(
  target: FunctionInvocationLogs,
): LogsClient {
  const { accessKeyId, secretAccessKey, sessionToken, expiration } =
    target.credentials;

  return new CloudWatchLogsClient({
    region: target.region,
    credentials: {
      accessKeyId,
      secretAccessKey,
      sessionToken,
      expiration: new Date(expiration),
    },
  });
}

export async function shipInvocationLogs(
  target: FunctionInvocationLogs,
  events: LogEvent[],
  createClient: LogsClientFactory = createCloudWatchLogsClient,
): Promise<void> {
  try {
    const client = createClient(target);
    try {
      await putInvocationLogs(client, target, events);
    } finally {
      client.destroy();
    }
  } catch (error: unknown) {
    process.stderr.write(
      `Failed to ship invocation logs: ${describeError(error)}\n`,
    );
  }
}

async function putInvocationLogs(
  client: LogsClient,
  target: FunctionInvocationLogs,
  events: LogEvent[],
) {
  const destination = {
    logGroupName: target.group,
    logStreamName: target.stream,
  };

  await createLogStream(client, destination);
  for (const logEvents of batchLogEvents(events)) {
    await client.send(new PutLogEventsCommand({ ...destination, logEvents }));
  }
}

async function createLogStream(
  client: LogsClient,
  destination: { logGroupName: string; logStreamName: string },
) {
  try {
    await client.send(new CreateLogStreamCommand(destination));
  } catch (error: unknown) {
    if (error instanceof ResourceAlreadyExistsException) {
      return;
    }

    throw error;
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }

  return String(error);
}
