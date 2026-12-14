import { readFile, realpath, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve } from "node:path";

export interface ConnectorSpecification {
  specVersion: 1;
  connectorId: string;
  version: string;
  display: { name: string; description: string };
  connection: {
    authentication: {
      type: string;
      credential: {
        name: string;
        secret: true;
        source: "environment";
        environmentVariable: string;
      };
    };
    configuration: { destination: string };
  };
  generationTargets: Array<{
    id: string;
    language: string;
    runtime: string;
    mode: string;
    templateBundlePath: string;
  }>;
  operations: Array<{
    id: string;
    displayName: string;
    inputSchemaPath: string;
    resultSchemaPath: string;
    supportedTargets: string[];
  }>;
}

export interface OperationContractValidators {
  input: JsonSchemaValidator;
  result: JsonSchemaValidator;
}

interface JsonSchemaValidator {
  parse(input: unknown): unknown;
}

interface ZodJsonSchemaRuntime {
  z: {
    fromJSONSchema(schema: unknown): JsonSchemaValidator;
  };
}

interface TemplateBundleDeclaration {
  targetId: string;
  language: string;
  runtime: string;
  mode: string;
  supportedOperationIds: string[];
}

const zod = createRequire(import.meta.url)("zod") as ZodJsonSchemaRuntime;

// This is an explicit allowlist of bundles trusted by this foundation phase.
// Add a path only when its bundle declaration and capabilities are reviewed.
const APPROVED_TEMPLATE_BUNDLE_PATHS = new Set(["templates/direct-typescript"]);
const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";
const SUPPORTED_JSON_SCHEMA_KEYWORDS = new Set([
  "$schema",
  "title",
  "type",
  "required",
  "properties",
  "additionalProperties",
  "const",
  "enum",
  "pattern",
  "minLength",
  "maxLength",
  "minItems",
  "items",
  "oneOf",
]);

export interface ValidatedConnectorSpecification {
  specification: ConnectorSpecification;
  operationContracts: ReadonlyMap<string, OperationContractValidators>;
}

function assertSafeRelativePath(path: string, label: string): void {
  const segments = path.split(/[\\/]/u);
  if (
    path.length === 0 ||
    isAbsolute(path) ||
    /^[A-Za-z]:/u.test(path) ||
    path.includes("\\") ||
    segments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) {
    throw new Error(`${label} must be a safe relative path.`);
  }
}

function assertWithinDirectory(directory: string, candidate: string, label: string): void {
  const pathFromDirectory = relative(directory, candidate);
  if (
    pathFromDirectory === ".." ||
    pathFromDirectory.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) ||
    isAbsolute(pathFromDirectory)
  ) {
    throw new Error(`${label} resolves outside its approved directory.`);
  }
}

async function resolvePathWithinDirectory(
  approvedDirectory: string,
  relativePath: string,
  label: string,
): Promise<string> {
  assertSafeRelativePath(relativePath, label);
  const lexicalPath = resolve(approvedDirectory, ...relativePath.split("/"));
  assertWithinDirectory(approvedDirectory, lexicalPath, label);

  let resolvedPath: string;
  try {
    resolvedPath = await realpath(lexicalPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`${label} does not exist: ${relativePath}`);
    }
    throw error;
  }
  assertWithinDirectory(approvedDirectory, resolvedPath, label);
  return resolvedPath;
}

async function resolveRepositoryPath(root: string, relativePath: string, label: string): Promise<string> {
  const resolved = await resolvePathWithinDirectory(root, relativePath, label);
  return resolved;
}

