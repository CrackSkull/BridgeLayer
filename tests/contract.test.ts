import assert from "node:assert/strict";
import test from "node:test";
import {
  DOCUMENT_STATUSES,
  DocumentStatusChangedEventSchema,
  normalizeIsoTimestamp,
  parseDocumentStatusChangedEvent,
} from "../src/contract.js";

const fixture = {
  event: "document.status_changed",
  schemaVersion: 1,
  data: { status: "awaiting_signature", updatedAt: "2026-12-01T10:30:00Z" },
};

test("accepts the approved statuses and optional documentRef", () => {
  assert.equal(DOCUMENT_STATUSES.length, 6);
  assert.equal(parseDocumentStatusChangedEvent(fixture).data.documentRef, undefined);
  assert.equal(
    parseDocumentStatusChangedEvent({
      ...fixture,
      data: { ...fixture.data, documentRef: "DOC-1042" },
    }).data.documentRef,
    "DOC-1042",
  );
});

test("rejects unknown statuses and extra fields", () => {
  assert.equal(
    DocumentStatusChangedEventSchema.safeParse({
      ...fixture,
      data: { ...fixture.data, status: "draft" },
    }).success,
    false,
  );
  assert.equal(
    DocumentStatusChangedEventSchema.safeParse({
      ...fixture,
      data: { ...fixture.data, email: "private@example.test" },
    }).success,
    false,
  );
});

test("normalizes offset timestamps to UTC", () => {
  assert.equal(
    normalizeIsoTimestamp("2026-12-01T12:30:00+02:00"),
    "2026-12-01T10:30:00.000Z",
  );
});

test("rejects timezone-less, impossible, and out-of-range timestamps", () => {
  for (const timestamp of [
    "2026-12-01T10:30:00",
    "2026-02-30T10:30:00Z",
    "2026-12-01T25:30:00Z",
    "2026-12-01T10:30:00+15:00",
  ]) {
    assert.throws(() => normalizeIsoTimestamp(timestamp));
  }
});

test("rejects empty, too long, and control-containing document references", () => {
  for (const documentRef of ["", "x".repeat(65), "DOC\n1042"]) {
    assert.equal(
      DocumentStatusChangedEventSchema.safeParse({
        ...fixture,
        data: { ...fixture.data, documentRef },
      }).success,
      false,
    );
  }
});
