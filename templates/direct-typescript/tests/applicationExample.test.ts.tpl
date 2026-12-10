import assert from "node:assert/strict";
import test from "node:test";
import {
  handleApplicationDocumentStatusChanged,
  mapApplicationDocumentEvent,
} from "../examples/handleApplicationEvent.js";

const webhookUrlEnvironmentVariable = "__WEBHOOK_URL_ENV_TEXT__";
const testWebhookUrl = "https://discord.com/api/webhooks/0/TEST_ONLY_NOT_A_CREDENTIAL";
const applicationEvent = {
  document: {
    status: "awaiting_signature",
    changedAt: "2026-12-01T10:30:00-05:00",
    reference: "SYNTHETIC-DOC-42",
  },
};

test("keeps the mapper export available from the original adapter module", () => {
  assert.equal(mapApplicationDocumentEvent(applicationEvent).data.status, "awaiting_signature");
});

test("explicitly invoking the delivery handler performs exactly one mocked fetch", async () => {
  process.env[webhookUrlEnvironmentVariable] = testWebhookUrl;
  let fetchCalls = 0;
  let requestBody: unknown;
  try {
    const outcome = await handleApplicationDocumentStatusChanged(applicationEvent, {
      fetchImpl: async (_input, init) => {
        fetchCalls += 1;
        requestBody = JSON.parse(String(init?.body)) as unknown;
        return new Response(null, { status: 204 });
      },
    });
    assert.equal(outcome.status, "succeeded");
    assert.equal(fetchCalls, 1);
    assert.deepEqual(requestBody, {
      content: "Document status changed to Awaiting signature (updated 2026-12-01T15:30:00.000Z).",
      allowed_mentions: { parse: [] },
    });
  } finally {
    delete process.env[webhookUrlEnvironmentVariable];
  }
});

test("invalid mapping never reaches delivery", () => {
  let fetchCalls = 0;
  assert.throws(() => handleApplicationDocumentStatusChanged({
    document: { ...applicationEvent.document, status: "unknown" },
  }, {
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(null, { status: 204 });
    },
  }));
  assert.equal(fetchCalls, 0);
});
