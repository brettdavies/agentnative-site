// Web-audit registry projection: src/data/web-audit/registry.yaml →
// dist/_internal/web-audit-registry.json.
//
// The YAML is the single in-repo source (STAR) for the web audit;
// Workers have no YAML runtime, so this stage normalizes it to
// JSON the same way registry-index.mjs projects registry.yaml. The
// Worker's /_internal/ interceptor hard-404s public access; the engine
// reads via env.ASSETS.fetch (src/worker/audit-web/registry.ts).
//
// `keyword` is DERIVED here from `tier` (required→must, recommended→
// should, optional→may), never hand-authored — a `keyword` field in the
// YAML aborts the build so the two can't drift.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { REDIRECTED_FIX_IDS } from '../shared/audit-routes.ts';
import {
  BRAND,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  descriptionFits,
  QUESTION_MAX,
  SENTENCE_END,
  TITLE_MAX,
} from '../shared/search-head.ts';
import { PROBE_UA_TOKENS } from '../shared/user-agents.ts';
import { CONTRACT_FINGERPRINT_ASSET_PATH, isFingerprintPrefix } from '../shared/web-audit-contract.ts';
import { RETAINED_DOCUMENT_KEYS } from '../shared/web-audit-documents.ts';
import { ardRequirements, readArdSchema, VENDORED_ARD_SCHEMA_PATH } from './web-audit-ard-schema.mjs';
import { cardRequirements, readCardSchema, VENDORED_CARD_SCHEMA_PATH } from './web-audit-card-schema.mjs';
import { CONTRACT_FINGERPRINT_PATH, REGENERATE_COMMAND } from './web-audit-contract-paths.mjs';

export const KEYWORD_BY_TIER = Object.freeze({
  required: 'must',
  recommended: 'should',
  optional: 'may',
});

export const WEB_AUDIT_HANDLERS = new Set([
  'http',
  'cors-preflight',
  'mcp',
  'dns-doh',
  'auth-md',
  'webmcp',
  'scoped-llms',
  'markdown-frontmatter',
  'content-without-js',
  'llms-txt-quality',
  'api-hygiene',
  'protected-resource',
  'server-card',
  'ard-manifest',
]);
// The handlers that score a document discovery retained rather than issuing
// a request: `http` asserts `expect` against it, `server-card` and
// `ard-manifest` validate it. Each schema handler scores one document.
const RETAINED_DOCUMENT_HANDLERS = new Set(['http', 'server-card', 'ard-manifest']);
const SCHEMA_HANDLER_DOCUMENT = { 'server-card': 'server-card', 'ard-manifest': 'ard' };
// Parameters the build derives for each schema handler from its vendored schema.
const DERIVED_PARAMS = {
  'server-card': ['required', 'remote_required'],
  'ard-manifest': ['manifest_required', 'entry_required', 'identifier_pattern', 'locators'],
};
export const WEB_AUDIT_SITE_TYPES = new Set(['content', 'api', 'mcp', 'all']);
export const WEB_AUDIT_ANTECEDENTS = new Set([
  'none',
  'http-root',
  'html-root',
  'mcp-present',
  'mcp-auth',
  'mcp-session',
  'mcp-auth-required',
  'mcp-resources',
  'api-surface',
  'schemas-ref',
  'docs-site',
  'root-llms-txt',
  'root-llms-full-txt',
  'markdown-twin',
  'robots-present',
  'auth-present',
]);
export const WEB_AUDIT_EVAL_RULES = new Set([
  'legacy-alias-redirects',
  'scoped-discovery',
  'retained-document',
  'api-description',
]);
export const CORS_SURFACES = new Set(['preflight', 'actual']);
const PROTECTED_RESOURCE_OPS = new Set(['challenge', 'metadata']);

/**
 * Expand `{ua:...}` tokens in a check's `with.headers` User-Agent from the
 * shared probe-UA map. A User-Agent value that is not a known token is a
 * build error: probe identity strings are behavioral test inputs with one
 * definition point (src/shared/user-agents.ts), and a literal here would be
 * a second, drift-prone copy.
 */
