import chalk from "chalk";

import { deleteFunction } from "../../delete/index.js";

export interface DeleteOptions {
  apiUrl?: string;
  functionId: string;
}

export async function removeFunction(options: DeleteOptions): Promise<void> {
  await deleteFunction({
    functionId: options.functionId,
    ...(options.apiUrl ? { baseUrl: options.apiUrl } : {}),
  });

  console.log(chalk.green("✓ Function deleted"));
}
