/**
 * Synthetic application-event adapter. Adapt the source fields below to your
 * own backend event shape before using this handler in production.
 */
import { mapApplicationDocumentEvent } from "./applicationMapping.js";
import {
  sendDocumentStatusChangedFromEnvironment,
  type SendOptions,
  type SendOutcome,
} from "../src/index.js";

// Preserve the mapper's original import path for existing consumers.
export { mapApplicationDocumentEvent } from "./applicationMapping.js";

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
