# VOICE.md: agentnative site

You are writing for **anc.dev**. Its primary reader is a web or API developer who asks a search or answer engine how to
make a site work for agents, leaves with the fix for their own site, and re-audits to see it worked. A CLI maintainer
follows a second track, the CLI standard. Coding agents read the same pages as markdown, through `/llms.txt`, and over
MCP. Every page gives detail, context, and the fix, in prose a person and an agent both read.

Pair with:

- [`PRODUCT.md`](../../PRODUCT.md): users, brand personality, anti-references (the channel delta on top of
  [`BRAND.md`](../../BRAND.md)).
- [`DESIGN.md`](../../DESIGN.md): typography, palette, layout.
- Voice anchor: `~/obsidian-vault/Projects/brettdavies-Brand-System/seed-material/xAI-Cover-Letter-VOICE-ANCHOR.md`. The
  letter is first-person and the site is not. Concrete before abstract, numbers instead of adjectives, and "the code
  speaks for itself" carry over.

## Voice

Opinionated, precise, inviting.

- **Opinionated.** A page issues a verdict: publish this, here is what breaks without it, here is the fix. No tradeoff
  survey that ends in a shrug.
- **Precise.** Exact paths, status codes, header names, field names, and check ids. "Return `404` with `text/html`" beats
  "return a helpful error". A sentence with no number or artifact in it needs a reason to exist.
- **Inviting.** The reader keeps reading because the details reward it, not because the site performs warmth.

The site speaks as a standard, not a person: no "we", no "our", no first-person singular. Address the reader as "you" on
answer and task pages, where the reader does the work. Elsewhere the actor is the site, the check, or the tool.

Sentences are short on average. A fragment is fine when it carries weight. Transitions come from the content, not from
bridge words. A one-sentence paragraph is fine when the sentence deserves the frame.

## Registers

Every page takes exactly one register. A markdown twin takes its page's register. JSON documents (`skill.json`, the
`/score/<target>/json` payload) are data and take none.

| Page                                                                                                                                                              | Register             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `/fix/<id>`, `/guides`, `/guides/<slug>` including `/guides/cli`                                                                                                  | Answer               |
| `/`, `/about`                                                                                                                                                     | Front door           |
| `/p1` through `/p8`                                                                                                                                               | Principle            |
| `/audit`, `/install`, `/badge`, `/contribute`, `/skill`, `/mcp-skill`                                                                                             | Task                 |
| `/methodology`, `/scorecard-schema`, `/web-scorecard-schema`, `/mcp-docs`, `/changelog`, `/privacy`, `/terms`, `/support`, `/llms.txt`, `/llms-full.txt`          | Reference            |
| `/scorecards`, `/coverage`, `/score/<target>`, `/scoring`, `/agent-traffic`, `/pass-rates`, error pages                                                           | Results and data     |

### Answer

The reader has one question. The page answers it before it explains anything.

- The title and H1 are the question in the reader's words. The description answers it in one sentence. The first
  paragraph answers it before it explains.
- A `/fix/` page runs: what it is, why it matters, the fix, an example, how to verify, the resources, the copy-paste
  prompt. The check id stays visible.
- Second person. Fix steps are imperative: "Publish", "Return", "Add".
- Show a working example: a real file, header, or response, never pseudo-code.
- **One question per page.** A `/fix/<id>` page owns its check's question; the guide owns the topic question. No two
  pages answer the same question, because two anc.dev answers split the citations one would earn.
- **Claim what the audit measures, and no more.** A passing check means the audit saw the surface. It does not mean
  agents use it, a ranking moves, or every client accepts it.
- RFC 2119 keywords appear only as a check's level label. Prose uses plain imperatives.
- A sentence that travels off its page names its subject. A `/fix/` page's `goal` and `fix` also reach
  `get_web_remediation`, `audit_website` rows, the result page, and WebMCP, so they carry no "this page", "above",
  "below", or "here".
- The `goal` and `fix` text stays inside the copy-paste prompt budget. Longer explanation goes in the what, why, and
  example sections.

### Front door

The reader arrived from a link and decides, in seconds, whether the site is worth it. Lead with what they can do: make a
website or API work for agents, and see the result. Websites come first wherever both surfaces are named; the CLI
standard is the second track. Concrete sentences about things the reader operates, not definitions of the standard.

`/about` states both surfaces (what is measured on a website and on a CLI, and how each is scored) and names no
maintainer above the colophon.

### Principle

The reader clicked through for the contract. Open with the failure mode: what breaks for the agent when the requirement
is unmet, in the first sentence. RFC 2119 keyword blocks follow. The requirement lines are written by hand from
`src/data/spec/principles/` and are never reworded to satisfy style. The framing around them takes the site's voice and
points to the CLI guide. The page shape is Definition, Why Agents Need It, Requirements, Evidence, Anti-Patterns (Scope
optional between Requirements and Evidence). Link text is the path or the flag (`--no-interactive`), never "this
pattern". The page closes with the audit ids that measure the principle and an `anc audit --principle <n>` command.

### Task

Second person, imperative, task-oriented. One sentence of framing, the command, the output, how to read it. Code fences
do the work. Every fence holds a real, runnable command. No comparative claim about which install path is best. On
`/skill`, the command sections are imperative and the trust paragraph is third person, failure mode first.

### Reference

