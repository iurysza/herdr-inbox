# 尺寸只有一套尺度，重复的小部件共用

修订 [t3-tokens.md](../internals/t3-tokens.md) 规则 2「不要新建共享常量文件」；[ADR 0016](0016-buttons-share-one-helper.md) 已为按钮放开过一次。

「三处相同就够了」没有守住。Project、Routes、文件浏览器各自画标签、分段切换、分组头和空状态，同一种标签有 16、18、20、22 四种高，圆角有 3、4、5、7、9、10、11、12，同一种预览工具栏在三处各抄一遍。每个新界面都重新挑一次数。

字号、圆角、行高、标签和分段的档位放进 `shared/tokens.js`，重复的小部件放进 `shared/parts.js`，和其他共享模块一样由 `scripts/sync.sh` 分发。层级靠选档。`shared/check-scale.cjs` 拦下不在尺度上的字号和圆角。

## Considered Options

- **只补一张表**：ADR 0016 之前的做法，走样就是这么来的。
- **完整组件库**：输入框、select、菜单、列表、按钮已有各自的来源，不重做。

## Consequences

- 部件只管外观、`role` 和点击；`tip()`、`stop()` 仍由调用方加。
- 间距和宽度不由检查拦：它们随内容变，按 P3 判断。
- Mentions、Chats、Pilot 在各自仓库，采用时复制 `tokens.js`、`parts.js`、`button.js`、`color.js`、`tip.js`。
