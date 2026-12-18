// POST /api/score: the one transact endpoint for both lanes. The lane is
// a server decision made from the target's shape, so the progress page,
// the smoke script, the operator hatch, and the error vocabulary stay
// single.
//
//   method + Content-Type ... a non-POST is 405; a non-JSON body is 415
//   parse .................... { target | input, turnstile_token?, site_type?,
//                                public_listing?, follow_declarations?,
//                                refresh? }; ?fromCache=false
//   classify ................. the shared classifier; a rejection is a 400
//   lane validation .......... cli: the worker validator
//                              web: the https origin + the SSRF gate, before
//                                   any cache read
//   unmetered tiers .......... cli: registry, then cache (skipped by refresh
//                                   and ?fromCache=false; a branch target
//                                   never serves from cache)
//                              web: cache (a fresh hit serves; a stale hit
//                                   or a listing change falls through); the
//                                   operator hatch is CLI-only; a request
//                                   that opts out of following declared
//                                   hosts skips this tier, the in-flight
//                                   read, the claim, and every write
//   in flight ................ the KV flag names the input's running job: a
//                              stream reader and a tokened JSON reader attach
//                              to it and receive its log, then its live
//                              tail; a tokenless JSON reader gets 202;
//                              ?fromCache=false bypasses it on the CLI lane
//   tokenless ................ 403 turnstile_failed, no budget spent
//   admitTransact ............ kill switch, client identity, siteverify,
//                              session, limiters
//   claim .................... the input's AuditJob; a run already running
//                              there, which the KV read missed, is attached
//                              to rather than started twice
//   run ...................... Accept x-ndjson streams the event union;
//                              otherwise the terminal envelope or the error
//                              object as one JSON body. The CLI lane relays
//                              the Durable Object's phase lines, writes a
//                              heartbeat after 10 s of silence, bounds the
//                              Durable Object read with the relay deadline
//                              (a `timeout` error past it), and records a
//                              client that goes away as `client_gone` while
//                              the run completes behind it. The CLI lane's
//                              `score.tier` line and analytics row are
//                              emitted once the terminal line is known. A
//                              throw from a lane core is the terminal error
//                              line, never an escaped exception. Every line
//                              but a heartbeat is appended to the job, so an
//                              attached reader sees the run the initiator
//                              sees, and a stream that ends without a
//                              terminal line gets a typed error line.
//
// The body names its subject with `target`; the JSON responses are the
// shared envelope and nothing beside it.

import type { AuditEnvelope } from '../../shared/audit-envelope';
import {
  type AuditErrorObject,
  type AuditEvent,
  auditError,
  auditErrorFor,
  CTA_RETRY,
  isTerminalEvent,
} from '../../shared/audit-events';
import {
  API_SCORE_PATH,
  type ClassifiedTarget,
  classifyTarget,
  type Lane,
  targetOfSpec,
} from '../../shared/audit-routes';
import { ndjsonLineWriter } from '../../shared/ndjson';
import { wantsEventStream } from '../accept';
import { sha256Hex } from '../audit-web/cache';
import {
  meterWebAuditFlip,
  patchWebListing,
  prepareWebTarget,
  readStandingListing,
  readWebTier,
  runWebAuditStream,
  type WebCoreEnv,
  webEnvelope,
} from '../audit-web/core';
import { flushHitMinPurge, runWithHitMinPurge } from '../audit-web/hit-min-purge';
import { localTargetRefusal, refusalForUrl } from '../audit-web/local-target';
import type { WebSiteType } from '../audit-web/registry';
import { isCurated } from '../audit-web/seed';
import { resolveWebTarget, type WebResolution } from '../audit-web/web-target';
import { hmacClientIp } from '../client-key';
import { CliCacheUnavailableError } from '../score/cache';
import {
  branchResultTarget,
  type CliCoreEnv,
  type CliIndexes,
  type CliTier,
  type CliValidated,
  isBranchScoped,
  loadCliIndexes,
  readCliTier,
  runCliAudit,
  terminalEventOf,
  validateCliInput,
} from '../score/core';
import { CTA, type ScoreError, toAuditError } from '../score/response-shape';
import {
  applySpecTelemetry,
  buildScoreEventFields,
  emitScoreTier,
  newScoreTierTelemetry,
  recordScoreEvent,
  type ScoreTelemetryEnv,
  type ScoreTierTelemetry,
} from '../score/telemetry';
import { AUDITOR_URL, SITE_SPEC_VERSION, SPEC_VERSION } from '../spec-version.gen';
import { classifyClient } from '../telemetry/client-class';
import { emitLog } from '../telemetry/log';
import { countCachedAnswer, type TallyEnv } from '../telemetry/view-tally';
import { type Admission, type AdmitDeps, type AdmitEnv, admitTransact, clientIpKey } from './admit';
import { formSurface } from './form-surface';
import {
  attachJob,
  claimJob,
  type InFlight,
  type InFlightEnv,
  InFlightFlags,
  type JobWriter,
  RELAY_DEADLINE_SECONDS,
  readInFlight,
} from './inflight';
import { queueAuditNotice } from './notice';

