import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import test from "node:test";
import { createDemoRequestHandler, DEMO_HOST, DEMO_PORT } from "../src/demoServer.js";

const expectedOrigin = `http://${DEMO_HOST}:${DEMO_PORT}`;

interface MockResponseState {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

async function dispatch(
  handler: ReturnType<typeof createDemoRequestHandler>,
  method: string,
  url: string,
  options: { host?: string; origin?: string; contentLength?: string } = {},
): Promise<MockResponseState> {
  const request = new EventEmitter() as IncomingMessage;
  Object.assign(request, {
    method,
    url,
    headers: {
      host: options.host ?? `${DEMO_HOST}:${DEMO_PORT}`,
      ...(options.origin === undefined ? {} : { origin: options.origin }),
      ...(options.contentLength === undefined ? {} : { "content-length": options.contentLength }),
    },
  });

  const responseState: MockResponseState = { statusCode: 200, headers: {}, body: "" };
  const response = {
    writeHead(statusCode: number, headers?: Record<string, string>) {
      responseState.statusCode = statusCode;
      responseState.headers = headers ?? {};
      return this;
    },
    end(body?: string) {
      responseState.body = body ?? "";
      return this;
    },
  } as unknown as ServerResponse;

  await handler(request, response);
  return responseState;
}

function responseJson<T>(response: MockResponseState): T {
  return JSON.parse(response.body) as T;
}

test("demo UI exposes the local workflow and completes init, synthetic preview, and generation", async () => {
  const outputsRoot = await mkdtemp(join(tmpdir(), "bridgelayer-demo-actions-"));
  try {
    const handler = createDemoRequestHandler({ outputsRoot });
    const page = await dispatch(handler, "GET", "/");
    assert.equal(page.statusCode, 200);
    assert.match(page.body, /document\.status_changed/u);
    assert.match(page.body, /synthetic message/u);
    assert.match(page.body, /Generate package/u);
    assert.doesNotMatch(page.body, /sendDocumentStatusChangedFromEnvironment/u);
    assert.match(page.body, /async function refreshState\(\{ preserveStatus = false \} = \{\}\)/u);
    assert.match(page.body, /state\.outputDirectory && !preserveStatus/u);
    assert.match(page.body, /refreshState\(\{ preserveStatus: true \}\)/u);

    const before = await dispatch(handler, "GET", "/api/state");
    assert.deepEqual(responseJson(before), { initialized: false, generated: false, outputDirectory: null });

    const initialized = await dispatch(handler, "POST", "/api/init", { origin: expectedOrigin });
    assert.equal(initialized.statusCode, 201);
    const initResult = responseJson<{ message: string; outputDirectory: string }>(initialized);
    assert.match(initResult.outputDirectory, /bridgelayer-visual-demo-/u);
    const rootRelative = relative(outputsRoot, initResult.outputDirectory);
    assert.match(rootRelative, /^bridgelayer-visual-demo-/u);

    const projectDirectory = join(initResult.outputDirectory, "project");
    const config = JSON.parse(await readFile(join(projectDirectory, "bridgelayer.config.json"), "utf8")) as {
      event: string;
      connection: { provider: string };
    };
    const fixture = JSON.parse(
      await readFile(join(projectDirectory, "fixtures", "document-status-changed.json"), "utf8"),
    ) as { event: string; data: { status: string } };
    assert.equal(config.event, "document.status_changed");
    assert.equal(config.connection.provider, "discord-incoming-webhook");
    assert.equal(fixture.event, "document.status_changed");
    assert.equal(fixture.data.status, "awaiting_signature");

    const preview = await dispatch(handler, "POST", "/api/preview", { origin: expectedOrigin });
    assert.equal(preview.statusCode, 200);
    assert.deepEqual(responseJson(preview), {
      message: "Document status changed to Awaiting signature (updated 2026-12-01T10:30:00.000Z).",
      note: "Synthetic preview only; no Discord or external network request was made.",
    });

    const generated = await dispatch(handler, "POST", "/api/generate", { origin: expectedOrigin });
    assert.equal(generated.statusCode, 201);
    const generatedResult = responseJson<{ outputDirectory: string }>(generated);
    assert.equal(generatedResult.outputDirectory, join(initResult.outputDirectory, "generated-package"));
    const packageFiles = await readdir(generatedResult.outputDirectory);
    assert.ok(packageFiles.includes("README.md"));
    assert.ok(packageFiles.includes("package.json"));
    assert.ok(packageFiles.includes("src"));

    const repeatedInit = await dispatch(handler, "POST", "/api/init", { origin: expectedOrigin });
    const repeatedGenerate = await dispatch(handler, "POST", "/api/generate", { origin: expectedOrigin });
    assert.equal(repeatedInit.statusCode, 409);
    assert.equal(repeatedGenerate.statusCode, 409);
  } finally {
    await rm(outputsRoot, { recursive: true, force: true });
  }
});

test("demo API rejects arbitrary paths, request bodies, and non-local origins or hosts", async () => {
  const outputsRoot = await mkdtemp(join(tmpdir(), "bridgelayer-demo-restrictions-"));
  try {
    const handler = createDemoRequestHandler({ outputsRoot });
    const queryPath = await dispatch(handler, "POST", "/api/init?out=%2Ftmp%2Foutside", { origin: expectedOrigin });
    assert.equal(queryPath.statusCode, 404);

    const bodyPath = await dispatch(handler, "POST", "/api/init", {
      origin: expectedOrigin,
      contentLength: "27",
    });
    assert.equal(bodyPath.statusCode, 400);

    const wrongOrigin = await dispatch(handler, "POST", "/api/init", { origin: "https://attacker.invalid" });
    assert.equal(wrongOrigin.statusCode, 403);

    const wrongHost = await dispatch(handler, "GET", "/api/state", { host: "0.0.0.0:4173" });
    assert.equal(wrongHost.statusCode, 403);
    assert.deepEqual(await readdir(outputsRoot), []);
  } finally {
    await rm(outputsRoot, { recursive: true, force: true });
  }
});
