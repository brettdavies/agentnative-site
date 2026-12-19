// Runs one of the scripts/ops/export-*.sh scripts from a copy in a temp tree, with a stand-in `curl` on PATH that
// serves fixtures by URL, so a script can neither reach Cloudflare nor touch the committed export.

import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './workflows';

export const TOKEN = 'TESTTOKEN-not-a-real-credential';
export const ACCOUNT = 'acct-test';

const STUB_CURL = `#!/usr/bin/env bash
# Serves the first route whose pattern is a substring of the URL in the -K config, and records argv apart from the config.
printf '%s\\n' "$*" >>"$STUB_DIR/argv.log"
cfgfile=""
while [ "$#" -gt 0 ]; do
  case "$1" in -K) cfgfile="$2"; shift 2 ;; *) shift ;; esac
done
cfg="$(cat "$cfgfile")"
printf '%s\\n' "$cfg" >>"$STUB_DIR/config.log"
url="$(printf '%s\\n' "$cfg" | sed -n 's/^url = "\\(.*\\)"$/\\1/p')"
reply() { # file status: the body, then the write-out text the config asks for with the status filled in
  cat "$STUB_DIR/$1"
  writeout="$(printf '%s\\n' "$cfg" | sed -n 's/^write-out = "\\(.*\\)"$/\\1/p')"
  [ -z "$writeout" ] || printf '%b' "$(printf '%s' "$writeout" | sed "s/%{http_code}/$2/")"
}
while IFS=$'\\t' read -r pattern file status; do
  [ -n "$pattern" ] || continue
  case "$url" in *"$pattern"*) reply "$file" "$status"; exit 0 ;; esac
done <"$STUB_DIR/routes.tsv"
reply unexpected-url.json 404
`;

export class StubResponse {
  constructor(
    readonly body: string,
    readonly status: number,
  ) {}
}

export function rawResponse(body: string, status: number): StubResponse {
  return new StubResponse(body, status);
}

export function jsonResponse(body: unknown, status: number): StubResponse {
  return new StubResponse(JSON.stringify(body), status);
}

const workdirs: string[] = [];

export function cleanupExportRuns(): void {
  for (const dir of workdirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface ExportRun {
  status: number | null;
  stderr: string;
  stdout: string;
  root: string;
  argv: string;
  config: string;
}

export interface ExportRunOptions {
  script: string;
  routes: Array<[pattern: string, body: unknown]>;
  args?: string[];
  env?: Record<string, string | undefined>;
}

export function runExportScript(opts: ExportRunOptions): ExportRun {
  const root = mkdtempSync(join(tmpdir(), 'export-script-'));
  workdirs.push(root);
  const stub = join(root, 'stub');
  const bin = join(root, 'bin');
  mkdirSync(stub);
  mkdirSync(bin);
  mkdirSync(join(root, 'scripts/ops/lib'), { recursive: true });
  copyFileSync(join(REPO_ROOT, 'scripts/ops', opts.script), join(root, 'scripts/ops', opts.script));
  copyFileSync(join(REPO_ROOT, 'scripts/ops/lib/cf-export.sh'), join(root, 'scripts/ops/lib/cf-export.sh'));
  const tsv: string[] = [];
  opts.routes.forEach(([pattern, body], i) => {
    const response = body instanceof StubResponse ? body : jsonResponse(body, 200);
    writeFileSync(join(stub, `route-${i}.json`), response.body);
    tsv.push(`${pattern}\troute-${i}.json\t${response.status}`);
  });
  writeFileSync(join(stub, 'routes.tsv'), `${tsv.join('\n')}\n`);
  writeFileSync(join(stub, 'unexpected-url.json'), '{"success":false,"errors":[{"message":"stub: unexpected url"}]}');
  writeFileSync(join(stub, 'argv.log'), '');
  writeFileSync(join(stub, 'config.log'), '');
  writeFileSync(join(bin, 'curl'), STUB_CURL);
  chmodSync(join(bin, 'curl'), 0o755);

  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    STUB_DIR: stub,
    CLOUDFLARE_API_TOKEN: TOKEN,
    CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
    ...opts.env,
  };
  const proc = Bun.spawnSync(['bash', join(root, 'scripts/ops', opts.script), ...(opts.args ?? [])], {
    cwd: root,
    env: Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined)),
  });
  return {
    status: proc.exitCode,
    stderr: proc.stderr.toString(),
    stdout: proc.stdout.toString(),
    root,
    argv: readFileSync(join(stub, 'argv.log'), 'utf8'),
    config: readFileSync(join(stub, 'config.log'), 'utf8'),
  };
}
