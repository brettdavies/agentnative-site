// scripts/release/postflight.sh's gates read the deployed site. A stand-in `curl` on
// PATH answers from fixed bodies and negotiates like the Worker, so what runs is the
// gate's own shell, under its own pipefail. What curl does between attempts belongs to
// curl itself, so those cases live in postflight-pages-curl.test.ts.

import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

// Logs each variable a child holds that is named for the token or carries it, and each
// one carrying it in its parent's /proc/<pid>/environ, which keeps the environment the
// parent was started with however the parent unsets or un-exports it later.
const RECORD_CHILD = `while IFS= read -r -d '' pair; do
  case "$pair" in
    CF_ACCESS_* | *fixture-id* | *fixture-secret*) echo "\${0##*/} sees \${pair%%=*}" >>"$FAKE_CURL_DIR/children.log" ;;
  esac
done < <(env -0)
mapfile -d '' -t cmdline </proc/$PPID/cmdline
parent=""
for arg in "\${cmdline[@]}"; do
  case "$arg" in *.sh) parent="\${arg##*/}"; break ;; esac
done
while IFS= read -r -d '' pair; do
  case "$pair" in
    *fixture-id* | *fixture-secret*) echo "\${0##*/} reads \${pair%%=*} in the environ of $parent" >>"$FAKE_CURL_DIR/children.log" ;;
  esac
done </proc/$PPID/environ`;

// postflight's pages gate hands the token to scripts/smoke-web-audit-version.sh in that
// script's environment, the one receiver that takes it that way, so a child of that
// script reads it there.
const VERSION_SMOKE_ENVIRON = / in the environ of smoke-web-audit-version\.sh$/;
const outsideTheVersionSmoke = (children: string[]): string[] =>
  children.filter((line) => !VERSION_SMOKE_ENVIRON.test(line));

const RESTART_NOTICE = 'restarting without the Access token in the environment';

/** process.env without the caller's own Access variables, so a case starts from none. */
function envWithoutAccess(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && !key.startsWith('CF_ACCESS_')) env[key] = value;
  }
  return env;
}

