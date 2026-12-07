using System.Diagnostics;

namespace Slip39.Console.Tests;

/// <summary>
/// Checks that the repository .gitignore ignores Git Bash crash dumps.
/// </summary>
public class GitignoreTests
{
    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "Slip39DotNet.sln")))
        {
            dir = dir.Parent;
        }

        Assert.NotNull(dir);
        return dir!.FullName;
    }

    [Fact]
    public void Gitignore_StackdumpRule_IsPresent()
    {
        var text = File.ReadAllText(Path.Combine(FindRepoRoot(), ".gitignore"));
        var lines = text.Split('\n').Select(l => l.TrimEnd('\r')).ToArray();

        Assert.Single(lines, l => l == "*.stackdump");
        var index = Array.IndexOf(lines, "*.stackdump");
        var negations = lines.Skip(index + 1)
            .Where(l => l.StartsWith('!') && l.Contains("stackdump", StringComparison.Ordinal));
        Assert.Empty(negations);
    }

    [Fact]
    public void Gitignore_StackdumpInRootAndSubfolder_IsIgnoredByGitignoreRule()
    {
        var paths = new[] { "bash.exe.stackdump", "Slip39.Console/x.stackdump" };
        var psi = new ProcessStartInfo("git")
        {
            WorkingDirectory = FindRepoRoot(),
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var a in new[] { "check-ignore", "-v", "--no-index" }.Concat(paths))
        {
            psi.ArgumentList.Add(a);
        }

        using var process = Process.Start(psi)!;
        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();
        process.WaitForExit();
        var stdout = stdoutTask.GetAwaiter().GetResult();
        var stderr = stderrTask.GetAwaiter().GetResult();

        if (process.ExitCode == 1)
        {
            Assert.Fail("The stackdump paths are not ignored by git: " + string.Join(", ", paths));
        }

        Assert.True(process.ExitCode == 0, $"git check-ignore failed with exit code {process.ExitCode}: {stderr}");

        var outLines = stdout.Split('\n').Select(l => l.TrimEnd('\r')).ToArray();
        foreach (var path in paths)
        {
            var suffix = $":*.stackdump\t{path}";
            Assert.Contains(outLines, l =>
                l.StartsWith(".gitignore:", StringComparison.Ordinal)
                && l.EndsWith(suffix, StringComparison.Ordinal));
        }
    }
}
