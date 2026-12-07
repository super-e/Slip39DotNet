# CLAUDE.md

Rules every agent in this repository follows (builders, evaluator, spec writer, approver).
Keep it short: when the factory repeats a mistake, add one sentence here.

## Stack
- .NET <version> (see global.json), C# <version>, nullable enabled, warnings as errors.
- Solution: `<Name>.sln`. Projects: `src/<Name>` (library/app), `tests/<Name>.Tests` (xUnit).

## Commands (the factory runs exactly these)
- setup: `dotnet restore --locked-mode`
- check: `dotnet build --no-restore -warnaserror && dotnet test --no-build --filter "Category!=E2E"` (must stay under ~60 s)
- e2e: `dotnet test --no-build --filter "Category=E2E"`

## Conventions
- Public API changes need XML doc comments and a line in CHANGELOG.md.
- One test class per production class; test names `Method_Scenario_Expected`.
- Tag slow or integration tests with `[Trait("Category", "E2E")]`.
- Tests never touch the network or the real clock: use `TimeProvider`, fakes, or
  `WebApplicationFactory` in memory (no fixed ports, worktrees run in parallel).
- No new NuGet packages, no changes to *.csproj or Directory.*.props: those always go to a person.
- Do not use `#pragma warning disable` or `[SuppressMessage]` to get a green build.
- Crypto: never roll your own primitives; use test vectors from the spec/BIP/SLIP
  as the acceptance test whenever one exists.

## Definition of done
- Every acceptance criterion in the spec has a test that would fail without the change.
- `check` passes in the worktree; work is committed as `<ticket id>: <title>`.