function expandProbeUserAgent(id, withParams) {
  const headers = withParams?.headers;
  if (!headers || typeof headers !== 'object') return withParams;
  const uaKey = Object.keys(headers).find((k) => k.toLowerCase() === 'user-agent');
  if (uaKey === undefined) return withParams;
  const value = headers[uaKey];
  const expanded = PROBE_UA_TOKENS[value];
  if (expanded === undefined) {
    throw new Error(
      `web-audit registry: check "${id}" User-Agent ${JSON.stringify(value)} must be a {ua:...} token from ` +
        `src/shared/user-agents.ts (known: ${Object.keys(PROBE_UA_TOKENS).join(', ')})`,
    );
  }
  return { ...withParams, headers: { ...headers, [uaKey]: expanded } };
}

const BREADCRUMB_MAX = 40;

function isQueryBounds(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    Number.isInteger(value.min) &&
    Number.isInteger(value.max) &&
    value.min >= 0 &&
    value.min <= value.max
  );
}
const PRINCIPLE_RE = /^P[1-8]$/;
const CHECK_ID_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Validate + normalize a parsed registry document. Throws a named error on
 * any missing/invalid field so the build fails loudly. A server-card check
 * takes its required-field lists from `cardSchema`, and an ard-manifest
 * check its manifest rules from `ardSchema`, each read from its vendored
 * schema file when omitted.
 *
 * @param {object} doc — js-yaml load of src/data/web-audit/registry.yaml
 * @param {unknown} [cardSchema] — the parsed SEP-2127 extension schema
 * @param {unknown} [ardSchema] — the parsed ARD v0.91 entry schema
 * @returns {{ version: number, mcp_discovery: object, category_order: string[], categories: Record<string,string>, mcp_lanes: Record<string,{label: string, note: string}>, alternatives: Array<{ group: string, variants: Record<string, { antecedents: string[], presented_by: string[] }> }>, retired?: Record<string, { successor: string, reason: string }>, checks: Array<object> }}
 */
