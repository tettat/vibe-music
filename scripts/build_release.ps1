param(
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $repoRoot

function Read-VersionProperties([string]$path) {
    $map = @{}
    Get-Content $path | ForEach-Object {
        if ($_ -match "^\s*#" -or $_ -notmatch "=") { return }
        $parts = $_.Split("=", 2)
        $key = $parts[0].Trim().Trim([char]0xFEFF)
        $map[$key] = $parts[1].Trim()
    }
    return $map
}

$versionPropsPath = Join-Path $repoRoot "version.properties"
$props = Read-VersionProperties $versionPropsPath

$version = "$($props.VERSION_MAJOR).$($props.VERSION_MINOR).$($props.VERSION_PATCH).$($props.BUILD_NUMBER)"
$releaseTag = "v$version"
$releaseDir = Join-Path $repoRoot "releases/$releaseTag"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

if (-not $SkipTests) {
    & .\gradlew.bat :core:notation:test
    if ($LASTEXITCODE -ne 0) { throw "Gradle test task failed." }
}

& .\gradlew.bat :app-android:assembleRelease
if ($LASTEXITCODE -ne 0) { throw "Gradle release build failed." }

$apk = Get-ChildItem -Path (Join-Path $repoRoot "app-android/build/outputs/apk/release") -Filter "*.apk" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if (-not $apk) {
    throw "Release APK not found after build."
}

$targetApk = Join-Path $releaseDir "vibe-music-$releaseTag.apk"
Copy-Item $apk.FullName $targetApk -Force

$changelogPath = Join-Path $releaseDir "CHANGELOG.md"
if (-not (Test-Path $changelogPath)) {
@"
# $releaseTag

- Fill release notes here.
"@ | Out-File -Encoding utf8 $changelogPath
}

Write-Host "Release built: $targetApk"
Write-Host "Changelog: $changelogPath"
Write-Host "Package ID: com.vibemusic.app"
