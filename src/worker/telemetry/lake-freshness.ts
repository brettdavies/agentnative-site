// Daily telemetry-lake freshness check. Lists the lake bucket through the
// Worker binding, compares the newest sink-written data file's age to the
// stall threshold, and alerts the operator through the KV-deduped email
// path on breach. Worker-path reads only — the CLI read path can serve
// stale copies, so it cannot witness freshness. Best-effort like the other
// scheduled paths: nothing here throws into the cron.

import { type NotifyEnv, notifyFailure } from '../notify';
import { emitLog, type LogFields } from './log';

export interface LakeFreshnessEnv extends NotifyEnv {
  TELEMETRY_LAKE?: R2Bucket;
  TELEMETRY_ENVIRONMENT?: string;
}

export const LAKE_FRESHNESS_CRON = '0 6 * * *';

const HOUR_MS = 3_600_000;

// A full day with no delivery is a stall; the daily cron bounds detection
// at under 48 hours against the live layer's 7-day loss window.
export const LAKE_STALE_THRESHOLD_MS = 24 * HOUR_MS;

// Freshness is measured over the data files the sink wrote: catalog
// compaction rewrites old data into `compacted-` files in a day folder under
// `data/` with fresh timestamps, and metadata files change on every commit,
// so either would read young during a real stall. Both lake buckets hold only
// catalog data under this root, and the data-file rule scopes the rest.
// Empty is the unrecorded sentinel: the check renders no verdict rather than
// trust a whole-bucket listing.
export const LAKE_INGEST_PREFIX = '__r2_data_catalog/';

const COMPACTED_FILE_PREFIX = 'compacted-';

function isSinkDataFile(key: string): boolean {
  const segments = key.split('/');
  const file = segments[segments.length - 1];
  return segments[segments.length - 2] === 'data' && !file.startsWith(COMPACTED_FILE_PREFIX);
}

async function newestUploadedMs(bucket: R2Bucket, prefix: string): Promise<number | null> {
  let newest: number | null = null;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    for (const obj of page.objects) {
      if (!isSinkDataFile(obj.key)) continue;
      const uploaded = obj.uploaded.getTime();
      if (newest === null || uploaded > newest) newest = uploaded;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return newest;
}

export async function runLakeFreshnessCheck(
  env: LakeFreshnessEnv,
  now = Date.now(),
  prefix = LAKE_INGEST_PREFIX,
): Promise<void> {
  const environment = env.TELEMETRY_ENVIRONMENT ?? 'unset';
  const emit = (fields: LogFields): void => {
    emitLog({ scope: 'telemetry.lake-freshness' }, { environment, ...fields });
  };

  if (!env.TELEMETRY_LAKE) {
    emit({ error: 'lake_binding_missing', newest_age_ms: null, stale: null, notify: 'skipped' });
    return;
  }

  if (prefix === '') {
    emit({ error: 'ingest_prefix_unrecorded', newest_age_ms: null, stale: null, notify: 'skipped' });
    return;
  }

  let newest: number | null;
  try {
    newest = await newestUploadedMs(env.TELEMETRY_LAKE, prefix);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // A check that cannot list the lake is itself an operational failure:
    // silently skipping would hide a stall behind the very error that may
    // accompany it, so production alerts on the broken check too.
    let notify = 'log-only';
    if (environment === 'production') {
      notify = await notifyFailure(env, {
        key: 'telemetry-lake-check-failed',
        subject: `telemetry lake freshness check failing (${environment})`,
        text: `The ${environment} telemetry-lake freshness check cannot list the lake bucket: ${message}.`,
      });
    }
    emit({ error: message, newest_age_ms: null, stale: null, notify });
    return;
  }

  const newestAgeMs = newest === null ? null : now - newest;
  // An empty listing is a stall too: a sink that has never delivered.
  const stale = newestAgeMs === null || newestAgeMs > LAKE_STALE_THRESHOLD_MS;
  let notify = 'skipped';
  if (stale) {
    if (environment === 'production') {
      const ageText =
        newestAgeMs === null
          ? 'no sink data files under the ingest prefix (the sink has never delivered)'
          : `the newest sink data file is ${Math.round(newestAgeMs / HOUR_MS)}h old ` +
            `(threshold ${LAKE_STALE_THRESHOLD_MS / HOUR_MS}h)`;
      notify = await notifyFailure(env, {
        key: 'telemetry-lake-stale',
        subject: `telemetry lake stale (${environment})`,
        text: `The ${environment} telemetry-lake export looks stalled: ${ageText}.`,
      });
    } else {
      // Off production the breach is log-only: the staging lake is
      // legitimately quiet most days, and routine staging alerts would
      // train the operator to ignore the production key.
      notify = 'log-only';
    }
  }
  emit({ newest_age_ms: newestAgeMs, stale, notify });
}
