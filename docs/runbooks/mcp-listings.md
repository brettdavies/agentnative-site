# MCP directory listings runbook

How an agent lists the anc.dev MCP server in the official registry and the directories that copy it, and which steps are
the operator's. Companion to [`mcp-operator.md`](mcp-operator.md), which covers the server's kill switches and limits.
Unpublished by design: the published surface is `/mcp-skill`, the server cards and the support page.

Every command here that writes outside the repository is marked **operator** when the operator runs it, and **agent**
when an agent session may. A step with no mark is a read.

## What the tooling does

| Piece                                   | What it does                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `scripts/mcp-registry/server-json.ts`   | Builds the registry's `server.json` from the module the handshake and the card read         |
| `scripts/dns-txt/publish.sh`            | Writes one TXT record at a name, matched by content prefix, touching no other record        |
| `mcp-publisher` (the registry's CLI)    | Validates the file, signs in with a DNS key, and publishes                                  |

`server.json` is never committed: a committed copy would duplicate the server card. The generator refuses a path inside
the work tree, so the file always lands outside it.

## Install `mcp-publisher`

Pin the registry's release and check the archive against that release's checksum file before running anything from it.
The pinned release is `v1.8.33`. Move the pin only after reading the new release's checksum file.

```sh
tag=v1.8.33
dir="$(mktemp -d)"
os=linux; arch=amd64 # darwin and arm64 are the other values the release ships
gh release download "$tag" -R modelcontextprotocol/registry -D "$dir" \
  -p "mcp-publisher_${os}_${arch}.tar.gz" -p "registry_${tag#v}_checksums.txt"
(cd "$dir" && sha256sum --check --ignore-missing "registry_${tag#v}_checksums.txt")
tar -xzf "$dir/mcp-publisher_${os}_${arch}.tar.gz" -C "$dir" mcp-publisher
install -m 0755 "$dir/mcp-publisher" "$HOME/.local/bin/mcp-publisher"
mcp-publisher --help
```

On macOS use `shasum -a 256 --check --ignore-missing` in place of `sha256sum`. A checksum line that does not read `OK`
stops the install.

## The registry key (operator, once)

An Ed25519 key proves the operator controls `anc.dev`. The private half goes into 1Password through the `/1password`
skill's scripts and is never printed, and the PEM never stays on disk.

```sh
dir="$(mktemp -d)"
openssl genpkey -algorithm Ed25519 -out "$dir/key.pem"
# The TXT value's public half: base64 of the raw 32-byte key. Prints only the public key.
openssl pkey -in "$dir/key.pem" -pubout -outform DER | tail -c 32 | base64
```

The registry's login takes the private key as 64 hex characters. Derive them in a pipe into the `/1password` skill's
script that stores a concealed field (`create_item.sh --help` names its flags), so the key reaches neither the terminal
nor a file:

```sh
openssl pkey -in "$dir/key.pem" -outform DER | tail -c 32 | xxd -p -c 64 | <store-key command, key on stdin>
```

Then remove the PEM with the skill's `stage_secret.sh shred --prefix "$dir"`, which overwrites the file. `trash` would
keep a plaintext copy in the Trash.

Publish the proof record at the apex. The prefix `v=MCPv1;` selects the registry's record and no other:

```sh
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... \
  scripts/dns-txt/publish.sh anc.dev 'v=MCPv1;' 'v=MCPv1; k=ed25519; p=<public key>'
```

The apex also holds a site-verification TXT and the SPF TXT that Email Routing adds. `publish.sh` matches only the
prefix, so it leaves both alone. Read the record back over DNS-over-HTTPS and confirm the `AD` flag, which says the
answer validated under DNSSEC:

```sh
curl -sS -H 'accept: application/dns-json' 'https://cloudflare-dns.com/dns-query?name=anc.dev&type=TXT&do=1' |
  jq '{AD, answers: [.Answer[]?.data]}'
```

### `publish.sh` refusals

Each refusal prints `reason:` and `next:` lines and exits non-zero.

| Exit | `reason`          | Meaning                                         | What clears it                                                                                           |
| ---- | ----------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 2    | `missing-input`   | A variable or an argument is absent             | Export the variable or pass the argument the `next:` line names                                          |
| 3    | `ambiguous-match` | More than one record starts with the prefix     | The operator keeps one record and deletes the others in the dashboard, since the script deletes nothing  |
| 4    | `cloudflare-error`| The API refused a call or did not answer        | Fix what the body names and rerun: the script lists the records before it writes, so a rerun is safe    |

### Rotating the key (operator)

A rotation publishes the new record before it removes the old one, because a stale record can break verification.
`publish.sh` updates a matching record in place, so it cannot do this: create the new record in the dashboard, publish
with the new key, then delete the old record.

## Build, validate and publish

Build the file from the released `main`, never from a feature branch, because the registry refuses to republish a
version. A change to any field of `server.json` takes a new `MCP_SERVER_VERSION` in `src/shared/mcp-discovery.ts` first.

```sh
out="$(mktemp -d)/server.json"
bun scripts/mcp-registry/server-json.ts "$out"
mcp-publisher validate "$out"
```

Each publish session logs in again, because a registry token lasts five minutes. The login reads the key from 1Password
through a command substitution inside the one command, so it is never echoed, held in a shell variable, or passed as an
argument:

```sh
MCP_PRIVATE_KEY="$(<the /1password skill's read_field.sh call for the key item>)" \
  mcp-publisher login dns --domain anc.dev
mcp-publisher publish "$out"
```

Verify from the registry's own answer, never from the publisher's exit alone. The first answer reads `status: active` and
`isLatest: true`, and the search returns `dev.anc/anc`:

```sh
curl -sS 'https://registry.modelcontextprotocol.io/v0.1/servers/dev.anc%2Fanc/versions/latest' |
  jq '{name: .server.name, version: .server.version, official: ._meta["io.modelcontextprotocol.registry/official"]}'
curl -sS 'https://registry.modelcontextprotocol.io/v0.1/servers?search=dev.anc' | jq '[.servers[].server.name]'
```

### Publish failures and what clears each

| Failure                                  | Cause                                           | Fix                                                                                          |
| ---------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| The registry rejects the token           | The five-minute token expired                   | Log in again, then publish                                                                   |
| "version already published"              | The registry never republishes a version        | Bump the patch version in `src/shared/mcp-discovery.ts` through a PR, release, then rebuild  |
| `mcp-publisher validate` names a field   | The generator produced a value the schema bars  | Fix `scripts/mcp-registry/server-json.ts` and rebuild; never edit the generated file by hand |
| Login fails on the domain proof          | The apex TXT is absent, stale, or not yet seen  | Read the record over DNS-over-HTTPS; republish it with `publish.sh`; wait for the resolver   |

## Email Routing for the support address (operator)

Mail to the support address forwards to the operator contact, which `src/shared/operator-contact.ts` holds as
`OPERATOR_CONTACT_EMAIL`. Read that constant at run time and print only the verdict of each comparison; no command line
or log line carries the literal.

1. Check `wrangler --version` reads 4.173 or later. The repository's lockfile pins an older Wrangler that predates the
   `email routing` commands, so run the machine's global `wrangler`, never `bunx wrangler` or `bun run`.
2. List the account's Email Routing destination addresses and confirm the operator contact is present and verified. A
   missing or unverified entry stops the run: Cloudflare sends the operator a verification link to click.
3. Snapshot the zone's DNS records and preview the records routing adds, before changing anything.
4. Enable routing for `anc.dev`.
5. Create one rule: a literal match on the support address, action forward to the verified destination, passed by the
   same run-time read as step 2. Leave the catch-all off.
6. Diff the zone against the snapshot. A change outside the apex MX records, the apex SPF TXT and the
   `cf2024-1._domainkey` record is a stop.
7. Read MX, TXT and DKIM over DNS-over-HTTPS and confirm the `AD` flag.
8. The operator sends one test message to the support address from a mailbox outside `anc.dev` that is not the
   destination, and confirms it arrived.

`_dmarc` keeps reading `v=DMARC1; p=reject;`, and the apex keeps its site-verification TXT.

## Claiming the `glama.ai` listing

The `glama.ai` directory lists the server from the registry. Claiming the listing needs a TXT record at
`_glama-claim.anc.dev`:

1. Once the directory lists the connector, the operator signs in to `glama.ai`, opens the connector page, and starts the
   claim, which issues a token.
2. An agent publishes the record with the token, matched by the part of the claim's content that stays the same, so a
   new token replaces the old one:

   ```sh
   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... \
     scripts/dns-txt/publish.sh _glama-claim.anc.dev '<the part of the content that stays the same>' '<the content the claim page shows>'
   ```

3. The operator confirms the claim on `glama.ai`. Leave the option `Use Glama listing details as the source of truth` off,
   so the registry stays the source.

## The ledger and the submission procedure

Every submission to a directory follows one procedure, so a run can be repeated or audited:

1. Re-read the channel's source and update its catalog entry.
2. Check the channel's prerequisites and that the served-state gate passed.
3. Fill the form from the copy sheet only.
4. Read every filled value back before sending.
5. Send once.
6. Confirm from the channel's own answer: a success string, a `201` with an id, or an issue or PR URL.
7. On a form, screenshot before and after sending. Screenshots go to `$HOME/.gstack/mcp-listings-screenshots/`, outside
   every repository tree, so a slot's teardown keeps them and no commit can carry them. The ledger names the file.
8. Append one ledger row.

The first challenge, error page, or unconfirmed answer stops the run (`needs-operator` or `error`).

The ledger is `ledger.tsv`: tab-separated, append-only, one row per event, nine fields.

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
| PR or issue                | 1, 3 and 7 days, then weekly; a review comment gets an answer within a day | Merged or closed with a listing is `listed`; closed without is `refused` |
| Web form                   | At the channel's stated review time, at twice it, then every 14 days      |                                                                      |
| Reviewing store            | The portal status weekly, in the signed-in profile                         | The store's decision mail, which the operator passes on             |

No answer 90 days after submission ends the channel as `refused` with note `no-response`.

The overdue query reads each channel's last row and prints `due`, `operator`, `error` or `held`:

```sh
awk -F'\t' -v d="$(date -u +%F)" 'NR>1{last[$1]=$0; st[$1]=$4; nc[$1]=$8; nt[$1]=$9} END{for(c in st) if(nc[c]!="" && nc[c]<=d) print "due\t" last[c]; else if(st[c]=="needs-operator") print "operator\t" last[c]; else if(st[c]=="error") print "error\t" last[c]; else if(st[c]=="prepared" && nt[c]=="held-for-rename") print "held\t" last[c]}' docs/research/mcp-listings/ledger.tsv
```
