#!/usr/bin/env bash
# Per-file edit check for C#: builds only the project that owns the edited file.
# Use it in factory/config.json:
#   "editChecks": { "*.cs": "${CLAUDE_PLUGIN_ROOT}/scripts/dotnet-edit-check.sh {file}" }
# CLAUDE_PLUGIN_ROOT is set in the hook's environment, so keep it literal.
#
# It walks up from the file to the nearest *.csproj and runs an incremental,
# errors-only build of that project. It passes quietly when the project has
# not been restored yet (no obj/), so a builder's first edits in a fresh
# worktree are not blocked before `commands.setup` has run.
# Typical cost: 3-15 s per edit on a warm build. If that is too slow for your
# solution, drop the "*.cs" entry and rely on the builder gate instead.
set -uo pipefail
file="${1:?usage: dotnet-edit-check.sh <file>}"
command -v dotnet >/dev/null || exit 0
dir=$(cd "$(dirname "$file")" 2>/dev/null && pwd) || exit 0
root=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || exit 0
proj=""
while :; do
  proj=$(find "$dir" -maxdepth 1 -name '*.csproj' -print -quit)
  [[ -n "$proj" || "$dir" == "$root" || "$dir" == "/" ]] && break
  dir=$(dirname "$dir")
done
[[ -z "$proj" ]] && exit 0
[[ -d "$(dirname "$proj")/obj" ]] || exit 0
out=$(dotnet build "$proj" --no-restore -nologo -v q -clp:ErrorsOnly 2>&1) && exit 0
grep -E 'error [A-Z]+[0-9]+' <<<"$out" | sort -u | head -n 20
exit 1
