# Humming Input Roadmap

## Implemented In This Version
- Added in-editor `哼唱录入` entry with max 15 seconds recording limit.
- Added microphone runtime permission flow.
- Added YIN-based monophonic pitch detection pipeline.
- Added post-processing:
  - RMS-based silence gating
  - median smoothing
  - note segmentation
  - beat quantization
  - conversion to project notation tokens
- Writes recognized notation into current selected track without modifying existing transposition settings.

## Remaining Work
- Improve edge-case handling for very noisy environments (adaptive gate and confidence scoring).
- Add confidence visualization per recognized note for easier manual correction.
- Add optional overwrite/append mode selection in UI before writing notation.
- Add unit tests for:
  - YIN detector frequency accuracy
  - duration splitting/token serialization
  - quantization boundaries at different BPM/time signatures
- Add optional local VAD (voice activity detection) front-end for cleaner segmentation.
