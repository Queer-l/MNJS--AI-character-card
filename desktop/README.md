# MNJS（模拟角色）Windows 桌面端

基于 Electron 的本地桌面端应用，通过内置 Node.js 原生 `fetch` 直接连接所选模型供应商，无需安装 Java 运行时。工作区逻辑、界面与内置资源复用于根目录 `shared/`。

## 环境要求与启动

需要 Node.js 22 或更新版本：

```powershell
cd desktop
npm ci
npm start
```

Windows 下也可以在资源管理器里双击 `start.cmd` 启动项目，便携包中的同名脚本会启动随包提供的 `MNJS.exe`。启动器会清除 Electron 终端可能注入的 `ELECTRON_RUN_AS_NODE`，避免 Electron 被当作普通 Node.js 运行。

### 启动时以 `0x80000003` 退出

如果 `npm start` 或 `start.cmd` 在进入应用代码前以 `0x80000003` 退出，请先检查 Electron 运行文件是否被工作区继承了“低完整性”标记：

```powershell
icacls ".\node_modules\electron\dist\electron.exe"
```

输出里出现 `Mandatory Label\Low Mandatory Level` 时，在普通 PowerShell 中恢复为正常的中等完整性标记，然后重新运行启动命令：

```powershell
icacls ".\node_modules\electron\dist" /setintegritylevel "(OI)(CI)M" /T
npm start
```

新解压的便携包如果在同样的目录权限下也出现此错误，可对解压出来的 `MNJS` 文件夹执行相同操作（把路径换成 `.\MNJS`，不要对父目录执行）。无需删除工作区数据。

运行语法检查（覆盖 `desktop/src/`、`shared/core/` 与 `shared/web/`）：

```powershell
npm run check
```

## 构建 Windows 便携包

在 `desktop` 目录中执行 `npm ci`，再运行：

```powershell
.\build.ps1
```

产物默认输出至 `dist/MNJS-windows-x64.zip`。解压后运行 `MNJS.exe` 即可使用，无需额外安装 Java，首次启动时角色列表为空。

## 使用说明

1. 打开 **「设置 → 模型配置」**，选择接口格式（OpenAI 兼容 / OpenAI Responses / Anthropic），填写供应商地址、模型名称和 API Key。基础地址应包含供应商要求的版本路径（如 `https://api.openai.com/v1`）；若填写完整接口地址，请勾选「使用完整接口地址」。
2. 点击 **「测试连接」**，通过后点 **「启用」**。
3. 在 **「角色卡」** 创建或导入（PNG V2 / JSON）角色卡，可配置角色设定、主/备用开场白、世界书词条、内置或自定义头像与背景、专属聊天气泡配色与样式、内置或自定义背景音乐以及专属朗读音色。
4. 在 **「设置 → 外观与通用」** 可切换全局应用主题（森野深绿 / 暗夜微光 / 暖纸浅色），并调整字号字体、通用提示词、回复字数限制、保留原文轮数与采样参数（`Temperature` / `Top-P` / `maxTokens`）。
5. 在 **「设置 → 模型配置 → 语音模型（TTS）」** 可选择系统语音或配置兼容 OpenAI 的朗读服务。
6. 在 **「设置 → 用户人设」** 可管理多套用户人设；在 **「设置 → 数据与维护」** 可导出/导入工作区备份及清理未使用的图片与音频。

## 本机存储路径

- 工作区数据：`%APPDATA%\dzmm-personal\workspace.json`（API Key 由 Electron `safeStorage` 加密存储）
- 角色图片：`%APPDATA%\dzmm-personal\role-images\`（通过 `role-image://local/` 协议加载）
- 自定义音乐：`%APPDATA%\dzmm-personal\role-audio\`（通过 `role-audio://local/` 协议支持 Range 流式加载）
