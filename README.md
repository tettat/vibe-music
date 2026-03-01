# Vibe Music Monorepo (Android First)

Offline mobile music-creation app scaffold and first Android implementation.

## Current Scope
- Android first (`app-android`)
- Shared logic in `core/*`
- Offline only in V1 (no cloud dependency)

## Monorepo Layout
- `app-android/`: Android app (Compose UI, playback, export, persistence)
- `core/model/`: shared domain models
- `core/notation/`: Jianpu parser + notation compiler
- `scripts/`: release/build scripts
- `releases/`: version folders and changelogs

## Versioning and Package ID
- Stable package ID: `com.vibemusic.app`
- 4-segment version format: `MAJOR.MINOR.PATCH.BUILD` (e.g. `1.0.0.1`)
- Version source of truth: `version.properties`

Example current build:
- Version: `1.0.0.1`
- Package ID: `com.vibemusic.app`

## Build
```powershell
.\gradlew.bat :app-android:assembleDebug
.\gradlew.bat :app-android:assembleRelease
```

## Release
```powershell
# Optional: bump version/build and create release folder template
.\scripts\new_build.ps1 -Bump build

# Build release APK and copy to releases/<tag>/
.\scripts\build_release.ps1
```

## First-wave Features
- Jianpu text input and parser diagnostics
- Three linked views: Jianpu / Piano Roll / Staff preview
- Multi-track basics: add/select/mute/solo/volume
- Key mapping + global transpose without modifying original Jianpu text
- Offline playback
- Offline export to MIDI and WAV
- Local autosave and restore
