package com.vibemusic.offline.b001

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.vibemusic.core.model.DiagnosticSeverity
import com.vibemusic.core.model.InstrumentEngine
import com.vibemusic.core.model.KeySignature
import com.vibemusic.core.model.Note
import com.vibemusic.core.model.TimeSignature
import com.vibemusic.core.model.Track
import com.vibemusic.core.model.TrackType
import com.vibemusic.core.notation.PitchMapper
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max

private val vibeRoundedFontFamily = FontFamily(Font(R.font.jf_open_huninn))

private val vibeTypography = Typography().let { base ->
    base.copy(
        displayLarge = base.displayLarge.copy(fontFamily = vibeRoundedFontFamily),
        displayMedium = base.displayMedium.copy(fontFamily = vibeRoundedFontFamily),
        displaySmall = base.displaySmall.copy(fontFamily = vibeRoundedFontFamily),
        headlineLarge = base.headlineLarge.copy(fontFamily = vibeRoundedFontFamily),
        headlineMedium = base.headlineMedium.copy(fontFamily = vibeRoundedFontFamily),
        headlineSmall = base.headlineSmall.copy(fontFamily = vibeRoundedFontFamily),
        titleLarge = base.titleLarge.copy(fontFamily = vibeRoundedFontFamily),
        titleMedium = base.titleMedium.copy(fontFamily = vibeRoundedFontFamily),
        titleSmall = base.titleSmall.copy(fontFamily = vibeRoundedFontFamily),
        bodyLarge = base.bodyLarge.copy(fontFamily = vibeRoundedFontFamily),
        bodyMedium = base.bodyMedium.copy(fontFamily = vibeRoundedFontFamily),
        bodySmall = base.bodySmall.copy(fontFamily = vibeRoundedFontFamily),
        labelLarge = base.labelLarge.copy(fontFamily = vibeRoundedFontFamily),
        labelMedium = base.labelMedium.copy(fontFamily = vibeRoundedFontFamily),
        labelSmall = base.labelSmall.copy(fontFamily = vibeRoundedFontFamily),
    )
}

private object VibePalette {
    val backgroundTop = Color(0xFFFFFBF5)
    val backgroundMid = Color(0xFFFDF2E7)
    val backgroundBottom = Color(0xFFF7E8D7)
    val card = Color(0xFFFFF9F0)
    val cardAlt = Color(0xFFFFF3E3)
    val cardSelected = Color(0xFFF3D9C6)
    val borderSoft = Color(0xFFE7CDB8)
    val textPrimary = Color(0xFF5C4735)
    val textSecondary = Color(0xFF8C725A)
    val accent = Color(0xFFCD866F)
    val accentStrong = Color(0xFFB8654F)
    val chip = Color(0xFFF0D8C2)
    val chipSelected = Color(0xFFE6B59E)
    val chipDanger = Color(0xFFE5B1A9)
    val success = Color(0xFF4FA67B)
    val warning = Color(0xFFB28B46)
    val error = Color(0xFFC86B60)
    val info = Color(0xFF7A8EC9)
}

@Composable
fun VibeMusicApp(viewModel: EditorViewModel) {
    val state = viewModel.uiState
    val snackbarHostState = remember { SnackbarHostState() }
    val context = LocalContext.current
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            viewModel.startHummingInput()
        } else {
            viewModel.onMicrophonePermissionDenied()
        }
    }

    LaunchedEffect(state.statusMessage) {
        val message = state.statusMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(message)
        viewModel.consumeStatus()
    }

    val backgroundBrush = Brush.verticalGradient(
        colors = listOf(
            VibePalette.backgroundTop,
            VibePalette.backgroundMid,
            VibePalette.backgroundBottom,
        ),
    )

    MaterialTheme(typography = vibeTypography) {
        Scaffold(
            snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
            containerColor = Color.Transparent,
        ) { paddingValues ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(backgroundBrush)
                    .padding(paddingValues)
                    .padding(start = 12.dp, top = 14.dp, end = 12.dp, bottom = 8.dp),
            ) {
                if (state.isLoading) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize(),
                        contentPadding = PaddingValues(top = 6.dp, bottom = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item {
                            TopControlCard(
                                state = state,
                                onPlay = viewModel::playPlayback,
                                onPause = viewModel::pausePlayback,
                                onStop = viewModel::stopPlayback,
                                onBpmChange = viewModel::updateBpm,
                                onChangeTimeSignature = viewModel::updateTimeSignature,
                                onChangeKey = viewModel::updateKeySignature,
                                onNewDraft = viewModel::createNewDraft,
                                onSaveProject = viewModel::saveProject,
                                onSaveAsProject = viewModel::saveProjectAs,
                                onRenameProject = viewModel::renameProject,
                                onLoadProject = viewModel::loadSavedProject,
                                onDeleteSavedProject = viewModel::deleteSavedProject,
                                onExportWav = viewModel::exportWav,
                                onShareWav = viewModel::shareWav,
                                onSelectSection = viewModel::selectSection,
                                onAddSection = viewModel::addSectionAfterCurrent,
                                onDeleteSection = viewModel::deleteCurrentSection,
                            )
                        }
                        item {
                            EditorViews(
                                state = state,
                                currentTrack = viewModel.currentTrack(),
                                currentAnalysis = viewModel.currentAnalysis(),
                                onViewChange = viewModel::setActiveView,
                                onSelectTrack = viewModel::selectTrack,
                                onNotationChange = viewModel::updateNotationText,
                                onGenerateSmartChords = viewModel::generateSmartChordsForTrack,
                                onSetPlaybackFromEvent = viewModel::setPlaybackFromCurrentEvent,
                                onAuditionEvent = viewModel::auditionCurrentEvent,
                                onAdjustEventPitch = viewModel::adjustCurrentEventPitch,
                                onStartHummingInput = {
                                    val granted = ContextCompat.checkSelfPermission(
                                        context,
                                        Manifest.permission.RECORD_AUDIO,
                                    ) == PackageManager.PERMISSION_GRANTED
                                    if (granted) {
                                        viewModel.startHummingInput()
                                    } else {
                                        permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                },
                                onStopHummingInput = viewModel::stopHummingInput,
                            )
                        }
                        item {
                            TrackDock(
                                state = state,
                                onSelect = viewModel::selectTrack,
                                onToggleMute = viewModel::toggleMute,
                                onToggleSolo = viewModel::toggleSolo,
                                onSetInstrument = viewModel::setTrackInstrument,
                                onSetInstrumentEngine = viewModel::setTrackInstrumentEngine,
                                onRemoveTrack = viewModel::removeTrack,
                                onVolumeChange = viewModel::setTrackVolume,
                                onTransposeChange = viewModel::setTrackRelativeTranspose,
                                onHumanizeToggle = viewModel::setTrackHumanizeEnabled,
                                onHumanizeAmountChange = viewModel::setTrackHumanizeAmount,
                                onAddTrack = viewModel::addTrack,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TopControlCard(
    state: EditorUiState,
    onPlay: () -> Unit,
    onPause: () -> Unit,
    onStop: () -> Unit,
    onBpmChange: (Int) -> Unit,
    onChangeTimeSignature: (Int, Int) -> Unit,
    onChangeKey: (KeySignature) -> Unit,
    onNewDraft: () -> Unit,
    onSaveProject: () -> Unit,
    onSaveAsProject: (String) -> Unit,
    onRenameProject: (String) -> Unit,
    onLoadProject: (String) -> Unit,
    onDeleteSavedProject: (String) -> Unit,
    onExportWav: () -> Unit,
    onShareWav: () -> Unit,
    onSelectSection: (String) -> Unit,
    onAddSection: () -> Unit,
    onDeleteSection: () -> Unit,
) {
    var showSaveAs by rememberSaveable { mutableStateOf(false) }
    var showRename by rememberSaveable { mutableStateOf(false) }
    var showProjectFiles by rememberSaveable { mutableStateOf(false) }
    var showFileMenu by rememberSaveable { mutableStateOf(false) }
    var renameText by rememberSaveable(state.project.id, state.project.name) { mutableStateOf(state.project.name) }
    var saveAsText by rememberSaveable(state.project.id, state.project.name) { mutableStateOf(state.project.name) }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = VibePalette.card),
        elevation = CardDefaults.cardElevation(defaultElevation = 10.dp),
        shape = RoundedCornerShape(16.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "VibeMusic",
                color = VibePalette.accentStrong,
                style = MaterialTheme.typography.headlineMedium.copy(
                    fontStyle = FontStyle.Italic,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 1.2.sp,
                    shadow = Shadow(
                        color = Color(0x44FFFFFF),
                        offset = Offset(0f, 2f),
                        blurRadius = 4f,
                    ),
                ),
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box {
                    Button(
                        onClick = { showFileMenu = true },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = VibePalette.chipSelected,
                            contentColor = VibePalette.textPrimary,
                        ),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    ) {
                        Text("文件")
                    }
                    DropdownMenu(
                        expanded = showFileMenu,
                        onDismissRequest = { showFileMenu = false },
                    ) {
                        DropdownMenuItem(
                            text = { Text("新建") },
                            onClick = {
                                showFileMenu = false
                                onNewDraft()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("保存") },
                            onClick = {
                                showFileMenu = false
                                onSaveProject()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("另存为") },
                            onClick = {
                                showFileMenu = false
                                showSaveAs = true
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("打开") },
                            onClick = {
                                showFileMenu = false
                                showProjectFiles = true
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("导出 WAV") },
                            onClick = {
                                showFileMenu = false
                                onExportWav()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("分享 WAV") },
                            onClick = {
                                showFileMenu = false
                                onShareWav()
                            },
                        )
                    }
                }

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { showRename = true },
                ) {
                    Text(
                        text = state.project.name,
                        color = VibePalette.textPrimary,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "v${state.project.saveVersion} · ${if (state.isCurrentProjectSaved) "已保存" else "草稿中"}",
                        color = VibePalette.textSecondary,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Button(
                        onClick = {
                            if (state.isPlaying) onPause() else onPlay()
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (state.isPlaying) VibePalette.warning else VibePalette.accent,
                            contentColor = Color.White,
                        ),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(if (state.isPlaying) "暂停" else "播放")
                    }
                    Button(
                        onClick = onStop,
                        enabled = state.isPlaying || state.isPaused || state.playbackCursorSec > 0.01,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = VibePalette.error,
                            contentColor = Color.White,
                            disabledContainerColor = VibePalette.chipDanger,
                            disabledContentColor = VibePalette.textSecondary,
                        ),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text("停止")
                    }
                }
            }

            Text(
                text = "VibeMusic ${BuildConfig.VERSION_NAME}",
                color = VibePalette.textSecondary,
                style = MaterialTheme.typography.labelMedium,
            )

            val playbackProgress = if (state.playbackTotalSec <= 0.0) {
                0f
            } else {
                (state.playbackCursorSec / state.playbackTotalSec).toFloat().coerceIn(0f, 1f)
            }
            LinearProgressIndicator(
                progress = { playbackProgress },
                modifier = Modifier.fillMaxWidth(),
                color = VibePalette.accent,
                trackColor = VibePalette.cardAlt,
            )
            Text(
                text = "播放进度 ${(playbackProgress * 100).toInt()}% · ${if (state.isPlaying) "播放中" else if (state.isPaused) "已暂停" else "已停止"}",
                color = VibePalette.textSecondary,
                style = MaterialTheme.typography.labelSmall,
            )

            val sectionScroll = rememberScrollState()
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "片段",
                    color = VibePalette.textPrimary,
                    style = MaterialTheme.typography.labelMedium,
                )
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .horizontalScroll(sectionScroll),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.project.sections.forEach { section ->
                        val selected = section.id == state.project.activeSectionId
                        AssistChip(
                            onClick = { onSelectSection(section.id) },
                            label = { Text(section.name) },
                            colors = AssistChipDefaults.assistChipColors(
                                containerColor = if (selected) VibePalette.chipSelected else VibePalette.chip,
                                labelColor = VibePalette.textPrimary,
                            ),
                        )
                    }
                }
                AssistChip(
                    onClick = onDeleteSection,
                    enabled = state.project.sections.size > 1,
                    label = { Text("-片段") },
                    colors = AssistChipDefaults.assistChipColors(
                        containerColor = VibePalette.chipDanger,
                        labelColor = VibePalette.textPrimary,
                    ),
                )
                AssistChip(
                    onClick = onAddSection,
                    label = { Text("+片段") },
                    colors = assistChipColors(),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "BPM ${state.project.bpm}",
                    color = VibePalette.textPrimary,
                    modifier = Modifier.width(76.dp),
                )
                Slider(
                    value = state.project.bpm.toFloat(),
                    onValueChange = { onBpmChange(it.toInt()) },
                    valueRange = 40f..220f,
                    modifier = Modifier.weight(1f),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                KeySignatureSelector(
                    selected = state.project.keySignature,
                    onSelect = onChangeKey,
                )
                TimeSignatureSelector(
                    numerator = state.project.timeSignature.numerator,
                    denominator = state.project.timeSignature.denominator,
                    onSelect = onChangeTimeSignature,
                )
            }

            Text(
                text = "音高映射：${state.project.keySignature.displayName} 调",
                color = VibePalette.textPrimary,
                style = MaterialTheme.typography.labelMedium,
            )

            Text(
                text = "拍号设置：${state.project.timeSignature.numerator}/${state.project.timeSignature.denominator}",
                color = VibePalette.textSecondary,
                style = MaterialTheme.typography.labelSmall,
            )

            Text(
                text = "片段 ${state.project.sections.size} · 音轨 ${state.project.tracks.size} · 拍号 ${state.project.timeSignature.numerator}/${state.project.timeSignature.denominator}",
                color = VibePalette.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.labelSmall,
            )
        }
    }

    if (showSaveAs) {
        AlertDialog(
            onDismissRequest = { showSaveAs = false },
            title = { Text("另存为") },
            text = {
                OutlinedTextField(
                    value = saveAsText,
                    onValueChange = { saveAsText = it },
                    singleLine = true,
                    label = { Text("工程名称") },
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onSaveAsProject(saveAsText)
                        showSaveAs = false
                    },
                ) { Text("保存") }
            },
            dismissButton = {
                TextButton(onClick = { showSaveAs = false }) { Text("取消") }
            },
        )
    }

    if (showRename) {
        AlertDialog(
            onDismissRequest = { showRename = false },
            title = { Text("重命名当前工程") },
            text = {
                OutlinedTextField(
                    value = renameText,
                    onValueChange = { renameText = it },
                    singleLine = true,
                    label = { Text("工程名称") },
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onRenameProject(renameText)
                        showRename = false
                    },
                ) { Text("确定") }
            },
            dismissButton = {
                TextButton(onClick = { showRename = false }) { Text("取消") }
            },
        )
    }

    if (showProjectFiles) {
        ProjectFilesDialog(
            state = state,
            onDismiss = { showProjectFiles = false },
            onLoadProject = {
                onLoadProject(it)
                showProjectFiles = false
            },
            onDeleteSavedProject = onDeleteSavedProject,
        )
    }
}

