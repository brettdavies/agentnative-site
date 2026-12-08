#!/usr/bin/env python3
"""Remove the telemetry-lake feature from a release tree.

The lake is complete on `dev` and withheld from releases: it publishes a
privacy posture page describing telemetry, binds a permanent R2 lake, and
schedules a daily freshness check whose stall alert calls `notify()`, which
returns `unprovisioned` while no `EMAIL` binding exists. Shipping that puts a
page making a promise, and an alert that cannot keep it, in front of
production.

Run this against a `release/*` branch after the overlay and before the
guarded-path strip, which removes this script. `dev` keeps every line, so the
feature ships whole once the alert path is provisioned and this script is
deleted.

The structured-log emitter stays. It has no user-facing surface and every
Worker log site routes through it.

Usage:
    scripts/release/withhold-telemetry-lake.py [--check]

    --check   Report what would change and exit non-zero if anything would,
              without writing. It runs the residue scan on the tree the
              removals would leave, so a clean --check predicts a clean cut.
              Use it to tell an already-withheld tree from one that still
              carries the lake.

Exit codes: 0 applied (or already clean); 1 drift or a residue scan that could
not run, see stderr; 2 --check found pending changes and no residue.

Drift is a hard error, never a skip. A file that exists but no longer contains
the expected text means the feature changed shape on `dev`; silently skipping
it would ship the lake. The residue check at the end is the real guard: it
fails on any surviving reference regardless of which edit missed. It does not
scan what `rg` skips by default (hidden, gitignored and binary files),
`bun.lock`, `node_modules`, `dist`, this script, the guarded paths, which never
reach `main`, or top-level `scorecards/*.json`, which is audit data.
"""

from __future__ import annotations

import argparse
import pathlib
import re
import subprocess
import sys
from collections import Counter
from collections.abc import Iterable

REPO = pathlib.Path(__file__).resolve().parents[2]

# Files the feature owns outright.
DELETE = (
    "content/privacy.md",
    "src/worker/telemetry/lake-freshness.ts",
    "tests/telemetry-lake-freshness.test.ts",
    "docs/runbooks/sitewide-analytics.md",
)

