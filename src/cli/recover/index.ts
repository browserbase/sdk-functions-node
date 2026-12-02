import chalk from "chalk";

import {
  recoverFunction,
  type BrowserbaseFunction,
} from "../../recover/index.js";

export interface RecoverOptions {
  apiUrl?: string;
  functionId: string;
}

export async function restoreFunction(
  options: RecoverOptions,
): Promise<BrowserbaseFunction> {
  const result = await recoverFunction({
    functionId: options.functionId,
    ...(options.apiUrl ? { baseUrl: options.apiUrl } : {}),
  });

  console.log(chalk.green("✓ Function recovered"));
  return result;
}
