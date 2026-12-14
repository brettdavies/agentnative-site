// Stand-ins for `uv` and `gh`, written into a temp directory at test time and
// put first on PATH. Each records its argv and whole environment, then replies
// from a scenario file beside it, so no skill script and no real `gh` runs.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Reply {
  exit?: number;
  stdout?: string;
  stderr?: string;
  /** Files the stand-in writes before replying, by absolute path. */
  files?: Record<string, string>;
  /** Never reply in time: wait on a child of its own that holds the same pipes, as `uv run` does with Python. */
  hangs?: boolean;
}

export interface Scenario {
  /** Keyed `submit`, `fleet`, `report.worse`, `report.render`. */
  uv?: Record<string, Reply>;
  gh?: {
    exit?: number;
    /** Run id to the files its state artifact holds. */
    artifacts?: Record<string, Record<string, string>>;
  };
}

export interface Call {
  tool: 'uv' | 'gh';
  name: string;
  argv: string[];
  env: Record<string, string>;
}

const PRELUDE = `
const fs = require('node:fs');
const path = require('node:path');
const bin = path.dirname(process.argv[1]);
const scenario = JSON.parse(fs.readFileSync(path.join(bin, 'scenario.json'), 'utf8'));
const argv = process.argv.slice(2);
const record = (tool, name) =>
  fs.appendFileSync(path.join(bin, 'calls.jsonl'), JSON.stringify({ tool, name, argv, env: process.env }) + '\\n');
const write = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
`;

const UV = `
const script = path.basename(argv[2]);
const name = script === 'report.py' ? 'report.' + argv[3] : script.replace('.py', '');
record('uv', name);
const reply = scenario.uv?.[name] ?? { exit: 2, stderr: 'no reply scripted for ' + name };
for (const [file, content] of Object.entries(reply.files ?? {})) write(file, content);
if (reply.hangs) require('node:child_process').spawnSync('/bin/sleep', ['20'], { stdio: 'inherit' });
process.stdout.write(reply.stdout ?? '');
process.stderr.write(reply.stderr ?? '');
process.exitCode = reply.exit ?? 0;
`;

const GH = `
record('gh', argv.slice(0, 2).join(' '));
const files = scenario.gh?.artifacts?.[argv[2]];
const named = argv.includes('--name') ? argv[argv.indexOf('--name') + 1] : null;
if (scenario.gh?.exit || !files || (named && named !== 'search-presence-state')) {
  process.stderr.write('no artifact found\\n');
  process.exitCode = scenario.gh?.exit ?? 1;
} else {
  const dir = argv[argv.indexOf('--dir') + 1];
  // Without --name, \`gh\` puts each artifact in a folder named after it.
  const into = named ? dir : path.join(dir, 'search-presence-state');
  for (const [file, content] of Object.entries(files)) write(path.join(into, file), content);
}
`;

export function fakeBin(dir: string) {
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of [
    ['uv', UV],
    ['gh', GH],
  ] as const) {
    const path = join(dir, name);
    writeFileSync(path, `#!${process.execPath}\n${PRELUDE}${body}`);
    chmodSync(path, 0o755);
  }
  const set = (scenario: Scenario) => writeFileSync(join(dir, 'scenario.json'), JSON.stringify(scenario));
  set({});
  return {
    dir,
    set,
    calls(): Call[] {
      const log = join(dir, 'calls.jsonl');
      if (!existsSync(log)) return [];
      return readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as Call);
    },
  };
}