# (path, exact text, replacement). Exact-match so drift errors instead of
# guessing.
EDITS: tuple[tuple[str, str, str], ...] = (
    # Build: stop emitting and linking the privacy page.
    ("src/build/07-subpages.mjs", "  { name: 'privacy', breadcrumb: 'Privacy' },\n", ""),
    ("src/build/10-sitemap.mjs", "    '/privacy',\n", ""),
    ("src/build/shell.mjs", '          <a href="/privacy">Privacy</a>\n', ""),
    # Worker: drop the lake cron and its bindings.
    (
        "src/worker/index.ts",
        "import { LAKE_FRESHNESS_CRON, type LakeFreshnessEnv, runLakeFreshnessCheck } from './telemetry/lake-freshness';\n",
        "",
    ),
    (
        "src/worker/index.ts",
        """  // Telemetry-lake freshness bindings. TELEMETRY_LAKE is the lake bucket
  // the daily cron lists for stall detection; TELEMETRY_ENVIRONMENT names
  // the deploy environment so the stall alert emails only from production
  // (everything else is log-only). Optional so tests that don't exercise
  // the cron can stub a minimal env.
  TELEMETRY_LAKE?: R2Bucket;
  TELEMETRY_ENVIRONMENT?: string;
""",
        "",
    ),
    (
        "src/worker/index.ts",
        """      case LAKE_FRESHNESS_CRON:
        await runLakeFreshnessCheck(env as LakeFreshnessEnv);
        return;
""",
        "",
    ),
    ("src/worker/telemetry/log.ts", "  | 'telemetry.lake-freshness'\n", ""),
    # Generated binding types.
    (
        "src/worker-configuration.d.ts",
        "\tTELEMETRY_LAKE: R2Bucket;\n\tSCORE_TELEMETRY: AnalyticsEngineDataset;",
        "\tSCORE_TELEMETRY: AnalyticsEngineDataset;",
    ),
    (
        "src/worker-configuration.d.ts",
        "\t\tTELEMETRY_LAKE: R2Bucket;\n\t\tSCORE_TELEMETRY: AnalyticsEngineDataset;",
        "\t\tSCORE_TELEMETRY: AnalyticsEngineDataset;",
    ),
    ("src/worker-configuration.d.ts", '\tTELEMETRY_ENVIRONMENT: "staging" | "production";\n', ""),
    ("src/worker-configuration.d.ts", '\t\tTELEMETRY_ENVIRONMENT: "staging";\n', ""),
    ("src/worker-configuration.d.ts", ' | "TELEMETRY_ENVIRONMENT"', ""),
    # The /audit dating test also pins the privacy page's dated inputs.
    (
        "tests/build.test.ts",
        "    expect(datedInputs.get(join(CONTENT_DIR, 'privacy.md'))).toEqual([join(CONTENT_DIR, 'privacy.md')]);\n",
        "",
    ),
    # A runbook link into the deleted analytics doc.
    (
        "docs/runbooks/live-scoring-monitoring.md",
        "# analytics token is the one to use (name in docs/runbooks/sitewide-analytics.md).\n",
        "# analytics token is the one to use (name in 1Password).\n",
    ),
    # wrangler.jsonc: logpush, the lake buckets, the daily cron, the env var.
    (
        "wrangler.jsonc",
        """  // Script-level Logpush opt-in. Without it the workers-trace-events
  // dataset receives nothing from this script and the telemetry-lake
  // export chain (Logpush → Pipelines → Iceberg on R2) has no input, with
  // no error anywhere. Inheritable key — env.staging restates it
  // explicitly per this repo's convention (see RELEASES-RATIONALE.md §
  // Wrangler env inheritance traps).
  "logpush": true,
""",
        "",
    ),
    (
        "wrangler.jsonc",
        """    },
    // TELEMETRY_LAKE — permanent Iceberg telemetry lake (the Logpush →
    // Pipelines sink target). Dedicated bucket pair so the lake's
    // lifecycle and credentials stay isolated from anc-score-cache, whose
    // prefix-scoped expiry rules must never touch lake data. Catalog +
    // Logpush setup: RELEASES.md § R2 telemetry-lake catalog and
    // docs/runbooks/sitewide-analytics.md.
    {
      "binding": "TELEMETRY_LAKE",
      "bucket_name": "anc-telemetry-lake"
    }
  ],
""",
        """    }
  ],
""",
    ),
    (
        "wrangler.jsonc",
        """  // Two schedules, dispatched in scheduled() on the controller's cron
  // string. Weekly: the web-board rescore, started through a single-flight
  // helper so a tick that lands during an in-flight batch coalesces
  // instead of running a second one (freshness between ticks comes from
  // the post-deploy hook POST /api/web-rescore and on-demand audits).
  // Daily at 06:00 UTC: the telemetry-lake freshness check, which lists
  // the lake bucket and alerts through the KV-deduped email path when the
  // newest ingest-written object is older than a day.
  "triggers": { "crons": ["0 9 * * SUN", "0 6 * * *"] },
""",
        """  // Weekly web-board rescore. The scheduled() handler starts the
  // web-rescore Workflow through a single-flight helper, so a tick that
  // lands during an in-flight batch coalesces instead of running a second
  // one. Freshness between ticks comes from the post-deploy hook
  // (POST /api/web-rescore) and on-demand audits.
  "triggers": { "crons": ["0 9 * * SUN"] },
""",
    ),
    (
        "wrangler.jsonc",
        """    "MCP_LEGACY_ENABLED": "true",
    // TELEMETRY_ENVIRONMENT names the deploy environment for the daily
    // lake-freshness check: the stall alert emails the operator only when
    // it reads "production"; every other value is log-only. Plain var,
    // not a secret — the value is just the environment's name.
    "TELEMETRY_ENVIRONMENT": "production"
  },
""",
        """    "MCP_LEGACY_ENABLED": "true"
  },
""",
    ),
    (
        "wrangler.jsonc",
        """      // Explicit restatement: `logpush` is an inheritable key, and without
      // the opt-in the workers-trace-events dataset receives nothing from
      // the staging script — the lake export chain goes dark silently.
      "logpush": true,
""",
        "",
    ),
    (
        "wrangler.jsonc",
        """      // Explicit override: `triggers` is an inheritable key, so staging
      // states its crons deliberately rather than silently inheriting the
      // top-level ones. Staging runs the same weekly rescore so its board
      // exercises the exact production path during soak, and the same
      // daily lake-freshness check, which is log-only off production. See
      // RELEASES-RATIONALE.md § Wrangler env inheritance traps.
      "triggers": { "crons": ["0 9 * * SUN", "0 6 * * *"] },
""",
        """      // Explicit override: `triggers` is an inheritable key, so staging
      // states its cron deliberately rather than silently inheriting the
      // top-level one. Staging runs the same weekly rescore so its board
      // exercises the exact production path during soak. See
      // RELEASES-RATIONALE.md § Wrangler env inheritance traps.
      "triggers": { "crons": ["0 9 * * SUN"] },
""",
    ),
    (
        "wrangler.jsonc",
        """        {
          "binding": "SCORE_CACHE",
          "bucket_name": "anc-score-cache-staging"
        },
        {
          "binding": "TELEMETRY_LAKE",
          "bucket_name": "anc-telemetry-lake-staging"
        }
""",
        """        {
          "binding": "SCORE_CACHE",
          "bucket_name": "anc-score-cache-staging"
        }
""",
    ),
    (
        "wrangler.jsonc",
        """        "WEB_AUDIT_DEBUG": "true",
        // TELEMETRY_ENVIRONMENT: any value other than "production" makes
        // the daily lake-freshness check log-only — the staging lake is
        // legitimately quiet most days, and routine staging alerts would
        // train the operator to ignore the production key.
        "TELEMETRY_ENVIRONMENT": "staging"
""",
        """        "WEB_AUDIT_DEBUG": "true"
""",
    ),
    # The cron drift-guard now describes one schedule, not two.
    (
        "tests/wrangler-config.test.ts",
        """  test('env.staging.triggers.crons is an explicit override that matches the top-level schedules', () => {
    // `triggers` is inheritable, so staging must state its crons
    // deliberately. Both envs run the same weekly web-rescore + daily
    // lake-freshness schedules; a staging block that silently drops the
    // override would re-inherit whatever top level says, and a divergent
    // schedule would mean soak no longer exercises the production path.
    expect(staging.triggers).toBeDefined();
    const stagingCrons = (staging.triggers as Record<string, unknown>).crons;
    const topCrons = (config.triggers as Record<string, unknown>).crons;
    expect(Array.isArray(stagingCrons)).toBe(true);
    expect(stagingCrons).toEqual(['0 9 * * SUN', '0 6 * * *']);
    expect(topCrons).toEqual(['0 9 * * SUN', '0 6 * * *']);
  });
""",
        """  test('env.staging.triggers.crons is an explicit override that matches the top-level schedule', () => {
    // `triggers` is inheritable, so staging must state its cron
    // deliberately. Both envs run the same weekly web-rescore; a staging
    // block that silently drops the override would re-inherit whatever top
    // level says, and a divergent schedule would mean soak no longer
    // exercises the production path.
    expect(staging.triggers).toBeDefined();
    const stagingCrons = (staging.triggers as Record<string, unknown>).crons;
    const topCrons = (config.triggers as Record<string, unknown>).crons;
    expect(Array.isArray(stagingCrons)).toBe(true);
    expect(stagingCrons).toEqual(['0 9 * * SUN']);
    expect(topCrons).toEqual(['0 9 * * SUN']);
  });
""",
    ),
    # Comment blocks whose describes are removed below.
    (
        "tests/wrangler-config.test.ts",
        """// The TELEMETRY_LAKE binding is non-inheritable per env, so both top-level
// (prod) and env.staging must declare it. Each env points at a DISTINCT
// bucket so staging traffic never lands in the permanent production lake —
// and the dedicated bucket pair keeps the lake's lifecycle and credentials
// isolated from anc-score-cache's prefix-scoped expiry rules. This guard
// fires loudly if either pin moves.

// Script-level Logpush opt-in: without `logpush: true` the
// workers-trace-events dataset receives nothing from the script, and the
// whole lake export chain (Logpush → Pipelines → Iceberg) goes dark with
// no error anywhere. `logpush` is an inheritable key; this repo states
// inheritable keys explicitly under env.staging, so both blocks are pinned.

""",
        "",
    ),
)

