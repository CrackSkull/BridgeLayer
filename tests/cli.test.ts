import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

test("npm CLI script initializes, previews, and generates in a temporary directory", async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "bridgelayer-cli-smoke-"));
  const projectDirectory = join(temporaryDirectory, "document-status-discord");
  const generatedDirectory = join(temporaryDirectory, "generated-package");

  function runCli(...args: string[]): string {
    return execFileSync("npm", ["run", "cli", "--", ...args], {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  }

  try {
    const initialized = runCli(
      "init",
      "--event",
      "document.status_changed",
      "--out",
      projectDirectory,
    );
    assert.match(initialized, /Initialized synthetic project files/u);
    assert.ok((await readdir(projectDirectory)).includes("bridgelayer.config.json"));

    const preview = runCli(
      "preview",
      "--config",
      join(projectDirectory, "bridgelayer.config.json"),
      "--input",
      join(projectDirectory, "fixtures", "document-status-changed.json"),
    );
    assert.match(preview, /Document status changed to Awaiting signature/u);
    assert.match(preview, /Preview only; no network request was made/u);

    const generated = runCli(
      "generate",
      "--config",
      join(projectDirectory, "bridgelayer.config.json"),
      "--out",
      generatedDirectory,
    );
    assert.match(generated, /Generated direct TypeScript files/u);
    assert.ok((await readdir(generatedDirectory)).includes("README.md"));
    assert.match(await readFile(join(generatedDirectory, "README.md"), "utf8"), /handleApplicationDocumentStatusChanged/u);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
