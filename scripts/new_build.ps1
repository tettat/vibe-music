param(
    [ValidateSet("build", "patch", "minor", "major")]
    [string]$Bump = "build"
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$versionPropsPath = Join-Path $repoRoot "version.properties"

$props = @{}
Get-Content $versionPropsPath | ForEach-Object {
    if ($_ -match "^\s*#" -or $_ -notmatch "=") { return }
    $parts = $_.Split("=", 2)
    $key = $parts[0].Trim().Trim([char]0xFEFF)
    $props[$key] = $parts[1].Trim()
}

$major = [int]$props.VERSION_MAJOR
$minor = [int]$props.VERSION_MINOR
$patch = [int]$props.VERSION_PATCH
$buildNumber = [int]$props.BUILD_NUMBER + 1
$buildCode = [int]$props.BUILD_CODE + 1

switch ($Bump) {
    "major" {
        $major += 1
        $minor = 0
        $patch = 0
        $buildNumber = 1
    }
    "minor" {
        $minor += 1
        $patch = 0
        $buildNumber = 1
    }
    "patch" {
        $patch += 1
        $buildNumber = 1
    }
    "build" {
    }
}

$lines = @(
    "VERSION_MAJOR=$major",
    "VERSION_MINOR=$minor",
    "VERSION_PATCH=$patch",
    "BUILD_NUMBER=$buildNumber",
    "BUILD_CODE=$buildCode"
)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllLines($versionPropsPath, $lines, $utf8NoBom)

$version = "$major.$minor.$patch.$buildNumber"
$releaseTag = "v$version"
$releaseDir = Join-Path $repoRoot "releases/$releaseTag"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

@"
# $releaseTag

## Added
- 

## Changed
- 

## Fixed
- 
"@ | Out-File -Encoding utf8 (Join-Path $releaseDir "CHANGELOG.md")

Write-Host "Updated version.properties => $releaseTag"
Write-Host "Package ID => com.vibemusic.app"
