// scripts/ops/export-telemetry-lake.sh turns live Cloudflare state into files that are committed. Its contract is
// what it leaves out: every output is built from named fields, so a credential, an identifier, or a field the API
// adds later never reaches the repo. A stand-in `curl` on PATH serves fixtures that carry tripwire values, and the
// script runs from a copy in a temp tree so it cannot touch the committed export.

import { afterEach, describe, expect, test } from 'bun:test';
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

const TOKEN = 'TESTTOKEN-not-a-real-credential';
const ACCOUNT = 'acct-test';
const HEX = '0123456789abcdef0123456789abcdef';
const EXPORT_FILES = ['catalog.json', 'logpush-job.json', 'pipeline.sql', 'sink.json', 'stream.json'];

const SQL =
  'INSERT INTO anc_telemetry_staging_sink\nSELECT\n  "EventTimestampMs",\n  "ScriptName"\nFROM anc_telemetry_staging_stream\nWHERE\n  "ScriptName" = \'agentnative-site-staging\'';

interface Fixtures {
  streams: unknown;
  sinks: unknown;
  pipelines: unknown;
  jobs: unknown;
  catalog: unknown;
}

function page(result: unknown[]): unknown {
  return {
    success: true,
    errors: [],
    result,
    result_info: { count: result.length, page: 1, per_page: 25, total_count: result.length },
  };
}

function fixtures(): Fixtures {
  return {
    streams: page([
      {
        id: HEX,
        name: 'anc_telemetry_staging_stream',
        endpoint: `https://${HEX}.ingest.cloudflare.com`,
        token: 'TRIPWIRE-stream-token',
        created_at: '2026-12-15T13:55:09Z',
        format: { type: 'json', timestamp_format: 'rfc3339', tripwire: 'TRIPWIRE-format' },
        http: { enabled: true, authentication: true, cors: {} },
        worker_binding: { enabled: true },
        schema: {
          fields: [
            { name: 'EventType', type: 'string', required: false, tripwire: 'TRIPWIRE-field' },
            { name: 'Logs', type: 'list', required: false, items: { name: 'item', type: 'json', required: false } },
          ],
        },
      },
      { id: 'other', name: 'some_other_stream', token: 'TRIPWIRE-other-stream' },
    ]),
    sinks: page([
      {
        id: HEX,
        name: 'anc_telemetry_staging_sink',
        type: 'r2_data_catalog',
        format: { type: 'parquet', compression: 'zstd', tripwire: 'TRIPWIRE-sink-format' },
        config: {
          bucket: 'anc-telemetry-lake-staging',
          namespace: 'telemetry',
          table_name: 'trace_events',
          token: 'TRIPWIRE-sink-token',
          rolling_policy: { file_size_bytes: 104857600, interval_seconds: 300, tripwire: 'TRIPWIRE-policy' },
        },
      },
    ]),
    pipelines: page([{ id: HEX, name: 'anc_telemetry_staging', status: 'running', sql: SQL }]),
    jobs: page([
      {
        id: 1,
        name: 'some_other_job',
        dataset: 'http_requests',
        enabled: true,
        destination_conf: 'https://elsewhere.example/?x=TRIPWIRE-other-job',
      },
      {
        id: 2096281,
        name: 'anc_telemetry_staging',
        dataset: 'workers_trace_events',
        enabled: false,
        kind: '',
        frequency: 'high',
        max_upload_bytes: 5000000,
        max_upload_records: null,
        max_upload_interval_seconds: null,
        time_created: '2026-12-15T13:55:14Z',
        destination_name: `https://${HEX}.ingest.cloudflare.com?pipeline_id=${HEX}`,
        destination_conf: `https://${HEX}.ingest.cloudflare.com?pipeline_id=${HEX}&header_Authorization=Bearer TRIPWIRE-auth&header_X-Extra=TRIPWIRE-extra`,
        output_options: { field_names: ['EventTimestampMs', 'EventType'], timestamp_format: 'unixnano' },
        filter: '{"where":{"key":"ScriptName","operator":"eq","value":"agentnative-site-staging"}}',
      },
    ]),
    catalog: {
      success: true,
      errors: [],
      result: {
        credential_status: 'present',
        tripwire: 'TRIPWIRE-catalog',
        maintenance_config: {
          interval: '1h',
          tripwire: 'TRIPWIRE-maintenance',
          compaction: { state: 'enabled', target_size_mb: '128', tripwire: 'TRIPWIRE-compaction' },
          snapshot_expiration: {
            state: 'enabled',
            min_snapshots_to_keep: 10,
            max_snapshot_age: '7d',
            tripwire: 'TRIPWIRE-expiry',
          },
        },
      },
    },
  };
}

