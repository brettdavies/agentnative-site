# Governance

## Who decides

[Brett Davies](https://github.com/brettdavies) is the only maintainer of `agentnative-site`. The maintainer decides what
the project takes on, which changes merge, and when each release ships.

## How a change is made

1. A bug report or a proposal starts as an issue. [`CONTRIBUTING.md`](./CONTRIBUTING.md#contribution-tiers) says which
   form to use, and which changes need an agreed design before any code.
2. Code arrives as a pull request against `dev`, where the automated checks must pass.
3. A release moves `dev` to `main`, and `anc.dev` serves `main`. [`RELEASES.md`](./RELEASES.md) has the procedure.

## Checks, scores, and the spec

Each check applies one rule to every website or tool it grades. A disputed result is settled by whether the rule was
applied correctly, and a rule changes for everyone or not at all. The [methodology](https://anc.dev/methodology) states
how scores are calculated.

The CLI spec in [`src/data/spec/`](./src/data/spec) is frozen at 0.8.0 and takes no changes.

## Security reports

[`SECURITY.md`](./SECURITY.md) says how to report a vulnerability in private.

## New maintainers

There is no process for adding maintainers. This file will describe one before a second maintainer joins.