@Composable
private fun ProjectFilesDialog(
    state: EditorUiState,
    onDismiss: () -> Unit,
    onLoadProject: (String) -> Unit,
    onDeleteSavedProject: (String) -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("已保存工程") },
        text = {
            val projects = state.savedProjects
            if (projects.isEmpty()) {
                Text("还没有保存过工程。")
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 120.dp, max = 420.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(vertical = 4.dp),
                ) {
                    items(
                        items = projects,
                        key = { it.id },
                    ) { item ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "${item.name}  v${item.saveVersion}",
                                color = VibePalette.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(end = 8.dp),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                AssistChip(
                                    onClick = { onLoadProject(item.id) },
                                    label = { Text("打开") },
                                    colors = assistChipColors(),
                                )
                                AssistChip(
                                    onClick = { onDeleteSavedProject(item.id) },
                                    label = { Text("删除") },
                                    colors = AssistChipDefaults.assistChipColors(
                                        containerColor = VibePalette.chipDanger,
                                        labelColor = VibePalette.textPrimary,
                                    ),
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("关闭") }
        },
    )
}

@Composable
private fun KeySignatureSelector(
    selected: KeySignature,
    onSelect: (KeySignature) -> Unit,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    Box {
        Button(
            onClick = { expanded = true },
            colors = ButtonDefaults.buttonColors(
                containerColor = VibePalette.chipSelected,
                contentColor = VibePalette.textPrimary,
            ),
        ) {
            Text("调号 ${selected.displayName}")
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            modifier = Modifier.wrapContentWidth(),
        ) {
            KeySignature.entries.forEach { key ->
                DropdownMenuItem(
                    text = { Text(key.displayName) },
                    onClick = {
                        onSelect(key)
                        expanded = false
                    },
                )
            }
        }
    }
}