const STUB_CURL = `#!/usr/bin/env bash
# Serves the fixture for the URL in the -K config, and records argv apart from the config.
printf '%s\\n' "$*" >>"$STUB_DIR/argv.log"
cfgfile=""
while [ "$#" -gt 0 ]; do
  case "$1" in -K) cfgfile="$2"; shift 2 ;; *) shift ;; esac
done
cfg="$(cat "$cfgfile")"
printf '%s\\n' "$cfg" >>"$STUB_DIR/config.log"
url="$(printf '%s\\n' "$cfg" | sed -n 's/^url = "\\(.*\\)"$/\\1/p')"
case "$url" in
  */pipelines/v1/streams) cat "$STUB_DIR/streams.json" ;;
  */pipelines/v1/sinks) cat "$STUB_DIR/sinks.json" ;;
  */pipelines/v1/pipelines) cat "$STUB_DIR/pipelines.json" ;;
  */logpush/jobs) cat "$STUB_DIR/jobs.json" ;;
  */r2-catalog/*/maintenance-configs) cat "$STUB_DIR/catalog.json" ;;
  *) echo '{"success":false,"errors":[{"message":"stub: unexpected url"}]}' ;;
esac
`;

const workdirs: string[] = [];
afterEach(() => {
  for (const dir of workdirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Run {
  status: number;
  stderr: string;
  stdout: string;
  outDir: string;
  argv: string;
  config: string;
}

function run(opts: { fixtures?: Fixtures; env?: Record<string, string | undefined>; args?: string[] } = {}): Run {
  const root = mkdtempSync(join(tmpdir(), 'export-lake-'));
  workdirs.push(root);
  const stub = join(root, 'stub');
  const bin = join(root, 'bin');
  mkdirSync(stub);
  mkdirSync(bin);
  mkdirSync(join(root, 'scripts/ops'), { recursive: true });
  copyFileSync(
    join(REPO_ROOT, 'scripts/ops/export-telemetry-lake.sh'),
    join(root, 'scripts/ops/export-telemetry-lake.sh'),
  );
  const fx = opts.fixtures ?? fixtures();
  for (const [name, body] of Object.entries(fx)) writeFileSync(join(stub, `${name}.json`), JSON.stringify(body));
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
  const proc = Bun.spawnSync(
    ['bash', join(root, 'scripts/ops/export-telemetry-lake.sh'), ...(opts.args ?? ['staging'])],
    {
      cwd: root,
      env: Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined)),
    },
  );
  return {
    status: proc.exitCode,
    stderr: proc.stderr.toString(),
    stdout: proc.stdout.toString(),
    outDir: join(root, '.cloudflare/telemetry-lake/staging'),
    argv: readFileSync(join(stub, 'argv.log'), 'utf8'),
    config: readFileSync(join(stub, 'config.log'), 'utf8'),
  };
}

function exported(r: Run): Record<string, string> {
  return Object.fromEntries(readdirSync(r.outDir).map((f) => [f, readFileSync(join(r.outDir, f), 'utf8')]));
}

describe('export-telemetry-lake writes only named fields', () => {
  test('writes the five files from the matching resources', () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(Object.keys(exported(r)).sort()).toEqual(EXPORT_FILES);
    const files = exported(r);
    expect(JSON.parse(files['stream.json'] ?? '').name).toBe('anc_telemetry_staging_stream');
    expect(JSON.parse(files['sink.json'] ?? '').config.bucket).toBe('anc-telemetry-lake-staging');
    expect(files['pipeline.sql']).toBe(`${SQL}\n`);
    expect(JSON.parse(files['logpush-job.json'] ?? '').output_options.field_names).toEqual([
      'EventTimestampMs',
      'EventType',
    ]);
    expect(JSON.parse(files['catalog.json'] ?? '').maintenance_config.compaction).toEqual({
      state: 'enabled',
      target_size_mb: '128',
    });
  });

  test('no tripwire value, identifier, or ingest host reaches any output', () => {
    const r = run();
    expect(r.status).toBe(0);
    const all = Object.values(exported(r)).join('\n');
    expect(all).not.toContain('TRIPWIRE');
    expect(all).not.toContain('Bearer');
    expect(all).not.toContain('ingest.cloudflare.com');
    expect(all).not.toMatch(/[0-9a-fA-F]{32}/);
    expect(all).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });

  test('the job destination keeps its query keys with placeholder values', () => {
    const r = run();
    const job = JSON.parse(exported(r)['logpush-job.json'] ?? '');
    expect(job.destination_conf).toBe(
      'https://<stream ingest host>?header_Authorization=<secret: stream token>&header_X-Extra=<redacted>&pipeline_id=<pipeline id>',
    );
  });

  test('the token and account id travel in the curl config, never on argv', () => {
    const r = run();
    expect(r.argv).not.toContain(TOKEN);
    expect(r.argv).not.toContain(ACCOUNT);
    expect(r.config).toContain(TOKEN);
    expect(r.config).toContain(ACCOUNT);
  });
});