export function normalizeWebAuditRegistry(doc, cardSchema, ardSchema) {
  if (!doc || typeof doc !== 'object') {
    throw new Error('web-audit registry: expected a YAML mapping at the top level');
  }
  const discovery = doc.mcp_discovery;
  if (
    !discovery ||
    !Array.isArray(discovery.well_known) ||
    !Array.isArray(discovery.common_paths) ||
    typeof discovery.protocol_version !== 'string'
  ) {
    throw new Error('web-audit registry: mcp_discovery must carry well_known[], common_paths[], protocol_version');
  }
  for (const key of ['ard', 'ard_legacy', 'card_suffix']) {
    const value = discovery[key];
    if (typeof value !== 'string' || !value.startsWith('/')) {
      throw new Error(
        `web-audit registry: mcp_discovery.${key} must be a path starting with "/" (got ${JSON.stringify(value)})`,
      );
    }
  }
  const categories = doc.categories;
  if (!categories || typeof categories !== 'object') {
    throw new Error('web-audit registry: expected a top-level "categories" mapping');
  }
  const categoryOrder = doc.category_order;
  if (!Array.isArray(categoryOrder) || categoryOrder.length === 0) {
    throw new Error('web-audit registry: expected a top-level "category_order" array');
  }
  const categoryKeys = Object.keys(categories);
  if (categoryOrder.length !== categoryKeys.length || !categoryOrder.every((slug) => Object.hasOwn(categories, slug))) {
    throw new Error('web-audit registry: category_order must list every categories key exactly once');
  }
  const checks = doc.checks;
  if (!Array.isArray(checks) || checks.length === 0) {
    throw new Error('web-audit registry: expected a non-empty top-level "checks" array');
  }
  const mcpLanes = doc.mcp_lanes ?? {};
  for (const [lane, spec] of Object.entries(mcpLanes)) {
    if (typeof spec?.label !== 'string' || spec.label.length === 0 || typeof spec.note !== 'string') {
      throw new Error(`web-audit registry: mcp_lanes entry "${lane}" needs a string label and note`);
    }
  }

  const derived = new Map();
  const derive = {
    'server-card': () => cardRequirements(cardSchema ?? readCardSchema()),
    'ard-manifest': () => ardRequirements(ardSchema ?? readArdSchema()),
  };
  const derivedParams = (handler) => {
    if (!derived.has(handler)) derived.set(handler, derive[handler]());
    return derived.get(handler);
  };

  const seen = new Set();
  const normalized = checks.map((check) => {
    const id = check?.id;
    if (typeof id !== 'string' || !CHECK_ID_RE.test(id)) {
      throw new Error(`web-audit registry: check id ${JSON.stringify(id)} must match /^[a-z0-9][a-z0-9-]*$/`);
    }
    if (seen.has(id)) throw new Error(`web-audit registry: duplicate check id "${id}"`);
    seen.add(id);

    if (!Object.hasOwn(categories, check.category)) {
      throw new Error(`web-audit registry: check "${id}" names unknown category "${check.category}"`);
    }
    const keyword = KEYWORD_BY_TIER[check.tier];
    if (!keyword) {
      throw new Error(
        `web-audit registry: check "${id}" has invalid tier "${check.tier}" (want required|recommended|optional)`,
      );
    }
    if ('keyword' in check && check.keyword !== keyword) {
      throw new Error(
        `web-audit registry: check "${id}" hand-authors keyword "${check.keyword}" but tier "${check.tier}" derives "${keyword}" — remove the keyword field`,
      );
    }
    if ('keyword' in check) {
      throw new Error(
        `web-audit registry: check "${id}" hand-authors a keyword field — keyword is derived from tier at build time`,
      );
    }
    if (typeof check.principle !== 'string' || !PRINCIPLE_RE.test(check.principle)) {
      throw new Error(
        `web-audit registry: check "${id}" needs a principle in P1..P8 (got ${JSON.stringify(check.principle)})`,
      );
    }
    if ('applies_to' in check) {
      throw new Error(
        `web-audit registry: check "${id}" carries the retired applies_to field — use site_types + antecedent`,
      );
    }
    if (!Array.isArray(check.site_types) || check.site_types.length === 0) {
      throw new Error(`web-audit registry: check "${id}" needs a non-empty site_types array`);
    }
    for (const st of check.site_types) {
      if (!WEB_AUDIT_SITE_TYPES.has(st)) {
        throw new Error(`web-audit registry: check "${id}" has invalid site_types entry "${st}"`);
      }
    }
    if (!WEB_AUDIT_ANTECEDENTS.has(check.antecedent)) {
      throw new Error(`web-audit registry: check "${id}" has unknown antecedent "${check.antecedent}"`);
    }
    if ('eval' in check && !WEB_AUDIT_EVAL_RULES.has(check.eval)) {
      throw new Error(`web-audit registry: check "${id}" has unknown eval rule "${check.eval}"`);
    }
    if (!Number.isInteger(check.weight) || check.weight <= 0) {
      throw new Error(
        `web-audit registry: check "${id}" needs a positive integer weight (got ${JSON.stringify(check.weight)})`,
      );
    }
    if (typeof check.title !== 'string' || check.title.length === 0) {
      throw new Error(`web-audit registry: check "${id}" missing title`);
    }
    if (typeof check.hint !== 'string' || check.hint.length === 0) {
      throw new Error(`web-audit registry: check "${id}" missing hint`);
    }
    // The label this check's fix page takes in a breadcrumb. Authored rather
    // than derived from the id, because an id is a slug: `llms-txt-scoped` and
    // `oauth-discovery` have no casing a rule could recover. Bounded because a
    // crumb sits inline in a trail, where the title's sentence would not fit.
    if (typeof check.breadcrumb !== 'string' || check.breadcrumb.length === 0) {
      throw new Error(`web-audit registry: check "${id}" missing breadcrumb`);
    }
    if (check.breadcrumb.length > BREADCRUMB_MAX) {
      throw new Error(
        `web-audit registry: check "${id}" breadcrumb is ${check.breadcrumb.length} chars, over the ${BREADCRUMB_MAX} a trail fits`,
      );
    }
    if (check.category === 'mcp' && !Object.hasOwn(mcpLanes, check.lane)) {
      throw new Error(
        `web-audit registry: check "${id}" needs a lane from mcp_lanes (${Object.keys(mcpLanes).join(', ')}), got ${JSON.stringify(check.lane)}`,
      );
    }
    if (!WEB_AUDIT_HANDLERS.has(check.handler)) {
      throw new Error(`web-audit registry: check "${id}" names unknown handler "${check.handler}"`);
    }
    if (!check.with || typeof check.with !== 'object') {
      throw new Error(`web-audit registry: check "${id}" missing "with" handler parameters`);
    }
    // A handler that throws on a malformed `with` lands the check as
    // `error`, which the scorer excludes from both scores while the run
    // still terminates complete and caches — a silently short scorecard.
    // Required per-handler `with` fields are therefore build-time gates.
    if (check.eval === 'retained-document' && !RETAINED_DOCUMENT_KEYS.includes(check.with.retained)) {
      throw new Error(
        `web-audit registry: check "${id}" declares retained-document, so with.retained must name a document discovery keeps (${RETAINED_DOCUMENT_KEYS.join(', ')}), got ${JSON.stringify(check.with.retained)}`,
      );
    }
    if (check.eval === 'retained-document' && !RETAINED_DOCUMENT_HANDLERS.has(check.handler)) {
      throw new Error(
        `web-audit registry: check "${id}" declares retained-document, so its handler must score a retained document (${[...RETAINED_DOCUMENT_HANDLERS].join(', ')}), got "${check.handler}"`,
      );
    }
    const schemaDocument = SCHEMA_HANDLER_DOCUMENT[check.handler];
    if (
      schemaDocument !== undefined &&
      (check.eval !== 'retained-document' || check.with.retained !== schemaDocument)
    ) {
      throw new Error(
        `web-audit registry: check "${id}" uses the ${check.handler} handler, so it needs eval retained-document and with.retained "${schemaDocument}"`,
      );
    }
    const handAuthored = (DERIVED_PARAMS[check.handler] ?? []).find((param) => param in check.with);
    if (handAuthored !== undefined) {
      throw new Error(
        `web-audit registry: check "${id}" hand-authors with.${handAuthored}, which the build reads from the handler's vendored schema; remove it`,
      );
    }
    if (check.handler === 'ard-manifest' && !isQueryBounds(check.with.representative_queries)) {
      throw new Error(
        `web-audit registry: check "${id}" needs with.representative_queries { min, max }, non-negative integers with min <= max (got ${JSON.stringify(check.with.representative_queries)})`,
      );
    }
    if (check.handler === 'cors-preflight' && !CORS_SURFACES.has(check.with.surface)) {
      throw new Error(
        `web-audit registry: check "${id}" needs with.surface "preflight" or "actual" (got ${JSON.stringify(check.with.surface)})`,
      );
    }
    if (check.handler === 'protected-resource' && !PROTECTED_RESOURCE_OPS.has(check.with.op)) {
      throw new Error(
        `web-audit registry: check "${id}" needs with.op "challenge" or "metadata" (got ${JSON.stringify(check.with.op)})`,
      );
    }

    return {
      id,
      category: check.category,
      tier: check.tier,
      keyword,
      principle: check.principle,
      site_types: check.site_types,
      antecedent: check.antecedent,
      ...('eval' in check ? { eval: check.eval } : {}),
      weight: check.weight,
      title: check.title,
      breadcrumb: check.breadcrumb,
      ...(check.category === 'mcp' ? { lane: check.lane } : {}),
      hint: check.hint,
      handler: check.handler,
      with: Object.hasOwn(DERIVED_PARAMS, check.handler)
        ? { ...check.with, ...derivedParams(check.handler) }
        : expandProbeUserAgent(id, check.with),
    };
  });
  const retired = normalizeRetired(doc.retired, normalized);

  return {
    version: doc.version ?? 1,
    mcp_discovery: {
      ard: discovery.ard,
      ard_legacy: discovery.ard_legacy,
      card_suffix: discovery.card_suffix,
      well_known: discovery.well_known,
      common_paths: discovery.common_paths,
      protocol_version: discovery.protocol_version,
    },
    category_order: categoryOrder,
    categories,
    mcp_lanes: mcpLanes,
    alternatives: normalizeAlternatives(doc.alternatives, normalized),
    ...(retired === null ? {} : { retired }),
    checks: normalized,
  };
}

