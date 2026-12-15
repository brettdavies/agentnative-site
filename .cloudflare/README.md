# Cloudflare config export

`telemetry-lake/<environment>/` holds the live Cloudflare configuration of each telemetry-lake chain: the Pipelines
stream, sink, and pipeline SQL, the Logpush job, and the catalog maintenance settings.

Nothing here is applied to Cloudflare. The files are an export of live state, so a reviewer reads the Logpush field
allowlist, the script filter, and the pipeline SQL in a diff instead of in the dashboard. Token values, account and zone
identifiers, and the stream ingest host are not in the export: the script builds each file from named fields and refuses
to write when an identifier-shaped string reaches the output.

Refresh one environment after a change to its live resources:

```bash
CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... scripts/ops/export-telemetry-lake.sh <staging|production>
```

The token needs read access to Pipelines, Logs, and the R2 catalog. Its permission sets, and the steps that change the
live resources, are in [`docs/runbooks/sitewide-analytics.md`](../docs/runbooks/sitewide-analytics.md).
