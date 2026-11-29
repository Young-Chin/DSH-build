# 阶段一本地安装记录（video_maker）

> 日期：2026-11-29 · 机器：macOS (Apple Silicon) · Node v22.22.3 / Python 3.14.4 / Homebrew 6.0.1
> 工作区：`/Users/gechin/Documents/deepseek-harness/video_maker`
> 安装脚本：`scripts/setup-video-phase1.sh`（幂等）

## 安装内容

| 组件 | 位置 | 版本 | 用途 |
|---|---|---|---|
| ffmpeg-skill | `video_maker/skills/ffmpeg-skill/` | 4.34.0 | 剪辑引擎：probe/cut/join/silence/scenes/fit/loudness/look/check + MCP server |
| HyperFrames CLI + core skills | CLI 0.9.106（npx）；skills 在 `video_maker/skills/{hyperframes,hyperframes-cli,media-use}` | 0.9.106 ✅ | HTML→MP4 渲染、字幕/动效包装。skills update 因 GitHub manifest 不可达失败 → **从 npmmirror 的 npm 包 dist/skills 离线提取**（curl -C - 断点续传） |
| FFmpeg | /opt/homebrew/opt/ffmpeg-full/bin | **ffmpeg-full 9.1 ✅**（精简版 9.1 仍在 /opt/homebrew/bin） | Homebrew 已拆分 ffmpeg（精简）/ ffmpeg-full（47 依赖含 freetype/libass/vidstab/whisper.cpp）。必需滤镜在 ffmpeg-full，keg-only，需将其 bin 置于 PATH 前 |
| dsh-qwen-mm-plugins | DSH desktop profile | 本仓库插件 | 多模态理解（vision_chat/omni/ocr/grounding） |

## 环境坑位记录

1. **npm 缓存 root 污染**：`~/.npm/_cacache` 含 root 文件导致 EPERM。规避：所有 npx/npm 命令带 `npm_config_cache=$PWD/.npm-cache`（工作区内缓存），无需 sudo chown。
2. **Homebrew ffmpeg 拆分公式**：`brew upgrade ffmpeg` 升到 9.1 后 doctor 仍报 4 必需滤镜缺失——homebrew-core 现将完整能力放在 **ffmpeg-full**（keg-only，47 依赖：fontconfig/freetype/libass/libvidstab/whisper.cpp/zimg…）。处理：`brew install ffmpeg-full` ✅ 已完成，使用时 `export PATH=/opt/homebrew/opt/ffmpeg-full/bin:$PATH`（setup 脚本已自动处理）。doctor 复验 0 必需缺失。
4. **GitHub 大 pack 传输被重置**：`git clone` 全量与 codeload/API tarball 均中途 connection reset；`git ls-remote` 小包可达。对策：**blobless + sparse clone**（`--depth 1 --filter=blob:none --no-checkout` → `sparse-checkout set skills docs …` → checkout），按需拉 blob。源码克隆放 `video_maker/repos/`（上游参考，不并入 DSH-build）。
3. **raw.githubusercontent.com 网络不通**（connection reset），GitHub API 可用但有 60/h 匿名限流；拉 README 用 `curl -H 'Accept: application/vnd.github.raw+json' https://api.github.com/repos/<owner>/<repo>/readme`。

## 在 DSH 中使用（本会话即 agent）

ffmpeg-skill 是"skill + 脚本"形态，DSH 会话直接读 `skills/ffmpeg-skill/SKILL.md` 并用 bash 调 `python3 skills/ffmpeg-skill/scripts/*.py` 即可，不依赖 MCP 注册。
其他 MCP 客户端（Claude Code/Cursor/Codex）可注册 stdio server：

```json
{ "mcpServers": { "ffmpeg-skill": { "command": "python3", "args": ["/Users/gechin/Documents/deepseek-harness/video_maker/skills/ffmpeg-skill/mcp/server.py"] } } }
```

