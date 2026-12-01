# Browserbase Functions Node SDK

[![NPM version](https://img.shields.io/npm/v/@browserbasehq/sdk-functions.svg)](https://npmjs.org/package/@browserbasehq/sdk-functions)

The Browserbase Functions SDK lets you define serverless browser automation functions on [Browserbase](https://browserbase.com). Each function gets a managed browser session — write your automation logic with `defineFn`, test it locally, and publish it to the cloud.

The full documentation can be found on [docs.browserbase.com](https://docs.browserbase.com/platform/functions/quickstart).

## Installation

```sh
pnpm add @browserbasehq/sdk-functions
```

or with npm:

```sh
npm install @browserbasehq/sdk-functions
```

## Developing and deploying functions

The bundled `bb` CLI is no longer shipped with this package. Scaffold, run, and publish functions with the [Browse CLI](https://www.npmjs.com/package/browse) (`browse functions`):

```sh
npm install -g browse

browse functions init my-project
cd my-project
```

Add your Browserbase API key:

```sh
export BROWSERBASE_API_KEY=your_api_key_here
```

The starter function uses [Stagehand](https://docs.stagehand.dev), which needs its extension in the browser session. Upload the extension then paste the returned `id` into `extensionId` in `index.ts`:

```sh
browse cloud extensions upload --stagehand
```

Start the local development server:

```sh
browse functions dev index.ts
```

When ready, publish to Browserbase:

```sh
browse functions publish index.ts
```

Invoke a deployed function:

```sh
browse functions invoke <function-id> --params '{"url":"https://example.com"}'
```

Then [attach your API key as a secret](#secrets) to the published function.

See the [Functions quickstart](https://docs.browserbase.com/platform/functions/quickstart) and the [Browse CLI command reference](https://docs.browserbase.com/integrations/skills/browse-cli).

## Usage

### Basic Function

```ts
import { defineFn } from "@browserbasehq/sdk-functions";

defineFn("hello-world", async () => {
  return { message: "Hello from Browserbase!" };
});
```

### Browser Automation

Every function receives a `context` with a managed browser session. Connect [Stagehand](https://docs.stagehand.dev) to it by session ID:

```ts
import { defineFn } from "@browserbasehq/sdk-functions";
import { browserbase, Stagehand } from "@browserbasehq/stagehand";
import { z } from "zod/v4";

defineFn(
  "scrape-titles",
  async (context) => {
    const browser = await browserbase.connect({
      // The local dev server has no secrets, so fall back to the environment.
      apiKey:
        context.secrets.BROWSERBASE_API_KEY ?? process.env.BROWSERBASE_API_KEY!,
      sessionId: context.session.id,
    });
    // In this example, Stagehand uses the Model Gateway where Browserbase charges for the tokens
    const stagehand = await Stagehand.create({ browser });
    const page = (await browser.context.activePage())!;

    await page.goto("https://news.ycombinator.com");
    const { data } = await stagehand.extract(
      "Extract the titles of the top 5 stories",
      z.object({ titles: z.array(z.string()).max(5) }),
    );

    await stagehand.close();
    return { titles: data.titles };
  },
  // The ID from `browse cloud extensions upload --stagehand`. Stagehand needs its extension in the session.
  { sessionConfig: { extensionId: "your-extension-id" } },
);
```

### Parameter Validation

Use [Zod](https://zod.dev) schemas to validate parameters passed to your function:

```ts
import { defineFn } from "@browserbasehq/sdk-functions";
import z from "zod";

defineFn(
  "multiply",
  async (_context, params) => {
    return { result: params.a * params.b };
  },
  {
    parametersSchema: z.object({
      a: z.number(),
      b: z.number(),
    }),
  },
);
```

### Custom Browser Configuration

Pass `sessionConfig` to customize the browser session (uses the same options as the [Browserbase SDK session create params](https://docs.browserbase.com/reference/api/create-a-session)):

```ts
import { defineFn } from "@browserbasehq/sdk-functions";
import { browserbase, Stagehand } from "@browserbasehq/stagehand";
import { z } from "zod/v4";

defineFn(
  "stealth-scraper",
  async (context) => {
    const browser = await browserbase.connect({
      apiKey:
        context.secrets.BROWSERBASE_API_KEY ?? process.env.BROWSERBASE_API_KEY!,
      sessionId: context.session.id,
    });
    const stagehand = await Stagehand.create({ browser });
    const page = (await browser.context.activePage())!;

    await page.goto("https://example.com");
    const { data } = await stagehand.extract(
      "Extract the main text of the page",
      z.object({ content: z.string() }),
    );

    await stagehand.close();
    return { content: data.content };
  },
  {
    sessionConfig: {
      extensionId: "your-extension-id", // Stagehand's extension
      browserSettings: { advancedStealth: true },
    },
  },
);
```

### Secrets

Keep API keys in encrypted project secrets. Each secret attached to a function is available as `context.secrets[name]`. The Stagehand examples read `BROWSERBASE_API_KEY` this way. They don't need a model API key: without a `model` option, Stagehand uses the [Browserbase Model Gateway](https://docs.stagehand.dev/v4/configuration/models#model-gateway), which picks a model for each call. Browserbase charges for the tokens.

Create the secret and attach it to the published function with the [`browse` CLI](https://www.npmjs.com/package/browse):

```sh
browse cloud secrets create BROWSERBASE_API_KEY --env BROWSERBASE_API_KEY
browse functions secrets attach <functionId> <secretId>
```

Use the Function ID from `builtFunctions[].id` in the publish output. The local development server doesn't pass secrets, so the examples fall back to the values in the environment.

## Configuration

Set variables in your environment for the Browse CLI and the local development server. Deployed functions read them from [secrets](#secrets) instead.

| Variable              | Required | Description              |
| --------------------- | -------- | ------------------------ |
| `BROWSERBASE_API_KEY` | Yes      | Your Browserbase API key |

Get your API key from [browserbase.com](https://browserbase.com).

## Requirements

- Node.js 18+
- TypeScript >= 4.5
