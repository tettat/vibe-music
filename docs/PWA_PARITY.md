# PWA 对齐与验收

本次交付版本为 `app-pwa` 0.2.0。以当前本机源码为依据，Android 是功能最完整的一端；PWA 的主要编辑流程以它为基准。iOS 已有完整的音乐编辑器，但尚未包含 Android 最近加入的独立录音音轨。

## 对齐基准

| 范围 | Android / iOS 现状 | 本次 PWA |
| --- | --- | --- |
| 页面层级 | 顶部控制、片段、速度/调号/拍号、轨道选择、三个谱面、轨道坞 | 保持同样的操作顺序；宽屏将轨道坞放在右侧，手机将其放在谱面下方，内部音轨横向滚动 |
| 工程管理 | 新建、保存、另存为、版本、打开/删除、本地恢复 | 已实现，自动草稿与具名保存分开；导出可包含原始音频的 `.vibe` 工程 |
| 片段 | 复制当前片段新增，各段独立音轨及音乐参数，播放跟随 | 已实现；停止返回工程起点及首片段 |
| 简谱 | 文本、气泡、光标插入、诊断、试听、音高调整 | 已实现；连音调整同时修改关联 token，提供撤销/重做 |
| 解析 | 升降/还原、八度、休止、分组、和弦、时值、连音、力度及渐强渐弱 | 参照共享 Kotlin 解析器和编译器移植并测试 |
| 辅助编曲 | 快捷和弦、鼓点、模板和弦、风格智能和弦 | 已实现，模板和评分规则参照 Android |
| 谱面 | 简谱、卷帘、五线谱 | 已实现；卷帘有缩放/横滚/播放游标，五线谱使用 VexFlow 排版，支持休止、和弦、连音和换行 |
| 乐器与混音 | 合成/采样、13 种旋律乐器、4 种鼓组、静音/独奏、音量、声像、移调、随机扰动 | 已实现；混音控制可在播放中调整 |
| 哼唱转谱 | 两端均有录音识谱；iOS 导入音频主要用于识谱 | 麦克风和文件导入均可转谱，YIN 检测在本地 Worker 中完成 |
| 独立音频轨 | Android 最近加入；当前 iOS 模型还没有此轨道类型 | 支持文件导入、直接录音及伴奏录音；波形拖动、正负偏移、数值输入、50ms 微调和拍点对齐 |
| 输出 | 原生 WAV/MIDI 导出能力 | 立体声 WAV、MIDI、工程备份；系统不支持文件分享时回退下载 |
| 主题 | 原生主题适配 | 跟随系统明暗模式，覆盖谱面和波形 |
| 安装与离线 | 原生应用 | Manifest、应用资源预缓存、IndexedDB 工程/音频、安装入口和更新提示；更新前保存草稿 |

原生源码没有实现三个谱面之间的整页左右滑动，主要是点击标签切换以及轨道/片段横向滚动。PWA 额外加入左右滑动切谱面：文本框、按钮、滑块和音频拖动不触发切页；卷帘等横向内容优先滚动，抵达边缘后才允许切页。竖向页面滚动保留。

## 手机视觉对齐（2026-09-06）

以项目内 `screenshots/01_main_editor.png`、`02_piano_roll.png`、`03_staff_view.png` 及对应的深色截图作为视觉参考，并核对 iOS 的 `TopControlPanel.swift`、`TrackDock.swift`、`VibePalette.swift` 和 Android 的 `EditorScreen.kt`。截图是 iPhone 版本；Android 源码使用同组重点色和横向轨道排列。

- 手机恢复斜体 `VibeMusic` 字标及珊瑚色重点控件，文件、工程名和播放控制同排；撤销/重做保留为次要操作。
- 三个谱面采用原生风格的分段标签。简谱采用无框稿纸式编辑区、根音快捷行和包含实际 token 的和弦按钮，文本/气泡切换移到编辑区底部。
- 音轨改为横向滚动的固定宽度面板，未选中的音轨也展示完整控制项。切换当前音轨时只调整音轨区的横向滚动，不强制滚动整个页面。
- 移动端输入框使用不小于 16px 的文字；检查窄屏长工程名、录音弹窗、明暗主题和横向内容的边界。
- 卷帘使用原生的蓝色/珊瑚色音轨配色，加大手机音符行高并标注音名；深色高亮音符使用深色字，避免浅底浅字。
- 桌面继续使用宽屏编辑器与右侧轨道坞。移动端样式集中在 `app-pwa/src/app/NativeMobile.css`，不修改工程结构或音频算法。

这是以截图为依据的手机交互与版式对齐，不仿制系统状态栏，也不声称与原生逐像素一致。

## 刻意保留的 Web 差异

