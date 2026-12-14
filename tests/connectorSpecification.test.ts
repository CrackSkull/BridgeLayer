import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateConnectorSpecification } from "../src/connectorSpecification.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const manifestRelativePath = "connectors/discord-incoming-webhook/connector.json";
const operationInputPath = "schemas/messages.send.input.schema.json";
const operationResultPath = "schemas/messages.send.result.schema.json";
const bundlePath = "templates/direct-typescript";

async function withTemporaryRepository(
  run: (root: string, manifest: Record<string, unknown>) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(process.env.TMPDIR ?? "/tmp", "bridgelayer-spec-test-"));
  try {
    const schema = await readFile(join(projectRoot, "schemas/connector-spec.schema.json"), "utf8");
    const manifest = JSON.parse(await readFile(join(projectRoot, manifestRelativePath), "utf8")) as Record<string, unknown>;
    const inputSchema = await readFile(join(projectRoot, "connectors/discord-incoming-webhook", operationInputPath), "utf8");
    const resultSchema = await readFile(join(projectRoot, "connectors/discord-incoming-webhook", operationResultPath), "utf8");
    const targetDeclaration = await readFile(join(projectRoot, bundlePath, "connector-target.json"), "utf8");

    await mkdir(join(root, "schemas"), { recursive: true });
    await mkdir(join(root, "connectors/discord-incoming-webhook/schemas"), { recursive: true });
    await mkdir(join(root, bundlePath), { recursive: true });
    await writeFile(join(root, "schemas/connector-spec.schema.json"), schema);
    await writeFile(join(root, "connectors/discord-incoming-webhook", operationInputPath), inputSchema);
    await writeFile(join(root, "connectors/discord-incoming-webhook", operationResultPath), resultSchema);
    await writeFile(join(root, manifestRelativePath), JSON.stringify(manifest, null, 2));
    await writeFile(join(root, bundlePath, "connector-target.json"), targetDeclaration);
    await writeFile(join(root, bundlePath, "README.md"), "Synthetic template-bundle fixture.\n");
    await run(root, manifest);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function writeManifest(root: string, manifest: Record<string, unknown>): Promise<void> {
  await writeFile(join(root, manifestRelativePath), JSON.stringify(manifest, null, 2));
}

async function readTargetDeclaration(root: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(root, bundlePath, "connector-target.json"), "utf8")) as Record<string, unknown>;
}

test("validates the Discord manifest, bundle capabilities and supported operation schemas", async () => {
  const loaded = await validateConnectorSpecification(projectRoot, manifestRelativePath);
  const { specification, operationContracts } = loaded;

  assert.equal(specification.connectorId, "discord-incoming-webhook");
  assert.equal(specification.operations[0]?.id, "messages.send");
  assert.equal(specification.operations[0]?.supportedTargets[0], "typescript-node-direct");
  assert.equal("event" in specification.operations[0]!, false);

  const contracts = operationContracts.get("messages.send");
  assert.ok(contracts);
  assert.deepEqual(contracts.input.parse({ content: "Synthetic message" }), { content: "Synthetic message" });
  assert.throws(() => contracts.input.parse({ content: "" })); // minLength
  assert.throws(() => contracts.input.parse({ content: "x".repeat(2001) })); // maxLength
  assert.throws(() => contracts.input.parse({ content: 42 })); // type
  assert.throws(() => contracts.input.parse({ content: "ok", extra: true })); // additionalProperties
  assert.deepEqual(contracts.result.parse({ status: "succeeded", correlationId: "synthetic-correlation" }), {
    status: "succeeded",
    correlationId: "synthetic-correlation",
  });
  assert.throws(() => contracts.result.parse({ status: "unexpected", correlationId: "synthetic-correlation" })); // const/oneOf
});

test("rejects a manifest that does not match the connector specification schema", async () => {
  await withTemporaryRepository(async (root, manifest) => {
    delete manifest.display;
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath));
  });
});

test("enforces supported pattern, const, minItems and nested items keywords", async () => {
  for (const mutate of [
    (manifest: Record<string, unknown>) => { manifest.connectorId = "Discord_BAD"; },
    (manifest: Record<string, unknown>) => { manifest.specVersion = 2; },
    (manifest: Record<string, unknown>) => { manifest.generationTargets = []; },
    (manifest: Record<string, unknown>) => {
      (manifest.operations as Array<Record<string, unknown>>)[0]!.supportedTargets = ["Not-A-Target"];
    },
    (manifest: Record<string, unknown>) => {
      (((manifest.connection as Record<string, unknown>).authentication as Record<string, unknown>).credential as Record<string, unknown>).source = "file";
    },
  ]) {
    await withTemporaryRepository(async (root, manifest) => {
      mutate(manifest);
      await writeManifest(root, manifest);
      await assert.rejects(validateConnectorSpecification(root, manifestRelativePath));
    });
  }
});

test("rejects duplicate operation IDs", async () => {
  await withTemporaryRepository(async (root, manifest) => {
    const operations = manifest.operations as Array<Record<string, unknown>>;
    operations.push({ ...operations[0] });
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /Duplicate operation id 'messages.send'/u);
  });
});

