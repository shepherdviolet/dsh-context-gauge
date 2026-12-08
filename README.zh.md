# dsh-context-gauge（上下文提醒）

给 DeepSeek Harness 的极简上下文提醒。输入框上方有一条占用条，只有达到设定
阈值才出现；重新打开一个上下文已经很高的旧会话时，会额外弹一次带 `压缩`
按钮的小提醒。

![上下文提醒预览](docs/preview.png)

[English](README.md)

## 它会做什么

- 低于黄色阈值：完全不出现。
- 达到黄色阈值：出现黄色条，显示上下文百分比、细占用线和 `压缩` 按钮。
- 达到红色阈值：变红，并带克制的呼吸描边。系统开启“减少动画”时，呼吸会
  退化为静态红环，仍然醒目。
- 条刻意保持安静：不显示 token 数，不写建议段落，没有多余操作。
- `压缩` 通过公开的会话命令接口执行现有的 `/compact`；不往草稿里打字，不发送
  消息，也不修改压缩配置。
- 本轮正在执行时不会真正发起压缩；此时点按钮会提示等本轮结束。
- 没有挂载 `/compact` 时，条会提示命令不可用，不会把 `/compact` 当普通
  消息发出去。

## 重新打开旧会话时的提醒

如果一个会话的最后活动时间早于当前页面打开时间，而且打开时上下文占比已经
达到黄色或红色阈值，会在**窗口正中央**弹出一条小提醒：

> 本会话上下文占比较高。当前 52%，建议压缩后再继续。

提醒里有当前占比、`压缩` 按钮和关闭按钮。触发时机是打开会话，不是发送消息；
本轮执行中不弹。

同一个浏览器会话里，同一个会话只提醒一次，所以刷新页面不会重复；重新启动
DSH 后可以再次提醒。新建的会话不会触发。

这个重开提醒可以在设置里关掉，不影响输入框上方那条提示条。当前 DSH 客户端
没有公开的 toast 服务，所以这条提醒是插件自己在 React portal 里绘制的小卡片。

## 安装

本仓库本身就是一个 DSH bundle。**没有编译步骤，也没有安装脚本**。浏览器模块
是普通 JavaScript，DSH 直接读取。

### 从 GitHub 安装

1. 打开 DSH 的 **Plugins → Add plugin**。
2. 粘贴仓库地址，例如:
   `https://github.com/shepherdviolet/dsh-context-gauge`。
3. 安装并启用

### 从本地目录安装

1. 从Github下载本项目并解压: https://github.com/shepherdviolet/dsh-context-gauge
2. 打开 DSH 的 **Plugins → Add plugin**, 选择解压后的目录
3. 安装并启用

## 设置

打开 **Plugins → Installed → dsh-context-gauge → Configure**。

| 设置 | 默认 | 含义 |
| --- | ---: | --- |
| 黄色阈值 | 30% | 上下文占用达到该值时出现黄色条。 |
| 红色阈值 | 50% | 达到该值时变红，并出现呼吸描边。 |
| 重新打开旧会话时提醒 | 开 | 旧会话上下文较高时，在窗口中央弹一次提醒。 |

两个值会校验“黄色必须小于红色”。重开提醒开关和阈值在同一个表单里，点保存
后生效。设置保存在当前浏览器（`localStorage`），刷新和重启 DSH 都会保留。
清除站点数据会恢复 30% / 50% 和“提醒开启”。

## 压缩命令的前提

按钮调用现有的 `/compact`。有些 Web/Desktop profile 会禁用根层的压缩 row。
这时条会提示命令不可用，不会改动会话。

在 Plugins 页面里同时启用 `@deepseek-ai/dsh-command-compact` 和一个压缩后端
（例如 `@deepseek-ai/dsh-compaction-basic`）。如果只想手动压缩，把后端的
`auto` 设为 `false`。本插件不会自行启用或修改压缩策略。

## 数据来源

使用公开的 `contextPressure` 投影，和 DSH 自带上下文圆环是同一个数据源。
优先读 `projectedTokens`（下一次请求预计占用），没有再退到
`pressureTokens`。不发起任何模型请求。

新会话还没有可用的 provider 读数时，条保持隐藏。

## 兼容性

- 使用公开的 `conversation.input.dock` 列表插槽，唯一 id 为
  `dsh-context-gauge-warning`，`order: 30`。
- 只做加法：不会替换 Todo 行、排队行或任何内置输入框控件。
- 使用 `--dsw-alias-*` 主题 token，自动适配浅色/深色和字号设置。
- 运行时不依赖任何其他插件。缺少 `contextPressure`、会话命令接口或插件页
  设置插槽时，条仍可显示；压缩动作会报告缺失能力。
- 重新打开提醒使用浏览器模块表里的公开 `react-dom`；DSH 自带。

## 交互细节

- 这条在输入框**上方**，不是下方。上方才是稳定的全宽插槽；有 Todo 和排队行
  时，它排在它们下面、输入框上面。
- 达到阈值时出现，低于阈值时消失，所以输入框会有一次高度为条高的上下移动。
  出现带 160ms 淡入/上移，布局变化本身不做动画。
- 小窗口模型上，DSH 自动压缩可能在红色阈值之前就发生。那说明自动压缩已经
  处理了压力，条会降回正常。
- 百分比来自 token meter 的估算，不是账单记录。
- 重新打开提醒只对当前浏览器生效，并依赖 Session 列表提供最后活动时间。

## 开发

不需要编译。

```text
client.js          浏览器模块：插槽、提示条、重开提醒、设置页
index.js           空的 Host 半边；bundle 行需要它
cordis.patch.yml   插入 bundle 行
locale/*.json      插件标题、描述、详情文档路径
docs/              详情页和预览图
test/smoke.mjs     无依赖 smoke test
```

修改 `client.js` 后，刷新本地 bundle 和页面。只有 Host 半边变化时才需要重启
DSH。

```bash
node test/smoke.mjs
```

## 许可

MIT，见 [LICENSE](LICENSE)。