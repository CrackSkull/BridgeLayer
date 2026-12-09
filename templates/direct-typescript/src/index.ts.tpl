import { getWebhookUrl } from "./config.js";
import { sendDocumentStatusChanged, type SendOptions, type SendOutcome } from "./discordWebhook.js";

export { defaultTemplate, renderDocumentStatusChanged } from "./template.js";
export { documentStatusChangedSchema, type DocumentStatusChangedEvent } from "./event.js";
export type { SendOptions, SendOutcome };

export async function sendDocumentStatusChangedFromEnvironment(
  event: unknown,
  options: Omit<SendOptions, "webhookUrl"> = {},
): Promise<SendOutcome> {
  return sendDocumentStatusChanged(event, { ...options, webhookUrl: getWebhookUrl() });
}