# Top-level `describe(...)`/`test(...)` blocks to remove wholesale, as
# (path, opening text).
BLOCKS = (
    ("tests/wrangler-config.test.ts", "describe('wrangler.jsonc — TELEMETRY_LAKE R2 bindings (telemetry plan U1)'"),
    ("tests/wrangler-config.test.ts", "describe('wrangler.jsonc — script-level logpush opt-in (telemetry plan U1)'"),
    ("tests/wrangler-config.test.ts", "describe('wrangler.jsonc — TELEMETRY_ENVIRONMENT var (telemetry plan U3)'"),
    (
        "tests/wrangler-config.test.ts",
        "describe('RELEASES.md — R2 telemetry-lake catalog setup commands (telemetry plan U1)'",
    ),
    ("tests/e2e/flows.e2e.ts", "test.describe('privacy posture page'"),
)

# Banner-delimited sections to remove, as (path, title substring). The suite
# separates sections with a rule comment. A section's tests are BLOCKS; what
# goes here is its banner and the comment prose under it, which ends at the
# first line of code or the next banner, because code another section owns can
# sit between this banner and the next.
BANNER_SECTIONS = (
    ("tests/wrangler-config.test.ts", "Telemetry-lake R2 bindings + Logpush opt-in"),
    ("tests/wrangler-config.test.ts", "TELEMETRY_ENVIRONMENT var"),
)

