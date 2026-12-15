import { z } from "zod";

import { getApiUrl } from "../utils/api-config.js";

interface FunctionOptions {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  functionId: string;
}

export type DeleteFunctionOptions = FunctionOptions;
export type RecoverFunctionOptions = FunctionOptions;

const functionSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  name: z.string().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export type BrowserbaseFunction = z.infer<typeof functionSchema>;

/** An unsuccessful HTTP response from the Functions API. */
export class FunctionApiError extends Error {
  readonly status: number;

  constructor(operation: string, status: number, message: string) {
    super(`Function ${operation} failed (HTTP ${status}): ${message}`);
    this.name = "FunctionApiError";
    this.status = status;
  }
}

async function errorMessage(response: Response): Promise<string> {
  const fallback = response.statusText || "Request failed";
  // Read once: trying response.text() after response.json() consumes the body twice.
  const text = await response.text().catch(() => "");
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === "object") {
      for (const key of ["message", "error"] as const) {
        const value = (body as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) {
          return value.slice(0, 500);
        }
      }
    }
    return fallback;
  } catch {
    // Proxies may return entire HTML pages; keep those out of terminal errors.
    if (
      response.headers.get("content-type")?.includes("text/html") ||
      /^\s*</.test(text)
    ) {
      return fallback;
    }
    return text.trim().slice(0, 500) || fallback;
  }
}

async function functionsRequest(
  options: FunctionOptions,
  operation: "deletion" | "recovery",
): Promise<Response> {
  if (
    !options.functionId.trim() ||
    options.functionId === "." ||
    options.functionId === ".."
  ) {
    throw new Error(
      "A non-empty Function ID other than '.' or '..' is required.",
    );
  }
  const apiKey = options.apiKey ?? process.env["BROWSERBASE_API_KEY"];
  if (!apiKey) {
    throw new Error(
      "Missing Browserbase API key. Set BROWSERBASE_API_KEY or pass apiKey.",
    );
  }

  const baseUrl = getApiUrl(options.baseUrl).replace(/\/+$/, "");
  const suffix = operation === "recovery" ? "/recover" : "";
  const url = `${baseUrl}/v1/functions/${encodeURIComponent(options.functionId)}${suffix}`;
  const response = await (options.fetch ?? globalThis.fetch)(url, {
    method: operation === "deletion" ? "DELETE" : "POST",
    headers: { "x-bb-api-key": apiKey },
  });
  if (!response.ok) {
    throw new FunctionApiError(
      operation,
      response.status,
      await errorMessage(response),
    );
  }
  return response;
}

/**
 * Soft-delete a Function. Resolves without a value on HTTP 204.
 * Missing, inaccessible, and already-deleted Functions return HTTP 404.
 */
export async function deleteFunction(
  options: DeleteFunctionOptions,
): Promise<void> {
  const response = await functionsRequest(options, "deletion");
  if (response.status !== 204) {
    throw new Error(
      `Unexpected Function deletion response: HTTP ${response.status}; expected HTTP 204.`,
    );
  }
}

/**
 * Recover a Function within seven days and return its resource.
 * An already-active Function also succeeds. Missing/inaccessible/expired Functions
 * return HTTP 404; a conflicting active name returns HTTP 409.
 */
export async function recoverFunction(
  options: RecoverFunctionOptions,
): Promise<BrowserbaseFunction> {
  const response = await functionsRequest(options, "recovery");
  const invalidResponse = () =>
    new Error(
      `Unexpected Function recovery response: HTTP ${response.status}; expected HTTP 200 with a Function resource.`,
    );
  if (response.status !== 200) throw invalidResponse();
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw invalidResponse();
  }
  const result = functionSchema.safeParse(body);
  if (!result.success) throw invalidResponse();
  return result.data;
}
