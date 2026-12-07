# AI software factory (pilot)

Tickets in `tickets/` go through spec -> build (own git worktree) -> independent
inspection -> approval gate -> merge queue into local `main`. The plugin is vendored
in `.claude/plugins/factory/` (MIT, fork of patchy631/ai-software-factory with .NET
support; see its `CHANGES-dotnet.md`).

## Requirements
.NET 9 SDK, Node 22.18+, jq, git, Claude Code.

## Run
```bash
git checkout main && git pull            # the line runs from a clean main
claude --plugin-dir .claude/plugins/factory
> /factory:init      # first time only: re-checks commands, times `check`, adjusts config
> /factory:board
> /factory:run T-003 # start with the smallest ticket, read every station's output
```
Afterwards: `.claude/plugins/factory/bin/factory report`, review `git log`, then push
`main` yourself (the queue merges locally and never pushes; CI stays the final gate).

## What always goes to a person
See `alwaysEscalate` in `config.json`: project/CI files, the factory itself, the
wordlist and test vectors, and the cryptographic primitives. Diffs over 300 lines
and any deleted or renamed file also escalate.

## Pilot metrics (fill in after 5-10 tickets)
| Metric | Value |
|---|---|
| Merged on first build | |
| Escalated to a person | |
| Minutes per ticket | |
| Cost per ticket | |
