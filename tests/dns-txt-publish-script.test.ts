// scripts/dns-txt/publish.sh against a stubbed `curl` on PATH: the records it
// creates, updates or refuses to touch, and the reason line each refusal ends
// with. The script is never run against the Cloudflare API in a test.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/workflows';

const PUBLISH = join(REPO_ROOT, 'scripts/dns-txt/publish.sh');
const TOKEN = 'test-token-value-1234';
const ZONE = 'zone-abc';
const PROOF = 'v=MCPv1; k=ed25519; p=PUBLICKEY';

// Answers GET with $STUB/listing.json and any write with $STUB/write.json, and records "METHOD URL BODY".
const CURL_STUB = `#!/usr/bin/env bash
set -euo pipefail
method=GET
body=""
url=""
echo "$1" >>"$STUB/first-args"
while [[ $# -gt 0 ]]; do
  case "$1" in
    -X) method="$2"; shift 2 ;;
    -d) body="$2"; shift 2 ;;
    -H) shift 2 ;;
    -K) cat >"$STUB/config"; shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
echo "$method $url $body" >>"$STUB/calls"
if [[ -f "$STUB/curl-fails" ]]; then echo "curl: (6) Could not resolve host" >&2; exit 6; fi
if [[ "$method" == GET ]]; then cat "$STUB/listing.json"; else cat "$STUB/write.json"; fi
`;

let stub: string;

type DnsRecord = { id: string; type: string; name: string; content: string };

function listing(records: DnsRecord[]): void {
  writeFileSync(join(stub, 'listing.json'), JSON.stringify({ success: true, errors: [], result: records }));
}

function txt(id: string, content: string, name = 'anc.dev'): DnsRecord {
  return { id, type: 'TXT', name, content };
}

function publish(
  env: Record<string, string | undefined> = {},
  args: string[] = ['anc.dev', 'v=MCPv1;', PROOF],
): { status: number | null; out: string; calls: string[] } {
  const base: Record<string, string | undefined> = {
    ...process.env,
    STUB: stub,
    PATH: `${join(stub, 'bin')}:${process.env.PATH}`,
    CLOUDFLARE_API_TOKEN: TOKEN,
    CLOUDFLARE_ZONE_ID: ZONE,
  };
  const proc = Bun.spawnSync(['bash', PUBLISH, ...args], { env: { ...base, ...env } as Record<string, string> });
  const calls = existsSync(join(stub, 'calls')) ? readFileSync(join(stub, 'calls'), 'utf8').trim().split('\n') : [];
  return { status: proc.exitCode, out: proc.stdout.toString() + proc.stderr.toString(), calls };
}

const writes = (calls: string[]) => calls.filter((call) => !call.startsWith('GET '));

beforeEach(() => {
  stub = mkdtempSync(join(tmpdir(), 'dns-txt-'));
  mkdirSync(join(stub, 'bin'));
  writeFileSync(join(stub, 'bin', 'curl'), CURL_STUB);
  chmodSync(join(stub, 'bin', 'curl'), 0o755);
  writeFileSync(join(stub, 'write.json'), JSON.stringify({ success: true, errors: [], result: {} }));
});

afterEach(() => rmSync(stub, { recursive: true, force: true }));

