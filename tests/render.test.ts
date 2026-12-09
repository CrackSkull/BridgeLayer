import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_TEMPLATE } from "../src/render.js";
import { parseDocumentStatusChangedEvent } from "../src/contract.js";
import { renderDocumentStatusChanged, validateTemplate } from "../src/render.js";

const event = parseDocumentStatusChangedEvent({
  event: "document.status_changed",
  schemaVersion: 1,
  data: {
    status: "awaiting_signature",
    updatedAt: "2026-12-01T10:30:00Z",
    documentRef: "DOC-1042",
  },
});

test("renders the approved default message in UTC", () => {
  assert.equal(
    renderDocumentStatusChanged(event),
    "Document status changed to Awaiting signature (updated 2026-12-01T10:30:00.000Z).",
  );
  assert.equal(DEFAULT_TEMPLATE.includes("documentRef"), false);
});

test("allows documentRef only when present and escapes mentions and formatting", () => {
  assert.match(renderDocumentStatusChanged(event, "Document {{documentRef}}"), /DOC-1042/u);
  const withoutReference = parseDocumentStatusChangedEvent({
    ...event,
    data: { status: "completed", updatedAt: "2026-12-01T10:30:00Z" },
  });
  assert.throws(
    () => renderDocumentStatusChanged(withoutReference, "Document {{documentRef}}"),
    /required but was not provided/u,
  );

  const mentionEvent = parseDocumentStatusChangedEvent({
    ...event,
    data: { ...event.data, documentRef: "@everyone_*" },
  });
  const rendered = renderDocumentStatusChanged(mentionEvent, "{{documentRef}}");
  assert.equal(rendered.includes("@everyone"), false);
  assert.match(rendered, /\\_/u);
});

test("rejects unknown, incomplete, and oversized templates", () => {
  assert.throws(() => validateTemplate("{{email}}"), /not allowed/u);
  assert.throws(() => validateTemplate("{{statusLabel"), /invalid or incomplete/u);
  assert.throws(
    () => renderDocumentStatusChanged(event, "x".repeat(2001)),
    /between 1 and 2000/u,
  );
});
