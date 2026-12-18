# What is anc.dev?

anc.dev audits websites and CLI tools for agent-readiness and states the fix for each failing check. A website audit
scores a public site's agent-facing surface. The CLI standard sets eight principles for command-line tools, and the
`anc` linter scores a tool against them.

## What the site measures

**A website.** The [web audit](/audit?lane=web) sends network probes to a public site and reads `llms.txt`, markdown
pages, an MCP server and its server card, discovery documents, crawl policy, and the API description. Each check
carries a MUST, SHOULD, or MAY level. The headline score is the points earned over the most the site's applicable
checks could earn, so a check that does not apply to a site never counts against it. The [guides](/guides) explain each
topic and its fix.

**A CLI tool.** [`anc`](/install) runs the eight principles of the [CLI standard](/guides/cli) against a binary:
prompts, output format, help, errors, mutation boundaries, composability, output size, and a skill bundle. The headline
score is the credit earned over the behavioral audits that apply to the tool.

The [methodology](/methodology) states both scoring models in full.

## Provenance

The CLI standard is maintained in the open, with contributions accepted through the channels on the [contribute
page](/contribute). It is a proposal pressure-tested in public, not a ratified industry standard. The goal is to
converge on something worth ratifying, by writing it down concretely first and inviting people to break it.

## Prior art

The eight-principle structure draws on two distinct lineages.

**Standards and methodologies that shaped the format:**

- [Command Line Interface Guidelines (clig.dev)](https://clig.dev/): the closest direct prior art for CLI design
  guidance; the Unix-philosophy distillation this spec departs from when agents change the human-only assumptions.
- [The Twelve-Factor App (12factor.net)](https://12factor.net/): the numbered-principle layout, environment-first
  configuration, and the discipline of writing each factor down concretely.
- [IETF RFC 2119](https://www.rfc-editor.org/rfc/rfc2119): the MUST / SHOULD / MAY contract that turns prose into a
  conformance bar.

**Writing that informed the principles directly:**

- Cloudflare's [Building a CLI for all of Cloudflare](https://blog.cloudflare.com/cf-cli-local-explorer) (2026-04-13)
  and the [HN discussion that followed](https://news.ycombinator.com/item?id=47753689): the most concrete public
  statement of "agents are the primary customer" of CLI tools, paired with crowdsourced failure modes from people who
  run agents against CLIs every day. Quotes from that thread shaped the framing of P3 (progressive help), P4 (actionable
  errors), and P6 (composable structure) directly. P2 and P6 mirror the Cloudflare team's own rules (`get` not `info`,
  `--json` always, `--force` not `--skip-confirmations`).

If a specific principle's framing seems to echo prior writing, it probably does. Credit accrues to the people whose
public reasoning informed it; mistakes belong to the maintainer.

## Versioning

The spec uses semver-adjacent versioning with three tiers: MAJOR changes break citation IDs or remove MUSTs; MINOR
changes add MUSTs or promote SHOULDs; PATCH changes edit prose without shifting requirements. The current version
appears in the footer of every page.

Principle anchor slugs (`#p1-non-interactive-by-default` through `#p8-discoverable-skill-bundle`) are permanent. If a
principle merges or splits in a future MAJOR version, the old slug will resolve as a permanent redirect to wherever the
requirement now lives; citations made today will not 404 after a future restructuring.

## RFC 2119

MUST, SHOULD, MAY, MUST NOT, and SHOULD NOT on this site carry their [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119)
meanings. They are not emphatic; they are contractual. A tool that does not satisfy a MUST is non-conformant with the
version of the standard it claims to target.

## Flag names

Requirement text names a flag by its double-dash spelling (`--force`, `--quiet`, `--output`). A tool whose help declares
no double-dash name follows the Go `flag` convention, where one dash and two name the same flag, and meets the
requirement with the single-dash spelling: `-force` on `terraform force-unlock` satisfies a requirement that names
`--force`. In a help that declares any double-dash name, a single-dash word is a name of its own and does not stand in
for the double-dash spelling.

A single letter meets a requirement only through its help definition: the definition states that requirement's meaning,
through a long name the requirement accepts on the same line or a description that names the meaning. A letter's
definition is the help line whose leading names declare it: the flag names the line starts with, before any description.
A letter printed after another flag's description, as `unzip` prints `-q` beside `-n`, has no definition.

A requirement that names a letter does not credit it by name, because one letter can carry two meanings: the standard
names `-v` for both the verbose flag ([P7](/p7)) and the short version alias ([P3](/p3)), and only its definition tells
them apart. The same test applies to a confirmation flag under another name ([P5](/p5)), which the command's `--help`
documents as the flag that confirms the operation without a prompt.

| Help line                                                                       | Requirement                | Meets | Why                                                            |
| ------------------------------------------------------------------------------- | -------------------------- | ----- | -------------------------------------------------------------- |
| `-q  Quiet mode.`                                                               | Quiet flag ([P7](/p7))     | yes   | The description names the meaning.                             |
| `-y  Skip confirmation prompts.`                                                | Confirmation ([P5](/p5))   | yes   | The description names the meaning.                             |
| `-v  Increase verbosity`                                                        | Verbose flag ([P7](/p7))   | yes   | The description names the meaning.                             |
| `-v  Increase verbosity`                                                        | Version alias ([P3](/p3))  | no    | The definition means something else.                           |
| `-v, --version  Print version`                                                  | Version alias ([P3](/p3))  | yes   | An accepted long name sits on the same line.                   |
| `-v, --version  Print version`                                                  | Verbose flag ([P7](/p7))   | no    | The definition means something else.                           |
| `-v, --verbose  show verbose output from scan` (`gitleaks`)                     | Version alias ([P3](/p3))  | no    | The definition means something else, even though `-v` exits 0. |
| `--version (-V)  Print the version`                                             | Version alias ([P3](/p3))  | yes   | `-V` is among the leading names, beside an accepted long name. |
| `-v` with no description                                                        | Verbose flag ([P7](/p7))   | no    | The line states no meaning.                                    |
| `-f, --format <F>  Output format.`                                              | Confirmation ([P5](/p5))   | no    | The definition means something else.                           |
| `-n  never overwrite existing files         -q  quiet mode` (`unzip`, for `-q`) | Quiet flag ([P7](/p7))     | no    | `-q` follows `-n`'s description, so it has no definition.      |

## License

Spec text on this site is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The `anc` linter is
dual-licensed under MIT and Apache-2.0; see [its LICENSE files](https://github.com/brettdavies/agentnative-cli).

## Colophon

Maintained by Brett Davies. Built with Cloudflare Workers. Typeset in Uncut Sans and Monaspace Xenon. Source:
[github.com/brettdavies/agentnative-site](https://github.com/brettdavies/agentnative-site).
