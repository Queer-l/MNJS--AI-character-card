# MNJS（模拟角色）Android 版

将 `MNJS-android.apk` 安装到 Android 12 或更新版本的设备。设备需要安装支持 `structuredClone` 和 `dialog` 的新版 Android System WebView。

Android 版支持角色编辑和删除、封面与聊天背景、JSON 设定附件、会话和草稿、总结与提示词、模型配置和连接测试。两端各自保存在设备本地，Android 的 API Key 由 Android Keystore 加密。请在应用内重新填写模型配置。

## 在 Windows 构建

安装 Node.js 22+、JDK 17+、Android SDK Platform 35 和 Build-Tools 35.0.0。从项目根目录运行：

```powershell
.\android\build.ps1 -SdkRoot 'C:\path\to\Android\Sdk'
```

脚本从 `shared/` 复制界面和 JavaScript 模块，并将共用的 Java 模型协议与 Android 原生代码一起编译。本地构建和发布版首次安装均从空角色列表开始。构建生成 `android/MNJS-android.apk`，使用本地调试密钥签名。保留 `android/.build/debug.p12`，后续签名相同的 APK 可以覆盖安装。
