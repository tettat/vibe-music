# Android V1 Design Notes

## Product Goals in This Build
- Fully offline workflow
- Fast mobile creation from Jianpu input
- Basic multi-track editing
- Live mirrored visualizations (Jianpu / Piano Roll / Staff)
- Export MIDI and WAV locally

## Runtime Layers
- `core:model`
  - Project/Track/Note/Notation data structures
- `core:notation`
  - Jianpu parser (`NotationParser`)
  - Tick/pitch compiler (`NotationCompiler`, `PitchMapper`)
- `app-android`
  - UI (Compose)
  - ViewModel + autosave
  - Offline synth playback (`OfflineAudioEngine`)
  - Export (`MidiExporter`, WAV writer)

## Key Mapping Requirement
- User keeps editing Jianpu as C-relative numbers.
- Global key/transpose changes only:
  - playback pitch
  - piano-roll/staff mapping
- Raw Jianpu text is not rewritten during key changes.

## First-wave Tradeoffs
- Staff is preview-only (no direct note drag/edit in staff view yet).
- Built-in simple synth is used for stable offline playback baseline.
- MIDI export uses format-0 single-track event stream for portability.