@Composable
private fun TimeSignatureSelector(
    numerator: Int,
    denominator: Int,
    onSelect: (Int, Int) -> Unit,
) {
    var numeratorExpanded by rememberSaveable { mutableStateOf(false) }
    var denominatorExpanded by rememberSaveable { mutableStateOf(false) }

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            text = "拍号",
            color = VibePalette.textPrimary,
            style = MaterialTheme.typography.labelMedium,
        )

        Box {
            AssistChip(
                onClick = { numeratorExpanded = true },
                label = { Text("$numerator") },
                colors = assistChipColors(),
            )
            DropdownMenu(
                expanded = numeratorExpanded,
                onDismissRequest = { numeratorExpanded = false },
            ) {
                (1..12).forEach { value ->
                    DropdownMenuItem(
                        text = { Text("$value") },
                        onClick = {
                            onSelect(value, denominator)
                            numeratorExpanded = false
                        },
                    )
                }
            }
        }

        Text("/", color = VibePalette.textPrimary)

        Box {
            AssistChip(
                onClick = { denominatorExpanded = true },
                label = { Text("$denominator") },
                colors = assistChipColors(),
            )
            DropdownMenu(
                expanded = denominatorExpanded,
                onDismissRequest = { denominatorExpanded = false },
            ) {
                listOf(2, 4, 8, 16).forEach { value ->
                    DropdownMenuItem(
                        text = { Text("$value") },
                        onClick = {
                            onSelect(numerator, value)
                            denominatorExpanded = false
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun EditorViews(
    state: EditorUiState,
    currentTrack: Track?,
    currentAnalysis: TrackAnalysis?,
    onViewChange: (EditorViewMode) -> Unit,
    onSelectTrack: (String) -> Unit,
    onNotationChange: (String) -> Unit,
    onGenerateSmartChords: (String, SmartChordMode, String) -> Unit,
    onSetPlaybackFromEvent: (Int) -> Unit,
    onAuditionEvent: (Int) -> Unit,
    onAdjustEventPitch: (Int, Int) -> Unit,
    onStartHummingInput: () -> Unit,
    onStopHummingInput: () -> Unit,
) {
    val playbackInfo = activeSectionPlaybackInfo(state)
    val viewCardModifier = if (state.activeView == EditorViewMode.JIANPU) {
        Modifier
            .fillMaxWidth()
            .heightIn(min = 500.dp)
            .wrapContentHeight()
    } else {
        Modifier
            .fillMaxWidth()
            .height(430.dp)
    }

    Card(
        modifier = viewCardModifier,
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = VibePalette.card),
        elevation = CardDefaults.cardElevation(defaultElevation = 8.dp),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            TrackQuickSelector(
                tracks = state.project.tracks,
                selectedTrackId = state.selectedTrackId,
                onSelectTrack = onSelectTrack,
            )
            TabRow(
                selectedTabIndex = state.activeView.ordinal,
                containerColor = VibePalette.cardAlt,
                contentColor = VibePalette.textPrimary,
            ) {
                Tab(
                    selected = state.activeView == EditorViewMode.JIANPU,
                    onClick = { onViewChange(EditorViewMode.JIANPU) },
                    text = { Text("简谱") },
                )
                Tab(
                    selected = state.activeView == EditorViewMode.PIANO_ROLL,
                    onClick = { onViewChange(EditorViewMode.PIANO_ROLL) },
                    text = { Text("卷帘") },
                )
                Tab(
                    selected = state.activeView == EditorViewMode.STAFF,
                    onClick = { onViewChange(EditorViewMode.STAFF) },
                    text = { Text("五线谱") },
                )
            }

            when (state.activeView) {
                EditorViewMode.JIANPU -> JianpuEditor(
                    track = currentTrack,
                    analysis = currentAnalysis,
                    onNotationChange = onNotationChange,
                    onGenerateSmartChords = onGenerateSmartChords,
                    playbackUnit = playbackInfo?.localUnit,
                    resetBubbleToken = state.requestedJianpuPlainModeToken,
                    onSetPlaybackFromEvent = onSetPlaybackFromEvent,
                    onAuditionEvent = onAuditionEvent,
                    onAdjustEventPitch = onAdjustEventPitch,
                    isHummingRecording = state.isHummingRecording,
                    isHummingProcessing = state.isHummingProcessing,
                    hummingElapsedSec = state.hummingElapsedSec,
                    hummingMaxSec = state.hummingMaxSec,
                    onStartHummingInput = onStartHummingInput,
                    onStopHummingInput = onStopHummingInput,
                )

                EditorViewMode.PIANO_ROLL -> PianoRollPreview(
                    tracks = state.project.tracks,
                    analysis = state.trackAnalysis,
                    playheadBeat = playbackInfo?.localBeat,
                )

                EditorViewMode.STAFF -> StaffPreview(
                    tracks = state.project.tracks,
                    analysis = state.trackAnalysis,
                    timeSignature = state.project.timeSignature,
                    keySignature = state.project.keySignature,
                    playheadBeat = playbackInfo?.localBeat,
                )
            }
        }
    }
}

@Composable
private fun TrackQuickSelector(
    tracks: List<Track>,
    selectedTrackId: String?,
    onSelectTrack: (String) -> Unit,
) {
    if (tracks.isEmpty()) return
    LazyRow(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items(tracks, key = { it.id }) { track ->
            val selected = track.id == selectedTrackId
            AssistChip(
                onClick = { onSelectTrack(track.id) },
                label = { Text("${track.name} (${trackTypeShortLabel(track.type)})") },
                colors = AssistChipDefaults.assistChipColors(
                    containerColor = if (selected) VibePalette.chipSelected else VibePalette.chip,
                    labelColor = VibePalette.textPrimary,
                ),
            )
        }
    }
}

@Composable
private fun JianpuEditor(
    track: Track?,
    analysis: TrackAnalysis?,
    onNotationChange: (String) -> Unit,
    onGenerateSmartChords: (String, SmartChordMode, String) -> Unit,
    playbackUnit: Double?,
    resetBubbleToken: Int,
    onSetPlaybackFromEvent: (Int) -> Unit,
    onAuditionEvent: (Int) -> Unit,
    onAdjustEventPitch: (Int, Int) -> Unit,
    isHummingRecording: Boolean,
    isHummingProcessing: Boolean,
    hummingElapsedSec: Int,
    hummingMaxSec: Int,
    onStartHummingInput: () -> Unit,
    onStopHummingInput: () -> Unit,
) {
    if (track == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("暂无音轨", color = VibePalette.textSecondary)
        }
        return
    }

    var textFieldValue by rememberSaveable(
        track.id,
        stateSaver = TextFieldValue.Saver,
    ) {
        mutableStateOf(TextFieldValue(track.notationBlock.rawText, TextRange(track.notationBlock.rawText.length)))
    }
    var selectedRoot by rememberSaveable(track.id) { mutableStateOf(1) }
    var showNotationHelp by rememberSaveable { mutableStateOf(false) }
    var showSmartChordDialog by rememberSaveable(track.id) { mutableStateOf(false) }
    var bubbleMode by rememberSaveable(track.id) { mutableStateOf(false) }
    var bubbleActionEventIndex by rememberSaveable(track.id) { mutableStateOf<Int?>(null) }

    LaunchedEffect(track.id, track.notationBlock.rawText) {
        if (track.notationBlock.rawText != textFieldValue.text) {
            val cursor = textFieldValue.selection.start.coerceIn(0, track.notationBlock.rawText.length)
            textFieldValue = TextFieldValue(track.notationBlock.rawText, TextRange(cursor))
        }
    }
    LaunchedEffect(resetBubbleToken) {
        bubbleMode = false
        bubbleActionEventIndex = null
    }

    val chords = remember(selectedRoot) {
        chordTemplatesForRoot(selectedRoot)
    }
    val drumPatterns = remember {
        drumPatternTemplates()
    }
    val drumHitTokens = remember {
        listOf(
            QuickDrumToken("咚", "1"),
            QuickDrumToken("次", "2"),
            QuickDrumToken("嚓", "3"),
            QuickDrumToken("开嚓", "4"),
            QuickDrumToken("拍手", "5"),
            QuickDrumToken("通鼓", "6"),
            QuickDrumToken("镲片", "7"),
        )
    }
    val dynamicTokens = remember {
        listOf("ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "<<", ">>", "!<", "!>")
    }
    val bubbleItems = analysis?.events.orEmpty().mapIndexed { index, event ->
        JianpuBubbleItem(
            eventIndex = index,
            label = if (track.type == TrackType.DRUM) {
                drumEventLabel(event)
            } else {
                event.source.ifBlank { eventToLabel(event) }
            },
            editable = track.type != TrackType.DRUM && isEditableJianpuAtomicToken(event.source) && event.degree != null,
            event = event,
        )
    }
    val activeBubbleIndices = if (playbackUnit == null) {
        emptySet()
    } else {
        bubbleItems
            .filter {
                playbackUnit >= it.event.startUnit &&
                    playbackUnit < it.event.startUnit + it.event.durationUnit
            }
            .map { it.eventIndex }
            .toSet()
    }
    val selectedBubble = bubbleActionEventIndex?.let { index ->
        bubbleItems.firstOrNull { it.eventIndex == index }
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(12.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 42.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = "简谱编辑",
                        color = VibePalette.textPrimary,
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        text = "当前音轨：${track.name}",
                        color = VibePalette.textSecondary,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
                AssistChip(
                    onClick = { showNotationHelp = true },
                    label = { Text("？ 规则") },
                    colors = assistChipColors(),
                )
            }

            if (track.type == TrackType.MELODY) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AssistChip(
                        onClick = {
                            if (isHummingRecording) onStopHummingInput() else onStartHummingInput()
                        },
                        enabled = !isHummingProcessing,
                        label = {
                            when {
                                isHummingRecording -> Text("停止哼唱")
                                isHummingProcessing -> Text("识别中...")
                                else -> Text("哼唱录入")
                            }
                        },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = if (isHummingRecording) VibePalette.error else VibePalette.chipSelected,
                            labelColor = Color.White,
                        ),
                    )
                    Text(
                        text = when {
                            isHummingRecording -> "录音中 $hummingElapsedSec/$hummingMaxSec 秒"
                            isHummingProcessing -> "正在识别音高..."
                            else -> "最长 ${hummingMaxSec} 秒，自动停止并生成简谱"
                        },
                        color = VibePalette.textSecondary,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }

                if (isHummingRecording) {
                    LinearProgressIndicator(
                        progress = { (hummingElapsedSec / hummingMaxSec.toFloat()).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth(),
                        color = VibePalette.accent,
                        trackColor = VibePalette.cardAlt,
                    )
                }
            } else if (track.type == TrackType.CHORD) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    AssistChip(
                        onClick = { showSmartChordDialog = true },
                        label = { Text("智能和弦") },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = VibePalette.chipSelected,
                            labelColor = VibePalette.textPrimary,
                        ),
                    )
                    Text(
                        text = "按主旋律小节智能生成，生成后覆盖当前伴奏",
                        color = VibePalette.textSecondary,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            } else if (track.type == TrackType.DRUM) {
                Text(
                    text = "鼓组映射：1=咚(底鼓) 2=次(军鼓) 3=嚓(闭镲) 4=开镲 5=拍手 6=通鼓 7=镲片",
                    color = VibePalette.textSecondary,
                    style = MaterialTheme.typography.labelSmall,
                )
            }

            if (!bubbleMode) {
                TextField(
                    value = textFieldValue,
                    onValueChange = {
                        textFieldValue = it
                        onNotationChange(it.text)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(170.dp),
                    label = { Text("简谱输入") },
                    colors = TextFieldDefaults.colors(
                        focusedContainerColor = Color(0xFFFFFAF3),
                        unfocusedContainerColor = Color(0xFFFFFAF3),
                        focusedTextColor = VibePalette.textPrimary,
                        unfocusedTextColor = VibePalette.textPrimary,
                        focusedLabelColor = VibePalette.textSecondary,
                        unfocusedLabelColor = VibePalette.textSecondary,
                    ),
                )
            } else {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 170.dp),
                    shape = RoundedCornerShape(14.dp),
                    color = Color(0xFFFFFAF3),
                    tonalElevation = 1.dp,
                    shadowElevation = 1.dp,
                ) {
                    if (bubbleItems.isEmpty()) {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("暂无可展示音符", color = VibePalette.textSecondary)
                        }
                    } else {
                        val bubbleScroll = rememberScrollState()
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(10.dp)
                                .horizontalScroll(bubbleScroll),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            bubbleItems.forEach { item ->
                                val isActive = activeBubbleIndices.contains(item.eventIndex)
                                val container = when {
                                    isActive -> VibePalette.accent
                                    item.editable -> VibePalette.chip
                                    else -> VibePalette.cardAlt
                                }
                                val labelColor = if (isActive) Color.White else VibePalette.textPrimary
                                AssistChip(
                                    onClick = {
                                        bubbleActionEventIndex = item.eventIndex
                                        onAuditionEvent(item.eventIndex)
                                    },
                                    label = { Text(item.label, color = labelColor) },
                                    colors = AssistChipDefaults.assistChipColors(
                                        containerColor = container,
                                        labelColor = labelColor,
                                    ),
                                )
                            }
                        }
                    }
                }
            }

            if (track.type == TrackType.DRUM) {
                Text(
                    text = "鼓点类型（点击后覆盖当前鼓轨）",
                    color = VibePalette.textSecondary,
                    style = MaterialTheme.typography.labelSmall,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(drumPatterns, key = { it.label }) { pattern ->
                        AssistChip(
                            onClick = {
                                textFieldValue = TextFieldValue(pattern.token, TextRange(pattern.token.length))
                                onNotationChange(pattern.token)
                            },
                            label = { Text(pattern.label) },
                            colors = assistChipColors(),
                        )
                    }
                }

                Text(
                    text = "快速插入鼓件",
                    color = VibePalette.textSecondary,
                    style = MaterialTheme.typography.labelSmall,
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(drumHitTokens, key = { it.label }) { hit ->
                        AssistChip(
                            onClick = {
                                val updated = insertNotationAtCursor(textFieldValue, hit.token)
                                textFieldValue = updated
                                onNotationChange(updated.text)
                            },
                            label = { Text("${hit.label} ${hit.token}") },
                            colors = assistChipColors(),
                        )
                    }
                }
            } else {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items((1..7).toList()) { root ->
                        val selected = root == selectedRoot
                        AssistChip(
                            onClick = { selectedRoot = root },
                            label = { Text("根音 $root") },
                            colors = AssistChipDefaults.assistChipColors(
                                containerColor = if (selected) VibePalette.chipSelected else VibePalette.chip,
                                labelColor = VibePalette.textPrimary,
                            ),
                        )
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(chords, key = { "${it.label}-${it.token}" }) { chord ->
                        AssistChip(
                            onClick = {
                                val updated = insertNotationAtCursor(textFieldValue, chord.token)
                                textFieldValue = updated
                                onNotationChange(updated.text)
                            },
                            label = { Text("${chord.label} ${chord.token}") },
                            colors = assistChipColors(),
                        )
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(dynamicTokens, key = { it }) { token ->
                        AssistChip(
                            onClick = {
                                val updated = insertNotationAtCursor(textFieldValue, token)
                                textFieldValue = updated
                                onNotationChange(updated.text)
                            },
                            label = { Text("力度 $token") },
                            colors = assistChipColors(),
                        )
                    }
                }
            }

            val diagnostics = analysis?.diagnostics.orEmpty()
            if (diagnostics.isNotEmpty()) {
                diagnostics.take(5).forEach { diagnostic ->
                    val color = if (diagnostic.severity == DiagnosticSeverity.ERROR) {
                        VibePalette.error
                    } else {
                        VibePalette.warning
                    }
                    Text("- ${diagnostic.message}", color = color)
                }
            } else {
                Text("语法检查通过", color = VibePalette.success)
            }
        }

        AssistChip(
            onClick = { bubbleMode = !bubbleMode },
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 2.dp, bottom = 2.dp),
            label = { Text(if (bubbleMode) "文本模式" else "气泡模式") },
            colors = AssistChipDefaults.assistChipColors(
                containerColor = VibePalette.chipSelected,
                labelColor = VibePalette.textPrimary,
            ),
        )
    }

    if (selectedBubble != null) {
        AlertDialog(
            onDismissRequest = { bubbleActionEventIndex = null },
            title = { Text("音符操作：${selectedBubble.label}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        AssistChip(
                            onClick = { onSetPlaybackFromEvent(selectedBubble.eventIndex) },
                            label = { Text("从这里播放") },
                            colors = assistChipColors(),
                        )
                        AssistChip(
                            onClick = { onAuditionEvent(selectedBubble.eventIndex) },
                            label = { Text("试听") },
                            colors = assistChipColors(),
                        )
                    }
                    if (selectedBubble.editable) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            AssistChip(
                                onClick = { onAdjustEventPitch(selectedBubble.eventIndex, -1) },
                                label = { Text("低一点") },
                                colors = assistChipColors(),
                            )
                            AssistChip(
                                onClick = { onAdjustEventPitch(selectedBubble.eventIndex, 1) },
                                label = { Text("高一点") },
                                colors = assistChipColors(),
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            AssistChip(
                                onClick = { onAdjustEventPitch(selectedBubble.eventIndex, -12) },
                                label = { Text("低八度") },
                                colors = assistChipColors(),
                            )
                            AssistChip(
                                onClick = { onAdjustEventPitch(selectedBubble.eventIndex, 12) },
                                label = { Text("高八度") },
                                colors = assistChipColors(),
                            )
                        }
                    } else {
                        Text(
                            text = "该事件是和弦/复杂结构，暂不支持直接改音高。",
                            color = VibePalette.textSecondary,
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { bubbleActionEventIndex = null }) {
                    Text("关闭")
                }
            },
        )
    }

    if (showNotationHelp) {
        JianpuNotationHelpDialog(onDismiss = { showNotationHelp = false })
    }
    if (showSmartChordDialog) {
        SmartChordGenerateDialog(
            onDismiss = { showSmartChordDialog = false },
            onConfirmGenerate = { mode, optionId ->
                onGenerateSmartChords(track.id, mode, optionId)
                showSmartChordDialog = false
            },
        )
    }
}

