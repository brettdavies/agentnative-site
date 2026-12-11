// `ard-manifest` handler: scores the ARD manifest discovery kept for it,
// with no request of its own. An answer other than 200 is classified the way
// an `http` check expecting 200 would classify it, so a 404 at both
// locations is absent. A 200 that is not a JSON object reads broken, and so
// does a manifest that falls short of the ARD entry schema: its required
// fields, at the top level and in each entry, with the JSON types the schema
// gives; an identifier that is not an ARD URN; or an entry that carries
// other than exactly one of the locator fields. A broken manifest at the
// current location stays broken when the legacy location holds a valid one,
// and the evidence names that one. A valid manifest passes, with the
// superseded advisory when it was read at the legacy location, else with the
// representative-queries advisory when an entry carries a number of
// representativeQueries outside the bounds the check names. The field lists
// and the identifier pattern arrive in `with`, read from the vendored schema
// at build.

import { isJsonObject, type JsonObject, parseJsonObject, type RetainedDocument } from '../discovery-documents';
import type { WebCheck } from '../registry';
import { DOCUMENT_MAX_BODY_BYTES } from '../ssrf';
import { classifyMiss } from './http';
import { type FieldRule, fieldProblems, fitsRule } from './json-fields';
import type { EvidenceItem, HandlerContext, ProbeOutcome } from './types';

/** A field of which an entry carries exactly one, with the format its value takes when the schema names one. */
export interface LocatorRule extends FieldRule {
  format?: 'uri';
}

export interface ArdManifestWith {
  retained: 'ard';
  manifest_required: FieldRule[];
  entry_required: FieldRule[];
  identifier_pattern: string;
  locators: LocatorRule[];
  representative_queries: { min: number; max: number };
}

const ENTRIES = 'entries';
const IDENTIFIER = 'identifier';
const QUERIES = 'representativeQueries';

// A manifest within the read cap can hold tens of thousands of entries, and
// the row's evidence is stored and served on every surface, so it names the
// first few problems and counts the rest.
const EVIDENCE_PROBLEM_LIMIT = 5;

function firstProblems(problems: readonly string[]): string[] {
  if (problems.length <= EVIDENCE_PROBLEM_LIMIT) return [...problems];
  const rest = problems.length - EVIDENCE_PROBLEM_LIMIT;
  return [...problems.slice(0, EVIDENCE_PROBLEM_LIMIT), `and ${rest} more`];
}

/** RFC 3986 absolute URI: a scheme and whatever follows it, which the URL parser accepts. */
function isAbsoluteUri(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9+.-]*:/.test(value) && URL.canParse(value);
}

function locatorProblems(entry: JsonObject, locators: readonly LocatorRule[], at: string): string[] {
  const present = locators.filter((rule) => rule.field in entry);
  const names = locators.map((rule) => rule.field);
  if (present.length === 0) return [`${at}carries neither ${names.join(' nor ')}; exactly one is required`];
  if (present.length > 1) {
    return [`${at}carries both ${present.map((rule) => rule.field).join(' and ')}; exactly one is required`];
  }
  const [rule] = present;
  const value = entry[rule.field];
  if (!fitsRule(value, rule)) return [`${at}${rule.field} is not ${rule.type.join(' or ')}`];
  if (rule.format === 'uri' && typeof value === 'string' && !isAbsoluteUri(value)) {
    return [`${at}${rule.field} is not an absolute URI`];
  }
  return [];
}

/** Every way `manifest` falls short of the ARD entry schema's requirements. */
export function ardManifestProblems(
  manifest: JsonObject,
  w: Omit<ArdManifestWith, 'retained' | 'representative_queries'>,
): string[] {
  const problems = fieldProblems(manifest, w.manifest_required, '');
  const entries = manifest[ENTRIES];
  if (!Array.isArray(entries)) return problems;
  const identifier = new RegExp(w.identifier_pattern, 'u');
  entries.forEach((entry, i) => {
    const at = `${ENTRIES}[${i}] `;
    if (!isJsonObject(entry)) {
      problems.push(`${at}is not an object`);
      return;
    }
    problems.push(...fieldProblems(entry, w.entry_required, at));
    const id = entry[IDENTIFIER];
    if (typeof id === 'string' && !identifier.test(id)) {
      problems.push(`${at}${IDENTIFIER} is not an ARD URN (urn:air:<publisher>:<name>)`);
    }
    problems.push(...locatorProblems(entry, w.locators, at));
  });
  return problems;
}

