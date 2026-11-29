# 阶段一本地安装记录（video_maker）

> 日期：2026-11-29 · 机器：macOS (Apple Silicon) · Node v22.22.3 / Python 3.14.4 / Homebrew 6.0.1
> 工作区：`/Users/gechin/Documents/deepseek-harness/video_maker`
> 安装脚本：`scripts/setup-video-phase1.sh`（幂等）

## 安装内容

| 组件 | 位置 | 版本 | 用途 |
|---|---|---|---|
| ffmpeg-skill | `video_maker/skills/ffmpeg-skill/` | 4.34.0 | 剪辑引擎：probe/cut/join/silence/scenes/fit/loudness/look/check + MCP server |
| HyperFrames CLI + core skills | `video_maker/`（项目级） | 待填 | HTML→MP4 渲染、字幕/动效包装 |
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
- [ ] HyperFrames 渲染 10s 字卡 demo

## 阶段二预告（云服务器）

平台底座候选 Toonflow（MIT）/ Jellyfish（Apache）；技能包 shuohao-skills + drama-skills。上云时复用本脚本思路，台账见 `docs/video-agent-projects.md`。

## 源码克隆（repos/，上游参考）

| 仓库 | 方式 | 用途 |
|---|---|---|
| repos/ffmpeg-skill | blobless clone + checkout | 上游源码审计/更新对照（安装副本在 skills/ffmpeg-skill） |
| repos/hyperframes | blobless + sparse（skills/docs/packages/cli） | core skills 离线安装源（skills update 因 GitHub manifest 不可达失败时的替代） |

HyperFrames skills 离线安装：从 repos/hyperframes/skills 复制 core set 到项目 skills 目录（待克隆完成后执行）。
