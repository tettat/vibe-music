import Foundation

// MARK: - EditorViewModel + Section Management

extension EditorViewModel {

    /// Switch the active section to the one with the given ID.
    func selectSection(sectionId: String) {
        let normalized = normalizeProjectWithSections(project: uiState.project)
        guard let targetSection = normalized.sections.first(where: { $0.id == sectionId }) else { return }
        let switched = projectWithActiveSection(project: normalized, activeSectionId: sectionId)
        applyProject(project: switched, selectedTrackId: switched.tracks.first?.id)
        postStatus(message: "已切换到 \(targetSection.name)")
    }

    /// Add a new section after the currently active one, copying its content.
    func addSectionAfterCurrent() {
        let normalized = normalizeProjectWithSections(project: uiState.project)
        guard let activeId = normalized.activeSectionId else { return }
        let currentIndex = max(normalized.sections.firstIndex(where: { $0.id == activeId }) ?? 0, 0)
        let source = normalized.sections[currentIndex]

        let newSection = Section(
            id: UUID().uuidString,
            name: nextSectionName(sections: normalized.sections),
            bpm: source.bpm,
            timeSignature: source.timeSignature,
            keySignature: source.keySignature,
            displayTransposeSemitone: source.displayTransposeSemitone,
            tracks: source.tracks.map { track in
                Track(
                    id: UUID().uuidString,
                    name: track.name,
                    type: track.type,
                    channel: track.channel,
                    relativeTransposeSemitone: track.relativeTransposeSemitone,
                    instrumentEngine: track.instrumentEngine,
                    instrument: track.instrument,
                    volume: track.volume,
                    pan: track.pan,
                    mute: track.mute,
                    solo: track.solo,
                    humanizeEnabled: track.humanizeEnabled,
                    humanizeAmount: track.humanizeAmount,
                    notationBlock: track.notationBlock
                )
            }
        )

        var updatedSections = normalized.sections
        updatedSections.insert(newSection, at: currentIndex + 1)

        var updated = normalized
        updated.sections = updatedSections
        let project = projectWithActiveSection(project: updated, activeSectionId: newSection.id)
        applyProject(project: project, selectedTrackId: newSection.tracks.first?.id)
        postStatus(message: "已新增片段：\(newSection.name)")
    }

    /// Delete the currently active section. At least one section must remain.
    func deleteCurrentSection() {
        let normalized = normalizeProjectWithSections(project: uiState.project)
        if normalized.sections.count <= 1 {
            postStatus(message: "至少保留一个片段")
            return
        }

        let activeId = normalized.activeSectionId ?? normalized.sections.first?.id ?? ""
        let currentIndex = max(normalized.sections.firstIndex(where: { $0.id == activeId }) ?? 0, 0)
        let removed = normalized.sections[currentIndex]
        var updatedSections = normalized.sections
        updatedSections.remove(at: currentIndex)

        let nextIndex = min(max(currentIndex - 1, 0), updatedSections.count - 1)
        let nextSection = updatedSections[nextIndex]

        var updated = normalized
        updated.sections = updatedSections
        let project = projectWithActiveSection(project: updated, activeSectionId: nextSection.id)
        applyProject(project: project, selectedTrackId: nextSection.tracks.first?.id)
        postStatus(message: "已删除片段：\(removed.name)")
    }

    /// Update the BPM of the active section.
    func updateBpm(value: Int) {
        let bpm = min(max(value, 40), 220)
        updateActiveSection(selectedTrackId: uiState.selectedTrackId) { section in
            var copy = section
            copy.bpm = bpm
            return copy
        }
    }

    /// Update the time signature of the active section.
    func updateTimeSignature(numerator: Int, denominator: Int) {
        let signature = TimeSignature(
            numerator: min(max(numerator, 1), 12),
            denominator: normalizeDenominator(value: denominator)
        )
        updateActiveSection(selectedTrackId: uiState.selectedTrackId) { section in
            var copy = section
            copy.timeSignature = signature
            return copy
        }
    }

    /// Update the key signature (and display transpose) of the active section.
    func updateKeySignature(keySignature: KeySignature) {
        updateActiveSection(selectedTrackId: uiState.selectedTrackId) { section in
            var copy = section
            copy.keySignature = keySignature
            copy.displayTransposeSemitone = keySignature.semitoneOffsetFromC
            return copy
        }
    }
}