HyperFrames 用法：项目内 `npx hyperframes init <name>` → 写 HTML → `npx hyperframes render`；core skills 教 agent 完整生产循环（plan→HTML→seekable 动画→media→lint→preview→render）。

## 验证清单（Go3S 素材实测）

- [x] probe.py / cut.py --smart / look.py 合成片段实测通过（verified: true）
- [x] doctor：**ok, 0 required missing**（ffmpeg-full 9.1，94 能力；whisper-cli 可用；仅缺可选 parakeet 与 DejaVu 字体）
- [x] look.py contact sheet 带时间码（drawtext 正常）
- [ ] probe.py 读取倒置片段（旋转 -180°）与 VFR 检测 —— **Go3S 原片不在本机**（仅素材清单 CSV+缩略图），待素材接入
- [ ] scenes.py 切 22 分钟长镜头（VID_20241002_145808_00_014.mp4, 1331s）
- [ ] cut.py --smart 无损优先剪切 + verify
- [ ] look.py contact sheet → qwen-mm vision_chat 审片闭环
- [x] **HyperFrames render 端到端通过**：10s 1920×1080@30fps MP4（25.4s 渲染），ffmpeg-skill probe 复验 duration/fps/codec 一致 ✅

## 阶段二预告（云服务器）

平台底座候选 Toonflow（MIT）/ Jellyfish（Apache）；技能包 shuohao-skills + drama-skills。上云时复用本脚本思路，台账见 `docs/video-agent-projects.md`。

## 源码克隆尝试与最终方案

GitHub 大 pack 传输在本网络持续被重置（全量 clone、blobless+sparse checkout 的 promisor blob 拉取均失败；ls-remote 小包可达）。**放弃源码克隆**，改用：
- ffmpeg-skill：npx 安装器直接落盘完整副本（skills/ffmpeg-skill，4.8MB，含 scripts/mcp/docs/templates）✅
- HyperFrames skills：npm 包（registry.npmmirror.com 镜像可达）`dist/skills/` 内含 hyperframes / hyperframes-cli / media-use 三个 core skill，curl 断点续传下载 tgz 后提取 ✅

结论：本网络环境下 **npm 镜像 > GitHub API > git clone/codeload**。后续更新走 `npx ffmpeg-skill`（刷新副本）与 npm 包提取。

## HyperFrames 本机网络坑位（重要）

1. **GSAP CDN 被墙**：init 模板 index.html 引用 `cdn.jsdelivr.net` 的 GSAP → 渲染卡死。对策：从 npmmirror 下载 gsap tgz，提取 `dist/gsap.min.js` 到项目 `assets/vendor/`，HTML 改本地引用。**后续所有项目都应 vendor GSAP**。
2. **Chrome 下载卡在 Google CDN**：renderSetupWorker 用 @puppeteer/browsers 从 Google 拉 chrome-headless-shell，本网络极慢。对策：复用本机 Playwright 缓存：
   ```bash
   export HYPERFRAMES_BROWSER_PATH=$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell
   ```
3. **telemetry 已禁用**（`npx hyperframes telemetry disable`）。
4. registry 指向 raw.githubusercontent（不可达）→ 离线时避免 `/hyperframes-registry` 在线检索，直接用 skills 内 references。

## 最终安装清单（全部验证通过）

| 组件 | 状态 |
|---|---|
| ffmpeg-full 9.1（drawtext/subtitles/vidstab/whisper-cli） | ✅ doctor 0 必需缺失 |
| ffmpeg-skill 4.34.0（skills/ffmpeg-skill） | ✅ probe/cut --smart/look 时间码实测 |
| HyperFrames CLI 0.9.106 + 3 core skills | ✅ init→render→probe 闭环 |
| dsh-qwen-mm-plugins（理解层） | ✅ 已在 DSH desktop profile |
| Go3S 原片 | ⚠️ 不在本机，仅素材清单 CSV+缩略图；接入后跑真实素材验证 |
