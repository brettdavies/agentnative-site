// Selection over web-audit findings, shared by the Worker's remediation
// eligibility, the result page's prompt-assembly widget, and the WebMCP
// result tools, plus the `n_a` reason vocabulary and the result-line
// phrase for each reason. Pure data logic on plain records: this module is
// typechecked under both tsconfig.client.json (no Workers types) and
// tsconfig.worker.json (no DOM lib), so it can name neither environment.
// Callers map their own surface (a DOM row, a scorecard row) onto
// `FindingRow` and read the selection back.

/** Web scorecard statuses, in documented order. */
export const FINDING_STATUSES = ['pass', 'noncompliant', 'broken', 'absent', 'n_a', 'skip', 'error'] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

/**
 * Why a row is `n_a`, a closed set agents branch on. `antecedent-unmet`:
 * the check does not apply to this site (declared type or runtime
 * antecedent). `optional-absent`: it applies, is a MAY, and is not
 * implemented. `posture-consistent`: the probed surfaces show a
 * deliberate, consistent opt-out (the CORS pair with Allow-Origin on
 * neither surface). The other six name a declared host the audit did not
 * evaluate: following was off, the host did not confirm the endpoint, it
 * did not answer, it is a private or IP address the auditor never
 * contacts, its hourly probe limit was reached, or it requires sign-in. A
 * handler with nothing to probe emits `n_a` with no reason.
 */
export const NA_REASONS = [
  'antecedent-unmet',
  'optional-absent',
  'posture-consistent',
  'follow-disabled',
  'reciprocity-refused',
  'declared-host-unreachable',
  'declared-host-blocked',
  'declared-host-budget-exceeded',
  'auth-required',
] as const;
export type NaReason = (typeof NA_REASONS)[number];

const NA_REASON_PHRASES: Record<NaReason, (host: string) => string> = {
  'antecedent-unmet': () => 'Not applicable',
  'optional-absent': () => 'Not implemented, optional',
  'posture-consistent': () => 'Deliberate posture, not scored',
  'follow-disabled': () => 'Not evaluated: declared hosts were not followed for this audit',
  'reciprocity-refused': (host) => `Not evaluated: ${host} did not confirm this endpoint`,
  'declared-host-unreachable': (host) => `Not evaluated: ${host} did not answer`,
  'declared-host-blocked': (host) => `Not evaluated: ${host} is a private or IP address`,
  'declared-host-budget-exceeded': (host) => `Not evaluated: anc's hourly probe limit for ${host} was reached`,
  'auth-required': (host) => `Not evaluated: ${host} requires sign-in`,
};

/**
 * The words an `n_a` row's result line leads with for its reason. `host`
 * is the row's host; the reasons that name no host ignore it.
 */
export function naReasonPhrase(reason: NaReason, host: string): string {
  return NA_REASON_PHRASES[reason](host);
}

const NOT_EVALUATED = 'Not evaluated: ';

/**
 * The reasons a check was not run because the audit could not reach what it
 * probes from where it ran. Every other `n_a` reason says the check does
 * not apply, or applies and is optional.
 */
export const NOT_RUN_REASONS: readonly NaReason[] = [
  'follow-disabled',
  'reciprocity-refused',
  'declared-host-unreachable',
  'declared-host-blocked',
  'declared-host-budget-exceeded',
  'auth-required',
];

export function isNotRunReason(reason: unknown): reason is NaReason {
  return (NOT_RUN_REASONS as readonly unknown[]).includes(reason);
}

/** A not-run reason's phrase without its "Not evaluated: " lead, for a line that counts the rows it covers. */
export function notRunWhy(reason: NaReason, host: string): string {
  return naReasonPhrase(reason, host).replace(NOT_EVALUATED, '');
}

/**
 * Whether only a check that applied to the site can carry the reason. The
 * global score reads it to tell which alternatives a site presents from its
 * stored rows alone. `auth-required` is false although a check that applied
 * can carry it: the antecedent gate also stamps it on checks that never did.
 */
