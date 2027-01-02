# 更新日志

[English](CHANGELOG.md) · 中文

## 2027-01-02

- **Nexus** 现在配合 `nexus` 2 使用，你打开的项目所在的每台机器都需要它：旧版本无法加载 **Sessions** 和 **Crew**。在终端批准 bootstrap 的命令改为 `nexus trust approve <project>`。项目的设置文件现在是 `nexus.json`，Chief 始终保留的技能现在是 `nexus`（`t3-project`）。
- **Ports** 换了新外观，与 **Nexus** 的风格一致。服务器按 **Pinned**、**Exposed**、**Local** 和 **Down** 分组，每行只有 **Preview**、**Copy link** 和 Expose 开关。点击一行或按 `→`，可看到它的链接、**Open in Zen**、二维码、**Annotate**、**Pin**、**Hide** 和 **Kill**。面板较窄时所有控件也放得下，以前 **Kill** 会被截掉（`t3-routes`）。
- **Ports** 无法刷新时保留上次的列表，并在筛选旁显示 `Couldn't refresh`；悬停可查看原因和上次读取的时间。较早的读取晚到时，刚改动的行不再短暂变回原样（`t3-routes`）。

## 2027-01-01

- 在大屏幕上拖宽的右侧面板，换到小屏幕或放大缩放后，任何页面都不再超出窗口右边缘。它会自动收窄，为终端至少留出 320px，空间足够时恢复你设的宽度（`t3-tabs`）。
- 聚焦 Chief 时，**Nexus** 现在是一个项目页面，有五个标签：**Overview**、**Schedule**、**Artifacts**、**Context** 和 **Changelog**。**Overview** 显示它跨项目的工作：**Needs you**、**In progress**、**Projects** 和 **Coming up**，负责人的答复显示在对应的请求下方。点击一行可前往它的负责人；负责人未运行时打开它的 Inbox 讨论。**Wake** 启动已停止的负责人。**Close request** 不再跟踪卡住的请求；此操作不能撤回，所以要按两次。某个来源读不到时页面会说明。**Why first** 一行写明建议先处理该项的理由（`t3-project`）。
- Chief 的 **Context** 标签可更改模型、思考级别、技能、工具和 MCP 服务器，并编辑它的文件。`nexus` 技能始终开启，因为 Chief 要靠它运行 `nexus`。更改在 Chief 下次启动时生效，页面不会重新加载它的对话。需要把 Chief 作为项目的 `nexus`；旧版本只有 **Overview** 可用（`t3-project`）。
- `nexus` 把 Chief 标记为项目后，它仍在 **Inbox** 顶部保留自己的一行（`t3-inbox`、`t3-chrome`、`t3-menu`）。

## 2026-12-31

- **Nexus** 的标签现在是 **Tasks**、**Sessions**、**Crew**、**Context** 和 **Changelog**。**Tasks** 列出项目在 Board 上未关闭的卡片，即一项项工作。**Sessions** 列出负责人、worker 和 crew 的运行，多个 session 可以做同一个 task：task 上的标签写明它有几个 session，点击后在那里列出。搜索、筛选、空状态文字和跳转也随之更新。绑定到这些标签的命令仍然有效（`t3-project`）。
- 面板较宽时，**Crew**、**Context**、**Changelog** 和 session 预览居中显示，不再在右侧留下大片空白（`t3-project`）。
- **Crew** 的 **Templates** 只在 Chief 的项目中提供 **Composite Press**，因为它汇报所有项目（`t3-project`）。
- **Nexus** 的 **Crew** 标签有三个视图。**Agents** 列出每个角色何时运行、上次结果如何，跳过时写明原因，行上有运行按钮和开关。点击一行可查看最近的运行、**Edit schedule** 和 **Pause**；技能、说明和记忆在 **Context** 中，点一下即可前往。**Reminders** 列出 agent 设的跟进提醒，每条都可 **Cancel**。**Log** 按天列出运行、跳过、提醒和作业，点击可打开该次运行写的报告。**All projects** 显示所有项目的定时 agent 和 Clockwork 的其他作业。日志需要带有 `nexus log` 的 `nexus`（`t3-project`）。
- **Nexus** 不再有 **Press** 标签，现在共五个标签。各期内容在 **Artifacts** 的 **Press** 筛选中，Press 作为普通的定时 agent 在 **Crew** 中运行（`t3-project`）。
- **Ports** 中页面上方的加载条在页面停止加载时结束，不再因页面内的框架或页内地址变化而出现（`t3-routes`）。
- **Nexus** 的 **Context** 标签改为设置页。在左侧选择 **Project**、**Lead**、**Workers**、某个 crew 角色或正在运行的 worker，右侧以卡片列出它的设置：模型、技能、工具、MCP 服务器和启动时读取的内容。技能、工具和服务器都用开关控制，**Find a skill** 可筛选技能。文件、技能或工具在设置旁边打开，空间不够时占用设置的位置（`t3-project`）。
- 每个 **crew 角色** 在 Context 里有自己的页面：可更改模型、是否允许提交到自己的分支、使用哪些技能，并编辑它的 `ROLE.md`、`MEMORY.md` 和 `role.json`。角色默认使用 Workers 的技能，只有你改动的部分写入它的 `role.json`，**Undo** 撤回上一次改动。更改技能需要支持该功能的 `nexus`；旧版本不会保存任何内容，页面会说明原因（`t3-project`）。

- 侧栏底栏新增 **Keyboard shortcuts** 按钮，列出你现有的快捷键，每次打开时从你的 `keys.json` 读取。作用相同的键合并在一行，只在某处有效的键会写明在哪里。输入即可按名称、分组、命令或按键筛选（`split`、`cmd enter`、`⇧⌘K`）。侧栏、Artifacts、Chats 和 Ports 里的单键也一并列出。它只供查阅，点击一行不会执行（`t3-chrome`、`t3-tabs`）。
- 底栏空间不够时，Undo 提示先省去按键，保留做了什么：`Settled, Undo`（`t3-chrome`）。
- `cmd-enter` 放大右侧面板占满工作区，再按一次恢复。面板隐藏时，直接以放大状态打开上次的页面；没有标签可显示时不起作用。面板的 **Expand panel** 按钮提示里也写出这个键（`t3-tabs`、`t3-chrome`）。

## 2026-12-30

- 右侧面板的标签换了名字和图标：**Project** 改名为 **Nexus**，**Agent Chat** 改名为 **Chats**，**Routes** 改名为 **Ports**；**Artifacts** 名字不变，改用图层图标。+ 菜单依次以 `1` 到 `4` 列出 Nexus、Artifacts、Chats、Ports，然后是 Files 和 Review。快捷键不变：`alt-1` 仍打开 Artifacts，`alt-2` 仍打开 Nexus，与菜单里的数字不同（`t3-chrome`、`t3-tabs`、`t3-project`、`t3-routes`）。
- **Project** 顶部显示正在运行的 Lead，不再显示终端已关闭的旧 Lead。在 **Sessions** 中，已关闭的 Lead 留下的受阻或运行中的条目归入 **Recent & former**，不再出现在 **Active** 中（`t3-project`）。
- **Project** 在 Crew 之后多了 **Press** 标签。它列出 Front Page、本项目的日志和 Weekly Edition，选中的一期在列表旁以真实页面显示，深浅色跟随窗口；最新一期会自动打开。可以在这里开关 **Daily Press** 和 **Weekly Press**，查看各自上次运行的时间（悬停可看下次），或点击播放按钮立即运行。页面上方有上一期、下一期、**Refresh**、**Annotate in Plannotator** 和 **Open in Zen Browser**（`t3-project`）。
- **Project** 的 **Crew** 多了 **New recurring agent**：填写标题、定时、能否改文件和说明即可添加。定时默认关闭，直到你打开 **Automatic runs**。开关旁的 **Edit** 修改角色的定时，已开启的保持开启；没有定时的角色用 **Set schedule** 添加。底部一行显示 Press 的状态，点击即可打开（`t3-project`）。
- **Project** 的 **Press** 多了 **Prompts** 一栏：**Daily**、**Weekly** 和 **This project**，最后一项只影响当前项目在每日页面中的部分。点击一行即可编辑。先选一个模板（**News desk**、**Executive brief**、**Ship log**、**Finance & ops** 或 **Research & notes**），随意修改后点击 **Save**，下次运行时生效。**Reset to default** 恢复 Press 自带的提示词，并可 **Undo**。每一行都写明正在使用哪个提示词（`t3-project`）。

## 2026-12-29

- 在 macOS 上，Herdr T3 打开的网页都先用 Zen Browser，没有时用默认浏览器：在终端中按 Cmd 点击的任何 `http` 或 `https` 链接（以前只有 Tailscale 和 localhost 链接）、**Files**、**Project**、**Routes** 和 Review 中 Markdown 正文里的链接、对链接或 `.html` 文件使用的 **Default app**，以及 pulls.review 的页面。例外是已安装的 jin.review 应用，以及官方 `pulls.review` CLI 的第一个页面，它由 CLI 自己在默认浏览器中打开（`t3-inbox`、`t3-files`、`t3-project`、`t3-routes`、`review`、`pulls-review`）。
- **Inbox** 项目卡片上的信封和时间现在各自对齐成一列，不受时间长短、是否选中、是否折叠或有无可折叠内容的影响。Lead 运行中的标记移到信封之前，时间只写最大的单位（`2h`），悬停可看完整时长。信封、时间和折叠箭头靠得更紧，短时间前面和卡片右侧的空白更少（`t3-inbox`）。
- **Inbox** 项目卡片上的 **Automation** 只在有东西运行时出现：正在运行或等你处理的 crew，或正在运行的提醒。没有时不显示分隔线、标题，折叠的卡片上也没有标记；已定时、已暂停、失败和已结束的都不再显示。它出现时默认展开，在某张卡片上收起后会保持收起。卡片上不再有 **Run now**、**Resume** 和 **Snooze**，因为它们针对的条目已不在卡片上：定时在 **Project** 页面的 **Crew** 中，提醒在 **Sessions** 中。其他卡片上的时钟标记和 worker 详情里的提醒也只在运行时显示（`t3-inbox`）。
- 在 **Routes** 中打开的页面对指针、输入和滚动的响应更快，占用的 CPU 更少。无论移动还是静止，画质始终一致，不再在模糊和清晰之间闪烁。滚动到顶部或底部后会直接停住，不再回弹（`t3-routes`）。

## 2026-12-28

- 右侧面板的 **Mentions** 标签改名为 **Artifacts**，标签栏、+ 菜单和提示都用新名字。按键不变：`cmd-2`、`alt-1`，以及菜单里的 `1` 或 `M`（`t3-chrome`、`t3-tabs`）。
- **Inbox** 中只有正在查看的卡片有凸起的底色。项目卡片平时不再有灰色方框，和其他卡片一样与侧栏同底色，悬停时才微微变色（`t3-inbox`）。
- **Inbox** 的项目卡片平时保持安静。worker 直接列在项目名下方，不再有折叠栏和状态文字：只有运行中、需要你或失败时才出现标记，只有运行中的写时长。悬停一行可看完整状态并打开它的 Board 卡片（`t3-inbox`）。
- crew 和提醒合并为卡片底部的一行 **Automation**，点击才展开。只列出已开启定时的 crew、正在运行或需要你的其他 crew，以及项目的提醒。悬停 crew 的一行可立即运行、暂停或恢复它的定时。crew 上次运行失败只在悬停时显示。它取代原来的 **Crew** 和 **Reminders** 两行，每张卡片默认收起（`t3-inbox`）。
- Plannotator 信封从项目标记上移到时间之前：有话题等你时为蓝色，否则为灰色。行末的箭头把整张卡片折成一行，标记只有两个以上才写数字（`t3-inbox`）。

## 2026-12-26

- **Routes** 只会结束你确认过的那个进程：确认之前若有别的进程占用了该端口，确认提示会消失。只有进程确实结束才显示 Killed，否则会说明它仍在运行或无法确认。切换空间后，对固定的 **Undo** 仍作用于当初固定时所在的空间（`t3-routes`）。
- 在其他机器的空间里，**Routes** 的 **Annotate** 会把反馈发给那台机器上的 agent；之前可能发到本机上终端编号相同的 agent。切换空间后，卡片的操作及其 **Undo** 仍作用于卡片所在的机器，列表会先清空，等新机器的列表读完再显示（`t3-routes`）。
- 在共用文件预览里用 **Annotate** 批注其他机器上的文件时，发出的反馈只写文件在那台机器上的名字，不再带有本机路径。把本机文件的批注发给其他机器上的 agent 时也一样（`t3-project`、`t3-routes`）。文件无法复制过来时会直接提示，不再打开本机上路径相同的文件。
- agent 设的提醒（`nexus remind`）显示在 **Inbox** 和 **Project** 中。提醒属于设它的项目：Inbox 中该项目的卡片在 **Crew** 下有一行 **Reminders**，写明数量和下一条何时到点，点开列出各条，被提醒的终端那一行有时钟标记。筛掉某个项目或机器，它的提醒也一起隐藏；不属于任何项目的提醒只在 `nexus remind list` 中显示；**Project** 在 **Sessions** 顶部列出提醒，顶栏显示数量。悬停一条可推迟 15 分钟、暂停或恢复、取消（Cancel 要按两次）；点击它（在 Project 中点它的终端）即可前往。`nexus` 没有 `remind` 时什么都不显示（`t3-inbox`、`t3-project`）。
- 聚焦 Chief 时，**Project** 显示 Chief 本身：名字、状态、终端和文件夹，不提供任何修改。以前会打开拥有 Chief 所在文件夹的那个项目（`t3-project`）。
- **Project** 改为运行 `nexus` 命令（`proj` 的新名字），提示信息和终端命令也写作 `nexus`。凡是要打开其项目的机器都需要安装 `nexus`，不再调用 `proj`。项目仍在 `~/.projects`，标签不变（`t3-project`、`t3-chrome`）。

## 2026-12-25

- Inbox 侧栏、**Project**、**Routes** 以及它们共用的文件预览里，标签、筛选、搜索框、分组标题和空页面的尺寸与圆角现在一致。**Project** 当前标签下的横线重新显示（`t3-inbox`、`t3-project`、`t3-routes`、`t3-chrome`）。
- **Project** 的前两个标签改名：**Tasks**（原 Cards）和 **Sessions**（原 Agents），其中的搜索、筛选和空状态文字也随之更新。五个标签只显示名字，不再有数字、圆点或 crew 标记（`t3-project`）。
- 项目的所有 crew，无论是定时的还是负责人叫来的，都放在卡片底部颜色更深的一栏里，与 worker 分开；worker 仍有自己的折叠。**Crew** 一行写明有几个在运行，没有时写总数；点击即可展开或收起。只有 **Crew** 一行带图标；其下每行写明角色、处理的对象，以及 `sched` 或 `manual`。原先 worker 下带 `↳` 的行由此取代（`t3-inbox`）。
- 卡片或 agent 下的 worker 不再显示程序图标（Pi、Claude 等），悬停可看是哪个程序。要恢复图标，在 **Herdr Inbox 设置 → Sidebar** 打开 **Worker harness icon**；这一页放不下时现在可以滚动（`t3-inbox`、`t3-agents`、`t3-chrome`）。
- Board 卡片的悬停提示先写标题，再用普通文字写所在的列和需要你做的事（`In progress · You: …`），不再显示 `[in_progress]`（`t3-inbox`、`t3-agents`）。
- **Project** 用文字写 crew 的计划：`Daily at 22:00`、`Sundays at 10:00`，不再是 `0 22 * * *`。悬停可看原来的 cron；太复杂的计划按原样显示（`t3-project`）。
- **Project** 在 Context 之后新增 **Changelog** 标签：列出项目上下文的每次改动，最新的在前，附摘要、范围、文件、增减行数、改动者和时间。可选一个范围，只看项目自身或某个 crew 的改动；点击一条会在 Context 中打开对应文件，点 **Back** 回到列表。Context 里的 **Context edits** 和 crew 页面上的 **Recent context edits** 已移除（`t3-project`）。
- **Project** 以及它与 **Routes** 共用的文件预览里，较长的悬停提示会在小卡片中换行，不再以一整行横穿窗口（`t3-project`、`t3-routes`）。

## 2026-12-24

- 侧栏中的 **Crew**：`proj crew` 的专家以 `↳ reviewer-pilot-tags` 的样子列在它跟随的 worker 下，没有就列在项目负责人下。定时和安静的 crew 收进 Project 卡片末尾的一行 **Crew**，写明有几个在运行，点击展开。安静的 crew 不会让卡片显示 Working 或 Done，只有卡住或失败时才显示需要你。Project 卡片上的小数字是正在工作的 crew 数（`t3-inbox`）。
- **Filter** 新增 **Crew**（只看 crew，数字为正在运行的）、**Scheduled**、**Specialists** 和 **Hide crew**，对 Inbox、Spaces 和 Agents 都有效。负责人停止后，安静的 crew 在需要你之前不出现在 Inbox 中，用 **Crew** 仍能看到（`t3-chrome`、`t3-inbox`、`t3-agents`、`t3-spaces`）。
- **Project** 在 Agents 和 Context 之间新增 **Crew** 标签，有运行时显示数字（`t3-project`）。crew 分为 **Scheduled**、**Specialists** 和 **Event-driven**；选中一个可看它的计划、最近运行、记忆及占用、文件的最近改动和角色说明，并可 **Run now** 和 **Pause** / **Resume**。`MEMORY.md`、`ROLE.md` 和 `role.json` 都有文件预览的那排按钮：**Edit**、**View source**、**Annotate in Plannotator**、**Open in Neovim**、**Open in Default app**、**Copy path** 和 **Expand preview**，展开后点 **Back** 回到同一个 crew。最近改动和角色配置默认折叠，点击展开；运行的触发方式和结果在悬停时说明含义。保存定时角色的 `role.json` 会自动应用它的计划。定时角色有一个 **Automatic runs** 开关，并写明下次运行时间：点一下即可开启或关闭定时，需要时会先注册或更新计划。只有已开启的计划与 `role.json` 不一致时才显示 **Update schedule**。项目还没有的预设角色列在 **Available templates** 下，没有 crew 时则直接显示在整个标签里：点 **Add** 即可加入并打开它的页面，定时默认关闭。
- **Project** 的 Agents 可以只看 **Crew**；每次 crew 运行写明由什么触发、目标和结论，Cards 里对应的卡片上也有。Context 新增 **Context edits**：项目上下文的每次改动，附一行摘要、改动者和增减行数（`t3-project`）。

## 2026-12-21

- 从文件的 **Annotate** 发给 agent 的反馈会写明针对的对象：标题下方有一行 `File:` 加完整路径（文件夹、多个文件和网址分别为 `Folder:`、`Files:`、`URL:`），在 Plannotator 中审阅提交时则为 `Commit:`。以前 agent 只收到评论，只能猜是哪个文件（`t3-project`、`t3-routes`）。
- `scripts/update.sh` 会读取 Herdr App 目录下的 `keys.local.json`：其中的绑定在仓库的按键之后写入，所以你改过的布局按键（比如 `cmd-1`）每次更新后都保留，不再被替换。已安装的 mod 如果是指向本仓库自身目录的链接，更新会跳过它，不再删掉该目录里的检查文件。在 git 链接 worktree 中运行 `scripts/sync.sh` 只做 `shared/` 的拷贝就停下，不再更新已安装的应用和独立仓库（需要时用 `HERDR_SYNC_INSTALL=1`）。
- Inbox 中 Project 卡片的角标在卡片悬停或选中时保持原样：有待处理线程时，强调色信封上的封口依旧清晰，角标周围的镂空环也不再透出项目图标（`t3-inbox`）。
- **Project** 的 Agents（`t3-project`）：agent 预览和 Agent 检查器中的 Brief、Report 与 Resolution 以格式化的 Markdown 显示（标题、粗体、行内代码、代码块、列表、引用、链接），不再显示原始的 `##`、`**` 和反引号。