const RETIRED_FIELDS = new Set(['successor', 'reason']);

/**
 * Validate the retired check ids against the live checks. Pure. A stored
 * row can carry a retired id for as long as its scorecard is served, so the
 * result page renders it under its successor; an id that is still live, or
 * a successor that is not, would leave that row with no page to point at.
 *
 * @param {unknown} retired The YAML `retired` value; absent means none.
 * @param {Array<{ id: string }>} checks The normalized checks.
 * @returns {Record<string, { successor: string, reason: string }> | null}
 */
function normalizeRetired(retired, checks) {
  if (retired === undefined) return null;
  if (!retired || typeof retired !== 'object' || Array.isArray(retired)) {
    throw new Error('web-audit registry: retired must be a mapping of check id to { successor, reason }');
  }
  const live = new Set(checks.map((check) => check.id));
  const out = {};
  for (const [id, entry] of Object.entries(retired)) {
    if (!CHECK_ID_RE.test(id)) {
      throw new Error(`web-audit registry: retired id ${JSON.stringify(id)} must match /^[a-z0-9][a-z0-9-]*$/`);
    }
    if (live.has(id)) throw new Error(`web-audit registry: retired id "${id}" is still a registry check`);
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`web-audit registry: retired id "${id}" must map to { successor, reason }`);
    }
    const unknown = Object.keys(entry).find((key) => !RETIRED_FIELDS.has(key));
    if (unknown !== undefined) {
      throw new Error(`web-audit registry: retired id "${id}" carries unknown field "${unknown}"`);
    }
    if (!live.has(entry.successor)) {
      throw new Error(
        `web-audit registry: retired id "${id}" names successor ${JSON.stringify(entry.successor)}, which is not a registry check`,
      );
    }
    if (typeof entry.reason !== 'string' || entry.reason.length === 0) {
      throw new Error(`web-audit registry: retired id "${id}" needs a reason`);
    }
    out[id] = { successor: entry.successor, reason: entry.reason };
  }
  return out;
}

