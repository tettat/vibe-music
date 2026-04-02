# Vibe Music iOS 迁移规划

## 总览

将 Android 版 Vibe Music 完整迁移至 iOS (SwiftUI)。
Android 原版共 **7206 行** Kotlin 代码，预估 iOS 端 Swift 代码量约 **7500~8500 行**。

全部功能 1:1 复刻，仅 UI 层使用 iOS 原生组件风格，无任何网络请求。

---

## 重点事项

### 平台差异
| 关注点 | Android 实现 | iOS 对应方案 |
|--------|-------------|-------------|
| 音频播放 | `AudioTrack` (PCM static mode) | `AVAudioPlayerNode` + `AVAudioEngine` |
| 麦克风录音 | `AudioRecord` | `AVAudioEngine` 输入 tap |
| 本地持久化 | `DataStore` + `filesDir` JSON | `UserDefaults` (快照) + `Documents/` JSON 文件 |
| 序列化 | `kotlinx.serialization` | `Codable` (Swift 原生) |
| 状态管理 | `AndroidViewModel` + `mutableStateOf` | `@Observable` class (iOS 17+) |
| Canvas 绘图 | Compose `Canvas` + `nativeCanvas` | SwiftUI `Canvas` + `GraphicsContext` |
| 分享 | `Intent.ACTION_SEND` | `ShareLink` 或 `UIActivityViewController` |
| 权限 | `RECORD_AUDIO` runtime permission | `NSMicrophoneUsageDescription` in Info.plist |

### 技术风险
1. **音频引擎** 是最大差异点。Android 用 `AudioTrack` 静态模式一次写入 PCM；iOS 需要用 `AVAudioPlayerNode` schedule buffer，逻辑不同但结果一致
2. **Canvas 绘图** (五线谱/卷帘) 在 SwiftUI 中 API 不同，需要重写绘制代码，但绘制逻辑（坐标计算）可直接复用
3. **哼唱录音** 需要 `AVAudioEngine` installTap 方式获取 PCM buffer，API 和 Android `AudioRecord` 不同

### 可直接 1:1 翻译的纯算法模块
以下模块是**纯数学计算**，无平台依赖，Kotlin → Swift 直接翻译：
- NotationParser（简谱解析器）
- NotationCompiler（编译器）
- PitchMapper（音高映射）
- YinPitchDetector（YIN 音高检测）
- HummingNotationTranscriber（哼唱转简谱）
- MidiExporter（MIDI 文件构建）
- InstrumentCatalog（乐器配置表）
- PCM 渲染逻辑（波形合成、鼓组合成、采样源生成）
- 智能和弦生成算法

---

## 任务拆分（13 个任务，建议按序执行）

### Phase 1：数据模型 & 核心类型
**预估：~250 行 Swift**

所有后续模块的基础，必须先完成。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Models/MusicModels.swift` | Project, Section, Track, Note, NotationBlock 等全部 Codable 结构体 | `core/model/.../MusicModels.kt` (152行) |
| `Sources/Models/EditorState.swift` | EditorUiState, TrackAnalysis, EditorViewMode, SmartChordMode 等 UI 状态类型 | `EditorViewModel.kt` 末尾 1829~1916行 |

---

### Phase 2：简谱解析引擎
**预估：~500 行 Swift**

纯算法模块，无平台依赖。核心解析器，编辑器和播放都依赖它。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Notation/NotationParser.swift` | 简谱文本解析器（递归下降），输出 ParsedNoteEvent 列表 | `core/notation/.../NotationParser.kt` (438行) |
| `Sources/Notation/NotationCompiler.swift` | 将 ParsedNoteEvent 编译为 MIDI Note（含力度解析、连音合并） | `core/notation/.../NotationCompiler.kt` (210行) |
| `Sources/Notation/PitchMapper.swift` | 简谱音级 → MIDI 音高映射，音名显示 | `core/notation/.../PitchMapper.kt` (42行) |

---

### Phase 3：工程持久化
**预估：~200 行 Swift**

