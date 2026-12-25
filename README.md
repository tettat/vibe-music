# Vibe Music Monorepo

Offline music-creation app scaffold with Android, iOS, and PWA targets.

## Current Scope
- Android implementation (`app-android`)
- iOS implementation (`app-ios`)
- Installable web PWA (`app-pwa`)
- Shared logic in `core/*`
- Offline only in V1 (no cloud dependency)

## Monorepo Layout
- `app-android/`: Android app (Compose UI, playback, export, persistence)
- `app-ios/`: iOS/Xcode project
- `app-pwa/`: Web/PWA app (React, Web Audio, IndexedDB, offline install)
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

```bash
cd app-pwa
pnpm install --frozen-lockfile
pnpm build
pnpm dev --host 0.0.0.0 --port 5174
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
- PWA install/offline shell with local project storage

## PWA

Live PWA: https://vibe-music-pwa.netlify.app/ (separate from the existing privacy/support site).

The PWA follows the Android editor: sections, Jianpu text/bubbles, piano roll,
staff, smart chords, synth/sample instruments, track mixing, and humming input.
It also supports audio imports/recording, waveform alignment, undo/redo, and
portable `.vibe` archives containing project data and the original audio files.

Use `pnpm test` for notation/timeline/export checks. Run `pnpm build` then
`pnpm test:e2e` for browser workflows (uses the installed Google Chrome, without
downloading a browser). For install/offline testing use `pnpm preview`, not the
development server. Microphone access on a phone requires HTTPS.

See [PWA parity and verification](docs/PWA_PARITY.md) for the native comparison
and remaining device-specific checks.
