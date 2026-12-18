Build the CLI to run with no prompt, print structured output, and fail with an exit code and a message to act on.

The CLI standard has eight principles, ordered from what stops a run to what makes it costly.

## Let a run finish

1. [Never block on a prompt](/p1). An agent cannot type, so a confirmation or a password prompt stalls the run until it
   times out. Take every input from a flag, an environment variable, or stdin.
2. [Print data a program can read](/p2). Data goes to stdout in a machine-readable format, and progress and warnings go
   to stderr.

## Let an agent learn the tool

3. [Layer the help](/p3). `--help` gives the summary and the flags, then working examples.
4. [Fail early, with the fix](/p4). An error names what failed, why, and what to do next, with an exit code a script can
   branch on.

## Let an agent act safely

5. [Separate reads from writes](/p5). A command's name and help show whether it changes anything, `--dry-run` previews a
   change, and a destructive command needs an explicit confirmation flag.
6. [Compose with other tools](/p6). Handle a closed pipe, check for a terminal before adding color, and name subcommands
   in one consistent pattern.

## Let an agent afford it

7. [Bound the output](/p7). A context window is finite, so give the caller flags that cut the output to what it asked
   for.
8. [Ship a skill file](/p8). A top-level `AGENTS.md` or `SKILL.md` states the workflows and idioms that `--help` cannot.

## Check your CLI

[Install `anc`](/install), then audit the project you are standing in:

```bash
anc audit .
```

`anc audit . --principle 4` runs the checks of one principle. A passing audit shows what `anc` saw in the tool. It does
not mean agents run it well.

[Audit your CLI](/audit?lane=cli) on the web, or compare tools on the [CLI scorecards](/scorecards?lane=cli). The exact
requirement wording is in [the spec](https://github.com/brettdavies/agentnative-site/tree/main/src/data/spec).
