// A whole monitor run in a temp directory: a site checkout with a stand-in
// IndexNow key, a skill directory whose scripts are never executed, fake `uv`
// and `gh` on PATH, and a fetch that answers only the routes a run may use.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Deps } from '../../../scripts/search-presence/contract';
import { main } from '../../../scripts/search-presence/monitor';
import { fakeBin, type Reply, type Scenario } from './fake-bin';
import { capturedGitHub, githubResponse, REPO, REPO_ID } from './fake-github';

export const KEY = '0123456789abcdef0123456789abcdef';
export const DEPLOY_RUN = '48507622599';
export const NEWEST_ID = 8435576755;
export const NEWEST_SHA = '506d0df32e43b5c4c4cfe64ee03e4825e0b2feb4';

export const SECRETS = {
  BING_WEBMASTER_API_KEY: 'bing-secret-value-1f2e3d',
  BRAVE_SEARCH_API_KEY: 'brave-secret-value-4c5b6a',
  ANTHROPIC_API_KEY: 'anthropic-secret-value-7d8e9f',
  ANTHROPIC_WORKSPACE_ID: 'workspace-secret-value-0a1b2c',
};

const skillFixture = (name: string) => readFileSync(join(import.meta.dir, 'skill', name), 'utf8');

export const submitReply = (name: string, exit = 0): Reply => ({ exit, stdout: skillFixture(`${name}.json`) });

/** The pages submit.py's fixtures plan, all dated the day of the previous deployment unless a test says otherwise. */
export const PAGES = ['p1', 'p2', 'about', 'score/gone', 'hidden'];

export function sitemap(
  days: Record<string, string> = Object.fromEntries(PAGES.map((p) => [p, '2026-12-10'])),
): string {
  const urls = Object.entries(days).map(
    ([path, day]) => `<url><loc>https://anc.dev/${path}</loc><lastmod>${day}</lastmod></url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?><urlset>${urls.join('')}</urlset>`;
}

export function baselineJson(urls: Record<string, string>, sentAt = '2026-12-08T14:20:00Z'): string {
  return JSON.stringify({
    version: 1,
    deployment_id: 8380619660,
    sha: '2fe37a039bb64e54b4185341597b179268708532',
    sent_at: sentAt,
    urls: Object.fromEntries(Object.entries(urls).map(([path, day]) => [`https://anc.dev/${path}`, day])),
  });
}

export function makeWorld() {
  const dir = mkdtempSync(join(tmpdir(), 'sp-world-'));
  const root = join(dir, 'site');
  const skillDir = join(dir, 'skill', 'search-presence');
  const stateDir = join(dir, 'state');
  const outDir = join(dir, 'out');
  const outputFile = join(dir, 'github-output');
  const summaryFile = join(dir, 'step-summary.md');
  mkdirSync(join(root, 'public'), { recursive: true });
  mkdirSync(join(skillDir, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'public', `${KEY}.txt`), KEY);
  writeFileSync(join(root, 'public', 'robots.txt'), 'User-agent: *\nAllow: /\n');
  writeFileSync(join(root, 'search-presence.toml'), 'version = 1\norigin = "https://anc.dev"\n');
  for (const script of ['submit.py', 'fleet.py', 'report.py']) writeFileSync(join(skillDir, 'scripts', script), '');

  const bin = fakeBin(join(dir, 'bin'));
  const snapshot = join(stateDir, 'fleet', 'anc.dev', '20261214T090000Z', 'snapshot.json');
  const scenario: Required<Scenario> = {
    uv: {
      submit: submitReply('submit-sent'),
      fleet: { stdout: JSON.stringify({ sites: [{ site: 'anc.dev', snapshot }] }) },
      'report.worse': { stdout: skillFixture('worse-none.json') },
      'report.render': { stdout: skillFixture('render.txt') },
    },
    gh: { artifacts: {} },
  };

  const github = capturedGitHub();
  const site = {
    sitemap: sitemap(),
    sitemapStatus: 200,
    heads: {} as Record<string, number>,
    indexNowStatus: 200,
  };
  const requests: { url: string; init: RequestInit }[] = [];
  const lines: string[] = [];

  const env: Record<string, string | undefined> = {
    PATH: `${bin.dir}:/usr/bin:/bin`,
    HOME: dir,
    GITHUB_REPOSITORY: REPO,
    GH_TOKEN: 'gh-token-secret-value',
    SKILL_DIR: skillDir,
    SEARCH_PRESENCE_STATE_DIR: stateDir,
    GITHUB_OUTPUT: outputFile,
    GITHUB_STEP_SUMMARY: summaryFile,
    ...SECRETS,
  };

  const deps: Deps = {
    env,
    fetch: async (url, init = {}) => {
      requests.push({ url, init });
      const parsed = new URL(url);
      if (parsed.host === 'api.github.com') return githubResponse(github, parsed);
      if (url === 'https://api.indexnow.org/indexnow') return new Response('', { status: site.indexNowStatus });
      if (parsed.host === 'anc.dev' && init.method === 'HEAD') {
        return new Response(null, { status: site.heads[parsed.pathname] ?? 200 });
      }
      if (parsed.host === 'anc.dev' && parsed.pathname === '/sitemap.xml') {
        return new Response(site.sitemap, { status: site.sitemapStatus });
      }
      throw new Error(`the fake site has no route for ${url}`);
    },
    now: () => new Date('2026-12-14T09:00:00Z'),
    root,
    out: (line) => lines.push(line),
  };

  const text = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

  return {
    dir,
    root,
    skillDir,
    stateDir,
    outDir,
    env,
    deps,
    bin,
    scenario,
    github,
    site,
    requests,
    lines,
    /** Give the run an earlier run's state to restore. */
    saved(files: Record<string, string>) {
      github.runs = [{ id: 100, head_repository: { id: REPO_ID } }];
      github.artifacts['100'] = [
        { id: 1, name: 'search-presence-state', expired: false, created_at: '2026-12-08T14:30:00Z' },
      ];
      scenario.gh = { artifacts: { '100': files } };
    },
    async run(...argv: string[]) {
      bin.set(scenario);
      const code = await main([...argv, '--out', outDir, '--json'], deps);
      const last = lines.filter((line) => line.startsWith('{')).at(-1);
      return { code, json: last ? (JSON.parse(last) as Record<string, unknown>) : {} };
    },
    main: (argv: string[]) => {
      bin.set(scenario);
      return main(argv, deps);
    },
    file: (name: string) => text(join(outDir, name)),
    report: () => text(join(outDir, 'report.md')),
    stepOutput: () => text(outputFile),
    stepSummary: () => text(summaryFile),
    baseline(): { sha: string; deployment_id: number; sent_at: string; urls: Record<string, string> } | null {
      const raw = text(join(stateDir, 'release-baseline.json'));
      return raw ? JSON.parse(raw) : null;
    },
    skillCalls: () => bin.calls().filter((call) => call.tool === 'uv'),
    argvOf(name: string): string[] {
      return (
        bin
          .calls()
          .find((call) => call.name === name)
          ?.argv.slice(3) ?? []
      );
    },
    posts: () => requests.filter((r) => r.init.method === 'POST'),
    /** Every file under a directory, as one string. */
    everyFile(path: string): string {
      if (!existsSync(path)) return '';
      return readdirSync(path, { recursive: true, encoding: 'utf8' })
        .map((name) => join(path, name))
        .filter((file) => statSync(file).isFile())
        .map((file) => readFileSync(file, 'utf8'))
        .join('\n');
    },
  };
}
