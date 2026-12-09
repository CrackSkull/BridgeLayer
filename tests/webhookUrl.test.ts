import assert from "node:assert/strict";
import test from "node:test";
import { getDiscordWebhookUrlFromEnvironment, validateDiscordWebhookUrl } from "../src/webhookUrl.js";

const validUrl = "https://discord.com/api/webhooks/123456789012345678/TEST_ONLY_NOT_A_CREDENTIAL";

test("accepts the supported HTTPS webhook URL shape", () => {
  assert.equal(validateDiscordWebhookUrl(validUrl).hostname, "discord.com");
});

test("rejects non-Discord hosts and URL features outside the allowlist", () => {
  const invalidUrls = [
    "http://discord.com/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL",
    "https://discord.com.attacker.invalid/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL",
    "https://attacker.invalid/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL",
    "https://discord.com:444/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL",
    "https://user@discord.com/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL",
    "https://discord.com/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL?next=x",
    "https://discord.com/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL!",
    "https://discord.com/api/webhooks/123/TEST_ONLY_NOT_A_CREDENTIAL!",
    "https://discord.com/api/users/@me",
  ];
  for (const value of invalidUrls) assert.throws(() => validateDiscordWebhookUrl(value));
});

test("loads a webhook URL from the named environment variable without echoing it on error", () => {
  assert.equal(getDiscordWebhookUrlFromEnvironment("HOOK", { HOOK: validUrl }), validUrl);
  assert.throws(
    () => getDiscordWebhookUrlFromEnvironment("HOOK", {}),
    (error: unknown) => error instanceof Error && !error.message.includes("TEST_ONLY_NOT_A_CREDENTIAL"),
  );
});
