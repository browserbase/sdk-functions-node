const DEFAULT_API_URL = "https://api.browserbase.com";

export interface RecoverFunctionOptions {
  apiKey?: string;
  baseUrl?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof globalThis.fetch;
  functionId: string;
  onResponse?: (response: Response) => void;
}

export interface BrowserbaseFunction {
  id: string;
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Recover a soft-deleted Browserbase Function during its seven-day recovery
 * window.
 *
 * Missing, inaccessible, active, expired, or already-purged functions return
 * an HTTP error. A name collision returns an HTTP conflict error.
 */
export async function recoverFunction(
  options: RecoverFunctionOptions,
): Promise<BrowserbaseFunction> {
  const env = options.env ?? process.env;
  const apiKey = options.apiKey ?? env["BROWSERBASE_API_KEY"];
  if (!apiKey) {
    throw new Error(
      "Missing Browserbase API key. Set BROWSERBASE_API_KEY or pass apiKey.",
    );
  }

  const baseUrl =
    options.baseUrl ??
    env["BROWSERBASE_BASE_URL"] ??
    env["BROWSERBASE_API_BASE_URL"] ??
    DEFAULT_API_URL;
  const fetchImplementation = options.fetch ?? globalThis.fetch;
  const response = await fetchImplementation(
    new URL(
      `/v1/functions/${encodeURIComponent(options.functionId)}/recover`,
      baseUrl,
    ),
    {
      method: "POST",
      headers: { "x-bb-api-key": apiKey },
    },
  );

  options.onResponse?.(response);
  if (!response.ok) {
    const responseBody = await response.text();
    throw new Error(
      responseBody ||
        `Function recovery failed: HTTP ${response.status} ${response.statusText}`,
    );
  }

  return (await response.json()) as BrowserbaseFunction;
}
