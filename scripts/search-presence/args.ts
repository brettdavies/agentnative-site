// The command line. A flag that does not apply to the mode is refused rather
// than ignored, so a dispatch input never silently does nothing.

import { parseArgs } from 'node:util';
import { errorText, MonitorError, RUNBOOK_URL, shellQuote } from './contract';

export type Mode = 'release' | 'weekly';

export interface Options {
  mode: Mode;
  deployRun?: string;
  sha?: string;
  apply: boolean;
  out: string;
  json: boolean;
}

export const HELP = `Measure anc.dev's search presence after a release or weekly, and send IndexNow.

Usage:
  bun scripts/search-presence/monitor.ts release [--deploy-run <id> | --sha <sha>] [--apply] --out <dir> [--json]
  bun scripts/search-presence/monitor.ts weekly --out <dir> [--json]
  bun scripts/search-presence/monitor.ts [<mode>] --help

Modes:
  release  serve one production deployment: send its added and changed URLs to IndexNow, then measure
  weekly   preview what a release would send, then measure at full depth; sends nothing

Options:
  --deploy-run <id>  serve the deployment this deploy run made
  --sha <sha>        record the deployment of this full 40-hex commit (default: the newest);
                     what is sent is always what is live now
  --apply            send to IndexNow; without it nothing is sent
  --out <dir>        where the report files go
  --json             end with one JSON line: the summary, or the error

Environment:
  SKILL_DIR                  the search-presence skill
  SEARCH_PRESENCE_STATE_DIR  the state kept between runs
  GITHUB_REPOSITORY          owner/name
  GH_TOKEN                   reads deployments and state artifacts

Exit codes:
  0  ran with nothing worse, or the deploy run deployed nothing to production
  1  something got worse, or a release's IndexNow send did not go out
  2  could not run

Files written to --out:
  report.md  summary.json  urls.tsv  submit.json  worse.json  logs/<step>.log

Runbook: ${RUNBOOK_URL}
`;

function usage(message: string, value: string, command = 'bun scripts/search-presence/monitor.ts --help'): MonitorError {
  return new MonitorError({ reason: 'usage', message, value, action: 'fix-input', command });
}

const OPTIONS = {
  'deploy-run': { type: 'string' },
  sha: { type: 'string' },
  apply: { type: 'boolean' },
  out: { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const;

function split(argv: string[]) {
  try {
    return parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    const message = errorText(error);
    throw usage(message, /Unknown option '([^']+)'/.exec(message)?.[1] ?? argv.join(' '));
  }
}

/** `null` asks for the help text. */
export function parseArguments(argv: string[]): Options | null {
  const { values, positionals } = split(argv);
  if (values.help) return null;
  const [mode, ...extra] = positionals;
  if ((mode !== 'release' && mode !== 'weekly') || extra.length > 0) {
    throw usage('name one mode: release or weekly', positionals.join(' '));
  }
  const { sha, apply = false, json = false, out } = values;
  const deployRun = values['deploy-run'];
  const releaseOnly = [deployRun !== undefined && '--deploy-run', sha !== undefined && '--sha', apply && '--apply'];
  const given = releaseOnly.filter(Boolean).join(' ');
  if (mode === 'weekly' && given) {
    const dispatch = 'from a dispatch, leave sha empty and dry_run ticked';
    throw usage(`weekly sends nothing, so it takes no --sha, --deploy-run or --apply (${dispatch})`, given);
  }
  if (sha !== undefined && deployRun !== undefined) {
    throw usage('pass --deploy-run or --sha, not both', '--deploy-run --sha');
  }
  if (sha !== undefined && !/^[0-9a-f]{40}$/.test(sha)) {
    throw usage('--sha takes a full 40-hex commit', sha, `git rev-parse ${shellQuote(sha)}`);
  }
  if (deployRun !== undefined && !/^\d+$/.test(deployRun)) throw usage('--deploy-run takes a run id', deployRun);
  if (!out) throw usage('--out is required', '--out');
  return { mode, deployRun, sha, apply, out, json };
}
