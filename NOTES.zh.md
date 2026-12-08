# 本地维护说明

这是给项目所有者的本地笔记，不是给普通使用者的 README。发布到 GitHub 时
可以一起提交，也可以按需删掉；它不参与插件运行。

## 当前本机状态

- profile：`desktop`
- 项目版本：`0.1.2`；profile 中已安装的 link bundle 可能仍显示安装时的
  `0.1.1`，刷新或重装后会更新
- 安装方式：`link:<本仓库目录>`，profile 里是指向本目录的 junction
- Host row：`include:dsh-context-gauge`，active
- 没有编译步骤，没有安装脚本，没有 `prepare` / `postinstall`
- 修改 `client.js` 后刷新 DSH 页面即可；Host 半边没变时不用重启
- 设置键：`dsh-context-gauge.settings.v1`（浏览器 `localStorage`），现在存
  `warnPercent`、`dangerPercent`、`noticeEnabled` 三个值
- 重开提醒默认开启；设置页底部的开关关掉后，只停用居中的重开弹窗，不影响
  输入框上方的提示条

## 卸载本机的本地 link 版本

1. 打开 **Plugins → Installed**。
2. 找到 `dsh-context-gauge`。
3. 点 **Remove / 卸载**，确认。
4. 刷新页面；提示条和插件页设置入口会消失。百分比数据仍在
   `localStorage`，以后重装会继续沿用。

卸载只移除 profile 里的 link 依赖和 junction，**不会删除这个仓库目录**。

如果 UI 卸载失败，可在终端用当前 profile 执行：

```powershell
dsh plugin --profile desktop remove dsh-context-gauge
```

不要手工删除仓库目录来“卸载”；那只会在 profile 里留下坏 link。

## 改成从 GitHub 安装

1. 先按上面的步骤卸载本地 link 版。
2. 在仓库目录提交并推送：

```bash
git init
git add .
git commit -m "feat: add dsh-context-gauge"
git branch -M main
git remote add origin https://github.com/<账号>/dsh-context-gauge.git
git push -u origin main
```

3. 打开 **Plugins → Add plugin**。
4. 粘贴：

```text
https://github.com/<账号>/dsh-context-gauge
```

5. 安装、启用 bundle，刷新页面；如果 Host half 有变化，按提示重启 DSH。

不需要发布 npm。这个包没有构建脚本，DSH 不会要求批准编译。

从 GitHub 安装后，运行的是 DSH 自己保存的那份副本；继续改本目录不会自动
生效。后续更新流程是：改完 → 推送 → 在插件页更新/重装该 bundle。

设置百分比仍会保留，因为 `localStorage` 键没有变。

## 压缩命令

`压缩` 按钮调用现有的 `/compact`，不自己实现压缩。当前 profile 的根层把
`@deepseek-ai/dsh-compaction-basic` 和 `@deepseek-ai/dsh-command-compact`
设成了 disabled；如果按钮提示“未找到 /compact 命令”，不是插件坏了。

要让按钮可用：

1. 在 Plugins 里同时启用 `@deepseek-ai/dsh-compaction-basic` 和
   `@deepseek-ai/dsh-command-compact`。
2. 如果只想手动压缩，把 `compaction-basic` 的 `auto` 显式设为 `false`（默认
   可能是 `true`）。
3. 重启/刷新使 Host row 生效。

本轮正在执行时，插件会先拦下点击并提示，不会调用 `/compact`；即使状态有
竞态，压缩后端本身也会拒绝 busy 的调用。

## 验证

```powershell
node --check client.js
node --check index.js
node test/smoke.mjs
```

当前 smoke test 覆盖：插槽注册、隐藏/黄/红三态、本轮执行中的点击拦截、
`/compact` 缺失结果、设置页、居中通知卡，以及关掉开关后仅停用通知、不影响
提示条。

## 仓库清理

`.gitignore` 已排除：

- `AGENTS.md`（本地 agent 说明）
- `harness-temp/`（临时文件）
- `node_modules/`、构建产物、日志、环境文件、OS/编辑器文件

如果希望把 `AGENTS.md` 也发布出去，删掉 `.gitignore` 里对应那一行即可。