export const NA_REASON_ONLY_WHEN_APPLICABLE: Readonly<Record<NaReason, boolean>> = {
  'antecedent-unmet': false,
  'optional-absent': true,
  'posture-consistent': true,
  'follow-disabled': false,
  'reciprocity-refused': false,
  'declared-host-unreachable': false,
  'declared-host-blocked': false,
  'declared-host-budget-exceeded': false,
  'auth-required': false,
};

/**
 * A note a passing row carries about how it passed, a closed set agents
 * branch on. `superseded`: the row passed on what a newer spec replaces,
 * which earns full credit while the newer one is what to move to: a server
 * card in the SEP-1649 shape, or an ARD manifest found only at the legacy
 * location. `representative-queries`: an ARD entry carries fewer than 2 or
 * more than 5 representativeQueries, which ARD v0.91 §4.2 says it SHOULD.
 */
export const ROW_ADVISORIES = ['superseded', 'representative-queries'] as const;
export type RowAdvisory = (typeof ROW_ADVISORIES)[number];

/** RFC-2119 normative keywords carried per check. */
export const FINDING_KEYWORDS = ['must', 'should', 'may'] as const;
export type FindingKeyword = (typeof FINDING_KEYWORDS)[number];

/**
 * The statuses a fix prompt addresses. `noncompliant` joins `broken` and
 * `absent`: the surface works, and the spec detail it violates is
 * precisely what the fix addresses. This is the one definition — the
 * Worker's remediation eligibility and every browser surface read it
 * from here rather than restating the set.
 */
export const REMEDIABLE_STATUSES: readonly FindingStatus[] = ['broken', 'noncompliant', 'absent'];

/** A rendered finding, reduced to the facts selection needs. */
export type FindingRow = {
  id: string;
  keyword: string;
  tier: string;
  status: string;
  /** The run never observed the surface, so it holds nothing to fix. */
  unprobed: boolean;
  /** The row's check id is retired: a re-audit scores its successor, so the row holds nothing to fix. */
  retired?: true;
  /**
   * The row's rendered result line, the same sentence the page shows. It
   * carries the run's untruncated evidence, so a tool reader and a human
   * reader see one finding rather than two versions of it.
   */
  result: string | null;
  /** The host or hosts the row's evidence came from, space-separated, as the page renders them. */
  host: string | null;
  prompt: string | null;
  /** Rendered document order, the last ordering tie-break. */
  order: number;
};

export function isRemediableStatus(status: string): boolean {
  return (REMEDIABLE_STATUSES as readonly string[]).includes(status);
}

/** A row earns a fix prompt only when the run actually observed it and its check is still scored. */
export function isRemediable(row: Pick<FindingRow, 'status' | 'unprobed' | 'retired'>): boolean {
  return row.unprobed !== true && row.retired !== true && isRemediableStatus(row.status);
}

export type FindingFilters = {
  ids?: readonly string[] | null;
  keywords?: readonly string[] | null;
  statuses?: readonly string[] | null;
};

export const FINDING_LIMIT_DEFAULT = 10;
export const FINDING_LIMIT_MAX = 25;

export type FindingValidationError = {
  code: 'invalid_input';
  field: string;
  message: string;
  allowed?: readonly string[];
};

export type NormalizedQuery = {
  ids: string[] | null;
  keywords: string[] | null;
  statuses: string[] | null;
  offset: number;
  limit: number;
};

export type QueryResult = { ok: true; query: NormalizedQuery } | { ok: false; error: FindingValidationError };

type Invalid = { ok: false; error: FindingValidationError };

/** Bound an echoed caller value: a message under an output cap must not
 * be the thing that overruns it. */
export const FINDING_VALUE_MAX = 60;

function preview(value: string): string {
  return value.length <= FINDING_VALUE_MAX ? value : `${value.slice(0, FINDING_VALUE_MAX)}…`;
}

