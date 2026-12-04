import { StringDecoder } from "node:string_decoder";

import type { LogEvent } from "./output-capture.js";

export const MAX_BATCH_BYTES = 1_048_576;
export const MAX_BATCH_EVENTS = 10_000;
export const EVENT_OVERHEAD_BYTES = 26;
export const MAX_MESSAGE_BYTES = 256 * 1024 - EVENT_OVERHEAD_BYTES;

export function batchLogEvents(events: LogEvent[]): LogEvent[][] {
  const batches: LogEvent[][] = [];
  let batch: LogEvent[] = [];
  let batchBytes = 0;

  for (const event of sortByTimestamp(events).map(truncateMessage)) {
    const eventBytes = eventSize(event);
    const isBatchFull =
      batch.length === MAX_BATCH_EVENTS ||
      batchBytes + eventBytes > MAX_BATCH_BYTES;

    if (isBatchFull) {
      batches.push(batch);
      batch = [];
      batchBytes = 0;
    }

    batch.push(event);
    batchBytes += eventBytes;
  }

  if (batch.length > 0) {
    batches.push(batch);
  }

  return batches;
}

export function eventSize(event: LogEvent): number {
  return Buffer.byteLength(event.message, "utf8") + EVENT_OVERHEAD_BYTES;
}

function sortByTimestamp(events: LogEvent[]): LogEvent[] {
  return [...events].sort((a, b) => a.timestamp - b.timestamp);
}

function truncateMessage(event: LogEvent): LogEvent {
  const bytes = Buffer.from(event.message, "utf8");
  if (bytes.length <= MAX_MESSAGE_BYTES) {
    return event;
  }

  const decoder = new StringDecoder("utf8");
  return {
    ...event,
    message: decoder.write(bytes.subarray(0, MAX_MESSAGE_BYTES)),
  };
}
