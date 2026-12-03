import chalk from "chalk";

import {
  recoverFunction,
  type RecoverFunctionResponse,
} from "../../recover/index.js";

export interface RecoverOptions {
  apiUrl?: string;
  functionId: string;
}

export async function restoreFunction(
  options: RecoverOptions,
): Promise<RecoverFunctionResponse> {
  const result = await recoverFunction({
    functionId: options.functionId,
    ...(options.apiUrl ? { baseUrl: options.apiUrl } : {}),
  });

  if (result.recovered) {
    console.log(chalk.green("✓ Function recovered"));
  } else {
    console.log(chalk.yellow("No function was recovered"));
  }
  return result;
}
