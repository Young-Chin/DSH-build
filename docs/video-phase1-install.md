# 阶段一本地安装记录（video_maker）

> 日期：2026-11-29 · 机器：macOS (Apple Silicon) · Node v22.22.3 / Python 3.14.4 / Homebrew 6.0.1
> 工作区：`/Users/gechin/Documents/deepseek-harness/video_maker`
> 安装脚本：`scripts/setup-video-phase1.sh`（幂等）

## 安装内容

| 组件 | 位置 | 版本 | 用途 |
|---|---|---|---|
| ffmpeg-skill | `video_maker/skills/ffmpeg-skill/` | 4.34.0 | 剪辑引擎：probe/cut/join/silence/scenes/fit/loudness/look/check + MCP server |
| HyperFrames CLI + core skills | `video_maker/`（项目级） | 待填 | HTML→MP4 渲染、字幕/动效包装 |
| FFmpeg | /opt/homebrew/bin/ffmpeg | 8.1.1 → 9.0.2（升级中） | 底层编解码；旧精简构建缺 drawtext/subtitles/vidstab，已 brew upgrade |
| dsh-qwen-mm-plugins | DSH desktop profile | 本仓库插件 | 多模态理解（vision_chat/omni/ocr/grounding） |

## 环境坑位记录

1. **npm 缓存 root 污染**：`~/.npm/_cacache` 含 root 文件导致 EPERM。规避：所有 npx/npm 命令带 `npm_config_cache=$PWD/.npm-cache`（工作区内缓存），无需 sudo chown。
2. **Homebrew ffmpeg 精简构建**：已装 8.1.1 keg 的 buildconf 只有 x264/x265/vpx/opus 等，**无 libfreetype/libass/vidstab** → ffmpeg-skill doctor 报 4 个必需滤镜缺失（drawtext/subtitles/vidstabdetect/vidstabtransform），且 8.1.1 有 CVE-2026-8461 警告。处理：`brew upgrade ffmpeg` 到官方 9.0.2 完整 bottle。
3. **raw.githubusercontent.com 网络不通**（connection reset），GitHub API 可用但有 60/h 匿名限流；拉 README 用 `curl -H 'Accept: application/vnd.github.raw+json' https://api.github.com/repos/<owner>/<repo>/readme`。

## 在 DSH 中使用（本会话即 agent）

ffmpeg-skill 是"skill + 脚本"形态，DSH 会话直接读 `skills/ffmpeg-skill/SKILL.md` 并用 bash 调 `python3 skills/ffmpeg-skill/scripts/*.py` 即可，不依赖 MCP 注册。
其他 MCP 客户端（Claude Code/Cursor/Codex）可注册 stdio server：

```json
{ "mcpServers": { "ffmpeg-skill": { "command": "python3", "args": ["/Users/gechin/Documents/deepseek-harness/video_maker/skills/ffmpeg-skill/mcp/server.py"] } } }
```

HyperFrames 用法：项目内 `npx hyperframes init <name>` → 写 HTML → `npx hyperframes render`；core skills 教 agent 完整生产循环（plan→HTML→seekable 动画→media→lint→preview→render）。

## 验证清单（Go3S 素材实测）

- [ ] doctor：必需滤镜全绿（ffmpeg 升级后复跑）
- [ ] probe.py 读取倒置片段（旋转 -180°）与 VFR 检测
- [ ] scenes.py 切 22 分钟长镜头（VID_20241002_145808_00_014.mp4, 1331s）
- [ ] cut.py --smart 无损优先剪切 + verify
- [ ] look.py contact sheet → qwen-mm vision_chat 审片闭环
- [ ] HyperFrames 渲染 10s 字卡 demo

## 阶段二预告（云服务器）

平台底座候选 Toonflow（MIT）/ Jellyfish（Apache）；技能包 shuohao-skills + drama-skills。上云时复用本脚本思路，台账见 `docs/video-agent-projects.md`。
