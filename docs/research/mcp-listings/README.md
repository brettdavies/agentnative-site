# MCP listing records

The records behind listing anc.dev's MCP server in registries, directories, stores and lists. The plan is
`docs/plans/2026-12-12-1205-feat-mcp-directory-listings-plan.md`; its Appendix A is the 2026-12-12 snapshot of the
channels. This folder is a dev-only path (`RELEASES.md` § Dev-direct exception) and never ships to `main`.

| File | Holds |
| --- | --- |
| `channels.yaml` | One entry per channel: its rules, source, date read, and the source's own words for the deciding rule (KTD4) |
| `copy.md` | The only text a listing is filled from: name, descriptions by length class, URLs, categories, tags (KTD6 step 3) |
| `ledger.tsv` | One row per channel event, append-only (KTD5) |

## Writer rule

The session that owns the listings is the only writer of `ledger.tsv` and `channels.yaml`, and slots never write either.
A submission or recheck session returns its rows and catalog changes to the owner, which appends them and pushes to
`dev` once per pass. Two clones appending at the same end of one file conflict on every concurrent push, and each push
to `dev` leaves every open PR into `dev` behind under the strict `dev` ruleset, so the owner holds the push while a PR
is landing.

## Catalog entry (`channels.yaml`)

The file carries `snapshot_date` and a `channels` list, one entry per channel, with these keys:

| Key | Meaning |
| --- | --- |
| `id` | `C01` to `C76`, as in the plan's Appendix A |
| `name` | the channel; several names share an id where Appendix A groups them |
| `url` | the channel's home or submit page; `null` for a grouped row |
| `tier` | `0`, `1`, `2` or `2-tail` for an A.1 channel; `null` for an A.2 channel, which the plan does not tier |
| `mechanism` | one of `cli`, `api`, `mcp`, `pr`, `issue`, `discussion`, `form`, `auto`, `none` |
| `sign_in` | who signs in, and where |
| `captcha` | the challenge the channel shows, as last read |
| `needs` | prerequisites, using Appendix A.1's codes: REG, MAIL, APPR, STAR, BACK, VID, SIGN; every A.1 row also needs U9's gate |
| `cost` | the free path's cost |
| `paid_options` | paid options, recorded for Brett's approval one at a time and never used without it |
| `unit` | the plan unit that acts on the channel |
| `review_window` | the review time the channel states or that was observed; KTD7 sets `next_check` from it |
| `disposition` | `submit`, `skip`, `deferred` or `covered` |
| `reason` | why, for any disposition but `submit` |
| `source_url` | where the rule was read |
| `verified_on` | the date it was read |
| `rule_quote` | the source's own words for the deciding rule |
| `repo_url_keyed` | `true` when the channel's entry names or keys on the repository URL; Decision 5 decides whether it goes now or waits for the rename |

A `rule_quote` that starts with `summary:` holds the research dossier's summary rather than the source's words, and
`(S)` marks a fact from a roundup only. The re-read before each submission (KTD6 step 1) replaces either with the
source's words and moves `verified_on`.

## Ledger (`ledger.tsv`)

Tab-separated, append-only, header row first. Columns, in order:

| Column | Meaning |
| --- | --- |
| `channel` | catalog `id` |
| `attempt` | 1 for the first submission; a deliberate resubmission takes the next number |
| `date_utc` | ISO 8601 time of the event |
| `state` | `not-started`, `prepared`, `needs-operator`, `submitted`, `listed`, `refused`, `skipped`, `error` |
| `mechanism` | as in the catalog |
| `actor` | `agent` or `brett` |
| `evidence` | listing URL, PR or issue URL, API id, or a screenshot file name |
| `next_check` | ISO date of the next recheck under KTD7, empty once ended |
| `note` | the channel's words, the reason, or what Brett must do |

A channel with no row is `not-started`. `listed`, `refused` and `skipped` end a channel. `error` stops it until a row
records a new decision. A channel is `listed` only after its public page, status text included, or its read or search
API shows the server's name, `https://anc.dev/mcp`, and nothing that contradicts `copy.md`. A success answer, a `409`
"already exists", a claim approval or a merged PR proves only `submitted`. A recheck that finds no change appends a row
that repeats the channel's state with a new `next_check`. A `needs-operator` row leaves `next_check` empty; the query
below lists it until a later row follows. A channel held under Decision 5 gets a `prepared` row with note
`held-for-rename` and an empty `next_check`, and the query lists it as `held`. A tab or line break inside a value is
written as a single space, so every row stays one line of nine fields.

The one `channel` value that is not a catalog id is `gate`: U9's row, with state `prepared`, the release tag in
`evidence`, the listing-to-first-result clock in `note`, and an empty `next_check`.

Rows keep file order, and a channel's state is its last row by position. Only the owner appends, so position and time
agree. A failed attempt is never retried without a new decision recorded in its own row.

## Due, operator and error query

Run from the repository root at the start of each session of the listings owner (KTD7). It reads each channel's last row
and prints `due` for each channel whose `next_check` is today or earlier, `operator` for each whose last state is
`needs-operator`, `error` for each whose last state is `error`, and `held` for each held under Decision 5. The owner
batches the `operator` and `error` rows into one question set for Brett.

```sh
awk -F'\t' -v d="$(date -u +%F)" 'NR>1{last[$1]=$0; st[$1]=$4; nc[$1]=$8; nt[$1]=$9} END{for(c in st) if(nc[c]!="" && nc[c]<=d) print "due\t" last[c]; else if(st[c]=="needs-operator") print "operator\t" last[c]; else if(st[c]=="error") print "error\t" last[c]; else if(st[c]=="prepared" && nt[c]=="held-for-rename") print "held\t" last[c]}' docs/research/mcp-listings/ledger.tsv
```
