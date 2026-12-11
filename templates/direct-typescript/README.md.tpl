# Direct Discord document-status integration

Generated for `__EVENT_NAME_JSON__` schema version __SCHEMA_VERSION__. This code runs in your backend and calls Discord directly. It has no BridgeLayer runtime dependency.

## Setup

1. Use Node.js 22 or later.
2. Install dependencies with `npm install`.
3. Create a Discord webhook and provide its URL to your backend at runtime; see the sections below.
4. Adapt your application's event to the BridgeLayer event contract. See [`examples/applicationMapping.ts`](examples/applicationMapping.ts) for the mapping and [`examples/handleApplicationEvent.ts`](examples/handleApplicationEvent.ts) for the explicit delivery wrapper.

The generated environment variable name is `__WEBHOOK_URL_ENV_TEXT__` (the default is `DISCORD_WEBHOOK_URL`).

## Creating a Discord webhook

In Discord, choose the server that should receive notifications, then choose the text channel. Open **Server Settings → Integrations → Webhooks**, create a webhook, select the destination channel, and copy its URL. You need permission to manage webhooks in that server. Discord's [webhook guide](https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks) has the current interface steps.

Anyone who gets the webhook URL can post to its channel. Treat the URL like a password.

## Local environment configuration

The generated package reads the configured variable from `process.env` when the delivery handler runs. It does not automatically load `.env` files; adding the URL to `.env` alone will not make it available. Your application or runtime must provide the variable. With the default configuration, use this Bash example to enter it without echoing it or putting it in the command history:

```sh
read -r -s -p 'Discord webhook URL: ' DISCORD_WEBHOOK_URL
printf '\n'
export DISCORD_WEBHOOK_URL
```

Start your backend from the same terminal so it inherits the variable. For a package generated with a custom `webhookUrlEnv`, use the variable name shown in `bridgelayer.config.json` instead. Do not paste a real URL into source code, a command, or this README.

## Security

- Never commit a webhook URL.
- Keep credentials out of source code, logs, screenshots, and test fixtures.
- If a webhook URL is exposed, revoke/delete that webhook in Discord, create a replacement, and update your runtime secret.

## Developer handoff

### Generate the package

Run these commands from the BridgeLayer checkout, with its npm dependencies installed. Use new output paths; `init` and `generate` refuse to overwrite non-empty directories.

```sh
npm run build
npm run cli -- init --event document.status_changed --out ./document-status-discord
npm run cli -- preview --config ./document-status-discord/bridgelayer.config.json --input ./document-status-discord/fixtures/document-status-changed.json
npm run cli -- generate --config ./document-status-discord/bridgelayer.config.json --out ./generated/document-status-discord-v1
```

The generated package will be at `./generated/document-status-discord-v1` relative to the BridgeLayer checkout.

### Adapt and test in your backend

Open `examples/applicationMapping.ts` in the generated package. Its synthetic application event uses `document.status`, `document.changedAt`, and optional `document.reference`. Adapt both the source schema and mapping to your application's event shape; preserve validation against the `document.status_changed` contract. `changedAt` must be an ISO 8601 timestamp with an explicit timezone. The exported `mapApplicationDocumentEvent(input)` function validates and returns the normalized event without loading the webhook secret or sending a message.

From the BridgeLayer checkout root, enter the generated package directory, install its dependencies, and run the offline tests:

```sh
cd generated/document-status-discord-v1
npm install
npm test
```

## Safe testing

The mapping tests use synthetic values only and need no webhook environment variable or fetch mock. Mocked delivery tests use a synthetic URL and mocked fetch; no working webhook is required, and the full test suite does not contact Discord. Configure `__WEBHOOK_URL_ENV_TEXT__` through your deployment environment or secret manager, and never commit the webhook URL.

The delivery wrapper is `examples/handleApplicationEvent.ts`; `tests/applicationExample.test.ts` is its generated test file, not an application module. Calling `handleApplicationDocumentStatusChanged(applicationEvent)` explicitly invokes the sender and can send a Discord message when called with real runtime credentials. It maps and validates the input, then uses the configured secret to deliver. The package also exports `sendDocumentStatusChangedFromEnvironment(event, options)`; explicitly calling it with real credentials can send too. Importing either example module or calling the mapping function does not send. The example has no automatic execution or live-send CLI command. The test suite does not verify delivery to a real Discord channel.

The following illustrative backend call site uses only synthetic application-event data. Adapt the fields to your application's event shape. When this function is invoked with a real webhook configured in the runtime environment, it can send a Discord message:

