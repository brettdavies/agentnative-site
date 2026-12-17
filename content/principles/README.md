# `content/principles/` — website-audience editorial copy

This directory holds the prose that renders at `/p1` through `/p<N>` (and as raw markdown at `/p<n>.md`). The files here
are **hand-written for a web reader**, not the canonical contract.

## The two-tier model

There are two sets of principle markdown in this repo by design. They diverge intentionally.

### Canonical contract — `src/data/spec/principles/p*-*.md`

The spec files, frozen at 0.8.0. Audience is spec implementers shipping CLIs against the standard, and `anc` (the
validator) consuming the requirement IDs to score scorecards. Voice is formal: explicit `MUST`/`SHOULD`/`MAY` keywords,
stable per-requirement IDs (`p1-must-no-interactive` etc.), applicability conditions, decision-record pointers, and
pressure-test notes documenting adversarial review history. Each file carries YAML frontmatter naming the principle's
`id`, `title`, `last-revised` calver, `status`, and a structured `requirements` array. The site build does **not**
render these files — they are a data source for build-time lookups and the MCP spec tools. The spec takes no changes, so
nothing edits them.

### Website editorial copy — `content/principles/p*-*.md` (this directory)

Hand-written for a web reader. Audience is visitors reading the standard on anc.dev, plus agents fetching `/p<n>.md` for
context. Voice is condensed and link-aware: site-relative links (`/coverage`), references to `anc` (the consumer-side
CLI) and "your CLI" rather than the spec-internal `agentnative` repo name, no requirement IDs in the prose, no formal
ceremony around MUST/SHOULD/MAY (the keywords still appear, but as readable English rather than RFC-keyword
annotations). No frontmatter — the build glob loads the file as-is. These files render to `/p<n>.html` (the human-facing
principle pages) and `/p<n>.md` (the agent-fetchable twin). They are edited by hand against the canonical tier, never
generated from it.

Both tiers cover the same principles. Neither is a substring of the other, and neither is generated from the other. The
split exists because the spec text optimizes for the implementer who is shipping a CLI and needs the requirement to be
unambiguous; the website text optimizes for the agent or human visitor learning the standard and needs the prose to read
well in a browser tab.

## Editing workflow

The canonical tier is frozen, so an edit here is editorial: wording, structure or examples on the website tier. Then:

1. Read the matching requirements in `src/data/spec/principles/p<n>-*.md`.
2. Edit the corresponding `content/principles/p<n>-*.md` file here. Apply the substance, **not** the formal-spec phrasing
   — the editorial voice tightens the language and drops formal markers (no requirement IDs in the website prose, no
   pressure-test notes, no decision-record links unless they materially help the reader).
3. Run `bash scripts/hooks/pre-push` (or push the branch) to verify the build invariants pass: locked-slug match,
   twin-source equivalence between `dist/p<n>.md` and `content/principles/p<n>-*.md`, homepage links present.

## What does NOT cross over from the canonical tier

Some sections in `src/data/spec/principles/p*.md` are spec-author-internal and stay there:

- **YAML frontmatter** — `id`, `title`, `last-revised`, `status`, `requirements`. The website file is plain markdown.
- **Pressure test notes** (`## Pressure test notes` and the dated subsections under it) — internal review history.
- **Decision-record inline links** (`docs/decisions/...`) — pull these into the website copy only when the rationale
  materially helps a web reader; usually it doesn't.
- **Requirement IDs in prose** — the spec writes "the MUST `p1-must-no-interactive` requires…"; the website writes the
  substance directly without the requirement ID.
- **`agentnative` references** — the standard's repo name. The website copy talks about `anc` (the consumer-side CLI
  validator) and "your CLI" instead.

What DOES cross over: the substance of every MUST/SHOULD/MAY, the evidence list, and the anti-pattern list. If the spec
adds a MUST, the website adds the corresponding paragraph. If the spec rewords a summary materially (not just
punctuation), the website's matching paragraph is reworded too.

## Voice (delta from the homepage)

A principle page is **Register 1b** in [`docs/research/VOICE.md`](../../docs/research/VOICE.md). The reader is no longer
cold — they clicked from the homepage because they want the contract for one principle, so the page IS the contract.
That separates this surface from the homepage (`content/_intro.md`, Register 1a, where the lede earns the click via
concrete narrative).

What that means in practice for files in this directory:

- The Definition's **first sentence names the failure mode**, not the artifact. "A CLI tool that blocks on an
  interactive prompt is invisible to an agent — the agent hangs, the user sees nothing, and the operation times out
  silently." NOT "A non-interactive CLI is one that does not block on prompts."
- The Definition's **first paragraph is also the homepage card** at `/` and the bullet at `/index.md` (auto-pulled by
  `extractDefinitionParagraph` in [`src/build/content.mjs`](../../src/build/content.mjs)). Budget 2-3 sentences. P5 and
  P7 sit at the upper end (~3 sentences, ~80 words); anything longer makes the card visually dominate the index. Content
  that needs more elaboration belongs in Why, not in Definition.
- **No narrative analogies** in Definition or Requirements. Analogies belong on the homepage that brought the reader
  here.
- **RFC-keyword blocks** (`**MUST:**` / `**SHOULD:**` / `**MAY:**`) appear immediately after the Why section. No warm-up
  paragraph between Why and Requirements.
- **Code samples carry weight a paragraph cannot.** A six-line Rust block beats three sentences of prose describing the
  same pattern. The principle pages are the only site surface where code blocks are load-bearing for the argument.
- **Closes** with one short line citing the audit IDs that measure the principle today and an `anc audit --principle
  <n>` invocation a reader can copy. Use the spec's actual requirement IDs (`p<n>-must-...`, `p<n>-should-...`), not
  paraphrased shorthand.

## Why three version files, not one

The site's footer reads `SITE_SPEC_VERSION` from [`VERSION`](VERSION) here — that's the spec version this directory's
prose has been reconciled to. The spec's own [`src/data/spec/VERSION`](../../src/data/spec/VERSION) is independent: it is
the frozen spec version, it keys stored scorecards, and it **never displays on any user-visible surface**. The OG card
(`public/og-image.png`) renders the footer's value, so it is regenerated with `bun run og` after a bump.
Run `bun run build` next: its first run rewrites `src/shared/og-image.gen.ts` and stops, so run it again and commit
that module with the PNG.

Full documentation of the three-source version model lives in
[`scripts/SYNCS.md`](../../scripts/SYNCS.md). The split is enforced in
[`src/build/util.mjs`](../../src/build/util.mjs) (the `SPEC_VERSION` and `SITE_SPEC_VERSION` constants).

## Contributor checklist (TL;DR)

When editing a principle page:

- [ ] Read the matching requirements in `src/data/spec/principles/`.
- [ ] Edit the `content/principles/p<n>-*.md` file here to mirror the substance in editorial voice.
- [ ] Run `bash scripts/hooks/pre-push` and confirm build invariants pass.
