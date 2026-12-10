// What a run reads from the site itself: the settings it needs, the committed
// IndexNow key, and the live sitemap.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { CONFIG_FILE, type Deps, errorText, MonitorError, ORIGIN, USER_AGENT } from './contract';
import { type PageDate, parseSitemap } from './select';
import { exec, pick } from './steps';

export interface Settings {
  stateDir: string;
  skillDir: string;
  config: string;
  crawlerHints: 'on' | 'off';
}

const invalid = (message: string, value: string) =>
  new MonitorError({
    reason: 'usage',
    message,
    value,
    action: 'fix-input',
    command: 'bun scripts/search-presence/monitor.ts --help',
  });

const within = (parent: string, child: string) => !relative(parent, child).startsWith('..');

export function readSettings(deps: Deps, out: string): Settings {
  const missing = ['GITHUB_REPOSITORY', 'GH_TOKEN', 'SEARCH_PRESENCE_STATE_DIR'].filter((name) => !deps.env[name]);
  if (missing.length) throw invalid(`not set: ${missing.join(', ')}`, missing.join(', '));
  const stateDir = resolve(deps.root, deps.env.SEARCH_PRESENCE_STATE_DIR ?? '');
  const published = join(deps.root, 'public');
  for (const dir of [resolve(deps.root, out), stateDir]) {
    // Secrets are rewritten out of every file in these two, which would destroy the committed key file.
    if (within(dir, published) || within(published, dir)) throw invalid('this directory holds or sits in public/', dir);
  }
  const crawlerHints = deps.env.CRAWLER_HINTS || 'on';
  if (crawlerHints !== 'on' && crawlerHints !== 'off') throw invalid('CRAWLER_HINTS is on or off', crawlerHints);
  const skillDir = deps.env.SKILL_DIR ?? '';
  if (!skillDir || !existsSync(join(skillDir, 'scripts', 'fleet.py'))) {
    throw new MonitorError({
      reason: 'skill-missing',
      message: 'SKILL_DIR does not hold the search-presence skill (no scripts/fleet.py)',
      value: skillDir,
      action: 'fix-input',
      command: null,
    });
  }
  const config = join(deps.root, CONFIG_FILE);
  if (!existsSync(config)) {
    throw new MonitorError({
      reason: 'config-missing',
      message: `${CONFIG_FILE} is not in the site checkout`,
      value: config,
      action: 'fix-input',
      command: `uv run --script ${join(skillDir, 'scripts', 'fleet.py')} validate --config ${config}`,
    });
  }
  return { stateDir, skillDir, config, crawlerHints };
}

/** The one `public/<key>.txt` whose content is its own name. anc.dev serves it to anyone. */
export function findIndexNowKey(root: string): string {
  const dir = join(root, 'public');
  const keys = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((name) => /^[A-Za-z0-9-]{8,128}\.txt$/.test(name))
    .map((name) => ({ name, stem: name.slice(0, -'.txt'.length) }))
    .filter(({ name, stem }) => readFileSync(join(dir, name), 'utf8').trim() === stem);
  const [only] = keys;
  if (keys.length !== 1 || !only) {
    throw new MonitorError({
      reason: 'key-file-missing',
      message: `public/ must hold exactly one IndexNow key file (<key>.txt containing <key>); found ${keys.length}`,
      value: keys.length,
      action: 'edit-site',
      command: null,
    });
  }
  return only.stem;
}

/** The query gives the read its own edge cache key, so it never returns the previous release's list. */
export async function readSitemap(deps: Deps): Promise<PageDate[]> {
  const url = `${ORIGIN}/sitemap.xml?v=${Math.floor(deps.now().getTime() / 1000)}`;
  let detail: string | number;
  try {
    const response = await deps.fetch(url, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 200) return parseSitemap(await response.text());
    detail = response.status;
  } catch (error) {
    detail = errorText(error);
  }
  throw new MonitorError({
    reason: 'sitemap-unreadable',
    message: `the live sitemap could not be read: ${detail}`,
    value: detail,
    action: 'check-network',
    command: `curl -sS -o /dev/null -w '%{http_code}\\n' '${ORIGIN}/sitemap.xml?v=1'`,
  });
}

export async function skillCommit(deps: Deps, skillDir: string): Promise<string> {
  const command = ['git', '-C', skillDir, 'rev-parse', '--short=7', 'HEAD'];
  const ran = await exec(command, pick(deps.env, ['PATH', 'HOME']), deps.root, 60_000);
  return ran.exit === 0 ? ran.stdout.trim() : 'unknown';
}