## 2026-12-20

- 在终端中按 Cmd 点击 `.html` / `.htm` 文件，或 Tailscale（`*.ts.net`、`100.64.0.0/10`）与 localhost 链接，会在 Zen Browser 中打开；未安装 Zen 时用默认应用（`t3-inbox`）。其他链接照旧。从 Files、Details 或 Project 打开 `.html` 文件也先尝试 Zen。
- Inbox 中 Project 卡片的 Plannotator Inbox 改为项目标识右下角的一枚小信封，不再是名字后的邮件图标，名字多出这块空间。没有待处理时只有轮廓，有线程等待时填充强调色；点击打开 Inbox 或等待中的线程列表，与原邮件图标一致。其他卡片、Chief 和已处理的行仍用邮件图标（`t3-inbox`）。
- 右侧面板的 + 菜单先列出 **Mentions** `1`、**Project** `2`、**Agent Chat** `3` 和 **Routes** `4`，再是 Files 和 Review；按数字或字母立即打开该页（`t3-chrome`）。`alt-t` 在窗口右上角打开该菜单，面板隐藏时也可用；`alt-1` … `alt-4` 直接打开这些页，不会关闭面板（`t3-tabs`）。
- `alt-tab` 收起两侧侧栏和 Details，键盘回到终端；两侧仍收起时再按一次，恢复它收起的那些（`t3-tabs`）。

## 2026-12-18

- **Project** 的 Agents（`t3-project`）：状态和角色筛选收进搜索框旁的一个筛选按钮，与 Memory 一致；**Load more history** 在 **Active** 下不再出现，历史全部加载后也不会再出现；每行只显示标题、状态、简短副标题和带看板图标的 Board 卡片标签（点击后直接在 Plannotator Board 上打开该卡片，检查器和 Memory Dossier 中的卡片标签也一样），**pending consolidation**、**resumable**、learnings 和 artifacts 移到任务预览中。
- **Project** 的 Memory 证据（`t3-project`）：提交摘要现在会在项目的文件夹中找到所属仓库（`herdr-inbox` 在 `herdr/inbox`，`proj` 在 `agents2` 旁边），不再总是提示找不到对象；每个提交行上的 Plannotator 按钮，以及摘要中的 **Review in Plannotator**，会把该提交作为代码评审打开，评审意见发送给 Lead。
- **Project** 的 Cards（`t3-project`）：从 Memory 或 Agents 打开的卡片会以强调色描边，上方提示条写出它的标题。若该卡片已关闭，提示条以琥珀色说明这一点，而不是什么都不高亮；两种提示条都提供 **Open on Board ↗** 和 **Clear ×**。
- **Project** 外观更安静（`t3-project`）：搜索框、筛选和 **Needs you / Knowledge / Activity** 现在位于它们筛选的 Memory 列表上方，选中行是圆角高亮，Dossier 是一整页并只有一行状态，不再层层套框。Evidence 不再重复已链接的线程、任务或卡片，每行都写明它是什么。顶部把 **Lead**、**Consolidator** 和预算归为胶囊；手动运行 Consolidator 请在其检查器中操作。Cards 和 Agents 使用同样的行样式。
- **Project 控制室**（`t3-project`）：顶部常驻 **Lead** 状态条与 **Memory Consolidator** 状态条（显示状态、待处理数、上次运行、费用、手动触发 Neon 影子批处理，以及可拖动的整合器浮窗）、可折叠的紧凑 7 段上下文预算条、**Cards | Agents | Memory | Files** 四个标签页，以及标题栏中的 **Config** 齿轮按钮。
- **Agents 与浮动检查器**（`t3-project`）：可按任务、卡片、状态或角色搜索筛选活跃与历史 worker 及 Lead；点击任意 agent（或顶部常驻 Lead）即可打开可拖动的浮动检查器（`kind: "window"`），包含 **Overview**、原始 **Report**、**Learnings**、**Artifacts** 与按需只读的 **Session** 对话记录，并提供实时 **Peek**（`terminal.peek`）、**Focus**、显式 **Resume**（仅在 `canResume` 时可用）以及默认关联同卡片的 **Follow-up**（Lead CLI 享有同等操作）。卡片、任务、产物与记忆之间支持双向跳转。
- **Memory**（`t3-project`）：分为 **Knowledge**（明确区分 `current` 与 `proposed · shadow`）、**Activity** 和 **Needs you**（冲突与过期决策优先并给出原因，其后为影子提案），附带证据来源计数与经过校验的 Plannotator 深链接。不支持 `proj room` 的旧版 `proj` 仍可正常使用 Cards、Files、Budget 与 Config，并如实展示降级状态。

## 2026-12-17

- **Project** 默认打开 **Cards** 标签页（`t3-project`）：列出项目 Plannotator Board 上未关闭的卡片，分为 **Needs you**、**In progress** 和 **Up next**，每张显示所在列、距上次更新的时间（过期时为琥珀色）、等你处理的事项、最新进展、可跳到对应终端的 worker 标签，以及可打开文件预览的 artifact 标签。Board 和线程按钮在 Zen 中打开。有卡片过期或等你处理时，标签页显示数量和琥珀色圆点；底部提示有多少在运行的 worker 没有关联卡片；Board 离线时页面会说明。它需要 Wave 2 版本的 `proj show --json`；旧版 `proj` 仍能加载，标签页会提示升级。
- **Project** 的 **Files** 默认只显示交付物，最新的在前，可用 **+ Media** 和 **+ Scratch** 按钮加入其余文件。含 `index.html` 的 studio 文件夹显示为一行，作为网页打开；文件带有 `empty`、`broken` 和 `→`（符号链接）标记。上下文预算条现在分为 7 段（新增 Open work 和 Artifacts），超出上限时会指出最大的部分并显示 `proj` 的警告。
- 文件预览（`shared/file-browser/`、`t3-project`、`t3-routes`）：HTML 文件显示为卡片，含标题、大小、**Open in browser**、**Annotate** 和 **View source**；视频、音频、PDF 等二进制文件显示信息卡片，不再按文本读取，且不可编辑。
- Board 卡片标记的提示文字会写出卡片名称（`shared/plannotator.js`、`t3-inbox`、`t3-agents`）：`[In progress] 标题`，等你处理时加上 `You: …`。

## 2026-12-15

- 右侧面板新增 **Routes** 页（`t3-routes`，`cmd-shift-o`，或面板 `+` 菜单里的 **Routes**）：这台 Mac 提供的每个网页服务都是一张卡片，显示所属 agent、端口、状态（Exposed、Local、Down、External）和 Expose 开关，分为 **This space**、**All** 和 **Hidden**。**Preview** 实时显示页面，**Annotate** 在 Plannotator 中打开它，二者都占满整个面板，点 **← Routes** 返回；Annotate 的批注发给该路由的 agent，标题栏的标签写明发给谁（`Plannotator → Feed PT · Lead`）。每张卡片还能在 Zen 中打开、复制链接、显示供手机扫描的二维码、固定到当前 space、隐藏，以及在确认后结束进程。Stop、Expose、Hide 和 Pin 都可撤销。它需要 agents2 提供的 `local-web-gateway routes`；没有时页面会提示应用 agents2。
- Plannotator 邮件标记改为简洁的分诊方式（`shared/plannotator.js`、`t3-inbox`、`t3-agents`）。没有需要你处理的内容时不显示圆点，单击直接打开该项目的 Plannotator Inbox（`#project=<prj_id>`），提示文字如 `Open agent-infra Inbox (2 done)`。有待处理的线程时显示圆点，弹层只列出有未回答问题、阻塞工作或未读的线程，下方是一条细分隔线和 **Open <项目> Inbox (N done) ↗**。已完成的线程不再堆在弹层里。Project Lead 或 Chief 的项目已在 Plannotator 中时，即使当前会话还没有任何线程，也会显示安静的邮件标记，随时一键打开其 Inbox。
- Inbox 顶部固定的 Chief 槽位现在与项目负责人（Project Lead）卡片保持一致（`t3-inbox`、`t3-chrome`、`t3-menu`、`shared/lists-filter.js`、`shared/layout-settings.js`）。它采用同样的 48px 卡片高度，显示状态与相对时间、Plannotator 邮件和看板卡片标记、悬停详情卡、悬停 Settle／Un-settle（卡片和右键菜单中均无置顶与稍后提醒）、完整键盘导航，以及位于分割线上方的子 agent 折叠标签和嵌套子 agent 行（即使开启 **Leads only** 仍可见）。
- 在 **Herdr Inbox 设置 → Sidebar** 中新增 **Chief name**（`chiefAlias`）与 **Chief badge**（`chiefIcon`：单色 `Shepherd` 或彩色 `HAL`），并在筛选弹层中新增 **Hide Chief** 开关（默认显示、持久化保存、计入筛选数字徽标、由 **Clear filters** 重置，且从外部跳转到 Chief 时自动重新显示）。

## 2026-12-14

- Plannotator 链接改在 Zen Browser 中打开（`shared/plannotator.js`、`t3-inbox`、`t3-agents`、`t3-project`）：邮件标记、看板卡片标记，以及 **Project** 的 Inbox 和 Board 按钮。没有安装 Zen 时仍像以前一样用默认浏览器打开。看板卡片链接和 **Project** 的 Board 按钮现在带上所属项目（`#board&project=<prj_id>&card=<crd_id>`、`#board&project=<prj_id>`），这样标签去重工具能让每个项目只保留一个 Plannotator 标签页；不知道项目时链接与以前相同。
- 新增 **Projects only** 筛选，位于 **Leads only** 旁边（`shared/lists-filter.js`、`t3-inbox`、`t3-chrome`、`t3-spaces`、`t3-agents`）。它保留所有带 `project=<slug>` 标签的 agent，负责人和 worker 都算，隐藏不属于任何项目的 agent；Spaces 只保留含有这类 agent 的 space。与 Leads only 不同，项目卡片下方仍显示子 agent，照常可用小标签折叠。两者同时开启时只显示项目负责人。它计入筛选徽标，会被 **Clear filters** 清除，跳转到被它隐藏的 agent 时会自动放宽。
- `proj` 的 Chief 在 Inbox 顶部有自己的一行（`t3-inbox`）。带 `project.role=chief` 且不属于任何项目的终端离开列表，在列表上方显示为安静的一行：状态标记和名字（`project.title`，否则为 `Chief`），下方一条细线。无论筛选或搜索如何它都在，是当前查看的 agent 时高亮，点击即跳转。没有 Chief 运行时，这一行不存在。
- **Project** 的 **Config** 不再因单击就修改 **Worker mode** 或 **Default worktree**（`t3-project`）。单击会在该行打开一个小选择条（`subagent` `tab` `space` 或 `true` `false`，当前值高亮，另有 `×`）；只有选择不同的值才会保存，随后该行显示 `Updated Worker mode → tab`。选择当前值、点 `×` 或按 Escape 会直接关闭，不做任何写入。
- **Project** 页的 **Files** 标签现在使用共享文件浏览器（`shared/file-browser/`、`t3-project`）。`artifacts/` 按目录层级展示并自动折叠单子目录，`/` 实时筛选，支持 Vim 键位（`j`/`k` 移动、`h`/`l` 折叠与展开、`Enter` 预览或切换目录、`esc` 返回终端），底部操作栏提供 **Preview**（`↵`）、**Annotate**（`a`，后台独立运行 Plannotator 不阻塞面板）、**Neovim**（`e`）、**Default app**（`o`）、**Copy path**（`y`）和 **Edit**（`E`）。预览支持分栏与全屏切换（`f`）、源码视图（`s`）、前后文件切换（`[`/`]`）以及原位编辑（`cmd-s` 保存并刷新 16 KB 上下文预算）。
- 项目卡片又回到一行（`t3-inbox`）。它的标记带一圈细边框，用来区分项目和普通 Space，取代了皇冠。名字后面紧跟子 agent 小标签（折叠时 `1 ▸`，展开时 `1 ▾`，有浅色描边，悬停变亮，提示为 `Show 1 agent` 或 `Hide 1 agent`）以及邮件和看板标记；右侧角落只放状态，悬停时换成置顶、稍后提醒和 Settle，什么都不会移动。有分支或说明时，仍显示在名字下方。Inbox 卡片不再显示 agent 对话数。悬停子 agent 行现在显示它自己的详情：名字、程序和状态及时长，如 `Working · 12m` 或 `Done · 3m ago`，而不是负责人的。
- 右侧面板新增 **Project** 页（`t3-project`，`cmd-shift-j`，或面板 `+` 菜单里的 **Project**）。它跟随聚焦终端所在的 `proj` 项目（先看 `project=` 标签，再看 space，再看目录），显示项目名、负责人和 worker，以及 16 KB 上下文预算：一条按 Contract、Inline links、Onboarding、State、Memory 分段的进度条，接近上限变琥珀色，超出变红。**Files** 列出核心文件、`links/` 和 `artifacts/`：点一个就在面板里阅读，**Edit** 在原处修改（`cmd-s` 保存，Escape 返回），也可在外部打开。`nexus.json` 和 `~/.agents`、`~/.pi` 下的文件只能阅读。**Config** 可把每个链接在 inline 和 reference 间切换，设置 `proj config set` 允许的六个 `nexus.json` 键（`proj` 报错时显示在该行下方），并只读显示 bootstrap 信任状态：在终端里用 `proj trust <slug>` 批准。标题栏可打开项目的 Plannotator Inbox 和 Board。
- Inbox 卡片对齐了（`t3-inbox`）。项目卡片第一行只有名字和状态，子 agent 数量以及对话、邮件和看板标记移到低调的第二行，状态旁的空白不见了。悬停只把状态换成置顶、稍后提醒和 Settle，第二行一动不动。每行最后一个图标、时间、子 agent 的状态标记和悬停控件现在都止于同一条右边线。
- 处理 Plannotator Board 卡片的 agent 现在会显示这张卡片（`t3-inbox`、`shared/plannotator.js`）。终端带有 `card=crd_…` 标签时（`proj spawn --card` 会设置），它的 Inbox 卡片、已处理行和子 agent 行会出现一个低调的灰色看板图标，悬停时变亮。提示是 `Open card on the board`，点击即在该机器的 Plannotator Board 上打开这张卡片（`<base>/#board&card=<id>`）。它占固定 16px 的位置，不会挪动标题或悬停控件。
- Inbox 卡片更安静了（`t3-inbox`、`shared/plannotator.js`）。悬停卡片不再移动标题和标记：角落始终为置顶、稍后提醒和 Settle 留出位置，Settle 现在是一个对勾图标（提示仍是 Settle agent 和它的快捷键）。agent 对话数和 Plannotator 邮件标记改为低调的灰色，不再有蓝色底色和蓝点，让名字和状态成为主角。单行的项目卡片更高，皇冠也更贴近名字。
- Inbox 现在能区分 `proj` 项目（Project）和普通 Space（`t3-inbox`）。负责人的卡片就是它的项目：一行里是项目名、一个低调的皇冠、子 agent 数量和状态，下面是它的子 agent。只是重复名字的标题（如 `Thoughtbox RS` 下的 `👑 Thoughtbox Lead`）不再显示；多说了内容的标题保留在低调的第二行。在 `main` 上的负责人不显示分支和程序图标，详情卡里仍然有。其他卡片仍是 space 在上、标题在下。按 Space 分组时，项目卡片在 space 标题下只写 `Lead`。

- Inbox 卡片下方现在显示它的子 agent，和 Agents 列表一样：树状引导线、程序图标、名字和状态标记；点击一个就 Peek 它（`t3-inbox`）。默认展开；标题旁的箭头可把它们折叠成一个数字，折叠时需要你的子 agent 仍然显示。**Leads only** 现在在 Inbox 和 Agents 中只显示负责人本身：没有子 agent 行，也没有折叠按钮。
- 由 `proj` 启动的子 agent 显示可读的 `project.title` 标签，如 "Fix NSSpellChecker Root Cause"，代替 slug 名字，见于 Inbox、Agents、窗格标题和菜单（`shared/name.js`）。带该标签的顶层 agent 也优先用它而不是含义不明的终端标题；你命名过的标签页仍然称呼其中唯一的负责人。
- Filter 弹层不再列出无法缩小范围的选项（`shared/lists-filter.js`、`t3-chrome`、`t3-inbox`）。**Updated** 隐藏与前一个时间段包含相同 agent 的更宽时间段，于是 "Last 3 days 4、Last 7 days 4、Last 30 days 4" 只剩一行；你选中的选项始终保留。**Project** 在 All 和 Projects 标签页中隐藏没有匹配 agent 的项目（除非已选中），匹配的项目不再被挤出视野。Projects 标签页的第一行上方和最后一行下方留出了空间。
- 从 agent 菜单或 Inbox 卡片打开的 Plannotator 会话现在落在它所属的项目里，Inbox 页面直接显示该会话，而不是别的项目的列表（`shared/plannotator.js`、`t3-inbox`、`t3-agents`）。没有项目的会话照旧打开。
- **Copy address** 现在连同 agent 的名字一起复制地址，如 `👑 Project Layer Lead (t28c)` 或 `Nano bench (jetson/t7)`，粘贴进提示词时就知道是谁（`t3-menu`，agent 与窗格菜单）。只以程序名或地址称呼的 agent 仍只复制地址。

## 2026-12-13

- **Filter** 弹层跟随 `proj` 项目（`shared/lists-filter.js`、`t3-inbox`、`t3-agents`、`t3-chrome`、`t3-spaces`）。**Not seen** 下方的 **Leads only** 只留下带 `project.role=lead` 标签的 agent，Spaces 也只留下有负责人的 space。在 **Project** 中选一个 space 时，也会留下带有该 space 中 `project=<slug>` 标签的所有 agent 和 space，所以项目的负责人和它在别的 space 里的 worker 会一起显示。Leads only 计入筛选按钮的数字，跳到被它藏起的 agent 时会放宽，**Clear filters** 一并清空；只有 agent 带该标签或筛选已开启时才出现。
- 置顶的 agent 现在在 Inbox 与 Lists 中遵循筛选：符合的置顶 agent 仍在 **Pinned** 中置顶，不符合的会隐藏直到清除筛选。跳到被隐藏的置顶 agent 时，会像其他 agent 一样放宽藏起它的筛选。
- 为 `work` 列设置 320px 最小宽度（`layouts/herdr-inbox.json`），避免在较窄或缩放后的窗口中打开较宽侧边面板时把终端窗格挤压到 2 列。
- 重命名过的标签页在分屏后仍用它的名字称呼原来的 Agent（`shared/name.js`）。以前标签页里多了第二个顶层 Agent（比如在负责人旁边恢复的 Pi 会话）时，两张卡片都会丢掉标签页名字、改用终端标题，于是 "👑 Thoughtbox RS Lead" 显示成 "pi | you-are-the-project-lead"。现在标签页里最早的顶层 Agent 保留标签页名字，之后加入的 Agent 显示自己的标题，没有标题时显示带标记的标签页名字。未命名的标签页仍回退到 Agent 自己的标题。

## 2026-12-11

- 布局改名为 **herdr-inbox**，与仓库同名：Herdr 的布局选择器显示 herdr-inbox，文件是 `layouts/herdr-inbox.json`，快捷键在 `keys.json` 的 `layout:herdr-inbox` 分区。`scripts/update.sh` 会迁移旧的 herdr-t3 安装：布局选择、快捷键和状态转到新名字，旧文件保留为 `layouts/herdr-t3.json.bak`。更新后在布局选择器里选一次 herdr-inbox。

## 2026-12-07

- Plannotator Inbox 指示图标（`shared/plannotator.js`、`t3-inbox`、`t3-agents`）现在会在终端缺少 `claude.session` 标签时，从 `~/.claude/sessions/<pid>.json` 按进程 PID 解析 Claude Code 会话，与现有的 Pi 和 Antigravity PID 回退方式一致。

