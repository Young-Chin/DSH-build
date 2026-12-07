# DSH-build

Young-Chin 的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 扩展 monorepo。
每个插件是一个**自包含的 npm 包**，放在 `plugins/<包名>/` 下，可独立安装进任意 DSH profile（即插即用）；
仓库根只放跨插件的文档与脚本，不耦合任何插件的实现。

## 目录约定

```
DSH-build/
├── plugins/                  # 一个目录 = 一个可安装的 DSH 插件包
│   ├── _template/            # 新插件骨架（复制后改名即可开工）
│   ├── dsh-agent-memory/     # Markdown 记忆规范 + 只读检查命令
│   └── dsh-qwen-mm-plugins/  # Qwen 多模态：MCP 工具 + 设置页 + 技能
├── scripts/
│   └── install-plugin.mjs    # 统一安装入口（委托各插件自带安装器）
└── docs/
    └── DEVELOPMENT.md        # 开发循环、DSH API 坑位、调试手册、新插件清单
```

插件包内部约定（与 DSH 官方 bundle 要求一致）：

- `package.json`：`exports` 提供 `.`（Host 半）与可选 `./client`（浏览器半）；含浏览器组件时用 `dsh.client` 声明平台；
- `lib/index.js`：Host 入口，导出 `name` / `inject` / `apply(ctx)`；
- `lib/client.js`（可选）：浏览器 bundle（`window.__ModuleLoader__.load`，无需构建步骤）；
- `install.js`（可选但推荐）：幂等安装器，负责 profile 依赖 + `cordis.patch.yml` 行；
- `skills/`、`docs/`、`test/`：随包分发。

## 快速安装

```bash
# 安装记忆插件（Node 20+，需已有 desktop profile）；安装后在会话中输入 /memory check
node scripts/install-plugin.mjs dsh-agent-memory --profile desktop

# 安装 Qwen 多模态插件到 desktop profile
node scripts/install-plugin.mjs dsh-qwen-mm-plugins --profile desktop

# 安装到 web profile（Qwen 插件安装器默认值）
node scripts/install-plugin.mjs dsh-qwen-mm-plugins

# 复用本地 Qwen-MM-Plugins checkout 作为 venv 安装源
node scripts/install-plugin.mjs dsh-qwen-mm-plugins --profile desktop \
  --install-source /path/to/Qwen-MM-Plugins
```

安装器幂等：重跑不会重复注册，也不会覆盖 `cordis.patch.yml` 里已有的插件配置
（如 `baseUrl` / `vlModel`）。没有 `install.js` 的插件按
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) 的「手动安装两步」接线。

## 插件清单

| 插件 | 用途 | 上游 |
|---|---|---|
| [dsh-agent-memory](plugins/dsh-agent-memory/) | 两层 Markdown 记忆：`agents-md-style` 规范摘要与详情；`/memory check` 只读检查索引，不自动写入用户笔记 | 本仓库原创 |
| [dsh-qwen-mm-plugins](plugins/dsh-qwen-mm-plugins/) | Qwen VL/Omni 多模态 MCP 工具、Web 设置页（Key/模型下拉/能力管理）、技能 | fork 自 [ShuiHan268/dsh-qwen-mm-plugins](https://github.com/ShuiHan268/dsh-qwen-mm-plugins)（`df6a993`），含本仓库的 DSH 0.2.2 适配与设置页修复 |

**新增插件的 README 约定：** 在同一提交中同步更新根 README 的目录树和插件清单。清单沿用「插件（链接到独立目录）｜用途（核心能力或入口命令）｜上游（原创注明“本仓库原创”，派生注明来源链接和版本或提交）」三列格式。提供安装器时，在“快速安装”补一条可运行的示例；插件自己的 README 写明安装前提、使用方法和验证步骤。后续更名、迁移或变更入口时，同步修正相关说明。

## 开发

见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)：改 Host 代码后在插件管理里禁用→启用即重载；
改浏览器代码后硬刷新页面；新增插件从 `plugins/_template/` 复制起步。

## License

各插件自带许可证（见插件目录内 `LICENSE`）；仓库根文档与脚本随仓库所有者意愿使用。