<p align="center">
  <img src="shared/web/mnjs-icon.png" width="88" height="88" alt="MNJS 应用图标">
</p>

<h1 align="center">MNJS · 模拟角色</h1>

<p align="center">
  创建角色，和他们对话，把故事整理成可以带走的电子书。
</p>

<p align="center">
  <a href="https://github.com/Queer-l/MNJS--AI-character-card/releases/latest/download/MNJS-windows-x64.zip"><strong>下载 Windows 版</strong></a> ·
  <a href="https://github.com/Queer-l/MNJS--AI-character-card/releases/latest/download/MNJS-android.apk"><strong>下载 Android 版</strong></a> ·
  <a href="https://github.com/Queer-l/MNJS--AI-character-card/releases">版本记录</a> ·
  <a href="https://github.com/Queer-l/MNJS--AI-character-card/tree/main/cards/characters">浏览角色卡</a>
</p>

MNJS 是一款本地优先的 AI 角色对话与小说创作工具。角色卡、会话和书架保存在设备上。使用 AI 对话需要自行配置模型服务，也可以先离线阅读教程、编辑角色卡或玩一局「谁是卧底」。

## 安装与首次对话

| 平台 | 安装方式 |
| --- | --- |
| Windows x64 | 完整解压 ZIP，打开 `MNJS` 文件夹，运行 `MNJS.exe`。无需安装 Java。 |
| Android 12 及以上 | 下载并安装 APK，保持 Android System WebView 为较新版本。 |

1. **连接模型**　进入「设置 → 模型配置」，选择接口格式，填写服务地址、模型名称和 API Key。点击「测试连接」，通过后点击「启用」。
2. **添加角色**　打开「应用广场」，选择「创建角色卡」或「导入角色卡」。支持 PNG 和 JSON 文件。
3. **开始对话**　在「角色卡」中打开角色，点击「开始对话」。如果想设定自己的身份，可以先在「设置 → 用户人设」中创建人设。

