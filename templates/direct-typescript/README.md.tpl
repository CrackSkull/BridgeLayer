# Direct Discord document-status integration

Generated for `__EVENT_NAME_JSON__` schema version __SCHEMA_VERSION__. This code runs in your backend and calls Discord directly. It has no BridgeLayer runtime dependency.

## Setup

1. Use Node.js 22 or later.
2. Install dependencies with `npm install`.
3. Set `__WEBHOOK_URL_ENV_TEXT__` in your deployment environment or secret manager. Never commit the real URL.
4. Adapt your application's event to the BridgeLayer event contract. See [`examples/applicationMapping.ts`](examples/applicationMapping.ts) for the mapping and [`examples/handleApplicationEvent.ts`](examples/handleApplicationEvent.ts) for the explicit delivery wrapper.

The generated environment variable name is `__WEBHOOK_URL_ENV_TEXT__`.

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

The mapping tests use synthetic values only and need no webhook environment variable or fetch mock. The separate delivery tests inject mocked fetch; the full test suite uses no real credentials and does not contact Discord. Configure `__WEBHOOK_URL_ENV_TEXT__` through your deployment environment or secret manager, and never commit the webhook URL.

Only calling `handleApplicationDocumentStatusChanged(applicationEvent)` from your backend invokes the sender and can send a Discord message. It maps and validates the input, then uses the configured secret to deliver. Importing either example module or calling the mapping function does not send. The example has no automatic execution or live-send CLI command. The test suite does not verify delivery to a real Discord channel.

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
