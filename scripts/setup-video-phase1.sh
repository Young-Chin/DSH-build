#!/usr/bin/env bash
# 阶段一（本地）视频 Agent 工具安装脚本 —— 幂等，可重跑。
# 用法: bash scripts/setup-video-phase1.sh [目标工作区目录]
# 默认目标: 当前目录。安装内容:
#   1. ffmpeg-skill  -> <workspace>/skills/ffmpeg-skill  (剪辑引擎 + MCP)
#   2. HyperFrames   -> <workspace> 项目级 CLI + core skills (HTML->MP4 渲染)
# 前置: Node.js 22+, python3, Homebrew ffmpeg (完整构建, 含 drawtext/subtitles/vidstab)
# 注意: npm 缓存若被 root 污染, 本脚本使用工作区内 .npm-cache 规避, 不需要 sudo。
set -euo pipefail

WS="${1:-$PWD}"
mkdir -p "$WS"
cd "$WS"
export npm_config_cache="$WS/.npm-cache"
mkdir -p "$npm_config_cache"

echo "== 0. 前置检查 =="
# Homebrew 拆分公式: 完整能力在 ffmpeg-full (keg-only), 优先使用
if [ -x /opt/homebrew/opt/ffmpeg-full/bin/ffmpeg ]; then
  export PATH="/opt/homebrew/opt/ffmpeg-full/bin:$PATH"
  echo "using ffmpeg-full: $(command -v ffmpeg)"
fi
node -v
python3 --version
if ! command -v ffmpeg >/dev/null; then
  echo "缺少 ffmpeg: brew install ffmpeg" >&2; exit 1
fi
ffmpeg -version | head -1
# 必需滤镜检查 (精简构建会缺 drawtext/subtitles/vidstab, 需 brew upgrade ffmpeg)
for f in drawtext subtitles vidstabdetect vidstabtransform; do
  ffmpeg -hide_banner -filters 2>/dev/null | grep -q " $f " || { echo "ffmpeg 缺少必需滤镜 $f — 请 brew upgrade ffmpeg 到官方完整构建" >&2; exit 1; }
done

echo "== 1. ffmpeg-skill (剪辑引擎 + MCP) =="
npx -y ffmpeg-skill --dir "$WS/skills"
npx -y ffmpeg-skill doctor || true   # doctor 非零退出仅表示能力缺口, 不阻断

echo "== 2. HyperFrames (渲染/合成) =="
# 复用本机 Playwright headless shell, 避免从 Google CDN 下载 Chrome
HS="$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell"
[ -x "$HS" ] && export HYPERFRAMES_BROWSER_PATH="$HS"
export npm_config_cache="$WS/.npm-cache"
npx -y hyperframes --version
npx -y hyperframes skills update || {
  echo "skills update 失败（GitHub manifest 不可达）——离线替代：从 npm 包或 repos/hyperframes/skills 复制 core set"
}

echo "== 3. 验证 =="
python3 "$WS/skills/ffmpeg-skill/scripts/probe.py" --help >/dev/null && echo "probe.py OK"
echo "注意: 新项目 index.html 的 GSAP 请 vendor 到 assets/vendor/ (jsdelivr 被墙); npx hyperframes telemetry disable"
echo "完成。MCP 接入: 在 agent 的 MCP 配置中注册 stdio server: python3 $WS/skills/ffmpeg-skill/mcp/server.py"