describe('scripts/dns-txt/publish.sh', () => {
  test('creates one record and writes nothing else when the apex holds other TXT records', () => {
    listing([
      txt('id-google', 'google-site-verification=abc'),
      txt('id-spf', '"v=spf1 include:_spf.mx.cloudflare.net ~all"'),
    ]);
    const run = publish();
    expect(run.status).toBe(0);
    expect(run.out).toContain('created TXT anc.dev');
    expect(writes(run.calls)).toHaveLength(1);
    expect(writes(run.calls)[0]).toStartWith(`POST https://api.cloudflare.com/client/v4/zones/${ZONE}/dns_records `);
    expect(JSON.parse(writes(run.calls)[0].split(' ').slice(2).join(' '))).toEqual({
      type: 'TXT',
      name: 'anc.dev',
      content: PROOF,
      ttl: 1,
    });
  });

  test('lists only the TXT records at the name', () => {
    listing([]);
    const run = publish();
    expect(run.calls[0]).toBe(
      `GET https://api.cloudflare.com/client/v4/zones/${ZONE}/dns_records?type=TXT&name=anc.dev&per_page=1000 `,
    );
  });

  test('updates the one matching record by id and no other', () => {
    listing([txt('id-google', 'google-site-verification=abc'), txt('id-proof', 'v=MCPv1; k=ed25519; p=OLD')]);
    const run = publish();
    expect(run.status).toBe(0);
    expect(run.out).toContain('updated TXT anc.dev (id-proof)');
    expect(writes(run.calls)).toHaveLength(1);
    expect(writes(run.calls)[0]).toStartWith(
      `PUT https://api.cloudflare.com/client/v4/zones/${ZONE}/dns_records/id-proof `,
    );
  });

  test('a matching record stored inside double quotes is updated, and nothing is created', () => {
    listing([txt('id-quoted', '"v=MCPv1; k=ed25519; p=OLD"')]);
    const run = publish();
    expect(run.status).toBe(0);
    expect(writes(run.calls).map((call) => call.split(' ')[0])).toEqual(['PUT']);
    expect(run.calls.some((call) => call.startsWith('POST '))).toBe(false);
  });

  test('two matching records stop the run with ambiguous-match, name both ids, and write nothing', () => {
    listing([txt('id-one', 'v=MCPv1; p=A'), txt('id-two', '"v=MCPv1; p=B"'), txt('id-other', 'unrelated')]);
    const run = publish();
    expect(run.status).toBe(3);
    expect(run.out).toContain('reason: ambiguous-match');
    expect(run.out).toContain('id-one');
    expect(run.out).toContain('id-two');
    expect(run.out).not.toContain('id-other');
    expect(run.out).toContain('next: ');
    expect(writes(run.calls)).toEqual([]);
  });

  test('a Cloudflare error body is printed with cloudflare-error, and a failed write leaves a rerun safe', () => {
    listing([]);
    writeFileSync(
      join(stub, 'write.json'),
      JSON.stringify({ success: false, errors: [{ code: 9109, message: 'Invalid access token' }], result: null }),
    );
    const run = publish();
    expect(run.status).toBe(4);
    expect(run.out).toContain('reason: cloudflare-error');
    expect(run.out).toContain('Invalid access token');
    expect(run.out).toContain('a rerun is safe');
  });

  test('a refused listing is a cloudflare-error before any write', () => {
    writeFileSync(
      join(stub, 'listing.json'),
      JSON.stringify({ success: false, errors: [{ message: 'Zone not found' }] }),
    );
    const run = publish();
    expect(run.status).toBe(4);
    expect(run.out).toContain('Zone not found');
    expect(writes(run.calls)).toEqual([]);
  });

  test('a call that does not complete, or an answer that is not JSON, is a cloudflare-error', () => {
    writeFileSync(join(stub, 'curl-fails'), '');
    const failed = publish();
    expect(failed.status).toBe(4);
    expect(failed.out).toContain('reason: cloudflare-error');
    rmSync(join(stub, 'curl-fails'));
    writeFileSync(join(stub, 'listing.json'), '<html>502 Bad Gateway</html>');
    const html = publish();
    expect(html.status).toBe(4);
    expect(html.out).toContain('did not return JSON');
    expect(html.out).toContain('502 Bad Gateway');
  });

  test.each([
    ['CLOUDFLARE_API_TOKEN', { CLOUDFLARE_API_TOKEN: '' }],
    ['CLOUDFLARE_ZONE_ID', { CLOUDFLARE_ZONE_ID: '' }],
  ])('%s unset is missing-input before any API call, naming the variable', (name, env) => {
    const run = publish(env);
    expect(run.status).toBe(2);
    expect(run.out).toContain('reason: missing-input');
    expect(run.out).toContain(name);
    expect(run.calls).toEqual([]);
  });

  test.each([
    ['name', ['', 'v=MCPv1;', PROOF]],
    ['prefix', ['anc.dev', '', PROOF]],
    ['content', ['anc.dev', 'v=MCPv1;']],
  ])('a missing %s argument is missing-input before any API call, naming the argument', (argument, args) => {
    const run = publish({}, args);
    expect(run.status).toBe(2);
    expect(run.out).toContain('reason: missing-input');
    expect(run.out).toContain(`the ${argument} argument is missing`);
    expect(run.calls).toEqual([]);
  });

  test('a content that does not start with the prefix is invalid-input, so a rerun cannot add a second record', () => {
    const run = publish({}, ['anc.dev', 'v=MCPv1;', `token=NEW; ${PROOF}`]);
    expect(run.status).toBe(2);
    expect(run.out).toContain('reason: invalid-input');
    expect(run.out).toContain('does not start with the prefix');
    expect(run.calls).toEqual([]);
  });

  test.each(['_glama-claim', 'anc.dev.', 'anc.dev&match=any', '{a,b}.anc.dev', '@', '.anc.dev', 'a..anc.dev'])(
    'the name %p is not a full record name and is invalid-input before any API call',
    (name) => {
      const run = publish({}, [name, 'v=MCPv1;', PROOF]);
      expect(run.status).toBe(2);
      expect(run.out).toContain('reason: invalid-input');
      expect(run.calls).toEqual([]);
    },
  );

  test('a record at another name, or of another type, is never matched', () => {
    listing([
      txt('id-other-name', 'v=MCPv1; p=OTHER', '_dmarc.anc.dev'),
      { id: 'id-a', type: 'A', name: 'anc.dev', content: 'v=MCPv1; 192.0.2.1' },
    ]);
    const run = publish();
    expect(run.status).toBe(0);
    expect(writes(run.calls).map((call) => call.split(' ')[0])).toEqual(['POST']);
  });

  test('curl runs with -q first, so a curlrc cannot add options to a call that carries the token', () => {
    listing([]);
    publish();
    const firsts = readFileSync(join(stub, 'first-args'), 'utf8').trim().split('\n');
    expect(firsts.length).toBeGreaterThan(0);
    expect(new Set(firsts)).toEqual(new Set(['-q']));
  });

  test('the zone id never appears in a refusal', () => {
    writeFileSync(
      join(stub, 'listing.json'),
      JSON.stringify({ success: false, errors: [{ message: 'Zone not found' }] }),
    );
    const run = publish();
    expect(run.status).toBe(4);
    expect(run.out).toContain('<zone-id>');
    expect(run.out).not.toContain(ZONE);
  });

  test('the token reaches curl through its config and never through an argument or an output line', () => {
    listing([]);
    const run = publish();
    expect(run.calls.join('\n')).not.toContain(TOKEN);
    expect(run.out).not.toContain(TOKEN);
    expect(readFileSync(join(stub, 'config'), 'utf8')).toContain(`Authorization: Bearer ${TOKEN}`);
  });
});