## 2026-12-02

- 侧栏卡片与行上的 Plannotator Inbox 指示图标（`shared/plannotator.js`、`t3-inbox`、`t3-agents`）现在与 Plannotator 的实时附着状态保持一致：未附着活跃 agent（需满足 `live: true` 且 `state !== "ended"`）的会话和已标记 `session_ended` 的线程不再显示 Inbox 图标，续接与启动的活跃会话按 Plannotator 自身规则归属线程。
- 为分屏终端窗格新增 **Move to new tab**（支持窗格标题栏悬停按钮与右键菜单、终端右键菜单、缩放分段以及面包屑和侧栏的 agent 菜单），并为分屏标签右键菜单新增 **Split into tabs**（`t3-menu`、`t3-pane`、`t3-tabs`）。移出分屏时保持原有 `hc` 终端、滚动历史、`keep` 与 `where=`／`herdr.tab` 标签不重启并在同一 space 中紧邻原标签打开；单窗格标签自动隐藏该项。
- Smart Rename 写入的 pane 名现在在所有地方命名它的 agent，且优先于 Pi 会话标题：Inbox 卡片、Agents 行、标签栏和窗格头（`shared/name.js`）。Smart Rename 用终端标签 `smart-rename.pane` 标记它。两个 agent 共用一个标签时，在其中一个上按 `ctrl-shift-r`，该 agent 的卡片和窗格头会变，旁边的 agent 和标签保持不变。手动输入的 pane 名仍排在 Pi 会话标题之后，`#1` / `#2` 仍是最后手段。

## 2026-11-30

- 改进 Inbox、Agents、标签栏、窗格头、Go to 与菜单中的 agent 命名规则（`shared/name.js`、`shared/session-titles.js`）：对所有 harness 统一过滤命令行、路径、URL、UUID 与无意义 ID 作为标题；同标签内多个未命名 agent（或未命名标签内的 agent）按需解析 Antigravity、Pi、Claude Code 与 Codex 的真实会话标题或首条提示（并可回退到 Plannotator 线程标题）；仍重名的同标签 agent 按分支、目录、harness、模型或固定序号（`#1`、`#2`）稳定区分，且窄侧栏截断标题时始终保留区分标记。

## 2026-11-29

- 在 **Herdr Inbox 设置 → Sidebar** 中新增 **Working agents** 位置选项（`Top (below Pinned)` 或 `Bottom`）；置顶时 Working 默认展开显示在 Pinned 正下方，且 `cmd-]`／`cmd-[` 按 Pinned → Working → Active 顺序切换。
- 按 `cmd-k` 打开筛选弹层现在将搜索框置顶并立即聚焦，输入即实时筛选（同时匹配标题、分支与 space 名），输入期间可用 `↑`/`↓` 与 `Ctrl+J`/`Ctrl+K` 浏览选项，按 `Enter` 切换筛选但不关闭弹层，按 `Esc` 退回 `j`/`k`/`h`/`l` 导航后再关闭。将 **Ordering** 更名为 **Sorting**，提供 **Priority**（Needs you > Done > Idle）与 **Updated** 两种排序。
- 打开或切换侧栏现在自动将键盘焦点交给当前列表（Inbox 或 Agents），并在 Inbox、Agents 与 Spaces 中提供完整键盘导航：`j`/`k` 与 `↑`/`↓` 移动，`h`/`←` 折叠分组或跳回父级标题，`l`/`→` 展开分组或进入首项，`Enter` 打开/切换，`Esc` 返回终端，`/` 进入 Inbox 搜索。
- 修复品牌栏与独立 Inbox 的多 space 筛选按钮（`t3-chrome`、`t3-inbox`）：选中多个 space 时按钮自适应加宽且不再与模式切换图标重叠，并排清晰显示最多 4 个已选 space 图标（5 个及以上显示前 3 个加 `+N`），同时涵盖休眠项目。
- Inbox 与 Lists → Agents 的所有分组（**Space**、**Updated**、**Status**、**Machine**）现均在分组标题下干净缩进（无竖线），Inbox 按 **Space**／**Machine** 分组时省略卡片内重复的 space 标题行与服务器图标。**Group nesting** 缩进深度（`Off`、`8px`、`14px`、`22px`、`28px`）与 **Compact grouped cards**（`On`／`Off`）均可在已更名为 **Herdr Inbox** 的设置页中调整。
- 在 Inbox 与 Lists（`t3-inbox`、`t3-agents`）的侧栏 agent 卡片与行上新增 Plannotator Inbox 关联指示（支持 Pi 与 Antigravity 会话）：有关联线程时显示低对比信封图标，存在未回答问题或等待决策时加显示强调色圆点；单条线程点击直接打开对应链接，多条线程点击弹出选择器。支持本机与远程机器，远程 agent 自动打开对应机器的 Tailnet Inbox 链接。
- 置顶（Pinned）的 agent 在 Inbox 与 Lists 中现在忽略所有筛选条件并始终置顶显示，聚焦可见的置顶 agent 也不会清除当前筛选。
- 将 agent 切换导航（`cmd-]`／`cmd-[` 与 `ctrl-shift-]`／`ctrl-shift-[`，绑定至 `t3-tabs.next`／`t3-tabs.prev`）限制在 Inbox 与 Lists 当前侧栏可见的行内，遵循当前筛选条件、折叠分组／折栏与 Settled 分页；当前聚焦的 agent 不在可见列表中时，Next 进入第一条可见行，Prev 进入最后一条可见行。

## 2026-11-28

- 将侧栏 **Filter** 按钮移至顶部品牌栏（Inbox／Lists 切换按钮左侧，快捷键 `cmd-k`），由同一份共享状态驱动 Inbox、Spaces 与 Agents 的筛选、**Grouping**（`Space`、`Updated` 按天分组 `Today`/`Yesterday`/`Last 3 days`/`Last 7 days`/`Older`、`Status`、`Machine`；再次点击当前分组可取消回到 `None`）与 **Ordering**（`Updated`、`Status`）。弹层支持方向键与 Vim 键（`j`/`k`/`h`/`l`、`Enter`、`/`）浏览与操作，顶部为带安全三角防误触的级联子菜单，下方为 **Filters**（**Title...**、**Not seen**、**Updated** 时间范围及自定义日期、**Agent**、连接多台机器时全部列出的可叠加 **Machine**，以及沿用主列表图标与字体的可搜索 **Project**），带实时分面计数与底部固定 **Clear filters**（保留 Grouping 与 Ordering）。顶部按钮保持紧凑无文字：未筛选时为筛选图标，仅选 space 时为 space 图标，仅选单机时为高亮机器图标，其余情况显示图标加数字计数；移除原 Agents 标题行上的单机筛选与排序／分组按钮。

## 2026-11-25

- **Ctrl+Tab 切换 space 面板的标签**：Files、Review 或 Mentions 持有键盘时，切到下一个标签（最后一个之后回到第一个），并让它拿到键盘，下一次按键接着切（`ctrl-shift-tab` 往回）。只有一个标签时不动作；焦点在终端时仍切终端标签。在 `keys.json` 对应页面的 `mod:` 段里绑定（`t3-tabs.panel-next`／`t3-tabs.panel-prev`）。
- 面板里放了 Mentions 的布局：`t3-tabs.mentions` 是一个开关。面板关着或停在别的标签时，打开面板切到 Mentions 并把键盘交给它；已经在显示 Mentions 就收起面板，把键盘还给来时的终端。键盘在哪里都是同一个绑定（`global` 和 `layout:herdr-t3` 里的 `cmd-2`，默认键不变）。`t3-tabs.panel-close` 只做收起那一半。

## 2026-11-23

- 鼠标移到未置顶的 Inbox 卡片上（工作中的也行），右上角最左边出现图钉按钮，在时钟和 Settle 之前：点一下即可置顶，不用拖动或右键。
- 连接了其他机器时，Inbox 的 **Filter by space** 菜单最上面列出机器：全部机器（All machines）、本机（This computer）或某台机器。选一台只看它的卡片，下面的 space 列表也只剩这台机器的 space，仍可再选 space。只按机器筛选时，按钮用强调色显示机器名。机器离线或被移除时显示全部卡片，等它回来再恢复，选择会保留。
- 连接了其他机器时，Lists 里 Agents 标题行的排序左边多了筛选按钮：**Show agents on** 全部机器（All machines）、本机（This computer）或某台机器。筛选后按钮用强调色显示机器名，分组、数量和 `cmd-]`／`cmd-[` 只算这台机器的 agent。机器离线或被移除时显示全部 agent，等它回来再恢复，选择会保留。
- 品牌栏右端的 Show lists／Show inbox 按钮回来了：点它在 Lists 和 Inbox 之间切换侧栏。`cmd-shift-l` 和设置 → Sidebar → Sidebar shows 照样能用。侧栏窄时先让出 `Herdr`，按钮留着。
- 移除窗格标题栏（`t3-pane`）右端的状态标记（`working`／`blocked`／`done` 以及 Inbox 下的 `Settled` 勾、`Snoozed` 闹钟与倒计时定时器），不再与侧栏和标签栏重复显示状态。子 agent 按钮保留，并在任意后代工作中时直接显示工作标记。

- 统一 Inbox 与标签栏的 Undo 提示和撤销队列（`shared/notice.js`）：通过卡片按钮、菜单和快捷键连续执行 Settle／Snooze／Unpin 现可合并为同一条 Undo 提示，侧栏隐藏或切到 Lists 时按 `cmd-shift-z` 立即撤销不再有 1 秒延迟，撤销写入失败会保留提示以供重试，且临时撤销快照不再写入持久化的 `t3.notice`。
- 在详情（Details）里运行默认打开新标签的 Action 会先干净收起详情，不再误弹「Open Details again」警告；分屏运行的 Action 仍保持详情打开。
- Files 在切换主题或更改字体后自动重建代码编辑器配色；宽屏下点击错误页 **Locate** 打开文件树时同步保存偏好。
- 修复非模态键盘焦点池（`shared/focus.js`）在退出键盘模式时把外部句柄（如壁纸取景控件）错误回收到公共池的问题。
- 加固共享数据流与后台轮询：默认 Inbox 模式及独立版 Inbox 现同样清理已结束 agent 的 `t3.pins`；`t3-spaces`、`t3-inbox`、`t3-agents` 在隐藏或非当前模式下停掉多余轮询并对 `localStorage` JSON 读取加容错；`t3-spaces` 和 `t3-menu` 合并为单次只读 `git rev-parse` 并校验失败；项目图标探测跨 mod 去重并正确处理带 `#` 或无有效后缀的图标链接；`t3-tabs` 与 `t3-picker` 改用 O(1) 终端索引并清理已关闭记录；`bar-measure` 仅在紧凑态变化时写 `t3-tabs.compact`；`review.bases` 写入时清理已关闭 space。

## 2026-11-21

- **New**（`t3-new-menu`）现用独立的 `Projects` 分组标题区分已打开的 **Spaces** 与记住的 **Projects**，并将 `⌘1…9` 快捷键竖向对齐；记住的项目行（含离线远程机记录）带右端固定 `×` 按钮，也支持高亮后按 `ctrl-d` 移除记录、弹窗保持打开（不动已打开的 space 或磁盘文件）；本机目录已删除的 Space 或记住项目会变暗并标注 `· Folder not found`，点选或通过 `cmd-t`／`+`／菜单新建标签时弹 **Folder not found** 警告（弹窗保持打开便于清理）；点选离线远程机的记住项目会弹 **Machine unavailable** 提示；未命名的本机 `~` 临时 space `cd` 到其他目录时不再写入记住项目列表。
- 侧栏底栏（及独立版 Inbox）空间不足时，Undo 提示的前置摘要（如 `Settled,`）不再截成省略号，改为整段隐藏，只完整保留 `⇧⌘Z to undo`（或 `Undo`）。
- **Clean up** 现将已 Settle 的顶层 agent（**Settled**）与停在提示符的空 shell（**Idle shells**）拆成两个独立折叠分组，所有分组头、展开行和 **Left behind** 卡片右端统一常驻 54px 固定宽 **Close**／**Stop** 按钮（悬停不再抽动，一步执行、关闭前复查），展开行显示程序或终端图标，底部提供 **Close all**／**Close**；同时修复父终端已退出的顶层 agent 与启动中 agent 的归类、单窗格命名标签与 shell 进程名显示、弹窗打开期间实时剔除变更条目、过长 `closes …` 截断、远程机器名显示、清空自动关闭、仅 Done 时按 Enter 关闭及并发扫描防重入。
- 在跑过 Pi 或 OpenCode 的终端里改跑其他 agent（如 Antigravity、Claude）时，不再沿用残留的 `π - ` 或 `OC | ` 标题标记，改为正常显示当前 agent 名称。
- space 面板默认宽度改为 540px、最小 360px，不再与工作区按等权重平分且最小 480px。
- Files 现与 Review 一致：面板宽度不足 640px 时，在树里选文件会临时折起文件树，窄屏下切换树开关或点 Locate 仅作用于本次，不覆盖宽屏偏好。
- 已命名的标签分屏运行多个顶层 agent 时，没有会话名也没有有效终端标题的 agent（例如未命名会话的 Pi）不再退回程序名，改为继续显示自定义标签名；自带有效终端标题的 agent 仍各自显示自己的标题，带会话名的 Pi 仍优先显示会话名。子 agent 仍不继承标签名，由普通 shell 启动的 agent 按顶层处理。
- agent 右键菜单里，未由 Pi 会话名命名的顶层 agent 始终提供 **Rename**（与另一顶层 agent 共用标签时显示 **Rename tab**），包括在残留 `pi.session` 的终端里运行的非 Pi agent；子 agent 即使在独立标签里也不显示重命名项。
- 选中 Inbox 时，右键已结束过一轮的空闲 agent（或从面包屑标题打开它的菜单）新增 **Mark unread**：原地把该 agent 重新标回 Done、不切换路由（Inbox 卡片、窗格头、space 切换菜单以及 Lists 下的 Agents 和标签栏都会重新显示未读圆点），已 Settle 或 Snooze 的 agent 会随之回到 Active，侧栏隐藏时也可用。
- 当 space 起在本机主目录，或终端所在目录与 space 保存的目录不一致时，Files 会跟随该 space 终端的实时工作目录；在项目子目录内移动或切换标签时仍锚定在项目根。真正换根时清理旧文件／目录标签（保留 Review，原活动标签被清时落回通用 Files）、重置搜索并关闭失效菜单。
- 在非仓库目录打开 Review 看到「Not a git repository」后，终端 `cd` 进 Git 仓库时会自动恢复并加载该仓库，不再一直停在空状态。
- 修复 Inbox 侧栏在卡片未满屏时仍能上下小幅滚动的问题。

## 2026-11-20

- Home 只放一个页面或 mod（例如 asciicn 壁纸）时，侧栏右边整块都是 Home，一直到窗口顶边：没有圆角框，四周也不留边。壁纸的图连顶行下面也铺上，是一整张图；侧栏隐藏时，侧栏按钮浮在图上。Default 页面也用它自己的底色铺到顶。Home 是终端或拆分时仍带框。Home 的右下角现在就是窗口的右下角，所以保存过的构图可能差 8px 左右。
- 侧栏左上角的 Herdr 图标和名字照 T3 的品牌排布，跟在侧栏按钮后面，间距和侧栏里其他图标之间一样：图标和侧栏按钮、Inbox 按钮的图标一样大，和名字居中对齐，离名字也更近。它们始终是同一个样子：图标一直是全彩，`Herdr` 保持暗色，悬停和在 Home 时不再提亮。点它照旧回 Home。侧栏隐藏时，标签栏里只留侧栏按钮，和 T3 一样；回 Home 用 `cmd-shift-h`。
- 和 T3 一样，侧栏不会窄过它的顶行，所以窗口窄时 `Herdr` 的末尾正好落在下面 Inbox 筛选按钮的上方，不再越过它。在 macOS 上，布局文件会为此自动调整，和窗口按钮的位置一样。
- 在 Inbox 里隐藏侧栏时，标签栏开头那个 space 的图标落在原来 Herdr 图标的位置：一个图标原地换成另一个，侧栏按钮也不动。
- 工作中和加载中的标记改成静止图标，和 T3 Code 一致：工作中是虚线圆，加载是弧形。不再转圈，agent 工作时窗口不再每帧重绘。给还在加载的壁纸取景时，步骤旁显示静止的加载图标，不再有来回扫动的进度条；壁纸画不出来时，提示之后 Home 上不再留着加载图标，预览也不再保持变暗。
- 选中 Lists 时查看已醒来的 agent 不再清掉它的 `Woke`，切回 Inbox 时标记还在。
- 在 Home 上，agent 菜单里的 Settle、Un-settle 和 Snooze 现在也生效。Undo 只跳回收起时正在查看的 agent。
- Lists 的 `+` 与 `cmd-t` 走同一条路径。从 New 或右键菜单开新标签后，不管是不是当前 space，Inbox 面包屑都只留这个 space，和 `cmd-t` 一样，不再带着那里上次看的 agent；菜单只在当前 space 的 New tab 上显示 `⌘T`。没有打开的 space 时按 `cmd-t` 打开 New，不再让布局快捷键失效。
- 在 Lists 里，Snooze 到点时窗格标题和标签上的 done 圆点立即回来，不用等下一次别的重绘。
- 标签行滚动后两端的渐隐，在栏底色自带透明度的主题里也能正常显示。
- `cmd-shift-b` 立即打开详情，只有面板放大时才先还原。窗格 × 的提示显示布局关闭命令所绑定的键。
- Agents 按优先级排序或置顶时：名字后面的 space 名要么完整显示，要么不显示，宽度让给名字。Sort agents 菜单里，指针离开后该行不再高亮。
- 设置 → Sidebar → Sidebar shows：提示显示实际绑定的按键，未绑定时不写按键。Windows 和 Linux 上，面板头上的窗口按钮与标签栏同名：Minimize、Maximize 或 Restore、Close window。
- Files 所在窗口不在前台时也会读出文件树和正在显示的文件，刷新仍只在窗口在前时进行。Herdr 窗口不在最前时打开 Review 会直接读出 diff，不再一直显示「Loading the review…」到窗口回到前台。
- 详情里的 Copy path 不再弹提示。New 里远程项目的文件夹显示完整路径。Files 的文件树开关和全部展开／折叠与 Review 同名。用按键或命令打开 Review 设置里的 Language、Agent、Model 列表时，列表贴着对应的行。
- 没有变化时少做事。显示 Inbox 时，隐藏的 Lists 不再每秒重排 agent，Spaces 的轮询也做得更少；工作超过一分钟的卡片每分钟重绘一次，不再每秒一次。隐藏的 Inbox 每秒从 Herdr 读取的内容少了很多，窗格标题栏只在显示倒计时时保留 Snooze 定时器，从未显示过的 Files 页每秒什么都不做。Go to、New、Clean up、右键菜单、标签栏和窗格标题栏每次绘制只读一次 Herdr 的列表，名字、space 图标、New space 按钮和提示也复用这次绘制已读到的内容。

## 2026-11-19

