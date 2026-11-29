# 视频 Agent 开源项目台账

> 建立：2026-11-29 · 数据为当日 GitHub 实测快照 · 详细评估见 video_maker 工作区《视频剪辑Agent工具调研.md》
> 路线：阶段一（本地）用 Go3S 实拍素材建设 agent 多模态理解/剪辑/审核/优化能力；阶段二（云服务器）全 agent 短剧出品。
> 约束：**只做人审，不做人工剪辑**。依赖人工时间轴精修的项目不引入。

## 阶段一：剪辑能力（本地安装）

| 项目 | 星数 | 许可 | 角色 | 本地状态 |
|---|---|---|---|---|
| [kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | 12.5k | MIT | 剪辑引擎底座：42 工具 + MCP，probe-first/verify-last | ✅ 已安装（见 scripts/setup-video-phase1.sh） |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | 92.4k | Apache-2.0 | 渲染/合成：HTML→MP4，字幕/动效/字卡 | ✅ 已安装 |
| [HKUDS/VideoAgent](https://github.com/HKUDS/VideoAgent) | 2.2k | MIT | 理解+编辑+Remaking 参考架构（EMNLP 2026） | 📖 仅记录，借鉴架构 |
| [modelscope/FunClip](https://github.com/modelscope/FunClip) | 6.7k | MIT | FunASR 中文语音选段粗剪 | 📖 仅记录，按需引入 |
| [SamurAIGPT/AI-Youtube-Shorts-Generator](https://github.com/SamurAIGPT/AI-Youtube-Shorts-Generator) | 6.6k | MIT | LLM 高光检测/选段逻辑参考 | 📖 仅记录 |
| [OpenMontageInc/OpenMontage](https://github.com/OpenMontageInc/OpenMontage) | 84.2k | AGPL-3.0 | quality gates / reviewer skill / checkpoint 人审协议拆件来源 | 📖 仅记录，拆件借鉴 |
| [FireRedTeam/FireRed-OpenStoryline](https://github.com/FireRedTeam/FireRed-OpenStoryline) | 3.8k | Apache-2.0 | 意图驱动剪辑 + 工作流存档为 Skill；⚠️ 2026-07-31 后未推送 | 📖 仅记录 |
| [WyattBlue/auto-editor](https://github.com/WyattBlue/auto-editor) | 6.2k | Unlicense | 去静音/去静止镜头组件备选 | 📖 仅记录 |
| [remotion-dev/remotion](https://github.com/remotion-dev/remotion) + [skills](https://github.com/remotion-dev/skills) | 76.5k / 8.3k | 公司条件许可 | React 渲染备选（与 HyperFrames 二选一） | 📖 仅记录 |
| dsh-qwen-mm-plugins（本仓库 plugins/） | — | 见插件 | 理解层"眼睛"：vision_chat/omni 时序定位/事件计数/OCR | ✅ 已在 DSH profile |

## 阶段二：内容制作（云服务器，暂不本地安装）

### 平台型
| 项目 | 星数 | 许可 | 定位 |
|---|---|---|---|
| [HBAI-Ltd/Toonflow-app](https://github.com/HBAI-Ltd/Toonflow-app) | 23.2k | MIT | 短剧/漫剧平台首选：剧本/分镜/角色场景资产/无限画布+Agent+MCP |
| [Forget-C/Jellyfish](https://github.com/Forget-C/Jellyfish) | 7.5k | Apache-2.0 | 短剧工作台：剧本拆解/分镜/角色一致性，Python 易改 |
| [ArcReel/ArcReel](https://github.com/ArcReel/ArcReel) | 6.8k | AGPL-3.0 | 小说→资产→分镜→视频→剪映草稿，跨镜头一致性+费用追踪 |
| [chatfire-AI/huobao-drama](https://github.com/chatfire-AI/huobao-drama) | 18.1k | ⚠️ 自定义 | 一句话到完整短剧；商用前核条款 |
| [xuanyustudio/LocalMiniDrama](https://github.com/xuanyustudio/LocalMiniDrama) | 2.6k | MIT | 本地/离线短剧生成，Seedance 2 接入 |
| [shuyu-labs/BigBanana-AI-Director](https://github.com/shuyu-labs/BigBanana-AI-Director) | 2.5k | ⚠️ 自定义 | Script-to-Asset-to-Keyframe 工业化工作流 |

### 技能包型（装进 coding agent，与阶段一引擎叠加）
| 项目 | 星数 | 许可 | 覆盖环节 |
|---|---|---|---|
| [eternityspring/shuohao-skills](https://github.com/eternityspring/shuohao-skills) | 7.3k | Apache-2.0 | 拆角色/大纲/场景道具设定/剧本/分镜 |
| [zenstory-ai/drama-skills](https://github.com/zenstory-ai/drama-skills) | 5.2k | MIT | 小说改剧本/视觉设定/分镜/生图生视频提示词/剪辑成片 |
| [liangdabiao/Seedance2-Storyboard-Generator](https://github.com/liangdabiao/Seedance2-Storyboard-Generator) | 3k | 见仓库 | Seedance 2 分镜提示词工程 |
| [zenstory-ai/video-recap-skills](https://github.com/zenstory-ai/video-recap-skills) | 661 | MIT | 看画面写解说词/配音混音/成片，无需 GPU |

### 导航
- [UnderleveledBuilder/awesome-short-drama-skills](https://github.com/UnderleveledBuilder/awesome-short-drama-skills)（3k，CC0）短剧 skill 精选
- [zhuyansen/awesome-claude-video-skills](https://github.com/zhuyansen/awesome-claude-video-skills)（3k）180 仓库分类+安全评级+16 端到端实测

## 已评估剔除（不引入）
Hypit（克隆变体导向+自定义许可）、OpenDirector（停更+幻灯片型）、MoneyPrinterTurbo/NarratoAI/story-flicks（营销号拼接管线）、OpenChatCut/pireel/BaoCut/Gitruck/Premiere MCP（人工精修导向，与"只做人审"冲突）、VideoLingo/pyvideotrans（翻译搬运）、editly/SoraWebui/ShortGPT（停更）、VideoDB Director（绑定云）。

## 维护约定
- 阶段一安装脚本：`scripts/setup-video-phase1.sh`（幂等，可重跑）；安装日志与验证结果记录在 `docs/video-phase1-install.md`。
- 阶段二上云时在本台账更新状态列，并在云服务器复用同一脚本思路。
- 星数/许可为快照，引入前复核上游最新状态与许可证。
