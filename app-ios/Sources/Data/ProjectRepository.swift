import Foundation

// MARK: - StoredProjectDocument

/// Internal wrapper stored as JSON on disk, pairing a Project with its save timestamp.
private struct StoredProjectDocument: Codable {
    let project: Project
    let savedAtEpochMs: Int64
}

// MARK: - ProjectRepository

final class ProjectRepository {

    // MARK: - Constants

    private static let snapshotKey = "editor_snapshot"

    // MARK: - Properties

    private let defaults: UserDefaults
    private let fileManager: FileManager

    private let encoder: JSONEncoder = {
        let enc = JSONEncoder()
        enc.outputFormatting = .prettyPrinted
        return enc
    }()

    private let decoder: JSONDecoder = {
        let dec = JSONDecoder()
        return dec
    }()

    private var projectsDir: URL {
        let documents = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first!
        return documents.appendingPathComponent("projects", isDirectory: true)
    }

    // MARK: - Init

    init(defaults: UserDefaults = .standard, fileManager: FileManager = .default) {
        self.defaults = defaults
        self.fileManager = fileManager
    }

    // MARK: - Snapshot (UserDefaults)

    /// Load the current editor snapshot from UserDefaults.
    func load() -> EditorSnapshot? {
        guard let data = defaults.data(forKey: Self.snapshotKey) else { return nil }
        return try? decoder.decode(EditorSnapshot.self, from: data)
    }

    /// Save the editor snapshot to UserDefaults.
    func save(snapshot: EditorSnapshot) {
        guard let data = try? encoder.encode(snapshot) else { return }
        defaults.set(data, forKey: Self.snapshotKey)
    }

    // MARK: - Saved Projects (Documents/projects/)

    /// Scan the projects directory and return summaries sorted by save time (newest first).
    func listSavedProjects() -> [SavedProjectSummary] {
        ensureProjectsDir()

        guard let files = try? fileManager.contentsOfDirectory(
            at: projectsDir,
            includingPropertiesForKeys: nil,
            options: .skipsHiddenFiles
        ) else {
            return []
        }

        return files
            .filter { $0.pathExtension == "json" }
            .compactMap { url -> SavedProjectSummary? in
                guard let data = try? Data(contentsOf: url),
                      let document = try? decoder.decode(StoredProjectDocument.self, from: data)
                else { return nil }

                return SavedProjectSummary(
                    id: document.project.id,
                    name: document.project.name,
                    saveVersion: document.project.saveVersion,
                    savedAtEpochMs: document.savedAtEpochMs
                )
            }
            .sorted { $0.savedAtEpochMs > $1.savedAtEpochMs }
    }

    /// Save a project as a JSON file in Documents/projects/ and return its summary.
    func saveProject(project: Project) -> SavedProjectSummary {
        ensureProjectsDir()

        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let document = StoredProjectDocument(project: project, savedAtEpochMs: now)

        if let data = try? encoder.encode(document) {
            let fileURL = projectFileURL(for: project.id)
            try? data.write(to: fileURL, options: .atomic)
        }

        return SavedProjectSummary(
            id: project.id,
            name: project.name,
            saveVersion: project.saveVersion,
            savedAtEpochMs: now
        )
    }

    /// Load a previously saved project by its ID.
    func loadSavedProject(projectId: String) -> Project? {
        let fileURL = projectFileURL(for: projectId)
        guard fileManager.fileExists(atPath: fileURL.path) else { return nil }
        guard let data = try? Data(contentsOf: fileURL),
              let document = try? decoder.decode(StoredProjectDocument.self, from: data)
        else { return nil }
        return document.project
    }

    /// Delete a saved project file. Returns true if deletion succeeded.
    @discardableResult
    func deleteSavedProject(projectId: String) -> Bool {
        let fileURL = projectFileURL(for: projectId)
        guard fileManager.fileExists(atPath: fileURL.path) else { return false }
        return (try? fileManager.removeItem(at: fileURL)) != nil
    }

    // MARK: - Private Helpers

    private func ensureProjectsDir() {
        if !fileManager.fileExists(atPath: projectsDir.path) {
            try? fileManager.createDirectory(at: projectsDir, withIntermediateDirectories: true)
        }
    }

    /// Build a file URL for a project, sanitizing the ID to remove filesystem-unsafe characters.
    private func projectFileURL(for projectId: String) -> URL {
        let safeId = projectId.replacingOccurrences(
            of: "[^a-zA-Z0-9\\-_.]",
            with: "_",
            options: .regularExpression
        )
        return projectsDir.appendingPathComponent("\(safeId).json")
    }
}