# Regex-delimited regions, as (path, pattern, replacement, titles it removes).
REGIONS: tuple[tuple[str, str, str, tuple[str, ...]], ...] = (
    # Matched by its key alone: the entry's fingerprint and day move with the page.
    (
        "src/data/head-dates.json",
        r'  "/privacy": [^\n]*\n',
        "",
        (),
    ),
    (
        "tests/build.test.ts",
        r"\n  test\('privacy twin opens with frontmatter derived from its source; HTML stays clean'.*?\n  \}\);\n",
        "\n",
        ("privacy twin opens with frontmatter derived from its source; HTML stays clean",),
    ),
    (
        "tests/wrangler-config.test.ts",
        r"// The daily lake-freshness check names its environment from this var and\n(?://[^\n]*\n)+\n",
        "",
        (),
    ),
    (
        "tests/wrangler-config.test.ts",
        r"// R2 Data Catalog enablement on the lake buckets lives in the Cloudflare\n(?://[^\n]*\n)+\n",
        "",
        (),
    ),
    (
        "RELEASES.md",
        r"\n#### R2 telemetry-lake catalog\n.*?\n(?=## Live-scoring \(v3\) release procedure\n)",
        "\n",
        (),
    ),
)

# A describe or test opening and its title. Every removal names what it may
# take: an exact edit owns the titles in its own text, a block owns the
# titles inside its braces, a region owns the titles it lists, and a banner
# section owns none. A title that disappears without an owner is code the
# feature does not own, so the cut fails rather than shipping a tree with
# unrelated tests missing.
TITLE_RE = re.compile(r"^[ \t]*(?:test\.)?(?:describe|test)\(\s*'([^'\n]*)'", re.M)

# Nothing in a withheld tree may mention these.
RESIDUE = (
    "anc-telemetry-lake",
    "TELEMETRY_LAKE",
    "TELEMETRY_ENVIRONMENT",
    "lake-freshness",
    "sitewide-analytics",
    "logpush",
    "/privacy",
    "privacy.md",
)

