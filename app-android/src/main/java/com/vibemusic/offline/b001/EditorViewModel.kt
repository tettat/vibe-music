package com.vibemusic.offline.b001

import android.app.Application
import android.content.Intent
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.vibemusic.core.model.DiagnosticSeverity
import com.vibemusic.core.model.InstrumentEngine
import com.vibemusic.core.model.KeySignature
import com.vibemusic.core.model.Note
import com.vibemusic.core.model.NotationBlock
import com.vibemusic.core.model.NotationDiagnostic
import com.vibemusic.core.model.ParsedNoteEvent
import com.vibemusic.core.model.Project
import com.vibemusic.core.model.Section
import com.vibemusic.core.model.TimeSignature
import com.vibemusic.core.model.Track
import com.vibemusic.core.model.TrackType
import com.vibemusic.core.notation.NotationCompiler
import com.vibemusic.core.notation.NotationParseResult
import com.vibemusic.core.notation.NotationParser
import com.vibemusic.core.notation.PitchMapper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.roundToLong

class EditorViewModel(
    application: Application,
) : AndroidViewModel(application) {

    var uiState by mutableStateOf(EditorUiState())
        private set

    private val repository = ProjectRepository(application)
    private val parser = NotationParser()
    private val audioEngine = OfflineAudioEngine()
    private val hummingRecorder = HummingRecorder()
    private val hummingTranscriber = HummingNotationTranscriber()

    private var persistJob: Job? = null
    private var playbackJob: Job? = null
    private var playbackTickerJob: Job? = null
    private var hummingJob: Job? = null
    private var playbackWallStartMs: Long = 0L
    private var playbackStartSec: Double = 0.0

    init {
        viewModelScope.launch {
            val snapshot = repository.load()
            val seedProject = snapshot?.project ?: ProjectFactory.createDefaultProject()
            val selectedTrackId = snapshot?.selectedTrackId ?: seedProject.tracks.firstOrNull()?.id
            applyProject(seedProject, selectedTrackId, persist = false)
            refreshSavedProjects()
        }
    }

    fun createNewDraft() {
        val draft = ProjectFactory.createDefaultProject().copy(saveVersion = 0)
        applyProject(draft, draft.tracks.firstOrNull()?.id)
        uiState = uiState.copy(isCurrentProjectSaved = false)
        postStatus("已新建草稿")
    }

    fun saveProject() {
        val projectToSave = uiState.project.copy(saveVersion = uiState.project.saveVersion + 1)
        val selectedTrackId = uiState.selectedTrackId
        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                repository.saveProject(projectToSave)
                repository.listSavedProjects()
            }.onSuccess { list ->
                withContext(Dispatchers.Main) {
                    applyProject(projectToSave, selectedTrackId, persist = false)
                    setSavedProjects(list, projectToSave.id)
                    postStatus("已保存：${projectToSave.name} v${projectToSave.saveVersion}")
                    schedulePersist()
                }
            }.onFailure {
                postStatus("保存失败：${it.message.orEmpty()}")
            }
        }
    }

    fun saveProjectAs(name: String) {
        val normalizedName = name.trim().ifBlank { "未命名工程" }
        val source = uiState.project
        val duplicated = source.copy(
            id = UUID.randomUUID().toString(),
            name = normalizedName,
            saveVersion = 1,
        )
        val selectedTrackId = uiState.selectedTrackId

        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                repository.saveProject(duplicated)
                repository.listSavedProjects()
            }.onSuccess { list ->
                withContext(Dispatchers.Main) {
                    applyProject(duplicated, selectedTrackId)
                    setSavedProjects(list, duplicated.id)
                    postStatus("已另存为：$normalizedName v${duplicated.saveVersion}")
                }
            }.onFailure {
                postStatus("另存为失败：${it.message.orEmpty()}")
            }
        }
    }

    fun loadSavedProject(projectId: String) {
        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                val project = repository.loadSavedProject(projectId)
                val list = repository.listSavedProjects()
                project to list
            }.onSuccess { (project, list) ->
                withContext(Dispatchers.Main) {
                    if (project == null) {
                        postStatus("未找到工程")
                        setSavedProjects(list)
                        return@withContext
                    }
                    applyProject(project, project.tracks.firstOrNull()?.id)
                    setSavedProjects(list, project.id)
                    postStatus("已加载：${project.name} v${project.saveVersion}")
                }
            }.onFailure {
                postStatus("加载失败：${it.message.orEmpty()}")
            }
        }
    }

    fun deleteSavedProject(projectId: String) {
        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                val deleted = repository.deleteSavedProject(projectId)
                val list = repository.listSavedProjects()
                deleted to list
            }.onSuccess { (deleted, list) ->
                withContext(Dispatchers.Main) {
                    setSavedProjects(list)
                    if (!deleted) {
                        postStatus("未找到工程")
                        return@withContext
                    }
                    if (uiState.project.id == projectId) {
                        uiState = uiState.copy(isCurrentProjectSaved = false)
                    }
                    postStatus("工程已删除")
                }
            }.onFailure {
                postStatus("删除失败：${it.message.orEmpty()}")
            }
        }
    }

    fun refreshSavedProjects() {
        viewModelScope.launch(Dispatchers.IO) {
            val list = repository.listSavedProjects()
            withContext(Dispatchers.Main) {
                setSavedProjects(list)
            }
        }
    }

    fun setActiveView(mode: EditorViewMode) {
        uiState = uiState.copy(activeView = mode)
    }

    fun selectSection(sectionId: String) {
        val normalized = normalizeProjectWithSections(uiState.project)
        val targetSection = normalized.sections.firstOrNull { it.id == sectionId } ?: return
        val switched = projectWithActiveSection(normalized, sectionId)
        applyProject(switched, switched.tracks.firstOrNull()?.id)
        postStatus("已切换到 ${targetSection.name}")
    }

    fun addSectionAfterCurrent() {
        val normalized = normalizeProjectWithSections(uiState.project)
        val activeId = normalized.activeSectionId ?: return
        val currentIndex = normalized.sections.indexOfFirst { it.id == activeId }.coerceAtLeast(0)
        val source = normalized.sections[currentIndex]
        val newSection = source.copy(
            id = UUID.randomUUID().toString(),
            name = nextSectionName(normalized.sections),
            tracks = source.tracks.map { track -> track.copy(id = UUID.randomUUID().toString()) },
        )
        val updatedSections = normalized.sections.toMutableList().apply {
            add(currentIndex + 1, newSection)
        }
        val project = projectWithActiveSection(
            normalized.copy(sections = updatedSections),
            newSection.id,
        )
        applyProject(project, newSection.tracks.firstOrNull()?.id)
        postStatus("已新增片段：${newSection.name}")
    }

    fun deleteCurrentSection() {
        val normalized = normalizeProjectWithSections(uiState.project)
        if (normalized.sections.size <= 1) {
            postStatus("至少保留一个片段")
            return
        }

        val activeId = normalized.activeSectionId ?: normalized.sections.first().id
        val currentIndex = normalized.sections.indexOfFirst { it.id == activeId }.coerceAtLeast(0)
        val removed = normalized.sections[currentIndex]
        val updatedSections = normalized.sections.toMutableList().apply { removeAt(currentIndex) }
        val nextIndex = (currentIndex - 1).coerceAtLeast(0).coerceAtMost(updatedSections.lastIndex)
        val nextSection = updatedSections[nextIndex]

        val project = projectWithActiveSection(
            normalized.copy(sections = updatedSections),
            nextSection.id,
        )
        applyProject(project, nextSection.tracks.firstOrNull()?.id)
        postStatus("已删除片段：${removed.name}")
    }

    fun updateBpm(value: Int) {
        val bpm = value.coerceIn(40, 220)
        updateActiveSection(uiState.selectedTrackId) { section ->
            section.copy(bpm = bpm)
        }
    }

    fun updateTimeSignature(numerator: Int, denominator: Int) {
        val signature = TimeSignature(
            numerator = numerator.coerceIn(1, 12),
            denominator = normalizeDenominator(denominator),
        )
        updateActiveSection(uiState.selectedTrackId) { section ->
            section.copy(timeSignature = signature)
        }
    }

    fun selectTrack(trackId: String) {
        uiState = uiState.copy(selectedTrackId = trackId)
        schedulePersist()
    }

    fun updateNotationText(text: String) {
        val selected = currentTrack() ?: return
        updateActiveTracks(selected.id) { tracks ->
            tracks.map { track ->
                if (track.id == selected.id) {
                    track.copy(notationBlock = track.notationBlock.copy(rawText = text))
                } else {
                    track
                }
            }
        }
    }

    fun generateSmartChordsForTrack(
        trackId: String,
        mode: SmartChordMode,
        optionId: String,
    ) {
        val activeSectionId = uiState.project.activeSectionId ?: return
        val section = uiState.project.sections.firstOrNull { it.id == activeSectionId } ?: return
        val chordTrack = section.tracks.firstOrNull { it.id == trackId } ?: return
        if (chordTrack.type != TrackType.CHORD) {
            postStatus("智能和弦仅支持伴奏轨")
            return
        }

        val melodyTrack = section.tracks.firstOrNull { it.type == TrackType.MELODY } ?: run {
            postStatus("未找到主旋律轨，无法生成智能和弦")
            return
        }
        val melodyParse = parseNotationSafely(melodyTrack.notationBlock.rawText)
        val barBeats = section.timeSignature.numerator *
            (4.0 / section.timeSignature.denominator.coerceAtLeast(1))
        if (barBeats <= 0.0) {
            postStatus("拍号不合法，无法生成和弦")
            return
        }

        val melodyEvents = melodyParse.events.filter { it.degree != null }
        if (melodyEvents.isEmpty()) {
            postStatus("主旋律为空，无法生成和弦")
            return
        }
        val maxEndBeat = melodyParse.events
            .maxOfOrNull { event -> (event.startUnit + event.durationUnit) * BASE_UNIT_BEAT }
            ?.coerceAtLeast(barBeats)
            ?: barBeats
        val barCount = ceil(maxEndBeat / barBeats).toInt().coerceAtLeast(1)
        val anchors = resolveBarAnchors(
            noteEvents = melodyEvents,
            barBeats = barBeats,
            barCount = barCount,
        )

        val generated = when (mode) {
            SmartChordMode.TEMPLATE -> generateTemplateChordPlan(
                templateId = optionId,
                barCount = barCount,
            )

            SmartChordMode.STYLE -> generateStyleChordPlan(
                styleId = optionId,
                anchors = anchors,
            )
        }
        val unitsPerBar = (barBeats / BASE_UNIT_BEAT).coerceAtLeast(0.125)
        val notation = generated.joinToString(" ") { chord ->
            renderChordBarToken(
                rootDegree = chord.rootDegree,
                quality = chord.quality,
                totalUnits = unitsPerBar,
            )
        }.replace(Regex("\\s+"), " ").trim()

        if (notation.isBlank()) {
            postStatus("未生成可用和弦，请调整旋律后重试")
            return
        }

        updateActiveTracks(trackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) {
                    track.copy(
                        notationBlock = track.notationBlock.copy(rawText = notation),
                    )
                } else {
                    track
                }
            }
        }
        postStatus("智能和弦已生成：$barCount 小节（已覆盖当前伴奏）")
    }

    fun startHummingInput() {
        if (uiState.isHummingRecording || uiState.isHummingProcessing) return
        val track = currentTrack() ?: run {
            postStatus("请先选择要写入的音轨")
            return
        }
        if (track.type == TrackType.DRUM) {
            postStatus("鼓组轨道不支持哼唱录入")
            return
        }

        val bpm = uiState.project.bpm
        val effectiveTranspose = uiState.project.displayTransposeSemitone + track.relativeTransposeSemitone
        val trackId = track.id

        uiState = uiState.copy(
            isHummingRecording = true,
            isHummingProcessing = false,
            hummingElapsedSec = 0,
            hummingMaxSec = HUMMING_MAX_SECONDS,
        )
        postStatus("开始录音（最长 ${HUMMING_MAX_SECONDS} 秒）")

        hummingJob?.cancel()
        hummingJob = viewModelScope.launch {
            val capture = runCatching {
                hummingRecorder.record(
                    maxDurationSec = HUMMING_MAX_SECONDS,
                    onProgressSec = { sec ->
                        viewModelScope.launch(Dispatchers.Main) {
                            if (uiState.isHummingRecording) {
                                uiState = uiState.copy(hummingElapsedSec = sec.coerceIn(0, HUMMING_MAX_SECONDS))
                            }
                        }
                    },
                )
            }.getOrElse { error ->
                uiState = uiState.copy(
                    isHummingRecording = false,
                    isHummingProcessing = false,
                    hummingElapsedSec = 0,
                )
                postStatus("录音失败：${error.message.orEmpty()}")
                return@launch
            }

            uiState = uiState.copy(
                isHummingRecording = false,
                isHummingProcessing = true,
            )
            postStatus("录音完成，正在识别简谱...")

            val result = withContext(Dispatchers.Default) {
                runCatching {
                    hummingTranscriber.transcribeToNotation(
                        capture = capture,
                        bpm = bpm,
                        effectiveTransposeSemitone = effectiveTranspose,
                    )
                }.getOrNull()
            }

            if (result == null || result.notationText.isBlank()) {
                uiState = uiState.copy(
                    isHummingProcessing = false,
                    hummingElapsedSec = 0,
                )
                postStatus("未识别到稳定音高，请在安静环境重试")
                return@launch
            }

            appendNotationToTrack(trackId = trackId, notationText = result.notationText)
            uiState = uiState.copy(
                isHummingProcessing = false,
                hummingElapsedSec = 0,
            )
            postStatus("哼唱录入完成：识别 ${result.noteCount} 个音符")
        }
    }

    fun stopHummingInput() {
        if (!uiState.isHummingRecording) return
        hummingRecorder.requestStop()
        postStatus("停止录音，正在识别...")
    }

    fun onMicrophonePermissionDenied() {
        postStatus("未授予麦克风权限，无法进行哼唱录入")
    }

    fun addTrack(type: TrackType) {
        val tracks = uiState.project.tracks
        val nextChannel = tracks.size.coerceIn(0, 15)
        val name = when (type) {
            TrackType.MELODY -> "旋律 ${tracks.size + 1}"
            TrackType.CHORD -> "和弦 ${tracks.size + 1}"
            TrackType.DRUM -> "鼓组 ${tracks.size + 1}"
        }
        val newTrack = ProjectFactory.newTrack(name = name, type = type, channel = nextChannel)
        updateActiveTracks(newTrack.id) { it + newTrack }
    }

    fun setTrackInstrument(trackId: String, instrumentId: Int) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(instrument = instrumentId) else track
            }
        }
    }

    fun setTrackInstrumentEngine(trackId: String, engine: InstrumentEngine) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id != trackId) {
                    track
                } else {
                    track.copy(
                        instrumentEngine = engine,
                        instrument = InstrumentCatalog.normalizeInstrument(
                            type = track.type,
                            engine = engine,
                            currentInstrumentId = track.instrument,
                        ),
                    )
                }
            }
        }
    }

    fun removeTrack(trackId: String) {
        val tracks = uiState.project.tracks
        if (tracks.size <= 1) {
            postStatus("至少保留一个音轨")
            return
        }
        val updatedTracks = tracks.filterNot { it.id == trackId }
        val nextSelected = if (uiState.selectedTrackId == trackId) {
            updatedTracks.firstOrNull()?.id
        } else {
            uiState.selectedTrackId
        }
        updateActiveTracks(nextSelected) { updatedTracks }
    }

    fun setTrackVolume(trackId: String, value: Float) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(volume = value.coerceIn(0f, 1f)) else track
            }
        }
    }

    fun setTrackRelativeTranspose(trackId: String, semitone: Int) {
        val normalized = semitone.coerceIn(TRACK_TRANSPOSE_MIN, TRACK_TRANSPOSE_MAX)
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(relativeTransposeSemitone = normalized) else track
            }
        }
    }

    fun setTrackHumanizeEnabled(trackId: String, enabled: Boolean) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(humanizeEnabled = enabled) else track
            }
        }
    }

    fun setTrackHumanizeAmount(trackId: String, amount: Float) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(humanizeAmount = amount.coerceIn(0f, 1f)) else track
            }
        }
    }

    fun toggleMute(trackId: String) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(mute = !track.mute) else track
            }
        }
    }

    fun toggleSolo(trackId: String) {
        updateActiveTracks(uiState.selectedTrackId) { tracks ->
            tracks.map { track ->
                if (track.id == trackId) track.copy(solo = !track.solo) else track
            }
        }
    }

    fun updateKeySignature(keySignature: KeySignature) {
        updateActiveSection(uiState.selectedTrackId) { section ->
            section.copy(
                keySignature = keySignature,
                displayTransposeSemitone = keySignature.semitoneOffsetFromC,
            )
        }
    }

    fun playOrStop() {
        if (uiState.isPlaying) {
            stopPlayback()
        } else {
            playPlayback()
        }
    }

    fun playPlayback() {
        if (uiState.isPlaying) return

        val plan = buildRenderPlan() ?: run {
            postStatus("当前没有可播放音符")
            return
        }
        val totalSec = plan.totalDurationSec.coerceAtLeast(0.0)
        var startSec = uiState.playbackCursorSec.coerceAtLeast(0.0)
        if (totalSec > 0.0 && startSec >= totalSec - 0.01) {
            startSec = 0.0
        }

        playbackJob?.cancel()
        playbackTickerJob?.cancel()
        audioEngine.stop()

        uiState = uiState.copy(
            isPlaying = true,
            isPaused = false,
            playbackTimeline = plan.sectionTimeline,
            playbackTotalSec = totalSec,
        )
        updatePlaybackCursor(startSec, followSection = true)

        playbackStartSec = startSec
        playbackWallStartMs = SystemClock.elapsedRealtime()
        startPlaybackTicker()

        playbackJob = viewModelScope.launch {
            runCatching { audioEngine.play(plan, startSecond = startSec) }
                .onFailure { postStatus("播放失败：${it.message.orEmpty()}") }
            if (uiState.isPlaying) {
                onPlaybackCompletedNaturally()
            }
        }
    }

    fun pausePlayback() {
        if (!uiState.isPlaying) return
        val currentSec = currentPlaybackSecond()
        playbackJob?.cancel()
        playbackJob = null
        playbackTickerJob?.cancel()
        playbackTickerJob = null
        audioEngine.stop()
        updatePlaybackCursor(currentSec, followSection = true)
        uiState = uiState.copy(
            isPlaying = false,
            isPaused = true,
        )
    }

    fun stopPlayback() {
        playbackJob?.cancel()
        playbackJob = null
        playbackTickerJob?.cancel()
        playbackTickerJob = null
        audioEngine.stop()
        uiState = uiState.copy(
            isPlaying = false,
            isPaused = false,
            requestedJianpuPlainModeToken = uiState.requestedJianpuPlainModeToken + 1,
        )
        updatePlaybackCursor(0.0, followSection = true)
    }

    fun setPlaybackFromCurrentEvent(eventIndex: Int) {
        val sectionId = uiState.project.activeSectionId ?: return
        val section = uiState.project.sections.firstOrNull { it.id == sectionId } ?: return
        val event = currentAnalysis()?.events?.getOrNull(eventIndex) ?: return
        val timeline = ensurePlaybackTimeline()
        val sectionTimeline = timeline.firstOrNull { it.sectionId == section.id } ?: return
        val localSeconds = event.startUnit * BASE_UNIT_BEAT * 60.0 / section.bpm.coerceIn(40, 220)
        val target = (sectionTimeline.startSecond + localSeconds).coerceAtLeast(0.0)
        updatePlaybackCursor(target, followSection = true)
        if (!uiState.isPlaying) {
            uiState = uiState.copy(isPaused = true)
        }
        postStatus("已设置从该音开始播放")
    }

    fun auditionCurrentEvent(eventIndex: Int) {
        if (uiState.isPlaying) return
        val track = currentTrack() ?: return
        val section = uiState.project.activeSectionId
            ?.let { id -> uiState.project.sections.firstOrNull { it.id == id } }
            ?: return
        val event = currentAnalysis()?.events?.getOrNull(eventIndex) ?: return
        val degree = event.degree ?: return
        val midi = if (track.type == TrackType.DRUM) {
            drumMidiForEvent(event)
        } else {
            val transpose = section.displayTransposeSemitone + track.relativeTransposeSemitone
            PitchMapper.toMidiPitch(
                degree = degree,
                accidentalSemitone = event.accidentalSemitone,
                octaveShift = event.octaveShift,
                transposeSemitone = transpose,
            )
        }
        viewModelScope.launch(Dispatchers.Default) {
            runCatching {
                audioEngine.previewNote(
                    track = track,
                    midiPitch = midi,
                    velocity = (track.volume * 127).toInt().coerceIn(24, 127),
                )
            }
        }
    }

    fun adjustCurrentEventPitch(
        eventIndex: Int,
        semitoneDelta: Int,
    ) {
        val track = currentTrack() ?: return
        if (track.type == TrackType.DRUM) {
            postStatus("鼓组轨道请直接编辑数字或使用鼓点模板")
            return
        }
        val analysis = currentAnalysis() ?: return
        val event = analysis.events.getOrNull(eventIndex) ?: return
        val token = event.source.trim()
        val parsedToken = parseAtomicPitchToken(token)
        if (parsedToken == null || parsedToken.degree == 0) {
            postStatus("该事件暂不支持气泡调音（仅支持单音 token）")
            return
        }

        val range = locateEventSourceRange(
            rawText = track.notationBlock.rawText,
            events = analysis.events,
            targetEventIndex = eventIndex,
        ) ?: run {
            postStatus("未能定位该音符在简谱中的位置")
            return
        }

        val transposed = transposeAtomicPitchToken(token, semitoneDelta) ?: run {
            postStatus("该音符无法继续升降")
            return
        }
        val oldText = track.notationBlock.rawText
        val updatedText = buildString {
            append(oldText.substring(0, range.first))
            append(transposed)
            append(oldText.substring(range.last + 1))
        }
        updateActiveTracks(track.id) { tracks ->
            tracks.map { item ->
                if (item.id == track.id) {
                    item.copy(notationBlock = item.notationBlock.copy(rawText = updatedText))
                } else {
                    item
                }
            }
        }

        previewTokenPitch(track = track, token = transposed)
    }

    fun exportMidi() {
        val plan = buildRenderPlan() ?: run {
            postStatus("当前没有可导出内容")
            return
        }

        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                val fileName = exportBaseName()
                MidiExporter.export(getApplication(), plan, fileName)
            }.onSuccess { file ->
                postStatus("MIDI 已导出：${file.absolutePath}")
            }.onFailure {
                postStatus("MIDI 导出失败：${it.message.orEmpty()}")
            }
        }
    }

    fun exportWav() {
        val plan = buildRenderPlan() ?: run {
            postStatus("当前没有可导出内容")
            return
        }

        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                val fileName = exportBaseName()
                audioEngine.exportWavToDownloads(getApplication(), plan, fileName)
            }.onSuccess { file ->
                postStatus("WAV 已保存：${file.locationHint}")
            }.onFailure {
                postStatus("WAV 导出失败：${it.message.orEmpty()}")
            }
        }
    }

    fun shareWav() {
        val plan = buildRenderPlan() ?: run {
            postStatus("当前没有可导出内容")
            return
        }

        viewModelScope.launch(Dispatchers.IO) {
            runCatching {
                val fileName = exportBaseName()
                audioEngine.exportWavToDownloads(getApplication(), plan, fileName)
            }.onSuccess { exported ->
                shareUri(exported.uri, "audio/wav")
                postStatus("WAV 已准备好分享")
            }.onFailure {
                postStatus("WAV 分享失败：${it.message.orEmpty()}")
            }
        }
    }

    fun renameProject(name: String) {
        val normalized = name.trim().ifBlank { "未命名草稿" }
        if (normalized == uiState.project.name) return
        val project = uiState.project.copy(name = normalized)
        applyProject(project, uiState.selectedTrackId)
        uiState = uiState.copy(isCurrentProjectSaved = false)
        postStatus("工程已重命名：$normalized")
    }

    fun consumeStatus() {
        uiState = uiState.copy(statusMessage = null)
    }

    fun analysisFor(trackId: String?): TrackAnalysis? {
        trackId ?: return null
        return uiState.trackAnalysis[trackId]
    }

    fun currentTrack(): Track? = uiState.project.tracks.firstOrNull { it.id == uiState.selectedTrackId }

    fun currentAnalysis(): TrackAnalysis? = analysisFor(uiState.selectedTrackId)

    private fun exportBaseName(): String {
        val safeName = uiState.project.name
            .trim()
            .ifBlank { "未命名工程" }
            .replace(Regex("""[\\/:*?"<>|]"""), "_")
        val version = uiState.project.saveVersion.coerceAtLeast(0)
        val suffix = System.currentTimeMillis().toString().takeLast(6)
        return "$safeName-v$version-$suffix"
    }

    private fun applyProject(project: Project, selectedTrackId: String?, persist: Boolean = true) {
        val normalizedProject = normalizeProjectWithSections(project)
        val analyzed = analyzeProject(normalizedProject)
        val timeline = buildSectionTimeline(analyzed.project)
        val totalDuration = timeline.lastOrNull()?.endSecond ?: 0.0
        val boundedCursor = uiState.playbackCursorSec.coerceIn(0.0, totalDuration)
        val cursorSectionId = resolveSectionAtSecond(timeline, boundedCursor)?.sectionId
        val resolvedSelection = selectedTrackId
            ?.takeIf { trackId -> analyzed.project.tracks.any { it.id == trackId } }
            ?: analyzed.project.tracks.firstOrNull()?.id
        uiState = uiState.copy(
            isLoading = false,
            project = analyzed.project,
            selectedTrackId = resolvedSelection,
            trackAnalysis = analyzed.analysis,
            isCurrentProjectSaved = uiState.savedProjects.any { it.id == analyzed.project.id },
            playbackTimeline = timeline,
            playbackTotalSec = totalDuration,
            playbackCursorSec = boundedCursor,
            playbackSectionId = cursorSectionId ?: analyzed.project.activeSectionId,
        )

        if (persist) {
            schedulePersist()
        }
    }

    private fun normalizeProjectWithSections(project: Project): Project {
        val fallbackTrack = ProjectFactory.newTrack(
            name = "主旋律 1",
            type = TrackType.MELODY,
            channel = 0,
        ).copy(notationBlock = NotationBlock(rawText = "1 2 3 5"))
        val seedTracks = project.tracks.ifEmpty { listOf(fallbackTrack) }

        val rawSections = if (project.sections.isEmpty()) {
            listOf(
                Section(
                    id = UUID.randomUUID().toString(),
                    name = "片段1",
                    bpm = project.bpm.coerceIn(40, 220),
                    timeSignature = TimeSignature(
                        numerator = project.timeSignature.numerator.coerceIn(1, 12),
                        denominator = normalizeDenominator(project.timeSignature.denominator),
                    ),
                    keySignature = project.keySignature,
                    displayTransposeSemitone = project.keySignature.semitoneOffsetFromC,
                    tracks = seedTracks,
                ),
            )
        } else {
            project.sections
        }

        val normalizedSections = rawSections.mapIndexed { index, section ->
            val resolvedTracks = section.tracks
                .ifEmpty { seedTracks.map { it.copy(id = UUID.randomUUID().toString()) } }
                .map { track ->
                    track.copy(
                        relativeTransposeSemitone = track.relativeTransposeSemitone
                            .coerceIn(TRACK_TRANSPOSE_MIN, TRACK_TRANSPOSE_MAX),
                        instrument = InstrumentCatalog.normalizeInstrument(
                            type = track.type,
                            engine = track.instrumentEngine,
                            currentInstrumentId = track.instrument,
                        ),
                    )
                }
            val normalizedKey = section.keySignature
            val normalizedSignature = TimeSignature(
                numerator = section.timeSignature.numerator.coerceIn(1, 12),
                denominator = normalizeDenominator(section.timeSignature.denominator),
            )
            section.copy(
                name = section.name.ifBlank { "片段${index + 1}" },
                bpm = section.bpm.coerceIn(40, 220),
                timeSignature = normalizedSignature,
                keySignature = normalizedKey,
                displayTransposeSemitone = normalizedKey.semitoneOffsetFromC,
                tracks = resolvedTracks,
            )
        }

        val activeId = project.activeSectionId
            ?.takeIf { wantedId -> normalizedSections.any { it.id == wantedId } }
            ?: normalizedSections.first().id

        val fromTopLevelTracks = if (project.tracks.isNotEmpty() && project.sections.isNotEmpty()) project.tracks else null
        val mergedSections = normalizedSections.map { section ->
            if (section.id == activeId && fromTopLevelTracks != null) {
                section.copy(tracks = fromTopLevelTracks)
            } else {
                section
            }
        }

        return projectWithActiveSection(
            project.copy(
                sections = mergedSections,
                activeSectionId = activeId,
            ),
            activeId,
        )
    }

    private fun projectWithActiveSection(
        project: Project,
        activeSectionId: String,
    ): Project {
        val section = project.sections.firstOrNull { it.id == activeSectionId } ?: project.sections.first()
        return project.copy(
            bpm = section.bpm.coerceIn(40, 220),
            timeSignature = TimeSignature(
                numerator = section.timeSignature.numerator.coerceIn(1, 12),
                denominator = normalizeDenominator(section.timeSignature.denominator),
            ),
            keySignature = section.keySignature,
            displayTransposeSemitone = section.displayTransposeSemitone,
            tracks = section.tracks,
            activeSectionId = section.id,
        )
    }

    private fun updateActiveSection(
        selectedTrackId: String?,
        transform: (Section) -> Section,
    ) {
        val normalized = normalizeProjectWithSections(uiState.project)
        val activeId = normalized.activeSectionId ?: return
        val updatedSections = normalized.sections.map { section ->
            if (section.id == activeId) transform(section) else section
        }
        val updatedProject = projectWithActiveSection(
            normalized.copy(
                sections = updatedSections,
                activeSectionId = activeId,
            ),
            activeId,
        )
        val resolvedSelection = selectedTrackId
            ?.takeIf { trackId -> updatedProject.tracks.any { it.id == trackId } }
            ?: updatedProject.tracks.firstOrNull()?.id
        applyProject(updatedProject, resolvedSelection)
    }

    private fun updateActiveTracks(
        selectedTrackId: String?,
        transform: (List<Track>) -> List<Track>,
    ) {
        updateActiveSection(selectedTrackId) { section ->
            val updatedTracks = transform(section.tracks)
            section.copy(tracks = updatedTracks)
        }
    }

    private fun nextSectionName(sections: List<Section>): String {
        val occupied = sections.map { it.name }.toSet()
        var index = 1
        while (true) {
            val candidate = "片段$index"
            if (candidate !in occupied) return candidate
            index += 1
        }
    }

    private fun normalizeDenominator(value: Int): Int {
        val options = intArrayOf(2, 4, 8, 16)
        return options.minByOrNull { kotlin.math.abs(it - value) } ?: 4
    }

    private fun analyzeProject(project: Project): AnalyzedProject {
        val compiler = NotationCompiler(ppq = project.ppq)
        val analyzedTracks = mutableListOf<Track>()
        val analysis = mutableMapOf<String, TrackAnalysis>()

        project.tracks.forEach { track ->
            val parseResult = parseNotationSafely(track.notationBlock.rawText)
            val barDiagnostics = buildBarDiagnostics(parseResult.events, project.timeSignature)
            val mergedDiagnostics = parseResult.diagnostics + barDiagnostics
            val notes = compileTrackNotes(
                compiler = compiler,
                track = track,
                parseResult = parseResult,
                ppq = project.ppq,
                transposeSemitone = project.displayTransposeSemitone + track.relativeTransposeSemitone,
            )

            val updatedTrack = track.copy(
                notationBlock = track.notationBlock.copy(diagnostics = mergedDiagnostics),
            )

            analyzedTracks += updatedTrack
            analysis[track.id] = TrackAnalysis(
                events = parseResult.events,
                diagnostics = mergedDiagnostics,
                notes = notes,
            )
        }

        return AnalyzedProject(
            project = project.copy(tracks = analyzedTracks),
            analysis = analysis,
        )
    }

    private fun buildRenderPlan(): RenderPlan? {
        val project = normalizeProjectWithSections(uiState.project)
        if (project.sections.isEmpty()) return null

        val compiler = NotationCompiler(ppq = project.ppq)
        val renderedTracks = mutableListOf<RenderedTrack>()
        val sectionTimeline = mutableListOf<RenderSectionTimeline>()
        val renderBpm = project.sections.first().bpm.coerceIn(40, 220)
        val renderTicksPerSecond = renderBpm * project.ppq / 60.0
        var sectionOffsetSeconds = 0.0

        project.sections.forEach { section ->
            val tracks = section.tracks
            if (tracks.isEmpty()) return@forEach

            val sectionTicksPerSecond = section.bpm.coerceIn(40, 220) * project.ppq / 60.0
            if (sectionTicksPerSecond <= 0.0) return@forEach

            val hasSolo = tracks.any { it.solo }
            var sectionLengthTick = 0L

            tracks.forEach { track ->
                val parseResult = parseNotationSafely(track.notationBlock.rawText)
                parseResult.events.forEach { event ->
                    val endTick = ((event.startUnit + event.durationUnit) * BASE_UNIT_BEAT * project.ppq).toLong()
                    if (endTick > sectionLengthTick) {
                        sectionLengthTick = endTick
                    }
                }

                val includeTrack = if (hasSolo) track.solo else !track.mute
                if (!includeTrack) return@forEach

                val notes = compileTrackNotes(
                    compiler = compiler,
                    track = track,
                    parseResult = parseResult,
                    ppq = project.ppq,
                    transposeSemitone = section.displayTransposeSemitone + track.relativeTransposeSemitone,
                )
                if (notes.isEmpty()) return@forEach

                renderedTracks += RenderedTrack(
                    track = track,
                    notes = notes.map { note ->
                        val startSeconds = note.startTick / sectionTicksPerSecond
                        val durationSeconds = note.durationTick / sectionTicksPerSecond
                        val mappedStartTick = ((sectionOffsetSeconds + startSeconds) * renderTicksPerSecond)
                            .toLong()
                            .coerceAtLeast(0L)
                        val mappedDurationTick = (durationSeconds * renderTicksPerSecond)
                            .toLong()
                            .coerceAtLeast(1L)
                        note.copy(
                            startTick = mappedStartTick,
                            durationTick = mappedDurationTick,
                        )
                    },
                )
            }

            if (sectionLengthTick <= 0L) {
                val barBeats = section.timeSignature.numerator *
                    (4.0 / section.timeSignature.denominator.coerceAtLeast(1))
                sectionLengthTick = (barBeats * project.ppq).toLong().coerceAtLeast(project.ppq.toLong())
            }
            val sectionDuration = sectionLengthTick / sectionTicksPerSecond
            sectionTimeline += RenderSectionTimeline(
                sectionId = section.id,
                startSecond = sectionOffsetSeconds,
                endSecond = sectionOffsetSeconds + sectionDuration,
                bpm = section.bpm.coerceIn(40, 220),
            )
            sectionOffsetSeconds += sectionDuration
        }

        if (renderedTracks.isEmpty()) return null

        return RenderPlan(
            bpm = renderBpm,
            ppq = project.ppq,
            tracks = renderedTracks,
            sectionTimeline = sectionTimeline,
            totalDurationSec = sectionTimeline.lastOrNull()?.endSecond ?: 0.0,
        )
    }

    private fun buildBarDiagnostics(
        events: List<ParsedNoteEvent>,
        timeSignature: TimeSignature,
    ): List<NotationDiagnostic> {
        val barBeats = timeSignature.numerator * (4.0 / timeSignature.denominator.coerceAtLeast(1))
        if (barBeats <= 0.0) return emptyList()

        val diagnostics = mutableListOf<NotationDiagnostic>()
        events.forEach { event ->
            val startBeat = event.startUnit * BASE_UNIT_BEAT
            val endBeat = (event.startUnit + event.durationUnit) * BASE_UNIT_BEAT
            val startBar = floor(startBeat / barBeats)
            val endBar = floor((endBeat - 1e-6) / barBeats)
            val crossingBars = endBar > startBar
            if (crossingBars && abs(endBeat - startBar * barBeats) > 1e-6) {
                diagnostics += NotationDiagnostic(
                    message = "音符跨越小节边界，建议切分或使用 '+' 连音",
                    position = 0,
                    severity = DiagnosticSeverity.WARNING,
                )
            }
        }
        return diagnostics
    }

    private fun resolveBarAnchors(
        noteEvents: List<ParsedNoteEvent>,
        barBeats: Double,
        barCount: Int,
    ): List<Int> {
        val sorted = noteEvents.sortedBy { it.startUnit }
        return (0 until barCount).map { barIndex ->
            val barStartBeat = barIndex * barBeats
            val barEndBeat = barStartBeat + barBeats
            val inBar = sorted.firstOrNull { event ->
                val startBeat = event.startUnit * BASE_UNIT_BEAT
                startBeat >= barStartBeat && startBeat < barEndBeat
            }
            val fallback = sorted.lastOrNull { event ->
                val startBeat = event.startUnit * BASE_UNIT_BEAT
                startBeat < barEndBeat
            }
            (inBar ?: fallback)?.degree?.coerceIn(1, 7) ?: 1
        }
    }

    private fun compileTrackNotes(
        compiler: NotationCompiler,
        track: Track,
        parseResult: NotationParseResult,
        ppq: Int,
        transposeSemitone: Int,
    ): List<Note> {
        val velocity = (track.volume * 127).toInt().coerceIn(24, 127)
        return if (track.type == TrackType.DRUM) {
            compileDrumNotes(
                compiler = compiler,
                parseResult = parseResult,
                velocity = velocity,
                ppq = ppq,
            )
        } else {
            compiler.toNotes(
                events = parseResult.events,
                transposeSemitone = transposeSemitone,
                velocity = velocity,
                dynamicMarks = parseResult.dynamicMarks,
            )
        }
    }

    private fun compileDrumNotes(
        compiler: NotationCompiler,
        parseResult: NotationParseResult,
        velocity: Int,
        ppq: Int,
    ): List<Note> {
        val baseNotes = compiler.toNotes(
            events = parseResult.events,
            transposeSemitone = 0,
            velocity = velocity,
            mergeTies = false,
            dynamicMarks = parseResult.dynamicMarks,
        )
        if (baseNotes.isEmpty()) return emptyList()

        val eventsWithPitch = parseResult.events
            .filter { it.degree != null }
            .sortedBy { it.startUnit }

        if (eventsWithPitch.size == baseNotes.size) {
            return baseNotes.zip(eventsWithPitch).map { (note, event) ->
                note.copy(pitch = drumMidiForEvent(event))
            }
        }

        // Fallback: derive timing directly from parse events when note/event count diverges.
        return eventsWithPitch.map { event ->
            Note(
                pitch = drumMidiForEvent(event),
                startTick = (event.startUnit * BASE_UNIT_BEAT * ppq).roundToLong().coerceAtLeast(0L),
                durationTick = (event.durationUnit * BASE_UNIT_BEAT * ppq).roundToLong().coerceAtLeast(1L),
                velocity = velocity,
                tieGroupId = event.tieGroupId,
            )
        }.sortedBy { it.startTick }
    }

    private fun drumMidiForEvent(event: ParsedNoteEvent): Int {
        val degree = event.degree?.coerceIn(1, 7) ?: return DRUM_DEFAULT_MIDI
        val variation = event.accidentalSemitone + event.octaveShift
        val (low, base, high) = DRUM_MIDI_MAP[degree] ?: return DRUM_DEFAULT_MIDI
        return when {
            variation > 0 -> high
            variation < 0 -> low
            else -> base
        }
    }

    private fun generateTemplateChordPlan(
        templateId: String,
        barCount: Int,
    ): List<GeneratedChord> {
        val roots = when (templateId) {
            "4536251" -> listOf(4, 5, 3, 6, 2, 5, 1)
            "6415" -> listOf(6, 4, 1, 5)
            "1564" -> listOf(1, 5, 6, 4)
            "1625" -> listOf(1, 6, 2, 5)
            "251" -> listOf(2, 5, 1)
            else -> listOf(1, 5, 6, 4)
        }
        return (0 until barCount).map { index ->
            val root = roots[index % roots.size]
            GeneratedChord(
                rootDegree = root,
                quality = qualityForTemplateRoot(root),
            )
        }
    }

    private fun generateStyleChordPlan(
        styleId: String,
        anchors: List<Int>,
    ): List<GeneratedChord> {
        var previous: GeneratedChord? = null
        return anchors.map { anchor ->
            val candidates = when (styleId) {
                SmartChordStyle.BRIGHT.id -> listOf(
                    GeneratedChord(1, GeneratedChordQuality.MAJ),
                    GeneratedChord(4, GeneratedChordQuality.MAJ),
                    GeneratedChord(5, GeneratedChordQuality.DOM7),
                    GeneratedChord(6, GeneratedChordQuality.MIN),
                    GeneratedChord(2, GeneratedChordQuality.MIN),
                )

                SmartChordStyle.DARK.id -> listOf(
                    GeneratedChord(6, GeneratedChordQuality.MIN),
                    GeneratedChord(2, GeneratedChordQuality.MIN),
                    GeneratedChord(3, GeneratedChordQuality.MIN),
                    GeneratedChord(1, GeneratedChordQuality.MAJ),
                    GeneratedChord(4, GeneratedChordQuality.MAJ),
                    GeneratedChord(5, GeneratedChordQuality.DOM7),
                )

                else -> listOf(
                    GeneratedChord(1, GeneratedChordQuality.MAJ),
                    GeneratedChord(6, GeneratedChordQuality.MIN),
                    GeneratedChord(4, GeneratedChordQuality.MAJ),
                    GeneratedChord(5, GeneratedChordQuality.DOM7),
                    GeneratedChord(2, GeneratedChordQuality.MIN),
                    GeneratedChord(3, GeneratedChordQuality.MIN),
                )
            }

            val best = candidates.maxByOrNull { candidate ->
                scoreChordCandidate(
                    candidate = candidate,
                    anchorDegree = anchor,
                    previous = previous,
                    styleId = styleId,
                )
            } ?: candidates.first()
            previous = best
            best
        }
    }

    private fun scoreChordCandidate(
        candidate: GeneratedChord,
        anchorDegree: Int,
        previous: GeneratedChord?,
        styleId: String,
    ): Double {
        var score = 0.0
        val chordDegrees = chordDegreesFor(
            rootDegree = candidate.rootDegree,
            quality = candidate.quality,
        )
        if (anchorDegree in chordDegrees) score += 5.0
        if (candidate.rootDegree == anchorDegree) score += 2.0

        previous?.let { last ->
            val step = (candidate.rootDegree - last.rootDegree + 7) % 7
            if (step == 3) score += 1.2 // circle-like movement
            if (step == 0) score -= 0.2
            if (step == 1 || step == 6) score += 0.25
        }

        when (styleId) {
            SmartChordStyle.BRIGHT.id -> {
                if (candidate.quality == GeneratedChordQuality.MAJ || candidate.quality == GeneratedChordQuality.DOM7) {
                    score += 1.0
                }
            }

            SmartChordStyle.DARK.id -> {
                if (candidate.quality == GeneratedChordQuality.MIN) score += 1.2
                if (candidate.quality == GeneratedChordQuality.DOM7) score -= 0.3
            }
        }

        return score
    }

    private fun qualityForTemplateRoot(rootDegree: Int): GeneratedChordQuality = when (rootDegree) {
        1, 4 -> GeneratedChordQuality.MAJ
        5 -> GeneratedChordQuality.DOM7
        2, 3, 6 -> GeneratedChordQuality.MIN
        else -> GeneratedChordQuality.DIM
    }

    private fun chordDegreesFor(
        rootDegree: Int,
        quality: GeneratedChordQuality,
    ): Set<Int> {
        val relative = when (quality) {
            GeneratedChordQuality.MAJ -> listOf(1, 3, 5)
            GeneratedChordQuality.MIN -> listOf(1, 3, 5)
            GeneratedChordQuality.DOM7 -> listOf(1, 3, 5, 7)
            GeneratedChordQuality.DIM -> listOf(1, 3, 5)
        }
        return relative.map { degree ->
            ((rootDegree - 1 + degree - 1) % 7) + 1
        }.toSet()
    }

    private fun renderChordBarToken(
        rootDegree: Int,
        quality: GeneratedChordQuality,
        totalUnits: Double,
    ): String {
        val notes = chordNoteSpecsFor(rootDegree, quality)
        val parts = decomposeDurationUnits(totalUnits)
        return parts.joinToString(" ") { units ->
            chordTokenWithUnits(notes, units)
        }
    }

    private fun chordNoteSpecsFor(
        rootDegree: Int,
        quality: GeneratedChordQuality,
    ): List<String> {
        val formula = when (quality) {
            GeneratedChordQuality.MAJ -> listOf("1", "3", "5")
            GeneratedChordQuality.MIN -> listOf("1", "b3", "5")
            GeneratedChordQuality.DOM7 -> listOf("1", "3", "5", "b7")
            GeneratedChordQuality.DIM -> listOf("1", "b3", "b5")
        }
        return formula.map { relative ->
            mapRelativeChordNoteWithOctave(rootDegree, relative)
        }
    }

    private fun mapRelativeChordNoteWithOctave(
        rootDegree: Int,
        relative: String,
    ): String {
        val accidental = relative.takeWhile { it == '#' || it == 'b' || it == 'n' }
        val degree = relative.drop(accidental.length).toIntOrNull()?.coerceIn(1, 7) ?: 1
        val absoluteZero = (rootDegree - 1) + (degree - 1)
        val mappedDegree = (absoluteZero % 7) + 1
        val octaveShift = absoluteZero / 7
        val octaveText = if (octaveShift > 0) "^".repeat(octaveShift) else ""
        return "$accidental$mappedDegree$octaveText"
    }

    private fun chordTokenWithUnits(
        notes: List<String>,
        units: Double,
    ): String {
        val normalized = units.coerceAtLeast(0.125)
        val (prefix, suffix) = durationAffixForUnits(normalized)
        val body = "[${notes.joinToString(" ")}]"
        return "${"-".repeat(prefix)}$body${"-".repeat(suffix)}"
    }

    private fun durationAffixForUnits(units: Double): Pair<Int, Int> {
        return if (units >= 1.0) {
            val suffix = log2(units).roundToInt().coerceAtLeast(0)
            0 to suffix
        } else {
            val prefix = log2(1.0 / units).roundToInt().coerceAtLeast(0)
            prefix to 0
        }
    }

    private fun decomposeDurationUnits(totalUnits: Double): List<Double> {
        var remain = totalUnits.coerceAtLeast(0.125)
        val pieces = mutableListOf<Double>()
        val powers = listOf(16.0, 8.0, 4.0, 2.0, 1.0, 0.5, 0.25, 0.125)
        var guard = 0
        while (remain > 1e-6 && guard < 64) {
            guard += 1
            val piece = powers.firstOrNull { it <= remain + 1e-6 } ?: powers.last()
            pieces += piece
            remain -= piece
        }
        return pieces
    }

    private fun log2(value: Double): Double = ln(value) / ln(2.0)

    private fun startPlaybackTicker() {
        playbackTickerJob?.cancel()
        playbackTickerJob = viewModelScope.launch {
            while (uiState.isPlaying) {
                val position = currentPlaybackSecond()
                updatePlaybackCursor(position, followSection = true)
                if (uiState.playbackTotalSec > 0.0 && position >= uiState.playbackTotalSec - 0.01) {
                    break
                }
                delay(33)
            }
        }
    }

    private fun currentPlaybackSecond(): Double {
        if (!uiState.isPlaying) return uiState.playbackCursorSec
        val elapsedSec = (SystemClock.elapsedRealtime() - playbackWallStartMs).coerceAtLeast(0L) / 1000.0
        val total = uiState.playbackTotalSec
        val raw = playbackStartSec + elapsedSec
        return if (total > 0.0) raw.coerceIn(0.0, total) else raw.coerceAtLeast(0.0)
    }

    private fun onPlaybackCompletedNaturally() {
        playbackJob = null
        playbackTickerJob?.cancel()
        playbackTickerJob = null
        uiState = uiState.copy(
            isPlaying = false,
            isPaused = false,
            requestedJianpuPlainModeToken = uiState.requestedJianpuPlainModeToken + 1,
        )
        updatePlaybackCursor(0.0, followSection = true)
    }

    private fun updatePlaybackCursor(
        targetSecond: Double,
        followSection: Boolean,
    ) {
        val timeline = ensurePlaybackTimeline()
        val totalDuration = timeline.lastOrNull()?.endSecond ?: 0.0
        val bounded = if (totalDuration > 0.0) {
            targetSecond.coerceIn(0.0, totalDuration)
        } else {
            0.0
        }
        val section = resolveSectionAtSecond(timeline, bounded)
        if (followSection) {
            val targetSectionId = section?.sectionId
            if (targetSectionId != null && targetSectionId != uiState.project.activeSectionId) {
                switchSectionForPlayback(targetSectionId)
            }
        }
        uiState = uiState.copy(
            playbackCursorSec = bounded,
            playbackTotalSec = totalDuration,
            playbackSectionId = section?.sectionId ?: uiState.project.activeSectionId,
        )
    }

    private fun ensurePlaybackTimeline(): List<RenderSectionTimeline> {
        val existing = uiState.playbackTimeline
        if (existing.isNotEmpty()) return existing
        val rebuilt = buildSectionTimeline(uiState.project)
        uiState = uiState.copy(
            playbackTimeline = rebuilt,
            playbackTotalSec = rebuilt.lastOrNull()?.endSecond ?: 0.0,
        )
        return rebuilt
    }

    private fun buildSectionTimeline(project: Project): List<RenderSectionTimeline> {
        if (project.sections.isEmpty()) return emptyList()
        val timeline = mutableListOf<RenderSectionTimeline>()
        var offsetSec = 0.0
        project.sections.forEach { section ->
            val ticksPerSecond = section.bpm.coerceIn(40, 220) * project.ppq / 60.0
            if (ticksPerSecond <= 0.0) return@forEach
            var sectionLengthTick = 0L
            section.tracks.forEach { track ->
                val parseResult = parseNotationSafely(track.notationBlock.rawText)
                parseResult.events.forEach { event ->
                    val endTick = ((event.startUnit + event.durationUnit) * BASE_UNIT_BEAT * project.ppq).toLong()
                    if (endTick > sectionLengthTick) {
                        sectionLengthTick = endTick
                    }
                }
            }
            if (sectionLengthTick <= 0L) {
                val barBeats = section.timeSignature.numerator *
                    (4.0 / section.timeSignature.denominator.coerceAtLeast(1))
                sectionLengthTick = (barBeats * project.ppq).toLong().coerceAtLeast(project.ppq.toLong())
            }
            val durationSec = sectionLengthTick / ticksPerSecond
            timeline += RenderSectionTimeline(
                sectionId = section.id,
                startSecond = offsetSec,
                endSecond = offsetSec + durationSec,
                bpm = section.bpm.coerceIn(40, 220),
            )
            offsetSec += durationSec
        }
        return timeline
    }

    private fun resolveSectionAtSecond(
        timeline: List<RenderSectionTimeline>,
        second: Double,
    ): RenderSectionTimeline? {
        if (timeline.isEmpty()) return null
        return timeline.firstOrNull { second >= it.startSecond && second < it.endSecond }
            ?: timeline.lastOrNull()
    }

    private fun switchSectionForPlayback(targetSectionId: String) {
        val project = normalizeProjectWithSections(uiState.project)
        val currentId = project.activeSectionId ?: return
        if (currentId == targetSectionId) return

        val currentSection = project.sections.firstOrNull { it.id == currentId } ?: return
        val targetSection = project.sections.firstOrNull { it.id == targetSectionId } ?: return
        val selectedIndex = currentSection.tracks.indexOfFirst { it.id == uiState.selectedTrackId }
        val selectedTrackId = if (selectedIndex >= 0) {
            targetSection.tracks.getOrNull(selectedIndex)?.id
        } else {
            targetSection.tracks.firstOrNull()?.id
        } ?: targetSection.tracks.firstOrNull()?.id

        val switched = projectWithActiveSection(project, targetSection.id)
        applyProject(switched, selectedTrackId, persist = false)
    }

    private fun locateEventSourceRange(
        rawText: String,
        events: List<ParsedNoteEvent>,
        targetEventIndex: Int,
    ): IntRange? {
        if (targetEventIndex !in events.indices) return null
        var searchCursor = 0
        events.forEachIndexed { index, event ->
            val source = event.source
            if (source.isBlank()) return@forEachIndexed
            var found = rawText.indexOf(source, startIndex = searchCursor)
            if (found < 0) {
                found = rawText.indexOf(source)
            }
            if (found < 0) return@forEachIndexed
            val range = found..(found + source.length - 1)
            if (index == targetEventIndex) {
                return range
            }
            searchCursor = range.last + 1
        }
        return null
    }

    private fun parseAtomicPitchToken(token: String): AtomicPitchToken? {
        val match = ATOMIC_PITCH_TOKEN.matchEntire(token.trim()) ?: return null
        val leftDash = match.groupValues[1]
        val accidentalRaw = match.groupValues[2]
        val degree = match.groupValues[3].toIntOrNull() ?: return null
        val octaveRaw = match.groupValues[4]
        val rightDash = match.groupValues[5]
        val accidental = when (accidentalRaw) {
            "#" -> 1
            "b" -> -1
            else -> 0
        }
        val octaveShift = octaveRaw.count { it == '^' } - octaveRaw.count { it == '_' }
        return AtomicPitchToken(
            leftDash = leftDash,
            accidentalSemitone = accidental,
            degree = degree,
            octaveShift = octaveShift,
            rightDash = rightDash,
        )
    }

    private fun transposeAtomicPitchToken(
        token: String,
        semitoneDelta: Int,
    ): String? {
        val parsed = parseAtomicPitchToken(token) ?: return null
        if (parsed.degree == 0) return token
        val midi = PitchMapper.toMidiPitch(
            degree = parsed.degree,
            accidentalSemitone = parsed.accidentalSemitone,
            octaveShift = parsed.octaveShift,
            transposeSemitone = 0,
        )
        val nextMidi = (midi + semitoneDelta).coerceIn(0, 127)
        val components = midiToJianpuComponents(nextMidi)
        return buildString {
            append(parsed.leftDash)
            append(
                when (components.accidentalSemitone) {
                    1 -> "#"
                    -1 -> "b"
                    else -> ""
                },
            )
            append(components.degree)
            repeat(components.octaveShift.coerceAtLeast(0)) { append('^') }
            repeat((-components.octaveShift).coerceAtLeast(0)) { append('_') }
            append(parsed.rightDash)
        }
    }

    private fun midiToJianpuComponents(midi: Int): JianpuPitchComponents {
        val relative = midi - 60
        val octaveShift = Math.floorDiv(relative, 12)
        val pitchClass = ((relative % 12) + 12) % 12
        val (degree, accidental) = when (pitchClass) {
            0 -> 1 to 0
            1 -> 1 to 1
            2 -> 2 to 0
            3 -> 2 to 1
            4 -> 3 to 0
            5 -> 4 to 0
            6 -> 4 to 1
            7 -> 5 to 0
            8 -> 5 to 1
            9 -> 6 to 0
            10 -> 6 to 1
            else -> 7 to 0
        }
        return JianpuPitchComponents(
            degree = degree,
            accidentalSemitone = accidental,
            octaveShift = octaveShift,
        )
    }

    private fun previewTokenPitch(
        track: Track,
        token: String,
    ) {
        if (uiState.isPlaying) return
        val parsed = parseAtomicPitchToken(token) ?: return
        if (parsed.degree == 0) return
        val section = uiState.project.activeSectionId
            ?.let { sectionId -> uiState.project.sections.firstOrNull { it.id == sectionId } }
            ?: return
        val midi = if (track.type == TrackType.DRUM) {
            drumMidiForEvent(
                ParsedNoteEvent(
                    startUnit = 0.0,
                    durationUnit = 1.0,
                    degree = parsed.degree,
                    accidentalSemitone = parsed.accidentalSemitone,
                    octaveShift = parsed.octaveShift,
                    tieGroupId = null,
                    source = token,
                ),
            )
        } else {
            val transpose = section.displayTransposeSemitone + track.relativeTransposeSemitone
            PitchMapper.toMidiPitch(
                degree = parsed.degree,
                accidentalSemitone = parsed.accidentalSemitone,
                octaveShift = parsed.octaveShift,
                transposeSemitone = transpose,
            )
        }
        viewModelScope.launch(Dispatchers.Default) {
            runCatching {
                audioEngine.previewNote(
                    track = track,
                    midiPitch = midi,
                    velocity = (track.volume * 127).toInt().coerceIn(24, 127),
                )
            }
        }
    }

    private fun schedulePersist() {
        persistJob?.cancel()
        persistJob = viewModelScope.launch {
            delay(350)
            runCatching {
                repository.save(
                    EditorSnapshot(
                        project = uiState.project,
                        selectedTrackId = uiState.selectedTrackId,
                    ),
                )
            }
        }
    }

    private fun postStatus(message: String) {
        viewModelScope.launch {
            uiState = uiState.copy(statusMessage = message)
        }
    }

    private fun setSavedProjects(
        list: List<SavedProjectSummary>,
        currentProjectId: String = uiState.project.id,
    ) {
        uiState = uiState.copy(
            savedProjects = list,
            isCurrentProjectSaved = list.any { it.id == currentProjectId },
        )
    }

    private fun shareUri(uri: android.net.Uri, mimeType: String) {
        viewModelScope.launch {
            val app = getApplication<Application>()
            withContext(Dispatchers.Main) {
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = mimeType
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                val chooser = Intent.createChooser(sendIntent, "分享音频").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                app.startActivity(chooser)
            }
        }
    }

    private fun appendNotationToTrack(
        trackId: String,
        notationText: String,
    ) {
        val normalized = notationText.trim()
        if (normalized.isBlank()) return
        updateActiveTracks(trackId) { tracks ->
            tracks.map { track ->
                if (track.id != trackId) {
                    track
                } else {
                    val existing = track.notationBlock.rawText.trim()
                    val merged = if (existing.isBlank()) {
                        normalized
                    } else {
                        "$existing $normalized".replace(Regex("\\s+"), " ").trim()
                    }
                    track.copy(
                        notationBlock = track.notationBlock.copy(rawText = merged),
                    )
                }
            }
        }
    }

    private fun parseNotationSafely(rawText: String): NotationParseResult {
        return runCatching { parser.parse(rawText) }
            .getOrElse { error ->
                NotationParseResult(
                    events = emptyList(),
                    dynamicMarks = emptyList(),
                    diagnostics = listOf(
                        NotationDiagnostic(
                            message = "语法不对劲：${error.message ?: "输入不完整"}",
                            position = 0,
                            severity = DiagnosticSeverity.ERROR,
                        ),
                    ),
                )
            }
    }

    override fun onCleared() {
        stopPlayback()
        hummingRecorder.requestStop()
        hummingJob?.cancel()
        super.onCleared()
    }

    companion object {
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer {
                EditorViewModel(this[ViewModelProvider.AndroidViewModelFactory.APPLICATION_KEY] as Application)
            }
        }

        private const val BASE_UNIT_BEAT = 0.5
        private const val TRACK_TRANSPOSE_MIN = -36
        private const val TRACK_TRANSPOSE_MAX = 36
        private const val HUMMING_MAX_SECONDS = 15
        private val ATOMIC_PITCH_TOKEN = Regex("""^(-*)([#bn]?)([0-7])([_^]*)(-*)$""")
        private const val DRUM_DEFAULT_MIDI = 36
        private val DRUM_MIDI_MAP = mapOf(
            1 to DrumMidiTriple(low = 35, base = 36, high = 41), // kick/floor
            2 to DrumMidiTriple(low = 37, base = 38, high = 40), // side stick/snare/e-snare
            3 to DrumMidiTriple(low = 44, base = 42, high = 46), // hihat pedal/closed/open
            4 to DrumMidiTriple(low = 42, base = 46, high = 55), // closed/open/splash
            5 to DrumMidiTriple(low = 37, base = 39, high = 57), // side stick/clap/crash2
            6 to DrumMidiTriple(low = 43, base = 45, high = 47), // high floor/low-mid tom
            7 to DrumMidiTriple(low = 49, base = 51, high = 57), // crash/ride/crash2
        )
    }
}