/** Each entry whose representativeQueries are missing, not strings, or outside `bounds`, as a note. */
export function representativeQueryNotes(manifest: JsonObject, bounds: { min: number; max: number }): string[] {
  const entries = Array.isArray(manifest[ENTRIES]) ? manifest[ENTRIES] : [];
  const range = `${bounds.min} to ${bounds.max}`;
  return entries.flatMap((entry, i) => {
    if (!isJsonObject(entry)) return [];
    const at = `${ENTRIES}[${i}] `;
    const queries = entry[QUERIES];
    if (queries === undefined) return [`${at}carries no ${QUERIES}; ${range} are recommended`];
    if (!Array.isArray(queries) || !queries.every((q) => typeof q === 'string')) {
      return [`${at}${QUERIES} is not an array of strings`];
    }
    if (queries.length < bounds.min || queries.length > bounds.max) {
      return [`${at}carries ${queries.length} ${QUERIES}; ${range} are recommended`];
    }
    return [];
  });
}

/** A note naming the legacy location when it holds a valid manifest beside a broken one at the current location. */
function validLegacyNote(doc: RetainedDocument, w: ArdManifestWith): string[] {
  const legacy = doc.alternate;
  if (legacy === undefined || legacy.response.status !== 200) return [];
  const manifest = parseJsonObject(legacy.response);
  if (manifest === null || ardManifestProblems(manifest, w).length > 0) return [];
  return [`a valid manifest is published at the legacy location ${legacy.url}`];
}

export async function runArdManifest(check: WebCheck, ctx: HandlerContext): Promise<ProbeOutcome> {
  const w = check.with as unknown as ArdManifestWith;
  const doc = ctx.retainedDocuments?.get(w.retained);
  if (doc === undefined) {
    return { status: 'absent', evidence: [{ retained: w.retained, why: ['discovery found no ARD manifest'] }] };
  }
  const item: EvidenceItem = {
    url: doc.url,
    status: doc.response.status,
    retained: w.retained,
    ...(doc.legacy ? { legacy: true } : {}),
    ...(doc.response.error !== null ? { error: doc.response.error } : {}),
  };
  if (doc.response.status !== 200) {
    const status = classifyMiss(doc.response, { status: [200] }, false);
    return { status, evidence: [{ ...item, ok: false, why: [] }] };
  }
  const manifest = parseJsonObject(doc.response);
  if (manifest === null) {
    const why = doc.response.truncated
      ? `the manifest was cut at the ${DOCUMENT_MAX_BODY_BYTES / 1024} KiB read cap`
      : 'the manifest is not a JSON object';
    const cut = doc.response.truncated ? { truncated: true } : {};
    return { status: 'broken', evidence: [{ ...item, ...cut, ok: false, why: [why, ...validLegacyNote(doc, w)] }] };
  }
  const problems = ardManifestProblems(manifest, w);
  if (problems.length > 0) {
    const why = [firstProblems(problems).join('; '), ...validLegacyNote(doc, w)];
    return { status: 'broken', evidence: [{ ...item, ok: false, why }] };
  }
  const notes = representativeQueryNotes(manifest, w.representative_queries);
  const evidence = [{ ...item, ok: true, why: firstProblems(notes) }];
  if (doc.legacy) return { status: 'pass', advisory: 'superseded', evidence };
  if (notes.length > 0) return { status: 'pass', advisory: 'representative-queries', evidence };
  return { status: 'pass', evidence };
}

/** The row's evidence line: where the manifest was read, and how it falls short or what it lacks. */
export function ardManifestEvidence(outcome: ProbeOutcome): string {
  const first = outcome.evidence[0] ?? {};
  const why = Array.isArray(first.why) ? first.why.filter((w): w is string => typeof w === 'string') : [];
  if (typeof first.url !== 'string') return why.join('; ');
  const answer = typeof first.error === 'string' ? first.error : String(first.status ?? 'error');
  const read = `${first.url} -> ${answer}`;
  return why.length > 0 ? `${read} (${why.join('; ')})` : read;
}
