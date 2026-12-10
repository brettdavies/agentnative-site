// What every module of the monitor shares: the constants, the outside world a
// run is handed, and the error envelope, whose reasons and actions are closed
// sets documented in docs/runbooks/search-presence-monitor.md.

export const ORIGIN = 'https://anc.dev';
export const USER_AGENT = 'anc-search-presence-monitor (+https://github.com/brettdavies/agentnative-site)';
export const RUNBOOK_URL =
  'https://github.com/brettdavies/agentnative-site/blob/main/docs/runbooks/search-presence-monitor.md';
export const CONFIG_FILE = 'search-presence.toml';

export const REASONS = [
  'usage',
  'config-missing',
  'skill-missing',
  'key-file-missing',
  'release-not-found',
  'state-restore-failed',
  'github-read-failed',
  'sitemap-unreadable',
  'step-failed',
] as const;
export type Reason = (typeof REASONS)[number];

export const ACTIONS = ['fix-input', 'edit-site', 'rerun', 'check-network', 'set-credential'] as const;
export type Action = (typeof ACTIONS)[number];

export type Env = Readonly<Record<string, string | undefined>>;

export interface Deps {
  env: Env;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  now: () => Date;
  /** The site checkout: search-presence.toml and public/ are read from here. */
  root: string;
  /** One line to stdout. */
  out: (line: string) => void;
  /** How long a run may take before it stops the script it waits on; unset, a limit inside the workflow step's. */
  budgetMs?: number;
}

export interface Fault {
  reason: Reason;
  message: string;
  value: string | number | null;
  action: Action;
  command: string | null;
  /** The skill script's own error, on step-failed. */
  cause?: { reason: string; message: string; next_step: unknown };
}

export class MonitorError extends Error {
  constructor(readonly fault: Fault) {
    super(fault.message);
  }
}

export function envelope(fault: Fault) {
  return {
    reason: fault.reason,
    exit_code: 2,
    message: fault.message,
    value: fault.value,
    next_step: { action: fault.action, command: fault.command, docs: `${RUNBOOK_URL}#${fault.reason}` },
    ...(fault.cause ? { cause: fault.cause } : {}),
  };
}

export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const shellQuote = (value: string): string =>
  /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;

/** On a runner the failed run replays with its event and inputs; elsewhere the invocation is the retry. */
export function rerunCommand(env: Env, argv: string[]): string {
  if (env.GITHUB_ACTIONS && env.GITHUB_RUN_ID) {
    return `gh run rerun ${env.GITHUB_RUN_ID} --repo ${env.GITHUB_REPOSITORY} --failed`;
  }
  return ['bun', 'scripts/search-presence/monitor.ts', ...argv].map(shellQuote).join(' ');
}