@Composable
private fun SmartChordGenerateDialog(
    onDismiss: () -> Unit,
    onConfirmGenerate: (SmartChordMode, String) -> Unit,
) {
    var selectedMode by rememberSaveable { mutableStateOf(SmartChordMode.TEMPLATE) }
    var selectedTemplateId by rememberSaveable { mutableStateOf(SMART_CHORD_TEMPLATES.first().id) }
    var selectedStyleId by rememberSaveable { mutableStateOf(SmartChordStyle.BALANCED.id) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("智能和弦生成") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "将覆盖当前伴奏轨全部内容，长度会按第一个主旋律轨的小节数生成。",
                    color = VibePalette.textSecondary,
                    style = MaterialTheme.typography.bodySmall,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    AssistChip(
                        onClick = { selectedMode = SmartChordMode.TEMPLATE },
                        label = { Text("模板进行") },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = if (selectedMode == SmartChordMode.TEMPLATE) {
                                VibePalette.chipSelected
                            } else {
                                VibePalette.chip
                            },
                            labelColor = VibePalette.textPrimary,
                        ),
                    )
                    AssistChip(
                        onClick = { selectedMode = SmartChordMode.STYLE },
                        label = { Text("风格智能") },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = if (selectedMode == SmartChordMode.STYLE) {
                                VibePalette.chipSelected
                            } else {
                                VibePalette.chip
                            },
                            labelColor = VibePalette.textPrimary,
                        ),
                    )
                }

                if (selectedMode == SmartChordMode.TEMPLATE) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(SMART_CHORD_TEMPLATES, key = { it.id }) { template ->
                            val selected = selectedTemplateId == template.id
                            AssistChip(
                                onClick = { selectedTemplateId = template.id },
                                label = { Text(template.label) },
                                colors = AssistChipDefaults.assistChipColors(
                                    containerColor = if (selected) VibePalette.chipSelected else VibePalette.chip,
                                    labelColor = VibePalette.textPrimary,
                                ),
                            )
                        }
                    }
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(SmartChordStyle.entries, key = { it.id }) { style ->
                            val selected = selectedStyleId == style.id
                            AssistChip(
                                onClick = { selectedStyleId = style.id },
                                label = { Text(style.label) },
                                colors = AssistChipDefaults.assistChipColors(
                                    containerColor = if (selected) VibePalette.chipSelected else VibePalette.chip,
                                    labelColor = VibePalette.textPrimary,
                                ),
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val option = if (selectedMode == SmartChordMode.TEMPLATE) {
                        selectedTemplateId
                    } else {
                        selectedStyleId
                    }
                    onConfirmGenerate(selectedMode, option)
                },
            ) {
                Text("覆盖生成")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消") }
        },
    )
}

