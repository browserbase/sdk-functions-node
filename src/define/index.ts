import { join } from "node:path";

import type { FunctionConfiguration } from "../types/definition.js";
import type { FunctionHandler } from "../types/handler.js";
import type { JSONSchemaInput } from "../types/schema.js";

import { writeManifestToDisk } from "./helpers.js";
import { runInvocationLoop } from "../runtime/loop.js";

// Singleton imports
import {
  environmentManager,
  functionsRegistry,
  runtimeClient,
} from "../index.js";

let invocationLoopStarted = false;

function handleInvocationLoopFailure(error: unknown): void {
  console.error("Received fatal error from invocation loop", error);
  process.exit(1);
}

/// TODO: Write good documentation here
export function defineFn<S extends JSONSchemaInput = unknown>(
  name: string,
  handler: FunctionHandler<S>,
  config: FunctionConfiguration<S> = {},
): void {
  functionsRegistry.register(name, handler, config);

  if (
    // The CLI needs "local" to know how to create sessions with
    // non-default configurations during the local dev flow
    environmentManager.phase === "introspect" ||
    environmentManager.environment === "local"
  ) {
    const manifestsDir = join(
      process.cwd(),
      ".browserbase",
      "functions",
      "manifests",
    );

    const isFirstInvocation = functionsRegistry.size === 1;

    writeManifestToDisk(
      { name, handler, config },
      manifestsDir,
      isFirstInvocation,
    );
  }

  // Management-only SDK imports must not start polling the Functions runtime.
  // Start once after registration, even when an entrypoint defines many functions.
  if (environmentManager.phase === "runtime" && !invocationLoopStarted) {
    invocationLoopStarted = true;
    runInvocationLoop(runtimeClient, handleInvocationLoopFailure).catch(
      (error: unknown) => {
        console.error("Fatal runtime error:", error);
        process.exit(1);
      },
    );
  }
}
