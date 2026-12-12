# CLAUDE.md

Rules every agent in this repository follows (spec writer, builders, evaluator, approver).
Keep it short: it is loaded into every agent. Feature behaviour lives in `README.md`,
owner decisions in `docs/decisions.md`.

Agents read this file; they never edit it. Keep `CLAUDE.md` in the factory's
`alwaysEscalate` list so a change to it always goes to a person. Maintainers: when the
factory repeats a mistake, add one sentence here and a line in `factory/kaizen.md`.

Where a ticket's spec disagrees with this file, the spec wins for that ticket, except for
the "hard rules" below; report the conflict in NOTES instead of failing on it.

## Product
- <one or two lines: who uses it and what it must never become>.
- Read `docs/decisions.md` before writing a spec. Anything under "Open questions" there
  stays out of scope: do not decide it in a ticket.
- <External side effects, if any: e.g. "`<RealSmsProvider>` is a real gateway. Nothing
  sends unless the user asks for it on screen; tests use `<FakeSmsProvider>`.">

## Stack
- .NET <version> (see global.json), C# <version>, nullable enabled, warnings as errors.
- Solution: `<Name>.sln`. Projects: `src/<Name>` (library/app), `tests/<Name>.Tests` (xUnit).
- <If EF Core: "Migrations go in `<path>/Migrations`. Generate one only after merging the
  current default branch, and never edit an existing one.">

## Commands
`factory/config.json` is the source of truth; these are its values. They run in bash
(Git Bash on Windows): never cmd syntax such as `copy` or `&`.
- setup: `dotnet restore --locked-mode`
- check: `dotnet build -warnaserror -nologo -v q && dotnet test --no-build --nologo -v q --filter "Category!=E2E"` (keep it under ~60 s)
- e2e: `dotnet test --no-build --nologo -v q --filter "Category=E2E"`
- screenshot: <command, or "none (no UI)">
- one test: `dotnet test --no-build --filter "FullyQualifiedName~<Class>.<Method>"`
- Gitignored files a build needs (certificates, local config) reach worktrees through
  `.worktreeinclude`, not through `setup`.

## How acceptance criteria are checked (spec writer, evaluator)
- **unit test** – fast xUnit test, part of `check`.
- **e2e test** – a test tagged `[Trait("Category", "E2E")]`, run by `e2e`.
- **screenshot** – only if the app has a UI and a screenshot command.
- **inspection** – for changes with no runtime behaviour (docs, ignore files, config): the
  criterion names the command the evaluator runs (`git diff`, `git check-ignore`, `grep`)
  and the output it expects.

Do not write tests that assert on README text, ignore files, CHANGELOG wording, or files under
`factory/` or `.claude/`. A ticket that only changes `factory/` or `.claude/` cannot be built
(builders may not edit them): the spec writer sets "Needs human: yes".

## Tests
- Red-first: for each criterion the spec marks `red-first`, commit the new tests alone as
  `<id>: tests (red)` before the implementation, run them and see them fail on an assertion.
  - New API (a type, method or endpoint that does not exist yet): the red commit also holds
    compiling stubs that return an empty, non-null value (empty list, empty string, a new
    object). Never `null`, never `NotImplementedException`: the red failure must be an
    assertion message.
  - Change to existing behaviour or a bug fix: the red commit holds the tests only. No stubs.
  - Do not change a red-commit test later. If it was wrong, say which and why in NOTES.
  - A new test that already passes in the red run is a regression guard: list it in NOTES.
  - Each rework round puts its new or changed tests in a red commit of its own.
- Every new assertion:
  - no always-true assertion (self-comparison, `NotEqual` against a value that cannot be
    equal, a `Contains` that something else already satisfies);
  - no assertion implied by an earlier one in the same test: count and absence checks
    first, then the exact `Equal` or anchored `Matches`;
  - no length check on the test's own literal arrays.
- A mutation check (change the code, see the test fail) only for rule and calculation
  classes, where a boundary or branch could change without the red test noticing.
- Do not edit an existing test unless the spec lists the edit. If the change forces one,
  stop and report it.
- No network and no real clock: use `TimeProvider`, fakes, or `WebApplicationFactory` in
  memory. No randomness in assertions.
- Worktrees run in parallel: no fixed host ports, no fixed Docker container or compose
  project names (let Docker pick the port: `-p 127.0.0.1::5432`). Never stop containers
  you did not start.
- Flaky failure: save the first failing run's output before rerunning, rerun once, and
  report both runs.

## Conventions
- Public API changes need XML doc comments and a line in CHANGELOG.md.
- One test class per production class; test names `Method_Scenario_Expected`.
- Line endings: never depend on LF vs CRLF (split on `\n`, strip a trailing `\r`); use
  `Path.Combine` for paths.
- No new NuGet packages, no changes to *.csproj or Directory.*.props: those always go to a person.

## Hard rules
- Do not use `#pragma warning disable`, `NoWarn` or `[SuppressMessage]` to get a green build.
- Never print a secret; errors go to stderr with a non-zero exit code.
- Crypto: never roll your own primitives; use test vectors from the spec/BIP/SLIP as the
  acceptance test whenever one exists, and never weaken or regenerate them.

## Definition of done
- Every `red-first` criterion has a test in a `<id>: tests (red)` commit that fails there
  on an assertion and passes at HEAD; every `no-red` criterion has the evidence its spec
  names; every inspection criterion holds when the evaluator runs its command.
- `check` passes in the worktree; work is committed as `<ticket id>: <title>`.
