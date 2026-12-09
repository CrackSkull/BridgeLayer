import { validateDiscordWebhookUrl } from "./discordWebhook.js";

const webhookUrlEnvironmentVariable = __WEBHOOK_URL_ENV_JSON__;

export function getWebhookUrl(environment: NodeJS.ProcessEnv = process.env): string {
  const value = environment[webhookUrlEnvironmentVariable];
  if (!value) throw new Error(`Set ${webhookUrlEnvironmentVariable} in the runtime environment before sending.`);
  validateDiscordWebhookUrl(value);
  return value;
}
