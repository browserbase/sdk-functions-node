import { execSync } from "node:child_process";
import {
  readdirSync,
  readFileSync,
  existsSync,
  cpSync,
  rmSync,
  mkdtempSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// ── Path constants ──────────────────────────────────────────────────

// Resolve the real project root relative to the compiled JS location.
// The compiled JS lives in dist-integration-test/tests/integration/,
// so we go up 3 levels to reach the project root.
export const PROJECT_ROOT = join(import.meta.dirname, "..", "..", "..");
const TEMPLATES_DIR = join(PROJECT_ROOT, "tests", "templates");

// ── Template discovery ──────────────────────────────────────────────

export interface Template {
  name: string;
  dir: string;
  entrypoint: string;
  expectedDir: string | null;
  invokeParams: unknown;
}

export function discoverTemplates(): Template[] {
  const templates: Template[] = [];

  for (const entry of readdirSync(TEMPLATES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;

    const dir = join(TEMPLATES_DIR, entry.name);
    const configPath = join(dir, "bb.test.json");

    if (!existsSync(configPath)) continue;

    const config = JSON.parse(readFileSync(configPath, "utf-8")) as {
      entrypoint: string;
      invokeParams?: unknown;
    };
    const expectedDir = join(dir, "expected");

    templates.push({
      name: entry.name,
      dir,
      entrypoint: config.entrypoint,
      expectedDir: existsSync(expectedDir) ? expectedDir : null,
      invokeParams: config.invokeParams ?? {},
    });
  }

  return templates;
}

// ── SDK tarball ─────────────────────────────────────────────────────

/**
 * Return the absolute path to the pre-built SDK tarball.
 * The tarball is created once by the pretest:integration script
 * (`pnpm pack`) before any test files run.
 */
export function getTarballPath(): string {
  const entries = readdirSync(PROJECT_ROOT);
  const tarball = entries.find(
    (f) => f.startsWith("browserbasehq-sdk-functions-") && f.endsWith(".tgz"),
  );

  if (!tarball) {
    throw new Error(
      "SDK tarball not found in project root. " +
        "Run `pnpm pack` (or use the pretest:integration script) first.",
    );
  }

  return join(PROJECT_ROOT, tarball);
}

// ── Template project setup ──────────────────────────────────────────

const COPY_EXCLUDE = new Set([
  "node_modules",
  "pnpm-lock.yaml",
  ".browserbase",
  "expected",
]);

/**
 * Copy a template directory to a temp dir and install the SDK tarball.
 * Returns the absolute path of the temp project directory.
 */
export function setupTemplateProject(
  template: Template,
  tarballPath: string,
): string {
  const tempDir = mkdtempSync(join(tmpdir(), `bb-test-${template.name}-`));

  // Copy template contents, excluding things we don't need in the project
  cpSync(template.dir, tempDir, {
    recursive: true,
    filter: (src) => {
      const basename = src.split("/").pop()!;
      if (src === template.dir) return true;
      return !COPY_EXCLUDE.has(basename);
    },
  });

  // Install SDK from tarball + all other deps from package.json.
  // Use npm instead of pnpm to avoid workspace env var interference
  // when running inside `pnpm test:integration`.
  execSync(`npm install ${tarballPath}`, {
    cwd: tempDir,
    stdio: "pipe",
    env: {
      ...process.env,
      npm_config_fund: "false",
      npm_config_audit: "false",
    },
  });

  return tempDir;
}

// ── Cleanup helpers ─────────────────────────────────────────────────

export function cleanupDir(dir: string): void {
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true });
  }
}