- 不强制让桌面用户使用手机窄列布局；主要命令、三个谱面和数据模型保持一致。
- 五线谱的字体、断行和绘制由 VexFlow 负责，不追求原生截图逐像素复制。
- 音色采用 Web Audio 合成及程序生成采样，对齐乐器类别和控制项，但不与原生 PCM 逐采样相同。
- 停止播放按 iOS 行为返回首片段起点并退出气泡模式；“从这里播放”设置起点，未播放时等待用户点击播放，正在播放时从新位置继续。
- MIDI 不包含录音波形，界面会说明；包含人声的混音应导出 WAV，继续编辑则导出 `.vibe`。
- 兼容旧 PWA 草稿和原生工程 JSON 的基础音乐数据。原生 JSON 中引用的私有目录音频不会凭空迁移，需要重新导入音频；`.vibe` 是 PWA 的便携工程格式，不声称原生能直接打开。

## 已完成验证

在本机系统 Google Chrome 上运行，不下载额外浏览器。移动端为 Chromium 视口和真实 CDP 触摸事件模拟，不等同于真机验收。

- `pnpm build`：TypeScript 检查与正式构建通过；PWA 预缓存包含三个谱面资源。VexFlow 分块较大，采用按需加载，构建仍有包体积提示。
- `pnpm test`：13 项通过，覆盖原生简谱样例、连音/力度、鼓组、片段时间线、旧数据迁移、音轨偏移、和弦、MIDI 和哼唱识别。
- `pnpm test:e2e`：14 项通过，覆盖主要编辑流程、撤销、保存恢复、播放/暂停/停止、音频偏移、WAV/MIDI/工程往返、混音、模拟麦克风、离线、深色与触摸手势，并补充原生手机布局、横向轨道、快捷和弦与窄屏弹窗检查。
- 已解码和播放验证 WAV、M4A/AAC、FLAC，以及模拟麦克风产生的 WebM/Opus。压缩格式测试用系统 `afconvert` 生成小文件，仅在 macOS 运行。
- WAV 检查包括立体声输出及 1.25 秒音轨偏移对应的首个非静音采样位置。
- 检查桌面及 320、390、440、768px 视口，无页面水平溢出；卷帘/五线谱有非空画布检查及截图检查。
- 断网后重新加载，恢复本地音频、切换全部谱面并播放的流程通过。
- `pnpm audit --prod`：未发现已知漏洞。

## 平台边界与剩余验收

- 尚未在真实 Android Chrome 安装态及 iPhone Safari/主屏幕安装态测试。需要真机验收权限弹窗、音频中断、外接耳机、录音延迟、后台/锁屏行为和系统分享。
- 文件选择器接受 MP3、AAC/M4A、WAV、OGG/Opus、FLAC、WebM、AIFF 等候选格式；能否导入取决于浏览器能否解码文件内部编码，不保证仅凭扩展名即可播放。失败会显示提示，不会生成空音轨。未把未测编码宣称为全平台支持。
- 录音包含可手动校正的时间偏移，但不保证自动抵消所有设备输入/输出延迟。没有把伴奏回送到麦克风监听。
- 浏览器有存储配额和清理策略。工程保存在当前浏览器和站点的本地存储中；建议用 `.vibe` 做可携带备份。
- 当前保护上限为单个导入音频 150MB/10 分钟、项目渲染 20 分钟、直接录音 3 分钟、哼唱识别 15 秒。
- 当前已发布 HTTPS 正式站点 https://vibe-music-pwa.netlify.app/ 。手机局域网普通 HTTP 不满足麦克风与 PWA 的安全上下文要求；`localhost` 可用于本机测试。线上发布不等同于真实手机录音/安装态验收。

## 运行

```bash
cd app-pwa
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm test:e2e
pnpm preview --host 0.0.0.0 --port 5174 --strictPort
```

使用 `http://localhost:5174/` 查看正式预览。开发时可用 `pnpm dev`，但不要用开发服务器验收 Service Worker 离线功能。依赖统一由 `pnpm-lock.yaml` 锁定，Netlify 构建也使用 pnpm。

## 主要参考与实现

- Android：`app-android/.../EditorScreen.kt`、`EditorViewModel.kt`、`InstrumentCatalog.kt`、`OfflineAudioEngine.kt`、`HummingNotationTranscriber.kt`。
- iOS：`app-ios/Sources/Views/EditorView.swift`、`EditorTabView.swift`、`TrackDock.swift`、`Models/MusicModels.swift` 及 `ViewModel/*`。
- 共享原生规则：`core/notation/src/main/kotlin/com/vibemusic/core/notation/`。
- PWA：`src/domain/` 为模型/解析/时间线/和弦，`src/audio/` 为混音/录音/输出，`src/storage/` 为草稿/工程/音频，`src/app/` 为交互及三个谱面。


## iOS 体验 + 原生功能并集（2026-10-08）

本轮基准是当前本机 iOS / Android 源码，而不是迁移规划中的待办；原生端均未修改。

### 本轮修改

