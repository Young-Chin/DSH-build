# content/ — 临时内容暂存区（与 harness 解耦）

本目录存放**与具体影片/素材绑定的内容产物**（EDL、工程 JSON、字卡 ASS、审查单、制作记录等）。
DSH-build 的主体是**剪辑/创作 harness**（`scripts/`、`skills/`、`docs/` 中的安装与架构文档），不应依赖本目录。

## 边界契约

- harness 脚本（`scripts/video-maker/edit01/*.py`）通过环境变量定位内容，不硬编码内容路径：
  - `VIDEO_CONTENT_ROOT`：内容根（默认=脚本所在目录；运行时指向工作区 `video_maker/edit01`）
  - `VIDEO_WORKSPACE`：工作区根（默认=内容根的父目录）
  - `FFMPEG_SKILL_SCRIPTS`：ffmpeg-skill scripts 目录
  - `GO3S_SRC`：素材源目录
- 本目录可**整体迁出**到独立内容仓库/对象存储，harness 无需改动；迁出后只需设置上述环境变量。
- 媒体二进制（成片 MP4、代理、缓存）**不入本仓库**，只留在工作区/内容存储。

## 当前暂存

- `video-maker-edit01/`：《七天 · 从澳门到高雄》v1/v2 的 EDL、project、ASS、审查单与制作记录。

## 剥离步骤（后期）

1. 新建内容仓库（或 OSS bucket），将 `content/*` 移入并保持目录结构。
2. 在运行环境设置 `VIDEO_CONTENT_ROOT` 指向新位置。
3. 从 DSH-build 删除 `content/`，CI/脚本不再引用其中任何文件。
