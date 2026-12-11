import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG } from "../src/config.js";
import { generateProject, initializeProject, previewProject } from "../src/generator.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

test("init writes only non-secret config and a synthetic fixture", async () => {
  const parent = await mkdtemp(join(projectRoot, ".bridgelayer-init-"));
  const output = join(parent, "project");
  try {
    await initializeProject(output);
    const configText = await readFile(join(output, "bridgelayer.config.json"), "utf8");
    assert.equal(configText.includes("abcdefghijklmnopqrstuv"), false);
    const fixture = JSON.parse(await readFile(join(output, "fixtures", "document-status-changed.json"), "utf8")) as {
      data: { documentRef: string };
    };
    assert.equal(fixture.data.documentRef, "DOC-1042");
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("preview renders locally and does not require webhook credentials", async () => {
  const message = await previewProject(DEFAULT_CONFIG, {
    event: "document.status_changed",
    schemaVersion: 1,
    data: { status: "completed", updatedAt: "2026-12-01T10:30:00Z" },
  });
  assert.equal(message, "Document status changed to Completed (updated 2026-12-01T10:30:00.000Z).");
});

test("generate emits the documented files, substitutes config, and never overwrites", async () => {
  const parent = await mkdtemp(join(projectRoot, ".bridgelayer-generate-"));
  const output = join(parent, "generated");
  try {
    await generateProject(DEFAULT_CONFIG, output);
    const files = await readdir(output);
    assert.ok(files.includes("package.json"));
    assert.ok(files.includes("bridgelayer.config.json"));
    assert.ok(files.includes("src"));
    assert.ok(files.includes("examples"));
    assert.ok(files.includes("tests"));
    const mappingExample = await readFile(join(output, "examples", "applicationMapping.ts"), "utf8");
    assert.match(mappingExample, /export function mapApplicationDocumentEvent/u);
    assert.doesNotMatch(mappingExample, /sendDocumentStatusChanged|process\.env|\bfetch\s*\(/u);
    const adapterExample = await readFile(join(output, "examples", "handleApplicationEvent.ts"), "utf8");
    assert.match(adapterExample, /import \{ mapApplicationDocumentEvent \} from "\.\/applicationMapping\.js"/u);
    assert.match(adapterExample, /export \{ mapApplicationDocumentEvent \} from "\.\/applicationMapping\.js"/u);
    assert.match(adapterExample, /sendDocumentStatusChangedFromEnvironment/u);
    const generatedSource = await readFile(join(output, "src", "config.ts"), "utf8");
    assert.match(generatedSource, /DISCORD_WEBHOOK_URL/u);
    assert.equal(generatedSource.includes("__WEBHOOK_URL_ENV_JSON__"), false);
    const envExample = await readFile(join(output, ".env.example"), "utf8");
    assert.equal(envExample.trim(), "DISCORD_WEBHOOK_URL=");
    const generatedEvent = await readFile(join(output, "src", "event.ts"), "utf8");
    assert.match(generatedEvent, /event: z\.literal\("document\.status_changed"\)/u);
    assert.equal(generatedEvent.includes("__EVENT_NAME_JSON__"), false);
    const generatedFixture = JSON.parse(
      await readFile(join(output, "fixtures", "document-status-changed.json"), "utf8"),
    ) as { event: string; schemaVersion: number };
    assert.equal(generatedFixture.event, "document.status_changed");
    assert.equal(generatedFixture.schemaVersion, 1);
    const generatedTest = await readFile(join(output, "tests", "send.test.ts"), "utf8");
    assert.match(generatedTest, /event: "document\.status_changed"/u);
    assert.equal(generatedTest.includes("__EVENT_NAME_JSON__"), false);
    const readme = await readFile(join(output, "README.md"), "utf8");
    assert.match(readme, /handleApplicationDocumentStatusChanged\(applicationEvent\)/u);
    assert.doesNotMatch(readme, /sendDocumentStatusChanged\(event\)/u);
    assert.match(readme, /npm run cli -- init --event document\.status_changed --out \.\/document-status-discord/u);
    assert.match(readme, /npm run cli -- preview --config \.\/document-status-discord\/bridgelayer\.config\.json/u);
    assert.match(readme, /npm run cli -- generate --config \.\/document-status-discord\/bridgelayer\.config\.json --out \.\/generated\/document-status-discord-v1/u);
    assert.match(readme, /cd generated\/document-status-discord-v1[\s\S]*npm install[\s\S]*npm test/u);
    assert.match(readme, /generated delivery-handler test[\s\S]*injects `fetchImpl`/u);
    assert.match(readme, /delivery wrapper is `examples\/handleApplicationEvent\.ts`[\s\S]*`tests\/applicationExample\.test\.ts` is its generated test file, not an application module/u);
    assert.match(readme, /import \{ handleApplicationDocumentStatusChanged \} from "\.\/examples\/handleApplicationEvent\.js";/u);
    assert.match(readme, /The `\.js` suffix is intentional[\s\S]*`NodeNext`/u);
    assert.match(readme, /The generated delivery-handler test is `tests\/applicationExample\.test\.ts`[\s\S]*not the handler module/u);
    assert.match(readme, /const applicationEvent: unknown = \{[\s\S]*status: "completed"[\s\S]*changedAt: "2026-12-01T15:30:00\.000Z"[\s\S]*reference: "SYNTHETIC-DOC-42"/u);
    assert.match(readme, /const outcome = await handleApplicationDocumentStatusChanged\(applicationEvent\)/u);
    assert.match(readme, /case "succeeded"[\s\S]*case "failed"[\s\S]*case "indeterminate"/u);
    assert.match(readme, /Do not retry automatically: Discord may already have posted the message/u);
    assert.match(readme, /mapping tests use synthetic values only and need no webhook environment variable or fetch mock/u);
    assert.match(readme, /`handleApplicationDocumentStatusChanged\(applicationEvent\)`[\s\S]*can send a Discord message/u);
    assert.match(readme, /`sendDocumentStatusChangedFromEnvironment\(event, options\)`[\s\S]*can send too/u);
    assert.match(readme, /or calling the mapping function does not send/u);
    assert.match(readme, /then uses the configured secret to deliver/u);
    assert.match(readme, /test suite does not verify delivery to a real Discord channel/u);
    const example = await readFile(join(output, "examples", "handleApplicationEvent.ts"), "utf8");
    assert.match(example, /Adapt the source fields/u);
    assert.match(example, /sendDocumentStatusChangedFromEnvironment/u);
    assert.equal(example.includes("DISCORD_WEBHOOK_URL="), false);
    const generatedExampleTest = await readFile(join(output, "tests", "applicationExample.test.ts"), "utf8");
    assert.match(generatedExampleTest, /webhookUrlEnvironmentVariable = "DISCORD_WEBHOOK_URL"/u);
    assert.doesNotMatch(generatedExampleTest, /process\.env\.DISCORD_WEBHOOK_URL/u);
    const generatedMappingTest = await readFile(join(output, "tests", "applicationMapping.test.ts"), "utf8");
    assert.doesNotMatch(generatedMappingTest, /process\.env|fetchImpl|\bfetch\s*\(/u);
    const allGeneratedConfig = await readFile(join(output, "bridgelayer.config.json"), "utf8");
    assert.equal(allGeneratedConfig.includes("abcdefghijklmnopqrstuv"), false);
    execFileSync(
      process.execPath,
      [join(projectRoot, "node_modules", "typescript", "bin", "tsc"), "-p", join(output, "tsconfig.json")],
      { cwd: output, stdio: "pipe" },
    );
    execFileSync(
      process.execPath,
      ["--test", join(output, "dist", "tests", "applicationMapping.test.js"), join(output, "dist", "tests", "applicationExample.test.js")],
      { cwd: output, stdio: "pipe" },
    );
    await assert.rejects(generateProject(DEFAULT_CONFIG, output), /not empty/u);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("generated example test and README use a configured webhook environment variable", async () => {
  const parent = await mkdtemp(join(projectRoot, ".bridgelayer-generate-env-"));
  const output = join(parent, "generated");
  const customConfig = {
    ...DEFAULT_CONFIG,
    connection: { ...DEFAULT_CONFIG.connection, webhookUrlEnv: "BRIDGELAYER_TEST_WEBHOOK" },
  };
  try {
    await generateProject(customConfig, output);
    const readme = await readFile(join(output, "README.md"), "utf8");
    assert.match(readme, /generated environment variable name is `BRIDGELAYER_TEST_WEBHOOK`/u);
    const generatedTest = await readFile(join(output, "tests", "applicationExample.test.ts"), "utf8");
    assert.match(generatedTest, /webhookUrlEnvironmentVariable = "BRIDGELAYER_TEST_WEBHOOK"/u);
    assert.doesNotMatch(generatedTest, /process\.env\.DISCORD_WEBHOOK_URL/u);
    execFileSync(
      process.execPath,
      [join(projectRoot, "node_modules", "typescript", "bin", "tsc"), "-p", join(output, "tsconfig.json")],
      { cwd: output, stdio: "pipe" },
    );
    execFileSync(
      process.execPath,
      ["--test", join(output, "dist", "tests", "applicationMapping.test.js"), join(output, "dist", "tests", "applicationExample.test.js")],
      { cwd: output, stdio: "pipe" },
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
