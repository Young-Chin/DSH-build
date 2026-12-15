# Qwen 多模态工具 · DSH bundle

[English](README.md) · DSH-build 基于 [ShuiHan268/dsh-qwen-mm-plugins](https://github.com/ShuiHan268/dsh-qwen-mm-plugins/tree/df6a993) 修改了此文档、宿主集成与安装方式。许可证：[Apache-2.0](LICENSE)。

## 使用前

插件把 [Qwen-MM-Plugins](https://github.com/QwenLM/Qwen-MM-Plugins) 的 12 个云端多模态工具和配套 skill 接入 DSH，包括图像问答、OCR、音视频分析和转写。**媒体可能发送至配置的网关、DashScope、OSS 或另行部署的分割服务；只提交有权上传的文件。** `@` 引用本地媒体并不表示使用本地模型。

## 安装

目标宿主 DSH 0.3.0-rc.2（声明 `engines.dsh: ^0.3.0-rc.2`）；先准备 `uv`（含 `uvx`），音视频另需 `ffmpeg` 和 `ffprobe`。已有手工安装的 profile **先看下方迁移说明**。首次使用会从指定源安装 Python 依赖，不承诺离线。

- 推荐：打开 **插件 → 添加插件**，选择本仓库内 `plugins/dsh-qwen-mm-plugins` 的绝对目录。不是 npm 上的同名包。检查 bundle 是否选用、Host 条目是否启用。升级已加载的包后按宿主提示重启。
- 命令行：在本包内运行 `node install.js --profile desktop --dry-run`，核对后去掉 `--dry-run`。目标 profile 必须已存在。若 `dsh` 不在 PATH，将 `DSH_CLI` 设为官方 CLI 的绝对路径。包装器只调用 `dsh plugin … add`，不改写用户 patch、不安装 uv、不删除环境。`--offline` 只约束这一步的包解析，不约束运行时 MCP。
- 可在 DSH 插件配置中设置 `baseUrl`、`venvPath`、`installSource` 和模型。`venvPath` 应指向已有的可用专用环境或一个**尚不存在的绝对路径**。已有但不完整的目录不会被清空。显式设为空串可使用 `uvx` 模式，此时不能向专用环境安装额外能力。老安装器的 `--install-source` / `--skip-venv` 不再使用。

## Migration · 旧版迁移

旧版通过 profile 的 `cordis.patch.yml` 手工 `insert`；新版由 bundle 提供同一条目。**不要叠加两套注册**。先停止目标 profile，备份其配置，保存旧行中的 `config`（特别是 `baseUrl`、`venvPath`、`installSource`）和 `disabled` 状态。仅移除旧 Qwen `insert` 的对应子条目，不要删除同块其他插件。用 `dsh plugin --profile <name> remove dsh-qwen-mm-plugins` 移除原 plain dependency 后安装本 bundle。非默认配置请在启动前转换成对 `id: qwen-mm-plugins` 的顶层 override，保留完整 `config`；已有该 id 的 override 时先核对合并。**不要复制凭据或删除 Python 环境。** 有自定义 id、表达式或不确定的配置时，先人工核对；预检只识别旧安装器的常规写法，GUI 安装不经过该预检。

卸载新版：在插件管理器移除 bundle；CLI 使用 `dsh plugin --profile <name> remove dsh-qwen-mm-plugins`。保留可复用的凭据、环境和用户覆盖，不自动清理个人数据。

## 使用与验证

1. 打开 **设置 → Qwen 多模态** 输入 API Key；保存在宿主凭据库。`/qwen-mm status` 查看是否配置，`/qwen-mm verify` 会向当前网关验证。旧版独立工具的密钥可能从其配置自动迁入。
2. `/qwen-mm caps` 显示能力；用 `install <cap>` 安装/启用、`disable <cap>` 停用。`api` 随插件启用；`edu-agent` 未随包分发。`search` 需搜索服务密钥，Blender/FreeCAD 另需相应软件。
3. 在新会话中引用已获准上传的媒体，例如“把这段音频转成带时间戳的字幕”。修改模型用 `/qwen-mm model set <vl|omni> <id>`。SAM3 是独立部署的可选服务，不会在启用插件时启动；如需远程访问，应使用带鉴权和 TLS 的代理或受控隧道。

![Qwen 多模态设置页示意](docs/settings-page.png)

开发验证：准备包依赖后运行 `npm test` 和 `python3 -IB test/sam3_runtime_test.py`。在 POSIX 上还可设置 `DSH_CLI` 后运行 `node scripts/native-smoke.mjs`：在临时 profile 中安装、重复安装、调用 `/qwen-mm status` 并与本地模拟 MCP 完成工具发现，最后卸载并比对原始配置。这不是云模型可用性或账单测试。