- 手机恢复 iOS 三块圆角卡片（顶部 16px、谱面及音轨 20px）、12px 外边距、暖色渐变背景及 `VibePalette` 的明暗色。
- 播放/暂停/停止、规则入口采用文字标签；快捷音轨显示类型。保留撤销、重做、拖动播放进度、安装及备份能力，不为了复刻截图而删除 Web/Android 功能。
- 工程列表、规则、音符操作、智能和弦和录音使用底部 sheet；命名及删除确认仍为居中 alert。sheet 有滚动、高度约束及安全区留白；不声称实现原生拖拽半屏 detent 或触觉反馈。
- 停止显式回文本模式，切换音轨重置根音/选中音符；播放期间不叠加音符试听。“从这里播放”对齐原生的设置起点语义。
- 修复原生 `displayTransposeSemitone` 在工程导入、片段切换、存储和编译时的丢失。该字段是原生调号的音高映射，不与调号偏移重复相加；旧 PWA 工程缺省仍使用调号偏移，改调号会重新按调号映射。
- 鼓声按 Android `drumWaveSample` 的鼓件分类和公式移植：修复通鼓误作底鼓、拍手误作军鼓；采样电子/Trap 引擎使用电子 profile。补充鼓组 MIDI program 及采样 Trap 标签，不把两种引擎仅当成显示状态。

### 功能并集核对

| 原生能力 | PWA 对应位置 | 状态 / 边界 |
| --- | --- | --- |
| 新建、命名、另存、版本、打开、删除、自动恢复 | App / projectStore | 已有；PWA 新建保留旧工程，较原生丢弃草稿更保守 |
| 分段复制新增、删除、各段音乐参数、播放跟随 | project / useEditor | 已有；停止回首段 |
| 简谱解析、文本/气泡、快捷和弦/力度/鼓点 | notation / NotationEditor | 已有；停止及起点操作本轮对齐 |
| 音符试听、半音/八度调整、连音联动 | NotationEditor | 已有；播放中抑制试听 |
| 卷帘、五线谱、多音轨及游标 | ScoreViews | 已有；五线谱绘制实现不同 |
| 智能和弦模板/风格 | smartChords / SmartChordModal | 已有 |
| 13 种旋律音色 × 合成/采样、4 类鼓组 × 引擎 | instruments / TrackDock | 已有；本轮补鼓件及引擎差异，波形不保证逐采样相同 |
| 音轨增删、音量、移调、人性化、静音/独奏 | TrackDock / engine | 已有；额外支持声像 |
| iOS/Android 哼唱录入和导入转谱 | recorder / transcribe worker | 已有；自动化麦克风是模拟设备 |
| Android 独立录音轨、音频导入、偏移 | recorder / AudioTrackEditor | 已有；另有伴奏录音、波形拖动及拍点对齐 |
| WAV/MIDI 导出、WAV 分享 | engine / midi / App | 已有；分享受浏览器系统能力约束 |
| 离线编辑与持久化 | Service Worker / IndexedDB | Chrome 断网流程验证；原生私有音频路径不能直接迁移 |

### 验证与未完成项

本轮新增原生映射导入/片段/MIDI回归、鼓件和鼓组 program/引擎区别测试，以及 iOS 卡片、sheet、起点设置、停止回文本和 Android 音频入口的浏览器测试。触摸回归选择非按钮的标题区，避免更宽的“规则”按钮拦截测试手势。

仍需真实 iPhone Safari / 主屏幕安装态及 Android Chrome 真机验证：软键盘遮挡、麦克风权限、录音延迟、音频中断、锁屏/后台和系统分享。当前桌面继续宽屏布局；不伪造系统状态栏。已部署独立公网 HTTPS 站点；未宣称三端工程包含私有音频时可无损互通。


## Netlify 正式发布（2026-10-08）

- 正式地址：https://vibe-music-pwa.netlify.app/
- Site ID：`412619de-647c-48be-9d9e-dcd60598ea0c`
- 首次 PWA 正式 Deploy ID：`6ac75451454967251671514c`
- 新建独立站点，没有改动 `vibe-music-privacy` 的隐私/支持页面。
- 根目录通过 `netlify link` 绑定新站点，`.netlify/state.json` 已由现有 ignore 规则排除。
- 发布仅上传 `app-pwa/dist`，不上传仓库源码、原生构建和本地工程数据。
- 本次是手动 CLI 正式发布，没有新增 Git 自动部署集成。

后续发布：

```bash
# From the repository root
cd app-pwa
pnpm test
pnpm build
pnpm test:e2e
cd ..
netlify deploy --prod --no-build --dir app-pwa/dist --site 412619de-647c-48be-9d9e-dcd60598ea0c
```

线上检查通过：首页编辑器、iOS 卡片样式、播放/停止操作、卷帘、五线谱、Service Worker 控制、断网重新加载及草稿恢复；未捕获页面 JS 异常。Manifest、SW、图标和 SPA fallback 返回 200，主要 JS/CSS 与本机构建逐字节相同；HTML/SW 为 no-cache，带 hash 的资源长期缓存。Netlify 默认注入公共品牌 HUD，线上 HTML 因而不与本地 HTML 完全相同。

HTTPS 已满足浏览器安全上下文前提，但本次线上验证仍为本机 Chrome 手机视口，不取代 iPhone/Android 真机录音、后台与分享验收。
