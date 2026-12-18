# P4: Fail Fast with Actionable Errors

## Definition

CLI tools MUST detect invalid state early, exit with a structured error, and tell the caller three things: what failed,
why, and what to do next. An error that says "operation failed" gives an agent nothing to act on.

Step 4 of the [CLI guide](/guides/cli): fail early, with the fix.

## Why Agents Need It

Agents operate in a retry loop: attempt, observe, decide. When an error is vague or unstructured (a bare stack trace, a
one-word failure, a mixed-channel splurge), the agent cannot tell whether to retry, re-authenticate, fix configuration,
or escalate to the user. Distinct exit codes paired with this standard's published mapping let the agent act correctly
on the first read. The difference between exit code 77 (re-authenticate) and exit code 78 (fix config) determines
whether the agent retries OAuth or asks the user to check their config file. Getting that wrong wastes entire
conversation turns.

Codes 77 and 78 follow BSD `sysexits.h` (`EX_NOPERM`, `EX_CONFIG`). Most CLIs today do not distinguish auth from config
errors at the exit-code layer; this standard adopts `sysexits.h` numbering so agents can disambiguate.

## Requirements

Flag names below follow the [flag-name reading rule](/about#flag-names): a single-dash spelling stands in for a
double-dash name only in a help that declares no double-dash names, and a single letter counts only through its help
definition.

**MUST:**

- Parse arguments with `try_parse()` instead of `parse()`. Clap's `parse()` calls `process::exit()` directly, bypassing
  custom error handlers, which means `--output json` cannot emit JSON parse errors. `try_parse()` returns a `Result` the
  tool can format:

  ```rust
  let cli = Cli::try_parse()?;
  ```

- Error types map to distinct exit codes. Use 77 when the CLI has an auth surface and 78 when it has a config surface; 0
  (success), 1 (general command error), and 2 (usage / argument error) are universal.
- Every error message names **the failure**, **the cause**, and **a concrete remediation**: a command to run or a value
  to set, not a hint to consult documentation. Example:

  ```text
  Authentication failed: token expired (expires_at: 2026-03-25T00:00:00Z).
  Run `tool auth refresh` or set TOOL_TOKEN.
  ```

**SHOULD:**

- Error types use a structured enum (via `thiserror` in Rust) with variant-to-kind mapping for JSON serialization.
  Agents match on error kinds programmatically rather than parsing message text.
- *(Applies when: CLI makes network calls.)* Config and auth validation happen before any network call, failing at the
  earliest possible point. The three-tier structure (meta-commands, local-only commands, network commands) is defined in
  [P6](/p6); this requirement covers the network-call ordering it implies.
- Error output respects the active JSON output mode, as [P2](/p2) defines it: JSON-formatted errors go to stderr when
  JSON output is selected, consistent with P2's stream discipline (stdout for data, stderr for diagnostics).
- *(Applies when: rejecting input against an enum or a fixed-allowed-values set.)* The error message includes the valid
  set. `unknown command 'lst' (valid: list, get, create, update, delete)` is more useful than `unknown command 'lst'`:
  the agent learns the surface from the failure instead of going back to `--help`.

## Evidence

- `Cli::try_parse()` in `main()`, not `Cli::parse()`.
- Error enum with `#[derive(Error)]` and distinct variants for config, auth, and command errors.
- `exit_code()` method on the error type returning variant-specific codes.
- `kind()` method returning a machine-readable string for JSON serialization.
- `run()` function returning `Result<(), AppError>`, not calling `process::exit()` internally.
- Error messages containing remediation steps ("run X" or "set Y") alongside the cause.

## Anti-Patterns

- `Cli::parse()` anywhere in the codebase, because it silently prevents JSON error output.
- `process::exit()` in library code or command handlers. Only `main()` MAY call it, after all error handling.
- A single catch-all error variant that maps everything to exit code 1.
- Error messages that state the symptom without the cause or fix ("Error: request failed").
- Panics (`unwrap()`, `expect()`) on recoverable errors in production code paths.

Measured by audit IDs `p4-try-parse`, `p4-bad-args`, `p4-exit-codes`, `p4-actionable-errors`, `p4-error-module`,
`p4-error-types`, `p4-json-error-output`, `p4-enumerate-valid-set`, `p4-process-exit`, `p4-sys-exit`, `code-unwrap`,
`code-bare-except`. Run `anc audit --principle 4 .` against the CLI under test to see each.