export type AuditApiEnv = AdmitEnv & CliCoreEnv & WebCoreEnv & InFlightEnv & TallyEnv & Partial<ScoreTelemetryEnv>;

export type AuditApiDeps = AdmitDeps & {
  /** Injected probe fetch for the website engine in tests. */
  probeFetch?: typeof fetch;
  /** The silence a stream tolerates before a heartbeat line; 10 s in production. */
  heartbeatMs?: number;
  /** The relay deadline over the Durable Object read; `RELAY_DEADLINE_SECONDS` in production. */
  relayDeadlineMs?: number;
};

export function isAuditApiPath(pathname: string): boolean {
  return pathname === API_SCORE_PATH;
}

// The abort reason the relay uses for its own deadline, so the consumer
// can tell it from any other rejection.
const RELAY_DEADLINE = Symbol('relay_deadline');

const CTA_INPUT = 'Enter a website, a CLI tool, or a GitHub repository.';
// A real tool the registry does not list lands here too, so the way forward is
// an install command or repository rather than its name again.
const CTA_UNRECOGNIZED = "Enter a website, or paste a CLI tool's install command or GitHub repository.";
// Kept equal by hand to the result route's Retry-After and the MCP tools'
// "Retry ... in 30 seconds" for an unreadable record; no constant ties them.
const CACHE_UNAVAILABLE_RETRY_AFTER_SECONDS = 30;

type ParsedBody = {
  target: string;
  token: string | null;
  siteType: WebSiteType | null;
  publicListing: boolean | undefined;
  followDeclarations: boolean;
  refresh: boolean;
};

type ParseFailure = { status: number } & AuditErrorObject;

function jsonHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    ...extra,
  };
}

function errorResponse(status: number, error: AuditErrorObject, extra: Record<string, string> = {}): Response {
  const headers = jsonHeaders(extra);
  if (error.error.retry_after !== undefined) headers['retry-after'] = String(error.error.retry_after);
  return new Response(JSON.stringify({ ...error, spec_version: SPEC_VERSION, auditor_url: AUDITOR_URL }), {
    status,
    headers,
  });
}

async function parseBody(request: Request): Promise<ParsedBody | ParseFailure> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!/^application\/json\b/i.test(contentType)) {
    return {
      status: 415,
      ...auditErrorFor('invalid_body', { cta: 'Send a JSON body with Content-Type: application/json.' }),
    };
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { status: 400, ...auditErrorFor('invalid_body', { cta: CTA_INPUT }) };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { status: 400, ...auditErrorFor('invalid_body', { cta: CTA_INPUT }) };
  }
  const body = raw as Record<string, unknown>;
  const target = typeof body.target === 'string' ? body.target : null;
  if (target === null) return { status: 400, ...auditErrorFor('target_empty', { cta: CTA_INPUT }) };
  if (body.site_type !== undefined && body.site_type !== 'content' && body.site_type !== 'api') {
    return { status: 400, ...auditErrorFor('invalid_site_type', { cta: 'Use "content" or "api".' }) };
  }
  if (body.public_listing !== undefined && typeof body.public_listing !== 'boolean') {
    return { status: 400, ...auditErrorFor('invalid_public_listing', { cta: 'Send true or false.' }) };
  }
  if (body.follow_declarations !== undefined && typeof body.follow_declarations !== 'boolean') {
    return { status: 400, ...auditErrorFor('invalid_follow_declarations', { cta: 'Send true or false.' }) };
  }
  return {
    target,
    token: typeof body.turnstile_token === 'string' && body.turnstile_token ? body.turnstile_token : null,
    siteType: (body.site_type as WebSiteType | undefined) ?? null,
    publicListing: body.public_listing as boolean | undefined,
    followDeclarations: body.follow_declarations !== false,
    refresh: body.refresh === true,
  };
}

// ---------------------------------------------------------------------------
// Telemetry: one audit.request row per call, and for the CLI lane one
// score.tier line with one analytics row. A streamed run's rows are owned
// by the relay, which emits them once the terminal line is known; a client
// that goes away gets its request row at that moment.
// ---------------------------------------------------------------------------

type RequestRow = {
  lane: Lane | null;
  tier: string;
  outcome: string;
  status: number;
  refresh: boolean;
  stream: boolean;
  target: string | null;
  /** Server-side reason behind a denial or a swallowed throw. */
  detail?: string;
  /** Set by the relay when it takes over emission for a stream. */
  deferred: boolean;
  /** The CLI lane's tier accumulator; absent on the website lane. */
  cli?: ScoreTierTelemetry;
  emitted: boolean;
  cliEmitted: boolean;
};

function newRequestRow(): RequestRow {
  return {
    lane: null,
    tier: 'unset',
    outcome: 'unset',
    status: 500,
    refresh: false,
    stream: false,
    target: null,
    deferred: false,
    emitted: false,
    cliEmitted: false,
  };
}

