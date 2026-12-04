import { describe, test } from "node:test";
import assert from "node:assert";
import { Writable } from "node:stream";

import { startOutputCapture } from "./output-capture.js";

function createSink() {
  const written: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      written.push(chunk.toString());
      callback();
    },
  });
  return { stream, written };
}

function messagesOf(events: { message: string }[]) {
  return events.map((event) => event.message);
}

describe("startOutputCapture", () => {
  test("records each line with the time of the write", () => {
    const { stream } = createSink();
    let time = 100;
    const capture = startOutputCapture([stream], () => time++);

    stream.write("first\nsecond\n");

    assert.deepStrictEqual(capture.stop(), [
      { timestamp: 100, message: "first" },
      { timestamp: 101, message: "second" },
    ]);
  });

  test("joins partial writes into one line", () => {
    const { stream } = createSink();
    const capture = startOutputCapture([stream]);

    stream.write("hel");
    stream.write("lo\n");

    assert.deepStrictEqual(messagesOf(capture.stop()), ["hello"]);
  });

  test("records a last line that has no newline when it stops", () => {
    const { stream } = createSink();
    const capture = startOutputCapture([stream]);

    stream.write("no newline");

    assert.deepStrictEqual(messagesOf(capture.stop()), ["no newline"]);
  });

  test("records buffer writes as text", () => {
    const { stream } = createSink();
    const capture = startOutputCapture([stream]);

    stream.write(Buffer.from("from a buffer\n"));

    assert.deepStrictEqual(messagesOf(capture.stop()), ["from a buffer"]);
  });

  test("skips empty lines", () => {
    const { stream } = createSink();
    const capture = startOutputCapture([stream]);

    stream.write("\n\nline\n\n");

    assert.deepStrictEqual(messagesOf(capture.stop()), ["line"]);
  });

  test("records the lines of all streams in write order", () => {
    const stdout = createSink();
    const stderr = createSink();
    const capture = startOutputCapture([stdout.stream, stderr.stream]);

    stdout.stream.write("out\n");
    stderr.stream.write("err\n");

    assert.deepStrictEqual(messagesOf(capture.stop()), ["out", "err"]);
  });

  test("still writes the output to the stream", () => {
    const { stream, written } = createSink();
    const capture = startOutputCapture([stream]);

    stream.write("kept\n");
    capture.stop();

    assert.deepStrictEqual(written, ["kept\n"]);
  });

  test("does not record writes after it stops", () => {
    const { stream } = createSink();
    const capture = startOutputCapture([stream]);
    const events = capture.stop();

    stream.write("after\n");

    assert.deepStrictEqual(events, []);
  });

  test("restores the original write function when it stops", () => {
    const { stream } = createSink();
    const originalWrite = stream.write;

    startOutputCapture([stream]).stop();

    assert.strictEqual(stream.write, originalWrite);
  });
});
