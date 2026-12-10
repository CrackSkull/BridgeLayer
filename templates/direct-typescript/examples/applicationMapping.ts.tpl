/**
 * Synthetic application-event mapping. This module validates and maps data
 * only; it does not load credentials or send Discord messages.
 */
import { z } from "zod";
import { documentStatusChangedSchema, type DocumentStatusChangedEvent } from "../src/event.js";

const applicationEventSchema = z.object({
  document: z.object({
    status: z.string(),
    changedAt: z.string(),
    reference: z.string().optional(),
  }).strict(),
}).strict();

/** Map and validate the synthetic application shape against the event contract. */
export function mapApplicationDocumentEvent(input: unknown): DocumentStatusChangedEvent {
  const applicationEvent = applicationEventSchema.parse(input);
  return documentStatusChangedSchema.parse({
    event: "__EVENT_NAME_JSON__",
    schemaVersion: __SCHEMA_VERSION__,
    data: {
      status: applicationEvent.document.status,
      updatedAt: applicationEvent.document.changedAt,
      ...(applicationEvent.document.reference === undefined
        ? {}
        : { documentRef: applicationEvent.document.reference }),
    },
  });
}
