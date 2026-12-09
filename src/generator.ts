import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG, getTemplate, parseConfig, type BridgeLayerConfig } from "./config.js";
import { EVENT_NAME, SCHEMA_VERSION } from "./contract.js";

const generatorDirectory = dirname(fileURLToPath(import.meta.url));
const templateDirectory = resolve(generatorDirectory, "../../templates/direct-typescript");

export const SYNTHETIC_EVENT = {
  event: EVENT_NAME,
  schemaVersion: SCHEMA_VERSION,
  data: {
    status: "awaiting_signature",
    updatedAt: "2026-12-01T10:30:00Z",
    documentRef: "DOC-1042",
  },
} as const;

async function ensureOutputIsEmptyOrMissing(outputDirectory: string): Promise<void> {
  try {
    const entries = await readdir(outputDirectory);
    if (entries.length > 0) {
      throw new Error("Output directory is not empty; choose a new directory.");
    }
  } catch (error) {
    if (error instanceof Error && error.message === "Output directory is not empty; choose a new directory.") {
      throw error;
    }
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
  }
}

export async function initializeProject(outputDirectory: string): Promise<void> {
  const output = resolve(outputDirectory);
  await ensureOutputIsEmptyOrMissing(output);
  await mkdir(output, { recursive: true });
  await mkdir(join(output, "fixtures"), { recursive: true });
  await writeFile(join(output, "bridgelayer.config.json"), `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, {
    flag: "wx",
  });
  await writeFile(
    join(output, "fixtures", "document-status-changed.json"),
    `${JSON.stringify(SYNTHETIC_EVENT, null, 2)}\n`,
    { flag: "wx" },
  );
}

export async function previewProject(configInput: unknown, eventInput: unknown): Promise<string> {
  const config = parseConfig(configInput);
  const { parseDocumentStatusChangedEvent } = await import("./contract.js");
  const { renderDocumentStatusChanged } = await import("./render.js");
  const event = parseDocumentStatusChangedEvent(eventInput);
  return renderDocumentStatusChanged(event, getTemplate(config));
}

async function copyTemplateTree(source: string, destination: string, config: BridgeLayerConfig): Promise<void> {
  await mkdir(destination, { recursive: true });
  const entries = await readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const from = join(source, entry.name);
    const targetName = entry.name.endsWith(".tpl") ? entry.name.slice(0, -4) : entry.name;
    const to = join(destination, targetName);
    if (entry.isDirectory()) {
      await copyTemplateTree(from, to, config);
      continue;
    }

    const contents = await readFile(from, "utf8");
    const replacements: Record<string, string> = {
      "__EVENT_NAME_JSON__": config.event,
      "__SCHEMA_VERSION__": String(config.schemaVersion),
      "__WEBHOOK_URL_ENV_JSON__": JSON.stringify(config.connection.webhookUrlEnv),
      "__WEBHOOK_URL_ENV_TEXT__": config.connection.webhookUrlEnv,
      "__TEMPLATE_TEXT_JSON__": JSON.stringify(getTemplate(config)),
      "__DEFAULT_TEMPLATE_JSON__": JSON.stringify(getTemplate(config)),
      "__DEFAULT_TEMPLATE_TEXT__": getTemplate(config),
    };
    const output = contents.replace(/__(?:EVENT_NAME_JSON|SCHEMA_VERSION|WEBHOOK_URL_ENV_JSON|WEBHOOK_URL_ENV_TEXT|TEMPLATE_TEXT_JSON|DEFAULT_TEMPLATE_JSON|DEFAULT_TEMPLATE_TEXT)__/gu, (token) => replacements[token]!);
    await writeFile(to, output, { flag: "wx" });
  }
}

export async function generateProject(
  configInput: unknown,
  outputDirectory: string,
): Promise<void> {
  const config = parseConfig(configInput);
  const output = resolve(outputDirectory);
  await ensureOutputIsEmptyOrMissing(output);
  await mkdir(output, { recursive: true });
  await copyTemplateTree(templateDirectory, output, config);
  await writeFile(join(output, "bridgelayer.config.json"), `${JSON.stringify(config, null, 2)}\n`, {
    flag: "wx",
  });
}

export function defaultConfig(): BridgeLayerConfig {
  return DEFAULT_CONFIG;
}
