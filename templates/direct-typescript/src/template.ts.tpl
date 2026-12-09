import { statusLabels, type DocumentStatusChangedEvent } from "./event.js";

export const defaultTemplate = __DEFAULT_TEMPLATE_JSON__;
const allowedTokens = new Set(["statusLabel", "updatedAt", "documentRef"]);
const tokenPattern = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/gu;

export function validateTemplate(template: string): void {
  const tokens = [...template.matchAll(tokenPattern)];
  const residue = template.replace(tokenPattern, "");
  if (residue.includes("{{") || residue.includes("}}")) {
    throw new Error("Template contains an invalid or incomplete placeholder.");
  }
  for (const [, token] of tokens) {
    if (!allowedTokens.has(token!)) throw new Error(`Template field '${token}' is not allowed.`);
  }
}

function escapeDiscordText(value: string): string {
  return value.replace(/\\/gu, "\\\\").replace(/([*_~`|>])/gu, "\\$1").replace(/@/gu, "@\u200b");
}

export function renderDocumentStatusChanged(
  event: DocumentStatusChangedEvent,
  template = defaultTemplate,
): string {
  validateTemplate(template);
  const values: Record<string, string | undefined> = {
    statusLabel: statusLabels[event.data.status],
    updatedAt: event.data.updatedAt,
    documentRef: event.data.documentRef,
  };
  const message = template.replace(tokenPattern, (_match, token: string) => {
    const value = values[token];
    if (value === undefined) throw new Error(`Template field '${token}' is required but was not provided.`);
    return escapeDiscordText(value);
  });
  if (message.length === 0 || message.length > 2000) {
    throw new Error("Rendered message must be between 1 and 2000 characters.");
  }
  return message;
}
