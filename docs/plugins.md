# 插件

## 官方预装插件

角色卡对战、狼人杀、谁是卧底、随机转生和次元朋友圈随 Windows 和 Android 安装包提供。Windows 清单位于 [pc](../shared/web/plugins/pc)，Android 清单位于 [android](../shared/web/plugins/android)，页面实现共用 [games](../shared/web/plugins/games)。官方插件从广场打开，沿用工作区已有的角色、模型和玩法存档。官方清单由宿主随安装包加载，保留 `mnjs.` ID 前缀。

次元朋友圈通过宿主的 `generateMoments` 读取当前角色库并调用全局模型。每轮返回 20 条按时间倒序排列的动态，界面在内存中每次展示 5 条，浏览同一轮时不再请求模型。退出应用后不保留动态。

在「插件管理」选择「卸载」可移除官方插件的入口。卸载仅作用于当前设备上的当前平台，重启后仍然有效，已有玩法存档会保留。

## 第三方插件

在「应用广场 → 插件管理」选择「导入插件」。检查图片、名称、版本和平台后点击「安装」。插件会出现在广场的「第三方插件」分类，使用与插件管理一致的图片。已安装且没有自带图片的插件会显示 MNJS 默认图标。需要更新时，先在插件管理中卸载旧版本，再导入新版。

## 插件包格式

将下面的内容保存为 UTF-8 JSON 文件。包体上限为 256 KB。为两端发布时分别提供文件，Windows 包使用 `"platform": "pc"`，Android 包使用 `"platform": "android"`。宿主根据运行平台校验包内容。两个平台可以使用相同的插件 ID。

```json
{
  "format": "mnjs-plugin",
  "apiVersion": 1,
  "platform": "pc",
  "id": "example.counter",
  "name": "计数器",
  "version": "1.0.0",
  "description": "点击按钮增加计数",
  "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAIAAABvFaqvAAAAMElEQVR4nGPQyvenCmIYNYhSgz7++gRHowZR2yBknfjRyDVo8MXayDGIeDRqEGEEAGnrxf9sDwO7AAAAAElFTkSuQmCC",
  "html": "<main><h1>计数器</h1><button id='count' type='button'>0</button></main><script>const button = document.getElementById('count'); let count = 0; button.onclick = () => { button.textContent = ++count; };</script>"
}
```

`id` 最多 100 个字符，使用小写字母、数字、点和连字符。`name` 最多 80 个字符，`version` 最多 32 个字符，`description` 可省略，最多 300 个字符。`html` 填写页面正文，脚本和样式写在包内，图片、字体和媒体可使用 data URL。

`image` 必填，格式为 `data:image/png;base64,` 加上 PNG 文件的 Base64 内容。PNG 文件最多 64 KB，宽高各在 1 至 1024 像素之间。建议使用方形图片。

## 运行环境

Windows 插件在独立的 Electron 会话中打开。Android 插件在单独的进程和 WebView 数据目录中打开。两端都以独立页面运行插件，禁止加载外部资源和访问宿主桥接。第一版提供离线页面能力，角色卡、模型、密钥和工作区数据均由宿主保管。工作区备份不携带插件包，换端需要导入对应平台的文件。
