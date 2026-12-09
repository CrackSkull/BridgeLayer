const allowedHostname = "discord.com";
const webhookPathPattern = /^\/api\/webhooks\/[0-9]+\/[A-Za-z0-9._-]+$/u;

/** Validate an incoming webhook URL without logging or returning its secret token. */
export function validateDiscordWebhookUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("DISCORD_WEBHOOK_URL must be a valid Discord webhook URL.");
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== allowedHostname ||
    (url.port !== "" && url.port !== "443") ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== "" ||
    !webhookPathPattern.test(url.pathname)
  ) {
    throw new Error("DISCORD_WEBHOOK_URL must use the supported Discord incoming-webhook URL format.");
  }

  return url;
}

export function getDiscordWebhookUrlFromEnvironment(
  environmentVariable = "DISCORD_WEBHOOK_URL",
  environment: NodeJS.ProcessEnv = process.env,
): string {
  const value = environment[environmentVariable];
  if (!value) {
    throw new Error(`Set ${environmentVariable} in the runtime environment before sending.`);
  }
  validateDiscordWebhookUrl(value);
  return value;
}