function assertJsonSchemaSubset(schema: unknown, label: string): void {
  const visit = (candidate: unknown, location: string): void => {
    if (typeof candidate === "boolean") {
      throw new Error(`${label} uses an unsupported boolean schema at ${location}.`);
    }
    if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new Error(`${label} must contain JSON Schema objects at ${location}.`);
    }

    const schemaObject = candidate as Record<string, unknown>;
    for (const keyword of Object.keys(schemaObject)) {
      if (!SUPPORTED_JSON_SCHEMA_KEYWORDS.has(keyword)) {
        throw new Error(`${label} uses unsupported JSON Schema keyword '${keyword}' at ${location}.`);
      }
    }
    if ("$schema" in schemaObject && schemaObject.$schema !== JSON_SCHEMA_DIALECT) {
      throw new Error(`${label} must use JSON Schema Draft 2020-12.`);
    }

    if (schemaObject.properties !== undefined) {
      if (schemaObject.properties === null || typeof schemaObject.properties !== "object" || Array.isArray(schemaObject.properties)) {
        throw new Error(`${label} has invalid 'properties' at ${location}.`);
      }
      for (const [name, child] of Object.entries(schemaObject.properties)) {
        visit(child, `${location}.properties.${name}`);
      }
    }
    if (schemaObject.items !== undefined) visit(schemaObject.items, `${location}.items`);
    if (schemaObject.additionalProperties !== undefined && typeof schemaObject.additionalProperties === "object") {
      visit(schemaObject.additionalProperties, `${location}.additionalProperties`);
    }
    if (schemaObject.oneOf !== undefined) {
      if (!Array.isArray(schemaObject.oneOf)) {
        throw new Error(`${label} has invalid 'oneOf' at ${location}.`);
      }
      schemaObject.oneOf.forEach((child, index) => visit(child, `${location}.oneOf[${index}]`));
    }
  };

  visit(schema, "$schema");
}

function compileJsonSchema(schema: unknown, label: string): JsonSchemaValidator {
  assertJsonSchemaSubset(schema, label);
  try {
    return zod.z.fromJSONSchema(schema);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Invalid JSON Schema.";
    throw new Error(`${label} could not be converted by Zod: ${detail}`);
  }
}

