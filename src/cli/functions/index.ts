import chalk from "chalk";

import {
  deleteFunction,
  recoverFunction,
  type BrowserbaseFunction,
} from "../../functions/index.js";

interface FunctionCommandOptions {
  apiUrl?: string;
  functionId: string;
}

function sdkOptions(options: FunctionCommandOptions) {
  return {
    functionId: options.functionId,
    ...(options.apiUrl ? { baseUrl: options.apiUrl } : {}),
  };
}

export async function removeFunction(
  options: FunctionCommandOptions,
): Promise<void> {
  await deleteFunction(sdkOptions(options));
  console.log(chalk.green("✓ Function deleted"));
}

export async function restoreFunction(
  options: FunctionCommandOptions,
): Promise<BrowserbaseFunction> {
  const result = await recoverFunction(sdkOptions(options));
  console.log(chalk.green("✓ Function recovered"));
  return result;
}
