# 开发手册

面向本仓库（DSH-build）的插件开发与调试。目标 DSH 版本：**0.2.2-rc.5**（桌面版）。

## 1. 安装原理

标准 bundle 在包内 `package.json` 声明 `dsh.bundle.patch`，由包自己的 `cordis.patch.yml` 提供插件条目。DSH 管理 profile 依赖、bundle 选用状态及用户覆盖。用户自己的 patch 可能含注释、表达式、其他插件和禁用记录，安装器不得读取旧副本再写回。

从 GUI 安装：插件 → 添加插件 → 选择包目录。在已退出的目标 profile 上也可用仓库包装器，它只做预检并委托 `dsh plugin`。之前手写 `insert` 的 profile 先按对应包的迁移说明保留配置，不能重复注册。禁用、卸载、重装及查看是否生效以宿主结果为准。

## 2. 开发循环（改代码 → 生效）

| 改了什么 | 生效方式 |
|---|---|
| Host / Client 代码 | 确认 profile 使用的是改后的包；替换包版本后按插件管理器提示重启，浏览器刷新后验证。仅切换面板不代表加载了新代码。 |
| 插件配置 | 使用插件管理器或宿主配置编辑器，检查保存与重新激活结果。 |
| Python 环境 | 验证实际入口和 extras；缺失环境用新路径建立，不删除非空目录来“修复”。 |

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
- MCP 子进程：`ps aux | grep qwen-mm-plugins-api`；其 env 含注入的 Key/模型（不要转储或分享进程环境）。
- 凭据库：`~/.dsh/.credentials.yaml`（0600，勿提交）。
- 浏览器侧实时状态：`cordis_inspect_query`（client Slots / Service）。

## 5. 新增插件清单

1. `cp -R plugins/_template plugins/<包名>`，改 `package.json` 的 name/exports 与 `lib/client.js` 的 factory id；
2. Host：`lib/index.js` 导出 `name` / `inject` / `apply(ctx)`；按需 `ctx.sessionProjections` / `ctx.commands` / `ctx.skills`；
3. UI（可选）：`lib/client.js` 注册 slot（设置页用 `settings.section`），样式继承主题 token；
4. 添加 bundle patch、manifest 导出、图标和本地化描述；安装器可选，只委托宿主，不改个人 patch；
5. 用插件管理器选择本包目录；有安装器时也可在已有 profile 使用 `node scripts/install-plugin.mjs <包名> --profile desktop`；
6. 测试：`node --test test/*.test.mjs`（插件自带测试时；首次需在插件目录 `npm install` 装 peers）；在隔离 profile 验证选用、激活、禁用、卸载／重装；UI 另做实际显示检查；
7. 提交：插件目录自包含，根 README 的插件清单加一行。

## 6. 多 profile 与多机

- `--profile desktop|web|<自定义>` 选择目标 profile；`DSH_HOME` 环境变量改 home。
- 换机器：clone 本仓库 → 跑安装器 → 在设置页填 Key（凭据不进仓库）。
- venv 与模型目录等本机状态不入仓库；`installSource` 指向各自的 Qwen-MM-Plugins checkout。