- 新快捷键：`cmd-shift-l` 在 Lists 和 Inbox 之间切换侧栏（在本布局里它取代 Herdr 的 `layout.switch`），`cmd-shift-e` 在 space 面板打开或关闭 Files，和 `cmd-shift-g` 之于 Review 一样，`cmd-b` 隐藏或显示侧栏，`cmd-shift-z` 在提示可撤销时执行 Undo。和 T3 一样，撤销提示的按钮直接写出快捷键：`Settled, ⇧⌘Z to undo`。
- 在 Home 隐藏或显示侧栏（`cmd-b` 或两处侧栏按钮）时，Home 只移动一次；以前顶栏会晚一拍才跟上，Home 会跳两下。asciicn 壁纸则完全不动：它按整个窗口取景，侧栏只是盖住或露出它的左边。保存过的构图改为相对窗口，位置可能稍有不同。
- 隐藏侧栏的按钮照 T3 放在窗口按钮之后，侧栏隐藏时也留在同一个位置，收起和找回都在一处。隐藏时它只有图标：旁边的 `! 1 ◌ 2` 计数去掉了。侧栏隐藏期间，布局不显示 agent 的状态：有 agent 需要你时，Herdr 自己的通知照样会告诉你；把侧栏找回来就能看到全部。
- 品牌栏的 Show lists／Show inbox 按钮去掉了：用 `cmd-shift-l` 或设置 → Sidebar → Sidebar shows 切换。设置现在分 Home 和 Sidebar 两页。
- 侧栏隐藏时 `cmd-shift-l` 不起作用，和 T3 的侧栏快捷键一样：屏幕上没有侧栏可切。设置 → Sidebar → Sidebar shows 照样能切。
- 文件夹没有变化时，Files 不再每 5 秒重绘一次、闪一下加载标记；只有列表、预览的错误或搜索结果变了才重绘。
- 几个控件改了名，让名字说清动作：侧栏的方形笔和 Go to 的底栏叫 **New tab in…**，agent 菜单里叫 **Close pane**、**Zoom pane**／**Unzoom pane**，Inbox 里叫 **Clear Woke mark**，详情里叫 **Copy path**。
- Lists 的 Agents 会把你移到的 agent 滚进视野，指针正停在那一行时除外；滚动滚轮会让它停下。
- 面板宽度不足 640px 时，在 Review 里选中文件会收起文件树，把位置让给 diff；点树按钮可以再打开。更宽时，文件树保持你选的开合状态。
- **Clean up**（`cmd-shift-r`／`ctrl-alt-r`，或侧栏底栏的垃圾桶图标）不离开 Inbox 回收用完的终端。已 Settle 的 agent 和空闲 shell 折成一块，写明有几个、哪些 space 随之关闭，点 **Close** 一起关掉。被落下的程序，也就是所在 space 已没有在工作的 agent、却还在运行的程序（例如忘掉的 `bun dev`），各是一张卡片，写明所在 space 和进程：可以跳过去，也可以点 **Stop**（或按 `ctrl-d`）当场停掉。还有 agent 在工作的 space 里的程序，以及你正在的 space 里的程序，不会列出。没有可清理的东西时会弹出提示。
- Inbox 面包屑的 space 菜单可以就地关闭终端：指针移到行上点 `×`，或按 `ctrl-d`；有程序在运行时会先询问，菜单保持打开，可以连续关掉几个。
- **New** 会在项目的最后一个终端关闭后记住它。记住的项目排在已打开的 space 后面，选中后会在原来的机器和目录重新打开。
- **Settled** 收纳已收起的 agent，原来由 **Clear** 负责的进程清理移到 **Clean up**。**Filter by space** 只列出有 Inbox 条目或已在筛选中选中的 space。

## 2026-11-18

- Inbox 支持原位搜索，输入名字后可从紧凑结果列表打开 agent。点击图钉可取消置顶，space 筛选没有结果时可点 **Show all spaces**。
- 跳转到 agent 时，Inbox 会把对应行带入视野。卡片显示 agent 自身上报的失败，链接工作树用分支旁的图标表示。拖动卡片或扫选时切出窗口会取消手势。
- 切换 space 或离开 Home 时，目标终端、标签栏和该 space 记住的面板一起就位。
- 从项目首次进入 Home 时，当前项目保持可见，直到设置的 Home 标签准备好。
- 切到已缓存的文件标签时，面包屑与预览一起更新。目录读取很快时，Files 直接显示文件树。
- 右键菜单重新排布时仍执行选中的命令。Go to 和子 agent 菜单记住选中的窗格或终端。重新打开文件标签后，原标签的菜单和预览读取随之失效。标签或 space 的菜单打开时，若对应标签或 space 被关闭，菜单也随之关闭。
- 独立 Inbox 的 Settle 快捷键作用于按键时持有焦点的 agent。Home 在当前侧栏有下一项时启用 Next agent。Inbox、Spaces 和 New 菜单里的 New space 提供一致的机器选择。
- 从详情或 Review 计数栏选择的范围只在原 space 和仓库打开。Review 隐藏时中断的整文件读取，会在你回来时继续。
- 关闭标签时，如果范围扩大到其他终端或整个 space，会重新确认。Inbox 的 Clear 等 core 确认 Settle 后才计入。创建 Home 时只认本机明确命名的空间。
- Files 在目录读取乱序完成时跟随最后一次选择。Review 隐藏期间延后整页刷新。子 agent 一有窗格，space 菜单就提供 Close。
- 更新前会检查配置和 mod 入口。如果在复制期间保存布局或快捷键，更新器会保留修改并提示如何继续。新布局或快捷键无法暂存时，更新器在复制任何 mod 之前就停止。
- Home 首次转换期间加入的壁纸也会自动出现在列表里。同一次转换期间的多次变更会合并为一次补扫。
- 在 Files 或 Review 菜单里按 `cmd-shift-w` 或 `ctrl-alt-x` 会收起菜单，同时保留面板标签和终端窗格。
- 鼠标在终端标签内移动或停在名称上时，关闭按钮会持续显示。
- Inbox 的 Clear 只关闭打开确认框时已列入、确认时仍符合条件的终端。Custom Snooze 确认前 agent 若已需要你，会留在视野中。
- Files 会合并慢目录的重复刷新，重新选择图片会读取新内容，也能预览远程 Mac 上的图片。
- space 菜单按窗格所属 space 列出 agent，一次生成列表只需建立一份终端索引。
- 更新保留已安装 Review 栏的配置，并移除已卸载扩展的布局块。

## 2026-11-17

- 在 Inbox 下点击标签栏面包屑里的 space 名称，现在不改变原有无箭头排布（悬停或打开时文字提亮、不推动 `/` 位移），并从下方展开空间切换菜单，不再直接跳去空 shell 标签页。菜单顶部提供 **New tab**（`⌘T`），下面列出当前 space 下的全部 agent（含状态标记和缩进的子 agent；当前查看项以高亮底色和白字标出，不再额外加勾）以及非 agent 终端程序／shell，点击直接切过去（无窗格的子 agent 会打开 peek），右键列表行可打开对应 agent 或窗格的菜单。右键 space 名称仍打开原来的 space 菜单。

## 2026-11-16

- Review 的文件和文件夹行现在可拖进终端，并使用 Files 同一份右键菜单，不改变当前文件或已看勾选。已删除文件只能 Copy path、不能拖动；子组行两者都没有。

- Files：可把文件或文件夹行拖进终端粘贴路径，不按 Enter；引号与跨机器规则由 Herdr 处理，普通点击和 Insert into terminal 菜单项不变。
- Spaces 在机器名旁提示「断开后 agent 会停止」，即使机器仍已连接；点警告打开 Herdr 的修复说明和 Copy 按钮，不自动执行提权命令。旧 core 没有此报告时不显示警告。
- 关闭 Spaces 中的仓库后立即释放目录监听，不再等下一次文件变化；独立 Review 栏在切换位置时也释放旧监听，定时刷新保留。
- 检查布局不再清空 Files 图片缓存和壁纸草稿、导出主题，或启动布局初始化时的探测和文件写入；检查仍会初始化并绘制 mod。需要 Herdr 0.1.16。

## 2026-11-15

- Home 不再在收起的标签栏里画 space 面板开关：那里只露出它的下沿，却仍能悬停和点击。在 Home 照样可以用 `⌥⌘B` 打开面板。
- asciicn 壁纸只接受图片：`+` 菜单里的 Import Studio file (.ans)… 和 asciicn Studio 两行去掉了，拖到 Home 上或复制进壁纸文件夹的 `.ans`，除非是壁纸自己由图片画成的，否则不再显示。以前从 Studio 加的画、以及在有模式之前由图片加的画不再显示，各提示一次；重新添加原图即可。
- Files 和 Review 文件树里的文件夹图标、asciicn 壁纸添加菜单里的文件夹图标，改成和布局其他地方一样的画法，不再是同一图标的旧样式。
- 从旧版本升级时，改过名的设置不再自动迁移到新名字下：布局不再带迁移代码。名字没变过的设置照旧保留。
- 详情里的文件夹图标和可选 Review 栏的未提交文件图标，改成和布局其他地方一样的画法，不再是同一图标的旧样式。
- asciicn 壁纸占的内存少多了：画现在按 Home 在你屏幕上实际显示的大小绘制，不再一律按最大的 Retina 屏绘制。一张照片在普通屏上占的内存约为原来的六分之一，Retina 上不到一半；很宽的全景画铺满时本来就显示得更大，省得少些。窗口变大、移到 Retina 屏或取景时放大，画会按更大的尺寸重新绘制，期间当前这张一直留着（窗口停止变大后，照片约 0.3 秒，全景约 1 秒）；窗口变小不重画。明暗切换仍在同一瞬间完成。Retina 上看起来和以前一样；普通屏上较密的画（比如 Braille 全景）比以前稍软一些。
- Files：space 文件夹本身不是 git 仓库时，Expand all 也不再展开其中各个仓库忽略的内容，比如克隆进来的项目里的 `node_modules`、`.venv`，和 T3 一样。不在任何仓库里的文件夹照常展开；被忽略的文件夹手动点开仍然可以，并显示为变暗。
- Files：在大文件夹里点 Expand all 后，几秒钟后不会再冒出一串「This folder can't be listed」。原来每次刷新都同时读所有展开的文件夹，超过了 Herdr 能同时打开的文件数，现在每次只读几个。真的列不出来的文件夹，在它自己那一行的末尾显示 Can't list · Retry，悬停显示原因，不再在树上方堆一长串红字，树的其他部分照常显示。
- 没打开文件的 Files 页：顶上的搜索行和左边窗格头那一行对齐，和 Review 工具栏、文件头一样，不再低约 2pt。Files 和 Review 的文件树列头也改成同样的画法，所以 Review 里「Files」那一行和旁边 diff 的文件头对齐。树本身的位置没变。
- Review 设置：Language、Agent、Model 列表里，指针离开的行不再保持点亮，方向键也从列表本身的选中项开始，而不是从指针停过的地方。这些行改成和其他菜单一样的画法。
- Open in 菜单（Files 和详情里）如果在布局还没找完编辑器时就打开，找到后会补上，不再只列 Finder、要重新打开才有。
- 可选的 Review 栏：logo 按钮在菜单打开时保持按下，菜单上方不再冒出提示；再点一次关闭菜单，和其他菜单按钮一样。
- 在 Files 或 Review 里拖文件树的边缘时，如果在窗口外松开，拖动就此结束：回到窗口后文件树不再跟着指针变宽变窄直到下一次点击，宽度停在松开时的位置。
- 颜色带透明度（`#rrggbbaa`）的主题现在处处正常：按钮和标签的悬停与按下、菜单行、文件树行、Review 的 diff、徽章和焦点环都按这个颜色取比例，和其他主题一样，不再什么都画不出来。
- 用鼠标按下菜单按钮、却在别处松开后，不再留下痕迹：之后用键盘打开它（Tab 到它再按 Enter），首行照常点亮，菜单在键盘打开的位置出现，第一次 Enter 也不会被吞掉。
- Review 的范围按钮（Changes ⌄）悬停或打开菜单时，亮起的底在文字两边留出同样的空，不再贴着首字；它的左边和上面 Review 标签的框对齐。为此它的文字和 Files 第一级面包屑都稍微右移，两页仍在同一位置，切换时不动。
- 详情里 Review 的范围菜单不再每次打开都先显示「Reading review ranges…」。它先显示上次读到的数字，片刻后更新；而且详情一打开就在后台读，所以第一次打开也有数字（小仓库里从约 130 毫秒降到约 20 毫秒）。还什么都没读到时，先显示各范围的名字，数字随后补上。方向键一打开就能用。新数字到之前就选了某个范围的，等新数字到了再打开它，若它其实是空的就不打开。Review 页自己的范围菜单也一样。
- 右键菜单更统一：右边的快捷键和布局其他地方写法一样，显示 `⌘D`、`⇧⌘D`，不再是 `cmd-shift-d`。Copy address 右边不再显示地址，点一下仍然复制。菜单里的图标线条统一成布局其他地方的细线（原来有几个偏粗），Split down 换了自己的图标，不再和 Split right 一样。各处子菜单的 `›`，以及名字里没有字母的 space 显示的普通文件夹标志，也改成同样的细线。
- space 面板里页面的顶栏矮了一点：Review 工具栏和 Files 文件头从 40 改为 32 高，这一行（Changes、面包屑、Tree……）和左边工作列窗格头那一行对齐，不再低约 4pt。在 Files 和 Review 之间切换时顶栏里的东西不动。Review 的菜单仍在按钮下方 4 处打开。
- 标签栏和 space 面板里的标签改成同一种，行为一致。悬停终端标签时，× 照面板标签和 T3 盖住左端的图标，不再盖住右端的状态标记，标记一直看得见。终端标签也能用中键关闭，里面有程序在跑时和 × 一样先询问。名字被截断时悬停才显示全名，和面板标签用同一种小提示；标记一直可见，提示里不再重复状态。
- Review：树的缩进线不再穿过已看框。每个文件夹的线改为从它自己的勾选框中心往下画，不再从图标中心，所以从下面各行勾选框的左边经过。Files 的缩进线位置不变。
- agent 改写大的代码文件时，Files 不再每次刷新都卡一下。超过 16 KB 的文件每个新版本都立即以纯文本显示，内容约 10 秒不再变化后语法颜色才回来，窗口只停顿一次（200 KB 约 0.3 秒），不再每隔几秒卡一下。这样的文件切换 Wrap 时也先显示纯文本，片刻后再着色。更小的文件仍和以前一样直接着色。纯文本期间如果你滚动过，就保持纯文本，直到下次打开这个文件，所以上色不会把你甩回顶部。打开 256 KB 以内的文件仍和以前一样直接着色。超过 256 KB 的文件不自动着色，代码上方有 **Highlight anyway**，点了仍然着色。
- Files 的内容区和文件树、文件头改为靠底色区分，照 T3：代码、Markdown 或图片在主题的背景色上，树所在的列是面板本身的底色，两边一眼就分得开，不再只靠中间一根细线（这根线照 T3 保留，很淡）。Review 的 diff 和它旁边的文件树也一样。
- Files 文件头里的 Open in 改成一个带边框的整体控件，照 T3：应用图标和 ⌄ 外面一圈圆角边框，中间一根分隔线，不再像两个独立按钮。悬停时只有指针下的那一半变底；菜单开着时 ⌄ 那一半保持点亮。Actions 在栏上的 `▶ | ⌄` 也这样画。详情里的 Open in、Actions、Review 行仍不加边框，同 T3。
- 并排的按钮之间留出一点空隙（4px），照 T3：每个按钮的悬停和按下底色各是一块圆角方块，两个都开着时不再连成一条中间带凹口的条。涉及面板头（‹ ›、放大和面板开关）、Files 的 Preview、Wrap、Tree，Review 工具栏，标签栏右端的 `+`、Details 和面板开关，以及侧栏底栏。面板开关仍离窗口右边 12，面板开、关时位置不变。本来就是一个控件的仍然相接，比如 Open in、Actions 的运行和菜单两半；侧栏顶部的按钮不变。
- 各栏的按钮和标签更安静，向 T3 看齐：悬停时底下是一层很淡的文字色（4%），按下、弹层开着或当前标签稍深一点（7%），不再用主题的悬停色和选中色（maple-dark 等主题里是一整块实色）。浅色、深色主题和所有位置都一样：侧栏和标签栏的按钮、两条标签条、面板头、Files 和 Review。Files 的搜索框悬停时不再变底色。
- space 面板里的线和框少了很多，照 T3：文件树列的左边线更淡；Review 的工具栏、文件树列头、分组标签行和组说明下面都不再有分隔线；分组标签不再描边；diff 里文件头上下不再有线，当前文件的文件头也不再点亮（树里能看出是哪个）；hunk 行和注释卡从色带、描边卡片改为一层淡底；并排 diff 中间不再有竖线。Review 文件树列头的高度与 Files 一致。
- Files 文件头和 Review 工具栏的图标略小（14px），与 T3 一致；面板头仍是 16px。
- 窗格标题栏的子 agent 按钮：任一层的子 agent 在工作、而主 agent 自己没在跑时，数字前会转圈，不用打开列表就知道下面有活在跑；主 agent 在跑时，只有按钮后面它自己的那个转圈，一个标题栏最多一个；tooltip 也写出在跑的个数（`3 sub-agents, 1 needs you, 2 working`）。按钮仍不加 `!`，有需要你的时只把数字变色。
- 详情里的 **Quick Review** 行改名为 **Review**，卡片、提示和 Choose what to show 里都一样。详情现在能用键盘操作：用 `cmd-shift-b` 或在按钮上按 Enter 打开时，第一个控件拿到键盘并带焦点环；↑／↓ 在行间移动（首尾循环，也支持 Home、End 和首字母跳行），←／→ 在一行的两半间移动，Enter 或 Space 按下带环的控件。这样打开的行菜单挂在该行下面、首行点亮；菜单关掉后，键盘回到打开它的箭头。Escape 关闭详情，键盘回到打开时所在的终端。电脑名那一行不参与方向键。用鼠标打开时，第一次按方向键前不显示焦点环。
- Review 栏的 commit、分支菜单的行和其他菜单画法一致：指针或方向键所在的那一行点亮，指针移到行上变成手形。Commits / Branches 切换里当前那一页改用弹层上按钮按下时的淡底，不再用主题的选中色。
- Go to 和 New 里的按键提示（`↑ ↓`、Enter、Esc、⌘N）改成和 Home、空面板一样的键帽，照 T3 全站只有一种键帽：字和底都稍淡一点，字重 medium。
- 栏上的 **Add action**（还没有任何 action 时）悬停底改成和栏上其他按钮、Actions 的 `▶ | ⌄` 一样的淡底，不再用主题的悬停色。
- 栏上 `⌄` 打开的 Actions 菜单和详情里的一样，照 T3：**Add action** 上方不再有分隔线，每行的齿轮只在指针移到该行或用键盘到达时出现。
- 详情不再出现在错的位置。面板关着时，`cmd-shift-b` 打开的详情总是挂在按钮下面：Herdr 刚启动时不再落在应用默认的弹层位置，刚关掉面板时也不再偏到按钮右边一点。打开面板时不再先在正确位置左边一个按钮宽的地方闪一下；关闭面板时也不再先在角上停一下、等开关出现才让开。
- space 面板开关在面板打开、关闭时不再移动：两种状态都在窗口右上角，离右边 12。面板不再是卡片：面板头和页面同为顶栏底色的一整面，从顶到窗口底，靠分隔线和工作区分开，内容离边 12。

- asciicn 壁纸：切换壁纸不再让 Home 黑一下。上一张画一直留到下一张加载好，新画随即整张换上，不再在空白的 Home 上淡入。控件的交互和布局其他地方一致：指针移到切换器、卡片上的图标按钮、模式和 Fill/Fit 上不再变化，只有卡片底栏的填色按钮变成手形，和布局的对话框按钮一样。‹、› 和裁切按钮悬停时显示名字。**Delete…** 改为 **Delete**，样式与 Actions 编辑器的 Delete 相同。取景时拖动画面又能一路拖动，以前只动开头几个像素就停。
- asciicn 壁纸：切换浅色／深色时，画和背景同时换好。以前 Home 会留着旧画 0.5–2 秒，切到深色时那是深色背景上的深色墨迹，看起来就是黑屏。换成别的主题时重画快了好几倍，因为只重新上色。在同一次运行里切回用过的主题，Home 不再卡在上一张画上（那时可能一直黑着，直到重启 Herdr）。
- asciicn 壁纸：Herdr 刚启动后换主题也很快，不再只有换过一次之后才快：画旁边留着未上色的底稿，换主题只重新上色，不再重新转换，大图的等待约减半。每张画多占约一倍磁盘（宽幅 Braille 画 3MB 到 6MB）。
- asciicn 壁纸：修改当前显示的画的 `.ans` 后，重新转换期间不再换成 Lighthouse；Home 保留这张画和它的名字，裁切按钮等转换完再可用，所以取景加 Apply 不会把 Lighthouse 存成你的选择。拖入新图时，还在显示的旧画不再在新图加载期间套上新图的取景。按下 Apply 后整张卡同时变灰，不再只有模式行先灰，保存期间不会有看着能点、点了没反应的按钮。取景拖动在窗口失去焦点或在窗口外松开时结束，不会等你回来还接着拖。