async function readJson(path: string, label: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${label} contains invalid JSON: ${error.message}`);
    }
    throw error;
  }
}

function parseTemplateBundleDeclaration(input: unknown, label: string): TemplateBundleDeclaration {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new Error(`${label} must be a JSON object.`);
  }
  const declaration = input as Record<string, unknown>;
  const expectedKeys = ["targetId", "language", "runtime", "mode", "supportedOperationIds"];
  if (Object.keys(declaration).some((key) => !expectedKeys.includes(key)) || expectedKeys.some((key) => !(key in declaration))) {
    throw new Error(`${label} must contain only ${expectedKeys.join(", ")}.`);
  }
  for (const key of ["targetId", "language", "runtime", "mode"] as const) {
    if (typeof declaration[key] !== "string" || declaration[key].length === 0) {
      throw new Error(`${label} field '${key}' must be a nonempty string.`);
    }
  }
  if (!Array.isArray(declaration.supportedOperationIds) ||
      declaration.supportedOperationIds.some((id) => typeof id !== "string" || id.length === 0)) {
    throw new Error(`${label} field 'supportedOperationIds' must be a nonempty string array.`);
  }
  const operationIds = declaration.supportedOperationIds as string[];
  if (new Set(operationIds).size !== operationIds.length) {
    throw new Error(`${label} contains duplicate supported operation IDs.`);
  }
  return declaration as unknown as TemplateBundleDeclaration;
}

export async function validateConnectorSpecification(
  repositoryRoot: string,
  manifestPath: string,
): Promise<ValidatedConnectorSpecification> {
  const root = await realpath(repositoryRoot);
  const schemaPath = await resolveRepositoryPath(root, "schemas/connector-spec.schema.json", "Connector specification schema");
  const manifestFile = await resolveRepositoryPath(root, manifestPath, "Connector manifest path");
  const connectorDirectory = await realpath(dirname(manifestFile));
  const schemaDirectory = await realpath(resolve(connectorDirectory, "schemas"));
  if (schemaDirectory !== resolve(connectorDirectory, "schemas")) {
    throw new Error("Connector schema directory must not be a symbolic link or contain symbolic-link path components.");
  }
  const manifestSchema = await readJson(schemaPath, "Connector specification schema");
  const manifestValidator = compileJsonSchema(manifestSchema, "Connector specification schema");
  const specification = manifestValidator.parse(await readJson(manifestFile, "Connector manifest")) as ConnectorSpecification;

  const operationIds = new Set<string>();
  for (const operation of specification.operations) {
    if (operationIds.has(operation.id)) {
      throw new Error(`Duplicate operation id '${operation.id}'.`);
    }
    operationIds.add(operation.id);
  }

  const targetIds = new Set<string>();
  const targetCapabilities = new Map<string, ReadonlySet<string>>();
  for (const target of specification.generationTargets) {
    if (targetIds.has(target.id)) throw new Error(`Duplicate generation target id '${target.id}'.`);
    targetIds.add(target.id);
    if (!APPROVED_TEMPLATE_BUNDLE_PATHS.has(target.templateBundlePath)) {
      throw new Error(`Template bundle for target '${target.id}' is not an approved template bundle.`);
    }

    const templatePath = await resolveRepositoryPath(root, target.templateBundlePath, `Template bundle for target '${target.id}'`);
    if (templatePath !== resolve(root, target.templateBundlePath)) {
      throw new Error(`Template bundle for target '${target.id}' must not be a symbolic link or contain symbolic-link path components.`);
    }
    if (!(await stat(templatePath)).isDirectory()) {
      throw new Error(`Template bundle for target '${target.id}' must be a directory.`);
    }
    const declarationPath = await resolvePathWithinDirectory(templatePath, "connector-target.json", `Target declaration for '${target.id}'`);
    if (!(await stat(declarationPath)).isFile()) {
      throw new Error(`Target declaration for '${target.id}' must be a file.`);
    }
    const declaration = parseTemplateBundleDeclaration(await readJson(declarationPath, `Target declaration for '${target.id}'`), `Target declaration for '${target.id}'`);
    if (
      declaration.targetId !== target.id || declaration.language !== target.language ||
      declaration.runtime !== target.runtime || declaration.mode !== target.mode
    ) {
      throw new Error(`Template bundle for target '${target.id}' does not match its declared target identity.`);
    }
    for (const operationId of declaration.supportedOperationIds) {
      if (!operationIds.has(operationId)) {
        throw new Error(`Template bundle for target '${target.id}' declares unknown operation '${operationId}'.`);
      }
    }
    targetCapabilities.set(target.id, new Set(declaration.supportedOperationIds));
  }

  const operationContracts = new Map<string, OperationContractValidators>();
  for (const operation of specification.operations) {
    for (const targetId of operation.supportedTargets) {
      const capabilities = targetCapabilities.get(targetId);
      if (!capabilities) {
        throw new Error(`Operation '${operation.id}' references undeclared generation target '${targetId}'.`);
      }
      if (!capabilities.has(operation.id)) {
        throw new Error(`Template target '${targetId}' does not declare support for operation '${operation.id}'.`);
      }
    }

    const inputPath = await resolvePathWithinDirectory(schemaDirectory, operation.inputSchemaPath.startsWith("schemas/") ? operation.inputSchemaPath.slice("schemas/".length) : operation.inputSchemaPath, `Input schema for operation '${operation.id}'`);
    const resultPath = await resolvePathWithinDirectory(schemaDirectory, operation.resultSchemaPath.startsWith("schemas/") ? operation.resultSchemaPath.slice("schemas/".length) : operation.resultSchemaPath, `Result schema for operation '${operation.id}'`);
    if (!(await stat(inputPath)).isFile()) throw new Error(`Input schema for operation '${operation.id}' must be a file.`);
    if (!(await stat(resultPath)).isFile()) throw new Error(`Result schema for operation '${operation.id}' must be a file.`);
    const inputValidator = compileJsonSchema(await readJson(inputPath, `Input schema for operation '${operation.id}'`), `Input schema for operation '${operation.id}'`);
    const resultValidator = compileJsonSchema(await readJson(resultPath, `Result schema for operation '${operation.id}'`), `Result schema for operation '${operation.id}'`);
    operationContracts.set(operation.id, { input: inputValidator, result: resultValidator });
  }

  return { specification, operationContracts };
}