@Composable
private fun JianpuNotationHelpDialog(
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "简谱编辑规则",
                color = VibePalette.textPrimary,
                style = MaterialTheme.typography.titleLarge,
            )
        },
        text = {
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 460.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item {
                    NotationRuleCard(
                        title = "基础音符",
                        lines = listOf(
                            "1..7：音级；0：休止符",
                            "默认基础时值是 1/2 拍（八分音符）",
                        ),
                    )
                }
                item {
                    NotationRuleCard(
                        title = "升降还原",
                        lines = listOf(
                            "#：升半音，如 #1",
                            "b：降半音，如 b3",
                            "n：还原，如 n4",
                            "仅作用于当前 token，不会自动继承到后续音符",
                        ),
                    )
                }
                item {
                    NotationRuleCard(
                        title = "八度",
                        lines = listOf(
                            "_：降八度，可重复，如 1__",
                            "^：升八度，可重复，如 5^^",
                        ),
                    )
                }
                item {
                    NotationRuleCard(
                        title = "时值（左右减号）",
                        lines = listOf(
                            "右侧 -：延长时值；左侧 -：缩短时值",
                            "公式：duration = base * 2^(右减号数 - 左减号数)",
                            "示例：1 = 1/2拍，1- = 1拍，-1 = 1/4拍，1-- = 1.5拍",
                            "减号必须紧贴 token，例如 -1 合法，- 1 不合法",
                        ),
                    )
                }
                item {
                    NotationRuleCard(
                        title = "连接、分组、和弦",
                        lines = listOf(
                            "+：同音连接（tie），两侧最终音高必须一致",
                            "(...)：分组，便于结构化输入",
                            "[...]：和弦，同起点多音；支持时值前后缀，如 [1 3 5]-、-[1 b3 5]",
                        ),
                    )
                }
                item {
                    NotationRuleCard(
                        title = "力度记号（可选）",
                        lines = listOf(
                            "固定力度：ppp pp p mp mf f ff fff（从当前位置开始生效）",
                            "渐强/渐弱：<< 与 >>，结束记号：!< 与 !>",
                            "力度会影响播放、导出 MIDI 与离线渲染音频响度",
                        ),
                    )
                }
                item {
                    NotationRuleCard(
                        title = "输入建议",
                        lines = listOf(
                            "事件之间用空格分隔（括号/和弦内部除外）",
                            "先保证语法正确，再使用和弦快捷按钮提高效率",
                            "出现红色语法错误时，优先检查括号、+ 两侧音高和减号位置",
                        ),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("知道了")
            }
        },
    )
}