- Files 面包屑的 `›` 菜单改回 T3 的做法：只有一个菜单，原地换目录，不再在旁边再开一层。点里面的目录就在这里显示它的内容；顶上的 **Back to …** 或 ← 回上一级（最高到打开它的那级面包屑），Esc 关闭，选中文件就打开。用键盘打开时第一行点亮。
- 在 Files 和 Review 之间切换时，头部的按钮（Tree 和旁边几个）不再上下跳：Files 的文件头改成和 Review 一样的顶栏，控件居中。Review 的 Changes 按钮文字起点和 Files 第一个面包屑对齐。

## 2026-11-14

- 用键盘打开的菜单和子菜单（按钮上 Enter 或 Space、→、快捷键）点亮第一行，直接按 Enter 就选中；用鼠标打开的什么都不亮，直到第一次按方向键或指针停上去。所有菜单都这样：右键和标题菜单、Snooze、Files、详情、Actions、agents 排序、子 agent、面板 `+`、壁纸添加菜单、设置页下拉框、Inbox 卡片的 Snooze，以及 Review 的范围、折叠和设置子菜单。
- 右键菜单的 Snooze 时间用 ← 或 Esc 关掉后，菜单不再报错（「This view could not be re-rendered」），键盘在子菜单关闭时回到菜单。Files 和详情的子菜单同样。
- 子菜单挂在打开它的那一行旁边，不再盖住它。两侧都放不下时（比如面板窄时 Review 设置的 Language、Agent、Model），放到空间大的一侧并收窄，不再滑到父菜单上。涉及右键 Snooze、Files 和详情的子菜单，以及 Review 的 Commits 和设置。

- Agents 列表超过 50 行时只画视口里的行，用滚轮或触控板滚动：200 个 agent 时一次重画约 400 个元素，原来约 13,000 个。这时 Tab 只能走到屏幕上的行。

- 布局里有 Review 栏时，关掉面板里的 Review 标签后，栏上不再点亮那个标签显示过的 diff 的计数，和详情的 Review 行一致。

- 设置页下拉框的选项、Review 的 base 列表和 Commits 列表（Review 页和详情 Review 行的）在指针离开行后熄灭，和其余菜单一致；以前会一直亮着。

- Lists 的 Spaces 和 Agents 行左右内距从 10 改为 8，与 Inbox 卡片一致；子 agent 行以及 worktree、子 agent 的树线随之左移 2。

- 所有菜单里 Space 和 Enter 一样选中亮起的行：agents 排序、面板的 `+`、右键菜单、Actions 菜单和壁纸的添加菜单以前只认 Enter。

- 终端很多时布局照常绘制。以前每个子 agent 计数都要把全部终端再读一遍，每个 agent 一次：终端上千时，标签栏、Agents、Inbox、Go to 和子 agent 列表每次重画都变慢，到 5,000 个左右 Herdr 就画不出它们。Files 在超大仓库里用很短、命中大部分文件的词搜索，不再中途停掉。大型 review 的文件树画文件夹行不再拖慢，空闲时面板也不再每秒四次检查 Review。

- Review 与 Files 的每一行都落在面板的 12 边上：Review 的文件头、hunk 头、行注释卡和组说明，以及两边的文件树，首末与面板头首个标签、末个按钮同边。过长的 hunk 头在离右边 12 处截断；Files 的 Markdown 预览左右从 24 改为 12。

- 子 agent：窗格标题栏的计数从 `3 agents ⌄` 改为 `3 ⌄`，有子 agent 需要你时变色；标题栏的状态标记只表示它自己的 agent，子 agent 在做什么由计数表达。点计数打开按树序排列的列表，没有悬停卡：每行是程序图标、名字和 Agents 行同样的标记，后面是工作时长、`Needs you`、红色的 `Failed`、没看过的完成圆点，或闲了多久。点行或 Enter peek，右键打开侧栏的 agent 菜单。Agents 里出错的子 agent 改写 Failed，用同一个 `!`、红色；子 agent 的完成圆点看过就消失，和顶层 agent 一样。

- 新增详情（`cmd-shift-b`，或工作区旁的 square-menu 按钮）：照 T3 详情面板的样子做的 popup，不改终端尺寸。里面有所在机器（悬停 folder 图标看目录，右键复制路径）；Open in，箭头只选 Finder 或某个已装 T3 编辑器，和 Files 共用，主半边才打开；全局 Actions；以及 Review 行。它的主半边显示 Review，行尾写 Review 正显示的范围；箭头列出各范围，只给正显示的打勾，Commits 在旁边展开、可搜索；选中就让 Review 显示它。每个菜单都挂在自己那行下面、与行同宽；动作名被截断时悬停显示全名。右键卡片可选显示哪些，或 Reset。换 space、标签或终端会关掉它，打开面板会收起它，面板自己的窗口按钮挪到展开面板的右端。
- Review 的范围菜单数量统一写成 `3 commits`、`1 file`，不再是 `2 ahead of main`、`↑2`、`↓0`；指针或按键到达前不点亮任何行；正显示的范围始终打勾，数量为 0 也能选。

- 工作列右上：控件的右缘对齐窗格头最右的控件，离窗口 12。Lists 的 `+` 在详情之前，不会把它推走；Windows 和 Linux 上窗口按钮仍在最后。Open a surface 的按键改为键帽，标题更亮，行距照 Home 的列表，并在面板里居中。
- 所有打开菜单或弹层的按钮改成和侧栏的 space 筛选按钮一样：弹层开着时提示收起，按钮保持按下，再点一次就关闭。涉及详情（以前再点会关掉又重开，提示还盖在卡片上）、面板 `+`、子 agent 计数、Inbox 面包屑里 agent 标题的菜单、agents 排序、New space 和 New tab、Actions 菜单、Files 面包屑的 › 和 Open in，以及 Review 的范围、base、折叠、设置和分析状态按钮。Review 的图标按钮补上了提示。
- Inbox 卡片和已处理行的左右内边距从 10 改为 8，状态和程序图标的右边落在上方按钮下面。Lists 模式下工作列的 `+` 改为 28，和旁边的面板按钮一样大。详情和面板按钮的悬停、按下颜色与标题栏其他按钮一致。
- 详情、面板、`+`、翻页箭头的图标，以及 Open in 的文件夹和应用图标，改用和其他图标一样的细描边。

- space 面板：Review 改为读标签工作处的仓库，即最后活动终端所在文件夹，没有时用 space 文件夹；space 文件夹不是仓库而终端在仓库里时，Review 不再置灰。标签放不下时照 T3 在后面并排显示 ‹ ›，哪边到头哪边置灰，两端渐隐；当前标签（末标签连同 `+`）自动滚入。在 Files 或 Review 里按 `cmd-t`，`+` 的菜单出现在 `+` 下方，不再落到窗口角落。标签右键菜单与行数同高。同名文件照 T3 不区分：提示只在名字被截断时显示名字，不显示路径。关闭 Review 再添加，不会接手发给旧标签的范围请求。更新前停在旧固定 Files／Review 页的面板会打开为空，重新添加即可。

- 按审查后的决定：面板里未选中的标签名与标签条里未选中的标签一样亮；菜单里的勾改用行文字色（详情的 Review 行和 Review 页的范围菜单不再用 accent 色）；详情的 Review 行停在提交上时显示提交标题，与 Review 范围按钮一致，不再是短 sha。右键电脑名保留只有 Copy full path 的小菜单，文档改成与之一致。

- 本轮新增的控件改为与布局原有控件一致。面板 `+` 再点一次会关掉它的菜单；面板空页不再从终端抢键盘；该菜单支持 Home／End／首字母跳行，不可用行与其他菜单同样置灰，检查仓库时 Review 不再先闪成不可用。面板按钮与标签条用同一种悬停底，翻页箭头与标签条同尺寸，展开面板时 Expand 按钮显示按下，surface 标签的关闭按钮有提示。Files：读不出的文件在 Locate 旁提供重试；搜索框可用 Tab 到达；面包屑以按钮身份朗读；菜单图标改为弱色，子菜单箭头与其他菜单一致。详情：Open in 菜单超过 420px 时滚动；Choose what to show 在该行下方打开；文件夹路径、Open in 和 Review 行不可用原因改用布局自己的提示；Review 行的范围名被截断时悬停显示全名；行内分体按钮被指到的那一半在整行底色上再加一层。子 agent 列表的折叠箭头有提示，列表打开时子 agent 按钮保持按下。

- Files 和 Review：两棵文件树改成一样。去掉折叠箭头，目录图标随展开开合。Review 也用 T3 的文件图标，缩进、行高、间距、悬停与 Files 相同，指针在树上时显示缩进线；已看框和改动字母保留。Files 的菜单（行右键菜单、面包屑目录菜单、Open in）改成和布局其他菜单一样的真正菜单，不再被面板边缘裁掉，Open in 的菜单和详情的是同一个；菜单开着时 cmd-w 关菜单，不关标签。匹配超过 200 个时，搜索留下文件名命中的和路径短的。不会再把一次搜索的结果显示在另一个搜索词下：还没搜的词（例如窗口在后面时）显示加载中。从标签或命令打开文件不再把键盘从终端抢走；只有点树、点面包屑或 Locate 才把焦点移到树上。去掉多选（Shift、Cmd、Cmd-A）：没有功能用得上。Files 文件头和 Review 工具栏两端都在面板内 12，与面板头两端对齐；Review 的按钮改为 28，与面板头一样，图标按钮相接；Files 的 Preview、Wrap、Tree 也相接，与 Open in 隔 8。

- 所有菜单的行改用同一种画法：Files（面包屑目录列表、Open in、行右键菜单）、详情（Open in、显示项、Copy full path）、详情的 Review 行和 Review 页的范围菜单、面板 `+` 菜单、agent 菜单、Snooze 和子 agent 列表。只在指针或键盘停在行上时高亮；此前其中几处指针移开后最后悬停的行仍亮着。快速在行间移动不再出现一行都不亮，相邻按钮的悬停也不再这样丢失。不可用的行在各处置灰一致，并用布局自己的提示说明原因。长目录列表里 ↑/↓ 会把高亮行滚入视野；打开子菜单的行在子菜单开着时保持高亮。详情的 Open in 菜单里 Space 和 Enter 一样可选中。标签名被截断时显示全名的卡片与其他提示是同一种卡片。

- Open in 和详情各行重画成一体控件。静止时分体按钮不画底和中线，只显示箭头，与 T3 一致（Review 行的箭头也是）；悬停时两半共一块底并显示中线，菜单打开时底色加深。行尾箭头和文件夹图标对齐同一竖线。Review 行行尾用弱色显示 Review 当前范围。详情卡片去掉阴影，原先阴影被弹窗裁成灰色方角。Open in 菜单与按钮右边对齐，去掉勾，VSCodium 换成自己的图标。禁用的切换按钮不再显示按下状态。

- asciicn 壁纸：`+` 现在打开一个菜单（Choose image…、Open wallpaper folder），也可以把图片直接拖到 Home 上，Windows 也行。选好的图片先以 Dots 预览，点一下可换 Braille、Blocks（`░▒▓█`）或 Quadrants，画法照 asciicn 处理图片的方式。取景卡出现在切换器的位置：读图时只显示画名和进度，画好后向上展开出模式、Fill 或 Fit 加 Reset、Zoom，Cancel 和 Apply 位置不动。用鼠标滚轮或 ⌘ 加滚动以指针为中心缩放（100%–400%），滑块和 − + 会跟着动；拖动、触控板双指或方向键平移；Enter 应用，Esc 取消。裁切按钮能给任何画取景，内置画也行；删除自己加的画改在取景卡里的 Delete…，不再放在切换器上。导入快了好几倍：1200 万像素的照片约半秒出预览（原来两秒多），大 PNG 不到一秒（原来七秒）；看过的模式立即切回，Apply 约 0.2 秒（原来 0.5 秒），启动时已保存的画直接用磁盘上画好的图。很宽或很高的图片不再被压扁。浅色主题里，来自图片的画像墨画在纸上，不再像底片；横着存的手机照片会先转正。切换画和改变 Home 尺寸时不再因重画而卡顿；切换画、换主题或 Apply 时 Home 也不再闪一下空白：原来的画留到下一张加载好。要等的地方会显示出来：读图时有进度条，第一次画某个模式时原来的画变暗、模式按钮转圈，画在加载时画名旁转圈；很快的操作什么都不显示。更新后，你加的画会重新绘制一次。

## 2026-11-13

- 删除分体箭头和重复可见名字的提示；Actions、电脑名、surface标签统一实测文字／容器宽度，仅截断时给全文，宽度未变不触发更新。

- 重建机器的 Connect 链接不再用 tooltip 重复同行机器名，保留无障碍标签。

- Open in检测完整T3编辑器名单（含VSCodium／JetBrains），不再只查四款应用。Files分体按钮与同排控件统一尺寸、圆角和图标居中，禁用时仍保留两半；可点菜单显示指针，不再继承选字光标。

- Files 的树结构、原文件图形、目录面包屑和过滤树搜索照 T3；悬停、选择与键盘焦点分开，忽略项变暗，不再混入 Review 的改动徽章。文件头控件固定占位，不适用时置灰而不挤动相邻按钮；搜索框有内边距和焦点环。面包屑、树行与分体箭头不显示tooltip。目录面包屑hover只提亮文字、不填底色，键盘焦点内环保留。展开中折叠会取消旧操作，目录读取有并发上限，行统计只在树变化时重建。

- 壁纸构图不再在每个 Zoom 档位重新栅格化全部 SVG 图块。拖动、缩放和方向键复用跟随主题的预览纹理；保存的画仍保留原始 SVG 细节。

- 图片默认 Dots，预览首行常驻 Braille、Blocks（`░▒▓█`）和 Quadrants。网格、cover／超采样块平均、autoLevels 与字形阈值对齐 asciicn Studio；颜色按明度分8档不透明度，以VGA为参照吸附到主题ANSI16。新Dots用4.5×9格，内置及已有方格`.ans`不变，重新导入原图才用新处理。切换只改草稿，分步让出并丢弃过期任务；Studio文件保留禁用的模式行。Fill/Fit、定位、缩放、Reset和Apply/Cancel在模式切换与转换中仍保持原位。
- 删除固定 Files／Review 两页，改为每 space 的可关闭标签、+ 和 Open a surface。文件共用一树，重复文件／Review 激活已有标签；面板 `cmd-t` 开 +，`cmd-w` 关活动标签。隐藏保留，关闭释放（包括 Review 范围）；每 space 只缓存最近显示三个文件的预览／Editor。树菜单可本机 Reveal、复制相对路径、写入当前标签最后的活动终端而不回车，并安全恢复文本剪贴板。终端路径点击仍未完成：宿主没有回调。

- 壁纸控件在内置／导入画、进度、预览、错误和 Studio 指引展开时保持按钮原位。不可用动作保留位置并置灰，删除确认不挪动切换器。
- 精简并统一中英文布局配方，保持在 Gallery 的收录限制内；此前配方过大，导致布局未被收录。布局行为不变。

## 2026-11-12

- 布局和附加 mod 里的按钮现在外观、行为一致。主按钮用主题的墨色填充，asciicn wallpaper 的 **Choose image…** 在显示 **Opening…** 时也能看清。禁用的按钮降到 64% 不透明、颜色不变：Actions 编辑器的 Save 不再变灰，Review 里不可用的按钮也更容易看清。对话框、弹层、窗格标题栏和侧面板上的按钮在所有主题下都有悬停底色，包括之前看不出悬停的 Catppuccin。Files 和 Review 的图标按钮平时稍暗一些，和布局其他地方一致。少数按钮尺寸略有变化：窗格标题栏的子 agent 按钮、Lists 里的图钉、Snooze 日历的翻月箭头和 Review 栏的按钮。
- 阴影字符密集的 `.ans` 壁纸现在也能导入，生成的图块不再超过单次写入的 1 MiB 上限。
- 壁纸导入保留 Unicode、短横开头和隐藏文件名。外部 `.ans`、`..ans`、`...ans` 文件会被安全拒绝；`.hidden.ans` 等普通隐藏文件照常支持。
- Apply 已保存字符画、却无法生成最终壁纸时，预览保持打开，可以再点 Apply。草稿未变且已保存文件的内容核对一致时，重试沿用该文件，不重复保存；之后取消也保留已保存的字符画。
- 确认删除壁纸时，一并取消正在进行的转换，迟到的结果不再把已删条目或缓存带回来。
- 修复细节较多的 Dots 壁纸能预览、点 Apply 却报 `Text file exceeds 1 MiB` 的问题。较大的 Studio `.ans` 文件也使用同一保存流程，保留画面内容且不覆盖已有文件。
- 面板页签栏固定为 40px 高，拖动下边缘不再拉出大片空白；面板仍可左右调宽。
- asciicn 壁纸的 `+` 卡片把 **Choose image…** 和 **Import Studio file (.ans)…** 分开，**Create in asciicn Studio…** 展开三步操作，**Open folder** 作为后备入口。图片默认用 Braille 在整个 Home 上预览，可切换 Blocks 或 Dots（半调圆点）；**Apply** 保存一张壁纸并选中，**Cancel** 保留原来那张。导入的 `.ans` 沿用原来的字符画法，不出现图片样式选项。颜色跟随主题，其他 ASCII 字符用近似形状表达；只保存生成的画，不复制或修改原图；保存后没有图片编辑入口。
- 删除自己加的壁纸前会显示画名，再次确认；取消不会动文件或画面。
- Files 和 Review 各记自己的文件、阅读位置、换行和文件树宽度。长行默认自动换行；用 Files 工具栏的换行按钮、Review 设置里的 Lines，分别切换各页的横向滚动或换行。Open in Review / Open in Files 按钮和菜单项已移除，改为切到对应页后选择文件。首次更新时，两页都沿用你原来的换行和树宽选择。
- Review 的文件树每层先目录后文件，名称忽略大小写、数字按数值排（`file2` 在 `file10` 前）；diff 和上一个/下一个文件也按相同顺序。两页保留已有的拖动性能优化，宽度停稳 300ms 后重排。
- 面板每页只保留最近看过的三个 space 的完整 Files 或 Review 数据；更早的 space 留阅读选择，再次查看时重新读取。隐藏的 Files 页停止读取和刷新，两页都不保留递归目录监听。Files 只在显示时检查变化，本机通常每 5s、远程每 10s，大仓库适当放慢；Review 每 15s 刷新，两页重新显示时立即补读。
- 拖动右侧面板宽度不再卡顿：Files 的代码和 Review 的 diff 在拖动时先保持原来的折行，停下后马上按新宽度重排。以前 Files 打开一个长文件时，拖动的每一步都要卡半秒左右。Files 和 Review 旁边的文件列在面板调宽时也不再抽动。
- Review 在 Graphite 等复选框颜色带透明度的主题下不再绘制失败；未勾选框的底色保留主题的透明度。
- Review 的吸顶文件头在选中色半透明的主题下也会遮住滚动的代码，正文不再透出并和文件名叠在一起。
- Review 换行后，中文、日文、韩文的行现在也能排到面板右边，和英文行一样。以前每个字按两个英文字符宽来排，但代码字体里没有这些字，改由另一种字体来画，实际更窄，所以右边总空着一截。
- Review 换行时，每个字符占多宽改按 Unicode 的表来算，和终端一样：✅ 这类 emoji 占两列，带它们的行不会再超出面板右边；带重音的字母、由几个 emoji 连成的一个 emoji 不会再被拆到两行。