文件管理功能的基础。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Data/ProjectRepository.swift` | 工程快照自动保存（UserDefaults）、JSON 文件存储/读取/删除/列表 | `ProjectRepository.kt` (114行) |
| `Sources/Data/ProjectFactory.swift` | 创建默认工程、新建轨道的工厂方法 | `ProjectFactory.kt` (66行) |

---

### Phase 4：乐器系统
**预估：~260 行 Swift**

音频引擎和 UI 乐器选择器都依赖此模块。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Audio/InstrumentCatalog.swift` | SynthVoice/SampleProfile 枚举、InstrumentPreset 定义、13 旋律 + 8 鼓组预设、按类型/引擎筛选 | `InstrumentCatalog.kt` (244行) |

---

### Phase 5：音频引擎 — 合成 & PCM 渲染
**预估：~450 行 Swift**

OfflineAudioEngine 的核心渲染部分，拆出来单独做。这是代码量最大的单文件，拆分降低复杂度。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Audio/AudioRenderer.swift` | renderPcm()：遍历 RenderPlan → 混音 → 归一化输出 ShortArray；波形合成（7 种 voice）；鼓组合成（9 种鼓件）；采样源生成与回放；humanize 逻辑 | `OfflineAudioEngine.kt` 195~558行 |
| `Sources/Audio/AudioTypes.swift` | RenderPlan, RenderedTrack, SampleSource 等数据类型 | `OfflineAudioEngine.kt` 677~708行 |

---

### Phase 6：音频引擎 — 播放 & 导出
**预估：~350 行 Swift**

依赖 Phase 5 的 PCM 渲染结果。iOS 音频播放 API 完全不同，需要仔细实现。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Audio/AudioEngine.swift` | play() 播放 PCM buffer（AVAudioPlayerNode）；stop()；previewNote() 单音试听 | `OfflineAudioEngine.kt` 31~133行 |
| `Sources/Audio/AudioExporter.swift` | exportWav()：PCM → WAV 文件写入 Documents；WAV header 写入 | `OfflineAudioEngine.kt` 135~516行 |
| `Sources/Audio/MidiExporter.swift` | buildMidi()：构建 Format-0 MIDI 字节流，写入文件 | `MidiExporter.kt` (139行) |

---

### Phase 7：哼唱录入
**预估：~430 行 Swift**

独立功能模块。YIN 算法是纯数学；录音需要 AVAudioEngine。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Humming/YinPitchDetector.swift` | YIN 音高检测算法（差分函数、CMND、抛物线插值） | `YinPitchDetector.kt` (82行) |
| `Sources/Humming/HummingRecorder.swift` | AVAudioEngine installTap 录制 PCM，支持进度回调和停止 | `HummingRecorder.kt` (84行) |
| `Sources/Humming/HummingNotationTranscriber.swift` | 录音 PCM → 逐帧音高检测 → 中值平滑 → 事件构建 → 量化为简谱文本 | `HummingNotationTranscriber.kt` (266行) |

---

### Phase 8：ViewModel — 核心 & 文件操作
**预估：~500 行 Swift**

EditorViewModel 很大（1916 行），拆成两个 Phase。此 Phase 包含状态管理框架和文件/片段/轨道操作。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/ViewModel/EditorViewModel.swift` | @Observable class 主体；init 加载快照；applyProject()；analyzeProject()；schedulePersist() | `EditorViewModel.kt` 44~100, 812~965, 982~1015, 1700~1796行 |
| `Sources/ViewModel/EditorViewModel+FileOps.swift` | createNewDraft, saveProject, saveProjectAs, loadSavedProject, deleteSavedProject, renameProject | `EditorViewModel.kt` 74~182, 780~791行 |
| `Sources/ViewModel/EditorViewModel+Sections.swift` | selectSection, addSectionAfterCurrent, deleteCurrentSection, normalizeProjectWithSections, projectWithActiveSection | `EditorViewModel.kt` 187~236, 839~975行 |
| `Sources/ViewModel/EditorViewModel+Tracks.swift` | selectTrack, addTrack, removeTrack, setTrackInstrument, setTrackVolume, toggleMute/Solo, setHumanize, updateNotationText | `EditorViewModel.kt` 255~544行 |

---

### Phase 9：ViewModel — 播放 & 智能功能
**预估：~600 行 Swift**