function invalid(field: string, message: string, allowed?: readonly string[]): Invalid {
  return {
    ok: false,
    error: allowed ? { code: 'invalid_input', field, message, allowed } : { code: 'invalid_input', field, message },
  };
}

/**
 * A present filter is an exact-value array; an omitted one is "all".
 * Duplicates collapse before selection, so `["must","must"]` and
 * `["must"]` select the same rows.
 */
function normalizeFilter(
  value: unknown,
  field: string,
  allowed: readonly string[] | null,
): { ok: true; value: string[] | null } | Invalid {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (!Array.isArray(value)) return invalid(field, `${field} must be an array of strings`);
  if (value.length === 0) return invalid(field, `${field} must not be empty; omit it to select every value`);
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.length === 0) {
      return invalid(field, `${field} must contain only non-empty strings`);
    }
    if (allowed && !allowed.includes(entry)) {
      return invalid(field, `${field} contains an unknown value: ${preview(entry)}`, allowed);
    }
    if (!out.includes(entry)) out.push(entry);
  }
  return { ok: true, value: out };
}

function normalizeBound(
  value: unknown,
  field: string,
  fallback: number,
  min: number,
  max: number | null,
): { ok: true; value: number } | Invalid {
  if (value === undefined || value === null) return { ok: true, value: fallback };
  const bound = max === null ? `${min} or more` : `between ${min} and ${max}`;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || (max !== null && value > max)) {
    return invalid(field, `${field} must be an integer ${bound}`);
  }
  return { ok: true, value };
}

/**
 * Validate one tool input into a normalized query. Invalid input names
 * the offending field and selects nothing; nothing here throws, and
 * unrecognized keys are ignored so a caller's extra argument never
 * becomes an error.
 */
export function normalizeFindingQuery(input: Record<string, unknown>): QueryResult {
  const ids = normalizeFilter(input.ids, 'ids', null);
  if (!ids.ok) return ids;
  const keywords = normalizeFilter(input.keywords, 'keywords', FINDING_KEYWORDS);
  if (!keywords.ok) return keywords;
  const statuses = normalizeFilter(input.statuses, 'statuses', FINDING_STATUSES);
  if (!statuses.ok) return statuses;
  const offset = normalizeBound(input.offset, 'offset', 0, 0, null);
  if (!offset.ok) return offset;
  const limit = normalizeBound(input.limit, 'limit', FINDING_LIMIT_DEFAULT, 1, FINDING_LIMIT_MAX);
  if (!limit.ok) return limit;
  return {
    ok: true,
    query: {
      ids: ids.value,
      keywords: keywords.value,
      statuses: statuses.value,
      offset: offset.value,
      limit: limit.value,
    },
  };
}

const KEYWORD_RANK: Record<string, number> = { must: 0, should: 1, may: 2 };
const STATUS_RANK: Record<string, number> = {
  broken: 0,
  absent: 1,
  noncompliant: 2,
  error: 3,
  pass: 4,
  n_a: 5,
  skip: 6,
};

function rankOf(table: Record<string, number>, value: string, fallback: number): number {
  return value in table ? table[value] : fallback;
}

/**
 * R20 priority order: normative keyword, then how badly the check
 * failed, then observed before unprobed, then rendered document order.
 * Unknown keywords and statuses sort after the known ones rather than
 * disappearing.
 */
export function orderFindings(rows: readonly FindingRow[]): FindingRow[] {
  return [...rows].sort((a, b) => {
    const keyword = rankOf(KEYWORD_RANK, a.keyword, 3) - rankOf(KEYWORD_RANK, b.keyword, 3);
    if (keyword !== 0) return keyword;
    const status = rankOf(STATUS_RANK, a.status, 7) - rankOf(STATUS_RANK, b.status, 7);
    if (status !== 0) return status;
    const probed = Number(a.unprobed) - Number(b.unprobed);
    if (probed !== 0) return probed;
    return a.order - b.order;
  });
}

