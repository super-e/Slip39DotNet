# CLAUDE.md

Rules every agent in this repository follows, including the AI software factory's
spec writer, builders, evaluator and approver.

Agents read this file; they never edit it. It is on the factory's `alwaysEscalate`
list, so a change to it always goes to a person. Maintainers: when the factory
repeats a mistake, add one sentence here and a line in `factory/kaizen.md`.

## Stack
- .NET 9 (`net9.0`), C# with nullable reference types enabled. xUnit 2.9 tests.
- Solution `Slip39DotNet.sln`:
  - `Slip39.Core/` – the SLIP-0039 library (Shamir over GF(256), RS1024, PBKDF2 Feistel encryption, BIP-32).
  - `Slip39.Console/` – the `slip39` CLI. `Program.Run(string[])` returns the exit code and never calls `Environment.Exit`.
  - `Slip39.Core.Tests/`, `Slip39.Console.Tests/` – tests. CLI tests drive `Program.Run` in process
    through `CliRunner.Run(...)` or `CliRunner.RunWithStdin(stdin, ...)`; never read the real console.
- Specification: `slip-0039.md` in the repo root. It is the source of truth.
- Developed on Windows with Git Bash as well as Linux: never depend on LF vs CRLF (split on `\n`,
  strip a trailing `\r`), and use `Path.Combine`, never hard-coded `/` or `\`.

## Commands
`factory/config.json` is the source of truth; these are its values.
- setup: `dotnet restore`
- check: `dotnet build -nologo -v q && dotnet test --no-build --nologo -v q`
- e2e and screenshot: none (`true`). There is no UI.
- one test: `dotnet test --no-build --filter "FullyQualifiedName~<Class>.<Method>"`
- Commands run in bash (Git Bash on Windows): never cmd syntax.

## How acceptance criteria are checked (spec writer, evaluator)
Use only these check types in a spec:
- **unit test** – an xUnit test in `Slip39.Core.Tests` or `Slip39.Console.Tests`. CLI behaviour
  is a unit test too (in-process via `CliRunner`). Use it for anything that changes behaviour.
- **inspection** – for changes with no runtime behaviour (docs, `.gitignore`, comments, config).
  The criterion names the exact command the evaluator runs itself and the output it expects,
  e.g. `git diff main -- README.md` shows one changed line, or `git check-ignore -v x.stackdump`
  prints the `*.stackdump` rule.
- Never `e2e test` or `screenshot`: this repo has neither.

Do not write xUnit tests that assert on README text, `.gitignore`, CHANGELOG wording, or files
under `factory/` or `.claude/`. They test documents, not the library, and break on harmless edits.

A ticket whose only changes are under `factory/` or `.claude/` cannot be built (builders may not
edit them): the spec writer sets "Needs human: yes" straight away.

## Conventions
- Test names: `Method_Scenario_Expected`. One test class per production class.
- Public API changes need XML doc comments, a line in `CHANGELOG.md` under [Unreleased],
  and, if they break callers, a row in the README "Breaking Changes" table.
- CLI changes update the command's `--help` text, `Slip39.Console/README.md`, and `CHANGELOG.md`.
- Errors go to stderr with a non-zero exit code; never print a secret to stdout or stderr
  except as the command's intended output.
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

## Tests (red-first)
- For each criterion the spec marks `red-first`, commit the new tests alone as
  `<id>: tests (red)` before the implementation, run them and see them fail on an assertion.
  - New API: the red commit also holds compiling stubs that return an empty, non-null value.
    Never `null`, never `NotImplementedException`: the failure must be an assertion message.
  - Change to existing behaviour or a bug fix: the red commit holds the tests only.
  - Do not change a red-commit test later; if it was wrong, say why in NOTES.
  - Each rework round puts its new or changed tests in a red commit of its own.
- No always-true assertions, no assertion implied by an earlier one in the same test,
  no length checks on the test's own literal arrays.
- Do not edit an existing test unless the spec lists the edit.
- Flaky failure: save the first failing output, rerun once, report both runs.
- Where a spec disagrees with this file, the spec wins for that ticket except for the
  cryptography hard rules; report the conflict in NOTES.

## Definition of done
- Every `red-first` criterion has a test in a `<id>: tests (red)` commit that fails there on
  an assertion and passes at HEAD; every `no-red` criterion has the evidence its spec names;
  every inspection criterion holds when the evaluator runs its command. A spec without these
  markings: every behavioural criterion has a unit test that fails on `main` and passes after.
- `check` passes in the worktree; work is committed as `<ticket id>: <title>`.