Third person, present tense, exact field names. The first paragraph answers the question the page exists for, then the
list or table follows. Tables beat prose for fields. `/terms` is the operator's terms of use and is edited only for
accuracy.

### Results and data

Measured figures and what they were measured over. No claim beyond the measurement, and no advice the check did not
produce. A row's evidence is the audited site's own and is shown as such.

## Measured figures

A figure the site publishes is one it measured, stated as a percentage or a share with the set it was measured over and
its date. No raw counts. A rate over fewer than 10 sites reads "too few sites to report". A claim of adoption with no
set and date is not published.

## Naming

- The command is `anc`. The package is `agentnative`: install with `brew install brettdavies/tap/agentnative`, and offer
  `cargo install agentnative` and `cargo binstall agentnative` as alternatives.
- Checks are named by id (`llms-txt`, `p4-process-exit`). Ids survive rewording; descriptions do not.
- `anc web` is named where a released `anc` provides it, and built pages take that from the same flag the Worker reads.
- The site says "the standard" or "the audit", never "my tool" or "our CLI".

## Anti-filler checklist

AI drafts reliably ship with these. Delete them on sight.

- **The preamble.** A sentence that announces the point instead of making it ("Here's why this matters", "One key
  thing").
- **The softener.** "Might", "somewhat", "often", "typically", "in general". A requirement is MUST or SHOULD; a fix is
  a step.
- **The minimizer.** "Simply", "just", "easy", "simple". They add nothing and insult the reader who is still working it
  out.
- **The recap.** A closing paragraph that repeats the section.
- **The duplicate.** Two sentences saying one thing. Keep the sharper one.
- **The adjective that borrows authority.** "Industry-leading", "robust", "seamless". The check ids and scorecards show
  it.
- **The bridge word.** "Furthermore", "moreover", "in addition", "that said". Rewrite until the paragraphs connect
  without it.
- **"Developer-friendly"** in any form. It names no property.
- **Emoji and exclamation marks.** None, on any surface.
- **Em-dash pileups.** More than a few on a page is a draft. Use periods.

## Machine-checked rules

Vale runs these before every push over the content sources and the built fix and guide twins
(`scripts/hooks/pre-push`). The token lists live in `styles/`. A rule that Vale cannot express is a build check.

| Rule                                               | Rejects                                                                     | Runs on                        |
| -------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------ |
| `site.FirstPerson`                                 | "we", "our", "ours", "we're", "we've", "let's"                              | content, built twins           |
| `site.Preamble`                                    | sentences that announce a point                                             | content, built twins           |
| `site.Softeners`                                   | "might", "somewhat", "in general", "often" (not "how often")                | content, built twins           |
| `site.Minimizers`                                  | "simply", "just", "easy", "easily", "simple"                                | content, built twins           |
| `site.BridgeWords`                                 | "furthermore", "moreover", "in addition", "that said"                       | content, built twins           |
| `site.AppealWords`                                 | borrowed-authority adjectives                                               | content, built twins           |
| `site.LinkText`                                    | "click here", "learn more", "read more"                                     | content, built twins           |
| `site.Exclamation`, `site.Emoji`                   | exclamation marks and emoji                                                 | content, built twins           |
| `site.EmDash` (warning)                            | more than three em-dashes in a document                                     | content, built twins           |
| `site.PageDeixis`                                  | "this page", "shown above", "see below", and the like                       | built fix and guide twins      |
| `brand.HedgeWords`, `brand.MarketingRegister`, `brand.FillerAdjectives`, `site.BannedFonts`, `site.BannedAesthetics` | hedges, belief framing, filler, banned design names | every markdown file in scope   |
| Build checks                                       | a question title over 56 characters or not ending in "?"; a description outside 25 to 160 characters or not ending a sentence; a title outside 15 to 70 | built fix and guide pages |

## Footer and social cards

The footer reads `{version} · {YYYY-MM-DD} · source on GitHub`, with U+00B7 middots and tabular numerals. No personal
attribution. A social headline is two lines at most: the standard's name, then one clause naming the reader. No
"introducing", no gerunds, no taglines.

## Calibration

The brand words are "opinionated, precise, inviting". "Austere" and "self-evident" read as permission to be boring:
"opinionated" carries a point of view the reader can engage with, and "inviting" keeps the voice out of dry RFC prose.
A voice that defaults to minimal reads as uncommitted, not confident.

## What the site never says

- It does not compare itself to developer-experience frameworks, testing libraries, or other standards. The scorecards
  do the comparing.
- It does not promise search, citation, or traffic results.
- It does not link to `davies.fyi` from the header or a principle page. The one mention is a maintainer line on
  `/about`, once the site is live.

## Editing

1. Draft with this file open. Delete whatever trips the checklist.
2. Run `vale sync` once, then `scripts/prose-check.sh --changed-only` before pushing content.
3. Read it aloud once. A sentence that trips the tongue gets rewritten.
4. For a principle page, compare against its `src/data/spec/principles/` file: every MUST, SHOULD, and MAY is there,
   possibly collapsed and never dropped silently.
5. A new filler pattern goes into the checklist, and into a Vale rule if a machine can see it.

---

Structure from [inside-lago-voice-skill](https://github.com/getlago/inside-lago-voice-skill), built by Anh-Tho Chuong
([@anhtho](https://www.linkedin.com/in/anhtho/), Lago). The template is generalized; the agentnative fills are this
project's.