# Scorecard JSON is audit output about third-party CLIs. Its evidence strings
# and subcommand lists can name a Cloudflare feature or a URL path that RESIDUE
# also matches, and the lake's own wiring never lives in a data file.
AUDIT_DATA = re.compile(r"^scorecards/[^/]+\.json$")

SELF = "scripts/release/withhold-telemetry-lake.py"


class ScanError(Exception):
    pass


def _survivors(post: dict[str, str] | None = None, skip: Iterable[str] = ()) -> list[str]:
    """Lists the paths that still carry a marker.

    `post` holds the text that pending removals would leave in files not yet
    written, and `skip` the paths whose text on disk is replaced by it or by a
    pending deletion.
    """
    pattern = "|".join(RESIDUE)
    found = subprocess.run(
        ["rg", "-l", "--glob", "!bun.lock", "--glob", "!node_modules", "--glob", "!dist", "-e", pattern],
        cwd=REPO,
        stdin=subprocess.DEVNULL,  # rg searches a piped or redirected stdin instead of the tree
        capture_output=True,
        text=True,
        check=False,
    )
    if found.returncode not in (0, 1):  # 1 is no match, which is the good case; a signal death is negative
        raise ScanError(f"rg exited {found.returncode}: {found.stderr.strip()}")
    guarded = subprocess.run(
        [str(REPO / "scripts/release/guarded-paths.sh")],
        capture_output=True,
        text=True,
        check=False,
    ).stdout.strip()
    guarded_re = re.compile(guarded) if guarded else None
    replaced = set(skip)
    hits = [ln for ln in found.stdout.splitlines() if ln not in replaced]
    hits += [rel for rel, text in (post or {}).items() if re.search(pattern, text)]
    return [
        ln
        for ln in hits
        if ln.strip() and ln != SELF and not AUDIT_DATA.match(ln) and not (guarded_re and guarded_re.search(ln))
    ]


def _residue_exit(post: dict[str, str] | None = None, skip: Iterable[str] = ()) -> int | None:
    """Prints what the scan found and returns the exit code, or None when the tree is clean."""
    try:
        residue = _survivors(post, skip)
    except ScanError as e:
        print(f"ERROR: the residue scan could not run: {e}", file=sys.stderr)
        return 1
    if not residue:
        return None
    print("DRIFT: telemetry-lake references survive in:", file=sys.stderr)
    for r in residue:
        print(f"  {r}", file=sys.stderr)
    return 1


def _drop_block(text: str, opening: str) -> str | None:
    """Removes a brace-balanced block starting at `opening`, plus trailing blanks."""
    start = text.find(opening)
    if start == -1:
        return None
    i = text.index("{", start)
    depth = 0
    for j in range(i, len(text)):
        if text[j] == "{":
            depth += 1
        elif text[j] == "}":
            depth -= 1
            if depth == 0:
                end = text.find("\n", j)
                while end + 1 < len(text) and text[end + 1] == "\n":
                    end += 1
                return text[:start] + text[end + 1:]
    return None


RULE = "// " + "-" * 75 + "\n"


def _drop_banner_section(text: str, title: str) -> str | None:
    """Removes a rule-delimited banner and the comment prose under it."""
    i = text.find(title)
    if i == -1:
        return None
    start = text.rfind(RULE, 0, i)
    if start == -1:
        return None
    # Two rules bracket the title; the section's prose follows the second.
    after_title = text.find(RULE, i)
    if after_title == -1:
        return None
    end = after_title + len(RULE)
    while end < len(text) and not text.startswith(RULE, end):
        nl = text.find("\n", end)
        stop = len(text) if nl == -1 else nl + 1
        line = text[end:stop].strip()
        if line and not line.startswith("//"):
            break
        end = stop
    return text[:start] + text[end:]


