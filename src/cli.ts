#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { Command } from "commander";
import { parseConfig } from "./config.js";
import { generateProject, initializeProject, previewProject } from "./generator.js";

const program = new Command();
program.name("bridgelayer").description("Generate a direct Discord webhook integration.").version("0.1.0");

program
  .command("init")
  .requiredOption("--event <event>", "Event to scaffold (document.status_changed).")
  .requiredOption("--out <directory>", "New output directory.")
  .action(async (options: { event: string; out: string }) => {
    if (options.event !== "document.status_changed") {
      throw new Error("Only document.status_changed is supported in this slice.");
    }
    await initializeProject(options.out);
    process.stdout.write(`Initialized synthetic project files in ${options.out}. No network request was made.\n`);
  });

program
  .command("preview")
  .requiredOption("--config <file>", "Path to bridgelayer.config.json.")
  .requiredOption("--input <file>", "Path to an event JSON file.")
  .action(async (options: { config: string; input: string }) => {
    const [configText, eventText] = await Promise.all([
      readFile(options.config, "utf8"),
      readFile(options.input, "utf8"),
    ]);
    const config = parseConfig(JSON.parse(configText) as unknown);
    const message = await previewProject(config, JSON.parse(eventText) as unknown);
    process.stdout.write(`${message}\n`);
    process.stdout.write("Preview only; no network request was made.\n");
  });

program
  .command("generate")
  .requiredOption("--config <file>", "Path to bridgelayer.config.json.")
  .requiredOption("--out <directory>", "New output directory.")
  .action(async (options: { config: string; out: string }) => {
    const configText = await readFile(options.config, "utf8");
    await generateProject(JSON.parse(configText) as unknown, options.out);
    process.stdout.write(`Generated direct TypeScript files in ${options.out}. No network request was made.\n`);
  });

await program.parseAsync(process.argv);
