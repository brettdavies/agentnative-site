// The ARD manifest rules the web audit applies, read from the vendored ARD
// v0.91 entry schema (src/data/web-audit/ard-entry.schema.json, synced by
// scripts/sync-ard-schema.sh). The registry build copies them into the ard
// check's handler parameters, so the Worker validates a manifest against the
// schema's own required lists, identifier pattern, and url-or-data rule, and
// no second copy of them is written by hand.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const VENDORED_ARD_SCHEMA_PATH = fileURLToPath(
  new URL('../data/web-audit/ard-entry.schema.json', import.meta.url),
);

const MANIFEST_DEF = 'ArdManifest';
const ENTRY_DEF = 'ArdEntry';
const IDENTIFIER_FIELD = 'identifier';
const JSON_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array', 'null']);
// The JSON Schema formats the ard-manifest handler can check.
const KNOWN_FORMATS = new Set(['uri']);

/**
 * Read and parse the vendored ARD schema. A missing or unparseable file is a
 * build error naming the sync script, since the ard check cannot score
 * without it.
 *
 * @param {string} [path]
 * @returns {unknown}
 */
export function readArdSchema(path = VENDORED_ARD_SCHEMA_PATH) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    throw new Error(
      `web-audit registry: ARD schema not readable at ${path} (${err.message}); run scripts/sync-ard-schema.sh`,
    );
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`web-audit registry: ARD schema at ${path} is not JSON (${err.message})`);
  }
}

/** The definition a local `#/$defs/<name>` reference names, or null. */
function localDef(defs, ref) {
  const match = typeof ref === 'string' ? /^#\/\$defs\/([^/]+)$/.exec(ref) : null;
  return match === null ? null : (defs[match[1]] ?? null);
}

/** A definition's own properties merged over those of every local `allOf` reference. */
function propertiesOf(defs, def) {
  const inherited = (def.allOf ?? []).map((part) => localDef(defs, part?.$ref)?.properties ?? {});
  return Object.assign({}, ...inherited, def.properties ?? {});
}

/** One field with the JSON types, and the format when one is declared, its property gives it. */
function fieldRule(properties, field, label) {
  const declared = properties[field]?.type;
  const type = Array.isArray(declared) ? declared : [declared];
  if (typeof field !== 'string' || type.length === 0 || !type.every((t) => JSON_TYPES.has(t))) {
    throw new Error(
      `web-audit registry: ARD schema field ${label}.${field} declares no JSON type (got ${JSON.stringify(declared)})`,
    );
  }
  const format = properties[field]?.format;
  if (format === undefined) return { field, type };
  if (!KNOWN_FORMATS.has(format)) {
    throw new Error(
      `web-audit registry: ARD schema field ${label}.${field} declares format "${format}", which the ard-manifest handler does not check`,
    );
  }
  return { field, type, format };
}

function requiredFields(defs, def, label) {
  if (!Array.isArray(def?.required) || def.required.length === 0) {
    throw new Error(`web-audit registry: ARD schema carries no required array at ${label}`);
  }
  const properties = propertiesOf(defs, def);
  return def.required.map((field) => fieldRule(properties, field, label));
}

/**
 * The fields of which an entry carries exactly one, from the entry's
 * `oneOf`: each branch requires one field and forbids the others.
 */
function locatorFields(defs, entry) {
  const branches = entry.oneOf;
  const fields = Array.isArray(branches) ? branches.map((branch) => branch?.required) : [];
  if (fields.length < 2 || !fields.every((required) => Array.isArray(required) && required.length === 1)) {
    throw new Error(`web-audit registry: ARD schema's $defs.${ENTRY_DEF}.oneOf is not one required field per branch`);
  }
  const properties = propertiesOf(defs, entry);
  return fields.map(([field]) => fieldRule(properties, field, `$defs.${ENTRY_DEF}`));
}

/**
 * What an ARD manifest and each of its entries must carry: the manifest's
 * and the entry's required fields with their JSON types, the pattern an
 * entry identifier matches, and the fields of which an entry carries
 * exactly one. Pure.
 *
 * @param {unknown} schema - the parsed ARD entry schema
 * @returns {{ manifest_required: Array<{ field: string, type: string[] }>, entry_required: Array<{ field: string, type: string[] }>, identifier_pattern: string, locators: Array<{ field: string, type: string[], format?: string }> }}
 */
export function ardRequirements(schema) {
  const defs = schema?.$defs;
  const manifest = defs?.[MANIFEST_DEF];
  const entry = defs?.[ENTRY_DEF];
  if (!manifest || typeof manifest !== 'object' || !entry || typeof entry !== 'object') {
    throw new Error(`web-audit registry: ARD schema needs $defs.${MANIFEST_DEF} and $defs.${ENTRY_DEF}`);
  }
  const pattern = propertiesOf(defs, entry)[IDENTIFIER_FIELD]?.pattern;
  if (typeof pattern !== 'string' || pattern.length === 0) {
    throw new Error(`web-audit registry: ARD schema's ${ENTRY_DEF}.${IDENTIFIER_FIELD} declares no pattern`);
  }
  return {
    manifest_required: requiredFields(defs, manifest, `$defs.${MANIFEST_DEF}`),
    entry_required: requiredFields(defs, entry, `$defs.${ENTRY_DEF}`),
    identifier_pattern: pattern,
    locators: locatorFields(defs, entry),
  };
}
