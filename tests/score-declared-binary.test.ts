// An npm or bun install is audited under a command its package.json `bin`
// declares. The install command reads the installed package's `bin` and prints
// one `DETECTED_BINARY=<name>` line per declared command; runScore keeps the
// requested name when the package declares it, takes the one declared command
// otherwise, and ends in chain_resolved_no_binary_produced in every other case.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InstallSpec } from '../src/worker/score/discover-binary';
import { type ContainerLike, type ExecLike, score } from '../src/worker/score/sandbox-exec';
import { ANC_VERSION, SPEC_VERSION } from '../src/worker/spec-version.gen';
import { plainCommand } from './helpers/sandbox-command';
import { validScorecard } from './helpers/scorecard-fixture';

const SCORECARD = JSON.stringify(
  validScorecard({ spec_version: SPEC_VERSION, tool: { name: 'hono', binary: 'hono', version: '1.0.0' } }),
);
const NPM_ROOT = '/home/anc-audit/.local/lib/node_modules';
const BUN_ROOT = '/home/anc-audit/.local/install/global/node_modules';
const INSTALL_OUTPUT_TO_STDERR = ' >&2 && ';

const ok = (stdout = ''): ExecLike => ({ success: true, stdout, stderr: '' });
const markers = (...names: string[]): string => names.map((n) => `DETECTED_BINARY=${n}\n`).join('');

const isInstall = (plain: string): boolean => plain.startsWith('npm install ') || plain.startsWith('bun add ');

function record(installStdout: string): { stub: ContainerLike; commands: string[] } {
  const commands: string[] = [];
  const stub: ContainerLike = {
    async setOutboundHandler(): Promise<void> {},
    async exec(command: string): Promise<ExecLike> {
      const plain = plainCommand(command);
      commands.push(plain);
      if (isInstall(plain)) return ok(installStdout);
      if (plain.startsWith('which ')) return ok('/home/anc-audit/.local/bin/hono\n');
      if (plain === 'anc --version') return ok(`anc ${ANC_VERSION}\n`);
      if (plain.startsWith('anc audit ')) return ok(SCORECARD);
      return ok();
    },
  };
  return { stub, commands };
}

const NPM_HONO: InstallSpec = { pm: 'npm', package: '@hono/cli@1.0.0', binary: '@hono/cli@1.0.0' };
const BUN_HONO: InstallSpec = { pm: 'bun', package: '@hono/cli', binary: '@hono/cli' };

async function installCommandOf(spec: InstallSpec): Promise<string> {
  const { stub, commands } = record(markers('hono'));
  await score(stub, spec);
  const install = commands.find(isInstall);
  if (install === undefined) throw new Error('no install command ran');
  return install;
}

describe('the install command reads the commands the installed package declares', () => {
  test.each([
    [
      'npm, scoped and versioned',
      NPM_HONO,
      "npm install -g --ignore-scripts --git=/bin/false '@hono/cli@1.0.0'",
      `${NPM_ROOT}/@hono/cli`,
    ],
    [
      'npm, unscoped and versioned',
      { pm: 'npm', package: 'cowsay@latest', binary: 'cowsay@latest' },
      "npm install -g --ignore-scripts --git=/bin/false 'cowsay@latest'",
      `${NPM_ROOT}/cowsay`,
    ],
    ['bun, scoped', BUN_HONO, "bun add -g --ignore-scripts '@hono/cli'", `${BUN_ROOT}/@hono/cli`],
    [
      'bun, unscoped and versioned',
      { pm: 'bun', package: 'cowsay@1.6.0', binary: 'cowsay@1.6.0' },
      "bun add -g --ignore-scripts 'cowsay@1.6.0'",
      `${BUN_ROOT}/cowsay`,
    ],
  ] as const)('%s', async (_label, spec, install, packageDir) => {
    const command = await installCommandOf(spec as InstallSpec);
    expect(command.startsWith(`${install}${INSTALL_OUTPUT_TO_STDERR}node -e `)).toBe(true);
    expect(command.endsWith(` '${packageDir}'`)).toBe(true);
  });
});