const VARIANT_FIELDS = new Set(['antecedents', 'presented_by']);

/**
 * A variant's token list: absent reads as none, and a present one is a
 * non-empty array of known antecedent tokens.
 *
 * @param {unknown} value
 * @param {string} name The `<group>.<variant>` label errors carry.
 * @param {string} field
 * @returns {string[]}
 */
function variantTokens(value, name, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`web-audit registry: alternatives variant "${name}" ${field} needs a non-empty array of tokens`);
  }
  for (const token of value) {
    if (!WEB_AUDIT_ANTECEDENTS.has(token)) {
      throw new Error(`web-audit registry: alternatives variant "${name}" names unknown antecedent "${token}"`);
    }
  }
  return [...value];
}

/**
 * Validate the alternative groups against the normalized checks. Pure. A
 * variant's checks are those gated on its `antecedents`, and it is
 * presented when a check gated on one of its `presented_by` tokens applied
 * (default: its antecedents). The global score counts a group by those
 * tokens, so a token claimed by two variants would count its checks twice
 * or present two designs from one row, and a variant whose presence tokens
 * gate no check could never be presented.
 *
 * @param {unknown} groups The YAML `alternatives` value; absent means none.
 * @param {Array<{ antecedent: string }>} checks The normalized checks.
 * @returns {Array<{ group: string, variants: Record<string, { antecedents: string[], presented_by: string[] }> }>}
 */
