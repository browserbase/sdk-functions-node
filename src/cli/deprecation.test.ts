import { describe, test } from "node:test";
import assert from "node:assert";

import {
  BB_DEPRECATION_MESSAGE,
  printBbDeprecationWarning,
} from "./deprecation.js";

describe("bb deprecation warning", () => {
  test("says bb is deprecated and removed in 2.0.0", () => {
    assert.match(BB_DEPRECATION_MESSAGE, /`bb` CLI .* is deprecated/);
    assert.match(BB_DEPRECATION_MESSAGE, /2\.0\.0/);
  });

  test("points to the Browse CLI and docs", () => {
    assert.match(BB_DEPRECATION_MESSAGE, /npm i -g browse/);
    assert.match(
      BB_DEPRECATION_MESSAGE,
      /browse functions init \| dev \| publish \| invoke/,
    );
    assert.ok(
      BB_DEPRECATION_MESSAGE.includes(
        "https://docs.browserbase.com/platform/functions/quickstart",
      ),
    );
    assert.ok(
      BB_DEPRECATION_MESSAGE.includes(
        "https://docs.browserbase.com/integrations/skills/browse-cli",
      ),
    );
  });

  test("writes the warning to the given stream", () => {
    const chunks: string[] = [];
    printBbDeprecationWarning({ write: (chunk: string) => chunks.push(chunk) });
    assert.equal(chunks.length, 1);
    assert.ok(chunks[0]?.startsWith(BB_DEPRECATION_MESSAGE));
  });
});
