# site Vale rule pack

Auto-generated reference for the rules enforced by `styles/site/*.yml`. Each rule's narrative rationale lives in
`BRAND.md` (universal) or `PRODUCT.md` (channel). The rule pack is the executable contract for the literal phrases /
regex; this README is the human-readable companion.

## site.AppealWords

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Borrowed authority: `<matched text>`. Let the check ids and scorecards show it.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `cutting-edge`
- `developer-friendly`
- `developer-loved`
- `game-changing`
- `industry-leading`
- `powerful`
- `revolutionary`
- `seamless`
- `seamlessly`
- `world-class`

## site.BannedAesthetics

*Source: PRODUCT.md § Aesthetic Direction: banned visual patterns.*

**Message:** Banned aesthetic pattern `<matched text>`: anti-reference per the site's design context; choose a different
pattern or describe the underlying need without the loaded label.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/main/styles/site/README.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `card grid`
- `glassmorphism`
- `gradient text`
- `hero section`
- `icon-headed`
- `neon accent`
- `sparkline`

## site.BannedFonts

*Source: PRODUCT.md § Aesthetic Direction: second-favorite font reflex.*

**Message:** Banned font name `<matched text>`: second-favorite font reflex per the impeccable font-selection procedure.
Cite by category, not by name.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/main/styles/site/README.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `DM Sans`
- `Fraunces`
- `Instrument Serif`
- `Inter`
- `Lora`
- `Outfit`
- `Plex`
- `Plus Jakarta Sans`
- `Space Grotesk`

## site.BridgeWords

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Bridge word: `<matched text>`. Rewrite until the paragraphs connect without it.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `furthermore`
- `in addition`
- `moreover`
- `that said`

## site.EmDash

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** More than three em-dashes in one document: use periods, commas or parentheses.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

## site.Emoji

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Emoji: `<matched text>`. No emoji on any surface.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `[\x{1F300}-\x{1FAFF}]`
- `[\x{2600}-\x{27BF}]`

## site.Exclamation

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Exclamation mark: `<matched text>`. State it flatly.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `!`

## site.FirstPerson

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** First person: `<matched text>`. The site speaks as a standard; name the site, the check, or the tool.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `let's`
- `our`
- `ours`
- `we`
- `we're`
- `we've`

## site.LinkText

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Link text: `<matched text>`. Use the path, the command, or the name of what the link opens.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `click here`
- `learn more`
- `read more`

## site.Minimizers

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Minimizer: `<matched text>`. It adds nothing and insults the reader still working it out.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `(?<!-)simple`
- `easily`
- `easy`
- `just`
- `simply`

## site.PageDeixis

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Page deixis: `<matched text>`. This text also reaches MCP, audit rows and the result page; name the thing.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `as above`
- `as below`
- `as described above`
- `see above`
- `see below`
- `shown above`
- `shown below`
- `the example above`
- `the example below`
- `the table above`
- `the table below`
- `this page`

## site.Preamble

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Preamble: `<matched text>`. Start with the point, not the announcement of it.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `as you can see`
- `here is why`
- `here's why`
- `in this article`
- `in this guide`
- `in this section`
- `it is worth noting`
- `it's worth noting`
- `let us`
- `needless to say`
- `one key`
- `worth noting`

## site.Softeners

*Source: docs/research/VOICE.md § Machine-checked rules.*

**Message:** Softener: `<matched text>`. State the requirement or the step.

**Rationale:** <https://github.com/brettdavies/agentnative-site/blob/dev/docs/research/VOICE.md>

**Pack default severity:** `warning` (overridden per-channel via `.vale.ini`).

**Enforced tokens** (case-insensitive, auto-bounded by Vale):

- `(?<!how )often`
- `in general`
- `might`
- `somewhat`

<!-- generated by scripts/generate-pack-readme.mjs from styles/site/*.yml. Do not edit by hand. -->
