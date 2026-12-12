// Whether a stored web scorecard was scored under the check registry anc.dev
// scores under now. Computed on every read from the prefix the scorecard
// records and the live registry, and never stored: a deploy that changes the
// registry marks every record scored before it, and a fresh audit clears the
// mark by recording the current prefix.

import type { NextStep } from '../../shared/audit-envelope';
import { MCP_SERVER_WEBSITE_PATH } from '../../shared/mcp-discovery';
import { readRegistryFingerprint } from './provenance';
import { loadWebAuditRegistry, registryFingerprintPrefix, type WebAuditRegistryEnv } from './registry';

export type RegistryCurrency = {
  /** The prefix the scorecard records, or null when it records none. */
  recorded: string | null;
  /** The prefix of the registry anc.dev scores under now. */
  current: string;
  /** True when `recorded` is not `current`; a scorecard that records no prefix counts. */
  outdated: boolean;
};

/** The served fields a web result envelope carries; `next_step` only when the scorecard is outdated and a re-run can start. */
type RegistryCurrencyFields = {
  registry_outdated: boolean;
  current_registry_fingerprint: string;
  next_step?: NextStep;
};

// The mcp-skill section that documents audit_website.
const AUDIT_WEBSITE_DOCS_FRAGMENT = '#audit-a-website';

/** The switches an `audit_website` re-run needs; with either off the tool answers from the cache. */
export interface RerunSwitchEnv {
  MCP_ENABLED?: string;
  WEB_AUDIT_ENABLED?: string;
}

export function registryCurrency(recordedValue: unknown, current: string): RegistryCurrency {
  const recorded = readRegistryFingerprint(recordedValue);
  return { recorded, current, outdated: recorded !== current };
}

/** The prefix of the registry anc.dev scores under now, or null when the registry cannot be read. */
export async function currentRegistryPrefix(env: WebAuditRegistryEnv): Promise<string | null> {
  try {
    return await registryFingerprintPrefix(await loadWebAuditRegistry(env));
  } catch {
    return null;
  }
}

/** A board row's flag: undefined when the current registry or the row's recorded prefix could not be read. */
export function rowRegistryOutdated(recorded: string | null | undefined, current: string | null): boolean | undefined {
  if (current === null || recorded === undefined) return undefined;
  return registryCurrency(recorded, current).outdated;
}

/** The re-run step for an outdated result: the `audit_website` call that re-audits `target`, headless-safe as written. */
function rerunStep(target: string, origin: string): NextStep {
  return {
    action: 'call_tool',
    command: `audit_website ${JSON.stringify({ url: target })}`,
    docs: `${origin}${MCP_SERVER_WEBSITE_PATH}${AUDIT_WEBSITE_DOCS_FRAGMENT}`,
  };
}

// A step pointing at a call that answers from the cache would hand the same
// step back on every call, so it is offered only when the call can audit.
export function registryCurrencyFields(
  currency: RegistryCurrency,
  target: string,
  origin: string,
  env: RerunSwitchEnv,
): RegistryCurrencyFields {
  const rerunnable = env.MCP_ENABLED === 'true' && env.WEB_AUDIT_ENABLED === 'true';
  return {
    registry_outdated: currency.outdated,
    current_registry_fingerprint: currency.current,
    ...(currency.outdated && rerunnable ? { next_step: rerunStep(target, origin) } : {}),
  };
}

/** `envelope` less its re-run step, for an answer that returned the stored scorecard in place of an audit. */
export function withoutRerunStep<T extends { next_step?: NextStep }>(envelope: T): Omit<T, 'next_step'> {
  const { next_step: _rerun, ...rest } = envelope;
  return rest;
}
