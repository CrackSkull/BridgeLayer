/**
 * Synthetic application-event adapter. Adapt the source fields below to your
 * own backend event shape before using this handler in production.
 */
import { z } from "zod";
import { documentStatusChangedSchema, type DocumentStatusChangedEvent } from "../src/event.js";
import {
  sendDocumentStatusChangedFromEnvironment,
  type SendOptions,
  type SendOutcome,
} from "../src/index.js";

const applicationEventSchema = z.object({
  document: z.object({
    status: z.string(),
    changedAt: z.string(),
    reference: z.string().optional(),
  }).strict(),
}).strict();

/** Map the synthetic application shape into BridgeLayer's validated contract. */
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

/**
 * Call this from your backend when its document status changes. It sends only
 * when called and uses the existing environment-based credential loader.
 */
export function handleApplicationDocumentStatusChanged(
  input: unknown,
  options: Omit<SendOptions, "webhookUrl"> = {},
): Promise<SendOutcome> {
  const event = mapApplicationDocumentEvent(input);
  return sendDocumentStatusChangedFromEnvironment(event, options);
}
