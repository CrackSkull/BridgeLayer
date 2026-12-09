import { randomUUID } from "node:crypto";
import { documentStatusChangedSchema, type DocumentStatusChangedEvent } from "./event.js";
import { renderDocumentStatusChanged } from "./template.js";

const allowedHostname = "discord.com";
const webhookPathPattern = /^\/api\/webhooks\/[0-9]+\/[A-Za-z0-9._-]+$/u;

export function validateDiscordWebhookUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Webhook URL must be a valid Discord incoming-webhook URL.");
  }
  if (
    url.protocol !== "https:" || url.hostname !== allowedHostname ||
    (url.port !== "" && url.port !== "443") || url.username !== "" || url.password !== "" ||
    url.search !== "" || url.hash !== "" || !webhookPathPattern.test(url.pathname)
  ) {
    throw new Error("Webhook URL must use the supported Discord incoming-webhook URL format.");
  }
  return url;
}

export type SendOutcome =
  | { status: "succeeded"; correlationId: string }
  | { status: "failed"; correlationId: string; errorCategory: "invalid_webhook" | "discord_rejected" | "redirect_rejected" }
  | { status: "indeterminate"; correlationId: string; errorCategory: "timeout_or_network_error" };

export type FetchLike = (input: URL | RequestInfo, init?: RequestInit) => Promise<Response>;

export interface SendOptions {
  webhookUrl: string;
  template?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

export async function sendDocumentStatusChanged(
  input: unknown,
  options: SendOptions,
): Promise<SendOutcome> {
  const correlationId = randomUUID();
  const event = documentStatusChangedSchema.parse(input) as DocumentStatusChangedEvent;
  const content = renderDocumentStatusChanged(event, options.template);
  const endpoint = validateDiscordWebhookUrl(options.webhookUrl);
  endpoint.searchParams.set("wait", "true");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const response = await (options.fetchImpl ?? fetch)(endpoint, {
      method: "POST",
      redirect: "manual",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
    if (response.status >= 300 && response.status < 400) {
      return { status: "failed", correlationId, errorCategory: "redirect_rejected" };
    }
    if (response.ok) return { status: "succeeded", correlationId };
    if (response.status === 401 || response.status === 404) {
      return { status: "failed", correlationId, errorCategory: "invalid_webhook" };
    }
    return { status: "failed", correlationId, errorCategory: "discord_rejected" };
  } catch {
    return { status: "indeterminate", correlationId, errorCategory: "timeout_or_network_error" };
  } finally {
    clearTimeout(timeout);
  }
}

export function validateEvent(input: unknown): DocumentStatusChangedEvent {
  return documentStatusChangedSchema.parse(input) as DocumentStatusChangedEvent;
}
