// scripts/release/postflight.sh's purge gate confirms the skill package an
// environment serves after its cache purge: the record's version is the one at
// HEAD, the archive hashes to the record's digest with no Content-Encoding, the
// agent-skills index names the same archive, and the version pointer equals the
// version. A local server answers for the environment through --prod-url.

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const HEAD_VERSION = Bun.spawnSync(['git', 'show', 'HEAD:skill/agent-native-cli/VERSION'], { cwd: REPO_ROOT })
  .stdout.toString()
  .trim();
const ARCHIVE_PATH = `/.well-known/agent-skills/agent-native-cli/${HEAD_VERSION}.tar.gz`;
const BYTES = new TextEncoder().encode('archive bytes');
const DIGEST = `sha256:${createHash('sha256').update(BYTES).digest('hex')}`;
const URL_IN_RECORD = `https://anc.dev${ARCHIVE_PATH}`;

interface Served {
  version: string;
  digest: string;
  archive: Uint8Array<ArrayBuffer>;
  archiveHeaders: Record<string, string>;
  indexEntry: { name: string; url: string; digest: string };
  pointer: string;
}

function good(): Served {
  return {
    version: HEAD_VERSION,
    digest: DIGEST,
    archive: BYTES,
    archiveHeaders: { 'content-type': 'application/gzip' },
    indexEntry: { name: 'agent-native-cli', url: URL_IN_RECORD, digest: DIGEST },
    pointer: `${HEAD_VERSION}\n`,
  };
}

let served = good();
let server: ReturnType<typeof Bun.serve> | null = null;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/skill.json') {
        return Response.json({ version: served.version, source: { url: URL_IN_RECORD, digest: served.digest } });
      }
      if (pathname === ARCHIVE_PATH) return new Response(served.archive, { headers: served.archiveHeaders });
      if (pathname === '/.well-known/agent-skills/index.json') return Response.json({ skills: [served.indexEntry] });
      if (pathname === '/.well-known/agent-skills/agent-native-cli/VERSION') return new Response(served.pointer);
      return new Response('not found', { status: 404 });
    },
  });
});

afterAll(() => {
  server?.stop(true);
});

async function purge(
  overrides: Partial<Served> = {},
  baseUrl = `http://127.0.0.1:${server?.port}`,
): Promise<{ status: number; output: string }> {
  served = { ...good(), ...overrides };
  const proc = Bun.spawn(
    ['bash', join(REPO_ROOT, 'scripts/release/postflight.sh'), '--env', 'prod', '--prod-url', baseUrl, 'purge'],
    { cwd: REPO_ROOT, env: { ...process.env, NO_COLOR: '1' }, stdout: 'pipe', stderr: 'pipe' },
  );
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  return { status: await proc.exited, output: out + err };
}

describe('postflight purge gate', () => {
  test('passes a purged environment: version, archive digest, no Content-Encoding, index entry, pointer', async () => {
    const { status, output } = await purge();
    expect(output).toContain(`version ${HEAD_VERSION} matches skill/agent-native-cli/VERSION`);
    expect(output).toContain('✓ archive at');
    expect(output).toContain('hashes to the record digest');
    expect(output).toContain('✓ archive answers with no Content-Encoding');
    expect(output).toContain('✓ agent-skills index entry equals the record');
    expect(output).toContain(`✓ version pointer equals the record version (${HEAD_VERSION})`);
    expect(status).toBe(0);
  });

  test('fails when the record cannot be read, so an unreachable origin never reads as a clean release', async () => {
    const { status, output } = await purge({}, 'http://127.0.0.1:1');
    expect(output).toContain('✗ skill.json served vs source');
    expect(output).toContain('could not read');
    expect(status).toBe(1);
  });

  test('fails a record whose version is not the one at HEAD', async () => {
    const { status, output } = await purge({ version: '0.0.1' });
    expect(output).toContain('version drift');
    expect(status).toBe(1);
  });

  test('fails an archive that does not hash to the record digest', async () => {
    const { status, output } = await purge({ archive: new TextEncoder().encode('other bytes') });
    expect(output).toContain('✗ skill archive digest');
    expect(status).toBe(1);
  });

  test('fails an archive served with a Content-Encoding', async () => {
    const { status, output } = await purge({
      archiveHeaders: { 'content-type': 'application/gzip', 'content-encoding': 'gzip' },
    });
    expect(output).toContain('✗ skill archive Content-Encoding');
    expect(status).toBe(1);
  });

  test('fails an index entry that names another digest', async () => {
    const { status, output } = await purge({
      indexEntry: { name: 'agent-native-cli', url: URL_IN_RECORD, digest: 'sha256:other' },
    });
    expect(output).toContain('✗ agent-skills index entry');
    expect(status).toBe(1);
  });

  test('fails a version pointer that names another version', async () => {
    const { status, output } = await purge({ pointer: '0.0.1\n' });
    expect(output).toContain('✗ skill version pointer');
    expect(status).toBe(1);
  });
});