private data class DrumMidiTriple(
    val low: Int,
    val base: Int,
    val high: Int,
)

data class EditorUiState(
    val isLoading: Boolean = true,
    val project: Project = ProjectFactory.createDefaultProject(),
    val selectedTrackId: String? = null,
    val activeView: EditorViewMode = EditorViewMode.JIANPU,
    val isPlaying: Boolean = false,
    val isPaused: Boolean = false,
    val playbackCursorSec: Double = 0.0,
    val playbackTotalSec: Double = 0.0,
    val playbackSectionId: String? = null,
    val playbackTimeline: List<RenderSectionTimeline> = emptyList(),
    val requestedJianpuPlainModeToken: Int = 0,
    val isCurrentProjectSaved: Boolean = false,
    val savedProjects: List<SavedProjectSummary> = emptyList(),
    val trackAnalysis: Map<String, TrackAnalysis> = emptyMap(),
    val isHummingRecording: Boolean = false,
    val isHummingProcessing: Boolean = false,
    val hummingElapsedSec: Int = 0,
    val hummingMaxSec: Int = 15,
    val statusMessage: String? = null,
)

enum class SmartChordMode {
    TEMPLATE,
    STYLE,
}

enum class SmartChordStyle(val id: String, val label: String) {
    BRIGHT("bright", "明亮"),
    BALANCED("balanced", "均衡"),
    DARK("dark", "阴郁"),
}

