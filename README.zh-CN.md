# Nexus UI

![Nexus UI](./assets/banner.png)

[English](README.md) · 中文

面向 [Herdr App](https://herdr.dev) 的收件箱优先布局，灵感来自 [T3 Code](https://github.com/pingdotgg/t3code) 与 [Plannotator Inbox](https://plannotator.ai)：同时运行多个 agent，只把需要你注意的留在眼前。

正在工作的 agent 保持安静，直到完成、失败或需要输入。看完用 Settle 或 Snooze 收起，通过顶部统一的筛选与分组菜单控制两个侧栏，并在同一窗口内查看文件、Artifacts 或 diff。

- **Inbox 与 Lists 双侧栏**：用品牌栏按钮或 `cmd-shift-l` 切换。Inbox 按注意力排列 agent，支持 Settle、Snooze、悬停置顶（Pin）与 Mark unread；Lists 列出本机与远程机器上的 space、工作树和 agent。
- **顶部品牌栏共享 Filter（`cmd-k`）**：一个弹层同时控制 Inbox、Spaces 与 Agents 的 **Grouping**（`Space`、`Updated`、`Status`、`Machine`）、**Ordering**（`Updated`、`Status`）和分面 **Filters**（**Title...**、**Not seen**、**Leads only**、**Projects only**、**Updated** 时间范围、**Agent**、**Machine**、**Project**），支持方向键与 Vim 键（`j`/`k`/`h`/`l`、`Enter`、`/`）导航。
- **安静的 Home 与 Clean up**：收起当前 agent 后回到 Home 而不是抢走焦点；`cmd-shift-r` 一键清理已 Settle 的 agent、空闲 shell 与残留程序。
- **右侧可折叠面板**：在同一标签栏中切换只读 **Files**（支持预览 space 外的绝对路径）、**Artifacts**（`cmd-2`）和可选的 **Review**（`cmd-shift-g`）。

![Nexus UI 工作区](./preview.png)

> It's so nice to have 14 threads running and zero visible. Why let working threads get in the way of things that need your attention?
>
> —— [Theo](https://x.com/theo/status/2114131018575962496)

## 安装

需要 Herdr App 0.1.16 或更新版本。

让你的 Herdr agent 安装 `https://github.com/iurysza/nexus-ui`，或克隆后运行更新脚本：

```sh
git clone --depth 1 https://github.com/iurysza/nexus-ui
nexus-ui/scripts/update.sh
```

脚本会先校验配置和必需 mod 入口，再把 `layouts/nexus.json`、`layouts/nexus.svg` 和 `mods/nexus-*` 复制进 `~/.config/herdr-app/`，并合并 `keys.json`，保留你的主题、置顶、已收起状态和已安装的扩展（`nexus-artifacts`、`nexus-chats`、`pulls-review`、`nexus-theme-export`）。

本仓库是 [JinJieBeWater/herdr-t3](https://github.com/JinJieBeWater/herdr-t3) 的个人分支。如果只需要独立的 Inbox 侧栏，见 [herdr-t3-inbox](https://github.com/JinJieBeWater/herdr-t3-inbox)。

## 快速上手

1. 按 `cmd-shift-l` 在 **Inbox** 和 **Lists** 间切换；按 `cmd-k` 打开共享的 **Filter**、**Grouping** 与 **Ordering** 菜单。
2. 在 **Inbox** 中悬停已结束的卡片并点 **Settle**（或按 `cmd-shift-s`）收起并回到 **Home**；有新动静时它会自动回来。
3. 在 **Home** 按 `cmd-]` 打开最上面的卡片，逐个处理。
4. 悬停卡片可直接 **Pin** 或 **Snooze** 到指定时间；按 `cmd-shift-b` 打开 **Details**（目录、外部编辑器、全局动作与 Review）。

## 工作流

```mermaid
flowchart LR
    Working["运行中的 agent<br/>安静留在 Working 折叠栏"] -->|"完成 / 阻塞 / 出错"| Active["Active 收件箱<br/>需要关注"]
    Active -->|"Settle (cmd-shift-s)"| Home["Home<br/>安静落点"]
    Active -->|"Snooze"| Snoozed["Snoozed<br/>到点自动唤醒"]
    Snoozed -->|"唤醒或新进展"| Active
    Filter["品牌栏 Filter (cmd-k)<br/>Grouping、Ordering、分面筛选"] -.->|"共享状态"| Active
```

两个侧栏读取同一份实时的 Herdr space、标签和 agent。`nexus-tabs`、`nexus-pane`、`nexus-inbox` 与 `nexus-agents` 共用同一套命名和状态标记；所有可撤销操作（**Settle**、**Snooze**、**Unpin**）立即生效并支持 `cmd-shift-z` 撤销。

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `cmd-k` | 打开共享 Filter、Grouping 与 Ordering 菜单 |
| `cmd-shift-l` | 切换 Inbox 与 Lists |
| `cmd-shift-s` | Settle 当前查看的 agent 并回到 Home，或将其取回 |
| `cmd-]` / `cmd-[` 或 `ctrl-shift-]` / `ctrl-shift-[` | 按侧栏顺序切到下一个或上一个可见 agent |
| `cmd-p` | 跳到任一窗格、agent 或程序 |
| `cmd-shift-b` | 切换 Details（目录、Open in、Actions、Review） |
| `cmd-shift-r` / `ctrl-alt-r` | 打开 Clean up（已收起 agent、空闲 shell、残留程序） |
| `cmd-shift-h` | 回到 Home |
| `cmd-alt-b` | 显示或隐藏右侧面板 |
| `cmd-enter` | 放大右侧面板占满工作区，或恢复原宽 |
| `cmd-shift-e` | 在右侧面板打开 Files |
| `cmd-shift-j` | 在右侧面板打开 Project |
| `cmd-shift-o` | 在右侧面板打开 Ports |
| `cmd-shift-g` | 在右侧面板打开 Review（Review 扩展） |
| `alt-t` | 打开右侧面板的 surface 菜单，面板隐藏时也可用（`1` Nexus、`2` Artifacts、`3` Chats、`4` Ports） |
| `alt-1` … `alt-4` | 在右侧面板打开 Artifacts（`1`）、Nexus（`2`）、Chats（`3`）或 Ports（`4`），与菜单里的数字不同 |
| `alt-tab` | 收起两侧侧栏和 Details，专注终端；再按一次恢复 |
| `cmd-shift-z` | 撤销上次 Settle、Snooze 或 Unpin |
| `cmd-shift-,` | 打开布局设置 |
| `cmd-t` | 在当前位置新建标签（在 Home 时先选 space） |

侧栏底栏的键盘按钮列出你现有的快捷键，可以筛选。完整列表见[快捷键](docs/user/guide.zh-CN.md#快捷键)。

## 更新

```sh
git clone --depth 1 https://github.com/iurysza/nexus-ui && nexus-ui/scripts/update.sh
```

`scripts/update.sh` 会在修改前校验 JSON 与必需的 mod 入口，保留置顶、已收起状态、主题、聚焦边框与已安装扩展（`nexus-artifacts`、`nexus-chats`、`pulls-review`、`nexus-theme-export`），并移除已卸载扩展的布局块。详见[更新](docs/user/guide.zh-CN.md#更新)。

## 文档

- [使用指南](./docs/user/guide.zh-CN.md)（[English](./docs/user/guide.md)）：日常用法、Inbox、Lists、筛选、Clean up、Files 与快捷键。
- [可选扩展](./docs/user/extras.zh-CN.md)（[English](./docs/user/extras.md)）：`pulls.review`、Pi 主题导出、`asciicn` 壁纸与主题。
- [架构与规格说明](./ai-artifacts/_index.md)：模块拓扑、边界与核心功能规格。
- [架构决策记录](./docs/adr/) 与[术语表](./GLOSSARY.md)：长期权衡与领域术语。
- [内部规范](./docs/internals/)：各界面尺寸、视觉 token、存储键与实现说明。
- [更新日志](./CHANGELOG.zh-CN.md)（[English](./CHANGELOG.md)）：版本记录与近期改动。

## 它会运行什么

布局本身不发送遥测（可选 Review 扩展使用其配置的分析服务）。各 mod 调用的本机与远程命令：

- **Herdr Core（`hc`）**：`hc label` 读写 `settled`、`snoozed` 与 `herdr.seen`（`nexus-inbox`、`nexus-tabs`、`nexus-agents`）；`hc get` 在关闭或清理前检查前台进程和空闲 shell（`nexus-tabs`）；`hc machine ls --json` 及用户确认后的重连命令（`nexus-spaces`）。
- **只读 Git**：`git status`、`git rev-parse`、`git worktree list`、`git check-ignore` 与 `git ls-files --no-optional-locks`，用于分支／工作树上下文、仓库图标、Files 文件树及 Review 可用性判断（`nexus-spaces`、`nexus-inbox`、`nexus-files`、`nexus-menu`、`nexus-chrome`、`nexus-tabs`、`nexus-actions`）。
- **系统与编辑器**：`open -Ra`／`open` 检测并打开编辑器（`nexus-actions`、`nexus-files`）；`sh`／`find`／`base64` 列目录及传输远程图标／图片并缓存于 `cache/`；缩放变化时更新 macOS `traffic_lights` 与 `sidebar.min`（`nexus-chrome`）。

## 开发

运行完整校验（共享模块一致性、`herdr-app check`、`tsc --noUnusedLocals`、SVG 规范、单元测试、更新脚本和演示环境检查）：

```sh
scripts/check.sh
```

共享模块位于 `shared/`，由 `scripts/sync.sh` 复制到各 mod。主 mod 在 `mods/nexus-*`，可选扩展在 `extras/mods/`，布局定义在 `layouts/`。贡献规范与隔离演示窗口用法见 [AGENTS.md](./AGENTS.md) 与 [ai-artifacts/architecture.md](./ai-artifacts/architecture.md)。

## 致谢与许可证

基于 [JinJieBeWater/herdr-t3](https://github.com/JinJieBeWater/herdr-t3) 与 [Herdr App](https://herdr.dev) 自带 mod 构建。Settle 与界面风格参考 [T3 Code](https://github.com/pingdotgg/t3code)（MIT）。主题配色采用 [Catppuccin](https://github.com/catppuccin/catppuccin)（MIT）与 T3 Code；图标来自 [Lucide](https://lucide.dev)（ISC）与 [Pierre](https://github.com/pierrecomputer/trees)（Apache-2.0）；字符宽度基于 [get-east-asian-width](https://github.com/sindresorhus/get-east-asian-width)（MIT）。

采用 [Apache-2.0](./LICENSE) 许可。
