# dsh-agent-memory · 0.1.0

一个 DSH Host 插件：注册随包的 agents-md-style skill 和人工命令 `/memory check`。不启动后台服务，不注入 prompt，不调用模型，不写用户笔记。普通 Markdown 是正式记忆；禁用/卸载插件不删除它们。

## 在 DSH 里使用

在**目标会话**输入 `/memory check`：显示当前工作区根到当前目录这条路径上的共享/私有索引字节、行号诊断及实际生效的 skill 来源。只接受 check，不接受任意路径。若工作区已有同名项目 skill，它优先于随包版。仓库里的 skill 是默认规范，不是对自动写入的授权。

- 新增/纠正/忘记：显式触发 skill，先读旧文，先改详情再改入口。摘要带等级、核实日期、可独立读懂的短结论和相对链接；主题与摘要 ≤200 个 Unicode 码点。
- 权限/隐私：项目共享与本地私有入口分开，确认 Git 忽略且未跟踪私有文件；检查不能代替访问控制或敏感信息审计。可核实的维护问题只按所在工作区授权积累，无自动反馈遥测。
- 只读检查：常见列表格式、等级、日期、字数、重复候选、本地详情路径、越界/私有链接和字节规模。检查只探测详情是否可读，不读取其正文；不搜索兄弟目录。不做语义重复判断、完整 Markdown 渲染、Git 隐私审计或全仓嵌套检查。字节数不代表实际送入模型的 token；宿主状态、加载预算或截断若不可观测则报告“未知”。超限、断链、重复均由用户决定是否及如何改。

## 安装（Node 20+，已有 DSH profile）

在本目录执行；源码目录保持固定。先预览，再接入指定 profile，不自动初始化 profile 或修改工作区文件：

~~~sh
node install.js --profile desktop --dry-run
node install.js --profile desktop
~~~

若 dsh 不在 PATH，设置 DSH_CLI 为官方 CLI 绝对路径；macOS 桌面版通常可用：

~~~sh
export DSH_CLI='/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
~~~

安装器委托官方 dsh plugin 执行离线 link 依赖安装，并把 Host 条目追加到该 profile 的 cordis.patch.yml；两步非单一事务，遇到冲突会提示保留的状态。若包管理器提示“plain dependency, not a profile layer”，属预期：本插件靠补丁条目挂载。DSH-build 仓库也可用 node scripts/install-plugin.mjs dsh-agent-memory --profile desktop。生效后检查插件状态并运行命令；必要时禁用再启用，不需替换 Web 服务。

**卸载：** 在插件管理中先禁用；从所选 profile 的 cordis.patch.yml 移除本插件自己的 insert 条目（保留其它配置），再运行 dsh plugin --profile desktop remove dsh-agent-memory。不要删除工作区 skill、索引或笔记。

## 无 DSH 的保底模式与验证

其他宿主只需加载相同索引、按链接读笔记；若支持同名目录格式，可采用随包 skill。静态 CLI 无宿主依赖：

~~~sh
node cli.js /absolute/workspace [subdir]
node --test
node scripts/native-smoke.mjs
~~~

CLI 用 UTF-8 JSON 返回诊断。退出码 0 无问题、1 有诊断、2 参数或目录错误。最后一条测试需 DSH_CLI 或 PATH 中的 dsh；它新建临时 DSH_HOME，用两个离线会话验证真实命令、随包 skill 与项目覆盖，不调用模型、不启动 Web 服务，保留临时环境便于排查。