data class SmartChordTemplate(
    val id: String,
    val label: String,
)

val SMART_CHORD_TEMPLATES = listOf(
    SmartChordTemplate(id = "1564", label = "常见 1564"),
    SmartChordTemplate(id = "4536251", label = "流行 4536251"),
    SmartChordTemplate(id = "6415", label = "抒情 6415"),
    SmartChordTemplate(id = "1625", label = "经典 1625"),
    SmartChordTemplate(id = "251", label = "终止 251"),
)

private enum class GeneratedChordQuality {
    MAJ,
    MIN,
    DOM7,
    DIM,
}

private data class GeneratedChord(
    val rootDegree: Int,
    val quality: GeneratedChordQuality,
)

data class TrackAnalysis(
    val events: List<ParsedNoteEvent>,
    val diagnostics: List<NotationDiagnostic>,
    val notes: List<com.vibemusic.core.model.Note>,
)

private data class AtomicPitchToken(
    val leftDash: String,
    val accidentalSemitone: Int,
    val degree: Int,
    val octaveShift: Int,
    val rightDash: String,
)

private data class JianpuPitchComponents(
    val degree: Int,
    val accidentalSemitone: Int,
    val octaveShift: Int,
)

enum class EditorViewMode {
    JIANPU,
    PIANO_ROLL,
    STAFF,
}

private data class AnalyzedProject(
    val project: Project,
    val analysis: Map<String, TrackAnalysis>,
)
