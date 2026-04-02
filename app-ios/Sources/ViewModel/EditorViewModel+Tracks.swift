import Foundation

// MARK: - EditorViewModel + Track Management

extension EditorViewModel {

    /// Select a track by its ID.
    func selectTrack(trackId: String) {
        uiState.selectedTrackId = trackId
        schedulePersist()
    }

    /// Update the notation text of the currently selected track.
    func updateNotationText(text: String) {
        guard let selected = currentTrack() else { return }
        updateActiveTracks(selectedTrackId: selected.id) { tracks in
            tracks.map { track in
                if track.id == selected.id {
                    var copy = track
                    copy.notationBlock.rawText = text
                    return copy
                }
                return track
            }
        }
    }

    /// Add a new track of the given type to the active section.
    func addTrack(type: TrackType) {
        let tracks = uiState.project.tracks
        let nextChannel = min(max(tracks.count, 0), 15)
        let name: String
        switch type {
        case .melody: name = "旋律 \(tracks.count + 1)"
        case .chord:  name = "和弦 \(tracks.count + 1)"
        case .drum:   name = "鼓组 \(tracks.count + 1)"
        }
        let newTrack = ProjectFactory.newTrack(name: name, type: type, channel: nextChannel)
        updateActiveTracks(selectedTrackId: newTrack.id) { $0 + [newTrack] }
    }

    /// Remove a track by its ID. At least one track must remain.
    func removeTrack(trackId: String) {
        let tracks = uiState.project.tracks
        if tracks.count <= 1 {
            postStatus(message: "至少保留一个音轨")
            return
        }
        let updatedTracks = tracks.filter { $0.id != trackId }
        let nextSelected: String?
        if uiState.selectedTrackId == trackId {
            nextSelected = updatedTracks.first?.id
        } else {
            nextSelected = uiState.selectedTrackId
        }
        updateActiveTracks(selectedTrackId: nextSelected) { _ in updatedTracks }
    }

    /// Set the instrument preset for a track.
    func setTrackInstrument(trackId: String, instrumentId: Int) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.instrument = instrumentId
                    return copy
                }
                return track
            }
        }
    }

    /// Change the instrument engine (synth/sampled) for a track.
    /// Automatically normalizes the instrument preset if the current one is invalid for the new engine.
    func setTrackInstrumentEngine(trackId: String, engine: InstrumentEngine) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id != trackId { return track }
                var copy = track
                copy.instrumentEngine = engine
                copy.instrument = InstrumentCatalog.normalizeInstrument(
                    type: track.type,
                    engine: engine,
                    currentInstrumentId: track.instrument
                )
                return copy
            }
        }
    }

    /// Set the volume for a track (0.0 to 1.0).
    func setTrackVolume(trackId: String, value: Float) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.volume = min(max(value, 0), 1)
                    return copy
                }
                return track
            }
        }
    }

    /// Set the relative transpose for a track in semitones.
    func setTrackRelativeTranspose(trackId: String, semitone: Int) {
        let normalized = min(max(semitone, Self.TRACK_TRANSPOSE_MIN), Self.TRACK_TRANSPOSE_MAX)
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.relativeTransposeSemitone = normalized
                    return copy
                }
                return track
            }
        }
    }

    /// Enable or disable humanization for a track.
    func setTrackHumanizeEnabled(trackId: String, enabled: Bool) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.humanizeEnabled = enabled
                    return copy
                }
                return track
            }
        }
    }

    /// Set the humanization amount for a track (0.0 to 1.0).
    func setTrackHumanizeAmount(trackId: String, amount: Float) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.humanizeAmount = min(max(amount, 0), 1)
                    return copy
                }
                return track
            }
        }
    }

    /// Toggle the mute state of a track.
    func toggleMute(trackId: String) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.mute = !track.mute
                    return copy
                }
                return track
            }
        }
    }

    /// Toggle the solo state of a track.
    func toggleSolo(trackId: String) {
        updateActiveTracks(selectedTrackId: uiState.selectedTrackId) { tracks in
            tracks.map { track in
                if track.id == trackId {
                    var copy = track
                    copy.solo = !track.solo
                    return copy
                }
                return track
            }
        }
    }
}
