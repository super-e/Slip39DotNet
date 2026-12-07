namespace Slip39.Console.Tests;

/// <summary>
/// Checks the badge block at the top of the repository README.
/// </summary>
public class ReadmeTests
{
    private const string CiBadge =
        "[![CI/CD](https://github.com/super-e/Slip39DotNet/actions/workflows/ci.yml/badge.svg?branch=main)]" +
        "(https://github.com/super-e/Slip39DotNet/actions/workflows/ci.yml)";

    private static string[] ReadReadmeLines()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "Slip39DotNet.sln")))
        {
            dir = dir.Parent;
        }

        Assert.NotNull(dir);
        var text = File.ReadAllText(Path.Combine(dir!.FullName, "README.md"));
        return text.Split('\n').Select(l => l.TrimEnd('\r')).ToArray();
    }

    [Fact]
    public void Readme_CiBadge_PointsToCiWorkflowOnMain()
    {
        var lines = ReadReadmeLines();

        Assert.Single(lines, l => l == CiBadge);
    }

    [Fact]
    public void Readme_StaticBuildBadge_IsGone()
    {
        var lines = ReadReadmeLines();

        Assert.DoesNotContain(lines, l => l.Contains("img.shields.io/badge/build-passing"));
        Assert.DoesNotContain(lines, l => l.Contains("]()"));
    }

    [Fact]
    public void Readme_BadgeBlock_KeepsDotNetAndLicenseThenCiBadge()
    {
        var lines = ReadReadmeLines();

        Assert.Equal("[![.NET](https://img.shields.io/badge/.NET-9.0-blue.svg)](https://dotnet.microsoft.com/)", lines[2]);
        Assert.Equal("[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)", lines[3]);
        Assert.Equal(CiBadge, lines[4]);
    }
}
