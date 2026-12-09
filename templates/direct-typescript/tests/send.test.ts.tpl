import assert from "node:assert/strict";
import test from "node:test";
import { sendDocumentStatusChanged } from "../src/discordWebhook.js";
import { documentStatusChangedSchema } from "../src/event.js";
import { renderDocumentStatusChanged } from "../src/template.js";

const event = {
  event: "__EVENT_NAME_JSON__",
  schemaVersion: __SCHEMA_VERSION__,
  data: { status: "awaiting_signature", updatedAt: "2026-12-01T10:30:00Z" },
} as const;
const webhookUrl = "https://discord.com/api/webhooks/123456789012345678/TEST_ONLY_NOT_A_CREDENTIAL";

test("renders the synthetic event without a network request", () => {
  assert.equal(
    renderDocumentStatusChanged(documentStatusChangedSchema.parse(event)),
    "Document status changed to Awaiting signature (updated 2026-12-01T10:30:00.000Z).",
  );
});

test("constructs a safe webhook request and returns only a sanitized outcome", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const result = await sendDocumentStatusChanged(event, {
    webhookUrl,
    fetchImpl: async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response("{\"id\":\"message-id\"}", { status: 200 });
    },
  });

  assert.equal(result.status, "succeeded");
  assert.match(requestUrl, /[?]wait=true$/u);
  assert.equal(requestInit?.redirect, "manual");
  const payload = JSON.parse(String(requestInit?.body)) as {
    content: string;
    allowed_mentions: { parse: string[] };
  };
  assert.match(payload.content, /Awaiting signature/u);
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(JSON.stringify(result).includes("TEST_ONLY_NOT_A_CREDENTIAL"), false);
});

test("does not follow redirects", async () => {
  const result = await sendDocumentStatusChanged(event, {
    webhookUrl,
    fetchImpl: async (_input, init) => {
      assert.equal(init?.redirect, "manual");
      return new Response(null, { status: 302, headers: { location: "https://example.invalid/" } });
    },
  });
  assert.deepEqual(result.status, "failed");
  if (result.status === "failed") assert.equal(result.errorCategory, "redirect_rejected");
});

test("treats network failures as indeterminate and does not retry", async () => {
  let calls = 0;
  const result = await sendDocumentStatusChanged(event, {
    webhookUrl,
    fetchImpl: async () => {
      calls += 1;
      throw new Error(`failed for ${webhookUrl}`);
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.status, "indeterminate");
  assert.equal(JSON.stringify(result).includes("TEST_ONLY_NOT_A_CREDENTIAL"), false);
});
