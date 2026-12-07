using System.Text.Json;

namespace Slip39.Console.Tests;

/// <summary>
/// Checks the factory's own config files, not production code: see T-005.
/// </summary>
public class FactoryConfigTests
{
    private const string QuotedCsEditCheck =
        "\"${CLAUDE_PLUGIN_ROOT}/scripts/dotnet-edit-check.sh\" {file}";

    private static DirectoryInfo FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "Slip39DotNet.sln")))
        {
            dir = dir.Parent;
        }

        Assert.NotNull(dir);
        return dir!;
    }

    private static string ReadCsEditCheck(string relativePath)
    {
        var root = FindRepoRoot();
        var json = File.ReadAllText(Path.Combine(root.FullName, relativePath));
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.GetProperty("editChecks").GetProperty("*.cs").GetString()!;
    }

    [Fact]
    public void EditChecks_CsCommand_QuotesPluginRoot_InFactoryConfig()
    {
        var command = ReadCsEditCheck("factory/config.json");

        Assert.Equal(QuotedCsEditCheck, command);
    }

    [Fact]
    public void EditChecks_CsCommand_QuotesPluginRoot_InDotnetTemplate()
    {
        var command = ReadCsEditCheck(".claude/plugins/factory/templates/config.dotnet.json");

        Assert.Equal(QuotedCsEditCheck, command);
    }

    [Fact]
    public void Changelog_UnreleasedFixed_MentionsPluginRootQuoting()
    {
        var root = FindRepoRoot();
        var lines = File.ReadAllText(Path.Combine(root.FullName, "CHANGELOG.md"))
            .Split('\n').Select(l => l.TrimEnd('\r')).ToArray();

        var unreleasedStart = Array.FindIndex(lines, l => l == "## [Unreleased]");
        Assert.True(unreleasedStart >= 0, "CHANGELOG.md has no [Unreleased] heading");
        var nextRelease = Array.FindIndex(lines, unreleasedStart + 1, l => l.StartsWith("## ["));
        var unreleasedEnd = nextRelease >= 0 ? nextRelease : lines.Length;

        var fixedStart = Array.FindIndex(lines, unreleasedStart + 1, l => l == "### Fixed");
        Assert.True(fixedStart >= 0 && fixedStart < unreleasedEnd, "No ### Fixed section under [Unreleased]");
        var nextSection = Array.FindIndex(lines, fixedStart + 1, l => l.StartsWith("### "));
        var fixedEnd = (nextSection >= 0 && nextSection < unreleasedEnd) ? nextSection : unreleasedEnd;

        var bullets = new List<string>();
        var current = (string?)null;
        for (var i = fixedStart + 1; i < fixedEnd; i++)
        {
            if (lines[i].StartsWith("- "))
            {
                if (current != null) bullets.Add(current);
                current = lines[i];
            }
            else if (current != null)
            {
                current += "\n" + lines[i];
            }
        }
        if (current != null) bullets.Add(current);

        Assert.Contains(bullets, b => b.Contains("CLAUDE_PLUGIN_ROOT") && b.Contains("space"));
    }
}
