import { describe, test } from "node:test";
import assert from "node:assert";

import {
  MAX_BATCH_BYTES,
  MAX_BATCH_EVENTS,
  MAX_MESSAGE_BYTES,
  batchLogEvents,
  eventSize,
} from "./log-batches.js";

function eventsOf(count: number, message = "line") {
  return Array.from({ length: count }, (_, index) => ({
    timestamp: index,
    message,
  }));
}

describe("batchLogEvents", () => {
  test("returns no batches for no events", () => {
    assert.deepStrictEqual(batchLogEvents([]), []);
  });

  test("sorts events by timestamp", () => {
    const batches = batchLogEvents([
      { timestamp: 3, message: "c" },
      { timestamp: 1, message: "a" },
      { timestamp: 2, message: "b" },
    ]);

    assert.deepStrictEqual(
      batches[0]?.map((event) => event.message),
      ["a", "b", "c"],
    );
  });

  test("keeps the write order of events with the same timestamp", () => {
    const batches = batchLogEvents([
      { timestamp: 1, message: "first" },
      { timestamp: 1, message: "second" },
    ]);

    assert.deepStrictEqual(
      batches[0]?.map((event) => event.message),
      ["first", "second"],
    );
  });

  test("puts at most 10,000 events in a batch", () => {
    const batches = batchLogEvents(eventsOf(MAX_BATCH_EVENTS + 1));

    assert.deepStrictEqual(
      batches.map((batch) => batch.length),
      [MAX_BATCH_EVENTS, 1],
    );
  });

  test("fills a batch up to exactly 1 MiB", () => {
    const largestMessage = "x".repeat(MAX_MESSAGE_BYTES);
    const batches = batchLogEvents(eventsOf(5, largestMessage));

    assert.deepStrictEqual(
      batches.map((batch) => batch.length),
      [4, 1],
    );
  });

  test("keeps every batch within 1 MiB including the event overhead", () => {
    const batches = batchLogEvents(eventsOf(50, "y".repeat(100_000)));
    const batchSizes = batches.map((batch) =>
      batch.reduce((total, event) => total + eventSize(event), 0),
    );

    assert(batchSizes.every((size) => size <= MAX_BATCH_BYTES));
  });

  test("truncates a message that is longer than the event limit", () => {
    const [batch] = batchLogEvents(eventsOf(1, "z".repeat(300 * 1024)));

    assert.strictEqual(batch?.[0]?.message.length, MAX_MESSAGE_BYTES);
  });

  test("does not cut a multibyte character when it truncates", () => {
    const [batch] = batchLogEvents(eventsOf(1, "€".repeat(100_000)));
    const message = batch?.[0]?.message ?? "";

    assert.strictEqual(message, "€".repeat(Math.floor(MAX_MESSAGE_BYTES / 3)));
  });
});
