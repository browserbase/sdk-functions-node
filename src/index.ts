import { RuntimeClient } from "./runtime/index.js";
import { FunctionRegistry } from "./runtime/registry.js";
import { EnvironmentManager } from "./utils/env.js";

export { defineFn } from "./define/index.js";
export {
  deleteFunction,
  recoverFunction,
  FunctionApiError,
  type DeleteFunctionOptions,
  type RecoverFunctionOptions,
  type BrowserbaseFunction,
} from "./functions/index.js";

export const environmentManager = new EnvironmentManager(process.env);
export const functionsRegistry = new FunctionRegistry();
export const runtimeClient = new RuntimeClient(
  functionsRegistry,
  environmentManager.runtimeApi,
);
