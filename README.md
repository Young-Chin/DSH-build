# DSH-build

Young-Chin 的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件仓库。两个插件分别作为自包含的 DSH bundle 分发；本仓库不包含模型、用户笔记或可用的 API 凭据。

## 插件清单

| 插件 | 用途 | 上游 |
|---|---|---|
| [dsh-agent-memory](plugins/dsh-agent-memory/) | 随包 `agents-md-style` 规范 + `/memory check`，按会话目录只读检查索引，不自动写笔记 | 本仓库原创 |
| [dsh-qwen-mm-plugins](plugins/dsh-qwen-mm-plugins/README.zh.md) | Qwen 多模态云端工具、设置页与 skill；只处理获准上传的媒体 | 派生自 [ShuiHan268/dsh-qwen-mm-plugins](https://github.com/ShuiHan268/dsh-qwen-mm-plugins/tree/df6a993)，基线 `df6a993` |

## 安装与迁移

基准宿主：DSH 0.2.2-rc.5。**新安装**用“插件 → 添加插件”，选择具体的插件包目录，不是本仓库根目录。也可在已有 profile 中使用以下 CLI 包装器（需要 Node 20+ 和官方 `dsh`，或设置 `DSH_CLI`）：

```sh
node scripts/install-plugin.mjs dsh-agent-memory --profile desktop --dry-run
node scripts/install-plugin.mjs dsh-agent-memory --profile desktop
node scripts/install-plugin.mjs dsh-qwen-mm-plugins --profile desktop
```

**升级旧的手工安装时不要直接叠加 bundle。** 先停用目标宿主、备份配置，按[记忆插件说明](plugins/dsh-agent-memory/README.md)或 [Qwen 迁移说明](plugins/dsh-qwen-mm-plugins/README.zh.md#migration--旧版迁移)处理旧 insert 和原 plain dependency；保留已有配置、凭据、笔记和 Python 环境。新安装器不代写用户 patch。Qwen 另需准备 `uv`、可访问的依赖源，音视频需 `ffmpeg`。

## 目录约定

```text
plugins/
  _template/            # 开发骨架，不是上架插件
  dsh-agent-memory/     # Host + skill
  dsh-qwen-mm-plugins/  # Host + Web + MCP + skill
scripts/install-plugin.mjs
docs/DEVELOPMENT.md
```

每个 bundle 拥有自己的 `package.json`、`cordis.patch.yml`、资源和测试。新增插件时，在同一提交中更新目录树、清单（插件、用途、上游）及可执行的安装示例。开发与验证见[开发手册](docs/DEVELOPMENT.md)。

## 授权

Qwen 派生包沿用 [Apache-2.0](plugins/dsh-qwen-mm-plugins/LICENSE)。记忆包暂未授予开源再分发许可（`UNLICENSED`）；本次修复不代作者授予新的权利。仓库其他内容不因同仓存放而自动适用 Qwen 的许可证。
