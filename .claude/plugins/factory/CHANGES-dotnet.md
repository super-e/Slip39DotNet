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

## Learned from salva-scheduler (about 160 tickets, 2026-12-08..12)
- Red-first TDD: the spec writer marks each criterion `red-first` or `no-red: <reason>`; builders commit the failing tests alone as `<id>: tests (red)` (with non-null stubs for new API), then the implementation; the evaluator re-runs every red commit in a temporary detached worktree and fails a red test that passes, fails only on build, or was weakened later. Specs without markings keep the old rule. (In salva, weak assertions caused about 29 of 128 FAILs.)
- Approver: a purely additive migration is no longer "hard to undo"; drops, renames, lossy type changes and backfills still escalate. A forced edit the spec lists, or one CLAUDE.md requires, is in scope.
- `diffLinesExclude` config key: generated files (EF `*.Designer.cs`, `*ModelSnapshot.cs`, lockfiles) do not count toward `maxDiffLines`; `escalation-check` reports them as `excludedLines`. Every entity ticket in salva tripped the limit on generated code.
- `/factory:run` does not build in one batch two tickets that each add a migration (the second always conflicted at merge).
- Spec writer reads `docs/decisions.md` (Open questions stay out of scope), lists forced edits under "Files likely to change", and adds a fake/no-send criterion for external side effects.
- `/factory:init`: bash-only commands (cmd `copy` in `setup` never ran under Git Bash), `.worktreeinclude` for gitignored build inputs (certificates), `.gitignore` additions (`*.stackdump`, `**/.claude/autoharness/`, `!.claude/plugins/factory/bin/` at the end of the file), `.gitattributes` `factory/** text eol=lf`, `docs/decisions.md` template, EF migrations as a choice (always a person, or approver decides), and an upgrade mode for repositories already set up.
- `templates/CLAUDE.dotnet.md`: spec precedence with hard rules, decisions doc, external side effects, migration rules, red-first and assertion-quality rules, flake protocol, no fixed ports or container names.
