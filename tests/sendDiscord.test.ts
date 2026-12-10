import assert from "node:assert/strict";
import test from "node:test";
import { sendDocumentStatusChanged } from "../src/sendDiscord.js";

const webhookUrl = "https://discord.com/api/webhooks/123456789012345678/TEST_ONLY_NOT_A_CREDENTIAL";
const event = {
  event: "document.status_changed",
  schemaVersion: 1,
  data: { status: "awaiting_signature", updatedAt: "2026-12-01T10:30:00Z" },
};

test("sends with wait confirmation, safe mentions, and no exposed response body", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const result = await sendDocumentStatusChanged(event, {
    webhookUrl,
    correlationId: "synthetic-correlation-id",
    fetchImpl: async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response("{\"id\":\"synthetic-message-id\"}", { status: 200 });
    },
  });

  assert.deepEqual(result, { status: "succeeded", correlationId: "synthetic-correlation-id" });
  assert.match(requestUrl, /[?]wait=true$/u);
  assert.equal(requestInit?.redirect, "manual");
  const requestBody = JSON.parse(String(requestInit?.body)) as {
    content: string;
    allowed_mentions: { parse: string[] };
  };
  assert.equal(requestBody.content, "Document status changed to Awaiting signature (updated 2026-12-01T10:30:00.000Z).");
  assert.deepEqual(requestBody.allowed_mentions, { parse: [] });
  assert.equal(JSON.stringify(result).includes("synthetic-message-id"), false);
  assert.equal(JSON.stringify(result).includes("TEST_ONLY_NOT_A_CREDENTIAL"), false);
});

test("rejects a redirect without following it", async () => {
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

test("returns sanitized outcomes for Discord HTTP rejections without retrying", async () => {
  const cases = [
    { httpStatus: 401, errorCategory: "invalid_webhook" },
    { httpStatus: 404, errorCategory: "invalid_webhook" },
    { httpStatus: 429, errorCategory: "discord_rejected" },
    { httpStatus: 500, errorCategory: "discord_rejected" },
    { httpStatus: 503, errorCategory: "discord_rejected" },
  ] as const;

  for (const { httpStatus, errorCategory } of cases) {
    let calls = 0;
    const responseBody = `synthetic response details for status ${httpStatus}`;
    const result = await sendDocumentStatusChanged(event, {
      webhookUrl,
      correlationId: `synthetic-http-${httpStatus}`,
      fetchImpl: async () => {
        calls += 1;
        return new Response(responseBody, { status: httpStatus });
      },
    });

    assert.deepEqual(result, {
      status: "failed",
      correlationId: `synthetic-http-${httpStatus}`,
      errorCategory,
    });
    assert.equal(calls, 1);
    assert.equal(JSON.stringify(result).includes(responseBody), false);
  }
});

test("classifies network failure as indeterminate without automatic retry or secret leakage", async () => {
  let calls = 0;
  const result = await sendDocumentStatusChanged(event, {
    webhookUrl,
    fetchImpl: async () => {
      calls += 1;
      throw new Error(`synthetic failure ${webhookUrl}`);
    },
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.status, "indeterminate");
  assert.equal(JSON.stringify(result).includes("TEST_ONLY_NOT_A_CREDENTIAL"), false);
});

test("aborts at the default eight-second timeout and returns indeterminate without retry", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  let signal: AbortSignal | undefined;
  const resultPromise = sendDocumentStatusChanged(event, {
    webhookUrl,
    fetchImpl: async (_input, init) => {
      calls += 1;
      signal = init?.signal ?? undefined;
      assert.ok(signal);
      return await new Promise<Response>((_resolve, reject) => {
        signal!.addEventListener("abort", () => reject(new Error("mock fetch aborted")), { once: true });
      });
    },
  });

  context.mock.timers.tick(7_999);
  assert.equal(signal?.aborted, false);
  context.mock.timers.tick(1);
  assert.equal(signal?.aborted, true);

  const result = await resultPromise;
  assert.deepEqual(result.status, "indeterminate");
  assert.equal(calls, 1);
});

test("rejects invalid event input before calling fetch", async () => {
  let calls = 0;
  await assert.rejects(
    sendDocumentStatusChanged({ ...event, data: { ...event.data, status: "unknown" } }, {
      webhookUrl,
      fetchImpl: async () => {
        calls += 1;
        return new Response(null, { status: 200 });
      },
    }),
  );
  assert.equal(calls, 0);
});