const FAKE_CURL = `#!/usr/bin/env bash
${RECORD_CHILD}
url="" html="" out=/dev/stdout format="" agent="" method=GET secret_config=""
case "$*" in '-q --version') [ -z "\${FAKE_CURL_NO_VERSION:-}" ] || exit 127; echo 'curl 8.0.0 (fixture)'; exit 0 ;; esac
case " $* " in *" fixture-secret "*) echo 'secret in argv' >>"$FAKE_CURL_DIR/credentials.log" ;; esac
grep -q fixture-secret <<<"$(env)" && echo 'secret in environment' >>"$FAKE_CURL_DIR/credentials.log"
while [ $# -gt 0 ]; do
  case "$1" in
    http://* | https://* | HTTPS://*) url="$1" ;;
    'Accept: text/html') html=1 ;;
    -o) out="$2"; shift ;;
    -w) format="$2"; shift ;;
    -A) agent="$2"; shift ;;
    -I | -sSI) method=HEAD ;;
    -X) method="$2"; shift ;;
    -K)
      if [ -p "$2" ]; then echo 'config through a pipe' >>"$FAKE_CURL_DIR/credentials.log"
      else echo 'config in a file' >>"$FAKE_CURL_DIR/credentials.log"; fi
      grep -q fixture-secret "$2" && echo 'config carries the secret' >>"$FAKE_CURL_DIR/credentials.log" && secret_config=1
      shift ;;
  esac
  shift
done
printf '%s\\n' "$url" >>"$FAKE_CURL_DIR/urls.log"
printf '%s\\n' "$agent" >>"$FAKE_CURL_DIR/agents.log"
[ -z "$secret_config" ] || printf 'secret sent to %s\\n' "$url" >>"$FAKE_CURL_DIR/credentials.log"
if [ -n "\${FAKE_CURL_REDIRECT:-}" ]; then
  : >"$out"
  printf '302 %s' "$FAKE_CURL_REDIRECT"
  exit 0
fi
case "$url" in
  */api/score) cat "$FAKE_CURL_DIR/score.json" >"$out"; printf '200 '; exit 0 ;;
  */api/web-audit/version) printf '%s\\n200 application/json; charset=utf-8' "$(cat "$FAKE_CURL_DIR/signal.json")"; exit 0 ;;
  */sitemap.xml) cat "$FAKE_CURL_DIR/sitemap.xml" >"$out"; printf '200 '; exit "\${FAKE_CURL_EXIT:-0}" ;;
  */skill.json) printf '{"version":"%s","source":{"url":"https://fixture.invalid/.well-known/agent-skills/agent-native-cli/%s.tar.gz","digest":"%s"}}' "\${FAKE_SKILL_VERSION:-0.0.0}" "\${FAKE_SKILL_VERSION:-0.0.0}" "$FAKE_ARCHIVE_DIGEST" >"$out"; printf '200 '; exit "\${FAKE_CURL_EXIT:-0}" ;;
  */agent-native-cli/*.tar.gz) printf '%s' "$FAKE_ARCHIVE_BYTES" >"$out"; printf '200 '; exit 0 ;;
  */agent-skills/index.json) printf '{"skills":[{"name":"agent-native-cli","url":"https://fixture.invalid/.well-known/agent-skills/agent-native-cli/%s.tar.gz","digest":"%s"}]}' "\${FAKE_SKILL_VERSION:-0.0.0}" "$FAKE_ARCHIVE_DIGEST" >"$out"; printf '200 '; exit 0 ;;
  */agent-native-cli/VERSION) printf '%s\\n' "\${FAKE_SKILL_VERSION:-0.0.0}" >"$out"; printf '200 '; exit 0 ;;
esac
case "$format" in
  '%{http_code}')
    printf '%s %s %s\\n' "$method" "$url" "$agent" >>"$FAKE_CURL_DIR/walk.log"
    printf '%s' "\${FAKE_WALK_CODE:-200}"; exit "\${FAKE_WALK_EXIT:-0}" ;;
esac
if [ -z "$html" ]; then
  printf -- '---\\ntitle: the markdown twin\\n---\\n' >"$out"
elif [ "\${url%/scorecards}" != "$url" ]; then
  cat "$FAKE_CURL_DIR/scorecards.html" >"$out"
else
  cat "$FAKE_CURL_DIR/home.html" >"$out"
fi
printf '%s ' "\${FAKE_CURL_CODE:-200}"
exit "\${FAKE_CURL_EXIT:-0}"
`;

// The helpers a gate runs around its fetches, which have no business holding the secret.
const recordsItsEnvironment = (tool: string): string => `#!/usr/bin/env bash
${RECORD_CHILD}
grep -q fixture-secret <<<"$(env)" && echo 'secret in environment' >>"$FAKE_CURL_DIR/credentials.log"
PATH="$REAL_PATH" exec ${tool} "$@"
`;

const SIGNAL = JSON.stringify({
  spec_version: '0.0.0',
  registry_fingerprint: '0a1b2c3d4e5f',
  contract_fingerprint: '5f4e3d2c1b0a',
  web_schema_version: '0.5',
});
const SCORE = JSON.stringify({
  tier: 'registry',
  scorecard_url: 'https://fixture.invalid/score/ripgrep',
  spec_version: '0.0.0',
});

// The sitemap names the canonical host on every deployment.
const SITEMAP = [
  '<urlset>',
  '<url><loc>https://anc.dev</loc></url>',
  '<url><loc>https://anc.dev/</loc></url>',
  '<url><loc>https://anc.dev/about</loc></url>',
  '</urlset>',
].join('\n');
const SOURCE_SKILL_VERSION = readFileSync(join(REPO_ROOT, 'skill/agent-native-cli/VERSION'), 'utf8').trim();
const ARCHIVE_BYTES = 'archive bytes';
const ARCHIVE_DIGEST = `sha256:${createHash('sha256').update(ARCHIVE_BYTES).digest('hex')}`;
const LOGIN_REDIRECT = 'https://team.cloudflareaccess.com/cdn-cgi/access/login/fixture';

const PROD = ['--env', 'prod', '--prod-url', 'https://fixture.invalid'];
const STAGING_ORIGIN = (() => {
  const origin = readFileSync(join(REPO_ROOT, 'scripts/release/release.env'), 'utf8').match(
    /^STAGING_URL_DEFAULT="([^"]+)"$/m,
  )?.[1];
  if (!origin) throw new Error('scripts/release/release.env names no STAGING_URL_DEFAULT');
  return origin;
})();
const STAGING = ['--env', 'staging', '--staging-url', 'https://fixture.invalid'];

