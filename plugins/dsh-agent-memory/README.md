# dsh-agent-memory · 0.2.1

一个 DSH Host 插件：注册随包的 agents-md-style skill 和人工命令 `/memory check`。不启动后台服务，不注入 prompt，不调用模型，不写用户笔记。普通 Markdown 是正式记忆；禁用/卸载插件不删除它们。

## 在 DSH 里使用

在**目标会话**输入 `/memory check`：显示当前工作区根到当前目录这条路径上的共享/私有索引字节、行号诊断及实际生效的 skill 来源。只接受 check，不接受任意路径。若工作区已有同名项目 skill，它优先于随包版。仓库里的 skill 是默认规范，不是对自动写入的授权。

- 新增/纠正/忘记：显式触发 skill，先读旧文，先改详情再改入口。摘要带等级、核实日期、可独立读懂的短结论和相对链接；主题与摘要 ≤200 个 Unicode 码点。
- 权限/隐私：项目共享与本地私有入口分开，确认 Git 忽略且未跟踪私有文件；检查不能代替访问控制或敏感信息审计。可核实的维护问题只按所在工作区授权积累，无自动反馈遥测。
- 只读检查：常见列表格式、等级、日期、字数、重复候选、本地详情路径、越界/私有链接和字节规模。检查只探测详情是否可读，不读取其正文；不搜索兄弟目录。不做语义重复判断、完整 Markdown 渲染、Git 隐私审计或全仓嵌套检查。字节数不代表实际送入模型的 token；宿主状态、加载预算或截断若不可观测则报告“未知”。超限、断链、重复均由用户决定是否及如何改。

## 安装、禁用与卸载

这是标准 DSH bundle（已验证 DSH 0.3.0-rc.2，兼容范围 `engines.dsh: ^0.3.0-rc.2`）。**全新安装**：在目标 profile 的「插件 → 添加插件」选择本包目录。DSH 读取包内的 `cordis.patch.yml` 并管理选择状态，无需在个人 patch 再插入一行。保持源码目录位置不变。安装后在插件列表确认「工作区记忆」，在会话运行 `/memory check`。若宿主提示需要重启，先重启再验证。

**旧版用户先看下节**：界面安装不执行本包的预检脚本；旧 insert 和新 bundle 不能并用。

**CLI（Node 20+）**：完全退出使用目标 profile 的 DSH，避免与正在进行的安装或手工编辑争用。在包目录中运行：

~~~sh
node install.js --profile desktop --dry-run
node install.js --profile desktop
~~~

`--dry-run` 只检查已有 profile 并显示命令。安装脚本只读预检旧 insert 与依赖来源；实际写操作仅委托 `dsh plugin --profile <name> add --offline link:<本包绝对路径>`。它不自行写入依赖、bundle 列表或个人 patch。同一依赖重装不会重新启用先前关闭的 bundle，也不会覆盖单个插件的禁用 override；要启用请在插件界面明确操作。若找不到 `dsh`，可设置 `DSH_CLI`，例如 macOS 桌面版：

~~~sh
export DSH_CLI='/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
~~~

**卸载**：用目标 profile 插件管理的「移除」，或退出该 profile 后运行 `dsh plugin --profile desktop remove dsh-agent-memory`。无需移除工作区 skill、索引或笔记。

### 从旧版手写 insert 迁移

1. 完全退出目标 profile 并备份其配置。先记录原插件是否禁用、使用哪个本地目录、原行的 id、config 及其他字段。若不是原安装器生成的行、被其它 patch 引用或有并发编辑，停止并请维护者核对。
2. 在个人 `cordis.patch.yml` 的 `insert` 列表中仅移除原来 `name: dsh-agent-memory` 的行；保留同组其他行和其他补丁。只有列表完全空了才移除该 `insert`。若原行有自定义配置或 `disabled`，先将需要保留的字段转为针对标准 `id: dsh-agent-memory` 的顶层 override；`config` 是整体替换。不同来源或自定义 id 不自动转换。不要将整份 patch 恢复成空数组。
3. 用上面的 CLI 先预检再接入同一来源；原 plain dependency 如果已在，DSH 不会猜测应否选中它。按原有意图在插件管理中选择 bundle，保留原行的禁用或其它 override，重启后确认只有一个插件条目。**不确定时保留备份与原状态，不要直接重装或删除依赖。**

## 跨宿主共用一份记忆

记忆是用户持有的普通 Markdown，可以同时给多个 harness 使用。接入新的 harness 或迁移环境前，先查是否已有适用记忆（工作区或全局的 `AGENTS.md` 及其 `notes/`）；有就把新宿主挂接到同一份事实源，不新建平行副本，这样换宿主不会丢掉既有记忆。

- 先核实新宿主的原生全局/项目指令发现路径与导入语法（例如是否可从 `CLAUDE.md` 导入 `AGENTS.md`、全局文件放在哪里）；不要假定同名文件都会被自动发现。
- 用宿主原生 import，或在宿主加载指令的路径放符号链接。索引挂在哪个目录，就把 `notes/` 一起挂过去，索引里的相对链接才能解析；不要复制正文，别名不是副本。
- 挂接后核实会话启动时恰好加载一次、未被预算截断、详情链接可读。禁用、截断或不可观测时如实说明。
- DSH 的用户全局链先读 `$DSH_HOME/AGENTS.md`（默认 `~/.dsh/AGENTS.md`），再读 `~/.agents/AGENTS.md`，之后才叠加项目链（`AGENTS.md`、`CLAUDE.md` 及对应的 `*.local.md`）；加载器会解析末段符号链接并按目标加载，重复内容按组只渲染一次。

挂接只是把现有文件给另一宿主读，不改变本插件的职责：`/memory check` 仍只读检查工作区路径上的索引，不接管跨宿主同步或文件写入。

## 无 DSH 的保底模式与验证

其他宿主只需加载相同索引、按链接读笔记；若支持同名目录格式，可采用随包 skill。静态 CLI 无宿主依赖：

~~~sh
node cli.js /absolute/workspace [subdir]
node --test
node scripts/native-smoke.mjs
~~~

CLI 用 UTF-8 JSON 返回诊断。退出码 0 无问题、1 有诊断、2 参数或目录错误。最后一条测试需 DSH_CLI 或 PATH 中的 dsh；它新建临时 HOME、DSH_HOME 和 profile，验证本地安装、重装、真实命令、随包 skill 与项目覆盖，再通过插件界面所用的 Host 服务分别禁用插件行和 bundle，重装并检查状态及个人 patch。中英元数据与图标由原生库存读取；不测试浏览器绘制、不调用模型、不启动 Web 服务。脚本打印并保留临时目录便于排查。