function normalizeAlternatives(groups, checks) {
  if (groups === undefined) return [];
  if (!Array.isArray(groups)) {
    throw new Error('web-audit registry: alternatives must be an array of groups');
  }
  const gates = (tokens) => checks.some((check) => tokens.includes(check.antecedent));
  const groupIds = new Set();
  const claimedBy = new Map();
  return groups.map((entry) => {
    const group = entry?.group;
    if (typeof group !== 'string' || !CHECK_ID_RE.test(group)) {
      throw new Error(
        `web-audit registry: alternatives group ${JSON.stringify(group)} must match /^[a-z0-9][a-z0-9-]*$/`,
      );
    }
    if (groupIds.has(group)) throw new Error(`web-audit registry: duplicate alternatives group "${group}"`);
    groupIds.add(group);
    const variants = entry.variants;
    if (!variants || typeof variants !== 'object' || Array.isArray(variants) || Object.keys(variants).length < 2) {
      throw new Error(`web-audit registry: alternatives group "${group}" needs at least two variants`);
    }
    const normalizedVariants = {};
    for (const [variant, spec] of Object.entries(variants)) {
      const name = `${group}.${variant}`;
      if (!CHECK_ID_RE.test(variant)) {
        throw new Error(`web-audit registry: alternatives variant "${name}" must match /^[a-z0-9][a-z0-9-]*$/`);
      }
      if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
        throw new Error(`web-audit registry: alternatives variant "${name}" must be a mapping`);
      }
      const unknown = Object.keys(spec).find((key) => !VARIANT_FIELDS.has(key));
      if (unknown !== undefined) {
        throw new Error(`web-audit registry: alternatives variant "${name}" carries unknown field "${unknown}"`);
      }
      const antecedents = variantTokens(spec.antecedents, name, 'antecedents');
      const presentedBy =
        spec.presented_by === undefined ? [...antecedents] : variantTokens(spec.presented_by, name, 'presented_by');
      if (antecedents.length > 0 && !gates(antecedents)) {
        throw new Error(`web-audit registry: alternatives variant "${name}" gates no check`);
      }
      if (!gates(presentedBy)) {
        throw new Error(`web-audit registry: alternatives variant "${name}" is presented by no check`);
      }
      for (const token of new Set([...antecedents, ...presentedBy])) {
        const prior = claimedBy.get(token);
        if (prior !== undefined) {
          throw new Error(`web-audit registry: antecedent "${token}" belongs to both "${prior}" and "${name}"`);
        }
        claimedBy.set(token, name);
      }
      normalizedVariants[variant] = { antecedents, presented_by: presentedBy };
    }
    if (Object.values(normalizedVariants).every((variant) => variant.antecedents.length === 0)) {
      throw new Error(`web-audit registry: alternatives group "${group}" has no variant with checks of its own`);
    }
    return { group, variants: normalizedVariants };
  });
}

/**
 * The bytes of a projection: what this stage writes to dist/_internal, before
 * minifyDist compacts it, and what the CLI vendoring contract commits under
 * build/. A test holds the registry and fix catalog equal in both.
 *
 * @param {unknown} projection
 * @returns {string}
 */
export function projectionBytes(projection) {
  return `${JSON.stringify(projection, null, 2)}\n`;
}

/**
 * Load, normalize, and emit the web-audit registry projection.
 *
 * @param {{ registryPath: string, distDir: string, cardSchemaPath?: string, ardSchemaPath?: string }} opts
 * @returns {Promise<{ checks: number }>}
 */
export async function emitWebAuditRegistry({
  registryPath,
  distDir,
  cardSchemaPath = VENDORED_CARD_SCHEMA_PATH,
  ardSchemaPath = VENDORED_ARD_SCHEMA_PATH,
}) {
  const raw = await readFile(registryPath, 'utf8');
  const normalized = normalizeWebAuditRegistry(
    yaml.load(raw),
    readCardSchema(cardSchemaPath),
    readArdSchema(ardSchemaPath),
  );
  await writeFile(join(distDir, '_internal', 'web-audit-registry.json'), projectionBytes(normalized));
  return { checks: normalized.checks.length };
}

/** The keys the Worker and the CLI contract read from an entry. */
const ENTRY_KEYS = ['title', 'goal', 'fix', 'resources'];

/** The keys only the fix-page build reads; a live check needs every one. */
const PAGE_KEYS = ['question', 'description', 'what', 'why', 'example'];

/** An opening code fence and its closing fence, each on its own line. */
const FENCED_BLOCK = /^```[^\n]*\n[\s\S]*?^```[ \t]*$/m;

