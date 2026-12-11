# CLAUDE.md

Rules every agent in this repository follows (spec writer, builders, evaluator, approver).

Agents read this file; they never edit it. Keep `CLAUDE.md` in the factory's
`alwaysEscalate` list so a change to it always goes to a person. Maintainers: when the
factory repeats a mistake, add one sentence here and a line in `factory/kaizen.md`.

## Stack
- .NET <version> (see global.json), C# <version>, nullable enabled, warnings as errors.
- Solution: `<Name>.sln`. Projects: `src/<Name>` (library/app), `tests/<Name>.Tests` (xUnit).

## Commands
`factory/config.json` is the source of truth; these are its values.
- setup: `dotnet restore --locked-mode`
- check: `dotnet build -warnaserror && dotnet test --no-build --filter "Category!=E2E"` (keep it under ~60 s)
- e2e: `dotnet test --no-build --filter "Category=E2E"`
- screenshot: <command, or "none (no UI)">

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

## Conventions
- Public API changes need XML doc comments and a line in CHANGELOG.md.
- One test class per production class; test names `Method_Scenario_Expected`.
- Tests never touch the network or the real clock: use `TimeProvider`, fakes, or
  `WebApplicationFactory` in memory (no fixed ports, worktrees run in parallel).
- Line endings: never depend on LF vs CRLF; use `Path.Combine` for paths.
- No new NuGet packages, no changes to *.csproj or Directory.*.props: those always go to a person.
- Do not use `#pragma warning disable` or `[SuppressMessage]` to get a green build.
- Crypto: never roll your own primitives; use test vectors from the spec/BIP/SLIP
  as the acceptance test whenever one exists.

## Definition of done
- Every behavioural criterion has a test that fails without the change; every inspection
  criterion holds when the evaluator runs its command.
- `check` passes in the worktree; work is committed as `<ticket id>: <title>`.
