# BridgeLayer direct TypeScript slice

This repository contains a CLI generator and a direct TypeScript/Node.js integration for one event: `document.status_changed` sent to one Discord incoming webhook.

The generated integration calls Discord directly. It does not call BridgeLayer at runtime. The webhook URL is read from `DISCORD_WEBHOOK_URL` and is never written into generated configuration or source files.

## Commands

From the repository root, install dependencies and build the CLI before running it through the repository's npm script. Use new or empty output directories; initialization and generation do not overwrite non-empty directories.

```sh
npm install
npm run build
npm run cli -- init --event document.status_changed --out ./document-status-discord
npm run cli -- preview --config ./document-status-discord/bridgelayer.config.json --input ./document-status-discord/fixtures/document-status-changed.json
npm run cli -- generate --config ./document-status-discord/bridgelayer.config.json --out ./generated/document-status-discord-v1
```

`preview` renders synthetic or developer-provided input locally and makes no network requests. The CLI has no live-send command. The generated integration exposes a function for the developer's application to call; running that function can post to Discord and requires the developer to provide a real webhook URL in their own environment.

No real credentials or external requests are included in the repository or test suite.

## Event contract

The accepted status values are `sent`, `awaiting_signature`, `completed`, `declined`, `expired`, and `voided`. `updatedAt` must be a real ISO 8601 timestamp with an explicit timezone. It is normalized to UTC. `documentRef` is optional and must be a non-sensitive opaque reference if supplied.

Default message:

```text
Document status changed to {{statusLabel}} (updated {{updatedAt}}).
```

Custom templates may use only `statusLabel`, `updatedAt`, and `documentRef`. Referencing an absent optional `documentRef` is a validation error.

## Development

Install dependencies, then run `npm test`. Tests use an injected in-memory fetch mock and do not contact Discord.

## Controlled Discord smoke test

- One synthetic `document.status_changed` event was sent successfully to a private test channel.
- The expected `[BridgeLayer TEST]` message was verified.
- No retry was performed.
- The temporary webhook was revoked afterward.