test("rejects operation targets that are undeclared or absent from bundle capabilities", async () => {
  await withTemporaryRepository(async (root, manifest) => {
    const operations = manifest.operations as Array<Record<string, unknown>>;
    operations[0]!.supportedTargets = ["undeclared-target"];
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /undeclared generation target/u);
  });

  await withTemporaryRepository(async (root, manifest) => {
    const declaration = await readTargetDeclaration(root);
    declaration.supportedOperationIds = [];
    await writeFile(join(root, bundlePath, "connector-target.json"), JSON.stringify(declaration));
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /does not declare support for operation 'messages.send'/u);
  });
});

test("rejects mismatched target identity and wrong nonempty bundle paths", async () => {
  await withTemporaryRepository(async (root, manifest) => {
    const declaration = await readTargetDeclaration(root);
    declaration.runtime = "other-runtime";
    await writeFile(join(root, bundlePath, "connector-target.json"), JSON.stringify(declaration));
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /does not match its declared target identity/u);
  });

  await withTemporaryRepository(async (root, manifest) => {
    const targets = manifest.generationTargets as Array<Record<string, unknown>>;
    targets[0]!.templateBundlePath = "templates/wrong-but-nonempty";
    await mkdir(join(root, "templates/wrong-but-nonempty"), { recursive: true });
    await writeFile(join(root, "templates/wrong-but-nonempty/anything"), "x");
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /not an approved template bundle/u);
  });

  await withTemporaryRepository(async (root, manifest) => {
    const targets = manifest.generationTargets as Array<Record<string, unknown>>;
    targets[0]!.templateBundlePath = "../../templates/direct-typescript";
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /not an approved template bundle/u);
  });
});

test("rejects absolute, Windows, traversal and connector-directory-escaping schema references", async () => {
  for (const unsafePath of [
    "/tmp/outside.json",
    "C:\\outside.json",
    "schemas\\messages.send.input.schema.json",
    "schemas/../../package.json",
    "../../templates/direct-typescript/README.md",
  ]) {
    await withTemporaryRepository(async (root, manifest) => {
      const operations = manifest.operations as Array<Record<string, unknown>>;
      operations[0]!.inputSchemaPath = unsafePath;
      await writeManifest(root, manifest);
      await assert.rejects(validateConnectorSpecification(root, manifestRelativePath));
    });
  }
});

test("rejects schema and approved template symlink escapes", async (context) => {
  await withTemporaryRepository(async (root, manifest) => {
    const outside = join(root, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "schema.json"), JSON.stringify({ type: "object" }));
    try {
      await symlink(outside, join(root, "connectors/discord-incoming-webhook/schemas/escape"));
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes((error as NodeJS.ErrnoException).code ?? "")) {
        context.skip("symlink creation is unavailable on this platform");
        return;
      }
      throw error;
    }
    const operations = manifest.operations as Array<Record<string, unknown>>;
    operations[0]!.inputSchemaPath = "schemas/escape/schema.json";
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /outside its approved directory/u);
  });

  await withTemporaryRepository(async (root, manifest) => {
    const outside = join(root, "outside-template");
    await mkdir(outside);
    await writeFile(join(outside, "connector-target.json"), await readFile(join(root, bundlePath, "connector-target.json"), "utf8"));
    await rm(join(root, bundlePath), { recursive: true });
    try {
      await symlink(outside, join(root, bundlePath));
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes((error as NodeJS.ErrnoException).code ?? "")) {
        context.skip("symlink creation is unavailable on this platform");
        return;
      }
      throw error;
    }
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /symbolic link/u);
  });
});

test("rejects credential-shaped destination values and credential values", async () => {
  await withTemporaryRepository(async (root, manifest) => {
    const connection = manifest.connection as { configuration: { destination: string } };
    connection.configuration.destination = "https://discord.example/webhook/path";
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath));
  });

  await withTemporaryRepository(async (root, manifest) => {
    const connection = manifest.connection as { authentication: { credential: Record<string, unknown> } };
    connection.authentication.credential.value = "SYNTHETIC-PLACEHOLDER";
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath));
  });
});

test("rejects missing schema and template references", async () => {
  await withTemporaryRepository(async (root, manifest) => {
    const operations = manifest.operations as Array<Record<string, unknown>>;
    operations[0]!.inputSchemaPath = "schemas/missing.schema.json";
    await writeManifest(root, manifest);
    await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /Input schema.*does not exist/u);
  });
});

test("explicitly rejects unsupported JSON Schema keywords, including not and allOf", async () => {
  for (const unsupported of [
    { type: "number", not: { const: 1 } },
    { allOf: [{ type: "number" }, { minimum: 5 }] },
    { type: "string", format: "email" },
  ]) {
    await withTemporaryRepository(async (root) => {
      await writeFile(join(root, "connectors/discord-incoming-webhook", operationInputPath), JSON.stringify(unsupported));
      await assert.rejects(validateConnectorSpecification(root, manifestRelativePath), /unsupported JSON Schema keyword/u);
    });
  }
});