ViewModel 的另一半。播放控制逻辑最复杂，智能和弦算法代码量也不小。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/ViewModel/EditorViewModel+Playback.swift` | playPlayback, pausePlayback, stopPlayback, buildRenderPlan, buildSectionTimeline, playbackTicker, updatePlaybackCursor | `EditorViewModel.kt` 555~628, 1017~1555行 |
| `Sources/ViewModel/EditorViewModel+SmartChords.swift` | generateSmartChordsForTrack, generateTemplateChordPlan, generateStyleChordPlan, scoreChordCandidate, renderChordBarToken | `EditorViewModel.kt` 273~1424行 |
| `Sources/ViewModel/EditorViewModel+Humming.swift` | startHummingInput, stopHummingInput, 权限处理 | `EditorViewModel.kt` 353~441行 |
| `Sources/ViewModel/EditorViewModel+BubbleEdit.swift` | setPlaybackFromCurrentEvent, auditionCurrentEvent, adjustCurrentEventPitch, transposeAtomicPitchToken, locateEventSourceRange | `EditorViewModel.kt` 630~698, 1557~1698行 |
| `Sources/ViewModel/EditorViewModel+Export.swift` | exportWav, exportMidi, shareWav | `EditorViewModel.kt` 725~778行 |

---

### Phase 10：UI — 顶部控制面板
**预估：~450 行 SwiftUI**

EditorScreen.kt 共 2717 行，按区域拆成 4 个 Phase。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Views/EditorView.swift` | 主页面骨架（NavigationStack + ScrollView + 三大区域） | `EditorScreen.kt` 143~262行 |
| `Sources/Views/TopControlPanel.swift` | 文件菜单（新建/保存/另存为/打开/导出/分享）、工程名显示与重命名、播放控制按钮、进度条、片段管理（切换/增删）、BPM 滑块、调号选择器、拍号选择器 | `EditorScreen.kt` 264~622行 |
| `Sources/Views/ProjectFilesSheet.swift` | 已保存工程列表弹窗（打开/删除） | `EditorScreen.kt` 624~688行 |
| `Sources/Views/Components/KeySignaturePicker.swift` | 调号选择器 | `EditorScreen.kt` 690~722行 |
| `Sources/Views/Components/TimeSignaturePicker.swift` | 拍号分子/分母选择器 | `EditorScreen.kt` 724~789行 |

---

### Phase 11：UI — 简谱编辑器
**预估：~550 行 SwiftUI**

功能最密集的 UI 区域：文本编辑、气泡模式、快捷面板、哼唱控制。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Views/EditorTabView.swift` | 三视图 Tab 容器（简谱/卷帘/五线谱）、轨道快速选择器 | `EditorScreen.kt` 791~914行 |
| `Sources/Views/JianpuEditor.swift` | 简谱文本编辑 TextField、气泡模式（音符可视化横排）、哼唱录入按钮与进度条、和弦快捷按钮（根音选择+和弦模板）、鼓点模板与快速插入、力度记号快捷按钮、语法诊断列表、文本/气泡模式切换 | `EditorScreen.kt` 916~1369行 |
| `Sources/Views/SmartChordSheet.swift` | 智能和弦生成弹窗（模板进行 / 风格智能选择） | `EditorScreen.kt` 1371~1466行 |
| `Sources/Views/NotationHelpSheet.swift` | 简谱编辑规则帮助弹窗 | `EditorScreen.kt` 1468~1599行 |

---

### Phase 12：UI — 卷帘 & 五线谱
**预估：~600 行 SwiftUI**

Canvas 绘图代码量大，坐标计算逻辑可参考但绘图 API 需重写。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Views/PianoRollView.swift` | Canvas 绘制：网格线、小节线、音符矩形、播放光标、横向滚动 | `EditorScreen.kt` 1601~1711行 |
| `Sources/Views/StaffView.swift` | Canvas 绘制：五线谱系统（分行折叠）、谱号/拍号/调号标注、音符符头（空心/实心）、符干/符尾/附点、休止符、连音弧线、加线、播放光标 | `EditorScreen.kt` 1713~2717行（约 1000 行） |

---

### Phase 13：UI — 轨道管理面板
**预估：~400 行 SwiftUI**

每个轨道一张卡片，包含完整的参数控制。

