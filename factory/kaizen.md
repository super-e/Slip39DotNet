# Kaizen backlog

Improvements to the factory itself, separate from the product backlog in
`factory/tickets/`. Every rejected ticket, repeated evaluator failure, or
escalation that should not have happened is a reason to add a line here.
Fix these by editing `CLAUDE.md`, `factory/config.json`, or the factory
plugin's agents, skills and hooks.

## Open

## Done

- 2026-12-11: T-003, T-004, T-005, T-006 left xUnit tests that assert on README, .gitignore,
  CHANGELOG and factory config text, because the only check types were unit/e2e/screenshot.
  Added an `inspection` check type (spec writer, evaluator, CLAUDE.md) and a rule against
  document-asserting tests.
- 2026-12-11: CLAUDE.md was not in `alwaysEscalate`, so a builder could change the agents'
  rulebook and merge without review. Added CLAUDE.md, AGENTS.md, .gitattributes.
- 2026-12-11: `check` used `dotnet build --no-restore`, so the merge queue failed on a main
  checkout that had never been restored. Dropped `--no-restore` from `check`.
- 2026-12-11: ticket frontmatter with CRLF line endings broke the CLI on Windows; the CLI now
  normalises CRLF (the `factory/** eol=lf` rule in .gitattributes stays as a second guard).
- 2026-12-12: synced the blueprint with what the salva-scheduler line learned (about 29 of 128
  evaluator FAILs there were weak assertions): red-first specs/builds/evaluation, approver
  scope for forced edits, `diffLinesExclude`, no two migration tickets per batch, worktree
  permissions for the evaluator's red-commit check. CLAUDE.md gained the red-first rules.
