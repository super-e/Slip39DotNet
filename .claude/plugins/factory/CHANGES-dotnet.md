# Changes from upstream (patchy631/ai-software-factory @ e7a7b67)

Upstream is MIT (see LICENSE). This fork keeps the plugin name `factory`, so
agent names and the `^(factory:)?builder$` hook matcher are unchanged.

| Change | Why | File |
|---|---|---|
| `alwaysEscalate` accepts globs (`**/*.csproj`, `**/Migrations/`) besides prefixes | .NET manifests and settings are spread over many folders; prefixes can't express them | scripts/cli.ts |
| Escalation checks **both** paths of a rename, and flags renames and type changes | Upstream only checked the old path: moving a file *into* a protected folder skipped review (reproduced) | scripts/cli.ts |
| `scripts/dotnet-edit-check.sh` | Fast per-edit check for C#: errors-only incremental build of the owning .csproj, silent before restore | scripts/, templates/config.dotnet.json |
| `templates/config.dotnet.json`, `templates/CLAUDE.dotnet.md` | Starting config and rulebook for .NET repos | templates/ |
| `/factory:init` knows .NET | Picks dotnet commands, routes EF Core migrations to a person | skills/init/SKILL.md |
| dotnet permissions; deny `dotnet add package`, `nuget push`, `.pfx`, `.macaroon` | Builders run dotnet without prompts but can't add deps or read secrets | templates/settings.json |
| Issue listener only accepts issues by OWNER/MEMBER/COLLABORATOR | Issue body becomes an unattended agent's prompt (prompt injection) | scripts/listen-issues.sh |

Verified on a simulated repo (no LLM involved): preflight, next/add, escalation
rules (glob, rename into/out of protected path, migrations), merge queue exit
codes 0/3/4, report, and the edit hook (blocking with exit 2, skipping before restore).
Not verified here: a live `/factory:run` with real agents, and a real `dotnet` build.

## SonarCloud fixes (PR #32 review)
- `--body-file` removed: `add --body-stdin` reads the body from stdin, so the CLI never opens a path an agent passes (was: any file, e.g. ~/.ssh, could be copied into a committed ticket). `listen-issues.sh` pipes the issue body.
- Ticket ids must match `T-<digits>`, so an id can never become a path under `factory/runs/`.
- Frontmatter and its `key: value` lines parsed with `indexOf` instead of backtracking regexes.
- git runs from a fixed system path (`/usr/bin`, `/usr/local/bin`, `/opt/homebrew/bin`), override with `FACTORY_GIT`.
- Small cleanups: `TERMINAL` is a `Set`, `replaceAll`, `String.raw`, `RegExp.exec`, escalation check split into helpers, default `case` in `listen-issues.sh`.

## Numeric ticket order
- Ticket ids sort by number (`localeCompare` with `numeric: true`) in `board`, `next` and `report`, so T-1000 comes after T-999 instead of between T-100 and T-101. `add` already went past T-999.

## Learned from the first pilot run (Slip39DotNet, T-001..T-006)
- New `inspection` check type in spec-writer and evaluator, for changes with no runtime behaviour.
- `CLAUDE.md` and `AGENTS.md` added to the default `alwaysEscalate` (templates and `/factory:init`).
- .NET template `check` no longer uses `--no-restore` (the merge queue runs it on the main checkout).
- Ticket frontmatter parsing tolerates CRLF.
- `templates/CLAUDE.dotnet.md` rewritten: check types, no document-asserting tests, line endings.