@Composable
private fun NotationRuleCard(
    title: String,
    lines: List<String>,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = VibePalette.cardAlt,
        tonalElevation = 1.dp,
        shadowElevation = 1.dp,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = title,
                color = VibePalette.textPrimary,
                style = MaterialTheme.typography.labelLarge,
            )
            lines.forEach { line ->
                Text(
                    text = "• $line",
                    color = VibePalette.textSecondary,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun PianoRollPreview(
    tracks: List<Track>,
    analysis: Map<String, TrackAnalysis>,
    playheadBeat: Float?,
) {
    val notes = tracks.flatMapIndexed { index, track ->
        analysis[track.id]?.notes.orEmpty().map { VisualNote(trackIndex = index, note = it) }
    }

    if (notes.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("暂无音符", color = VibePalette.textSecondary)
        }
        return
    }

    val maxTick = notes.maxOf { it.note.startTick + it.note.durationTick }.coerceAtLeast(1L)
    val totalBeats = maxTick / 480f
    val contentWidthDp = max(760f, totalBeats * 110f).dp
    val scroll = rememberScrollState()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(12.dp)
            .horizontalScroll(scroll),
    ) {
        Canvas(
            modifier = Modifier
                .width(contentWidthDp)
                .fillMaxHeight(),
        ) {
            val beatWidth = 110f
            val rowHeight = 14f
            val topPadding = 16f
            val leftPadding = 24f

            drawRect(color = Color(0xFFFFFAF2), size = size)

            val minPitch = notes.minOf { it.note.pitch } - 2
            val maxPitch = notes.maxOf { it.note.pitch } + 2
            val rows = (maxPitch - minPitch + 1).coerceAtLeast(1)

            for (i in 0..rows) {
                val y = topPadding + i * rowHeight
                drawLine(
                    color = if (i % 12 == 0) Color(0xFFD8C3AF) else Color(0xFFEADBCB),
                    start = Offset(0f, y),
                    end = Offset(size.width, y),
                    strokeWidth = if (i % 12 == 0) 1.5f else 1f,
                )
            }

            val maxBeat = totalBeats.toInt() + 2
            for (beat in 0..maxBeat) {
                val x = leftPadding + beat * beatWidth
                val isBar = beat % 4 == 0
                drawLine(
                    color = if (isBar) Color(0xFFC4A892) else Color(0xFFE2D0BF),
                    start = Offset(x, 0f),
                    end = Offset(x, size.height),
                    strokeWidth = if (isBar) 2.2f else 1f,
                )
            }

            val cursorX = playheadBeat?.let { leftPadding + it * beatWidth }
            if (cursorX != null) {
                drawLine(
                    color = VibePalette.accentStrong,
                    start = Offset(cursorX, 0f),
                    end = Offset(cursorX, size.height),
                    strokeWidth = 2.4f,
                    cap = StrokeCap.Round,
                )
            }

            notes.forEach { visual ->
                val startBeat = visual.note.startTick / 480f
                val durationBeat = visual.note.durationTick / 480f
                val x = leftPadding + startBeat * beatWidth
                val width = max(6f, durationBeat * beatWidth)
                val pitchIndex = maxPitch - visual.note.pitch
                val y = topPadding + pitchIndex * rowHeight
                val isActive = playheadBeat?.let { beat ->
                    beat >= startBeat && beat < startBeat + durationBeat
                } ?: false

                drawRoundRect(
                    color = if (isActive) {
                        VibePalette.accentStrong
                    } else {
                        trackColor(visual.trackIndex)
                    },
                    topLeft = Offset(x, y),
                    size = Size(width, rowHeight - 2f),
                    cornerRadius = CornerRadius(4f, 4f),
                )
                if (isActive) {
                    drawRoundRect(
                        color = Color.White.copy(alpha = 0.7f),
                        topLeft = Offset(x + 1f, y + 1f),
                        size = Size((width - 2f).coerceAtLeast(2f), (rowHeight - 4f).coerceAtLeast(2f)),
                        cornerRadius = CornerRadius(3f, 3f),
                        style = Stroke(width = 1.1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun StaffPreview(
    tracks: List<Track>,
    analysis: Map<String, TrackAnalysis>,
    timeSignature: TimeSignature,
    keySignature: KeySignature,
    playheadBeat: Float?,
) {
    val groupedTracks = tracks.mapIndexedNotNull { index, track ->
        val trackAnalysis = analysis[track.id] ?: return@mapIndexedNotNull null
        buildStaffTrackVisual(
            track = track,
            trackIndex = index,
            analysis = trackAnalysis,
            transposeSemitone = keySignature.semitoneOffsetFromC + track.relativeTransposeSemitone,
        )
    }

    if (groupedTracks.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("暂无五线谱音符", color = VibePalette.textSecondary)
        }
        return
    }

    val verticalScroll = rememberScrollState()
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(12.dp)
            .background(Color(0xFFFFFCF6), RoundedCornerShape(14.dp))
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = "按轨道分谱 · 拍号 ${timeSignature.numerator}/${timeSignature.denominator} · 调号 ${keySignature.displayName}",
            color = VibePalette.textSecondary,
            style = MaterialTheme.typography.labelMedium,
        )
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(verticalScroll),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            groupedTracks.forEach { staffTrack ->
                StaffTrackPanel(
                    staffTrack = staffTrack,
                    timeSignature = timeSignature,
                    keySignature = keySignature,
                    playheadBeat = playheadBeat,
                )
            }
        }
    }
}

private data class StaffTrackVisual(
    val track: Track,
    val trackIndex: Int,
    val events: List<StaffEventVisual>,
    val ties: List<StaffTieVisual>,
)

private data class StaffEventVisual(
    val startBeat: Float,
    val durationBeat: Float,
    val midiPitch: Int?,
    val tieGroupId: String?,
    val glyph: StaffGlyph,
)

private data class StaffTieVisual(
    val from: StaffEventVisual,
    val to: StaffEventVisual,
)

private data class StaffGlyph(
    val base: StaffBaseValue,
    val dotted: Boolean,
)

private enum class StaffBaseValue {
    WHOLE,
    HALF,
    QUARTER,
    EIGHTH,
    SIXTEENTH,
}

@Composable
private fun StaffTrackPanel(
    staffTrack: StaffTrackVisual,
    timeSignature: TimeSignature,
    keySignature: KeySignature,
    playheadBeat: Float?,
) {
    val beatsPerBar = (timeSignature.numerator * (4f / timeSignature.denominator.coerceAtLeast(1)))
        .coerceAtLeast(0.25f)
    val totalBeats = staffTrack.events.maxOf { it.startBeat + it.durationBeat }.coerceAtLeast(beatsPerBar)

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = VibePalette.cardAlt,
        shadowElevation = 4.dp,
        tonalElevation = 1.dp,
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .padding(8.dp),
        ) {
            val density = LocalDensity.current
            val containerWidthPx = with(density) { maxWidth.toPx() }
            val leftPad = 64f
            val rightPad = 14f
            val barsPerRow = (((containerWidthPx - leftPad - rightPad) / 240f).toInt()).coerceAtLeast(1)
            val beatsPerRow = beatsPerBar * barsPerRow
            val rowCount = ceil(totalBeats / beatsPerRow).toInt().coerceAtLeast(1)
            val rowHeightPx = 136f
            val canvasHeightDp = with(density) { (rowCount * rowHeightPx + 18f).toDp() }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .width(12.dp)
                                .height(12.dp)
                                .background(trackColor(staffTrack.trackIndex), RoundedCornerShape(6.dp)),
                        )
                        Text(
                            text = "[${trackTypeShortLabel(staffTrack.track.type)}] ${staffTrack.track.name}",
                            color = VibePalette.textPrimary,
                            style = MaterialTheme.typography.labelLarge,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        text = "通道${staffTrack.track.channel + 1} · 相对${semitoneLabel(staffTrack.track.relativeTransposeSemitone)}",
                        color = VibePalette.textSecondary,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }

                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(canvasHeightDp),
                ) {
                    val lineGap = 14f
                    val systemTopOffset = 18f
                    val systemWidth = (size.width - leftPad - rightPad).coerceAtLeast(80f)
                    val beatWidth = systemWidth / beatsPerRow.coerceAtLeast(1f)

                    drawRect(color = Color(0xFFFFF8ED), size = size)

                    repeat(rowCount) { row ->
                        val rowStartBeat = row * beatsPerRow
                        val rowEndBeat = rowStartBeat + beatsPerRow
                        val topPad = row * rowHeightPx + systemTopOffset

                        for (line in 0..4) {
                            val y = topPad + line * lineGap
                            drawLine(
                                color = Color(0xFF8D7560),
                                start = Offset(leftPad - 4f, y),
                                end = Offset(size.width - rightPad, y),
                                strokeWidth = 1.2f,
                            )
                        }

                        for (bar in 0..barsPerRow) {
                            val x = leftPad + bar * beatsPerBar * beatWidth
                            drawLine(
                                color = Color(0xFFB2967C),
                                start = Offset(x, topPad),
                                end = Offset(x, topPad + lineGap * 4),
                                strokeWidth = if (bar == 0) 2f else 1.4f,
                            )
                        }
                        val cursorBeat = playheadBeat
                        if (cursorBeat != null && cursorBeat >= rowStartBeat && cursorBeat < rowEndBeat) {
                            val cursorX = leftPad + (cursorBeat - rowStartBeat) * beatWidth
                            drawLine(
                                color = VibePalette.accentStrong,
                                start = Offset(cursorX, topPad - 8f),
                                end = Offset(cursorX, topPad + lineGap * 4 + 8f),
                                strokeWidth = 2.1f,
                                cap = StrokeCap.Round,
                            )
                        }

                        val nativeCanvas = drawContext.canvas.nativeCanvas
                        val paint = android.graphics.Paint().apply {
                            isAntiAlias = true
                            textSize = 28f
                            color = android.graphics.Color.parseColor("#6F5844")
                            typeface = android.graphics.Typeface.DEFAULT_BOLD
                        }
                        nativeCanvas.drawText(
                            keySignature.displayName,
                            10f,
                            topPad + lineGap * 1.7f,
                            paint,
                        )
                        nativeCanvas.drawText(
                            "${timeSignature.numerator}/${timeSignature.denominator}",
                            10f,
                            topPad + lineGap * 3.6f,
                            paint,
                        )

                        staffTrack.events.forEach { event ->
                            val startBeat = event.startBeat
                            if (startBeat < rowStartBeat || startBeat >= rowEndBeat) return@forEach

                            val x = leftPad + (startBeat - rowStartBeat) * beatWidth
                            val midi = event.midiPitch
                            val durationBeat = event.durationBeat
                            val isActive = playheadBeat?.let { beat ->
                                beat >= startBeat && beat < startBeat + durationBeat
                            } ?: false

                            if (midi == null) {
                                drawStaffRest(
                                    x = x,
                                    glyph = event.glyph,
                                    color = if (isActive) VibePalette.accentStrong else Color(0xFF7B6451),
                                    topPad = topPad,
                                    lineGap = lineGap,
                                )
                            } else {
                                drawStaffNote(
                                    x = x,
                                    midi = midi,
                                    glyph = event.glyph,
                                    color = if (isActive) VibePalette.accentStrong else trackColor(staffTrack.trackIndex),
                                    lineColor = Color(0xFF7C6550),
                                    topPad = topPad,
                                    lineGap = lineGap,
                                )
                            }
                        }

                        staffTrack.ties.forEach { tie ->
                            val from = tie.from
                            val to = tie.to
                            val fromPitch = from.midiPitch ?: return@forEach
                            if (to.midiPitch == null) return@forEach
                            if (from.startBeat < rowStartBeat || from.startBeat >= rowEndBeat) return@forEach
                            if (to.startBeat < rowStartBeat || to.startBeat >= rowEndBeat) return@forEach
                            val fromX = leftPad + (from.startBeat - rowStartBeat) * beatWidth + 8f
                            val toX = leftPad + (to.startBeat - rowStartBeat) * beatWidth - 8f
                            val y = midiToStaffY(fromPitch, topPad, lineGap)
                            drawStaffTieArc(
                                startX = fromX,
                                endX = toX,
                                y = y + 9f,
                                color = Color(0xFF7C6550),
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun drawLedgerIfNeeded(
    y: Float,
    topPad: Float,
    lineGap: Float,
    draw: (Float) -> Unit,
) {
    val highestLine = topPad
    val lowestLine = topPad + lineGap * 4

    if (y < highestLine - lineGap / 2f) {
        var current = highestLine - lineGap
        while (current >= y - 0.1f) {
            draw(current)
            current -= lineGap
        }
    } else if (y > lowestLine + lineGap / 2f) {
        var current = lowestLine + lineGap
        while (current <= y + 0.1f) {
            draw(current)
            current += lineGap
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawStaffNote(
    x: Float,
    midi: Int,
    glyph: StaffGlyph,
    color: Color,
    lineColor: Color,
    topPad: Float,
    lineGap: Float,
) {
    val y = midiToStaffY(midi, topPad, lineGap)
    val headWidth = 14f
    val headHeight = 10f
    val headTopLeft = Offset(x - headWidth / 2f, y - headHeight / 2f)
    val filledHead = glyph.base == StaffBaseValue.QUARTER ||
        glyph.base == StaffBaseValue.EIGHTH ||
        glyph.base == StaffBaseValue.SIXTEENTH

    if (filledHead) {
        drawOval(
            color = color.copy(alpha = 0.92f),
            topLeft = headTopLeft,
            size = Size(headWidth, headHeight),
        )
    } else {
        drawOval(
            color = Color(0xFFFFFAF2),
            topLeft = headTopLeft,
            size = Size(headWidth, headHeight),
        )
        drawOval(
            color = lineColor,
            topLeft = headTopLeft,
            size = Size(headWidth, headHeight),
            style = Stroke(width = 1.8f),
        )
    }

    if (glyph.base != StaffBaseValue.WHOLE) {
        val middleLineY = topPad + lineGap * 2
        val stemUp = y >= middleLineY
        val stemX = if (stemUp) x + headWidth / 2f - 1f else x - headWidth / 2f + 1f
        val stemYEnd = if (stemUp) y - 30f else y + 30f
        drawLine(
            color = lineColor,
            start = Offset(stemX, y),
            end = Offset(stemX, stemYEnd),
            strokeWidth = 1.8f,
        )

        val flagCount = when (glyph.base) {
            StaffBaseValue.EIGHTH -> 1
            StaffBaseValue.SIXTEENTH -> 2
            else -> 0
        }
        repeat(flagCount) { index ->
            val verticalOffset = index * 7f
            val path = Path().apply {
                if (stemUp) {
                    moveTo(stemX, stemYEnd + verticalOffset)
                    quadraticTo(
                        stemX + 10f,
                        stemYEnd + 4f + verticalOffset,
                        stemX + 2f,
                        stemYEnd + 12f + verticalOffset,
                    )
                } else {
                    moveTo(stemX, stemYEnd - verticalOffset)
                    quadraticTo(
                        stemX - 10f,
                        stemYEnd - 4f - verticalOffset,
                        stemX - 2f,
                        stemYEnd - 12f - verticalOffset,
                    )
                }
            }
            drawPath(
                path = path,
                color = lineColor,
                style = Stroke(width = 1.6f),
            )
        }
    }

    if (glyph.dotted) {
        drawCircle(
            color = lineColor,
            radius = 2.2f,
            center = Offset(x + 10f, y - 0.8f),
        )
    }

    drawLedgerIfNeeded(
        y = y,
        topPad = topPad,
        lineGap = lineGap,
        draw = { ledgerY ->
            drawLine(
                color = Color(0xFF8D7560),
                start = Offset(x - 11f, ledgerY),
                end = Offset(x + 11f, ledgerY),
                strokeWidth = 1.2f,
            )
        },
    )
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawStaffRest(
    x: Float,
    glyph: StaffGlyph,
    color: Color,
    topPad: Float,
    lineGap: Float,
) {
    val centerY = topPad + lineGap * 2f
    when (glyph.base) {
        StaffBaseValue.WHOLE -> {
            drawRect(
                color = color,
                topLeft = Offset(x - 7f, topPad + lineGap - 1f),
                size = Size(14f, 4f),
            )
        }
        StaffBaseValue.HALF -> {
            drawRect(
                color = color,
                topLeft = Offset(x - 7f, topPad + lineGap * 2f - 2f),
                size = Size(14f, 4f),
            )
        }
        StaffBaseValue.QUARTER -> {
            val path = Path().apply {
                moveTo(x, centerY - 17f)
                quadraticTo(x + 6f, centerY - 10f, x - 2f, centerY - 4f)
                quadraticTo(x + 5f, centerY + 2f, x - 1f, centerY + 8f)
                lineTo(x + 3f, centerY + 14f)
            }
            drawPath(path = path, color = color, style = Stroke(width = 2.1f))
        }
        StaffBaseValue.EIGHTH,
        StaffBaseValue.SIXTEENTH,
        -> {
            drawLine(
                color = color,
                start = Offset(x, centerY - 14f),
                end = Offset(x - 2f, centerY + 10f),
                strokeWidth = 1.9f,
            )
            drawCircle(color = color, radius = 3.1f, center = Offset(x + 4f, centerY - 4f))
            if (glyph.base == StaffBaseValue.SIXTEENTH) {
                drawCircle(color = color, radius = 3.1f, center = Offset(x + 5f, centerY + 5f))
            }
        }
    }
    if (glyph.dotted) {
        drawCircle(
            color = color,
            radius = 2.2f,
            center = Offset(x + 10f, centerY - 1f),
        )
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawStaffTieArc(
    startX: Float,
    endX: Float,
    y: Float,
    color: Color,
) {
    if (endX - startX <= 6f) return
    val path = Path().apply {
        moveTo(startX, y)
        quadraticTo(
            (startX + endX) / 2f,
            y + 10f,
            endX,
            y,
        )
    }
    drawPath(
        path = path,
        color = color,
        style = Stroke(width = 1.6f),
    )
}

private fun midiToStaffY(midi: Int, topPad: Float, lineGap: Float): Float {
    val pitchClass = (midi % 12 + 12) % 12
    val octave = midi / 12 - 1
    val letterIndex = when (pitchClass) {
        0, 1 -> 0
        2, 3 -> 1
        4 -> 2
        5, 6 -> 3
        7, 8 -> 4
        9, 10 -> 5
        else -> 6
    }

    val diatonic = octave * 7 + letterIndex
    val e4Diatonic = 4 * 7 + 2
    val steps = diatonic - e4Diatonic
    val bottomLineY = topPad + lineGap * 4
    return bottomLineY - steps * (lineGap / 2f)
}

private fun buildStaffTrackVisual(
    track: Track,
    trackIndex: Int,
    analysis: TrackAnalysis,
    transposeSemitone: Int,
): StaffTrackVisual? {
    val events = analysis.events
        .sortedBy { it.startUnit }
        .map { event ->
            val startBeat = (event.startUnit * JIANPU_BASE_UNIT_BEAT).toFloat()
            val durationBeat = (event.durationUnit * JIANPU_BASE_UNIT_BEAT).toFloat().coerceAtLeast(0.0625f)
            val midiPitch = event.degree?.let { degree ->
                PitchMapper.toMidiPitch(
                    degree = degree,
                    accidentalSemitone = event.accidentalSemitone,
                    octaveShift = event.octaveShift,
                    transposeSemitone = transposeSemitone,
                )
            }
            StaffEventVisual(
                startBeat = startBeat,
                durationBeat = durationBeat,
                midiPitch = midiPitch,
                tieGroupId = event.tieGroupId,
                glyph = glyphForDurationBeat(durationBeat),
            )
        }

    if (events.isEmpty()) return null

    val ties = events
        .filter { it.tieGroupId != null && it.midiPitch != null }
        .groupBy { it.tieGroupId }
        .values
        .flatMap { group ->
            group.sortedBy { it.startBeat }
                .zipWithNext()
                .filter { (a, b) -> a.midiPitch == b.midiPitch }
                .map { (a, b) -> StaffTieVisual(from = a, to = b) }
        }

    return StaffTrackVisual(
        track = track,
        trackIndex = trackIndex,
        events = events,
        ties = ties,
    )
}

private fun glyphForDurationBeat(durationBeat: Float): StaffGlyph {
    val candidates = listOf(
        4.0f to StaffGlyph(base = StaffBaseValue.WHOLE, dotted = false),
        3.0f to StaffGlyph(base = StaffBaseValue.HALF, dotted = true),
        2.0f to StaffGlyph(base = StaffBaseValue.HALF, dotted = false),
        1.5f to StaffGlyph(base = StaffBaseValue.QUARTER, dotted = true),
        1.0f to StaffGlyph(base = StaffBaseValue.QUARTER, dotted = false),
        0.75f to StaffGlyph(base = StaffBaseValue.EIGHTH, dotted = true),
        0.5f to StaffGlyph(base = StaffBaseValue.EIGHTH, dotted = false),
        0.375f to StaffGlyph(base = StaffBaseValue.SIXTEENTH, dotted = true),
        0.25f to StaffGlyph(base = StaffBaseValue.SIXTEENTH, dotted = false),
    )
    val normalized = durationBeat.coerceAtLeast(0.125f)
    val best = candidates.minByOrNull { (beat, _) -> abs(beat - normalized) } ?: candidates.last()
    return best.second
}

@Composable
private fun TrackDock(
    state: EditorUiState,
    onSelect: (String) -> Unit,
    onToggleMute: (String) -> Unit,
    onToggleSolo: (String) -> Unit,
    onSetInstrument: (String, Int) -> Unit,
    onSetInstrumentEngine: (String, InstrumentEngine) -> Unit,
    onRemoveTrack: (String) -> Unit,
    onVolumeChange: (String, Float) -> Unit,
    onTransposeChange: (String, Int) -> Unit,
    onHumanizeToggle: (String, Boolean) -> Unit,
    onHumanizeAmountChange: (String, Float) -> Unit,
    onAddTrack: (TrackType) -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = VibePalette.card),
        elevation = CardDefaults.cardElevation(defaultElevation = 10.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("音轨", color = VibePalette.textPrimary, style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    AssistChip(
                        onClick = { onAddTrack(TrackType.MELODY) },
                        label = { Text("+旋律") },
                        colors = assistChipColors(),
                    )
                    AssistChip(
                        onClick = { onAddTrack(TrackType.CHORD) },
                        label = { Text("+和弦") },
                        colors = assistChipColors(),
                    )
                    AssistChip(
                        onClick = { onAddTrack(TrackType.DRUM) },
                        label = { Text("+鼓组") },
                        colors = assistChipColors(),
                    )
                }
            }

            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(state.project.tracks, key = { it.id }) { track ->
                    val selected = track.id == state.selectedTrackId
                    Surface(
                        modifier = Modifier.width(274.dp),
                        shape = RoundedCornerShape(16.dp),
                        color = if (selected) VibePalette.cardSelected else VibePalette.cardAlt,
                        shadowElevation = 8.dp,
                        tonalElevation = 1.dp,
                        onClick = { onSelect(track.id) },
                    ) {
                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                text = "${track.name} · 通道${track.channel + 1}",
                                color = VibePalette.textPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                AssistChip(
                                    onClick = { onToggleMute(track.id) },
                                    label = { Text(if (track.mute) "已静音" else "静音") },
                                    colors = assistChipColors(),
                                )
                                AssistChip(
                                    onClick = { onToggleSolo(track.id) },
                                    label = { Text(if (track.solo) "独奏中" else "独奏") },
                                    colors = assistChipColors(),
                                )
                                AssistChip(
                                    onClick = { onRemoveTrack(track.id) },
                                    label = { Text("删除") },
                                    colors = AssistChipDefaults.assistChipColors(
                                        containerColor = VibePalette.chipDanger,
                                        labelColor = VibePalette.textPrimary,
                                    ),
                                )
                            }
                            InstrumentSelector(
                                track = track,
                                onSetEngine = onSetInstrumentEngine,
                                onSetInstrument = onSetInstrument,
                            )
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    "音量 ${(track.volume * 100).toInt()}%",
                                    color = VibePalette.textPrimary,
                                    modifier = Modifier.width(86.dp),
                                )
                                Slider(
                                    value = track.volume,
                                    onValueChange = { onVolumeChange(track.id, it) },
                                    modifier = Modifier.width(126.dp),
                                )
                            }
                            Text(
                                "相对升降调 ${semitoneLabel(track.relativeTransposeSemitone)}（相对片段调号）",
                                color = VibePalette.textPrimary,
                                style = MaterialTheme.typography.labelMedium,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                AssistChip(
                                    onClick = { onTransposeChange(track.id, track.relativeTransposeSemitone - 12) },
                                    label = { Text("-12") },
                                    colors = assistChipColors(),
                                )
                                AssistChip(
                                    onClick = { onTransposeChange(track.id, 0) },
                                    label = { Text("↺") },
                                    colors = assistChipColors(),
                                )
                                AssistChip(
                                    onClick = { onTransposeChange(track.id, track.relativeTransposeSemitone + 12) },
                                    label = { Text("+12") },
                                    colors = assistChipColors(),
                                )
                            }
                            Slider(
                                value = track.relativeTransposeSemitone.toFloat(),
                                onValueChange = { onTransposeChange(track.id, it.toInt()) },
                                valueRange = -36f..36f,
                                steps = 71,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    "随机扰动",
                                    color = VibePalette.textPrimary,
                                    style = MaterialTheme.typography.labelMedium,
                                )
                                Switch(
                                    checked = track.humanizeEnabled,
                                    onCheckedChange = { onHumanizeToggle(track.id, it) },
                                )
                            }
                            if (track.humanizeEnabled) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        "强度 ${(track.humanizeAmount * 100).toInt()}%",
                                        color = VibePalette.textPrimary,
                                        modifier = Modifier.width(86.dp),
                                    )
                                    Slider(
                                        value = track.humanizeAmount,
                                        onValueChange = { onHumanizeAmountChange(track.id, it) },
                                        valueRange = 0f..1f,
                                        modifier = Modifier.width(126.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun InstrumentSelector(
    track: Track,
    onSetEngine: (String, InstrumentEngine) -> Unit,
    onSetInstrument: (String, Int) -> Unit,
) {
    val options = InstrumentCatalog.selectableForType(track.type, track.instrumentEngine)
    var expanded by rememberSaveable(track.id) { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            AssistChip(
                onClick = { onSetEngine(track.id, InstrumentEngine.SYNTH) },
                label = { Text("合成") },
                colors = AssistChipDefaults.assistChipColors(
                    containerColor = if (track.instrumentEngine == InstrumentEngine.SYNTH) VibePalette.chipSelected else VibePalette.chip,
                    labelColor = VibePalette.textPrimary,
                ),
            )
            AssistChip(
                onClick = { onSetEngine(track.id, InstrumentEngine.SAMPLED) },
                label = { Text("采样") },
                colors = AssistChipDefaults.assistChipColors(
                    containerColor = if (track.instrumentEngine == InstrumentEngine.SAMPLED) VibePalette.chipSelected else VibePalette.chip,
                    labelColor = VibePalette.textPrimary,
                ),
            )
        }
        Box {
            AssistChip(
                onClick = { expanded = true },
                label = { Text("乐器：${InstrumentCatalog.labelFor(track.instrument)}") },
                colors = assistChipColors(),
            )
            DropdownMenu(
                expanded = expanded,
                onDismissRequest = { expanded = false },
            ) {
                options.forEach { preset ->
                    DropdownMenuItem(
                        text = { Text(preset.label) },
                        onClick = {
                            onSetInstrument(track.id, preset.id)
                            expanded = false
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun assistChipColors() = AssistChipDefaults.assistChipColors(
    containerColor = VibePalette.chip,
    labelColor = VibePalette.textPrimary,
)

private data class ActiveSectionPlaybackInfo(
    val localBeat: Float,
    val localUnit: Double,
)

private data class JianpuBubbleItem(
    val eventIndex: Int,
    val label: String,
    val editable: Boolean,
    val event: com.vibemusic.core.model.ParsedNoteEvent,
)

private fun activeSectionPlaybackInfo(state: EditorUiState): ActiveSectionPlaybackInfo? {
    val activeSectionId = state.project.activeSectionId ?: return null
    val sectionTimeline = state.playbackTimeline.firstOrNull { it.sectionId == activeSectionId } ?: return null
    val localSec = (state.playbackCursorSec - sectionTimeline.startSecond).coerceAtLeast(0.0)
    val ticksPerSecond = state.project.bpm.coerceIn(40, 220) * state.project.ppq / 60.0
    if (ticksPerSecond <= 0.0) return null
    val localTick = localSec * ticksPerSecond
    val localBeat = (localTick / state.project.ppq).toFloat()
    return ActiveSectionPlaybackInfo(
        localBeat = localBeat,
        localUnit = localBeat / JIANPU_BASE_UNIT_BEAT,
    )
}

private fun eventToLabel(event: com.vibemusic.core.model.ParsedNoteEvent): String {
    val degree = event.degree ?: return "0"
    val accidental = when (event.accidentalSemitone) {
        1 -> "#"
        -1 -> "b"
        else -> ""
    }
    val octaveMark = buildString {
        repeat(event.octaveShift.coerceAtLeast(0)) { append('^') }
        repeat((-event.octaveShift).coerceAtLeast(0)) { append('_') }
    }
    return "$accidental$degree$octaveMark"
}

private fun isEditableJianpuAtomicToken(token: String): Boolean {
    val trimmed = token.trim()
    if (trimmed.isEmpty()) return false
    if (trimmed.contains('[') || trimmed.contains(']')) return false
    if (trimmed.contains('(') || trimmed.contains(')')) return false
    if (trimmed.contains('+')) return false
    return JIANPU_ATOMIC_TOKEN_REGEX.matches(trimmed)
}

private data class QuickChord(
    val label: String,
    val token: String,
)

private data class QuickDrumPattern(
    val label: String,
    val token: String,
)

private data class QuickDrumToken(
    val label: String,
    val token: String,
)

private data class ChordFormula(
    val label: String,
    val relativeNotes: List<String>,
)

private fun chordTemplatesForRoot(rootDegree: Int): List<QuickChord> {
    val formulas = listOf(
        ChordFormula("大三", listOf("1", "3", "5")),
        ChordFormula("小三", listOf("1", "b3", "5")),
        ChordFormula("属七", listOf("1", "3", "5", "b7")),
        ChordFormula("大七", listOf("1", "3", "5", "7")),
        ChordFormula("小七", listOf("1", "b3", "5", "b7")),
        ChordFormula("sus2", listOf("1", "2", "5")),
        ChordFormula("sus4", listOf("1", "4", "5")),
        ChordFormula("dim", listOf("1", "b3", "b5")),
        ChordFormula("aug", listOf("1", "3", "#5")),
    )

    return formulas.flatMap { formula ->
        val mapped = formula.relativeNotes.joinToString(" ") { note ->
            mapRelativeChordNote(rootDegree, note)
        }
        listOf(
            QuickChord(label = formula.label, token = "[$mapped]-"),
            QuickChord(label = "${formula.label}短", token = "-[$mapped]"),
        )
    }
}

private fun mapRelativeChordNote(rootDegree: Int, note: String): String {
    val accidental = note.takeWhile { it == '#' || it == 'b' || it == 'n' }
    val degree = note.drop(accidental.length).toIntOrNull()?.coerceIn(1, 7) ?: 1
    val mappedDegree = ((rootDegree - 1 + degree - 1) % 7) + 1
    return "$accidental$mappedDegree"
}

private fun drumPatternTemplates(): List<QuickDrumPattern> = listOf(
    QuickDrumPattern(
        label = "动次打次",
        token = "[1 3] [2 3] [1 3] [2 3] [1 3] [2 3] [1 3] [2 3]",
    ),
    QuickDrumPattern(
        label = "咚咚咚咚",
        token = "1- 1- 1- 1-",
    ),
    QuickDrumPattern(
        label = "次次次次",
        token = "2- 2- 2- 2-",
    ),
    QuickDrumPattern(
        label = "8分踩镲",
        token = "[1 3] 3 [2 3] 3 [1 3] 3 [2 3] 3",
    ),
    QuickDrumPattern(
        label = "摇滚八拍",
        token = "[1 3] 3 [2 3] 3 [1 3] [1 3] [2 4] 3",
    ),
    QuickDrumPattern(
        label = "电子切分",
        token = "[1 3] 0 [2 3] 3 [1 3] 0 [2 4] 3",
    ),
)

private fun drumEventLabel(event: com.vibemusic.core.model.ParsedNoteEvent): String {
    val degree = event.degree ?: return event.source.ifBlank { "休止" }
    val tone = when (degree.coerceIn(1, 7)) {
        1 -> "咚"
        2 -> "次"
        3 -> "嚓"
        4 -> "开嚓"
        5 -> "拍手"
        6 -> "通鼓"
        else -> "镲片"
    }
    return if (event.source.isBlank()) tone else "$tone ${event.source}"
}

private fun insertNotationAtCursor(
    current: TextFieldValue,
    token: String,
): TextFieldValue {
    val text = current.text
    val start = current.selection.start.coerceIn(0, text.length)
    val end = current.selection.end.coerceIn(0, text.length)
    val rangeStart = minOf(start, end)
    val rangeEnd = maxOf(start, end)

    val before = text.substring(0, rangeStart)
    val after = text.substring(rangeEnd)

    val needsLeadingSpace = before.isNotEmpty() && !before.last().isWhitespace()
    val needsTrailingSpace = after.isNotEmpty() && !after.first().isWhitespace()

    val insertion = buildString {
        if (needsLeadingSpace) append(' ')
        append(token)
        if (needsTrailingSpace) append(' ')
    }

    val newText = before + insertion + after
    val cursor = before.length + insertion.length
    return TextFieldValue(text = newText, selection = TextRange(cursor))
}

private data class VisualNote(
    val trackIndex: Int,
    val note: Note,
)

private fun trackColor(index: Int): Color {
    val palette = listOf(
        Color(0xFFB685F5),
        Color(0xFFD58A78),
        Color(0xFF9AB77D),
        Color(0xFF86A6D8),
        Color(0xFFD9A87D),
        Color(0xFFA89ACC),
    )
    return palette[index % palette.size]
}

private fun semitoneLabel(value: Int): String {
    if (value == 0) return "0"
    val sign = if (value > 0) "+" else ""
    return "$sign$value"
}

private fun trackTypeShortLabel(type: TrackType): String = when (type) {
    TrackType.MELODY -> "旋律"
    TrackType.CHORD -> "伴奏"
    TrackType.DRUM -> "鼓组"
}

private const val JIANPU_BASE_UNIT_BEAT = 0.5
private val JIANPU_ATOMIC_TOKEN_REGEX = Regex("""^(-*)([#bn]?)([0-7])([_^]*)(-*)$""")
