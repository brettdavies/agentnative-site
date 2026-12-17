# P5: Safe Retries and Explicit Mutation Boundaries

## Definition

Every CLI with write operations MUST support `--dry-run` so agents can preview a mutation before committing it. Commands
MUST make the read-vs-write distinction visible from name and `--help` alone, and destructive writes MUST require
explicit confirmation. An agent that cannot distinguish a safe read from a dangerous write will either avoid the tool or
execute mutations blindly. Both are failure modes.

An operation is destructive by its effect: it deletes or overwrites data the tool cannot regenerate, or it modifies many
records at once. Clearing data the tool rebuilds on demand, such as a cache, is not destructive. A name cannot show an
effect, so a tool's author can declare that a subcommand whose name reads as destructive does not have this effect, and
a grader that detects destructive operations by name applies that declaration as the author's claim. A false declaration
is the author's published statement. A declaration cannot cover `delete`, `destroy`, `purge`, or `wipe`: those names
always read as destructive, so a subcommand with one of them requires the confirmation flag.

Step 5 of the [CLI guide](/guides/cli): separate reads from writes.

## Why Agents Need It

Agent harnesses commonly retry failed operations. If a write operation is not idempotent, a retry creates duplicates,
corrupts data, or trips rate limits. When destructive operations require explicit confirmation (`--force`, `--yes`) and
support preview (`--dry-run`), an agent can safely explore what a command would do before committing to it. The
confirmation gate exists so one call cannot lose data an agent needs, and clearing a cache loses none. Read-only tools
are inherently safe for retries, but they still benefit from help text that names the mutation contract: "this does not
modify state" is a better sentence to put in `--help` than to assume.

## Requirements

Flag names below follow the [flag-name reading rule](/about#flag-names): a single-dash spelling stands in for a
double-dash name only in a help that declares no double-dash names, and a single letter counts only through its help
definition.

**MUST:**

- *(Applies when: CLI has destructive operations.)* Destructive operations (those that delete or overwrite data the tool
  cannot regenerate, or modify many records at once) require an explicit confirmation flag. Clearing data the tool
  rebuilds on demand, such as a cache, is not destructive, and neither is a subcommand whose author declares that its
  name reads as destructive but it does not have this effect. A subcommand named `delete`, `destroy`, `purge`, or `wipe`
  MUST require the flag whatever its author declares. `--yes` and `--force` are the recommended names; a flag under
  another name satisfies the requirement when the command's `--help` documents it as the flag that confirms the
  operation without a prompt (`terraform destroy -auto-approve`). Without the flag, the tool refuses the operation or
  enters dry-run mode. It MUST NOT mutate silently.
- *(Applies when: CLI has both read and write operations.)* The distinction between read and write commands is clear
  from the command name and help text alone. An agent reading `--help` immediately knows whether a command mutates
  state.
- *(Applies when: CLI has write operations.)* A `--dry-run` flag is present on every write command. When set, the
  command validates inputs and reports what it would do without executing. Dry-run output respects `--output json` so
  agents can parse the preview programmatically.

**SHOULD:**

- Write operations are idempotent where the domain allows it. Running the same command twice produces the same end
  state, not a doubled effect.

## Evidence

- `--dry-run` flag on commands that create, update, or delete resources.
- A confirmation flag on each command that deletes or overwrites data the tool cannot regenerate, or modifies many
  records at once: `--yes` or `--force`, or a documented equivalent such as `-auto-approve` on `terraform destroy`.
- Command names that signal intent: `add`, `remove`, `delete`, `create` for writes; `list`, `show`, `get`, `search` for
  reads.
- Dry-run output that shows what *would* change without executing.

## Anti-Patterns

- A `delete` command that executes immediately without `--force` or confirmation.
- A declaration that a command is not destructive when its effect is: it clears the grader's check, and the false claim
  stands as the author's published statement.
- A declaration for a `delete`, `destroy`, `purge`, or `wipe` subcommand: the grader refuses it and still requires the
  confirmation flag.
- Write commands sharing a name pattern with read commands (e.g., a `sync` that silently overwrites local state).
- No `--dry-run` option on bulk operations, where a preview prevents costly mistakes.
- Operations that fail on retry because the first attempt partially succeeded: non-idempotent writes without rollback.

Measured by audit IDs `p5-force-yes`, `p5-read-write-distinction`, `p5-dry-run`. Run `anc audit --principle 5 .` against
the CLI under test to see each. `p5-force-yes` detects destructive subcommands by name and reads an author's declaration
from `not_destructive` under `[p5]` in `.anc.toml`. It refuses an entry for `delete`, `destroy`, `purge`, or `wipe`, and
says so in the requirement's scorecard row; the row names each subcommand it applies a declaration to and the file that
supplied it.
