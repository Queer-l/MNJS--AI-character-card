# MNJS 社区插件

这个目录在 GitHub 单独分发插件。使用 Git 克隆仓库，或在 GitHub 文件页面选择「Download raw file」，即可获取所需的 JSON 插件包。Windows ZIP、Android APK 和 Git 生成的源码归档均不包含此目录。

## 下载与安装

| 插件 | 平台 | 说明 |
| --- | --- | --- |
| [球球大战](ball-arena/球球大战-PC.json) | Windows | 选 3 至 5 张角色卡，用模型生成属性，竞猜最后存活的角色 |
| 渡口茶寮 [PC](teahouse/渡口茶寮-PC.json) · [Android](teahouse/渡口茶寮-Android.json) | Windows / Android | 选一张卡当掌柜，经营七日。离线游玩，退出前复制存档码 |

1. 打开支持插件的 MNJS 版本，在「应用广场 → 插件管理」选择「导入插件」。
2. 选择下载的原始 JSON 文件，确认预览中的名称、版本、平台和图标后安装。
3. 在「插件管理」或应用广场的「第三方插件」分类中打开插件。更新时先卸载旧版，再导入新版。

球球大战需要含球球大战宿主支持的 Windows 版 MNJS。打开后从软件的角色卡库选卡，点击「用当前模型生成属性」调用已启用的全局模型，再竞猜并开赛。也可以粘贴模型返回的 JSON。

## 开发插件

用 HTML、CSS 和 JavaScript 实现界面和交互。把页面正文、内联样式与脚本一起放进 `html` 字段，再将下列结构保存为 UTF-8 JSON 文件。文件上限为 256 KB。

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
  "html": "<button id='count' type='button'>0</button><script>const button = document.getElementById('count'); let count = 0; button.onclick = () => { button.textContent = ++count; };</script>"
}
```

`platform` 在 Windows 包中填 `pc`，在 Android 包中填 `android`。为两个平台分别生成并测试插件包。`id` 使用小写字母和数字，分段时用点或连字符，`mnjs.` 前缀留给官方插件。`image` 必填，使用内嵌 Base64 PNG，原图最大 64 KB，宽高各为 1 至 1024 像素。

插件在隔离环境中运行，请将脚本、样式和资源打进包内。普通第三方插件不能直接联网或读取 MNJS 的角色卡库、模型配置和密钥。球球大战的角色选择和模型请求由 Windows 宿主专门提供。

### 单张角色卡选择器

在插件清单顶层添加 `"rolePicker": "single"`。支持此功能的宿主会在打开时先弹出单选框。取消不会启动插件，确认后所选卡的数据会随独立页面一起传入。插件可用以下方式读取数据。

```js
const node = document.getElementById('mnjs-role');
const card = node ? JSON.parse(node.textContent) : null;
```

收到的字段为 `name`、`tags`、`description`、`prompt`（最多 2400 字符）和 `portrait`（缩略图 data URL 或 null）。请用 `textContent` 显示文本。旧版宿主不提供该节点，插件可以提示更新。打包时须为选卡后的文档留出空间，含选卡数据的 HTML 不得超过 256 KB。

在目标平台验证导入和交互后，把可安装的 JSON 放入 `extensions/<插件名>/` 并提交到仓库。发布新版时更新 `version`，同时更新本页的下载链接或平台说明。