/**
 * Stop the build when a live entry cannot make its /fix/ page: a page key
 * missing, or a question or description outside what a `<head>` carries.
 */
function assertPageKeys(id, entry) {
  const at = (key) => `remediation.yaml: ${id}.${key}`;
  for (const key of PAGE_KEYS) {
    const value = entry[key] ?? '';
    if (typeof value !== 'string') {
      throw new Error(`${at(key)} is ${JSON.stringify(value)}, which is not a string; write it as text`);
    }
    if (value.trim() === '') {
      throw new Error(`${at(key)} is missing; a live check needs it for its fix page, so add it`);
    }
  }
  const { question, description, example } = entry;
  for (const key of ['question', 'description']) {
    if (entry[key].includes('\n')) {
      throw new Error(`${at(key)} holds a line break; write it on one line, without "|" or ">"`);
    }
  }
  if (!FENCED_BLOCK.test(example)) {
    throw new Error(`${at('example')} holds no fenced code block; put the sample between \`\`\` lines`);
  }
  if (!question.endsWith('?')) {
    throw new Error(`${at('question')} is "${question}", which does not end in "?"; write it as a question`);
  }
  if (question.length > QUESTION_MAX) {
    throw new Error(
      `${at('question')} is ${question.length} characters, over ${QUESTION_MAX} (${TITLE_MAX} minus ' · ${BRAND}'); shorten it`,
    );
  }
  if (!descriptionFits(description)) {
    throw new Error(
      `${at('description')} is ${description.length} characters, outside ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX}; ${
        description.length > DESCRIPTION_MAX ? 'shorten' : 'lengthen'
      } it`,
    );
  }
  if (!SENTENCE_END.test(description)) {
    throw new Error(`${at('description')} is "${description}", which does not end a sentence; end it with a period`);
  }
}

/**
 * Validate + normalize the remediation catalog against the set of check
 * ids. Pure. Asserts 1:1 coverage (every check has remediation, no
 * orphan remediation). A retired check id keeps its entry too, because the
 * build renders its fix page from it, unless REDIRECTED_FIX_IDS sends that
 * page to its successor's, and then it has none. Each entry
 * carries title/goal/fix plus optional resources[] doc links; the run's
 * evidence becomes the uniform Issue line at assembly time
 * (src/worker/audit-web/remediation.ts), so no entry carries an evidence
 * template. A live check's entry also carries the fix-page keys, which this
 * projection leaves out, and no entry carries a key outside those two sets.
 *
 * @param {object} doc — js-yaml load of remediation.yaml
 * @param {string[]} checkIds — ids from the normalized registry
 * @param {string[]} [retiredIds] — the normalized registry's retired ids
 * @returns {Record<string, { title: string, goal: string, fix: string, resources: Array<{label: string, url: string}> }>}
 */
export function normalizeWebRemediation(doc, checkIds, retiredIds = []) {
  const remediation = doc?.remediation;
  if (!remediation || typeof remediation !== 'object') {
    throw new Error('web-audit remediation.yaml: expected a top-level "remediation" mapping');
  }
  const out = {};
  for (const [id, entry] of Object.entries(remediation)) {
    if (!entry || typeof entry.title !== 'string' || typeof entry.goal !== 'string' || typeof entry.fix !== 'string') {
      throw new Error(`web-audit remediation: entry "${id}" needs string title, goal, and fix fields`);
    }
    if ('body' in entry || 'evidence_template' in entry) {
      throw new Error(
        `web-audit remediation: entry "${id}" carries a retired body/evidence_template field — use goal/fix/resources`,
      );
    }
    if (entry.fix.includes('{{evidence}}')) {
      throw new Error(
        `web-audit remediation: entry "${id}" carries an evidence slot — evidence is assembled at audit time`,
      );
    }
    for (const key of Object.keys(entry)) {
      if (!ENTRY_KEYS.includes(key) && !PAGE_KEYS.includes(key)) {
        throw new Error(
          `remediation.yaml: ${id}.${key} is not a known key; remove it or rename it to one of ${[...ENTRY_KEYS, ...PAGE_KEYS].join(', ')}`,
        );
      }
    }
    if (checkIds.includes(id)) assertPageKeys(id, entry);
    const resources = entry.resources ?? [];
    if (!Array.isArray(resources)) {
      throw new Error(`web-audit remediation: entry "${id}" resources must be an array`);
    }
    for (const resource of resources) {
      if (!resource || typeof resource.label !== 'string' || !/^https?:\/\//.test(resource.url ?? '')) {
        throw new Error(`web-audit remediation: entry "${id}" resource needs a label and an absolute url`);
      }
    }
    out[id] = { title: entry.title, goal: entry.goal, fix: entry.fix, resources };
  }
  const pagedRetired = retiredIds.filter((id) => !Object.hasOwn(REDIRECTED_FIX_IDS, id));
  const ids = new Set([...checkIds, ...pagedRetired]);
  for (const id of checkIds) {
    if (!out[id]) throw new Error(`web-audit remediation: check "${id}" has no remediation entry`);
  }
  for (const id of pagedRetired) {
    if (!out[id]) throw new Error(`web-audit remediation: retired check "${id}" has no remediation entry`);
  }
  for (const id of Object.keys(out)) {
    if (!ids.has(id)) throw new Error(`web-audit remediation: orphan remediation "${id}" matches no check`);
  }
  return out;
}