function emitRequestRow(row: RequestRow, startedMs: number): void {
  if (row.emitted) return;
  row.emitted = true;
  emitLog(
    { scope: 'audit.request' },
    {
      lane: row.lane,
      tier: row.tier,
      outcome: row.outcome,
      status: row.status,
      refresh: row.refresh,
      stream: row.stream,
      target: row.target,
      duration_ms: Date.now() - startedMs,
      ...(row.detail !== undefined ? { detail: row.detail } : {}),
    },
  );
}

function emitCliTerminal(env: AuditApiEnv, row: RequestRow, startedMs: number): void {
  if (!row.cli || row.cliEmitted) return;
  row.cliEmitted = true;
  emitScoreTier(row.cli);
  if (env.SCORE_TELEMETRY) {
    recordScoreEvent(env as ScoreTelemetryEnv, buildScoreEventFields(row.cli, Date.now() - startedMs, row.status));
  }
}

// A registry or cache answer starts no run and sends no notice; the daily
// digest reports how many there were.
function countStoredAnswer(env: AuditApiEnv, ctx: ExecutionContext, row: RequestRow, request: Request): void {
  const stored = row.tier === 'registry' || row.tier === 'cache';
  const served = row.outcome === 'hit' || row.outcome === 'hit_disabled';
  if (row.lane && stored && served) countCachedAnswer(env, ctx, row.lane, formSurface(request));
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleAuditApi(
  request: Request,
  env: AuditApiEnv,
  ctx: ExecutionContext,
  deps: AuditApiDeps = {},
): Promise<Response> {
  const started = Date.now();
  const row = newRequestRow();
  try {
    const response = await handle(request, env, ctx, deps, row, started);
    row.status = response.status;
    countStoredAnswer(env, ctx, row, request);
    return response;
  } finally {
    if (!row.deferred) {
      emitRequestRow(row, started);
      emitCliTerminal(env, row, started);
    }
  }
}

async function handle(
  request: Request,
  env: AuditApiEnv,
  ctx: ExecutionContext,
  deps: AuditApiDeps,
  row: RequestRow,
  started: number,
): Promise<Response> {
  if (request.method.toUpperCase() !== 'POST') {
    row.outcome = 'method';
    return new Response('method not allowed\n', {
      status: 405,
      headers: { Allow: 'POST', 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const parsed = await parseBody(request);
  if ('status' in parsed) {
    row.outcome = `error_${parsed.error.code}`;
    return errorResponse(parsed.status, { error: parsed.error });
  }
  row.refresh = parsed.refresh;
  row.stream = wantsEventStream(request);

  const classified = classifyTarget(parsed.target);
  if (!classified.ok) {
    row.outcome = `error_${classified.reason}`;
    const local =
      classified.reason === 'invalid_target' ? refusalForUrl(parsed.target, new URL(request.url).origin) : null;
    return errorResponse(400, local ?? auditError(classified.reason, classified.message, { cta: CTA_INPUT }));
  }
  row.lane = classified.lane;
  row.target = classified.target;
  const origin = new URL(request.url).origin;
  const skipCache = new URL(request.url).searchParams.get('fromCache') === 'false';
  const common = {
    request,
    env,
    ctx,
    deps,
    row,
    origin,
    parsed,
    skipCache,
    started,
    abort: new AbortController(),
    admitted: false,
  };
  return classified.lane === 'web' ? handleWeb(common, classified) : handleCli(common, classified);
}

type Common = {
  request: Request;
  env: AuditApiEnv;
  ctx: ExecutionContext;
  deps: AuditApiDeps;
  row: RequestRow;
  origin: string;
  parsed: ParsedBody;
  skipCache: boolean;
  started: number;
  /** Aborted by the relay at its deadline; the CLI core's Durable Object read observes it. */
  abort: AbortController;
  /** Set once admitTransact passes, so an attach after a lost claim spends no second limiter call. */
  admitted: boolean;
};

function inProgressResponse(flag: InFlight, cookie: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ in_progress: true, started_at: flag.started_at }), {
    status: 202,
    headers: jsonHeaders(cookie),
  });
}

function cookieHeader(admission: Extract<Admission, { ok: true }>): Record<string, string> {
  return admission.setCookie ? { 'set-cookie': admission.setCookie } : {};
}

function tokenlessResponse(): Response {
  return errorResponse(403, auditErrorFor('turnstile_failed', { cta: 'Start the audit from the page.' }));
}

function admissionResponse(admission: Extract<Admission, { ok: false }>, row: RequestRow): Response {
  row.outcome = `error_${admission.error.code}`;
  if (admission.detail !== undefined) row.detail = admission.detail;
  return errorResponse(
    admission.status,
    { error: admission.error },
    admission.setCookie ? { 'set-cookie': admission.setCookie } : {},
  );
}

// Attach this request to a running job's stream. With no job to attach, or
// a reader that may not hold a stream open, the answer is the 202 that says
// a run is in flight, never a second run.
async function attach(
  common: Common,
  lane: Lane,
  input: string,
  flag: InFlight,
  cookie: Record<string, string> = {},
): Promise<Response> {
  const { env, row } = common;
  row.tier = 'inflight';
  const events =
    flag.job && (await mayAttach(common, lane)) ? await attachJob(env, flag.job, common.abort.signal) : null;
  if (!events) {
    row.outcome = 'in_progress';
    return inProgressResponse(flag, cookie);
  }
  row.outcome = 'attach';
  countCachedAnswer(env, common.ctx, lane, formSurface(common.request));
  return relay(common, { lane, target: input, events, flags: null, job: null }, cookie);
}

// An attach holds a stream open for up to the relay deadline, so a reader
// that has not passed admission passes the lane's per-IP burst limiter
// first; it spends no Turnstile check and no audit budget. A tokenless
// JSON reader never attaches: it polls the 202.
async function mayAttach(common: Common, lane: Lane): Promise<boolean> {
  if (common.admitted) return true;
  if (!common.row.stream && !common.parsed.token) return false;
  const ip = clientIpKey(common.request.headers.get('cf-connecting-ip'));
  const limiter = lane === 'cli' ? common.env.SCORE_LIMITER_IP : common.env.WEB_AUDIT_LIMITER_IP;
  if (!ip || !limiter) return false;
  try {
    return (await limiter.limit({ key: await hmacClientIp(common.env, ip) })).success;
  } catch {
    return false;
  }
}

async function admit(common: Common, lane: Lane, target: string): Promise<Admission> {
  return admitTransact({
    lane,
    request: common.request,
    token: common.parsed.token,
    target,
    env: common.env,
    deps: common.deps,
  });
}

// ---------------------------------------------------------------------------
// Website lane
// ---------------------------------------------------------------------------

async function handleWeb(
  common: Common,
  classified: Extract<ClassifiedTarget, { ok: true; lane: 'web' }>,
): Promise<Response> {
  const { env, row, parsed, origin } = common;
  const prepared = prepareWebTarget(classified.target);
  if (!prepared.ok) {
    row.outcome = 'error_invalid_target';
    return errorResponse(
      400,
      localTargetRefusal(prepared, origin) ??
        auditErrorFor('invalid_target', { cta: CTA_INPUT, details: prepared.reason }),
    );
  }
  const resolution = await resolveWebTarget(env, prepared.target, 'tolerant');
  const { target } = resolution;
  if (!parsed.followDeclarations) return handleTransientWeb(common, classified.target, resolution);
  const tier = await readWebTier(env, target, parsed.publicListing, resolution.stored);

  if (tier.kind === 'serve') {
    row.tier = 'cache';
    row.outcome = 'hit';
    return jsonEnvelope(await webEnvelope(env, { tier: 'cache', host: target.host, record: tier.cached, origin }));
  }

  // An explicit listing choice is its own request: attaching would answer it
  // with a run that carries someone else's listing decision, and the opt-in
  // the caller asked for would never be written.
  const inFlight = parsed.publicListing === undefined ? await readInFlight(env, 'web', target.host) : null;
  if (inFlight) {
    return attach(common, 'web', classified.target, inFlight);
  }
  if (!parsed.token) {
    row.outcome = 'tokenless';
    return tokenlessResponse();
  }

  const admission = await admit(common, 'web', target.host);
  if (!admission.ok) {
    // A stale record is still data when the lane is off.
    if (admission.error.code === 'web_audit_disabled' && tier.cached) {
      row.tier = 'cache';
      row.outcome = 'hit_disabled';
      return jsonEnvelope(await webEnvelope(env, { tier: 'cache', host: target.host, record: tier.cached, origin }));
    }
    return admissionResponse(admission, row);
  }
  const cookie = cookieHeader(admission);
  common.admitted = true;

  if (tier.kind === 'patch') {
    const outcome = await patchWebListing(env, target, tier.write.value);
    if (!outcome.ok) {
      row.outcome = `error_${outcome.reason}`;
      const status = outcome.reason === 'flip_rate_limited' ? 429 : 500;
      return errorResponse(
        status,
        auditErrorFor(outcome.reason, { cta: CTA_RETRY, retry_after: status === 429 ? 3600 : undefined }),
        cookie,
      );
    }
    await flushHitMinPurge().catch(() => {});
    row.tier = 'cache';
    row.outcome = 'patched';
    return jsonEnvelope(
      await webEnvelope(env, { tier: 'cache', host: target.host, record: outcome.cached, origin }),
      cookie,
    );
  }

  if (!(await meterWebAuditFlip(env, target, tier.write))) {
    row.outcome = 'error_flip_rate_limited';
    return errorResponse(429, auditErrorFor('flip_rate_limited', { cta: CTA_RETRY, retry_after: 3600 }), cookie);
  }
  const listing = tier.listing;

  const startedAt = new Date().toISOString();
  const job = await claimJob(env, 'web', target.host, startedAt);
  if (job.kind === 'running' && parsed.publicListing === undefined) {
    return attach(common, 'web', classified.target, { started_at: job.started_at, job: job.name }, cookie);
  }
  row.tier = 'live';
  const writer = job.kind === 'claimed' ? job.writer : null;
  const flags = new InFlightFlags(env, 'web', startedAt, writer?.name ?? null, job.kind !== 'running');
  await flags.mark(classified.target, target.host);
  const events = runWebAuditStream({
    env,
    target,
    requested: resolution.requested,
    siteType: parsed.siteType,
    listing,
    explicitListing: parsed.publicListing,
    followDeclarations: true,
    origin,
    probeFetch: common.deps.probeFetch,
    surface: 'stream',
  });
  return relay(common, { lane: 'web', target: classified.target, events, flags, job: writer }, cookie);
}

// A run that does not follow declared hosts is never saved, so it stands
// outside single-flight both ways: it is never answered from a stored
// followed scorecard, it neither joins a run in flight nor marks one a
// followed request could join, and with audits disabled it gets the
// disabled error rather than the stored result. It writes nothing, so it may
// not change the listing either; it carries the stored choice.
async function handleTransientWeb(common: Common, input: string, resolution: WebResolution): Promise<Response> {
  const { env, row, parsed, origin } = common;
  const { target } = resolution;
  const listing = await readStandingListing(env, target, resolution.stored);
  const asksToChange = parsed.publicListing !== undefined && parsed.publicListing !== listing;
  // A curated site is always listed, so no choice about it asks for a change.
  if (asksToChange && !(await isCurated(env, target.host))) {
    row.outcome = 'error_listing_requires_follow';
    return errorResponse(
      400,
      auditErrorFor('listing_requires_follow', { cta: 'Omit public_listing, or keep follow_declarations on.' }),
    );
  }
  if (!parsed.token) {
    row.outcome = 'tokenless';
    return tokenlessResponse();
  }
  const admission = await admit(common, 'web', target.host);
  if (!admission.ok) return admissionResponse(admission, row);
  const cookie = cookieHeader(admission);
  common.admitted = true;
  row.tier = 'live';
  // The run's flags own no keys: no reader can find it, and it clears none.
  const flags = new InFlightFlags(env, 'web', new Date().toISOString(), null, false);
  const events = runWebAuditStream({
    env,
    target,
    requested: resolution.requested,
    siteType: parsed.siteType,
    listing,
    followDeclarations: false,
    origin,
    probeFetch: common.deps.probeFetch,
    surface: 'stream',
  });
  return relay(common, { lane: 'web', target: input, events, flags, job: null }, cookie);
}

// ---------------------------------------------------------------------------
// CLI lane
// ---------------------------------------------------------------------------

async function handleCli(
  common: Common,
  classified: Extract<ClassifiedTarget, { ok: true; lane: 'cli' }>,
): Promise<Response> {
  const { env, row, parsed, origin } = common;
  const indexes = await loadCliIndexes(env);
  const validated = validateCliInput(classified.target, indexes);
  const cli = newScoreTierTelemetry();
  row.cli = cli;
  cli.input_kind = validated.kind;
  if (validated.kind === 'unknown') {
    row.outcome = `error_${validated.error}`;
    cli.tier = row.outcome;
    return errorResponse(400, toAuditError(validationError(validated.error, classified.target)));
  }
  const branch = isBranchScoped(validated);
  // A refresh and the operator hatch both skip the cache tier; the registry
  // is always consulted, so a curated tool never runs the sandbox.
  const skipCache = common.skipCache || parsed.refresh;
  cli.cache_pre_attempted = !branch && !skipCache;
  let tier: CliTier;
  try {
    tier = await readCliTier(env, validated, indexes, { origin, skipCache });
  } catch (err) {
    if (!(err instanceof CliCacheUnavailableError)) throw err;
    // A stored record that could not be read is answered as unreadable, never
    // as a miss: a miss would go on to a metered audit of a tool already stored.
    row.outcome = 'error_cache_unavailable';
    cli.tier = row.outcome;
    return errorResponse(
      statusForCode('cache_unavailable'),
      auditErrorFor('cache_unavailable', { cta: CTA_RETRY, retry_after: CACHE_UNAVAILABLE_RETRY_AFTER_SECONDS }),
    );
  }

  if (tier.kind === 'registry') {
    row.tier = 'registry';
    row.outcome = 'hit';
    cli.tier = 'curated';
    cli.binary = tier.entry.binary ?? null;
    cli.freshness = 'registry-hit';
    cli.resolved_step = 'registry';
    return jsonEnvelope(tier.envelope);
  }
  if (tier.kind === 'cache') {
    row.tier = 'cache';
    row.outcome = 'hit';
    cli.tier = 'cache_pre';
    cli.cache_pre_hit = true;
    cli.binary = tier.binary;
    cli.freshness = 'cache-hit';
    return jsonEnvelope(tier.envelope);
  }

  // The operator hatch bypasses the flag; a refresh attaches like any transact.
  const inFlight = common.skipCache ? null : await readInFlight(env, 'cli', classified.target);
  if (inFlight) {
    cli.tier = 'inflight';
    return attach(common, 'cli', classified.target, inFlight);
  }
  if (!parsed.token) {
    row.outcome = 'tokenless';
    cli.tier = 'error_turnstile_failed';
    return tokenlessResponse();
  }

  const admission = await admit(common, 'cli', classified.target);
  if (!admission.ok) {
    cli.tier = `error_${admission.error.code}`;
    return admissionResponse(admission, row);
  }
  const cookie = cookieHeader(admission);
  common.admitted = true;

  const startedAt = new Date().toISOString();
  const job = await claimJob(env, 'cli', classified.target, startedAt);
  // The operator hatch runs even while a run holds the job; its lines then
  // reach no attached reader.
  if (job.kind === 'running' && !common.skipCache) {
    cli.tier = 'inflight';
    return attach(common, 'cli', classified.target, { started_at: job.started_at, job: job.name }, cookie);
  }
  row.tier = 'live';
  const writer = job.kind === 'claimed' ? job.writer : null;
  const flags = new InFlightFlags(env, 'cli', startedAt, writer?.name ?? null, job.kind !== 'running');
  const branchTarget = branchResultTarget(validated);
  await flags.mark(classified.target, ...(branchTarget ? [branchTarget] : []));
  const events = runCliStream({
    common,
    validated,
    indexes,
    flags,
    skipCache: common.skipCache || parsed.refresh,
    cli,
    signal: common.abort.signal,
  });
  return relay(common, { lane: 'cli', target: classified.target, events, flags, job: writer }, cookie);
}

// Phase lines arrive through a callback while the run is awaited; the
// queue turns them into yields so the relay forwards them as they land.
class AsyncQueue<T> {
  private items: T[] = [];
  private closed = false;
  private wake: (() => void) | null = null;

  push(item: T): void {
    this.items.push(item);
    this.wake?.();
  }

  close(): void {
    this.closed = true;
    this.wake?.();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<T> {
    while (true) {
      if (this.items.length > 0) {
        yield this.items.shift() as T;
        continue;
      }
      if (this.closed) return;
      await new Promise<void>((resolve) => {
        this.wake = () => {
          this.wake = null;
          resolve();
        };
      });
    }
  }
}

async function* runCliStream(input: {
  common: Common;
  validated: CliValidated;
  indexes: CliIndexes;
  flags: InFlightFlags;
  skipCache: boolean;
  cli: ScoreTierTelemetry;
  signal: AbortSignal;
}): AsyncGenerator<AuditEvent> {
  const { common, validated, indexes, cli } = input;
  yield { type: 'phase', phase: 'resolving', at: new Date().toISOString() };
  const phases = new AsyncQueue<AuditEvent>();
  const pending = runCliAudit({
    env: common.env,
    validated,
    indexes,
    inputHash: await sha256Hex(common.parsed.target),
    origin: common.origin,
    skipCachePost: input.skipCache,
    // The result-keyed twin, marked as soon as the binary is known (a
    // git-clone target was already marked at accepted).
    onResolved: async (spec) => {
      // Attribution lands as soon as the spec is known, so a run that ends
      // by throw still names its tool; the resolved step follows the outcome.
      applySpecTelemetry(cli, spec, null, input.skipCache);
      if (spec.pm !== 'git-clone') await input.flags.mark(targetOfSpec(spec));
    },
    onPhase: (line) => phases.push({ type: 'phase', phase: line.phase, at: line.at }),
    signal: input.signal,
  }).finally(() => phases.close());
  // The rejection is observed below, after the phases drain.
  pending.catch(() => {});
  for await (const event of phases) yield event;
  const outcome = await pending;
  applySpecTelemetry(cli, outcome.spec, outcome.resolvedStep, input.skipCache);
  if (outcome.kind === 'bounce') {
    common.row.tier = outcome.tier;
    cli.tier = outcome.tier;
    yield terminalEventOf(outcome);
    return;
  }
  common.row.tier = outcome.kind;
  if (outcome.kind === 'cache') {
    cli.tier = 'cache_post';
    cli.cache_post_hit = true;
    cli.freshness = 'cache-hit';
  } else {
    cli.tier = 'live';
    cli.freshness = 'live';
    cli.install_ms = outcome.installMs;
    cli.anc_audit_ms = outcome.ancAuditMs;
  }
  yield terminalEventOf(outcome);
}

// ---------------------------------------------------------------------------
// Relay: one JSON body, or a line-framed stream with a heartbeat after 10 s
// of silence. The relay deadline bounds the Durable Object read through
// the request's abort controller. The terminal telemetry, the request row,
// and the flag cleanup run from the consumer inside ctx.waitUntil; a client
// that goes away gets its request row at once and the consumer drains the
// run behind it, so the flags clear and the terminal telemetry carries the
// real tier whenever the platform lets the task finish.
// ---------------------------------------------------------------------------

const HEARTBEAT_MS = 10_000;

type RelayRun = {
  lane: Lane;
  target: string;
  events: AsyncGenerator<AuditEvent>;
  /** A run this request started; null on an attached stream, whose log already holds the initiator's accepted line. */
  flags: InFlightFlags | null;
  /** The job every line but a heartbeat is appended to. */
  job: JobWriter | null;
};

// Drain a lane core. Every run ends on a typed terminal line: the relay's
// own deadline is the one throw that reads as a timeout, and any other
// throw, or a stream that ends without a terminal line, becomes the
// incomplete_response_contract error. The JSON path therefore answers the
// shared error object instead of an escaped exception.
async function consume(
  events: AsyncGenerator<AuditEvent>,
  row: RequestRow,
  forward: (event: AuditEvent) => Promise<void>,
  signal: AbortSignal,
): Promise<AuditEvent> {
  let terminal: AuditEvent | null = null;
  try {
    for await (const event of events) {
      terminal = event;
      await forward(event);
    }
  } catch (err) {
    if (signal.aborted && signal.reason === RELAY_DEADLINE) {
      row.detail = 'relay_deadline';
      return closeWith(row, forward, {
        type: 'error',
        ...auditErrorFor('timeout', { cta: CTA_RETRY, details: 'The relay deadline passed before the run answered.' }),
      });
    }
    row.detail = err instanceof Error ? err.message : String(err);
    terminal = null;
  }
  if (terminal && isTerminalEvent(terminal)) return terminal;
  return closeWith(row, forward, {
    type: 'error',
    ...auditErrorFor('incomplete_response_contract', { cta: CTA_RETRY }),
  });
}

async function closeWith(
  row: RequestRow,
  forward: (event: AuditEvent) => Promise<void>,
  terminal: Extract<AuditEvent, { type: 'error' }>,
): Promise<AuditEvent> {
  if (row.cli && row.cli.tier === 'unset') row.cli.tier = `error_${terminal.error.code}`;
  await forward(terminal);
  return terminal;
}

// An attached stream relays another request's run, which sends its own notice.
function noticeRun(common: Common, run: RelayRun, terminal: AuditEvent): void {
  if (!run.flags || !isTerminalEvent(terminal)) return;
  const { env, ctx, request } = common;
  queueAuditNotice(
    env,
    {
      client: { derived: classifyClient(request.headers), declared: null },
      waitUntil: (task) => ctx.waitUntil(task),
    },
    { lane: run.lane, surface: formSurface(request), target: run.target, terminal },
  );
}

async function relay(common: Common, run: RelayRun, cookie: Record<string, string>): Promise<Response> {
  const { ctx, row, env, request, abort } = common;
  const { events, flags, job } = run;
  const accepted: AuditEvent | null = flags
    ? { type: 'accepted', lane: run.lane, target: run.target, started_at: flags.startedAt }
    : null;
  if (accepted) job?.append(accepted);
  // The website engine bounds itself; the Durable Object read and an
  // attached stream are what the relay deadline bounds.
  const deadline =
    run.lane === 'cli' || !flags
      ? setTimeout(() => abort.abort(RELAY_DEADLINE), common.deps.relayDeadlineMs ?? RELAY_DEADLINE_SECONDS * 1000)
      : null;
  const clearDeadline = () => {
    if (deadline) clearTimeout(deadline);
  };
  if (!row.stream) {
    let terminal: AuditEvent | null = null;
    await runWithHitMinPurge(ctx, async () => {
      try {
        terminal = await consume(events, row, async (event) => job?.append(event), abort.signal);
        noticeRun(common, run, terminal);
      } finally {
        clearDeadline();
        await job?.settled();
        await flags?.clear();
        await flushHitMinPurge().catch(() => {});
      }
    });
    return terminalResponse(terminal, row, cookie);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const write = ndjsonLineWriter(writer);
  const heartbeatMs = common.deps.heartbeatMs ?? HEARTBEAT_MS;
  // Every write happens inside the background task: a write on a
  // TransformStream settles only once the reader consumes it, so a write
  // awaited before the Response is returned never settles.
  row.deferred = true;
  ctx.waitUntil(
    runWithHitMinPurge(ctx, async () => {
      let terminal: AuditEvent | null = null;
      let clientGone = false;
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      const stopHeartbeat = () => {
        if (heartbeat) clearInterval(heartbeat);
        heartbeat = null;
      };
      // Silence is measured from the last line written.
      const armHeartbeat = () => {
        stopHeartbeat();
        if (clientGone) return;
        heartbeat = setInterval(() => void write({ type: 'heartbeat', at: new Date().toISOString() }), heartbeatMs);
      };
      const onClientGone = () => {
        if (clientGone) return;
        clientGone = true;
        stopHeartbeat();
        // An attached relay has no run of its own to finish, so draining the
        // job's stream after its reader leaves holds a subscriber for nothing.
        if (!flags) abort.abort(new Error('client_gone'));
        void writer.abort().catch(() => {});
        row.outcome = 'client_gone';
        row.status = 200;
        emitRequestRow(row, common.started);
      };
      if (request.signal.aborted) onClientGone();
      else request.signal.addEventListener('abort', onClientGone, { once: true });
      try {
        if (accepted) await write(accepted);
        armHeartbeat();
        terminal = await consume(
          events,
          row,
          async (event) => {
            job?.append(event);
            // No heartbeat may land after the terminal line.
            if (isTerminalEvent(event)) stopHeartbeat();
            if (clientGone) return;
            await write(event);
            if (!isTerminalEvent(event)) armHeartbeat();
          },
          abort.signal,
        );
      } finally {
        clearDeadline();
        stopHeartbeat();
        request.signal.removeEventListener('abort', onClientGone);
        if (!clientGone) {
          row.outcome = terminal ? outcomeOf(terminal) : 'incomplete_response_contract';
          row.status = 200;
        }
        await job?.settled();
        await flags?.clear();
        await flushHitMinPurge().catch(() => {});
        await writer.close().catch(() => {});
        emitRequestRow(row, common.started);
        emitCliTerminal(env, row, common.started);
        if (terminal) noticeRun(common, run, terminal);
      }
    }),
  );
  return new Response(readable, {
    status: 200,
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      ...cookie,
    },
  });
}

function outcomeOf(terminal: AuditEvent): string {
  if (terminal.type === 'complete') return 'complete';
  if (terminal.type === 'bounce' || terminal.type === 'error') return `error_${terminal.error.code}`;
  if (terminal.type === 'incomplete') return 'incomplete';
  return 'incomplete_response_contract';
}

function terminalResponse(terminal: AuditEvent | null, row: RequestRow, cookie: Record<string, string>): Response {
  if (!terminal) {
    row.outcome = 'incomplete_response_contract';
    return errorResponse(500, auditErrorFor('incomplete_response_contract', { cta: CTA_RETRY }), cookie);
  }
  row.outcome = outcomeOf(terminal);
  if (terminal.type === 'complete') {
    const { type: _type, ...envelope } = terminal;
    return jsonEnvelope(envelope, cookie);
  }
  if (terminal.type === 'bounce' || terminal.type === 'error') {
    return errorResponse(statusForCode(terminal.error.code), { error: terminal.error }, cookie);
  }
  if (terminal.type === 'incomplete') {
    return new Response(JSON.stringify({ incomplete: true, scorecard: terminal.scorecard }), {
      status: 200,
      headers: jsonHeaders(cookie),
    });
  }
  row.outcome = 'incomplete_response_contract';
  return errorResponse(500, auditErrorFor('incomplete_response_contract', { cta: CTA_RETRY }), cookie);
}

function statusForCode(code: string): number {
  switch (code) {
    case 'rate_limited':
    case 'flip_rate_limited':
      return 429;
    case 'turnstile_failed':
      return 403;
    case 'turnstile_unavailable':
    case 'scoring_disabled':
    case 'web_audit_disabled':
    case 'sandbox_unavailable':
    case 'sandbox_busy':
    case 'cache_unavailable':
      return 503;
    case 'chain_no_resolve':
    case 'github_repo_not_accessible':
      return 404;
    case 'install_unsupported':
    case 'chain_resolved_install_failed':
    case 'chain_resolved_no_binary_produced':
    case 'discovery_redirect_loop':
    case 'unreachable':
      return 502;
    case 'timeout':
      return 504;
    case 'incomplete_response_contract':
    case 'service_misconfigured':
    case 'patch_failed':
      return 500;
    default:
      return 400;
  }
}

/** The envelope as every JSON surface serves it, with the site version triad beside it. */
export function envelopeJsonBody(envelope: AuditEnvelope): Record<string, unknown> {
  return {
    ...envelope,
    site_spec_version: SITE_SPEC_VERSION,
    auditor_url: AUDITOR_URL,
    ...(envelope.anc_version ? { anc_version: envelope.anc_version } : {}),
  };
}

function jsonEnvelope(envelope: AuditEnvelope, cookie: Record<string, string> = {}): Response {
  const body = envelopeJsonBody(envelope);
  return new Response(JSON.stringify(body), { status: 200, headers: jsonHeaders(cookie) });
}

function validationError(code: string, raw: string): ScoreError {
  switch (code) {
    case 'invalid_url':
      return { code: 'invalid_url', details: raw.slice(0, 200), cta_text: CTA_UNRECOGNIZED };
    case 'non_https_url':
      return { code: 'non_https_url', cta_text: 'Use https://; http:// is not allowed.' };
    case 'non_github_host':
      return { code: 'non_github_host', cta_text: 'Only public GitHub repos are scored.' };
    case 'invalid_url_path':
      return {
        code: 'invalid_url_path',
        cta_text: 'Paste the repo root URL (e.g. https://github.com/owner/repo), not a branch or release link.',
      };
    case 'unparseable_install_command':
      return { code: 'unparseable_install_command', details: raw.slice(0, 200), cta_text: CTA.installAnc };
    default:
      return { code: 'unrecognized_input', cta_text: CTA_UNRECOGNIZED };
  }
}
