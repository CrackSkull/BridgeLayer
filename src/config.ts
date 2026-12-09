import { z } from "zod";
import { EVENT_NAME, SCHEMA_VERSION } from "./contract.js";
import { DEFAULT_TEMPLATE, validateTemplate } from "./render.js";

const environmentVariableSchema = z
  .string()
  .regex(/^[A-Z_][A-Z0-9_]*$/, "webhookUrlEnv must be an uppercase environment variable name.");

export const BridgeLayerConfigSchema = z
  .object({
    event: z.literal(EVENT_NAME),
    schemaVersion: z.literal(SCHEMA_VERSION),
    connection: z
      .object({
        provider: z.literal("discord-incoming-webhook"),
        webhookUrlEnv: environmentVariableSchema,
      })
      .strict(),
    template: z
      .object({
        text: z.string().min(1).max(2000).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type BridgeLayerConfig = z.infer<typeof BridgeLayerConfigSchema>;

export const DEFAULT_CONFIG: BridgeLayerConfig = {
  event: EVENT_NAME,
  schemaVersion: SCHEMA_VERSION,
  connection: {
    provider: "discord-incoming-webhook",
    webhookUrlEnv: "DISCORD_WEBHOOK_URL",
  },
};

export function parseConfig(input: unknown): BridgeLayerConfig {
  const config = BridgeLayerConfigSchema.parse(input);
  if (config.template?.text) {
    validateTemplate(config.template.text);
  }
  return config;
}

export function getTemplate(config: BridgeLayerConfig): string {
  return config.template?.text ?? DEFAULT_TEMPLATE;
}
