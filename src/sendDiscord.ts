import { randomUUID } from "node:crypto";
import { parseDocumentStatusChangedEvent, type DocumentStatusChangedEvent } from "./contract.js";
import { renderDocumentStatusChanged } from "./render.js";
import { validateDiscordWebhookUrl } from "./webhookUrl.js";

export type SendOutcome =
  | { status: "succeeded"; correlationId: string }
  | {
      status: "failed";
      correlationId: string;
      errorCategory: "invalid_webhook" | "discord_rejected" | "redirect_rejected";
    }
  | {
      status: "indeterminate";
      correlationId: string;
      errorCategory: "timeout_or_network_error";
    };

export type FetchLike = (
  input: URL | RequestInfo,
  init?: RequestInit,
) => Promise<Response>;

export interface SendOptions {
  webhookUrl: string;
  template?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  correlationId?: string;
}

export async function sendDocumentStatusChanged(
  input: unknown,
  options: SendOptions,
): Promise<SendOutcome> {
  const correlationId = options.correlationId ?? randomUUID();
  const event = parseDocumentStatusChangedEvent(input);
  const message = renderDocumentStatusChanged(event, options.template);
  const endpoint = validateDiscordWebhookUrl(options.webhookUrl);
  endpoint.searchParams.set("wait", "true");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  const fetchImpl = options.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      redirect: "manual",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        content: message,
        allowed_mentions: { parse: [] },
      }),
    });

    if (response.status >= 300 && response.status < 400) {
      return { status: "failed", correlationId, errorCategory: "redirect_rejected" };
    }
    if (response.ok) {
      // Do not read or retain Discord's message body.
      return { status: "succeeded", correlationId };
    }
    if (response.status === 401 || response.status === 404) {
      return { status: "failed", correlationId, errorCategory: "invalid_webhook" };
    }
    return { status: "failed", correlationId, errorCategory: "discord_rejected" };
  } catch {
    // The request may have reached Discord before the connection failed.
    return { status: "indeterminate", correlationId, errorCategory: "timeout_or_network_error" };
  } finally {
    clearTimeout(timeout);
  }
}