def _titles(text: str) -> Counter[str]:
    return Counter(TITLE_RE.findall(text))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="report without writing")
    args = ap.parse_args()

    changed: list[str] = []
    deleted: list[str] = []
    errors: list[str] = []
    # Every edit reads and writes these in-memory copies, so --check runs the
    # same chain of removals the real cut does and the ownership guard sees
    # the final text either way.
    texts: dict[str, str] = {}
    originals: dict[str, str] = {}
    owned: dict[str, Counter[str]] = {}

    def load(rel: str) -> str | None:
        if rel not in texts:
            p = REPO / rel
            if not p.exists():
                return None
            texts[rel] = originals[rel] = p.read_text()
        return texts[rel]

    def own(rel: str, titles: Counter[str]) -> None:
        owned.setdefault(rel, Counter()).update(titles)

    for rel in DELETE:
        p = REPO / rel
        if not p.exists():
            continue
        changed.append(f"delete {rel}")
        deleted.append(rel)
        if not args.check:
            subprocess.run(["trash", str(p)], check=True)

    for rel, old, new in EDITS:
        s = load(rel)
        if s is None:
            continue
        n = s.count(old)
        if n == 0:
            continue  # already applied
        if n > 1:
            errors.append(f"{rel}: {n} matches for an edit expecting one; the feature changed shape")
            continue
        changed.append(f"edit   {rel}")
        own(rel, _titles(old) - _titles(new))
        texts[rel] = s.replace(old, new)

    for rel, opening in BLOCKS:
        s = load(rel)
        if s is None or opening not in s:
            continue
        out = _drop_block(s, opening)
        if out is None:
            errors.append(f"{rel}: unbalanced braces after {opening[:60]}")
            continue
        changed.append(f"block  {rel}: {opening[:50]}")
        own(rel, _titles(s) - _titles(out))
        texts[rel] = out

    for rel, title in BANNER_SECTIONS:
        t = load(rel)
        if t is None or title not in t:
            continue
        out = _drop_banner_section(t, title)
        if out is None:
            errors.append(f"{rel}: could not bracket the section titled {title!r}")
            continue
        changed.append(f"section {rel}: {title}")
        texts[rel] = out

    for rel, pattern, repl, titles in REGIONS:
        s = load(rel)
        if s is None or not re.search(pattern, s, re.DOTALL):
            continue
        changed.append(f"region {rel}")
        own(rel, Counter(titles))
        texts[rel] = re.sub(pattern, repl, s, count=1, flags=re.DOTALL)

    for rel, text in texts.items():
        unowned = _titles(originals[rel]) - _titles(text) - owned.get(rel, Counter())
        if unowned:
            errors.append(f"{rel}: removes tests the lake does not own: {sorted(unowned)}")

    if errors:
        for e in errors:
            print(f"DRIFT: {e}", file=sys.stderr)
        print("\nThe lake changed shape on dev. Update this script to match before cutting.", file=sys.stderr)
        return 1

    if not args.check:
        for rel, text in texts.items():
            if text != originals[rel]:
                (REPO / rel).write_text(text)

    if args.check:
        if (code := _residue_exit(texts, [*deleted, *texts])) is not None:
            return code
        if changed:
            print(f"would withhold the telemetry lake ({len(changed)} change(s)):")
            for c in changed:
                print(f"  {c}")
            return 2
        print("telemetry lake already withheld from this tree")
        return 0

    # Removing a block leaves the blank lines that surrounded it, which the
    # repo's formatter counts as an error. Format what was touched rather than
    # hand-patching each seam; `format` only reflows, so it cannot change
    # behaviour the way `check --write`'s lint fixes could.
    touched = sorted(
        {c.split(None, 1)[1].split(":", 1)[0].strip() for c in changed if not c.startswith("delete")}
    )
    formattable = [t for t in touched if t.endswith((".ts", ".mjs", ".js", ".json", ".jsonc"))]
    if formattable:
        subprocess.run(
            ["bun", "x", "biome", "format", "--write", *formattable],
            cwd=REPO,
            capture_output=True,
            check=False,
        )

    # The real guard: whichever edit missed, a surviving reference fails here.
    if (code := _residue_exit()) is not None:
        return code

    if not changed:
        print("telemetry lake already withheld from this tree")
        return 0
    print(f"withheld the telemetry lake ({len(changed)} change(s)); no references survive")
    return 0


if __name__ == "__main__":
    sys.exit(main())
