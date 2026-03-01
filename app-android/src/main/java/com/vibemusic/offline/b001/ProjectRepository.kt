package com.vibemusic.offline.b001

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.vibemusic.core.model.Project
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

private val Context.projectDataStore by preferencesDataStore(name = "vibe_music_project")

class ProjectRepository(private val context: Context) {

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    private val snapshotKey = stringPreferencesKey("editor_snapshot")
    private val projectsDir: File by lazy { File(context.filesDir, "projects").apply { mkdirs() } }

    suspend fun load(): EditorSnapshot? {
        val raw = context.projectDataStore.data.first()[snapshotKey] ?: return null
        return runCatching { json.decodeFromString<EditorSnapshot>(raw) }.getOrNull()
    }

    suspend fun save(snapshot: EditorSnapshot) {
        val encoded = json.encodeToString(snapshot)
        context.projectDataStore.edit { prefs ->
            prefs[snapshotKey] = encoded
        }
    }

    suspend fun listSavedProjects(): List<SavedProjectSummary> = withContext(Dispatchers.IO) {
        if (!projectsDir.exists()) {
            projectsDir.mkdirs()
            return@withContext emptyList()
        }

        projectsDir.listFiles { file -> file.isFile && file.extension == "json" }
            .orEmpty()
            .mapNotNull { file ->
                val raw = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return@mapNotNull null
                val document = runCatching { json.decodeFromString<StoredProjectDocument>(raw) }.getOrNull() ?: return@mapNotNull null
                SavedProjectSummary(
                    id = document.project.id,
                    name = document.project.name,
                    saveVersion = document.project.saveVersion,
                    savedAtEpochMs = document.savedAtEpochMs,
                )
            }
            .sortedByDescending { it.savedAtEpochMs }
    }

    suspend fun saveProject(project: Project): SavedProjectSummary = withContext(Dispatchers.IO) {
        projectsDir.mkdirs()
        val now = System.currentTimeMillis()
        val document = StoredProjectDocument(
            project = project,
            savedAtEpochMs = now,
        )
        projectFile(project.id).writeText(json.encodeToString(document), Charsets.UTF_8)
        SavedProjectSummary(
            id = project.id,
            name = project.name,
            saveVersion = project.saveVersion,
            savedAtEpochMs = now,
        )
    }

    suspend fun loadSavedProject(projectId: String): Project? = withContext(Dispatchers.IO) {
        val file = projectFile(projectId)
        if (!file.exists()) return@withContext null

        val raw = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return@withContext null
        val document = runCatching { json.decodeFromString<StoredProjectDocument>(raw) }.getOrNull() ?: return@withContext null
        document.project
    }

    suspend fun deleteSavedProject(projectId: String): Boolean = withContext(Dispatchers.IO) {
        val file = projectFile(projectId)
        if (!file.exists()) return@withContext false
        file.delete()
    }

    private fun projectFile(projectId: String): File {
        val safeId = projectId.replace(Regex("[^a-zA-Z0-9-_.]"), "_")
        return File(projectsDir, "$safeId.json")
    }
}

@Serializable
data class EditorSnapshot(
    val project: Project,
    val selectedTrackId: String?,
)

@Serializable
private data class StoredProjectDocument(
    val project: Project,
    val savedAtEpochMs: Long,
)

data class SavedProjectSummary(
    val id: String,
    val name: String,
    val saveVersion: Int,
    val savedAtEpochMs: Long,
)
