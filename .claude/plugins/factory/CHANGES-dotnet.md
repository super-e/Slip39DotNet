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