> **首次打开时，角色列表为空是正常的。** 安装包不包含仓库中的 [角色卡目录](https://github.com/Queer-l/MNJS--AI-character-card/tree/main/cards/characters)。选择一张 PNG，点击 GitHub 的 **Download raw file** 下载原文件，再导入 MNJS。截图或重新压缩图片可能丢失角色设定。

## 从角色卡到一本书

### 01　设定角色与世界

- 导入或导出 SillyTavern Character Card V2 角色卡。PNG 的 `chara` 元数据保存角色设定。角色多了，可以用标签、搜索、收藏和置顶整理。
- 用「AI 随机抽卡」生成角色，或用「AI 补全」完善已有设定。为同一角色写下不同开场白，用世界书关键词触发相关背景。
- 为角色分别设置聊天背景、气泡样式、文字颜色、背景音乐和朗读音色。桌面端还可以导入自己的音乐。

### 02　调整剧情与记忆

每段会话都有独立的前置提示词、短期总结和长期总结。点击输入框下方右侧的「＋ → 记忆管理」即可查看和编辑。以下是开发版的记忆机制。

- **先回复，再整理。** Windows 和 Android 会在服务商支持流式输出时逐步显示正文。完整回复通过校验后立即保存，无需等待总结。
- 默认每 **4 轮** 在后台单独请求一次模型，合并旧总结和未整理的对话，可能产生额外费用。每批最多 20 轮，原文约 32000 字符，保留完整轮次。可以在记忆管理中查看进度、立即整理一批或重试。总结失败不影响已保存的对话。
- 默认携带最近 **4 轮原文**，未整理的对话也会尽量保留。超过原文预算时优先保留最近的完整轮次，至少保留一轮待整理原文，并在自动整理开启时提前触发总结。裁剪只影响模型请求，本地记录仍完整保留。
- 在「设置 → 外观与通用 → 编辑通用设置」中调整自动总结间隔、保留轮数和历史原文预算。总结间隔设为 0 可关闭自动请求。保留轮数设为 0 仍会发送未整理的内容。预算按字符估算，不包括角色设定、世界书、总结和本次输入，无法保证符合所有模型的 Token 上限。

想试试另一种剧情走向时，长按或右键点击消息，可以编辑后重试、重新生成或切换候选回复。想保留原来的故事线，可以分出新对话。

### 03　整理章节与导出

在对话页点击「导出小说」，到「应用广场 → 书架」打开作品。可以从原对话续更、修改章名、用 AI 润色本章，最后导出 **TXT、Markdown 或 EPUB 3**。

阅读器会记住进度，支持章内搜索、字体、字号、行距和阅读主题。第一次使用时，可以先读书架里的《MNJS 使用教程手册》。

## 应用广场

| 分类 | 应用入口 |
| --- | --- |
| 创作工具 | 创建角色卡 · 导入角色卡 · 导出角色卡 |
| 阅读空间 | 书架 |
| 娱乐游戏 | 角色卡对战 · 狼人杀 · 谁是卧底 · 随机转生 · 次元朋友圈 |

`main` 分支支持按应用名或分类即时搜索，也可以先选分类再搜索。**v0.4.8** 使用平铺布局，未包含次元朋友圈。

「次元朋友圈」需要至少一张角色卡和已启用的全局模型。打开时随机抽取最多 5 张卡，一次生成 20 条今日动态，按本地时间倒序展示。每次刷新显示下 5 条，看完第 4 组后再刷新才会重新抽卡生成。同一角色可多次发帖。暂时离开页面会保留进度，重启应用、跨日或删除入选角色后重新进入会开始新一轮。

在「随机转生」选择轮盘，点击「分享模板」保存 JSON 或 PNG 原文件。接收方可用「导入模板」预览轮盘选项和分支，确认后即可在「自创轮盘」中开始模拟。

社区插件在 GitHub 仓库单独分发。使用支持插件的 MNJS 版本，从仓库下载对应平台的 JSON 文件，再进入「应用广场 → 插件管理」导入。 [社区插件与开发指南](extensions/README.md)

以上五款官方插件随两端预装。可以从「娱乐游戏」或「插件管理」打开，原有存档可继续使用。

<details>
<summary>角色卡对战和谁是卧底怎么玩？</summary>

**角色卡对战**　搜索并选择双方角色，使用本地预设或让模型生成属性和四个技能。对局在本地按速度顺序结算，支持技能冷却、护盾、吸血和跳过动画。Android 进入对局时自动横屏，离开后恢复原方向。

**谁是卧底**　六人局默认离线，可邀请最多五张角色卡，空位由系统补齐。五名平民拿到相同的词，一名卧底拿到相关词。每轮描述、投票、淘汰，卧底留到最后三人即获胜。平票时由非候选人加投一次，仍平票或全员平票则抽签。支持出局观战和续玩。

</details>

## 模型与数据

| 接口格式 | 请求路径 |
| --- | --- |
| OpenAI 兼容 | `/chat/completions` |
| OpenAI Responses | `/responses` |
| Anthropic | `/messages` |

支持流式回复。在「设置 → 外观与通用 → 编辑通用设置」中可调整 Temperature、Top-P、最大输出 Token 和回复字数。朗读可以使用系统语音，也可配置兼容 OpenAI 的 `/audio/speech` 服务。

**哪些内容会发送给模型？** 使用在线服务时，相关输入会发送给你配置的服务商。对话请求可能包含角色设定、人设、命中的世界书词条、近期消息和总结。使用在线朗读时，朗读文本会发送给语音服务商。

- 对战使用 AI 生成属性时，双方名称、简介、标签和设定会发给我方角色使用的模型。
- 谁是卧底开启 AI 后，每位角色独立请求发言和投票，内容包括该角色的词、部分设定、座位和公开记录。
- 这两种玩法遇到模型返回格式异常时，每次生成最多追加一次修复请求，可能产生额外费用。
- 次元朋友圈会发送本地日期和时间、入选角色的临时编号、姓名、简介、设定前 2400 字和开场白前 300 字。头像在本地显示。格式校验失败后可手动重试。

**如何换设备？** 在「设置 → 数据与维护」导出工作区备份，在新设备上导入。备份包含关联图片，请妥善保管。API Key 不随备份迁移，需要重新填写。

<details>
<summary>本机存储位置与密钥保护</summary>

应用数据目录中的 `workspace.json` 保存工作区，`role-images/` 保存角色图片，`role-audio/` 保存自定义背景音乐。Windows 使用 Electron `safeStorage` 加密 API Key，Android 使用 Android Keystore 和 AES-GCM。

</details>

## 开发与构建

[Windows 开发说明](desktop/README.md) · [Android 开发说明](android/README.md) · [发布工作流](.github/workflows/release.yml)

| 目录 | 内容 |
| --- | --- |
| [shared/core](shared/core/) | 双端共用的工作区、角色卡格式、电子书导出与游戏逻辑 |
| [shared/web](shared/web/) | 共享界面、主题、背景音乐和预设资源 |
| [shared/java](shared/java/) | Java 模型协议与 JSON 处理 |
| [desktop](desktop/) | Electron 桌面端、模型客户端和 Windows 打包脚本 |
| [android](android/) | WebView、原生桥接和 Android 构建脚本 |
| [extensions](extensions/) | 社区插件包与开发指南，随 Git 克隆获取，排除在应用安装包和 `git archive` 之外 |
| [cards](https://github.com/Queer-l/MNJS--AI-character-card/tree/main/cards) | 单独分发的角色卡，随 Git 克隆获取，排除在应用安装包和 `git archive` 之外 |

使用与发布工作流一致的 Node.js 24，在仓库根目录运行以下命令。

```sh
npm ci --prefix desktop
npm --prefix desktop run check
node --test "shared/tests/*.test.mjs"
npm --prefix desktop start
```

<details>
<summary>维护者指南 · 通过 GitHub Actions 发布正式版</summary>

1. 同步更新桌面端两个 package 文件的版本、Android 的 `versionName` 和递增的 `versionCode`。提交后为该提交创建 `vX.Y.Z` 标签。
2. 从同一提交在本机签名构建 Android 包，在 GitHub Releases 中为该标签保存草稿并附上 `MNJS-android.apk`。请勿提交签名密钥。
3. 推送标签后，`MNJS release` 自动测试、打包 Windows 版，校验 APK 的签名、应用 ID 和版本，更新 Windows ZIP 与 `SHA256SUMS.txt`。三个附件验证通过后发布为最新正式版。
4. 如果先推送标签，工作流会将 Windows 包保存到草稿。补齐 APK 后，在 [Actions](https://github.com/Queer-l/MNJS--AI-character-card/actions/workflows/release.yml) 从 `main` 手动运行，输入同一标签并勾选发布。未勾选时仅更新草稿。重跑不会修改已经公开的版本。

</details>
