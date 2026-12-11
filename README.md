# MNJS（模拟角色）

MNJS 是一款 AI 角色对话应用，支持创建和编辑角色卡、设置开场白、上传封面和聊天背景，并为不同角色保存独立会话。使用前需要在应用内配置模型服务。

## 下载与安装

- Android 12 或更新版本。下载并安装 APK，设备需使用新版 Android System WebView。[下载 Android APK](https://github.com/Queer-l/MNJS--AI-character-card/releases/latest/download/MNJS-android.apk)
- Windows x64。解压 ZIP 后运行 `MNJS.exe`，开箱即用，无需额外安装 Java 环境。[下载 Windows 便携包](https://github.com/Queer-l/MNJS--AI-character-card/releases/latest/download/MNJS-windows-x64.zip)

其他版本见 [GitHub Releases](https://github.com/Queer-l/MNJS--AI-character-card/releases)。

## 开始对话

1. 打开「我的 → 模型配置」，填写接口地址、模型名称和 API Key。
2. 点击「测试连接」，通过后点击「启用」。
3. 公开发布包首次启动时角色列表为空。在「角色卡」创建角色，填写角色设定并点击「开始对话」。

启用模型后，可以在创建角色卡时使用「AI 随机抽卡」，生成名称、简介、设定和开场白。「AI 补全」根据已填写的信息补齐空白栏。两项功能都支持 JSON 自动修复，修复失败时可手动重试。

在对话页选择「导出为小说」即可把小说加入「书架」。首章收录设定与开场白，随后默认每 10 轮对话一章。书架支持分章阅读、修改书名和封面、删除和保存为 TXT。

书架还支持从原对话续更并记住阅读章节。阅读时可修改章名，保存 TXT 会包含整本小说的最新内容。

角色卡和对话可以搜索、收藏、置顶和重命名。长按聊天消息（Windows 也可右键）可重新生成回复或分出新对话。编辑用户消息后可重试，同一轮的多个回复候选可在气泡下方切换。

## 本机数据

角色卡、会话、草稿和模型配置保存在各设备的应用数据目录中。`workspace.json` 保存工作区数据，`role-images/` 保存角色图片。API Key 在 Windows 上由 Electron `safeStorage` 加密，在 Android 上由 Android Keystore 加密。换设备后请重新填写 API Key。

Git 会忽略本机的 `desktop/role-packs/`、`android/starter-roles.json`、`role-images/`、`workspace.json` 及其备份。安卓 APK 和 Windows 便携包首次运行均从空角色列表开始。桌面端从源码启动时会自动导入本机已有的角色包。

## 从源码运行与构建

- Windows 端使用 Electron，运行与打包命令见 [Windows 说明](desktop/README.md)。
- Android 端使用 WebView 和原生桥接，SDK 要求与构建命令见 [Android 说明](android/README.md)。
- 两端共用 `shared/web` 的界面与资源、`shared/core` 的工作区逻辑和文件格式。Java 模型协议位于 `shared/java`。
