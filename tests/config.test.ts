import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CONFIG, parseConfig } from "../src/config.js";

test("uses an environment variable name, never a secret value, in configuration", () => {
  const config = parseConfig(DEFAULT_CONFIG);
  assert.equal(config.connection.webhookUrlEnv, "DISCORD_WEBHOOK_URL");
  assert.equal(JSON.stringify(config).includes("abcdefghijklmnopqrstuv"), false);
});

test("rejects malformed environment variable names and unknown config fields", () => {
  assert.throws(() =>
    parseConfig({
      ...DEFAULT_CONFIG,
      connection: { ...DEFAULT_CONFIG.connection, webhookUrlEnv: "discord-url" },
    }),
  );
  assert.throws(() => parseConfig({ ...DEFAULT_CONFIG, credential: "secret" }));
});

test("validates a custom template at config-load time", () => {
  assert.throws(() =>
    parseConfig({ ...DEFAULT_CONFIG, template: { text: "{{unknownField}}" } }),
  );
});
