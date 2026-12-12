#!/usr/bin/env python3
"""Remove the search-presence monitor from a release tree.

The monitor is complete on `dev` and withheld from releases. On `main`, the
default branch, its workflow runs after every production deploy and every
Monday, and what it needs is not in place: the `search-presence.toml` site
config, the features it calls on the skill repo's `main`, and the
`search-presence` environment. Every run would fail, and the first would create
the environment with no branch policy.

Run this against a `release/*` branch after the overlay and before the
guarded-path strip, which removes this script. `dev` keeps every line, so the
monitor ships whole once those are in place and this script is deleted.

Usage:
    scripts/release/withhold-search-presence.py [--check]

    --check   Report what would change, without writing. It runs the residue
              scan on the tree the removals would leave, so exit 2 with a file
              list predicts a cut that passes.

Exit codes: 0 applied (or already clean); 1 drift, a missing tool, or a residue
scan that could not run, see stderr; 2 --check found pending changes and no
residue, which is the expected result before the cut (a usage error exits 2
too, and prints its own usage line).

Needs `rg`, and `trash` for the cut. Both are checked before anything is
deleted.

The monitor owns only whole files, so the cut only deletes. Drift is a hard
error, never a skip: a test matched by a deletion glob that is not the
monitor's, or a reference to the monitor that survives the deletions. Fix drift
on `dev` by PR and restart the cut from step 1, because step 3b strips this
script from the release branch. The
residue scan reads `.github/` and otherwise skips what `rg` skips by default
(hidden, gitignored and binary files). It also skips `bun.lock`,
`node_modules`, `dist`, this script, the guarded paths, which never reach
`main`, and top-level `scorecards/*.json`, which is audit data.
"""

from __future__ import annotations

import argparse
import pathlib
import re
import shutil
import subprocess
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]

# Globs for the files the monitor owns outright.
DELETE = (
    ".github/workflows/search-presence-monitor.yml",
    "docs/runbooks/search-presence-monitor.md",
    "scripts/search-presence/**/*",
    "tests/fixtures/search-presence/**/*",
    "tests/search-presence-*.test.ts",
)

# Nothing in a withheld tree may mention these. The bare name stays allowed: the
# view tally counts the skill's page walk under it, and that code ships.
RESIDUE = (
    "search-presence-monitor",
    "scripts/search-presence",
    "fixtures/search-presence",
    r"\./search-presence/",
    r"search-presence-[a-z]+\.test",
)
PATTERN = "|".join(RESIDUE)

# Scorecard JSON is audit output about third-party CLIs, whose evidence strings
# can name a marker.
AUDIT_DATA = re.compile(r"^scorecards/[^/]+\.json$")

SELF = "scripts/release/withhold-search-presence.py"

RESTART = "restart the cut from step 1 with the new <dev-sha>"

INSTALL = {"rg": "brew install ripgrep", "trash": "brew install trash-cli"}


class ScanError(Exception):
    pass


def _owned() -> list[str]:
    return sorted({p.relative_to(REPO).as_posix() for glob in DELETE for p in REPO.glob(glob) if p.is_file()})


def _survivors(deleted: set[str]) -> list[str]:
    """Lists the paths outside `deleted` that carry a marker."""
    found = subprocess.run(
        # `.github` is named because rg skips hidden directories, and a workflow
        # is what runs the monitor.
        ["rg", "-l", "--glob", "!bun.lock", "--glob", "!node_modules", "--glob", "!dist", "-e", PATTERN, ".", ".github"],
        cwd=REPO,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
    )
    if found.returncode not in (0, 1):  # 1 is no match, which is the good case; a signal death is negative
        raise ScanError(f"rg exited {found.returncode}: {found.stderr.strip()}")
    listed = subprocess.run(
        [str(REPO / "scripts/release/guarded-paths.sh")],
        capture_output=True,
        text=True,
        check=False,
    )
    if listed.returncode != 0:
        raise ScanError(f"guarded-paths.sh exited {listed.returncode}: {listed.stderr.strip()}")
    guarded = listed.stdout.strip()
    guarded_re = re.compile(guarded) if guarded else None
    paths = (line.removeprefix("./") for line in found.stdout.splitlines())
    return [
        p
        for p in paths
        if p != SELF and p not in deleted and not AUDIT_DATA.match(p) and not (guarded_re and guarded_re.search(p))
    ]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="report without writing")
    args = ap.parse_args()

    for tool in ("rg",) if args.check else ("rg", "trash"):
        if shutil.which(tool) is None:
            print(
                f"ERROR: {tool} is not on PATH; install it ({INSTALL[tool]}) and rerun. Nothing was deleted.",
                file=sys.stderr,
            )
            return 1

    owned = _owned()

    # A deletion glob can match a test of shipping code, which names no marker.
    foreign = [p for p in owned if p.endswith(".test.ts") and not re.search(PATTERN, (REPO / p).read_text())]
    if foreign:
        for p in foreign:
            print(f"DRIFT: {p}: matches a deletion glob but names no monitor path", file=sys.stderr)
        print(
            f"\nNothing was deleted. Rename the test or narrow DELETE on dev by PR, then {RESTART}.",
            file=sys.stderr,
        )
        return 1

    if owned and not args.check:
        subprocess.run(["trash", *owned], cwd=REPO, check=True)

    try:
        survivors = _survivors(set(owned))
    except ScanError as e:
        print(f"ERROR: the residue scan could not run: {e}", file=sys.stderr)
        return 1
    if survivors:
        print("DRIFT: search-presence monitor references survive in:", file=sys.stderr)
        for p in survivors:
            print(f"  {p}", file=sys.stderr)
        print(
            "\nIf the monitor owns a listed file, add it to DELETE; otherwise remove the reference. Do it on dev by PR,"
            " because step 3b strips this script from the release branch.",
            file=sys.stderr,
        )
        print(
            f"Nothing was deleted. After the fix lands, {RESTART}."
            if args.check
            else f"This tree has already lost the monitor's files: discard this release branch, then {RESTART}.",
            file=sys.stderr,
        )
        return 1

    if not owned:
        print("search-presence monitor already withheld from this tree")
        return 0
    if args.check:
        print(f"would withhold the search-presence monitor ({len(owned)} change(s)):")
        for p in owned:
            print(f"  delete {p}")
        return 2
    print(f"withheld the search-presence monitor ({len(owned)} change(s)); no references survive")
    for p in owned:
        print(f"  deleted {p}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
