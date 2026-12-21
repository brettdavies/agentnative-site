# MCP directory listings runbook

How an agent lists the anc.dev MCP server in the official registry and the directories that copy it, and which steps are
the operator's. Companion to [`mcp-operator.md`](mcp-operator.md), which covers the server's kill switches and limits.
Unpublished by design: the published surface is `/mcp-skill`, the server cards and the support page.

Every section here that writes outside the repository is marked **operator** when the operator runs it, and **agent**
when an agent session may. A step with no mark is a read. The commands need `gh` signed in, `bun`, `openssl`, `xxd` and
`jq`, and `~/.local/bin` on the `PATH`. DNS writes go through the Cloudflare MCP connector where it is available.

## What the tooling does

| Piece                                   | What it does                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `scripts/mcp-registry/server-json.ts`   | Builds the registry's `server.json` from the module the handshake and the card read         |
| Cloudflare MCP connector                | Reads the TXT records at a name and writes one by content prefix, touching no other record  |
| `scripts/dns-txt/publish.sh`            | The same write with an API token, on a machine without the connector                        |
| `mcp-publisher` (the registry's CLI)    | Validates the file, signs in with a DNS key, and publishes                                  |

`server.json` is never committed: a committed copy would duplicate the server card. The generator refuses a path inside
the work tree, so the file always lands outside it.

## Install `mcp-publisher` (agent)

Pin the registry's release and check the archive against a digest pinned here before running anything from it. A
checksum file fetched from the release would pass for a replaced release too, so the four archive digests live in this
runbook. The pinned release is `v1.8.33`. Move the pin only after reading the new release's checksum file, and move the
four digests with it.

```sh
tag=v1.8.33
os=linux; arch=amd64 # darwin and arm64 are the other values the release ships
case "${os}_${arch}" in
  linux_amd64) want=826bc9bcb14468966d32860c3009b1f47457ada2a07315d33e7a48efebb423d2 ;;
  linux_arm64) want=ba34bfe7f493d3cb6707818b006fba26e35660c9a5d8ba10743d87cc73e2033f ;;
  darwin_amd64) want=a0a5e76bde93a3eedc34c721f5263fdd1768b8d43150a863afd5adde0afef9d7 ;;
  darwin_arm64) want=77aa3351b3d3a16423d379868cdabc723fd775ce0c4b33449d619b52df09f141 ;;
esac
dir="$(mktemp -d)" &&
  gh release download "$tag" -R modelcontextprotocol/registry -D "$dir" -p "mcp-publisher_${os}_${arch}.tar.gz" &&
  echo "$want  $dir/mcp-publisher_${os}_${arch}.tar.gz" | sha256sum --check - &&
  tar -xzf "$dir/mcp-publisher_${os}_${arch}.tar.gz" -C "$dir" mcp-publisher &&
  install -m 0755 "$dir/mcp-publisher" "$HOME/.local/bin/mcp-publisher" &&
  mcp-publisher --help
```

On macOS use `shasum -a 256 --check -` in place of `sha256sum --check -`. Each command runs only when the one before it
succeeded, so a digest that does not read `OK` stops the install.

## Writing a TXT record (agent)

TXT records on `anc.dev` are written through the Cloudflare MCP connector, which acts with the session's own Cloudflare
authorization, so no API token or zone id is handled. The connector writes only after the operator agrees to the
change. Read the records at the name first with its `dns_records` tool (`zone: anc.dev`, `type: TXT`, and the name),
then write with its `execute` tool. The code below acts only on the TXT records at `name` whose content, with
surrounding double quotes removed, starts with `prefix`:

- none: it creates one record carrying `content`;
- one: it updates that record, by id;
- more than one: it stops, and the operator keeps one record and deletes the others in the dashboard.

It deletes nothing and leaves every other record at the name alone. `name` is the record's full name as the dashboard
shows it, and `content` starts with `prefix`, so a rerun finds the record the last run wrote. A refused call throws
with the HTTP status and Cloudflare's errors; the code reads before it writes, so a rerun is safe.

```js
async () => {
  const name = 'anc.dev';
  const prefix = 'v=MCPv1;';
  const content = 'v=MCPv1; k=ed25519; p=<public key>';
  if (!content.startsWith(prefix)) throw new Error('content must start with prefix');
  const zones = await cloudflare.request({ method: 'GET', path: '/zones', query: { name: 'anc.dev' } });
  const zone = zones.result[0].id;
  const query = { type: 'TXT', name };
  const listed = await cloudflare.request({ method: 'GET', path: `/zones/${zone}/dns_records`, query });
  const matches = listed.result.filter((r) => r.content.replace(/^"|"$/g, '').startsWith(prefix));
  if (matches.length > 1) throw new Error(`${matches.length} TXT records at ${name} start with ${prefix}`);
  const body = { type: 'TXT', name, content: `"${content}"`, ttl: 1 };
  const written = matches.length
    ? await cloudflare.request({ method: 'PATCH', path: `/zones/${zone}/dns_records/${matches[0].id}`, body })
    : await cloudflare.request({ method: 'POST', path: `/zones/${zone}/dns_records`, body });
  return { action: matches.length ? 'updated' : 'created', name, content: written.result.content };
};
```

### Without the connector

On a machine without the Cloudflare MCP connector, `scripts/dns-txt/publish.sh` makes the same write with an API token,
under the same prefix rules:

```sh
CLOUDFLARE_API_TOKEN="$(~/.claude/skills/1password/scripts/read_field.sh '<title of the DNS-edit token item>' credential)" \
CLOUDFLARE_ZONE_ID=<the zone id the dashboard shows for anc.dev> \
  scripts/dns-txt/publish.sh <name> <prefix> <content>
```

The token needs `Zone DNS Edit` on `anc.dev`, the same permission `scripts/dns-aid/publish-anc-dev.sh` needs, and the
operator names its 1Password item. Each refusal prints `reason:` and `next:` lines and exits non-zero.

| Exit | `reason`          | Meaning                                         | What clears it                                                                                           |
| ---- | ----------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 2    | `missing-input`   | A variable or an argument is absent             | Export the variable or pass the argument the message names                                               |
| 2    | `invalid-input`   | The name is not a full record name, or the content does not start with the prefix | Pass the name as the dashboard shows it, and a prefix that begins the content |
| 3    | `ambiguous-match` | More than one record starts with the prefix     | The operator keeps one record and deletes the others in the dashboard, since the script deletes nothing  |
| 4    | `cloudflare-error`| The API refused a call, did not answer, or did not answer in JSON | Fix what the body names, or wait a minute for a gateway error, and rerun: the script lists the records before it writes, so a rerun is safe |

## The registry key (operator, once)

An Ed25519 key proves the operator controls `anc.dev`. Its private half is 32 random bytes, which the registry's login
reads as 64 hex characters. The seed is generated into a file at mode 600 in a private directory under `$HOME`, stored in
1Password through the `/1password` skill's scripts, and shredded. It is never printed, and no PEM is written.

```sh
dir="$(mktemp -d "$HOME/.mcp-registry-key.XXXXXX")"
(umask 077 && openssl rand -hex 32 >"$dir/seed")
# The TXT value's public half: base64 of the raw 32-byte public key. Prints only the public key.
printf '302e020100300506032b657004220420%s' "$(<"$dir/seed")" | xxd -r -p |
  openssl pkey -inform DER -pubout -outform DER | tail -c 32 | base64
```

The hex prefix is the PKCS#8 header RFC 8410 gives an Ed25519 key. Applied to the seed `9d61b19d…7f60` of RFC 8032's
first test vector, the same pipeline yields that vector's public key `d75a9801…511a`.

Store the seed, then shred the directory:

```sh
~/.claude/skills/1password/scripts/create_item.sh --title 'MCP Registry - DNS Auth Key (anc.dev)' \
  --tags mcp,registry,ed25519 --hostname registry.modelcontextprotocol.io \
  --notes 'Ed25519 seed, 64 hex characters, read by mcp-publisher login dns as MCP_PRIVATE_KEY.' \
  --field "private_key[concealed]=$(<"$dir/seed")"
~/.claude/skills/1password/scripts/stage_secret.sh shred --prefix "$dir"
```

The skill takes a value only as a `--field` argument, so the seed is in the argument list of `create_item.sh` and `op` for
the moment they run, readable by the operator's own processes and no one else's. Run this on the operator's own machine,
not a shared host. `shred` overwrites the file, which a snapshotting or flash volume does not promise to erase, and
`trash` would keep a plaintext copy in the Trash.

Publish the proof record at the apex as [Writing a TXT record](#writing-a-txt-record-agent) describes, with `name`
`anc.dev`, `prefix` `v=MCPv1;`, which selects the registry's record and no other, and `content`
`v=MCPv1; k=ed25519; p=<public key>`.

The apex also holds site-verification TXT records and the SPF TXT Email Routing adds. The snippet matches only the
prefix, so it leaves them alone. Read the record back over DNS-over-HTTPS and confirm the `AD` flag, which says the
answer validated under DNSSEC. The answer also lists the RRSIG record that signs the TXT set:

```sh
curl -sS -H 'accept: application/dns-json' 'https://cloudflare-dns.com/dns-query?name=anc.dev&type=TXT&do=1' |
  jq '{AD, answers: [.Answer[]?.data]}'
```

### Rotating the key (operator)

A rotation publishes the new record before it removes the old one, because a stale record can break verification.
The snippet in [Writing a TXT record](#writing-a-txt-record-agent) updates a matching record in place, so it cannot do
this: create the new record with a plain `POST` through the connector's `execute`, or in the dashboard, publish with
the new key, then delete the old record.

## Build, validate and publish

Building and validating are the agent's. The login and the publish are the operator's, because the login reads the
registry key and the publish writes to a public registry.

Build the file from the released `main`, never from a feature branch, because the registry refuses to republish a
version. A change to any field of `server.json` takes a new `MCP_SERVER_VERSION` in `src/shared/mcp-discovery.ts` first.
`validate` asks the registry's schema host, so it needs the network.

```sh
git fetch origin main && git checkout --detach origin/main
out="$(mktemp -d)/server.json"
bun scripts/mcp-registry/server-json.ts "$out"
mcp-publisher validate "$out"
```

Each publish session logs in again, because a registry token lasts five minutes. **Operator.** The login reads the key
from 1Password through a command substitution inside the one command, so it is never echoed or held in a shell variable.
The environment of the one `mcp-publisher` process holds it, readable only by the operator's own processes:

```sh
MCP_PRIVATE_KEY="$(~/.claude/skills/1password/scripts/read_field.sh 'MCP Registry - DNS Auth Key (anc.dev)' private_key)" \
  mcp-publisher login dns --domain anc.dev
mcp-publisher publish "$out"
```

Verify from the registry's own answer, never from the publisher's exit alone. The first answer reads `status: active` and
`isLatest: true`, and the search returns `dev.anc/anc`. A server the registry does not list makes the first command fail
with a 404:

```sh
curl -fsS 'https://registry.modelcontextprotocol.io/v0.1/servers/dev.anc%2Fanc/versions/latest' |
  jq -e '{name: .server.name, version: .server.version, official: ._meta["io.modelcontextprotocol.registry/official"]}'
curl -fsS 'https://registry.modelcontextprotocol.io/v0.1/servers?search=dev.anc' | jq -e '[.servers[].server.name]'
```

### Publish failures and what clears each

| Failure                                  | Cause                                           | Fix                                                                                          |
| ---------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| The registry rejects the token           | The five-minute token expired                   | Log in again, then publish                                                                   |
| "version already published"              | The registry never republishes a version        | Bump the patch version in `src/shared/mcp-discovery.ts` through a PR, release, then rebuild  |
| `mcp-publisher validate` names a field   | The generator produced a value the schema bars  | Fix `scripts/mcp-registry/server-json.ts` and rebuild; never edit the generated file by hand |
| Login fails on the domain proof          | The apex TXT is absent, stale, or not yet seen  | Read the record over DNS-over-HTTPS; write it again as above; wait for the resolver          |

## Email Routing for the support and security addresses (operator)

`support@anc.dev` and `security@anc.dev` (`SUPPORT_CONTACT_EMAIL` and `SECURITY_CONTACT_EMAIL` in
`src/shared/operator-contact.ts`) forward to the operator's inbox, a verified Email Routing destination address that
only Cloudflare holds. No file in this repository names it. A run reads it from the operator's own environment, compares
SHA-256 digests, and prints only verdicts; no command line or log line carries it. Steps 4 to 6 write to Cloudflare, so
they are the operator's; the others read.

1. Check `wrangler --version` reads 4.173 or later. The repository's lockfile pins an older Wrangler that predates the
   `email routing` commands, so run the machine's global `wrangler`, never `bunx wrangler` or `bun run`.
2. List the account's Email Routing destination addresses and confirm the operator's inbox is present and verified. A
   missing or unverified entry stops the run: Cloudflare sends the operator a verification link to click.
3. Snapshot the zone's DNS records and preview the records routing adds, before changing anything.
4. Enable routing for `anc.dev`. The API call is `POST /zones/<zone>/email/routing/enable` with an empty body;
   `POST .../email/routing/dns` with a `name` accepts only a subdomain.
5. Create one rule per address: a literal `to` match on it, action forward to the verified destination, picked by the
   digest from step 2. Leave the catch-all off.
6. Diff the zone against the snapshot. A change outside the apex MX records, the apex SPF TXT and the
   `cf2024-1._domainkey` record is a stop.
7. Read MX, TXT and DKIM over DNS-over-HTTPS and confirm the `AD` flag.
8. The operator sends one test message to each address from a mailbox outside `anc.dev` that is not the destination,
   and confirms each arrived. Cloudflare's `emailRoutingAdaptive` GraphQL dataset records each forward's status a few
   minutes after delivery.
9. Send one operator email from `ALERT_SENDER_EMAIL` to `SUPPORT_CONTACT_EMAIL` through the Email Sending REST API (the
   test send in [web-audit-operations.md § Failure notifications](./web-audit-operations.md#failure-notifications),
   step 4) and confirm it reaches the inbox. Alerts, audit notices and the views digest take that path, from Email
   Sending into Email Routing under DMARC `p=reject`, which step 8's outside sender does not exercise.

`_dmarc` keeps reading `v=DMARC1; p=reject;`, and the apex keeps its site-verification TXT.

## Claiming the `glama.ai` listing

The `glama.ai` directory lists the server from the registry. Claiming the listing needs a TXT record at
`_glama-claim.anc.dev`:

1. Once the directory lists the connector, the operator signs in to `glama.ai`, opens the connector page, and starts the
   claim, which issues a token.
2. An agent publishes the record as [Writing a TXT record](#writing-a-txt-record-agent) describes, with `name`
   `_glama-claim.anc.dev`, `prefix` the leading part of the claim's content that stays the same, so a new token
   replaces the old one, and `content` the content the claim page shows.

3. The operator confirms the claim on `glama.ai`. Leave the option `Use Glama listing details as the source of truth` off,
   so the registry stays the source.

## The ledger and the submission procedure

Every submission to a directory follows one procedure, so a run can be repeated or audited:

1. Re-read the channel's source and update its catalog entry.
2. Check the channel's prerequisites and that the served-state gate passed.
3. Fill the form from the copy sheet only.
4. Read every filled value back before sending.
5. Send once.
6. Confirm the submission from the channel's own answer: a success string, a `201` with an id, or an issue or PR URL.
   That answer, like a `409` "already exists", a claim approval or a merged PR, proves `submitted` only.
7. On a form, screenshot before and after sending. Screenshots go to `$HOME/.gstack/mcp-listings-screenshots/`, outside
   every repository tree, so a slot's teardown keeps them and no commit can carry them. The ledger names the file.
8. Append one ledger row.

The first challenge, error page, or unconfirmed answer stops the run (`needs-operator` or `error`).

A channel is `listed` only after a read that a directory visitor or a client could also make: the directory's public
page, its status text included, or its read or search API. That read shows the server's name or `dev.anc/anc`, the
endpoint `https://anc.dev/mcp`, and no fact that contradicts the copy sheet or the served `/mcp-skill.md`. When the page
and the API disagree, or the page reads as pending, the channel stays `submitted` with a new `next_check`.

The ledger is `docs/research/mcp-listings/ledger.tsv`: tab-separated, append-only, one row per event, nine fields. Its
first row is the header naming them in the order below, and the first submission creates the file.

| Column      | Meaning                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| `channel`   | The catalog id, or `gate` for the served-state gate's row                                                                |
| `attempt`   | 1 for the first submission; a deliberate resubmission takes the next number                                              |
| `date_utc`  | ISO 8601 time of the event                                                                                               |
| `state`     | `not-started`, `prepared`, `needs-operator`, `submitted`, `listed`, `refused`, `skipped`, `error`                        |
| `mechanism` | `cli`, `api`, `mcp`, `pr`, `issue`, `discussion`, `form`, `auto`, or `none`                                              |
| `actor`     | `agent` or `brett`                                                                                                       |
| `evidence`  | A listing URL, a PR or issue URL, an API id, or a screenshot file name                                                   |
| `next_check`| The ISO date of the next recheck, empty once the channel ended                                                           |
| `note`      | The channel's words, the reason, or what the operator must do                                                            |

A channel's state is its last row by position. `listed`, `refused` and `skipped` end a channel; `error` stops it until a
row records a new decision. A value holds no tab or line break.

### Recheck cadence

Each row sets `next_check`. A pass runs whenever the earliest `next_check` has passed.

| Mechanism                  | Checks after submission                                                    | Fallback or end                                                      |
| -------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Registry ingest            | 1 hour, 1 day, 3 days, 7 days after the publish                            | Absent at 7 days: use the channel's form if it has one               |
| API or MCP submit          | The channel's status endpoint at 2, 7 and 14 days, then every 14 days      |                                                                      |
| PR or issue                | 1, 3 and 7 days, then weekly; a review comment gets an answer within a day | Merged stays `submitted` until the listing reads as live; closed without a listing is `refused` |
| Web form                   | At the channel's stated review time, at twice it, then every 14 days      |                                                                      |
| Reviewing store            | The portal status weekly, in the signed-in profile                         | The store's decision mail, which the operator passes on             |

No answer 90 days after submission ends the channel as `refused` with note `no-response`.

The overdue query reads each channel's last row and prints `due`, `operator`, `error` or `held`:

```sh
awk -F'\t' -v d="$(date -u +%F)" 'NR>1{last[$1]=$0; st[$1]=$4; nc[$1]=$8; nt[$1]=$9} END{for(c in st) if(nc[c]!="" && nc[c]<=d) print "due\t" last[c]; else if(st[c]=="needs-operator") print "operator\t" last[c]; else if(st[c]=="error") print "error\t" last[c]; else if(st[c]=="prepared" && nt[c]=="held-for-rename") print "held\t" last[c]}' docs/research/mcp-listings/ledger.tsv
```
