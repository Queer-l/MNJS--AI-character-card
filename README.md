# MNJS（模拟角色）

MNJS 是一款本地优先、开源免费的跨端 AI 角色对话与小说创作工作台，支持 Windows（Electron 解压即用，无需 Java）与 Android（WebView + 原生桥接）双端本地运行。使用前需在应用内自行配置模型服务。

## 下载与安装

- **Windows x64**：解压 ZIP 后直接运行 `MNJS.exe`，内置 Node.js 原生 `fetch` 请求模型，**开箱即用、无需安装 Java**。[下载 Windows 便携包](https://github.com/Queer-l/MNJS--AI-character-card/releases/latest/download/MNJS-windows-x64.zip)
- **Android 12 或更新版本**：下载并安装 APK，设备需使用新版 Android System WebView。[下载 Android APK](https://github.com/Queer-l/MNJS--AI-character-card/releases/latest/download/MNJS-android.apk)

历史版本见 [GitHub Releases](https://github.com/Queer-l/MNJS--AI-character-card/releases)。

## 核心功能

- **角色卡对战**
  - 在「应用广场 → 角色卡对战」搜索并选择双方角色。模型可根据角色设定生成属性和四个技能，未配置模型或生成失败时可使用本地预设。
  - 对局在本地按速度顺序结算，支持技能冷却、护盾、吸血和可跳过的出招动画。Android 进入对局时自动横屏，离开时恢复原方向设置。
  - 使用模型开局时，双方名称、简介、标签与设定会发给我方角色所用的模型。格式异常时先在本机校正，仍不符合要求时最多追加一次模型修复，可能产生额外费用。

- **谁是卧底**
  - 从应用广场进入六人局，搜索邀请最多 5 张角色卡，空位由系统补齐。5 名平民同词，1 名卧底拿相关词。每轮描述词语、投票淘汰，卧底留到最后 3 人即获胜。平票由非候选人加投一次，仍平票或全员平票则抽签。
  - 默认离线，支持出局观战和上次对局续玩。开启 AI 后，每次发言和投票按角色独立请求，发送各自的词、部分角色设定、座位和公开记录。模型格式异常时最多追加一次修复，仍不可用时由本机补齐。

- **多协议模型接入与流式输出**
  - 支持 OpenAI 兼容（`/chat/completions`）、OpenAI Responses（`/responses`）、Anthropic（`/messages`）三种协议，内置连接测试与结构化输出自动降级（`json_schema` → `json_object` → 纯文本）。
  - 支持实时流式打字机回复，并在「设置 → 外观与通用 → 编辑通用设置」中开放 `Temperature`、`Top-P`、`最大输出 Token` 与回复字数限制。
- **混合上下文记忆与对话控制**
  - 每段会话维护独立的「短期总结」「长期总结」与「前置提示词」，支持配置「保留最近 N 轮原文（默认 4 轮）+ 总结」混合上下文。
  - 对话页提供右侧可折叠「实时记忆与设定」抽屉；支持轻量 Markdown 戏剧排版、编辑用户消息重试、长按/右键重新生成、多回复候选切换与分出新对话。
- **角色卡创作与 SillyTavern V2 兼容**
  - 3:4 全出血海报式角色卡画廊，支持搜索、标签胶囊筛选、收藏与置顶。
  - 启用模型后可使用「AI 随机抽卡」与「AI 补全」（内置 JSON 自动修复与手动重试）。
  - 支持单张 **PNG 角色卡（Character Card V2 `chara` 元数据）** 与 JSON 角色卡一键导入导出。
  - 内置 **8 款全年龄段黑发角色头像**与 **6 款风格聊天背景**，并支持为每张角色卡单独配置 **6 种气泡样式 + 自定义配色**（含实时预览）。
- **角色扮演进阶与沉浸体验**
  - **用户人设（Persona）**：在「设置 → 用户人设」维护多套「我是谁」设定，开新对话一键带入。
  - **世界书（Lorebook）**：为角色添加关键词触发词条，仅在对话命中关键词时动态注入设定。
  - **多开场白**：支持为同一角色设置多条不同剧情线的备用开场白。
  - **背景音乐（BGM）**：内置 3 首无缝循环默认配乐（雾港星夜 / 暖光钢琴 / 雨夜书房），桌面端支持上传自定义 MP3/WAV/OGG/M4A/FLAC 背景音乐并在对话页调节音量。
  - **语音朗读（TTS）**：支持免配置系统语音与 OpenAI 兼容 `/audio/speech` 接口，角色可绑定专属音色。
- **书架与小说创作**
  - 对话页一键「导出小说」到「书架」，支持从原对话续更、记录阅读进度条、修改章名与 **AI 润色本章**。
  - 阅读器支持字号、行距、深色/护眼/纸张主题、无衬线/衬线体切换与章内搜索，支持导出 **TXT / Markdown / EPUB 3**。
- **全局多主题与数据维护**
  - 在「设置 → 外观与通用」支持一键切换 **森野深绿 / 暗夜微光 / 暖纸浅色** 三套全局主题。
  - 在「设置 → 数据与维护」支持工作区备份导入导出（含关联图片，不含加密 API Key）以及一键清理未使用的冗余图片与音频。

## 快速开始

1. 打开左侧栏 **「设置 → 模型配置」**，选择接口格式，填写供应商地址、模型名称与 API Key。
2. 点击 **「测试连接」**，验证通过后点击 **「启用」**。
3. 公开发布包首次启动时角色列表为空。前往 **「角色卡」** 创建或导入 PNG/JSON 角色卡，点击 **「开始对话」** 即可体验。

## 本机数据与隐私

- 所有角色卡、会话、书架、人设、草稿与配置均保存在本机应用数据目录：`workspace.json` 存储工作区数据，`role-images/` 存储角色图片，`role-audio/` 存储自定义背景音乐。
- API Key 在 Windows 上由 Electron `safeStorage` 加密，在 Android 上由 Android Keystore（AES-GCM）加密。换设备迁移时请重新填写 API Key。
- Git 会忽略本机的 `desktop/role-packs/`、`android/starter-roles.json`、`role-images/`、`role-audio/`、`workspace.json` 及其备份。

## 项目目录结构

```text
├── shared/
│   ├── core/          # 双端共享核心逻辑：store.mjs、workspace.mjs、formats.mjs（PNG V2 / EPUB）
│   ├── web/           # 双端共享界面与内置资源：index.html、style.css、ui.js、bgm/、presets/
│   └── java/          # Android 与独立引擎共用的 Java 模型协议：ModelProtocol.java、Json.java
├── desktop/           # Windows Electron 桌面端壳、原生 fetch 模型客户端与打包脚本
└── android/           # Android WebView 壳、NativeBridge 原生桥接与无 Gradle 构建脚本
```

## 从源码运行与构建

- Windows 端使用 Electron，运行与打包命令见 [Windows 说明](desktop/README.md)。
- Android 端使用 WebView 和原生桥接，SDK 要求与构建命令见 [Android 说明](android/README.md)。

## 通过 GitHub Actions 发布

1. 同步更新桌面端两个 package 文件的版本、Android 的 `versionName` 和递增的 `versionCode`。提交后为该提交创建 `vX.Y.Z` 标签。
2. 从同一提交在本机签名构建 Android 包，在 GitHub Releases 中为该标签保存草稿并附上 `MNJS-android.apk`。请勿提交签名密钥。
3. 推送标签后，`MNJS release` 自动测试、打包 Windows 版，校验 APK 的签名、应用 ID 和版本，更新 Windows ZIP 与 `SHA256SUMS.txt`。三个附件验证通过后发布为最新正式版。
4. 如果先推送标签，工作流会将 Windows 包保存到草稿。补齐 APK 后，在 [Actions](https://github.com/Queer-l/MNJS--AI-character-card/actions/workflows/release.yml) 从 `main` 手动运行，输入同一标签并勾选发布。未勾选时仅更新草稿。重跑不会修改已经公开的版本。
