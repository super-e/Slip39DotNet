---
description: Sets up (or upgrades) the factory in the current repository. Finds the project's setup, check, e2e and screenshot commands, writes factory/config.json, CLAUDE.md, docs/decisions.md, permissions, .gitignore/.gitattributes/.worktreeinclude entries and starter tickets, then runs preflight.
allowed-tools: Bash(factory *)
disable-model-invocation: true
---

# Set up the factory in this repository

The factory only works if every station can run the project's checks with one
command each. This skill finds those commands, records them, and creates the
files the line needs. It does not change product code. If the repository
already has a `factory/config.json`, treat this as an upgrade: keep what works,
compare the config, CLAUDE.md and ignore files with this skill and its
templates, and propose only the missing pieces (see section 7).

Templates live in `${CLAUDE_PLUGIN_ROOT}/templates/`.

## 1. Check the basics

- The current directory is the root of a git repository with at least one commit.
- `node -v` is 22.18 or newer (the factory CLI runs on Node, whatever the
  project's language). `jq` and `git` are installed.
- Note the default branch (`git symbolic-ref --short refs/remotes/origin/HEAD`,
  falling back to the current branch).

Stop and say what is missing if any of these fail.

## 2. Find the commands

Look at the package manager files (`package.json`, `pyproject.toml`, `*.sln`, `*.csproj`,
`Cargo.toml`, `go.mod`, `Gemfile`, `Makefile`, `justfile`), CI config under
`.github/workflows/`, `CLAUDE.md` and the README. Work out:

- **setup**: installs dependencies in a fresh checkout. Every builder runs it
  in a new worktree, so it must work from nothing (`npm ci`, `uv sync`,
  `poetry install`, `go mod download`, `cargo fetch`, `bundle install`).
- **check**: type check or lint plus unit tests, in one command, fast enough to
  run after every build (aim for under a minute). If there is no single
  command, propose one (a `package.json` script, a `Makefile` target, or a
  plain `ruff check . && pytest -q` string) and ask before adding it to any
  project file.
  The check must not depend on a previous step's output: avoid `--no-restore`
  and `--no-build` across separate commands unless the same command string
  does the restore or build first.
- **e2e**: integration or browser tests, or `true` if there are none.
- **screenshot**: renders the app to an image at `{out}`, or `true` if the
  project has no UI.
- **editChecks**: a fast per-file check for the main languages, keyed by glob,
  with `{file}` for the edited path. It runs after every edit, so it must take
  seconds, and it should pass quietly when dependencies are not installed yet.
  Examples: `"*.ts": "test ! -d node_modules || npx --no-install tsc --noEmit -p ."`,
  `"*.py": "ruff check {file}"`, `"*.go": "gofmt -l {file} | (! grep .)"`,
  `"*.rs": "cargo check -q"`. Leave it `{}` if nothing fast fits.
- **one test**: how to run a single test or class (`pytest -k`, `npx vitest -t`,
  `dotnet test --filter`). It is not a config key: it goes in CLAUDE.md, because
  builders and the evaluator use it for red-first commits.

Every command runs in bash, Git Bash included on Windows: write bash syntax
(`cp`, `&&`), never cmd (`copy /Y`, `&`). Do not copy gitignored files in
`setup`: list them in `.worktreeinclude` instead (section 4). On Windows, a tool
installed after the terminal app started (Docker Desktop, the .NET SDK) is not
on PATH until the whole terminal app restarts.

### .NET projects (*.sln, *.slnx or *.csproj at the root)

Start from `templates/config.dotnet.json` and adapt it to the tree:

- **setup**: `dotnet restore --locked-mode` if the repo has `packages.lock.json`
  files, otherwise plain `dotnet restore` (suggest enabling
  `RestorePackagesWithLockFile` in Directory.Build.props, but ask first).
- **check**: build with `-warnaserror` plus unit tests, excluding the E2E
  category. If the test suite has no traits, `dotnet test --no-build` alone.
- **e2e**: `dotnet test --no-build --filter "Category=E2E"`, or `true`.
- **screenshot**: `true` unless there is a web UI and a Playwright for .NET
  screenshot command.
- **editChecks**: keep `"*.cs": "\"${CLAUDE_PLUGIN_ROOT}/scripts/dotnet-edit-check.sh\" {file}"`
  exactly as in the template (the quotes protect paths with spaces; the
  variable is expanded by the hook). Time one run; if it takes more than
  ~15 s, leave editChecks empty.
- **alwaysEscalate**: keep the globs for project files, central package
  management, appsettings, Docker/compose and CI.
- **EF Core migrations**: ask the user which they want.
  - *Always a person* (default, safer): keep `**/Migrations/` in
    `alwaysEscalate`. Every migration escalates, additive ones included.
  - *Approver decides*: drop `**/Migrations/` from `alwaysEscalate`. The
    approver then merges purely additive migrations (new table, new nullable
    column, no backfill) and escalates drops, renames, lossy type changes and
    backfills. Do not use `migrations` for EF: every new migration rewrites the
    ModelSnapshot and its Down() always contains drops.
  Either way keep the generated files in `diffLinesExclude`
  (`**/Migrations/*.Designer.cs`, `**/Migrations/*ModelSnapshot.cs`), or
  every entity ticket trips `maxDiffLines` on generated code.
- Add `Bash(dotnet build *)`, `Bash(dotnet test *)`, `Bash(dotnet restore *)`
  to permissions (already in the template settings).
- If there is no CLAUDE.md, start from `templates/CLAUDE.dotnet.md` and fill in
  its `<...>` placeholders from the tree; delete the lines that do not apply.

Run setup, check, e2e and screenshot once each to confirm they work and pass
on the default branch. If check or e2e fails on a clean checkout, stop: the
line needs a green starting point. Report the failure instead of writing the
config.

## 3. Decide what a person must see

- **alwaysEscalate**: path prefixes where a wrong merge is expensive: auth,
  billing, infrastructure, CI config (`.github/`), dependency manifests and
  lockfiles, plus `.claude/`, `factory/`, `CLAUDE.md` and `AGENTS.md` so the
  line can't change its own rules (every agent reads CLAUDE.md as its rulebook). Look at the actual tree and use real paths.
- **migrations**: if schema changes live in one directory of SQL files, set
  `{ "path": "<dir>/", "destructive": "\\b(DROP|RENAME|DELETE)\\b" }`. New
  additive migrations then merge on their own, while edits to existing ones or
  destructive SQL escalate. Otherwise leave the key out and add the schema
  paths to `alwaysEscalate`.
- **maxDiffLines**: keep 400 unless the user says otherwise.
- **diffLinesExclude**: generated files that should not count toward
  `maxDiffLines` (same pattern rules as `alwaysEscalate`): migration designers
  and snapshots, lockfiles, generated clients. Never exclude hand-written code.
- **External side effects**: ask whether the product talks to anything that
  acts in the real world (payments, SMS or e-mail gateways, third-party APIs).
  If so, note the real and the fake implementation in CLAUDE.md "Product", and
  put the real one's folder in `alwaysEscalate`.

## 4. Show the plan, then write it

Show the user, in one message, the config you are about to write and every
file you will create or change. Ask once for confirmation, then:

1. Write `factory/config.json`, starting from `templates/config.json`.
2. Create `factory/tickets/`, `factory/specs/`, `factory/runs/` and
   `factory/evidence/`, each with a `.gitkeep`. Copy `templates/kaizen.md` to
   `factory/kaizen.md` if it doesn't exist.
3. Merge `templates/settings.json` into `.claude/settings.json`. Add to its
   `permissions.allow` the programs the four commands call (for example
   `Bash(npm run *)`, `Bash(uv run *)`, `Bash(pytest *)`, `Bash(go test *)`,
   `Bash(cargo *)`) so builders don't stop for prompts. Keep every existing
   entry and never remove a `deny` rule.
4. Make sure `.gitignore` contains `.claude/worktrees/`, `.factory/`,
   `factory/evidence/*`, `!factory/evidence/.gitkeep`, `*.stackdump` (Git Bash
   crash dumps) and `.claude/autoharness/` plus `**/.claude/autoharness/`
   (stray session state that blocks merges). If the plugin is vendored under
   `.claude/plugins/factory/`, add `!.claude/plugins/factory/bin/` at the END
   of the file: git uses the last matching rule, so a negation placed before a
   broad `bin/` rule does nothing. Check with
   `git check-ignore -v .claude/plugins/factory/bin/factory` (no output = OK).
5. Make sure `.gitattributes` has `factory/** text eol=lf`, so tickets and
   specs keep LF on Windows checkouts.
6. Ask whether any gitignored file is needed to build or test (local CA
   certificates, dev-only config). If so, write `.worktreeinclude` from
   `templates/worktreeinclude` with those patterns: Claude Code copies them
   into every worktree, builder and evaluator ones included. Never list `.env`
   or real secrets.
7. If there is no `docs/decisions.md`, copy `templates/decisions.md`. The spec
   writer reads it; owner decisions go under "Decided", undecided product
   questions under "Open questions" (always out of scope for tickets).
8. If there is no `CLAUDE.md`, write a short one (for .NET from
   `templates/CLAUDE.dotnet.md`, otherwise with the same sections). It must
   have: the stack, the commands (as in the config, plus "one test"), which
   check types specs may use (unit test, e2e test, screenshot, inspection),
   the red-first and assertion rules, no tests on docs, the flake protocol,
   no fixed ports or container names, external side effects and their fakes,
   that agents never edit it, and that a spec wins over it for its ticket
   except the hard rules (report the conflict). Keep it under ~8 KB: every
   agent loads it. If one exists, check it covers these and suggest additions
   instead of rewriting it.

## 5. Starter tickets

If `factory/tickets/` has no tickets, ask the user for three to five small,
well specified tasks and file each with
`factory add --title "..." --body "..."`. Good starters are chores and small
features that describe behavior a user can see and say what done looks like.
Leave design and taste work out of the factory.

Commit new tickets by explicit path (`git add factory/tickets/T-012.md`),
never `git add -A`: the main checkout often holds unrelated work. If pushing the
default branch triggers a deploy, never push from the factory; say so in
CLAUDE.md.

## 6. Commit and preflight

The line needs a clean default branch, so ask the user whether to commit the
setup as `factory: set up the line`. Then run `factory preflight` and report:

- what is ready, and anything preflight still lists
- the next step: `/factory:board`, then `/factory:run 1`
- for the GitHub issue trigger, the listener command to run from this
  repository's root in a terminal:
  `${CLAUDE_PLUGIN_ROOT}/scripts/listen-issues.sh`
- the habits that keep the line green: stop dev stacks (Docker compose) that
  hold ports the tests use before a run, and turn every repeated FAIL or
  needless escalation into a line in `factory/kaizen.md` and one sentence in
  CLAUDE.md.

## 7. Upgrading an existing setup

When `factory/config.json` already exists, do not rewrite anything. Compare
and list what is missing, then ask once:

- config keys from the template (`diffLinesExclude`, `CLAUDE.md`/`AGENTS.md`
  in `alwaysEscalate`), commands in cmd syntax, a `check` with `--no-restore`;
- the `.gitignore`, `.gitattributes`, `.worktreeinclude` and
  `docs/decisions.md` items of section 4;
- CLAUDE.md sections listed in section 4 step 8 (red-first, check types,
  flake protocol, ports).

`factory/` and CLAUDE.md are on `alwaysEscalate`, so the user commits these
changes, not the line.
