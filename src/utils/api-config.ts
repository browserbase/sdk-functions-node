const DEFAULT_API_URL = "https://api.browserbase.com";

/** Keep SDK requests and CLI commands on the same configured API. */
export function getApiUrl(override?: string): string {
  return override || process.env["BROWSERBASE_API_BASE_URL"] || DEFAULT_API_URL;
}
