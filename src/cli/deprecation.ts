export const BB_DEPRECATION_MESSAGE = [
  "Warning: the `bb` CLI bundled with @browserbasehq/sdk-functions is deprecated and will be removed in the next major release (2.0.0).",
  "Use the Browse CLI instead:",
  "  npm i -g browse",
  "  browse functions init | dev | publish | invoke",
  "Docs: https://docs.browserbase.com/platform/functions/quickstart",
  "      https://docs.browserbase.com/integrations/skills/browse-cli",
].join("\n");

interface WritableLike {
  write(chunk: string): unknown;
}

/**
 * Print the `bb` deprecation warning. Always writes to stderr so stdout
 * (including JSON output) and exit codes are unaffected.
 */
export function printBbDeprecationWarning(
  stream: WritableLike = process.stderr,
): void {
  stream.write(`${BB_DEPRECATION_MESSAGE}\n\n`);
}
