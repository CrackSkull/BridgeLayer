import assert from "node:assert/strict";
import test from "node:test";
import { mapApplicationDocumentEvent } from "../examples/applicationMapping.js";

const applicationEvent = {
  document: {
    status: "awaiting_signature",
    changedAt: "2026-12-01T10:30:00-05:00",
    reference: "SYNTHETIC-DOC-42",
  },
};

test("maps and normalizes a synthetic application event without delivery setup", () => {
  assert.deepEqual(mapApplicationDocumentEvent(applicationEvent), {
    event: "__EVENT_NAME_JSON__",
    schemaVersion: __SCHEMA_VERSION__,
    data: {
      status: "awaiting_signature",
      updatedAt: "2026-12-01T15:30:00.000Z",
      documentRef: "SYNTHETIC-DOC-42",
    },
  });
});

test("rejects an invalid application status", () => {
  assert.throws(() => mapApplicationDocumentEvent({
    document: { ...applicationEvent.document, status: "unknown" },
  }));
});

test("rejects a malformed application timestamp", () => {
  assert.throws(() => mapApplicationDocumentEvent({
    document: { ...applicationEvent.document, changedAt: "not-a-timestamp" },
  }));
});

test("rejects missing required application fields", () => {
  assert.throws(() => mapApplicationDocumentEvent({
    document: { changedAt: applicationEvent.document.changedAt },
  }));
  assert.throws(() => mapApplicationDocumentEvent({
    document: { status: applicationEvent.document.status },
  }));
});
