# 开发手册

面向本仓库（DSH-build）的插件开发与调试。目标 DSH 版本：**0.2.2-rc.5**（桌面版）。

## 1. 安装原理

DSH profile（`~/.dsh/profiles/<name>/`）通过两处接线认识一个插件：

1. `package.json` 的 `dependencies`：`"<包名>": "file:<插件绝对路径>"`（pnpm 管理，`node_modules` 里是符号链接）；
2. `cordis.patch.yml`：一行 `- insert:` 列表项，`id` + `name`（包名）+ `config`（插件 Config schema 的取值）。

安装器（`install.js`）幂等地完成这两步；`upsertPluginPatch` 见到同名行就原样保留，
**不会覆盖你手工调过的 config**（baseUrl、vlModel、venvPath 等）。

### 手动安装两步（没有 install.js 的插件）

```bash
cd ~/.dsh/profiles/desktop          # 或 web
pnpm add file:/Users/gechin/src/DSH-build/plugins/<包名>
```

PATH 里没有 pnpm 时用 DSH 自带的：
`node ~/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpm.mjs -C <profile目录> add file:<插件绝对路径>`。
若 pnpm 复用旧 link 不重指向：删掉 lock 里该依赖条目与 `node_modules/<包名>` 链接后重跑 add，
并确认 `node_modules/<包名>` 是指向仓库的**符号链接**（硬链接副本会破坏开发循环）。

```yaml
# cordis.patch.yml 追加（顶层是列表；若文件还是 `[]` 先删掉该标记）
- insert:
    - id: my-plugin
      name: '@local/my-plugin'
      config: {}
```

然后在 DSH 插件管理里启用（或重启 DSH）。

## 2. 开发循环（改代码 → 生效）

| 改了什么 | 生效方式 |
|---|---|
| Host 半（`lib/index.js` 及其 import 链） | 插件管理里**禁用→启用**该插件。profile recomposition 会触发 HMR 清掉 Node ESM 缓存并重新 import，改動即加载；无需重启 DSH |
| 浏览器半（`lib/client.js`） | **硬刷新页面**（Cmd+Shift+R）。bundle 在页面加载时由 Host 从磁盘serve；只重开设置面板不会重载 |
| `cordis.patch.yml` 的 config | 保存后 DSH 自动 recompose；必要时禁用→启用 |
| Python venv 里的 MCP 服务代码 | 插件自动重启 MCP 子进程（凭据/模型变更时），或禁用→启用 |

注意：`pnpm run dev:web` 的 client HMR _watcher_ 只服务于 DSH 主仓库开发；
本仓库插件不需要它，上面两条路径足够。

## 3. DSH 0.2.2 API 坑位（本仓库踩过的坑）

- **会话投影**：`ctx.sessionProjections.register()` 必须用
  `{ key, stateSchema, init, apply, wire: { viewSchema, view }, stateVersion }`。
  旧式顶层 `schema` / `view` 字段被**静默忽略** → 投影注册成功但永远不发布到浏览器，
  设置页只看到降级提示。改 state 形状时 bump `stateVersion`。
- **投影发布时机**：初始值随客户端连接时的 control baseline 下发；之后只在
  `apply` 返回**新状态对象**（`Object.is` 不等）时增量推送。插件中途注册投影后，
  已打开的页面需要刷新一次（或触发一次会改变状态的事件）才能拿到初始值。
  异步数据（如网关模型目录）落地后，用 state 里的 `rev` 之类版本号让下一次事件触发发布。
- **斜杠命令**：`ctx.commands.register()` 若不声明 `input: { hint }`，composer 只拦截
  **裸命令**（`/foo`）；带参数（`/foo bar`）会作为普通消息发给模型。需要参数的命令必须给 `input.hint`。
- **客户端远程调用**：`ctx.get('remote')` → `api.<ns>.<method>(...)`，返回 `{ ok, value }`；
  凭据走 `remote.credentials.describe([ref]) / set(ref, value)`，值永不回显。
- **客户端会话快照**：`sessions.list.getSnapshot()` 形如 `{ ids, byId, phase, projectionsBySession }`；
  当前主视图会话 = `byId` 中 `retainedBy.mainView > 0` 的行；`sessions.binding(id).session` 才有
  `.projections.faceOf(key)`。

## 4. 调试手册

- 插件状态：`plugin_manager list_plugins`（或 设置 → 插件 / 内置插件）。
- qwen 插件自检：会话内 `/qwen-mm status | verify | caps | model | model refresh`。
- 投影缓存：`~/.dsh/storages/session_projcache/sessions/<sessionId>.json`
  （turn/end 等时机 fail-soft 写入；停滞不影响实时 UI，重启时从事件日志重建）。
- 会话日志：`~/.dsh/sessions/<workspace>/<sessionId>/session.v4.jsonl.zstd`（`zstdcat` 查看）。
- MCP 子进程：`ps aux | grep qwen-mm-plugins-api`；其 env 含注入的 Key/模型（`ps eww <pid>`）。
- 凭据库：`~/.dsh/.credentials.yaml`（0600，勿提交）。
- 浏览器侧实时状态：`cordis_inspect_query`（client Slots / Service）。

## 5. 新增插件清单

1. `cp -R plugins/_template plugins/<包名>`，改 `package.json` 的 name/exports 与 `lib/client.js` 的 factory id；
2. Host：`lib/index.js` 导出 `name` / `inject` / `apply(ctx)`；按需 `ctx.sessionProjections` / `ctx.commands` / `ctx.skills`；
3. UI（可选）：`lib/client.js` 注册 slot（设置页用 `settings.section`），样式继承主题 token；
4. 安装器（推荐）：参考 `dsh-qwen-mm-plugins/install.js` + `lib/install-profile.js`（幂等 upsert）；
5. `node scripts/install-plugin.mjs <包名> --profile desktop`；
6. 测试：`node --test test/*.test.mjs`（插件自带测试时；首次需在插件目录 `npm install` 装 peers）；Host 改动禁用→启用验证，UI 改动硬刷新验证；
7. 提交：插件目录自包含，根 README 的插件清单加一行。

## 6. 多 profile 与多机

- `--profile desktop|web|<自定义>` 选择目标 profile；`DSH_HOME` 环境变量改 home。
- 换机器：clone 本仓库 → 跑安装器 → 在设置页填 Key（凭据不进仓库）。
- venv 与模型目录等本机状态不入仓库；`installSource` 指向各自的 Qwen-MM-Plugins checkout。