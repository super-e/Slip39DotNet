# CLAUDE.md

Rules every agent in this repository follows, including the AI software factory's
spec writer, builders, evaluator and approver. When the factory repeats a mistake,
add one sentence here (and a line in `factory/kaizen.md`).

## Stack
- .NET 9 (`net9.0`), C# with nullable reference types enabled. xUnit 2.9 tests.
- Solution `Slip39DotNet.sln`:
  - `Slip39.Core/` – the SLIP-0039 library (Shamir over GF(256), RS1024, PBKDF2 Feistel encryption, BIP-32).
  - `Slip39.Console/` – the `slip39` CLI. `Program.Run(string[])` returns the exit code and never calls `Environment.Exit`.
  - `Slip39.Core.Tests/`, `Slip39.Console.Tests/` – tests. CLI tests drive `Program.Run` in process (see `CliRunner.cs`).
- Specification: `slip-0039.md` in the repo root. It is the source of truth.

## Commands (the factory runs exactly these)
- setup: `dotnet restore`
- check: `dotnet build --no-restore && dotnet test --no-build`
- There is no separate e2e suite and no UI to screenshot.

## Conventions
- Test names: `Method_Scenario_Expected`. One test class per production class.
- Public API changes need XML doc comments, a line in `CHANGELOG.md` under [Unreleased],
  and, if they break callers, a row in the README "Breaking Changes" table.
- CLI changes update the command's `--help` text and `Slip39.Console/README.md`.
- Errors go to stderr with a non-zero exit code; never print a secret to stderr.
- Do not add NuGet packages or touch `*.csproj`, the solution, CI, or `.editorconfig`.
- Do not use `#pragma warning disable` or `[SuppressMessage]` to get a green build.

## Cryptography: hard rules
- Never edit `wordlist.txt`, `vectors.json`, `interop-vectors.json`, or the primitives
  (`GaloisField256`, `PolynomialInterpolation`, `Rs1024Checksum`, `Slip39Encryption`,
  `Slip39Passphrase`, `Bip32MasterKey`) unless the ticket says so explicitly. The factory
  sends any such change to a person.
- Official test vectors are the acceptance test for anything that changes share
  generation or recovery. Never weaken, skip or regenerate them to make a test pass.
- Use `System.Security.Cryptography` only; no hand-rolled primitives. Clear secret
  buffers with `CryptographicOperations.ZeroMemory` when done.
- No network access in tests, no randomness in assertions (inject or seed it).

## Definition of done
- Every acceptance criterion in the spec has a test that would fail without the change.
- `check` passes in the worktree; work is committed as `<ticket id>: <title>`.
