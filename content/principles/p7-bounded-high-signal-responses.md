# P7: Bounded, High-Signal Responses

## Definition

CLI tools MUST provide mechanisms to control output volume. Agent context windows are finite and expensive: a tool that
dumps tens of thousands of lines of unfiltered output wastes tokens on every request and can exceed smaller context
windows entirely, breaking the conversation that invoked it. "High-signal" here means the bytes that survive `--quiet`
are the ones the caller asked for (data and errors), not progress, decoration, or chatter.

Step 7 of the [CLI guide](/guides/cli): bound the output.

## Why Agents Need It

Unbounded CLI output is expensive for any agent: token cost and context-window capacity for LLM agents, parse cost and
memory pressure for scripts, schedulers, and other automation. Either way, the agent ends up truncating (losing
potentially important data) or consuming the full response (wasting cycles on noise). Bounded output with `--quiet`,
`--verbose`, and `--limit` flags gives the agent precise control over how much data arrives, keeping responses
high-signal and inside budget.

## Requirements

Flag names below follow the [flag-name reading rule](/about#flag-names): a single-dash spelling stands in for a
double-dash name only in a help that declares no double-dash names, and a single letter counts only through its help
definition.

**MUST:**

- A `--quiet` flag suppresses non-essential output: progress indicators, informational messages, decorative formatting.
  When `--quiet` is set, only requested data and errors appear. Implementations route diagnostics through a macro that
  short-circuits when quiet is on:

  ```rust
  macro_rules! diag {
      ($cfg:expr, $($arg:tt)*) => {
          if !$cfg.quiet { eprintln!($($arg)*); }
      }
  }
  ```

- *(Applies when: CLI has list-style commands.)* List operations clamp to a documented default maximum. A `list` without
  `--limit` does not return more than a configurable ceiling (e.g., 100 items). If more items exist, the output indicates
  truncation: `"truncated": true` in JSON, a stderr note in text mode.

**SHOULD:**

- A `--verbose` flag (or `-v` / `-vv`) escalates diagnostic detail when agents need to debug failures.
- *(Applies when: CLI has list-style commands.)* A `--limit` flag, `--max-results`, or another option whose definition
  bounds the number of items returned lets callers request exactly the number of items they want. `--limit` is the
  canonical name. `--max`, `--top`, and `-n` are examples of the others, and each one counts by its definition:
  `-m, --max int  maximum number of releases to fetch` meets this, and `--max <DEPTH>  Maximum directory depth` does
  not.
- *(Applies when: CLI has commands that can run unbounded: a subcommand named for serving, watching, tailing, following,
  or streaming, or a tool whose own help describes it as a server or watcher.)* A `--timeout` flag, or a documented
  equivalent (`--deadline`, `--max-time`), bounds execution time. An agent waiting indefinitely on a command that never
  returns cannot proceed. Network calls stay with the network timeout requirement in [P6](/p6).

**MAY:**

- *(Applies when: CLI returns paginated results.)* Cursor-based pagination flags (`--after`, `--before`, `--cursor`) for
  efficient traversal of large result sets. Positional paging (`--page`, `--offset`) does not meet this: its pages drift
  when results change between calls, which is the failure cursor pagination exists to prevent.
- Automatic verbosity reduction in non-TTY contexts (the same behavior `--quiet` explicitly requests).

## Evidence

- A `--quiet` flag with a falsey-value parser and an env-var binding.
- A diagnostic macro (or equivalent gate) that short-circuits when `quiet` is true.
- `--limit`, `--max-results`, or another option whose definition bounds the number of items returned, on every list /
  search command.
- Pagination clamping logic (e.g., `min(requested, MAX_RESULTS)`).
- `--timeout` flag, or a documented equivalent (`--deadline`, `--max-time`), with a sensible default.
- `--verbose` flag for diagnostic escalation.
- A `suppress_diag()` method that returns true when quiet is set or when the output format is JSON / JSONL.

## Anti-Patterns

- List commands that return all results with no default limit: an agent listing 50,000 items floods its context window.
- No `--quiet` flag: agents consuming JSON output still receive interleaved diagnostic text on stderr.
- `--verbose` as the only output control. If there is no way to reduce output, bounded responses do not exist.
- Progress bars or spinners that write to stderr in non-TTY contexts, adding noise to agent logs.
- No `--timeout` on network operations. A stalled request blocks the agent indefinitely.

Measured by audit IDs `p7-quiet`, `p7-output-clamping`, `p7-verbose`, `p7-limit`, `p7-timeout-behavioral`,
`p7-cursor-pagination`, `p7-auto-verbosity`, `p7-naked-println`. Run `anc audit --principle 7 .` against the CLI under
test to see each.