/**
 * The catalog as the fix pages render it: the validated projection, plus the
 * fix-page keys on every live check's entry.
 *
 * @param {object} doc — js-yaml load of remediation.yaml
 * @param {string[]} checkIds — ids from the normalized registry
 * @param {string[]} [retiredIds] — the normalized registry's retired ids
 * @returns {Record<string, { title: string, goal: string, fix: string, resources: Array<{label: string, url: string}>,
 *   question?: string, description?: string, what?: string, why?: string, example?: string }>}
 */
export function normalizeWebFixPages(doc, checkIds, retiredIds = []) {
  const entries = normalizeWebRemediation(doc, checkIds, retiredIds);
  for (const id of checkIds) {
    for (const key of PAGE_KEYS) entries[id][key] = doc.remediation[id][key];
  }
  return entries;
}

/**
 * The remediation catalog's projection against a normalized registry.
 *
 * @param {string} remediationYaml
 * @param {{ checks: Array<{ id: string }>, retired?: object }} registry
 * @returns {ReturnType<typeof normalizeWebRemediation>}
 */
export function projectWebRemediation(remediationYaml, registry) {
  return normalizeWebRemediation(
    yaml.load(remediationYaml),
    registry.checks.map((c) => c.id),
    Object.keys(registry.retired ?? {}),
  );
}

/**
 * Load + validate the remediation catalog and emit its JSON projection.
 *
 * @param {{ remediationPath: string, registryPath: string, distDir: string }} opts
 * @returns {Promise<{ entries: number }>}
 */
export async function emitWebRemediation({ remediationPath, registryPath, distDir }) {
  const registry = normalizeWebAuditRegistry(yaml.load(await readFile(registryPath, 'utf8')));
  const normalized = projectWebRemediation(await readFile(remediationPath, 'utf8'), registry);
  await writeFile(join(distDir, '_internal', 'web-remediation.json'), projectionBytes(normalized));
  return { entries: Object.keys(normalized).length };
}

/**
 * Leave the committed contract fingerprint where the Worker reads it. Malformed
 * bytes abort the build, because the version signal would otherwise answer 503
 * on every request after the deploy.
 *
 * @param {{ distDir: string, fingerprintPath?: string }} opts
 */
export async function emitWebAuditContractFingerprint({ distDir, fingerprintPath = CONTRACT_FINGERPRINT_PATH }) {
  const fingerprint = await readFile(fingerprintPath, 'utf8');
  if (!fingerprint.endsWith('\n') || !isFingerprintPrefix(fingerprint.slice(0, -1))) {
    throw new Error(
      `web-audit contract: ${fingerprintPath} is not one line holding a 12-character fingerprint; run ${REGENERATE_COMMAND}`,
    );
  }
  await writeFile(join(distDir, CONTRACT_FINGERPRINT_ASSET_PATH), fingerprint);
}