describe('export-telemetry-lake refuses before writing', () => {
  test('an output option the script does not name stops the export', () => {
    const fx = fixtures();
    const jobs = fx.jobs as { result: Array<{ output_options?: Record<string, unknown> }> };
    const job = jobs.result[1];
    if (!job?.output_options) throw new Error('fixture shape');
    job.output_options.record_prefix = 'x';
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('unexpected-output-option');
    expect(r.stderr).toContain('record_prefix');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('a 32-hex string in a projected field stops the export', () => {
    const fx = fixtures();
    const pipelines = fx.pipelines as { result: Array<{ sql: string }> };
    const pipeline = pipelines.result[0];
    if (!pipeline) throw new Error('fixture shape');
    pipeline.sql = `${SQL}\n-- ${HEX}`;
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('identifier-in-output');
    expect(r.stderr).not.toContain(HEX);
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('a missing resource stops the export', () => {
    const fx = fixtures();
    fx.pipelines = page([]);
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('resource-not-found');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test.each([
    ['streams', 'stream.json'],
    ['sinks', 'sink.json'],
    ['pipelines', 'pipeline.sql'],
    ['jobs', 'logpush-job.json'],
    ['catalog', 'catalog.json'],
  ] as const)('a refused %s read stops the export with that one error and prints no token', (key, file) => {
    const fx = fixtures();
    fx[key] = { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null };
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('api-error');
    expect(r.stderr).toContain(file);
    expect(r.stderr).toContain('code 10000');
    expect(r.stderr).toContain('Authentication error');
    expect(r.stderr).not.toContain('resource-not-found');
    expect(r.stderr).not.toContain(TOKEN);
    expect(existsSync(r.outDir)).toBe(false);
  });

  test('a stream without the schema the export names stops with a reason, not a raw jq error', () => {
    const fx = fixtures();
    const streams = fx.streams as { result: Array<Record<string, unknown>> };
    const stream = streams.result[0];
    if (!stream) throw new Error('fixture shape');
    delete stream.schema;
    const r = run({ fixtures: fx });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('unexpected-shape');
    expect(r.stderr).toContain('stream.json');
    expect(r.stderr).toContain('next:');
    expect(r.stderr).not.toContain('jq: error');
    expect(existsSync(r.outDir)).toBe(false);
  });

  test.each([
    ['no environment', [], {}, 'invalid-environment'],
    ['an unknown environment', ['qa'], {}, 'invalid-environment'],
    ['no token', ['staging'], { CLOUDFLARE_API_TOKEN: '' }, 'missing-token'],
    ['no account id', ['staging'], { CLOUDFLARE_ACCOUNT_ID: '' }, 'missing-account-id'],
  ])('%s exits 3 with a reason and a next step', (_name, args, env, reason) => {
    const r = run({ args, env });
    expect(r.status).toBe(3);
    expect(r.stderr).toContain(reason);
    expect(r.stderr).toContain('next:');
    expect(existsSync(r.outDir)).toBe(false);
  });
});