/**
 * Filters are independent: values OR within a dimension, dimensions AND
 * across. An omitted `ids` or `keywords` selects every value. An omitted
 * `statuses` selects the observed remediable rows — the actionable
 * default — because an agent asking for findings with no status in mind
 * wants what it can fix, not the whole scorecard. Naming statuses
 * explicitly selects those rows whether or not the run probed them, so
 * every rendered row stays reachable.
 */
export function matchFindings(
  rows: readonly FindingRow[],
  filters: FindingFilters,
  opts: { order?: 'priority' | 'document' } = {},
): FindingRow[] {
  const { ids, keywords, statuses } = filters;
  const matched = rows.filter((row) => {
    if (ids && !ids.includes(row.id)) return false;
    if (keywords && !keywords.includes(row.keyword)) return false;
    if (statuses) return statuses.includes(row.status);
    return isRemediable(row);
  });
  if (opts.order === 'document') return [...matched].sort((a, b) => a.order - b.order);
  return orderFindings(matched);
}

export type PageMeta = {
  returned: number;
  omitted: number;
  next_offset: number | null;
};

/**
 * R21 continuation for a page that returned `returned` items from
 * `offset`. `returned` is what the caller actually kept, which can be
 * fewer than the requested limit when an output cap ends the page early;
 * `omitted` is what still matches after it. A page that returns nothing
 * is terminal — a reader that cannot make progress is sent no cursor to
 * loop on, and `omitted` still reports what it could not reach.
 */
export function pageMeta(offset: number, total: number, returned: number): PageMeta {
  const consumed = offset + returned;
  const omitted = Math.max(0, total - consumed);
  return { returned, omitted, next_offset: returned > 0 && omitted > 0 ? consumed : null };
}

export type FindingSelection =
  | { ok: true; query: NormalizedQuery; total: number; items: FindingRow[] }
  | { ok: false; error: FindingValidationError };

/**
 * Validate, filter, order, and page one request. The page holds at most
 * `limit` items; a caller under an output cap may keep fewer and report
 * the shortfall through `pageMeta`.
 */
export function selectFindings(rows: readonly FindingRow[], input: Record<string, unknown>): FindingSelection {
  const normalized = normalizeFindingQuery(input);
  if (!normalized.ok) return normalized;
  const { query } = normalized;
  const matched = matchFindings(rows, query);
  return {
    ok: true,
    query,
    total: matched.length,
    items: matched.slice(query.offset, query.offset + query.limit),
  };
}

/**
 * Shrink a prompt to `budget` characters by trimming only its `Fix:` line,
 * leaving a pointer to the untruncated text.
 *
 * The capped browser tools are the one surface that cannot always carry the
 * canonical prompt whole. What gets cut is chosen by what is recoverable:
 * the evidence block holds this run's finding and exists nowhere else in
 * the response, and `Goal:`/`Skill:` are both short and the means of
 * recovering everything else, so `Fix:` absorbs the pressure. The marker
 * makes the truncation visible instead of leaving a reader with prose that
 * simply stops.
 *
 * Returns the prompt unchanged when it already fits, and `null` when even a
 * fully-trimmed prompt would not, so the caller reports a cap failure
 * rather than emitting something misleading.
 */
export function fitPromptToBudget(prompt: string, budget: number, skillUrl: string): string | null {
  if (prompt.length <= budget) return prompt;
  const lines = prompt.split('\n');
  const fixAt = lines.findIndex((line) => line.startsWith('Fix: '));
  if (fixAt === -1) return null;
  const marker = ` … full fix at ${skillUrl}`;
  const others = lines.filter((_, i) => i !== fixAt).join('\n').length + lines.length - 1;
  const room = budget - others - marker.length - 'Fix: '.length;
  if (room < 40) return null;
  const body = lines[fixAt].slice('Fix: '.length);
  if (body.length <= room) return prompt;
  lines[fixAt] = `Fix: ${body.slice(0, room).trimEnd()}${marker}`;
  return lines.join('\n');
}