| iOS 文件 | 说明 | 参考 Android 文件 |
|----------|------|------------------|
| `Sources/Views/TrackDock.swift` | 轨道列表（Card 展示）、Mute/Solo 切换、音量 Slider、移调 Stepper (±36)、乐器选择（引擎+音色 Picker）、Humanize 开关+程度 Slider、添加轨道按钮（旋律/和弦/鼓组）、删除轨道 | `EditorScreen.kt` 中 TrackDock 相关部分 + `EditorViewModel.kt` UI 辅助函数 |

---

## 文件结构总览

```
app-ios/Sources/
├── VibeMusicApp.swift                          ← 已创建
├── Models/
│   ├── MusicModels.swift                       ← Phase 1
│   └── EditorState.swift                       ← Phase 1
├── Notation/
│   ├── NotationParser.swift                    ← Phase 2
│   ├── NotationCompiler.swift                  ← Phase 2
│   └── PitchMapper.swift                       ← Phase 2
├── Data/
│   ├── ProjectRepository.swift                 ← Phase 3
│   └── ProjectFactory.swift                    ← Phase 3
├── Audio/
│   ├── InstrumentCatalog.swift                 ← Phase 4
│   ├── AudioTypes.swift                        ← Phase 5
│   ├── AudioRenderer.swift                     ← Phase 5
│   ├── AudioEngine.swift                       ← Phase 6
│   ├── AudioExporter.swift                     ← Phase 6
│   └── MidiExporter.swift                      ← Phase 6
├── Humming/
│   ├── YinPitchDetector.swift                  ← Phase 7
│   ├── HummingRecorder.swift                   ← Phase 7
│   └── HummingNotationTranscriber.swift        ← Phase 7
├── ViewModel/
│   ├── EditorViewModel.swift                   ← Phase 8
│   ├── EditorViewModel+FileOps.swift           ← Phase 8
│   ├── EditorViewModel+Sections.swift          ← Phase 8
│   ├── EditorViewModel+Tracks.swift            ← Phase 8
│   ├── EditorViewModel+Playback.swift          ← Phase 9
│   ├── EditorViewModel+SmartChords.swift        ← Phase 9
│   ├── EditorViewModel+Humming.swift           ← Phase 9
│   ├── EditorViewModel+BubbleEdit.swift        ← Phase 9
│   └── EditorViewModel+Export.swift            ← Phase 9
└── Views/
    ├── EditorView.swift                        ← Phase 10
    ├── TopControlPanel.swift                   ← Phase 10
    ├── ProjectFilesSheet.swift                 ← Phase 10
    ├── Components/
    │   ├── KeySignaturePicker.swift            ← Phase 10
    │   └── TimeSignaturePicker.swift           ← Phase 10
    ├── EditorTabView.swift                     ← Phase 11
    ├── JianpuEditor.swift                      ← Phase 11
    ├── SmartChordSheet.swift                   ← Phase 11
    ├── NotationHelpSheet.swift                 ← Phase 11
    ├── PianoRollView.swift                     ← Phase 12
    ├── StaffView.swift                         ← Phase 12
    └── TrackDock.swift                         ← Phase 13
```

## 执行顺序与依赖关系

```
Phase 1 (模型)
  ↓
Phase 2 (解析引擎) ← 依赖 Phase 1
  ↓
Phase 3 (持久化) ← 依赖 Phase 1
Phase 4 (乐器) ← 依赖 Phase 1
  ↓
Phase 5 (合成渲染) ← 依赖 Phase 1, 4
  ↓
Phase 6 (播放/导出) ← 依赖 Phase 5
Phase 7 (哼唱) ← 依赖 Phase 2 (转简谱需要)
  ↓
Phase 8 (ViewModel 核心) ← 依赖 Phase 1~7
  ↓
Phase 9 (ViewModel 高级) ← 依赖 Phase 8
  ↓
Phase 10~13 (UI) ← 依赖 Phase 8, 9（可并行开发不同 UI 区域）
```

## 里程碑检查点

| 完成到 Phase | 可验证效果 |
|-------------|-----------|
| Phase 1~3 | 能创建/保存/加载工程（无 UI，单元测试验证） |
| Phase 1~6 | 能在代码中构建 RenderPlan 并播放声音、导出 WAV/MIDI |
| Phase 1~9 | ViewModel 完整可用，所有业务逻辑就绪 |
| Phase 1~13 | 功能完整的 iOS app，与 Android 版功能对齐 |
