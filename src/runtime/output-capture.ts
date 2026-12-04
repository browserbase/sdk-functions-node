import type { Writable } from "node:stream";

export interface LogEvent {
  timestamp: number;
  message: string;
}

export interface OutputCapture {
  stop(): LogEvent[];
}

export function startOutputCapture(
  streams: Writable[] = [process.stdout, process.stderr],
  now: () => number = Date.now,
): OutputCapture {
  const events: LogEvent[] = [];
  const restores = streams.map((stream) =>
    interceptWrites(stream, new LineRecorder(events, now)),
  );

  return {
    stop() {
      restores.forEach((restore) => restore());
      return events;
    },
  };
}

function interceptWrites(stream: Writable, recorder: LineRecorder) {
  const originalWrite = stream.write;

  stream.write = function (this: Writable, ...args: unknown[]) {
    recorder.record(args[0]);
    return originalWrite.apply(this, args as Parameters<Writable["write"]>);
  } as Writable["write"];

  return () => {
    stream.write = originalWrite;
    recorder.flush();
  };
}

class LineRecorder {
  private pending = "";

  constructor(
    private readonly events: LogEvent[],
    private readonly now: () => number,
  ) {}

  record(chunk: unknown) {
    const lines = (this.pending + toText(chunk)).split("\n");
    this.pending = lines.pop() ?? "";
    lines.forEach((line) => this.push(line));
  }

  flush() {
    this.push(this.pending);
    this.pending = "";
  }

  private push(line: string) {
    if (line.length > 0) {
      this.events.push({ timestamp: this.now(), message: line });
    }
  }
}

function toText(chunk: unknown): string {
  if (chunk instanceof Uint8Array) {
    return Buffer.from(chunk).toString("utf8");
  }

  return String(chunk);
}
