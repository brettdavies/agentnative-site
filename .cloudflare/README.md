# Cloudflare config export

`telemetry-lake/<environment>/` holds the live Cloudflare configuration of each telemetry-lake chain: the Pipelines
stream, sink, and pipeline SQL, the Logpush job, and the catalog maintenance settings. `anc-dev/` holds the anc.dev
zone's DNS records and DNSSEC status, a named list of zone settings, the bot-management switches, and the Turnstile
widget `anc.dev - prod` (name, mode, domains).

Nothing here is applied to Cloudflare. The files are an export of live state, so a reviewer reads the Logpush field
allowlist, the script filter, the pipeline SQL, a DNS record, or a zone setting in a diff instead of in the dashboard.
Token values, account and zone identifiers, the stream ingest host, and the Turnstile site key and secret are not in the
export: each script builds its files from named fields and refuses to write when an identifier-shaped string reaches the
output. A DNS record whose content holds one, or is the origin behind the proxy, is written with its content withheld.

`scripts/ops/export-telemetry-lake.sh <staging|production>` refreshes one environment's lake after a change to its live
resources, and `scripts/ops/export-anc-dev-config.sh` refreshes `anc-dev/`. The refresh commands, the token they need,
and the steps that change the live resources are in
[`docs/runbooks/sitewide-analytics.md`](../docs/runbooks/sitewide-analytics.md) § Config export.
