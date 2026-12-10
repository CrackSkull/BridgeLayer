# Direct Discord document-status integration

Generated for `__EVENT_NAME_JSON__` schema version __SCHEMA_VERSION__. This code runs in your backend and calls Discord directly. It has no BridgeLayer runtime dependency.

## Setup

1. Use Node.js 22 or later.
2. Install dependencies with `npm install`.
3. Set `__WEBHOOK_URL_ENV_TEXT__` in your deployment environment or secret manager. Never commit the real URL.
4. Adapt your application's event to the BridgeLayer event contract, then call `handleApplicationDocumentStatusChanged(event)` from your backend when the document status changes. See [`examples/handleApplicationEvent.ts`](examples/handleApplicationEvent.ts) for a synthetic example to adapt.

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

Open `examples/handleApplicationEvent.ts` in the generated package. Its synthetic application event uses `document.status`, `document.changedAt`, and optional `document.reference`. Adapt both the source schema and mapping to your application's event shape; preserve validation against the `document.status_changed` contract. `changedAt` must be an ISO 8601 timestamp with an explicit timezone.

From the BridgeLayer checkout root, enter the generated package directory, install its dependencies, and run the offline tests:

```sh
cd generated/document-status-discord-v1
npm install
npm test
```

The tests use mocked fetch and synthetic values only; they do not contact Discord. Configure `__WEBHOOK_URL_ENV_TEXT__` through your deployment environment or secret manager, and never commit the webhook URL.

Call `handleApplicationDocumentStatusChanged(applicationEvent)` explicitly from your backend when you intend to send a notification. Calling it uses the configured secret to send to Discord; the example has no automatic execution or live-send CLI command. The test suite does not verify delivery to a real Discord channel.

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