// 264 KB, past twice the 64 KB pipe buffer, so a writer feeding `grep -q` is still
// blocked when grep matches in its first read and exits. Just past one buffer the
// writer can finish first: a 90 KB body, /scorecards' size on anc.dev, fails 39 of 40.
const PADDING = `${'x'.repeat(79)}\n`.repeat(3300);

/** A page past the pipe buffer, in lines, with `marker` where the first read reaches it. */
function largePage(marker: string): string {
  return `<!doctype html>\n${marker}\n${PADDING}`;
}

const HOME = largePage('<h1 class="hero__title">');
const SCORECARDS = largePage('<div class="lrow">');
const LOGIN = '<title>Sign in</title>';

interface Run {
  script?: string;
  releaseDir?: string;
  gate?: string;
  sitemap?: string;
  args?: string[];
  env?: Record<string, string>;
  token?: boolean;
  bashFlags?: string[];
}

function postflight(
  home: string,
  scorecards: string,
  {
    script = 'postflight.sh',
    releaseDir = join(REPO_ROOT, 'scripts/release'),
    gate = 'pages',
    sitemap = SITEMAP,
    args = PROD,
    env = {},
    token = false,
    bashFlags = [],
  }: Run = {},
): {
  status: number | null;
  output: string;
  urls: string[];
  agents: string[];
  walk: string[];
  credentials: string;
  children: string[];
} {
  const bin = mkdtempSync(join(tmpdir(), 'postflight-pages-'));
  try {
    writeFileSync(join(bin, 'curl'), FAKE_CURL);
    chmodSync(join(bin, 'curl'), 0o755);
    for (const tool of ['dirname', 'mktemp', 'rm']) {
      writeFileSync(join(bin, tool), recordsItsEnvironment(tool));
      chmodSync(join(bin, tool), 0o755);
    }
    writeFileSync(join(bin, 'read_field.sh'), `#!/usr/bin/env bash\n${RECORD_CHILD}\necho fixture-secret\n`);
    chmodSync(join(bin, 'read_field.sh'), 0o755);
    writeFileSync(join(bin, 'home.html'), home);
    writeFileSync(join(bin, 'scorecards.html'), scorecards);
    writeFileSync(join(bin, 'score.json'), SCORE);
    writeFileSync(join(bin, 'signal.json'), SIGNAL);
    writeFileSync(join(bin, 'sitemap.xml'), sitemap);
    writeFileSync(join(bin, 'urls.log'), '');
    writeFileSync(join(bin, 'agents.log'), '');
    writeFileSync(join(bin, 'walk.log'), '');
    writeFileSync(join(bin, 'credentials.log'), '');
    writeFileSync(join(bin, 'children.log'), '');
    const proc = Bun.spawnSync(['bash', ...bashFlags, join(releaseDir, script), ...args, gate], {
      cwd: REPO_ROOT,
      env: {
        ...envWithoutAccess(),
        PATH: `${bin}:${process.env.PATH}`,
        REAL_PATH: process.env.PATH,
        FAKE_CURL_DIR: bin,
        FAKE_ARCHIVE_BYTES: ARCHIVE_BYTES,
        FAKE_ARCHIVE_DIGEST: ARCHIVE_DIGEST,
        OP_SKILL: token ? bin : '/nonexistent',
        ...env,
      },
    });
    return {
      status: proc.exitCode,
      output: proc.stdout.toString() + proc.stderr.toString(),
      urls: readFileSync(join(bin, 'urls.log'), 'utf8').split('\n').filter(Boolean),
      agents: readFileSync(join(bin, 'agents.log'), 'utf8').split('\n').filter(Boolean),
      walk: readFileSync(join(bin, 'walk.log'), 'utf8').split('\n').filter(Boolean),
      credentials: readFileSync(join(bin, 'credentials.log'), 'utf8'),
      children: [...new Set(readFileSync(join(bin, 'children.log'), 'utf8').split('\n').filter(Boolean))],
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

describe('postflight pages gate', () => {
  test('passes a page past the pipe buffer whose marker is on an early line', () => {
    const { status, output } = postflight(HOME, SCORECARDS);
    expect(output).toContain('home page renders (has hero__title)');
    expect(output).toContain('/scorecards renders (has lrow)');
    expect(output).toContain('/api/web-audit/version serves the version signal');
    expect(status).toBe(0);
  });

  test('fails a page past the pipe buffer that lacks its marker', () => {
    const { status, output } = postflight(largePage('<p>none</p>'), largePage('<p>none</p>'));
    expect(output).toContain('did not return HTML with hero__title (HTTP 200)');
    expect(output).toContain('did not return HTML with lrow (HTTP 200)');
    expect(status).toBe(1);
  });

  test('names the failed fetch and its HTTP status when the marker arrived before the failure', () => {
    const { status, output } = postflight(HOME, SCORECARDS, { env: { FAKE_CURL_EXIT: '28', FAKE_CURL_CODE: '000' } });
    expect(output).toContain('curl exited 28 (HTTP 000)');
    expect(output).not.toContain('renders (has');
    expect(status).toBe(1);
  });

  test('runs against production with no Access token, because production is public', () => {
    const { status, output } = postflight(HOME, SCORECARDS);
    expect(output).not.toContain('no CF Access service token');
    expect(output).toContain('/scorecards renders (has lrow)');
    expect(status).toBe(0);
  });

  test('runs the rows on staging with a token loaded', () => {
    const { status, output } = postflight(HOME, SCORECARDS, { args: STAGING, token: true });
    expect(output).toContain('home page renders (has hero__title)');
    expect(output).toContain('/scorecards renders (has lrow)');
    expect(status).toBe(0);
  });

  test('names where a rejected token was sent instead of passing on the login page', () => {
    const { status, output } = postflight(LOGIN, LOGIN, {
      args: STAGING,
      token: true,
      env: { FAKE_CURL_REDIRECT: LOGIN_REDIRECT },
    });
    expect(output).toContain(`did not return HTML with hero__title (HTTP 302 to ${LOGIN_REDIRECT})`);
    expect(output).not.toContain('renders (has');
    expect(status).toBe(1);
  });
});

describe('a run killed before its EXIT trap', () => {
  test('leaves the Access secret nowhere on disk', async () => {
    const bin = mkdtempSync(join(tmpdir(), 'postflight-killed-'));
    const scratch = mkdtempSync(join(tmpdir(), 'postflight-killed-tmp-'));
    try {
      writeFileSync(join(bin, 'curl'), `#!/usr/bin/env bash\ntouch "${bin}/started"\nexec sleep 5\n`);
      chmodSync(join(bin, 'curl'), 0o755);
      writeFileSync(join(bin, 'read_field.sh'), '#!/usr/bin/env bash\necho fixture-secret\n');
      chmodSync(join(bin, 'read_field.sh'), 0o755);
      const proc = Bun.spawn(['bash', join(REPO_ROOT, 'scripts/release/postflight.sh'), ...STAGING, 'pages'], {
        cwd: REPO_ROOT,
        env: { ...envWithoutAccess(), PATH: `${bin}:${process.env.PATH}`, OP_SKILL: bin, TMPDIR: scratch },
        stdout: 'ignore',
        stderr: 'ignore',
      });
      while (!existsSync(join(bin, 'started'))) await Bun.sleep(20);
      proc.kill('SIGKILL');
      await proc.exited;
      const leftBehind = readdirSync(scratch).filter((name) =>
        readFileSync(join(scratch, name), 'utf8').includes('fixture-secret'),
      );
      expect(leftBehind).toEqual([]);
    } finally {
      rmSync(bin, { recursive: true, force: true });
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 15_000);
});

describe('postflight gates that read staging through CF Access', () => {
  test.each(['pages', 'retired', 'sitemap', 'purge', 'mcp'])('%s fails and names a missing token', (gate) => {
    const { status, output } = postflight(LOGIN, LOGIN, { gate, args: STAGING });
    expect(output).toContain('no CF Access service token, exported or from 1Password');
    expect(output).not.toContain('renders (has');
    expect(status).toBe(1);
  });

  test('sitemap walks the target it was given, so staging credentials stay on staging', () => {
    const { status, output, urls } = postflight(HOME, SCORECARDS, { gate: 'sitemap', args: STAGING, token: true });
    expect(urls).toEqual([
      'https://fixture.invalid/sitemap.xml',
      'https://fixture.invalid/',
      'https://fixture.invalid/',
      'https://fixture.invalid/about',
    ]);
    expect(output).toContain('all 3 sitemap entries return 200');
    expect(status).toBe(0);
  });

  test('sitemap fails an entry naming a host other than the canonical one, and does not fetch it', () => {
    const elsewhere = 'https://other.invalid/about';
    const { status, output, urls } = postflight(HOME, SCORECARDS, {
      gate: 'sitemap',
      sitemap: `<urlset><url><loc>https://anc.dev/</loc></url><url><loc>${elsewhere}</loc></url></urlset>`,
    });
    expect(output).toContain(`sitemap entry ${elsewhere}`);
    expect(output).toContain('names a host other than');
    expect(urls).not.toContain(elsewhere);
    expect(status).toBe(1);
  });

  // Outside this token a release run adds to the site's agent-resource counts.
  test.each([
    ['postflight.sh', 'pages', PROD],
    ['mcp-smoke.sh', '--core-only', ['https://fixture.invalid']],
  ])("%s names itself after curl's own User-Agent on every request", (script, gate, args) => {
    const { agents } = postflight(HOME, SCORECARDS, { script, gate, args });
    expect(agents.length).toBeGreaterThan(0);
    expect([...new Set(agents)]).toEqual(['curl/8.0.0 anc-release-smoke/1.0']);
  });

  // A gate that needs curl reports it through its own dependency check.
  test('postflight.sh reaches its gate when curl reports no version', () => {
    const { status, output } = postflight(HOME, SCORECARDS, { env: { FAKE_CURL_NO_VERSION: '1' } });
    expect(output).toContain('home page renders (has hero__title)');
    expect(status).toBe(0);
  });

  test('sitemap sends every entry as a GET whose User-Agent names the walk', () => {
    const { status, walk } = postflight(HOME, SCORECARDS, { gate: 'sitemap' });
    const agent = 'anc-sitemap-walk/1.0 (+https://github.com/brettdavies/agentnative-site)';
    expect(walk).toEqual(['/', '/', '/about'].map((path) => `GET https://fixture.invalid${path} ${agent}`));
    expect(status).toBe(0);
  });

  test('sitemap fails an entry that answers other than 200', () => {
    const { status, output } = postflight(HOME, SCORECARDS, { gate: 'sitemap', env: { FAKE_WALK_CODE: '404' } });
    expect(output).toContain('curl exited 0, code=404');
    expect(status).toBe(1);
  });

  test('sitemap reports a failed entry with the status curl gave', () => {
    const { status, output } = postflight(HOME, SCORECARDS, {
      gate: 'sitemap',
      env: { FAKE_WALK_CODE: '000', FAKE_WALK_EXIT: '7' },
    });
    expect(output).toContain('code=000');
    expect(output).not.toContain('code=000000');
    expect(status).toBe(1);
  });

  test.each(['pages', 'purge', 'sitemap'])('%s runs on staging with credentials exported instead of staged', (gate) => {
    const { output, urls, credentials } = postflight(HOME, SCORECARDS, {
      gate,
      args: STAGING,
      env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' },
    });
    expect(output).not.toContain('no CF Access service token');
    expect(urls.length).toBeGreaterThan(0);
    expect(credentials).toContain('config carries the secret');
  });

  // Every other staging case targets a host the smoke refuses to send credentials to.
  test('pages against the staging origin sends the version-signal request with the token, and no child sees it', () => {
    const { status, output, credentials, children } = postflight(HOME, SCORECARDS, {
      args: ['--env', 'staging', '--staging-url', STAGING_ORIGIN],
      token: true,
    });
    expect(output).toContain(`${STAGING_ORIGIN}/api/web-audit/version serves the version signal`);
    expect(credentials).toContain(`secret sent to ${STAGING_ORIGIN}/api/web-audit/version`);
    expect(credentials).not.toContain('secret in environment');
    expect(children.some((line) => VERSION_SMOKE_ENVIRON.test(line))).toBe(true);
    expect(outsideTheVersionSmoke(children)).toEqual([]);
    expect(status).toBe(0);
  });

  test('sitemap fails an entry whose transfer failed after it answered 200', () => {
    const { status, output } = postflight(HOME, SCORECARDS, {
      gate: 'sitemap',
      env: { FAKE_WALK_CODE: '200', FAKE_WALK_EXIT: '18' },
    });
    expect(output).toContain('curl exited 18, code=200');
    expect(status).toBe(1);
  });

  test('mcp runs on staging with credentials exported instead of staged', () => {
    const { output, credentials } = postflight(HOME, SCORECARDS, {
      gate: 'mcp',
      args: STAGING,
      env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' },
    });
    expect(output).toContain('Live MCP surface');
    expect(credentials).toContain('config carries the secret');
  });

  test.each(['pages', 'mcp'])(
    "%s holds the credentials off disk, out of argv and out of curl's environment",
    (gate) => {
      const { credentials } = postflight(HOME, SCORECARDS, { gate, args: STAGING, token: true });
      expect(credentials).toContain('config through a pipe');
      expect(credentials).toContain('config carries the secret');
      expect(credentials).not.toContain('config in a file');
      expect(credentials).not.toContain('secret in argv');
      expect(credentials).not.toContain('secret in environment');
    },
  );

  test.each(['mcp', 'dist'])(
    "preflight %s holds the credentials off disk, out of argv and out of curl's environment",
    (gate) => {
      const { urls, credentials } = postflight(HOME, SCORECARDS, {
        script: 'preflight.sh',
        gate,
        args: STAGING,
        token: true,
      });
      expect(urls.length).toBeGreaterThan(0);
      expect(credentials).toContain('config through a pipe');
      expect(credentials).toContain('config carries the secret');
      expect(credentials).not.toContain('config in a file');
      expect(credentials).not.toContain('secret in argv');
      expect(credentials).not.toContain('secret in environment');
    },
  );

  // `bash -a` exports every variable a script assigns, so a copy of the token reaches
  // each child under whatever name the script gave it. A token the caller exported
  // stays in the script's own /proc/<pid>/environ unless the script restarts without
  // it, and the MCP smoke holds it there when the orchestrator hands it over in the
  // environment rather than on a pipe.
  test.each([
    ['postflight.sh', 'pages', 'bash', 'exported'],
    ['postflight.sh', 'pages', 'bash -a', 'exported'],
    ['postflight.sh', 'pages', 'bash -a', 'in 1Password'],
    ['postflight.sh', 'mcp', 'bash', 'exported'],
    ['postflight.sh', 'mcp', 'bash', 'in 1Password'],
    ['preflight.sh', 'dist', 'bash', 'exported'],
    ['preflight.sh', 'dist', 'bash -a', 'in 1Password'],
    ['preflight.sh', 'mcp', 'bash', 'exported'],
  ])(
    '%s %s under `%s`, token %s: no child holds it, sees a CF_ACCESS_ variable, or reads it from a parent',
    (script, gate, shell, source) => {
      const exported = { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' };
      const { urls, credentials, children } = postflight(HOME, SCORECARDS, {
        script,
        gate,
        args: STAGING,
        bashFlags: shell.split(' ').slice(1),
        // preflight reads the token from 1Password whatever the operator exported.
        token: source === 'in 1Password' || script === 'preflight.sh',
        env: source === 'exported' ? exported : {},
      });
      expect(urls.length).toBeGreaterThan(0);
      expect(credentials).toContain('config carries the secret');
      expect(outsideTheVersionSmoke(children)).toEqual([]);
    },
  );

  // The orchestrator hands the MCP smoke the token on a pipe, so the smoke's first start
  // holds none in its environment and has nothing to restart for.
  test.each([
    ['exported', 1],
    ['in 1Password', 0],
  ])('postflight mcp, token %s: the MCP smoke starts with no token in its environment', (source, restarts) => {
    const { output, credentials } = postflight(HOME, SCORECARDS, {
      gate: 'mcp',
      args: STAGING,
      token: source === 'in 1Password',
      env:
        source === 'exported' ? { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' } : {},
    });
    expect(credentials).toContain('config carries the secret');
    expect(output.split(RESTART_NOTICE).length - 1).toBe(restarts);
  });

  test('mcp-smoke.sh run with the token exported restarts once, sends it, and no child holds it or reads it', () => {
    const { output, credentials, children } = postflight(HOME, SCORECARDS, {
      script: 'mcp-smoke.sh',
      gate: '--core-only',
      args: ['https://fixture.invalid'],
      env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret', ACCESS_HEADERS: '' },
    });
    expect(credentials).toContain('config carries the secret');
    expect(credentials).not.toContain('secret in environment');
    expect(children).toEqual([]);
    expect(output.split(RESTART_NOTICE).length - 1).toBe(1);
  });

  // A smoke that never reads the pipe would hold it open, with the token in it, for
  // every child it starts.
  test('a smoke that does not opt in to the pipe fails the mcp gate and never starts', () => {
    const fixture = mkdtempSync(join(tmpdir(), 'postflight-old-smoke-'));
    try {
      const releaseDir = join(fixture, 'scripts/release');
      mkdirSync(releaseDir, { recursive: true });
      for (const file of ['postflight.sh', '_lib.sh', 'skill-hash.sh', 'release.env']) {
        copyFileSync(join(REPO_ROOT, 'scripts/release', file), join(releaseDir, file));
      }
      writeFileSync(
        join(releaseDir, 'mcp-smoke.sh'),
        `#!/usr/bin/env bash\n# RELEASE_TAKES_ACCESS_TOKEN=1 in a comment does not count\ntouch "${fixture}/smoke-ran"\n`,
      );
      chmodSync(join(releaseDir, 'mcp-smoke.sh'), 0o755);
      const { status, output } = postflight(HOME, SCORECARDS, { releaseDir, gate: 'mcp', args: STAGING, token: true });
      expect(output).toContain('has no line that begins RELEASE_TAKES_ACCESS_TOKEN=');
      expect(output).toContain('fix: hand-merge the opt-in');
      expect(output).not.toContain('fixture-secret');
      expect(existsSync(join(fixture, 'smoke-ran'))).toBe(false);
      expect(status).toBe(1);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  test.each([
    ['no comment', ''],
    ['a comment naming _lib.sh', '# Sources _lib.sh for the Access token.\n'],
  ])('a smoke that starts dirname before it sources _lib.sh (%s) fails the mcp gate and never starts', (_, comment) => {
    const fixture = mkdtempSync(join(tmpdir(), 'postflight-dirname-smoke-'));
    try {
      const releaseDir = join(fixture, 'scripts/release');
      mkdirSync(releaseDir, { recursive: true });
      for (const file of ['postflight.sh', '_lib.sh', 'skill-hash.sh', 'release.env']) {
        copyFileSync(join(REPO_ROOT, 'scripts/release', file), join(releaseDir, file));
      }
      writeFileSync(
        join(releaseDir, 'mcp-smoke.sh'),
        `#!/usr/bin/env bash\n${comment}RELEASE_TAKES_ACCESS_TOKEN=1\n. "$(dirname "$0")/_lib.sh"\ntouch "${fixture}/smoke-ran"\n`,
      );
      chmodSync(join(releaseDir, 'mcp-smoke.sh'), 0o755);
      const { status, output } = postflight(HOME, SCORECARDS, { releaseDir, gate: 'mcp', args: STAGING, token: true });
      expect(output).toContain('starts dirname before it sources _lib.sh');
      expect(output).not.toContain('fixture-secret');
      expect(existsSync(join(fixture, 'smoke-ran'))).toBe(false);
      expect(status).toBe(1);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  // bash keeps a name exported when a script assigns it, so these are the names the
  // scripts store the token under, already exported by the caller.
  test.each([
    ['postflight.sh', 'pages'],
    ['preflight.sh', 'dist'],
  ])('%s %s: a name the caller already exports carries the token to no child', (script, gate) => {
    const { credentials, children } = postflight(HOME, SCORECARDS, {
      script,
      gate,
      args: STAGING,
      token: true,
      env: { ACCESS_HEADERS: '', cid: '', csec: '' },
    });
    expect(credentials).toContain('config carries the secret');
    expect(outsideTheVersionSmoke(children)).toEqual([]);
  });

  test.each([['pages'], ['mcp']])('%s against a local preview asks 1Password for no token to send it', (gate) => {
    const { urls, credentials } = postflight(HOME, SCORECARDS, {
      gate,
      args: ['--env', 'staging', '--staging-url', 'http://127.0.0.1:8787'],
      token: true,
    });
    expect(urls.length).toBeGreaterThan(0);
    expect(credentials).not.toContain('config carries the secret');
  });

  test('a local preview still receives credentials the operator exported', () => {
    const { credentials } = postflight(HOME, SCORECARDS, {
      args: ['--env', 'staging', '--staging-url', 'http://127.0.0.1:8787'],
      env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' },
    });
    expect(credentials).toContain('config carries the secret');
  });

  test('a host that only starts like a local preview still needs a token', () => {
    const { status, output } = postflight(HOME, SCORECARDS, {
      args: ['--env', 'staging', '--staging-url', 'http://localhost.fixture.invalid'],
    });
    expect(output).toContain('no CF Access service token');
    expect(status).toBe(1);
  });

  test.each([['https://anc.dev'], ['https://www.anc.dev/'], ['HTTPS://ANC.dev'], ['https://anc.dev:443']])(
    'mcp-smoke.sh pointed at %s drops exported staging credentials',
    (url) => {
      const { urls, credentials } = postflight(HOME, SCORECARDS, {
        script: 'mcp-smoke.sh',
        gate: '--core-only',
        args: [url],
        env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' },
      });
      expect(urls.length).toBeGreaterThan(0);
      expect(credentials).not.toContain('config carries the secret');
    },
  );

  test('mcp-smoke.sh pointed anywhere else keeps them', () => {
    const { credentials } = postflight(HOME, SCORECARDS, {
      script: 'mcp-smoke.sh',
      gate: '--core-only',
      args: ['https://fixture.invalid'],
      env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' },
    });
    expect(credentials).toContain('config carries the secret');
  });

  test.each(['pages', 'mcp'])('%s against production sends exported staging credentials nowhere', (gate) => {
    const { output, credentials } = postflight(HOME, SCORECARDS, {
      gate,
      env: { CF_ACCESS_CLIENT_ID: 'fixture-id', CF_ACCESS_CLIENT_SECRET: 'fixture-secret' },
    });
    expect(output).not.toContain('no CF Access service token');
    expect(credentials).not.toContain('config carries the secret');
    expect(credentials).not.toContain('secret in environment');
  });

  test('sitemap names where a rejected token was sent', () => {
    const { status, output } = postflight(LOGIN, LOGIN, {
      gate: 'sitemap',
      args: STAGING,
      token: true,
      env: { FAKE_CURL_REDIRECT: LOGIN_REDIRECT },
    });
    expect(output).toContain(`(curl exited 0, HTTP 302 to ${LOGIN_REDIRECT})`);
    expect(status).toBe(1);
  });

  test.each(['sitemap', 'purge'])('%s fails when its fetch failed after the bytes arrived', (gate) => {
    const { status, output } = postflight(HOME, SCORECARDS, {
      gate,
      args: STAGING,
      token: true,
      env: { FAKE_CURL_EXIT: '18', FAKE_SKILL_VERSION: SOURCE_SKILL_VERSION },
    });
    expect(output).toContain('curl exited 18');
    expect(status).toBe(1);
  });

  test('purge fails on a rejected token rather than exiting 0 having verified nothing', () => {
    const { status, output } = postflight(LOGIN, LOGIN, {
      gate: 'purge',
      args: STAGING,
      token: true,
      env: { FAKE_CURL_REDIRECT: LOGIN_REDIRECT },
    });
    expect(output).toContain(`HTTP 302 to ${LOGIN_REDIRECT}`);
    expect(output).not.toContain('⊝');
    expect(status).toBe(1);
  });

  test('purge runs to a verdict with a token loaded', () => {
    const matches = postflight(HOME, SCORECARDS, {
      gate: 'purge',
      args: STAGING,
      token: true,
      env: { FAKE_SKILL_VERSION: SOURCE_SKILL_VERSION },
    });
    expect(matches.output).toContain('matches skill/agent-native-cli/VERSION');
    expect(matches.status).toBe(0);
    const drifted = postflight(HOME, SCORECARDS, {
      gate: 'purge',
      args: STAGING,
      token: true,
      env: { FAKE_SKILL_VERSION: '0.0.0-drifted' },
    });
    expect(drifted.output).toContain('version drift');
    expect(drifted.status).toBe(1);
  });

  test.each(['retired', 'sitemap', 'purge'])('%s needs no token on production, and fetches', (gate) => {
    const { output, urls } = postflight(HOME, SCORECARDS, { gate });
    expect(output).not.toContain('no CF Access service token');
    expect(urls.length).toBeGreaterThan(0);
  });
});
