// Running the search-presence skill's scripts. Each child gets only the
// variables its step needs, and nothing it prints or writes reaches an
// artifact with a secret in it: GitHub masks job logs, not artifacts.

import { appendFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIONS, type Deps, type Env, errorText, MonitorError } from './contract';

export type StepName = 'submit' | 'fleet' | 'worse' | 'render';

export const LANE_KEYS = [
  'BING_WEBMASTER_API_KEY',
  'BRAVE_SEARCH_API_KEY',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_WORKSPACE_ID',
] as const;

const SHARED_VARS = [
  'PATH',
  'HOME',
  'LANG',
  'SEARCH_PRESENCE_STATE_DIR',
  'SEARCH_PRESENCE_CACHE_DIR',
  'UV_CACHE_DIR',
  'UV_EXCLUDE_NEWER',
];

const STEP_KEYS: Record<StepName, readonly string[]> = { submit: [], fleet: LANE_KEYS, worse: [], render: [] };

export function pick(env: Env, names: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = env[name];
      return value ? [[name, value]] : [];
    }),
  );
}

export interface Ran {
  exit: number;
  stdout: string;
  stderr: string;
}

/** Under the workflow step's 105 minutes, so a stuck script still leaves a report and rewritten directories. */
const RUN_BUDGET_MS = 95 * 60_000;

/** Counts a run's time down from now. */
export function runClock(budgetMs: number = RUN_BUDGET_MS) {
  const deadline = performance.now() + budgetMs;
  return () => deadline - performance.now();
}

export type TimeLeft = ReturnType<typeof runClock>;

/**
 * Runs a command, and after `limitMs` kills it with everything it started: `uv run` runs Python as a child, and
 * killing `uv` alone leaves that child holding both pipes open.
 */
export async function exec(cmd: string[], env: Record<string, string>, cwd: string, limitMs: number): Promise<Ran> {
  try {
    const child = Bun.spawn(cmd, { env, cwd, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', detached: true });
    let late = false;
    const killGroup = () => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Every process in the group has already exited.
      }
    };
    // In a process group of its own, the child misses a terminal's Ctrl-C unless it is passed on.
    const interrupted = () => {
      killGroup();
      process.exit(130);
    };
    process.once('SIGINT', interrupted).once('SIGTERM', interrupted);
    const timer = setTimeout(
      () => {
        late = true;
        killGroup();
      },
      Math.max(limitMs, 0),
    );
    try {
      const [stdout, stderr, exit] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      return { exit, stdout, stderr: late ? `${stderr}\nstopped: still running at the time limit` : stderr };
    } finally {
      clearTimeout(timer);
      process.off('SIGINT', interrupted).off('SIGTERM', interrupted);
    }
  } catch (error) {
    return { exit: 127, stdout: '', stderr: errorText(error) };
  }
}

interface ChildError {
  reason: string;
  message: string;
  next_step?: { action?: string; command?: string };
}

/** The error envelope a skill script prints, when it got far enough to print one. */
function childError(stdout: string): ChildError | undefined {
  try {
    const { error } = JSON.parse(stdout) as { error?: ChildError };
    return error?.message ? error : undefined;
  } catch {
    return undefined;
  }
}

/** That envelope's message, else the last line the script printed to stderr. */
export function childMessage(ran: Ran): string {
  return childError(ran.stdout)?.message ?? (ran.stderr.trim().split('\n').at(-1) || 'no output');
}

/** The script's own next step when it names an action this contract knows; otherwise run again. */
export function stepFailed(step: StepName, ran: Ran, rerun: string): MonitorError {
  const error = childError(ran.stdout);
  const action = ACTIONS.find((known) => known === error?.next_step?.action);
  return new MonitorError({
    reason: 'step-failed',
    message: `the ${step} step exited ${ran.exit}: ${childMessage(ran)}`,
    value: step,
    action: action ?? 'rerun',
    command: (action && error?.next_step?.command) || rerun,
    cause: error && { reason: error.reason, message: error.message, next_step: error.next_step },
  });
}

export type Redact = (text: string) => string;

export function redactor(secrets: (string | undefined)[]): Redact {
  // Longest first, so a secret that contains another is replaced whole.
  const values = secrets.filter((s): s is string => Boolean(s?.trim())).sort((a, b) => b.length - a.length);
  return (text) => values.reduce((clean, value) => clean.replaceAll(value, '<redacted>'), text);
}

/** Rewrites every file under `dir` that holds a secret. latin1 maps bytes one to one, so the rest is untouched. */
export function redactTree(dir: string, redact: Redact): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const path = join(dir, name);
    if (!lstatSync(path).isFile()) continue;
    const text = readFileSync(path, 'latin1');
    const clean = redact(text);
    if (clean !== text) writeFileSync(path, clean, 'latin1');
  }
}

export interface SkillCall {
  step: StepName;
  script: 'submit.py' | 'fleet.py' | 'report.py';
  args: string[];
  /** Set on the submit step alone. */
  indexNowKey?: string;
}

export function skillRunner(deps: Deps, outDir: string, redact: Redact, timeLeft: TimeLeft) {
  const logs = join(outDir, 'logs');
  mkdirSync(logs, { recursive: true });
  return async (call: SkillCall): Promise<Ran> => {
    const env = {
      ...pick(deps.env, [...SHARED_VARS, ...STEP_KEYS[call.step]]),
      ...(call.indexNowKey ? { INDEXNOW_KEY: call.indexNowKey } : {}),
    };
    const script = join(deps.env.SKILL_DIR ?? '', 'scripts', call.script);
    const command = ['uv', 'run', '--script', script, ...call.args];
    const ran = await exec(command, env, deps.root, timeLeft());
    const clean = { exit: ran.exit, stdout: redact(ran.stdout), stderr: redact(ran.stderr) };
    appendFileSync(
      join(logs, `${call.step}.log`),
      redact(`$ ${call.script} ${call.args.join(' ')}\nexit ${clean.exit}\n`) +
        `--- stdout ---\n${clean.stdout}\n--- stderr ---\n${clean.stderr}\n`,
    );
    return clean;
  };
}

export type SkillRunner = ReturnType<typeof skillRunner>;
