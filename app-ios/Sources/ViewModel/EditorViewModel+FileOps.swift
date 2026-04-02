import Foundation

// MARK: - EditorViewModel + File Operations

extension EditorViewModel {

    /// Create a brand new draft project, discarding the current one.
    func createNewDraft() {
        var draft = ProjectFactory.createDefaultProject()
        draft.saveVersion = 0
        applyProject(project: draft, selectedTrackId: draft.tracks.first?.id)
        uiState.isCurrentProjectSaved = false
        postStatus(message: "已新建草稿")
    }

    /// Save the current project, incrementing its save version.
    func saveProject() {
        var projectToSave = uiState.project
        projectToSave.saveVersion = uiState.project.saveVersion + 1
        let selectedTrackId = uiState.selectedTrackId

        Task { @MainActor [weak self] in
            guard let self else { return }
            do {
                let _ = self.repository.saveProject(project: projectToSave)
                let list = self.repository.listSavedProjects()
                self.applyProject(project: projectToSave, selectedTrackId: selectedTrackId, persist: false)
                self.setSavedProjects(list: list, currentProjectId: projectToSave.id)
                self.postStatus(message: "已保存：\(projectToSave.name) v\(projectToSave.saveVersion)")
                self.schedulePersist()
            }
        }
    }

    /// Save the current project as a new copy with the given name.
    func saveProjectAs(name: String) {
        let normalizedName = name.trimmingCharacters(in: .whitespaces)
        let finalName = normalizedName.isEmpty ? "未命名工程" : normalizedName
        let source = uiState.project
        let duplicated = Project(
            id: UUID().uuidString,
            name: finalName,
            saveVersion: 1,
            bpm: source.bpm,
            timeSignature: source.timeSignature,
            keySignature: source.keySignature,
            ppq: source.ppq,
            loopRange: source.loopRange,
            displayTransposeSemitone: source.displayTransposeSemitone,
            tracks: source.tracks,
            sections: source.sections,
            activeSectionId: source.activeSectionId
        )
        let selectedTrackId = uiState.selectedTrackId

        Task { @MainActor [weak self] in
            guard let self else { return }
            do {
                let _ = self.repository.saveProject(project: duplicated)
                let list = self.repository.listSavedProjects()
                self.applyProject(project: duplicated, selectedTrackId: selectedTrackId)
                self.setSavedProjects(list: list, currentProjectId: duplicated.id)
                self.postStatus(message: "已另存为：\(finalName) v\(duplicated.saveVersion)")
            }
        }
    }

    /// Load a previously saved project by its ID.
    func loadSavedProject(projectId: String) {
        Task { @MainActor [weak self] in
            guard let self else { return }
            let project = self.repository.loadSavedProject(projectId: projectId)
            let list = self.repository.listSavedProjects()

            guard let project else {
                self.postStatus(message: "未找到工程")
                self.setSavedProjects(list: list)
                return
            }
            self.applyProject(project: project, selectedTrackId: project.tracks.first?.id)
            self.setSavedProjects(list: list, currentProjectId: project.id)
            self.postStatus(message: "已加载：\(project.name) v\(project.saveVersion)")
        }
    }

    /// Delete a saved project by its ID.
    func deleteSavedProject(projectId: String) {
        Task { @MainActor [weak self] in
            guard let self else { return }
            let deleted = self.repository.deleteSavedProject(projectId: projectId)
            let list = self.repository.listSavedProjects()

            self.setSavedProjects(list: list)
            if !deleted {
                self.postStatus(message: "未找到工程")
                return
            }
            if self.uiState.project.id == projectId {
                self.uiState.isCurrentProjectSaved = false
            }
            self.postStatus(message: "工程已删除")
        }
    }

    /// Refresh the saved projects list from disk.
    func refreshSavedProjects() {
        let list = repository.listSavedProjects()
        setSavedProjects(list: list)
    }

    /// Rename the current project.
    func renameProject(name: String) {
        let normalized = name.trimmingCharacters(in: .whitespaces)
        let finalName = normalized.isEmpty ? "未命名草稿" : normalized
        if finalName == uiState.project.name { return }
        var project = uiState.project
        project.name = finalName
        applyProject(project: project, selectedTrackId: uiState.selectedTrackId)
        uiState.isCurrentProjectSaved = false
        postStatus(message: "工程已重命名：\(finalName)")
    }
}
