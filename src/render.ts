import { STATUS_LABELS, type DocumentStatusChangedEvent } from "./contract.js";

export const DEFAULT_TEMPLATE =
  "Document status changed to {{statusLabel}} (updated {{updatedAt}}).";
const allowedTokens = new Set(["statusLabel", "updatedAt", "documentRef"]);
const tokenPattern = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/gu;
const discordMessageLimit = 2000;

export function validateTemplate(template: string): void {
  const tokens = [...template.matchAll(tokenPattern)];
  const residue = template.replace(tokenPattern, "");
  if (residue.includes("{{") || residue.includes("}}")) {
    throw new Error("Template contains an invalid or incomplete placeholder.");
  }
  for (const [, token] of tokens) {
    if (!allowedTokens.has(token!)) {
      throw new Error(`Template field '${token}' is not allowed.`);
    }
  }
}

function escapeDiscordText(value: string): string {
  return value
    .replace(/\\/gu, "\\\\")
    .replace(/([*_~`|>])/gu, "\\$1")
    .replace(/@/gu, "@\u200b");
}

export function renderDocumentStatusChanged(
  event: DocumentStatusChangedEvent,
  template = DEFAULT_TEMPLATE,
): string {
  validateTemplate(template);
  const values: Record<string, string | undefined> = {
    statusLabel: STATUS_LABELS[event.data.status],
    updatedAt: event.data.updatedAt,
    documentRef: event.data.documentRef,
  };

  const rendered = template.replace(tokenPattern, (_placeholder, token: string) => {
    const value = values[token];
    if (value === undefined) {
      throw new Error(`Template field '${token}' is required but was not provided.`);
    }
    return escapeDiscordText(value);
  });

  if (rendered.length === 0 || rendered.length > discordMessageLimit) {
    throw new Error(`Rendered message must be between 1 and ${discordMessageLimit} characters.`);
  }
  return rendered;
}