## 2026-11-11

- 在很大的 diff 上切换 Review 的范围时，页面不会再偶尔变成「This view could not be re-rendered」：长行的折行计算快了好几倍，而且不再放在页面绘制的时候做。
- 动作菜单变窄了，和布局里其他菜单一样宽：220 px，原来是 280。动作名太长会被截断。它现在挂在控件正下方、右边对齐，和其他菜单挂在按钮下的方式一样，不再跟着你点的位置走；Herdr 自带布局里 Review 栏的菜单也一样。
- 标签栏最后一个按钮（面板按钮或 `+`）现在正好在窗格头最后一个按钮上方，离窗口圆角的距离和侧栏按钮离侧栏边缘差不多。以前往里多缩了 8 px。
- 右侧面板铺满整个工作区时，这套布局的快捷键和品牌栏的 Herdr logo 恢复可用：回 Home、上一个或下一个 agent、切换标签和 space。以前在这种状态下都没反应。从这里回 Home 一步到位，再回来面板仍是铺满的。
- 回到 Home 不再闪一下：第一帧就是完整的 Home，而不是先有一帧顶部多出一条、等标签行收起（壁纸那时还会先缩一下再放大）；从开着右侧面板的地方回来，也不再先带着面板闪一帧。
- 新的可选扩展「asciicn 壁纸」：把 Home 换成一张静止的 asciicn 风格的画，颜色跟着主题。自带 4 张（灯塔、黄昏山峦、星云、余烬），也可以从 Home 右下角切换器的 `+` 添加自己的图片或 Studio `.ans` 文件。见[可选扩展](docs/user/extras.zh-CN.md#asciicn-壁纸)。
- Review 页的范围按钮不再在工具栏上自带一层底色：和工具栏的其他按钮一样，只在悬停或菜单打开时才有。
- 在这个布局里，Review 栏只剩面板按钮：标签栏里的计数去掉了（Review 页的范围菜单里仍有各范围的数量），也不再为它们读 git。分析的转圈、`!` 或圆点在面板关着时放在按钮里、图标左边；面板开着时只显示在面板的 Review 页签上。Herdr 自带布局里计数照旧。
- 大 diff 下的 Review：文件列的计数改为当前组的，和树里列出的一致；显示一个组时，前面那个文件的上级文件夹会展开；组说明只在 AI 分析后显示，不再显示文件夹规则的模板话；二进制文件只有文件头，下面不再多一行「Binary file」；全是二进制文件的组页签，文件数前面不再有孤零零的分隔点；页签的计数也不再在每次重绘时重算。
- Review 的文件树里文件夹默认折叠，和 Files 一样；组的子组仍默认展开，点击或 `j`/`k` 跳到的文件会展开它的上级文件夹。
- 不用 Herdr T3 时，Review 栏的计数去掉了描边和中间的分隔线，平时是暗色，悬停或它就是正显示的 diff 时才提亮。logo 仍在最后、状态跟在它后面，同样没有描边。
- Review 的组是页签，照 pulls.review：工具栏下方横跨整页一行（每个页签有类别图标、增删行数、文件数、表示已看多少的进度环），选中的组单独作为 diff 和文件树。AI 分析之前也列出按文件夹分的组（Docs、Code……）。子组仍是树里的行。页签照 pulls.review 紧凑的两行（名字在上，增删行数和文件数在下），用这个布局的描边样式，当前组的高亮和文件树的选中行一样；左边和工具栏按钮、文件头对齐，字号同面板的 12px。
- Files 和 Review 的加载、空、出错显示方式一致：加载时是 spinner 加一行字，没有内容时是图标、标题和提示，出错时工具栏下方一条红条加 Retry。Files 里读不了的文件、列不出来的文件夹，现在用这条红条和 Retry，不再是一行灰字。
- Files 和 Review 现在看起来是同一个面板：面板主体和左边的窗格一样是一张卡片，每页的工具栏是它的第一行；两页都不画自己的底色，工具栏、内容和文件列（包括 Files 的行号栏）透出的都是卡片的颜色，只用线隔开；两边的工具栏都用 T3 的小号无边框按钮，内边距相同。文件行的右键菜单两页一样，Review 多了 Mark reviewed。Review 的已看勾选放在每行行首，紧跟 chevron。没有评审可显示时，Review 的工具栏照样在，只写页名。
- Files 和 Review 共用一套框架：顶部一条工具栏，内容在左，文件树在右边一列（默认 256，拖左缘调整）。每页各记自己的列宽，以及是否用工具栏最右的按钮隐藏它。Files 的搜索和全部折叠/展开按钮在这一列的列头；Review 的列头写文件数。Review 在任何面板宽度下都保持这个形状：组侧栏和设置里的 Groups: Tabs / Sidebar 删除，长距离向下滚动时顶栏也不再滑走。
- Files 和 Review 用同一个文件树画文件，照 T3：行高 24px、用布局的界面字体，文件夹带 chevron，只含一个文件夹的文件夹合成一行（`a / b`），方向键、Home、End 和 Enter 移动和打开。Review 的树和 diff 沿用相同顺序；正在看的文件是唯一高亮的一行，由点击或 `j`/`k` 设定，滚动 diff 时跟着走，以前是视野内的文件全部高亮。Review 设置里的 Files: Tree / List 删除。只有代码（Files 的编辑器、Review 的 diff）用代码字体，即设置里选的那个；路径等其他文字用布局的界面字体。
- Go to（`cmd-p`）把最近待过的窗格排在最前，越近越前，同 T3 命令面板的 recent threads，不管你是怎么切过去的：`cmd-p`、回车就回到刚才所在的窗格。你所在的窗格排最后；输入时，名字匹配的排在只靠目录或 space 匹配的前面。它取代了原来的 Back 行，那一行只认从 Go to 跳走的那一次。
- Review 页的 base 选择器把默认分支放在 Automatic 下面第一行，同 T3，其余分支仍按最近提交排。以前 `main` 最近没提交时会混在其他分支中间。
- Inbox：等你处理的 agent 排在卡片最前，不管等了多久；其余仍按回到你手上的时间排，`cmd-]` 也按这个顺序走。以前等了十分钟的会压在刚停下的卡片下面。
- 用按钮或菜单置顶时，agent 排到 Pinned 最上面，同 T3，不再排到最后。拖进 Pinned 的仍落在放下的位置。
- 有多台机器时，`ctrl-1…9` 和切换上一个、下一个 space 的键按 Spaces 看到的顺序走，同一台机器的 space 连在一起。以前在另一台机器上开的 space 可能夹在本机的 space 中间，按键会跳到别的机器上。
- Review 页照 T3 可以拿当前分支和任意 base 比较：在 Changes 下，`head →` 后面的 base 是一个按钮，点开换成别的分支，本地或远程都行（行尾开关切到远程版本），或者选 Automatic 回到默认分支。每个 space 记住自己选的 base，Changes 按它计数，Commits 只列它之后的提交。没选过范围的 space 打开 Review 时照 T3 的 diff 面板显示当前分支的 Changes，不再先显示未提交的改动或提示去选一段。范围菜单里的 Branches 子菜单去掉了；Review 栏自己菜单里的 Branches 页还在。
- 菜单的下一级改成在旁边展开，同 T3 的子菜单，不再换成另一个菜单或翻页：agent 右键菜单里 Snooze 的时间、Review 页范围菜单里的 Commits，以及 Review 设置里的 Language、Agent 和 Model。鼠标停在那一行或点它就展开；键盘用 → 或 Enter 打开，← 或 Esc 返回。指针斜穿别的行奔向子菜单时，不会被半路的行切走。
- 去掉了标签栏里的 `⧉`（Show all panes），agent 名字旁边和被 zoom 标签的窗格组末尾都不再有：还原分屏用窗格标题栏的缩放按钮或 `cmd-shift-enter`。
- space 面板的快捷键改为照 T3：`cmd-alt-b` 打开或关闭面板，停在上次的页面；键盘在面板里时 `cmd-w` 关闭面板，而不是后面的标签；装了 Review 扩展时 `cmd-shift-g` 打开 Review，面板已在显示 Review 时则关闭。`cmd-d` 仍是 Herdr 的分屏。更新时 `scripts/update.sh` 会加上新键。
- 每个 space 各记自己的面板，照 T3 按 thread 记的做法：开没开、在哪一页、放没放大，切回这个 space 时都会恢复；没打开过面板的 space 里它是关着的。宽度仍是整个窗口一份。

- 显示 Inbox 时，已 Settle 或 Snooze 的 agent 在窗格标题栏的状态标记处标出：Settle 的勾，或闹钟加剩余时间。和工作中的 agent 分屏时，一眼看出哪个已收起。

- 新增 Files：在窗口右侧新的面板里只读浏览当前 space 的文件夹，本机或其他机器都可以。用标签栏右端的面板按钮（和侧栏开关左右对称）或 `cmd-alt-b` 打开。右边的文件树把 Git 忽略的项变暗，改动的文件标 A、M、D 或 R；选一个文件在左边阅读，带语法着色、Markdown 预览或直接显示图片。Search files 按路径找任何文件。在某一行右键可以复制路径、在这个 space 的 agent 里提及它，或在 Finder 里显示。详见[使用指南](docs/user/guide.zh-CN.md#功能)。
- 整个窗口只有这一个面板：和侧栏一样高，切换标签时不动，内容跟着当前 space。顶栏有各页的页签、`⤢`（放大盖住标签区）和 `×`（关闭）。
- Review 搬进了这个面板，作为 Files 旁边的第二页，不再是标签里的窗格：没有 Review 窗格、标签和 Inbox 卡片了，`Open in` 设置也删掉了。每个 space 各记自己的评审。diff 在左边，文件在右边，组页签横跨两者上方。pulls.review 的 logo 挪到了面板的 Review 页签上。Review 页顶栏左边的范围按钮照 T3 Code 的 diff 面板，写着正在看的范围（Changes、Uncommitted、Outgoing、Incoming 或某个 commit），点开菜单换一个：上面四项带数量，下面是 Commits，在旁边展开一个可搜索的子菜单。看分支里的某个 commit 时，后面显示短 SHA，用 `‹ ›` 在这个分支的 commit 之间前后走。装了这个扩展时，`scripts/update.sh` 会自己加上这一页，并把 id 为 `review` 的 Review 栏块改名为 `review-bar`。

- 代表 agent、space、仓库、机器、标签或窗格的东西，右键都打开它的菜单，在哪里右键都是同一份。新增右键的有：Inbox 卡片和 settled、snoozed 行，Agents 的 agent 行和子 agent 行，Spaces 里仓库那一行暗行（Open、Copy path），机器标题（New space here、Connect），以及 Inbox 筛选里的 space。agent 菜单依次是 Pin、Settle、Snooze（已 Snooze 时是 Wake；Lists 下只有 Pin），然后是 Rename、Copy address、Send back，最后是 Close。space 菜单多了 New tab 和 Copy path。菜单项照 T3 分组，组之间有分隔线，当下做不了的不列出来。看着别的 agent 时从菜单 Settle 一个 agent，你会留在原处。标签栏里右键父级或变暗的标题，打开的是那个 agent 的菜单，不再是它窗格的菜单。Herdr 自带的主题和快捷键菜单在这里没有入口，已移除。
- 从标签栏菜单置顶 agent 现在也会结束它的 Snooze，和从 agents 列表置顶一样。背后是置顶、终端标签和各项存储都改成各自只经一处读写。你的置顶、Home、动作和 Inbox 收纳区的展开状态，会在布局第一次启动时自动迁到新的名字下，不需要做什么。
- 显示 Inbox 时，右上角的标签按名字收紧，间距均匀，贴着 Actions；悬停时图标变成 ×。这里不显示状态标记，所以 Lists 里每个名字后面放标记的那一格去掉了。
- 显示 Inbox 时，右上角的标签靠 Actions 对齐：放不下时，挨着 Actions 的那些保持完整，远端渐隐，不再是最后一个标签被 Actions 生生切断。Lists 里标签条被裁的一端现在也会渐隐。
- 在标签栏上滚动滚轮现在只滚动标签（上下、左右都行），不再切换到上/下一个标签；点击标签才进入它。
- 布局用到的 mod 既不在这份仓库也不在 App 里时，`scripts/update.sh` 停下、什么都不改，并说出缺哪个。以前照装不误，Herdr 下次打开就改用自带布局，看上去像这套布局没了。
- 侧栏底部的服务器图标已移除，改在 Herdr 的 Settings 里添加机器。
- 侧栏较窄时，左上角的 Herdr 名字整个隐去、只留标记，不再显示成 `Her…`。
- 收起侧栏后，侧栏开关正好落在 Herdr 标记原来的位置，不再向右偏几像素。

## 2026-11-10

- 关闭终端、删除动作、清空 Settled 前的确认框改得和布局其他部分一致：执行按钮写出动作（Close、Delete），红色文字，同 Actions 编辑器的 Delete，不再是填满颜色的 Confirm；按钮后面也不再有一条底色。
- 分屏时，你不在的那些窗格往后退一步：标题栏的图标、名字和目录变暗，悬停时恢复；照 T3 的分屏终端，不用边框来表明你在哪。需要你的状态标记照样醒目。
- 显示 Inbox 时，标签栏以你正在看的 agent 为主角，也就是 Inbox 亮着的那张卡片，照 T3 的 thread 标题。左边是 space（点它去这个 space 的空标签：已有的就切过去，没有才新建；显示 Inbox 时它取代 `+`）、看子 agent 时的父级和 agent 的名字，点名字打开它的菜单，后面的 `⌄` 也是：Pin、Snooze、Settle，和卡片上一样，标签里只有它时还有 Rename。右键 agent 名字打开同一个菜单，和 T3 一样；右键 space 打开 space 的菜单。这里只写你正在看的 agent：同一标签里的其他 agent 用它的卡片或窗格去。右边和它分开：子 agent 的标签，再是不含 agent 的标签。焦点在程序上时，agent 留在那里但不亮；从标签栏进入工具标签时它变暗，点它回去。点左边的 space 或按 `cmd-t` 开始新的事之后只有 space，上一个 agent 的名字不跟过来，直到你再看某个 agent。窗口窄时，父级缩成 `…`。agent 的窗格单独显示时（标签里只有它，或被 zoom），窗格标题不再重复 agent 的名字；分屏时每个窗格照旧写自己的名字。
- 被 zoom 且有几个窗格的标签，在标签栏里展开成各个窗格，每个一段，Lists 和 Inbox 都一样：点一段就改 zoom 它，点 `⧉` 还原分屏。以前只在标签名后面加一个 `Z`。Inbox 下，agent 自己的标签把 `⧉` 放在 agent 名字旁边，只展开不是 agent 的窗格；标签里的其他 agent 用它们的卡片去。
- 点侧栏底部的 Undo 时 Inbox 上方，以及 Review 里有整文件展开时切换主题，都不再闪出 Herdr 的「This view could not be re-rendered」警告。
- 布局有了自己的设置：点侧栏底部的 sliders 按钮或按 `cmd-shift-,` 打开，样子和 Herdr 的设置一样。改动立即生效，更新后也保留。
  - **After putting away**：和以前一样回 Home，或者选 Next card：Settle、Snooze、拖走或划走正在看的 agent 后打开下一张卡片，没有下一张就回 Home。如果你以前为此从 `t3-inbox` 的 props 删掉了 `"home"`，改为选 Next card：更新会把这个 prop 加回来。
  - **Home shows**，下拉选择：Default 是三个按钮的页面；Terminal 是主目录下的 shell；也可以选你自己的、`mod.json` 里写了 `"home": true` 的 mod。
- Home 现在只放一样东西，页面、终端或你的 mod：没有窗格标题栏，全屏程序上方也不再空出一条，不能 split 也不能关；侧栏显示时，它占满原来空标签栏的高度。Home 里也不放 agent：在它的终端里起 agent，这个 space 原地变成普通 space，按目录命名；下次回 Home 会新建一个 Home。以前它会占住 Home，回 Home、Settle、Snooze 都落在它上面。
- 窗格标题栏的子 agent 菜单去掉了顶部的计数，按钮上已经写了。每行的状态从程序图标上的圆点移到行的最右端，标记同 Agents：工作中转圈，需要你时 `!`，空闲时圆环。前面的时间或 `Needs you`、缩进和悬停详情卡都不变。

## 2026-11-09

- 设置 → Look：Herdr T3 的布局卡片直接表达这个布局的用意：只有一张需要你处理的卡片亮着，其余都折叠在 Working 里。旧图是把整个窗口缩小，缩到只剩噪点。

- Lists 不再沿用 Inbox 处理注意力的规则：
  - `cmd-shift-s` 在 Lists 里不起作用。Settle 只属于 Inbox，那里才有放它的 Settled 收纳区。
  - 在 Lists 里关掉当前查看的 agent（整个标签或它的最后一个窗格），和关掉其他标签一样，回到这个 space 里之前看的标签。以前会回到 Home。
  - Snooze 中的 agent 工作时，那一行和它的标签一样转圈。以前显示为 idle。在 Lists 下隐藏侧栏时，开关的计数也把它算作工作中。
  - 在 Lists 里切到另一个 space 的 agent，Inbox 的空间筛选保持不变。以前会被清空。
- Snooze：这一轮失败，或你在查看时给了新工作，即使这次启动 Herdr 后还没显示过 Inbox，也会结束 Snooze。以前它会一直处于 Snooze，done 圆点要到时间到了才出现。

- Inbox：Working 折叠时，它的标题与 Snoozed 的间距和 Snoozed 与 Settled 的一致。以前多出 5px。

- Lists：Agents 行不再在标题和控件之间显示远程机器图标；悬停整行，在详情里看机器名。

- 程序图标：整个布局直接使用 Herdr 官方素材，保留各组件原定的图标尺寸，以及素材自带的留白和配色。

- Inbox 的远程机器标记不再单独弹提示；悬停整张卡片，在详情里看机器名。

- Review 栏：从 logo 菜单选的提交或分支能在评审窗格里正常加载。以前要等 30 秒后读取超时失败，点计数打开则正常。
- 评审窗格：评审时读取更少、计算更少。
  - 在分支、提交或推送/拉取页面上，改工作树里的文件不再重新读取评审：只有提交、切换分支或分支移动才会。未提交改动页面仍然跟随你保存的每个文件。
  - 在同一份 diff 的提交之间切换，不再为提交列表再读一遍整份 diff。每次刷新仍会读，新提交照样进入列表。
  - 自己截断并测量长行的 jin.review，能让窗格不必在每批 diff 到达时再算一遍。
- Review：又审了一遍代码后的修复和提速，部分需要 jin.review 0.3.4-fork.8。
  - 内容相同的文件（比如几个一模一样的 `tsconfig.json`）都能加载出 diff。以前除第一个外可能一直停在 `Loading…`。读取超时后点 Retry 会重新请求缺的 diff。
  - 语法着色很密的行能显示到末尾。以前超过 400 个着色片段后，剩下的部分会悄悄丢掉；现在用前景色显示。
  - 中文或含 tab 的长行能横向滚到末尾。以前最后一段滚不到。
  - 展开的整文件会跟着换成新主题的颜色。
  - 折叠的文件在展开时才加载 diff，滚过时不再加载。
  - 大组里每来一批 diff、折叠一个文件或标记 reviewed，只重画涉及的文件：1,164 个文件的组里从 39 ms 降到 2 ms。
  - diff 和整文件按每页最多 3,000 行、10,000 个着色片段读取（仍不超过 4 MB），短行很多或着色很密的文件分段加载，不再卡住面板。（fork.8）
  - 符号链接的整文件显示链接本身（和 Git 保存的一致），不再显示它指向的文件。（fork.8）
  - 刚打开并分析过的 review 不会再被同一时刻的缓存清理删掉。（fork.8）
  - 轮询分析进度时每次少启动一个 Git 进程。（fork.8）
- Review bar：review 快捷键只在 bar 计到未提交改动时才打开未提交页。以前暂存后又改回的文件会让它打开一个空 review，而不是分支。
- Review bar：点计数一定能送到已打开的 Review 面板。以前系统时间回拨后，或刚在面板里切换提交后，面板可能忽略这次点击。
- Review bar：logo 菜单只构造看得见的行；不经按下的点击（键盘或辅助工具）在 logo 处打开菜单，而不是上一次按下的位置。
- Review 面板：组里有几百个文件的 review（比如长分支的 push）可以打开了。以前几乎每次都停在 `interrupted`：diff 旁的文件列表在知道自己高度之前会画出每一行，被打断的视图又永远拿不到高度。需要自己测高度的菜单和列表，在测到之前只画一屏的行。
- 窗格标题栏：有子 agent 的 agent 显示子 agent 数量（`3 agents ⌄`），有子 agent 需要你时改为用 blocked 色显示需要你的个数。点击后在一个和排序菜单、右键菜单同样式的菜单里列出全部子 agent：顶部是计数，每个的状态是图标右下角的圆点，行尾写已工作多久或在等什么，嵌套的缩进。列表开着时，子 agent 启动或结束会跟着增减行，全部结束后自动关闭。选一个就 peek 它；悬停一个时显示和它在 Lists 里那一行相同的详情卡。以前在 Inbox 里没有办法打开子 agent；Lists 的子 agent 行不变。
- 跳转：窗格的 `+n` 只数子 agent。以前 agent 用来跑命令的 shell 也算在内。
- Lists：agent 用来跑命令的 shell（`hc run --bg`）不再作为它的子 agent 列出或计数。那个 shell 启动的 agent 仍然列出，排在该 agent 下一层。
- Review 面板：很大的 diff 可以打开了，不管是上千个文件，还是含超长行（比如日志或压缩过的文件，每行显示前 1000 个字符）。大组的 diff 滚动到哪里加载到哪里。以前会停在 `interrupted`，或提示响应超过 8388608 字节上限。需要 jin.review 0.3.4-fork.6。
- Review 面板：切到很大的组后，可能一直卡在 `cannot read property 'get' of undefined`，只显示上一次成功的画面。现在下一次变化时会重新画这个组。
- Review 面板：修正大评审和读取中切换时的问题。
  - 文件的 diff 读取失败，或在你勾选 reviewed 时才到达，现在点 Retry 或等标记保存后会重新读取。以前会一直停在 `Loading…`，直到打开别的页。
  - 文件刚改动前点开整份文件，现在显示改动后的版本。以前旧内容会回到新文件的标题下面。
  - 大到无法显示的文件不再有整份文件按钮。以前会请求超过一次读取能承载的数据。
  - diff 或整份文件一次读取放不下时，滚动到末尾会接着加载后面的部分，8.5 万行的压缩文件也能一直读到最后一行。只有后面的部分确实读不到时，末尾才写 `The rest of this file is too large to show`。一次读取放不下的文件会在下一次读取时加载，不再停在 `Loading…`。
  - 在大组里往下滚，每批只读这批文件的 diff，不再把整个评审重读一遍。在 1554 个文件的分支里，每批大小约为原来的三分之一，加载快约七倍：从 834 KB、335 ms 降到 283 KB、48 ms。
  - diff 旁的文件列表只画屏幕上的行，每行宽度只量一次，上千个文件的组滚动和加载 diff 不再卡住。
  - 前面文件的 diff 还在加载时点一个文件，现在会滚到它的顶部。以前会停在另一个文件上。
  - 把窗格切到另一个 worktree 再切回来，第一个 worktree 只留一个监听，不再每来回一次多一个、每次变化都多读一遍评审。
  - 设置里选的语言或模型，在打开设置时的读取迟到后仍保持选中；agent 列表还在加载时，模型搜索框里输入的内容也不会被清掉。以前两者都会被撤回。
  - 换到另一个 worktree、失败后重试读取，或分析完成后，列表从顶部开始。以前会停在旧列表的滚动位置。
  - 路径里含 `:` 的文件，固定标题和“在视图中”的标记都正常。
  - 没有改动的范围显示 `No changes in this range`，不再显示 `No files in this group`。
- Review 栏：开着 Git 的 `log.showSignature` 时，logo 菜单也能打开了，以前会出错。菜单还会给每个尚未推送的提交标上 `↑`：以前要推送的提交超过 200 个时，有些会显示 `On origin/…`。
- Review 栏：评审还没打开就切到另一个 space，那个 space 的评审保持原样；logo 菜单还没读完就移到另一个仓库，菜单就不再弹出。以前前一个评审会替换掉新 space 的评审，旧仓库的菜单也会弹在新仓库上。
- Review 栏：窗口在后台时，文件变化不再启动 Git，回到窗口后一秒内计数跟上。已经离开的仓库有变化时，也不再让 Review 栏重新读一遍当前的仓库。
- Review 栏：未提交计数就是评审列出的文件数。暂存后又改回原样的文件不再计入，移动的文件只算一个。以前点 `1 uncommitted` 可能打开一份空评审。
- Review 面板：控件改用布局的主题色，和侧栏、菜单一致。
  - 悬停是一层很淡的文字色，和 Home 一样；打开、选中或在视图里的项用 `selected`，菜单里高亮的行也是。以前所有主题都是同一种半透明灰。
  - Re-run 和 Analyze with AI 用 `solid` 填充，和对话框的主按钮一样。以前是 `accent` 底白字。
  - 设置里 Unified/Split 等选项放在 `input` 轨道上，选中的用 `selected`，和 Custom snooze 一样。以前是灰色轨道加凸起的胶囊。
  - 在视图里的文件连成一块，只在两端圆角；相邻的测试文件也一样。以前每行各自一块。
  - 未勾选的框用 `input` 边框，和 T3 一样，在高亮行上也看得见。以前在部分主题里会消失。
- 有对话框或弹窗开着时，`cmd-w` 和 `cmd-shift-w` 关掉它，和 Herdr 自带布局一样：Go to、New、各个菜单、Settings、命令面板、Actions 编辑器等都是。以前会关掉后面的标签，或询问是否关闭。运行 `scripts/update.sh` 装上这些按键。
- 在分屏里关掉 agent 的窗格、标签里还有其他窗格时，留在该标签，由 Herdr 选剩下的窗格。agent 的程序自己结束时也一样。
- 同一个已命名标签里的两个 agent 各用自己的名字，侧栏、标签和窗格标题都一样。以前两个都显示标签名。父级旁边的子 agent 也不再用标签名。
- Lists 里，自己有 pane 的子 agent 只在父级下面显示一次。以前显示两次：父级下面一次，自己再占一行。置顶时仍单独一行。
- 右键不在标签里的终端（例如窗口里的终端）时，不再出现 Split、Zoom 和 Close pane，这些在那里用不了。
- 单独使用的 Inbox：Clear 的确认框大小随文字，和 Herdr 0.1.14 的对话框一样。以前固定 400×170。
- 窗格标题以 agent 名开头。终端地址从标题栏移到窗格的右键菜单（标题栏或终端上右键）：`Copy address` 旁边写着地址，点击即复制。名字只是程序名时（如 `Pi`、`zsh`）不再写在程序图标旁边。以前地址显示在名字前面。
- Inbox 卡片不再写 `1 sub-agent working`，和 T3 的侧栏一样不提子 agent：卡片的状态已经合并了它们。第 3 行的分支改为从中间截断，开头和结尾都看得到。

## 2026-11-08

- 新建标签开在 space 显示的目录，也就是第一个终端的目录：`+`、`cmd-t`、标签右键菜单和 New 都一样。以前开在 space 创建时的目录，所以 agent 换了目录的 space 会显示一个目录、新标签却开在另一个目录。
- 窗格标题里，终端地址和名字隔 6px，读作一个标签；目录仍在名字后 12px。以前三段都隔 12px。
- 评审窗格：
  - 分支对上游的标题按提交流向写：要推送是 `main → origin/main`，要拉取是 `origin/main → main`。以前写作 `To push: main` 和 `To pull: main`。
  - Review 栏 `↑`、`↓` 计数的悬停提示也这样写：`Review main → origin/main`。以前写作 `Review 2 commits to push`。
  - `Analyzing…` 不再带自己的转圈，窗格标题的转圈已经表示正在分析。
  - 其余转圈改用 `working` 色，和布局其他地方一致。以前跟着文字色。
  - 分组标签一行放不下时，横向滚动的标签在窗格边缘才被裁掉。以前在离边缘 16px 处就被截断，外侧还空出一条。
- 侧栏顶部照 T3：
  - Inbox 的 Search 行和 Lists 的 Spaces 标题行，和右边窗格的标题行对齐。以前低 8px。
  - 第一张卡片在 Search 下方 8px。以前要再低 10px。
  - 图标用 T3 的尺寸：顶部按钮（包括品牌栏）是 16px，品牌栏以前是 14px；机器行的 + 是 14px；折叠箭头是 12px。
  - 折叠箭头和机器行的 + 排在上面按钮的正下方，共两列。以前错开几个像素。
  - 顶部三排按钮的上下间距一样。
- 指针从一行移到下一行时，详情卡直接换成新的。以前旧卡会在新卡下面淡出，看起来会闪。
- 侧栏左上角、窗口按钮右边，照 Herdr 自带布局放了官方 logo 和名字。点它们回到 Home。悬停时和在 Home 时它们提亮，背后不加底色。原来的房子按钮已删除。
- macOS 上窗口按钮落在品牌栏的中线上，比以前高 1pt。
- 任何缩放下窗口按钮都留在这条中线上。缩放变化时，布局会更新你已安装的 `herdr-t3` 布局里的按钮位置。用别的名字另存的布局副本不改。
- 会滚动的弹窗列表（如新建菜单、跳转）在鼠标移过时不再滚动。以前指针落在只露出一半的行上，列表会把它滚进来。用方向键移动时，列表仍会滚到高亮的行。
- README 精简了，只讲这是什么、怎么安装、怎么上手。功能、快捷键、更新和已知限制在[使用指南](docs/user/guide.zh-CN.md)里，可选扩展在[单独的页面](docs/user/extras.zh-CN.md)。
- Inbox：
  - Settle 后点 Undo，agent 回到 Active 里原来的位置。不管用哪种方式 Settle、在哪个窗口点 Undo，都是这样。
  - 点 Undo 立即生效。以前最多要等 1 秒。
  - 对已 Settle 的 agent 按 `cmd-shift-s`，它排到 Active 顶部，和点撤销箭头、拖出 Settled 一样。
  - Settle 置顶的卡片会立即取消置顶。Settle 失败时，置顶放回原位。
  - 慢速远程机器上，Settle 不会再被迟到的旧写入撤销。
  - 后台窗口不再清掉到期的 Snooze，你回来时 `Woke` 还在。
  - Clear 的确认框标题是 `Close 2 terminals?`，和关闭标签一样。
  - Settle 按钮的提示只在当前查看的卡片上显示 `cmd-shift-s`，因为这个键只作用于这张卡。这张卡 Settle 后，它的撤销箭头也显示这个键。
  - 撤销箭头的提示改为 `Un-settle`，和拖动标记一致。
- Lists：
  - 用图钉按钮取消置顶后显示 `Unpinned, Undo`，和 Inbox 一样。Undo 把置顶放回原位。
  - 再点一次排序按钮会关闭菜单，和其他打开弹窗的按钮一样。
  - Spaces 查 git 信息时不再扫未跟踪文件，大仓库的磁盘开销少很多。
- 拖动 space 或标签时，按 Esc 放回原处，和 Inbox 一样。
- Herdr 有时会显示一个你没选的标签，比如程序自己退出时。这会清掉那里未读的 done 或 `Woke`，布局随后把它们还回去。还回去失败时只提示一次，并继续重试。以前失败时没有任何提示。
- 菜单和键盘：
  - 右键菜单一次只亮一行。Enter 执行亮着的那行，不再默认执行第一行。
  - 右键菜单支持 Home、End 和输入行首字母跳转。
  - Actions 菜单打开时没有高亮，刚打开就按 Enter 不会执行任何动作。
  - 右键菜单和 Actions 菜单里，指针离开一行就清掉它的高亮。
  - Tab 能走到 Review 栏的计数和 logo。
  - Tab 能走到新建菜单（New space、`← Spaces`）和跳转（New tab）的底部按钮。New space 的选机器步骤不再必须用鼠标。
  - 新建菜单的编号提示按平台显示：macOS 上是 `⌘1`，其他平台是 `Super+1`。
- Review：
  - 在设置里改语言、agent 或模型，只保存这一项。不会再撤回别的 Review 窗格里或刚才做的修改。
  - 快速勾选再取消“已审”，以最后一次点击为准。
- `scripts/update.sh` 不再把 mod 的测试文件装进 App 目录，并删掉旧版更新留下的。

## 2026-11-07

- 同一 core 的另一个窗口现在能认出已有的 Home，不再另建一个、并把原来的当作项目列出来。Home 看起来没有变化；你自己叫 Home 的 space 不会被认作它。
- `scripts/update.sh` 用一条命令更新已安装的布局：覆盖布局和 mod，合并 `keys.json` 并说明替换了哪些键，保留聚焦边框颜色、主题、Review 和主题导出的块。README 的「更新」一节改为只讲这个，旧的手动步骤已删除。
- 关掉正在看的 agent 时，如果它是所在 space 唯一的标签，现在会直接回到 Home。以前会先短暂显示别的 space 的标签，可能让那里的 agent 丢掉未读的 done。
- core 拒绝写入时，Settle 或 Snooze 不再留下 `Settled, Undo` 提示；Undo 写入失败时，提示也会保留，可以再点一次。
- Review 窗格的弹窗用 Esc 关掉后，再点按钮能立即打开，以前会有一小会儿点了没反应。
- Herdr 丢掉鼠标离开事件时，Spaces 里机器分组的标题不再一直亮着。

## 2026-11-06

- 整个布局的圆角、边距、尺寸和字号现在都照 T3 Code，同一种用途只有一个值。
  - **弹窗**：菜单行高 28、圆角 4、字号 14。New、Go to、Actions 编辑器、Custom snooze 和关闭确认按 T3 的对话框和命令面板绘制，圆角 16，底栏、键帽和 × 按钮也一样。
  - **侧栏**：按钮是 T3 的 28px；卡片、行和收纳区用它的间距；Inbox 顶栏 48px，Spaces 标题和它对齐；底栏 44px。
  - **工作区**：`+` 和窗格按钮 24px、圆角 8；Home 的键帽照 T3；标签栏的控件按 T3 分组。
  - **Review**：Review 栏的控件、窗格顶栏、commit 列表、设置和文件树用同样的数值。打开设置子页不再让窗格渲染失败，Collapse test files 也有图标了。
  - **菜单照 T3 下垂**：Snooze 放得下时和时钟右缘对齐，放不下时翻到左缘、向右伸出侧栏；排序菜单从按钮下方打开，右缘对齐。关闭确认和 Delete 是红色，字段标签用正文颜色。
  - **更新**：复制 `mods/t3-*` 和 `layouts/herdr-t3.*`，用 Review 的话再复制扩展，并删掉已移除的文件（`rsync -a --delete`）。单独发布的 `t3-actions` 现在也包含关闭确认。
- Inbox 空间筛选的弹层改成 T3 和布局其他弹窗的尺寸：圆角 8、内边距 4、带阴影，行高 32 且紧贴排列（之前行距 34），搜索框也更矮。搜索文字照 T3 距图标 20px，因此比名字靠左 4px，仍在按钮左缘以内。
- 切到被 zoom 藏起的 pane 时，现在会直接显示它：zoom 移到这个 pane，旁边的 pane 继续隐藏。以前卡片亮了但画面还停在原来的 pane，键盘也失效，被 zoom 的 agent 还会丢掉未读的 done。通知和外部 `agent.focus` 仍会晚一帧修正，done 会还回来。
- Lists 和 Inbox 现在用同一套规则，只是组织方式不同：按项目，或按注意力。
  - **关闭和返回，Lists 也一样**：关掉正在看的 agent 回到 Home，关掉其他标签回到你原来的标签，回到一个 space 时显示你离开时的标签。
  - **`cmd-]` 和 `cmd-[`** 按侧栏的顺序走顶层 agent，到两端停住，Lists 下以前会绕回去。Inbox 走它画出来的行；Lists 也走折叠的组。
  - **Settle 到处生效**：`cmd-shift-s` 在 Lists 和隐藏侧栏时都能用，并回到 Home。已 Settle 或 Snooze 的 agent 在 Lists、标签、窗格标题和 Go to 里都不再显示 done 圆点；在 Lists 里它留在原位，显示为 idle。
  - **隐藏侧栏后模式继续生效**：按键继续按该模式的行走，这些行隐藏时也保持最新；`Settled, Undo` 显示在标签栏 5 秒。
- Review 属于 space，因为多个 agent 共用它的工作树。
  - **每个 space 一个**：Review 栏会跳到已开着的那个，在别的标签也一样，不再新开。`Open in` 决定新开时的位置。以前每个标签各开了一个 Review 窗格的，把多余的关掉：Review 栏优先用当前标签里的那个。每个 Review 都有 Inbox 卡片，分屏也有，焦点在它上面时点亮。
  - **Settle Review 会返回**：关掉或 Settle 正在看的 Review，回到打开它之前的地方，不去 Home，因为看完通常要回去跟 agent 说话。
  - **Review 栏只统计和打开**：`3 uncommitted │ 5 ahead of main │ ↑2 │ ↓1 │ logo`。计数增减时 logo 不动；计数不再有颜色（颜色在这里表示 agent 状态），窄窗口用图标区分。logo 菜单只用来选 review 什么。
  - **切换在窗格里**：`‹ Commit 2 of 5 ›` 和这份 diff 的 commit 列表移到了窗格自己的顶栏。
  - **Analyze automatically 只对点计数生效**：从菜单选择或切换 commit 不再触发付费分析。
- 关闭标签不再消耗旁边 agent 未读的 done。程序结束、space 关闭或 Send back 时，Herdr 会短暂显示相邻标签，以前这会把它标成已读；现在离开后会恢复成未读，被清掉的 Woke snooze 也会回来。右键菜单的 Close（标签和窗格）改为和 × 一样先确认、先离开，用的是 Herdr 菜单的副本（`t3-menu`）。
- 键盘模式不再卡住：以前关掉持有它的部分，或在单独停靠 Inbox 时在键盘模式中退出，之后点卡片和行会把键盘从终端抢走。Inbox 隐藏时菜单还开着，也不再让模式一直保持。
- 再次点击打开弹窗的按钮，现在会关闭弹窗，不再关了又开：Actions ▾；Inbox 的 Search、New tab、New space；Spaces 的 New tab、New space；Home 的 Go to、New tab。
- Review 面板的设置和折叠菜单可以用键盘操作，和其他弹窗一致。Model 页打开后可以直接打字，Enter 选中高亮的行；悬停会移动高亮；↑/↓ 能到 Default 和自定义模型。Language、Agent 页和折叠菜单支持 ↑/↓、Home、End、打字、Enter 和 Space。折叠菜单或分析状态开着时，`j`、`k`、`r`、`f`、`c`、`s` 不再作用到下层的 diff。
- Custom snooze 的日历支持方向键。以前在日期或翻月按钮上按 Enter 只会关掉日历，现在和点击效果相同；日历打开时定位到已选日期。
- Agents 分组的箭头和 Review 分组的类别图标，在指针离开事件丢失时不再一直亮着。
- Herdr 不是活动窗口时悬停也能正常工作：卡片的控件、提示和详情卡会留在屏幕上，不再闪一下就消失。
- 修复了整个布局里过期或互相矛盾的状态：
  - **隐藏侧栏时**：已 Settle 的 agent 有新工作会计入开关，done 圆点也会显示；`cmd-shift-b` 和 `cmd-shift-s` 正常工作或不响应，不再报错（请改你的按键，见「更新」）。Inbox 或 Lists 没显示期间结束的 agent，保持真实的顺序和时间。
  - **Inbox**：把已置顶且 Snooze 的 agent 拖出来只唤醒，保留置顶；Undo 不再丢掉之后新加的置顶；很快按 Undo 不再闪烁；拖动在收不到离开事件时也能结束，任何缩放下都跟手。
  - **Lists**：在 worktree 里 `cd` 不再打乱 space 顺序和 `ctrl-N`。用别的方式连上的机器会恢复显示。临时机器显示真实状态，机器状态立刻更新。拖出窗口的行会回到原位。`git status` 跑得更少，一台挂起的机器不再拖住其他机器。
  - **标签和 Home**：用键回到某个 space，显示你之前所在的标签，不再是 Herdr 选的邻居。Go to 的 Back 可以跨标签。在 Home 取消关闭不再改动布局，启动时也不会多建一个 Home。拖动中标签发生变化时，不再选错或移错。
  - **键盘**：关掉所在窗格会结束键盘模式，第一次显示 Lists 或 Inbox 不再中断它。
  - **Review**：Retry 不再让窗格卡死。关掉 review 窗格后，Review 栏不再显示计数和步进。关掉自动分析对所有窗格立即生效，别的窗格不会再启动付费分析。daemon 死掉时显示失败，不再一直转圈；窗口在后台时分析结束，标记保留到你回来。
- 所有弹窗列表的移动方式统一了。Inbox 空间筛选、Actions 菜单和 Review 面板的模型列表里，↑/↓ 现在让高亮始终可见，不再跑出列表底部；New 和 Go to 里悬停一行就会高亮它，滚轮也会带着高亮走，和其他菜单一致。排序菜单没有高亮时按 ↑ 现在会到最后一行。
- Home 默认页现在是三个按钮：Next agent、Go to 和 New tab，并标出各自的按键。New tab 取代了 New space，后者在这里只会在主目录新建一个 space。Next agent 没有可去之处时会变暗。
- 隐藏侧栏时 `cmd-]` 和 `cmd-[` 也能用，和 Lists 一样按 Herdr 的顺序走。它们现在是 `t3-tabs.next` 和 `.prev`：请在你的按键配置里修改（见「更新」）。
- Inbox 空间筛选的弹层照 T3 从筛选按钮左缘展开；搜索文字之前会超出按钮。
- 显示 Inbox 时，标签栏不再和侧栏抢注意力：只放当前查看的 agent、它的子 agent 和不含 agent 的标签（在这些标签里时，你最后看的 agent 留在最左），不显示状态标记。`cmd-1…9`、上/下一个标签的键和滚轮按显示的标签走（请把新按键加进你的配置，见「更新」），关掉当前查看的 agent 后回到 Home。关掉不含 agent 的标签会回到你刚才所在的标签，不再落到右邻，旁边 agent 未读的 done 也不会被消耗。Lists 不变。
- Settle 或 Snooze 当前查看的 agent 后，现在会回到 Home：一个只显示后续按键的安静页面，不再把你带到下一张卡片。在这里按 `cmd-]` 打开最上面的卡片，Undo 能带回刚才的 agent。`cmd-shift-h` 或新的房子按钮可随时进入。它不占 space 序号（请把新按键加进你的配置，见「更新」），也能分屏放入任意 mod 或程序。
- 焦点在一个旁边没有 agent 的 mod 窗格上时，agents 列表不再点亮第一个 agent。
- Spaces 和 Agents 现在和 Inbox 一样有动画。折叠、排序、新建或关闭 space、agent 结束时，行在 150ms 内滑动和淡入淡出，大多数情况以前是瞬间跳变。
- 拖动 space 时行会抬起跟随指针，列表在落点让出位置，不再只画一条线；checkout 会带上展开的 worktree。
- Lists 和 Inbox 的行有了按下反馈，Lists 的折叠箭头交叉淡变。
- 悬停提示和详情卡不再卡在屏幕上；窗口不活动时也不再弹出。
- 指针移进卡片的 Snooze 菜单时，Settle 不再消失，时钟和菜单也不再跳动：菜单开着时卡片保持悬停的样子。
- 在行内控件之间移动时，详情卡不再闪烁：指针离开控件后卡片就回来，在行的其他位置照常显示。
- 悬停提示和详情卡淡入淡出时会滑动 4px，不再突然消失：离开提示、移到行内控件、换到下一行，都会淡出。

- New、Go to 和 Actions 编辑框打开时直接显示内容；原来的淡入会让它们先空白一下。
- 子 agent 行有了自己的详情卡，父行的卡片不再停留在它旁边。
- 关掉 checkout 后，它的 worktree 不再散开。checkout 没开且有两个以上时，它们折叠在一行代表仓库的暗色行下：点击打开 checkout 并由它接替这一行，箭头负责折叠。折叠状态按仓库保存；折叠后仍显示当前所在的 worktree。
- Lists 的外观和交互照 T3 的侧栏，仍保留 Herdr 的 Spaces 和 Agents 两栏。Agent 行高 36px，不需要关注时变淡（工作中的 70% 不透明度），时间和置顶按钮交叉淡变，悬停显示详情卡。按 space 分组时，分组头照 T3 的项目文件夹：space 标记和名字，只在折叠时显示数量和状态点，右键打开 space 菜单。折叠的分组仍显示当前查看的行，查看被折叠的子 agent 时点亮父级。重排时行会滑动。Spaces 行高 32px。收纳区标题和机器行 32px；排序菜单淡入，按键或指针到达前不高亮。
- 标签的悬停卡片不再挡路：指针移到 `×` 时收起；名字完整显示又没有状态要说时不再弹出。`×` 有自己的 `Close tab` 提示，500ms 后出现。
- `t3-theme-export` 不再丢失写入期间发生的颜色变化；导出改为 `{ name, colors }`，去掉没人读的 `light`。请同时更新 `pi-herdr-theme`。

## 2026-11-05

### 按 T3 的数值绘制

- Lucide 图标描边 1.75px，同 T3 的 CSS 把 Lucide 的 2px 调细。每个 mod 都用自己的副本，Herdr 自带的那些也一样；只有加载转圈不是 Lucide，仍用自带的。
- Inbox 的密度和 T3 侧栏一致：已 Settle、已 Snooze 的行和 Show more 为 36px，收纳区标题 32px、数量用常规字重，卡片内边距 6、圆角 6。
- 撤销提示条放在侧栏底栏，同 T3，不再遮挡列表：显示 `Settled,`（或 `Settled 2,`）和 `Undo`；空间不够时截断摘要，`Undo` 始终显示。单独停靠、没有底栏时，Inbox 仍在第一个收纳区上方显示。
- Custom snooze 的时长改用带 − / + 的数字字段，单位用下拉选择，同 T3 的对话框。
- Snooze 菜单、New、Go to 和 Actions 编辑框改为淡入。T3 同时从 98% 放大，Herdr 做不了缩放动画。
- Inbox 顶栏的 Search 尺寸照 T3 的搜索框：32px 高、16px 图标。
- New 和 Go to 的搜索框、底栏内边距照 T3 的命令面板。
- Actions 编辑框改为 T3 的 512px 对话框，高度随内容；Actions 菜单行 28px，编辑按钮 24px。
- 关闭确认改用 T3 的措辞：`Close terminal "<名字>"?` 和 "This stops the running process and clears its history."；标签里有多个在运行时为 `Close 2 terminals?`。
- 标签要移动 6px 才开始拖动，同 T3；不到 6px 松手时选中按下的那个标签。
- 键盘焦点照 T3 的 focus-visible：用 `pane.go` 移到 Inbox、Spaces 或 Agents 后进入键盘模式，Tab 走遍侧栏、标签栏和窗格标题栏的控件，当前控件有 2px 内描边；键盘落在某行时，该行悬停才出现的控件也会出现；Enter 或 Space 触发。菜单支持 Home、End，没有搜索框的菜单还支持 T3 的字母 typeahead。鼠标操作不变：点击后键盘仍留在终端。`pane.go` 向左走到边缘时现在会进入侧栏。
- 更新：用 `mods/t3-*` 各文件夹覆盖已安装的；用 Review 的再复制 `extras/mods/review` 和 `extras/mods/pulls-review`。

### 图标统一为 Lucide

- 布局和 Review 扩展的图标都换成 Lucide，和 T3 Code、shadcn/ui 一样，同一套网格。改动的有搜索、机器图标、侧栏开关、窗格标题栏的分屏/缩放/关闭，以及 Review 的 Phosphor 图标（含分类图标）；程序图标、Review 的文件图标、Windows 窗口按钮和加载转圈不变。
- 更新时：覆盖已安装的 `mods/t3-*`，用 Review 的话再覆盖 `extras/mods/review` 和 `extras/mods/pulls-review`；遗留的旧图标（`review/ph/`、`t3-pane/split-*.svg`）可以删掉。

### 对齐

- 侧栏行和卡片里的按钮悬停只变亮、不加底色，和 T3 一致：Inbox 的时钟、Settle、撤销和 Wake，以及 Lists 里机器行的 `+`、worktree 和子 agent 的折叠、图钉；Snooze 菜单打开时时钟同样只是变亮。栏、标题行和标签的 `×` 保留底色，也和 T3 一致。
- 分组标题统一成一类，照 T3：Agents 列表的分组和 Inbox 的 shelf、Spaces 的机器行一样，12px 淡色标签，数量和箭头放在最右（展开朝下、折叠朝右），箭头和状态标记同列，悬停整行时变亮。分组标签不再用状态色。
- 窗格标题的图标和第一个词对齐到第一个标签的图标和文字，也和终端正文同列。
- 标签栏的 `+`、窗格最后一个按钮和状态标记同列，距窗口边缘 10px，和品牌栏按钮一致。`+` 改为 26px，与 recipe 写的一致。
- Lists 里，checkout 的折叠箭头和标题栏最后一个按钮、状态标记同列；折叠箭头统一为 12px；`New space here` 按 space 行排版。
- 更新：复制 `mods/t3-pane`、`mods/t3-tabs`、`mods/t3-spaces`、`mods/t3-agents` 和 `layouts/herdr-t3.json`。

### 新建：space 建在哪台机器，只有一条规则

- 侧栏的 New space 在机器多于一台时先问建在哪台，Inbox 和 Lists 都一样，和 New 菜单原有的行为一致。`cmd-n` 仍然不问，直接用当前 space 的机器；机器行的 `+` 用该行的机器。
- Spaces 标题栏和 Inbox 顶栏有同样的两个按钮：New space（`folder-plus`，原来是 `+`）和 New tab（先选 space）。
- 更新时：复制 `mods/t3-spaces`、`mods/t3-inbox`、`mods/t3-new-menu` 和 `layouts/herdr-t3.json`。

### 跳转：程序，以及回到上一处

- `cmd-p` 和 Inbox 的 Search 打开布局自己的跳转（`t3-picker`，改自 Herdr 的 picker），画法同新建菜单：T3 的命令面板，两行的行带 space 标记、程序和状态标记，底部是按键提示。每个窗格一行，名字和图标与窗格标题、标签一致，不再按标签列出 Herdr 自己的标签名：输入 `lazygit` 回车，就跳到那个窗格，不管它旁边有没有 agent、在哪个 space。标签名只有你命名过才参与搜索。ctrl+d 关闭这个窗格，有程序在运行时先确认。
- 第一行回到你上次从这里跳走前的窗格，打开时就选中它，所以 `cmd-p`、回车就能来回切换。
- Pi 退出后，终端不再沿用旧的 Pi 会话名：在原处启动的 lazygit，标签和窗格标题都显示 lazygit。
- 更新时：把 `mods/t3-picker` 也复制过去，并把 `"cmd-p": "mod.open:t3-picker"` 加进 `layout:herdr-t3` 的快捷键。

### Inbox：找回 review

- 独立标签里的 review 和 agent 一样有卡片：分析时在 Working，结束后回到 Active 顶部。从任何 space 点它都能回去，`cmd-]` 和 `cmd-[` 也会走到它。Settle 就是关闭，已审标记和分析结果都会保留，可以从 Review 栏重开。
- agent 旁边的 review 获得焦点时，点亮那个 agent 的卡片，快捷键从它继续走。
- Review 栏的菜单分成 Commits 和 Branches 两页，点击或按 Tab 切换，两者不再混在一起。分支行显示最后一条提交、比默认分支多几个提交和时间；悬停时出现和提交一样的卡片，另外列出作者、与上游的差距，以及它检出在哪个 worktree。
- 退出 Herdr 时正在分析的 review，重启后不再一直转圈到你打开它：Review 栏启动时清掉这个状态，还在跑的分析几秒内会重新显示。

### 动作和 Review 成为独立 mod

- 动作移出 `t3-tabs`，成为单独的 mod `mods/t3-actions`，随布局一起提供，也[单独发布](https://github.com/JinJieBeWater/herdr-t3-actions)给其他布局用。它属于更新时要覆盖的 `mods/t3-*`；已有的动作会保留。
- 单独发布的 Inbox 仓库改名为 [herdr-t3-inbox](https://github.com/JinJieBeWater/herdr-t3-inbox)，和里面的 mod 同名；旧的 herdr-t3-focus 地址会自动跳转过去。mod 仍叫 `t3-inbox`，已装的不受影响。
- pulls.review 扩展改成 Review 栏（`extras/mods/pulls-review`）和评审窗格（`extras/mods/review`），配合 [pulls.review fork](https://github.com/JinJieBeWater/pulls.review/tree/multi-repo) 的 `jin.review` 使用；也[单独发布](https://github.com/JinJieBeWater/herdr-pulls-review)了一份。它仍是可选的，见 README 的可选扩展。

### 视觉

- 悬停提示和 T3 一样在控件上方打开，卡片上的提示不再挡住标题。上方放不下的（品牌栏、标签栏及其中的 Actions 和 Review 栏、Inbox 筛选）仍在下方打开。
- 标签照 T3 的面板标签：24px 高，放得下时显示完整名字。放不下时最长的先让步，当前标签降到 240px、其他降到 144px，再放不下就滚动，并保持当前标签可见。名字很短的标签至少 96px，`Pi` 这样的标签不再只有一条。
- 侧栏底栏改成一排图标按钮。
- 新安装时先显示 Inbox。
- 悬停标签时图标不再变化：`×` 改到标签末尾，盖住状态标记，悬停提示里加上状态文字。这里和 T3 不同，T3 是图标变成 `×`。每个标签都为这个位置留出宽度，悬停时宽度不变。
- Active 为空时留白，和 T3 一样，不再显示 `Nothing needs you.`。只有整个列表为空才居中提示；筛选后没有内容时，提示里会写出空间名。
- 窗格背后改用和标签栏相同的 `chrome`：在 `canvas` 不同色的主题里，窗格上方不再露出一道 2px 窄条。Herdr T3 自带主题的外观不变。

### 交互

- 悬停标签时，图标变成 ×，并用一个安静的悬停提示显示完整名字，时机与 Inbox 行一致。
- 工作区窄于 1024px 时，动作和 Review 栏收成图标和数字。
- mod 窗格可以给所在的标签和窗格标题栏提供标题、图标和状态；评审窗格就这样显示分析状态。
- `cmd-]` / `cmd-[` 照 T3 在 Inbox 里走：按画出来的行的顺序，到两端停住；折叠的区只算当前查看的那一行。显示 Lists 时照旧用 Herdr 的 `agent.next`。更新后，在 `keys.json` 的 `layout:herdr-t3` 分区加上 `"cmd-]": "t3-chrome.next"` 和 `"cmd-[": "t3-chrome.prev"`。
- **Snooze**，照 T3：鼠标移到卡片上，点时钟打开菜单（In 1 hour、In 3 hours、This evening、Tomorrow、Next week、Custom…）。agent 进 Snoozed 收纳区等待，到点回到原位并标 `Woke`；需要你时会提前出现，撤销、Wake 或把它拖出收纳区都能立刻叫回。
- 已置顶的卡片也能 Settle，和 T3 相同：Settle 会取消置顶，Undo 放回原位。
- 查看没有自己行的子 agent 时，点亮它父 agent 的卡片，Settle 也作用在这张卡片上。
- 从别处切到被 space 筛选隐藏的 agent 时，筛选会放宽为全部 space。
- 关闭标签或窗格时，里面有程序在运行就先确认，空 shell 直接关闭：包括 × 和 `cmd-w` / `cmd-shift-w`。更新后，把仓库 `keys.json` 里的 `cmd-w`、`ctrl-alt-shift-x`、`cmd-shift-w`、`ctrl-alt-x` 四行加进你的 `layout:herdr-t3` 分区。Agent 和右键菜单的关闭不变。

### 修复

- 折叠或展开收起区时，区标题和行一起滑动，卡片不会再从它上面滑过。
- 撤销提示条里的 Undo 改成中粗，悬停时加下划线，和 T3 一致。
- 窗格标题栏里的长名字会用满标题栏的空间，不再止于 260px。

## 2026-11-04

一大堆修复和视觉打磨，更贴近 T3 Code。

### 远程机器

- **添加机器**：侧栏底部 Settings 那一行末尾的服务器图标，Lists 和 Inbox 里都有。
- **重连**：重建过的机器会显示 Connect，用原来的名字重新配对；配对失败会留在列表里并写明原因。
- 机器标题上的 `+` 和 New space there 会在那台机器上新建 Space，本机也一样。
- 其他机器上的 Inbox 卡片带服务器图标，悬停显示机器名，和 T3 一样。
- New 菜单会标出远程 Space，新建 Space 时先问建在哪台机器上。
- Space 图标在它所在的机器上查找。

### 视觉

- Space 显示仓库自己的 favicon；没有的话，按名字从 T3 的 18 种颜色里取色，在同色浅底上显示首字母，不再是实色方块上的白色首字母。中文名显示第一个字。
- Inbox 里需要你处理、已完成或正在看的标题会亮起，其余变暗。
- 卡片的程序图标和机器图标放到第三行末尾，标题独占一行。
- 已 Settle 的条目开头显示项目图标。
- 悬停按钮时，图标和文字一起变亮。
- 窗格按钮不再把标题栏挤动。

### 交互

- 所有图标和控件悬停都会显示 T3 风格的提示，带快捷键和补充说明；靠近窗口底部时向上弹出。
- 悬停 Inbox 条目，旁边会淡入它的详情，条目上的时间和按钮交叉淡入淡出。
- Inbox 条目会滑到新位置，新条目淡入、移除的淡出；拖放松手后从松手处滑回。
- Settle 和 Unpin 之后显示撤销提示，持续 5 秒。
- New 菜单改成 T3 命令面板的样式：只列 Space，列表跟着高亮项滚动，New space 和快捷键提示放在底部。
- 菜单、对话框和拖动行为统一：每个菜单都能用方向键，Clear 通过 Herdr 自带的确认框确认，拖动中的标签页变半透明，指针离开即结束拖动。

### 修复

- Space 的顺序和 `ctrl-N` 跟随嵌套显示，挂在主仓库下的 worktree 和快捷键顺序一致（来自 Herdr 官方 spaces mod 的修复）。
- 关掉 Clear 的确认框后，按钮不再一直亮着。
- pulls.review 扩展：不再弹出 Opening… 提示。

### 移除

- agent view。更新后从 `keys.json` 删掉 `"cmd-shift-a": "t3-tabs.view"`。
