import assert from "node:assert/strict";
import test from "node:test";
import { handleApplicationDocumentStatusChanged, mapApplicationDocumentEvent } from "../examples/handleApplicationEvent.js";

const webhookUrlEnvironmentVariable = "__WEBHOOK_URL_ENV_TEXT__";
const testWebhookUrl = "https://discord.com/api/webhooks/0/TEST_ONLY_NOT_A_CREDENTIAL";
const applicationEvent = {
  document: {
    status: "awaiting_signature",
    changedAt: "2026-12-01T10:30:00-05:00",
    reference: "SYNTHETIC-DOC-42",
  },
};

test("maps a synthetic application event and sends through the mocked fetch", async () => {
  const previousWebhookUrl = process.env[webhookUrlEnvironmentVariable];
  process.env[webhookUrlEnvironmentVariable] = testWebhookUrl;
  let fetchCalls = 0;
  let requestBody: unknown;
  try {
    const event = mapApplicationDocumentEvent(applicationEvent);
    assert.deepEqual(event, {
      event: "__EVENT_NAME_JSON__",
      schemaVersion: __SCHEMA_VERSION__,
      data: {
        status: "awaiting_signature",
        updatedAt: "2026-12-01T15:30:00.000Z",
        documentRef: "SYNTHETIC-DOC-42",
      },
    });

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
    if (previousWebhookUrl === undefined) delete process.env[webhookUrlEnvironmentVariable];
    else process.env[webhookUrlEnvironmentVariable] = previousWebhookUrl;
  }
});

test("rejects invalid application mappings before invoking fetch", async () => {
  const previousWebhookUrl = process.env[webhookUrlEnvironmentVariable];
  process.env[webhookUrlEnvironmentVariable] = testWebhookUrl;
  let fetchCalls = 0;
  try {
    assert.throws(
      () => mapApplicationDocumentEvent({ document: { ...applicationEvent.document, status: "unknown" } }),
    );
    await assert.rejects(
      handleApplicationDocumentStatusChanged({
        document: { ...applicationEvent.document, changedAt: "not-a-timestamp" },
      }, {
        fetchImpl: async () => {
          fetchCalls += 1;
          return new Response(null, { status: 204 });
        },
      }),
    );
    assert.equal(fetchCalls, 0);
  } finally {
    if (previousWebhookUrl === undefined) delete process.env[webhookUrlEnvironmentVariable];
    else process.env[webhookUrlEnvironmentVariable] = previousWebhookUrl;
  }
});

test("rejects omitted required application fields before invoking fetch", async () => {
  const previousWebhookUrl = process.env[webhookUrlEnvironmentVariable];
  process.env[webhookUrlEnvironmentVariable] = testWebhookUrl;
  let fetchCalls = 0;
  const missingRequiredFields = [
    { document: { changedAt: applicationEvent.document.changedAt, reference: applicationEvent.document.reference } },
    { document: { status: applicationEvent.document.status, reference: applicationEvent.document.reference } },
  ];
  try {
    for (const invalidEvent of missingRequiredFields) {
      assert.throws(() => mapApplicationDocumentEvent(invalidEvent));
      await assert.rejects(handleApplicationDocumentStatusChanged(invalidEvent, {
        fetchImpl: async () => {
          fetchCalls += 1;
          return new Response(null, { status: 204 });
        },
      }));
    }
    assert.equal(fetchCalls, 0);
  } finally {
    if (previousWebhookUrl === undefined) delete process.env[webhookUrlEnvironmentVariable];
    else process.env[webhookUrlEnvironmentVariable] = previousWebhookUrl;
  }
});