describe('npm and bun installs are audited under a declared command', () => {
  test.each([
    ['npm', NPM_HONO],
    ['bun', BUN_HONO],
  ] as const)('%s: the one declared command is the binary (@hono/cli declares hono)', async (_pm, spec) => {
    const { stub, commands } = record(markers('hono'));
    const result = await score(stub, spec);
    expect(result.ok).toBe(true);
    expect(commands).toContain("which 'hono'");
    expect(commands.find((c) => c.startsWith('anc audit '))).toContain("--command 'hono'");
  });

  test.each([
    ['cowsay', ['cowsay', 'cowthink']],
    ['vercel', ['vc', 'vercel']],
  ] as const)('%s: a requested name the package declares among several is kept', async (name, declared) => {
    const { stub, commands } = record(markers(...declared));
    const result = await score(stub, { pm: 'npm', package: name, binary: name });
    expect(result.ok).toBe(true);
    expect(commands).toContain(`which '${name}'`);
  });

  test('several declared commands without the requested name end with no binary, naming them', async () => {
    const { stub, commands } = record(markers('ni', 'nr'));
    const result = await score(stub, { pm: 'bun', package: '@antfu/ni', binary: '@antfu/ni' });
    expect(result).toEqual({
      ok: false,
      error: 'chain_resolved_no_binary_produced',
      details: 'binary=@antfu/ni; declared commands: ni, nr',
    });
    expect(commands.filter((c) => c.startsWith('which ') || c.startsWith('anc audit '))).toEqual([]);
  });

  test('a package that declares no command ends with no binary', async () => {
    const { stub, commands } = record('');
    const result = await score(stub, { pm: 'npm', package: 'left-pad', binary: 'left-pad' });
    expect(result).toEqual({
      ok: false,
      error: 'chain_resolved_no_binary_produced',
      details: 'binary=left-pad; declared commands: none',
    });
    expect(commands.filter((c) => c.startsWith('which '))).toEqual([]);
  });

  test.each([
    ['a space', 'hono cli'],
    ['a path', '../hono'],
    ['a quote', "hono'x"],
    ['command substitution', '$(hono)'],
    ['more than 64 characters', 'h'.repeat(65)],
    ['a leading hyphen', '-a'],
    ['a leading dot', '.hono'],
    ['only a dot', '.'],
    ['only two dots', '..'],
  ])('a declared command name with %s is not used', async (_label, name) => {
    const { stub, commands } = record(markers(name));
    const result = await score(stub, NPM_HONO);
    expect(result).toEqual({
      ok: false,
      error: 'chain_resolved_no_binary_produced',
      details: 'binary=@hono/cli@1.0.0; declared commands: (name not accepted)',
    });
    expect(commands.filter((c) => c.startsWith('which ') || c.startsWith('anc audit '))).toEqual([]);
  });

  test("a package declaring only the auditor's name is not audited under it", async () => {
    const { stub, commands } = record(markers('anc'));
    const result = await score(stub, BUN_HONO);
    expect(result).toEqual({
      ok: false,
      error: 'chain_resolved_no_binary_produced',
      details: 'binary=@hono/cli; declared commands: anc. The name anc is reserved.',
    });
    expect(commands.filter((c) => c.startsWith('which '))).toEqual([]);
  });
});

// Runs the reader the install command carries under node, against package.json
// fixtures, and audits each fixture's real output.
describe('the declared-command reader, run against package.json fixtures', () => {
  const root = mkdtempSync(join(tmpdir(), 'anc-declared-binary-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  function fixture(dir: string, manifest: Record<string, unknown>): string {
    const path = join(root, dir);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'package.json'), JSON.stringify(manifest));
    return path;
  }

  // The reader the install command runs after the install, pointed at `packageDir`.
  async function readerFor(spec: InstallSpec, packageDir: string): Promise<string> {
    const install = await installCommandOf(spec);
    const at = install.indexOf(INSTALL_OUTPUT_TO_STDERR);
    expect(at).toBeGreaterThan(-1);
    const reader = install.slice(at + INSTALL_OUTPUT_TO_STDERR.length).replace(/ '[^']*'$/, '');
    return `${reader} '${packageDir}'`;
  }

  async function readerOutput(spec: InstallSpec, packageDir: string): Promise<string> {
    const run = Bun.spawnSync(['bash', '-c', await readerFor(spec, packageDir)]);
    expect(run.exitCode).toBe(0);
    return run.stdout.toString();
  }

  test.each([
    ['scoped, object bin of one key', { name: '@hono/cli', bin: { hono: 'dist/cli.js' } }, ['hono']],
    ['scoped, string bin', { name: '@fixture/strbin', bin: 'cli.js' }, ['strbin']],
    ['unscoped, string bin', { name: 'strbin-cli', bin: './cli.js' }, ['strbin-cli']],
    ['several keys', { name: 'cowsay', bin: { cowsay: 'cli.js', cowthink: 'cli.js' } }, ['cowsay', 'cowthink']],
    ['no bin', { name: 'left-pad' }, []],
  ] as const)('%s', async (label, manifest, expected) => {
    const dir = fixture(label.replaceAll(/\W+/g, '-'), manifest);
    for (const spec of [NPM_HONO, BUN_HONO]) {
      const stdout = await readerOutput(spec, dir);
      expect(stdout).toBe(markers(...expected));
    }
  });

  test('a fixture read by the reader is audited under its declared command', async () => {
    const dir = fixture('hono-end-to-end', { name: '@hono/cli', bin: { hono: 'dist/cli.js' } });
    const stdout = await readerOutput(NPM_HONO, dir);
    const { stub, commands } = record(stdout);
    const result = await score(stub, NPM_HONO);
    expect(result.ok).toBe(true);
    expect(commands).toContain("which 'hono'");
  });

  test.each([
    ['a trailing space', 'git '],
    ['a leading space', ' git'],
    ['a line break', 'git\nfoo'],
    ['a carriage return and line break', 'git\r\nfoo'],
  ])('a declared key with %s is checked as declared, and not used', async (label, key) => {
    const dir = fixture(`key-${label.replaceAll(/\W+/g, '-')}`, { name: 'tool', bin: { [key]: 'cli.js' } });
    const stdout = await readerOutput(NPM_HONO, dir);
    const { stub, commands } = record(stdout);
    const result = await score(stub, NPM_HONO);
    expect(result).toEqual({
      ok: false,
      error: 'chain_resolved_no_binary_produced',
      details: 'binary=@hono/cli@1.0.0; declared commands: (name not accepted)',
    });
    expect(commands.filter((c) => c.startsWith('which ') || c.startsWith('anc audit '))).toEqual([]);
  });

  test('a package.json the reader cannot read fails the install', async () => {
    const run = Bun.spawnSync(['bash', '-c', await readerFor(NPM_HONO, join(root, 'absent'))]);
    expect(run.exitCode).not.toBe(0);
    expect(run.stdout.toString()).toBe('');
  });
});
