# BridgeLayer Developer Preview v0.1

BridgeLayer helps backend developers scaffold and validate an integration before connecting it to their application. This preview generates a direct TypeScript/Node.js integration for one workflow: send a `document.status_changed` notification to one Discord incoming webhook.

The generated code runs in your backend and calls Discord directly using a webhook URL from your environment. BridgeLayer is not involved at runtime.

This preview does **not** provide other connectors or events, a managed BridgeLayer API/runtime, hosted credential storage, or a hosted dashboard.

## Prerequisites

- Node.js 22 or later
- npm

Check your installed versions:

```sh
node --version
npm --version
```

## Clone and build

```sh
git clone https://github.com/CrackSkull/BridgeLayer.git
cd BridgeLayer
npm install
npm run build
```

To run BridgeLayer's own offline test suite from the repository root, use `npm test`.

Run the remaining commands from the BridgeLayer repository root. Choose new output directories; `init` and `generate` refuse to overwrite non-empty directories.

## Generate an integration

### 1. Initialize

```sh
npm run cli -- init --event document.status_changed --out ./document-status-discord
```

This creates two starter files:

- `document-status-discord/bridgelayer.config.json` — non-secret integration settings, including the webhook environment-variable name.
- `document-status-discord/fixtures/document-status-changed.json` — a synthetic event for previewing.

Initialization does not ask for or store a webhook URL.

### 2. Preview the message

```sh
npm run cli -- preview --config ./document-status-discord/bridgelayer.config.json --input ./document-status-discord/fixtures/document-status-changed.json
```

The CLI validates the event and prints the rendered Discord message. Preview uses local files only; it does not contact Discord.

The event accepts `sent`, `awaiting_signature`, `completed`, `declined`, `expired`, or `voided`. `updatedAt` must be a real ISO 8601 timestamp with an explicit timezone and is normalized to UTC. `documentRef` is optional.

### 3. Generate the TypeScript package

```sh
npm run cli -- generate --config ./document-status-discord/bridgelayer.config.json --out ./generated/document-status-discord-v1
```

The package is written to `./generated/document-status-discord-v1` under the repository root. It contains the TypeScript sender, event contract, application-mapping example, mock-only tests, and setup instructions.

## Use the generated package

```sh
cd generated/document-status-discord-v1
npm install
npm test
```

The tests use synthetic data and mocked fetch; they do not send Discord messages. See the [generated package README](generated/document-status-discord-v1/README.md) for how to adapt the application mapping and configure the webhook environment variable.

## Safety boundaries

- `init`, `preview`, and `generate` are local-only and do not send Discord messages.
- The generated package has no managed BridgeLayer runtime dependency, and BridgeLayer does not store webhook credentials.
- Live delivery happens only when your application explicitly calls `handleApplicationDocumentStatusChanged(applicationEvent)` with its webhook URL configured in the runtime environment. The generated package has no live-send CLI command.
- A timeout can leave delivery uncertain; the sender does not retry automatically.

## Event contract and message

The default message is:

```text
Document status changed to {{statusLabel}} (updated {{updatedAt}}).
```

Custom templates may use `statusLabel`, `updatedAt`, and `documentRef`. Referencing an absent `documentRef` is a validation error.

## Validation record

- One synthetic event was sent successfully to a private Discord test channel, and the expected `[BridgeLayer TEST]` message was verified.
- No retry was performed; the temporary webhook was revoked afterward.
