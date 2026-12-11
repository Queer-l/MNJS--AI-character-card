# MNJS（模拟角色）Android 版

将 `MNJS-android.apk` 安装到 Android 12（API 31）或更新版本的设备。设备需安装支持 `structuredClone` 与 `<dialog>` 的新版 Android System WebView。

Android 版与桌面端共用 `shared/web` 界面、内置资源（3 首默认配乐、8 款黑发角色头像、6 款风格背景）和 `shared/core` 业务逻辑，支持全局多主题、角色卡编辑与导入、多开场白、世界书、用户人设、混合记忆总结、书架分章阅读与模型连接测试。数据保存在设备本地，API Key 由 Android Keystore（AES-GCM）加密。

## 在 Windows 构建

安装 Node.js 22+、JDK 17+、Android SDK Platform 35 和 Build-Tools 35.0.0。从项目根目录运行：

```powershell
.\android\build.ps1 -SdkRoot 'C:\path\to\Android\Sdk'
```

构建脚本会通过 `android/prepare-assets.cjs` 打包 `shared/web` 与 `shared/core` 资源，并将 `shared/java/` 共用协议与 `android/src/` 原生代码编译为 `android/MNJS-android.apk`（使用本地调试密钥 `android/.build/debug.p12` 签名）。保留 `debug.p12` 可确保后续新版本 APK 直接覆盖安装而不丢失本地数据。