```ts
import { handleApplicationDocumentStatusChanged } from "./examples/handleApplicationEvent.js";

const applicationEvent: unknown = {
  document: {
    status: "completed",
    changedAt: "2026-12-01T15:30:00.000Z",
    reference: "SYNTHETIC-DOC-42",
  },
};

export async function notifyDiscordForDocumentStatusChanged(): Promise<void> {
  const outcome = await handleApplicationDocumentStatusChanged(applicationEvent);

  switch (outcome.status) {
    case "succeeded":
      console.info("Discord notification sent", outcome.correlationId);
      break;
    case "failed":
      console.error("Discord rejected the notification", outcome.errorCategory, outcome.correlationId);
      break;
    case "indeterminate":
      console.warn("Discord delivery outcome is unknown", outcome.errorCategory, outcome.correlationId);
      // Do not retry automatically: Discord may already have posted the message.
      // Check the destination before deciding whether to make a deliberate new call.
      break;
  }
}
```

The `.js` suffix is intentional. This package uses TypeScript's `NodeNext` module resolution and ESM, so relative imports use the emitted JavaScript extension even in TypeScript source.

### Test your application mapping independently

Add a test such as `tests/applicationMapping.custom.test.ts`. This calls only `mapApplicationDocumentEvent(input)`: it does not need a webhook environment variable, sender, or fetch mock. The mapper validates the application input, validates the mapped `DocumentStatusChangedEvent`, and returns its normalized timestamp.

```ts
import assert from "node:assert/strict";
import test from "node:test";
import type { DocumentStatusChangedEvent } from "../src/event.js";
import { mapApplicationDocumentEvent } from "../examples/applicationMapping.js";

test("maps my application event to the normalized BridgeLayer event", () => {
  const applicationEvent: unknown = {
    document: {
      status: "awaiting_signature",
      changedAt: "2026-12-01T10:30:00-05:00",
      reference: "SYNTHETIC-DOC-42",
    },
  };

  const event: DocumentStatusChangedEvent = mapApplicationDocumentEvent(applicationEvent);
  assert.deepEqual(event, {
    event: "document.status_changed",
    schemaVersion: 1,
    data: {
      status: "awaiting_signature",
      updatedAt: "2026-12-01T15:30:00.000Z",
      documentRef: "SYNTHETIC-DOC-42",
    },
  });

  assert.throws(() => mapApplicationDocumentEvent({
    document: { status: "unknown", changedAt: "2026-12-01T10:30:00Z" },
  }));
  assert.throws(() => mapApplicationDocumentEvent({
    document: { status: "completed", changedAt: "not-a-timestamp" },
  }));
  assert.throws(() => mapApplicationDocumentEvent({
    document: { status: "completed" },
  }));
});
```

The generated mapping tests cover valid mapping, UTC normalization, invalid status, malformed timestamps, and missing required fields. The generated delivery-handler test is `tests/applicationExample.test.ts`: it sets the configured environment variable to a synthetic test URL and injects `fetchImpl`, so the request is intercepted and no Discord message is sent. This test file is not the handler module; the handler is `examples/handleApplicationEvent.ts`. Do not put a real webhook URL in a test.

If you want a separate test of the delivery wrapper, pass a mocked `fetchImpl` in the handler's options and return a synthetic `Response`; the test still needs only a syntactically valid test URL in the configured environment variable. Never use a real webhook URL in this test.

## Duplicate delivery

Each sender call creates a new Discord message. The sender does not provide idempotency or deduplication, so repeated calls or redelivered application events can produce duplicate messages. Deduplicate events in your application before invoking the sender, using an application-owned stable event or delivery identifier.

## Preview and tests

The synthetic fixture can be passed to `renderDocumentStatusChanged` locally. `npm test` uses a mocked fetch and does not contact Discord. The example exports a handler but does not run it automatically; when your application calls it, the generated sender posts to Discord using the configured environment variable. This package contains no live-send CLI command.

## Event fields

The event accepts the approved status enum and an ISO 8601 `updatedAt` value with an explicit timezone. The timestamp is normalized to UTC. `documentRef` is optional; if a custom template references it while absent, rendering fails.

Default message:

```text
__DEFAULT_TEMPLATE_TEXT__
```

The webhook URL is a secret. Errors returned by this module do not include it or Discord response bodies. A timeout or network loss can leave message delivery uncertain; the module reports that as indeterminate and does not retry automatically.

## Troubleshooting

- **`invalid_webhook`** — Discord returned an unauthorized or not-found response. Check that the runtime supplied the current webhook URL for the configured variable; it may have been deleted or replaced.
- **`discord_rejected`** — Discord returned another unsuccessful response. Check the webhook and destination configuration, then investigate Discord availability. The generated result does not expose Discord's response body.
- **`redirect_rejected`** — The request received a redirect, which the sender refuses to follow. Check that the webhook URL is the direct Discord URL and has not been rewritten by a proxy.
- **`indeterminate`** (`timeout_or_network_error`) — A timeout or network failure prevented confirmation. Discord may still have posted the message. Check the destination before retrying; blind retries can create duplicates, and the sender does not retry automatically.

Webhook URL format errors and a missing environment variable are rejected before a send; check the variable name and the Discord webhook URL format if the handler throws instead of returning one of these outcomes.
