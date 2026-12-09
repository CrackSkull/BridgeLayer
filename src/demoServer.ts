import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfig } from "./config.js";
import { generateProject, initializeProject, previewProject } from "./generator.js";

export const DEMO_HOST = "127.0.0.1";
export const DEMO_PORT = 4173;
const expectedHost = `${DEMO_HOST}:${DEMO_PORT}`;
const expectedOrigin = `http://${expectedHost}`;
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const defaultOutputsRoot = resolve(projectRoot, "outputs");
const demoHtmlPath = resolve(projectRoot, "demo", "index.html");

interface DemoState {
  demoRoot: string | null;
  initialized: boolean;
  generated: boolean;
}

export interface DemoHandlerOptions {
  /** Internal test seam. The HTTP request cannot choose or override this path. */
  outputsRoot?: string;
  /** Internal test seam for serving the static page. */
  htmlPath?: string;
}

function sendJson(response: ServerResponse, statusCode: number, value: unknown): void {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(`${JSON.stringify(value)}\n`);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The local demo action failed.";
}

async function createFreshDemoRoot(outputsRoot: string): Promise<string> {
  await mkdir(outputsRoot, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/gu, "-");

  for (let suffix = 0; suffix < 1000; suffix += 1) {
    const suffixText = suffix === 0 ? "" : `-${suffix}`;
    const candidate = join(outputsRoot, `bridgelayer-visual-demo-${timestamp}${suffixText}`);
    try {
      await mkdir(candidate);
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }

  throw new Error("Could not reserve a fresh demo output directory.");
}

function hasRequestBody(request: IncomingMessage): boolean {
  const length = request.headers["content-length"];
  return (length !== undefined && length !== "0") || request.headers["transfer-encoding"] !== undefined;
}

export function createDemoRequestHandler(options: DemoHandlerOptions = {}) {
  const outputsRoot = resolve(options.outputsRoot ?? defaultOutputsRoot);
  const htmlPath = resolve(options.htmlPath ?? demoHtmlPath);
  const state: DemoState = { demoRoot: null, initialized: false, generated: false };

  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (request.headers.host !== expectedHost) {
      sendJson(response, 403, { error: "The local demo accepts requests only for 127.0.0.1:4173." });
      return;
    }

    let url: URL;
    try {
      url = new URL(request.url ?? "/", expectedOrigin);
    } catch {
      sendJson(response, 400, { error: "Invalid local demo route." });
      return;
    }

    if (url.origin !== expectedOrigin || url.search !== "" || url.hash !== "") {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    if (request.method === "GET" && url.pathname === "/") {
      try {
        const html = await readFile(htmlPath, "utf8");
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        });
        response.end(html);
      } catch (error) {
        sendJson(response, 500, { error: errorMessage(error) });
      }
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/state") {
      sendJson(response, 200, {
        initialized: state.initialized,
        generated: state.generated,
        outputDirectory: state.demoRoot,
      });
      return;
    }

    if (request.method !== "POST") {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    if (request.headers.origin !== expectedOrigin) {
      sendJson(response, 403, { error: "Actions must come from the local demo page." });
      return;
    }

    if (hasRequestBody(request)) {
      sendJson(response, 400, { error: "Demo actions do not accept request data or filesystem paths." });
      return;
    }

    try {
      if (url.pathname === "/api/init") {
        if (state.initialized) {
          sendJson(response, 409, { error: "This demo project is already initialized; no files were overwritten." });
          return;
        }

        const freshRoot = await createFreshDemoRoot(outputsRoot);
        await initializeProject(join(freshRoot, "project"));
        state.demoRoot = freshRoot;
        state.initialized = true;
        sendJson(response, 201, {
          message: "Initialized a fresh demo project with the synthetic fixture.",
          outputDirectory: freshRoot,
        });
        return;
      }

      if (!state.initialized || state.demoRoot === null) {
        sendJson(response, 409, { error: "Initialize the demo project first." });
        return;
      }

      const projectDirectory = join(state.demoRoot, "project");
      const configText = await readFile(join(projectDirectory, "bridgelayer.config.json"), "utf8");
      const config = parseConfig(JSON.parse(configText) as unknown);

      if (url.pathname === "/api/preview") {
        const fixtureText = await readFile(join(projectDirectory, "fixtures", "document-status-changed.json"), "utf8");
        const message = await previewProject(config, JSON.parse(fixtureText) as unknown);
        sendJson(response, 200, { message, note: "Synthetic preview only; no Discord or external network request was made." });
        return;
      }

      if (url.pathname === "/api/generate") {
        if (state.generated) {
          sendJson(response, 409, { error: "This demo package was already generated; no files were overwritten." });
          return;
        }

        const generatedDirectory = join(state.demoRoot, "generated-package");
        await generateProject(config, generatedDirectory);
        state.generated = true;
        sendJson(response, 201, {
          message: "Generated the TypeScript/Node.js package.",
          outputDirectory: generatedDirectory,
        });
        return;
      }

      sendJson(response, 404, { error: "Not found." });
    } catch (error) {
      sendJson(response, 500, { error: errorMessage(error) });
    }
  };
}

export function startDemoServer(): Server {
  const server = createServer(createDemoRequestHandler());
  server.once("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      process.stderr.write(`BridgeLayer demo could not start: ${expectedHost} is already in use.\n`);
    } else {
      process.stderr.write(`BridgeLayer demo could not start: ${error.message}\n`);
    }
    process.exitCode = 1;
  });
  server.listen(DEMO_PORT, DEMO_HOST, () => {
    process.stdout.write(`BridgeLayer local demo: ${expectedOrigin}\n`);
    process.stdout.write("This demo has no Discord send action and makes no external network requests. Stop with Ctrl+C.\n");
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startDemoServer();
}
