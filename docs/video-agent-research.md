# 视频 Agent 开源方案调研（按两阶段场景重排）

> 调研日期：2026-11-29 · 星数/许可证/更新状态为当日 GitHub 实测
> 场景约束：**只做人审，不做人工剪辑**；阶段一用 Go3S 实拍素材建设 agent 的多模态理解/剪辑/审核/优化能力；阶段二全 agent 化出品高质量短剧（剧本→提示词→生成→剪辑→成片）。
> 据此分为两大类：**A. 剪辑能力**（吃实拍素材、可验证、可自审）与 **B. 内容制作**（剧本/资产/分镜/提示词/生成/成片全流程）。凡依赖人工时间轴精修、纯图文幻灯片生成、翻译搬运、停更的项目均已剔除。

---

## A 类：剪辑能力（阶段一主力）

目标：agent 看得懂素材（多模态理解）→ 剪得准（引擎）→ 自己审得出问题（QC/自审）→ 迭代优化。人只在关键节点审批。

### A1. 剪辑引擎底座 —— 必装

#### [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) ★12.5k · MIT · Python 纯标准库 · 当天仍在更新
给 coding agent 的本地 FFmpeg 引擎，42 个工具全部 typed args + `--dry-run/--json/--plan`，机器可读契约直接派生 MCP server。
- **probe-first / verify-last**：先测量（fps/VFR/HDR/旋转/音轨），剪完强制验证（ffprobe + 规格比对 + contact sheet 抽帧看图）——这正是"agent 自审"的工程化实现，作者另有 verification-driven coding 论文。
- 对你的 Go3S 素材清单逐项命中：`probe` 读旋转元数据（你有 -180° 倒置片段）、`scenes` 切 22 分钟长镜头并给出高光候选/音乐节拍/光流镜头分类、`cut --smart` 只重编码切点 GOP、`silence` 去气口废话（本地 whisper/Parakeet，音频不出机）、`fit` 横转竖、`loudness` -14 LUFS 平台交付、`look` 生成对比图供 VL 模型审片。
- 零云、零 API key、零依赖；CI 实测 FFmpeg 6.1–9。**建议作为整个体系的"手"，阶段二成片交付同样复用。**

#### [auto-editor](https://github.com/WyattBlue/auto-editor) ★6.2k · Unlicense · 活跃
自动去静音/去静止镜头的经典 CLI，可作为 ffmpeg-skill silence 的补充或对照基线（运动检测维度更强）。组件级选用。

### A2. 多模态理解与智能选段

#### [HKUDS/VideoAgent](https://github.com/HKUDS/VideoAgent) ★2.2k · MIT · EMNLP 2026 · 11-27 更新
港大出品的 **All-in-One agentic 框架：视频理解 + 编辑 + Remaking**，topics 覆盖 video-understanding / audio-understanding / video-editing / audio-editing。学术团队持续维护，是"理解驱动剪辑"路线最对口的开源参考架构，适合借鉴其工具编排与记忆设计来搭你自己的理解层。

#### [FunClip](https://github.com/modelscope/FunClip) ★6.7k · MIT · 阿里 FunASR
语音识别 + LLM 智能选段剪辑，本地 Gradio/可脚本化。中文 ASR 强（FunASR），适合口播/对白类素材的"按文本选段"粗剪；Go3S 素材若含人声解说可直接用。

#### [AI-Youtube-Shorts-Generator](https://github.com/SamurAIGPT/AI-Youtube-Shorts-Generator) ★6.6k · MIT · 11-24 更新
开源 Opus Clip：LLM 高光检测 + Whisper 转写 → 竖屏短视频。其**高光打分与选段逻辑**可移植到你的长镜头切片管线（22 分钟素材 → 候选片段排序）。

> 补充：本会话已具备 qwen-mm-plugins（vision_chat / omni 时序定位 / 事件计数 / OCR / grounding），可直接作为理解层的"眼睛"，与 ffmpeg-skill 的 `look.py` 抽帧、`scenes.py` 测量形成 **测量→视觉理解→决策→执行→验证** 闭环。这部分不必重复造轮子。

### A3. 编排与自审治理

#### [OpenMontage](https://github.com/OpenMontageInc/OpenMontage) ★84.2k · AGPL-3.0 · 活跃
「Agent 即编排器」：YAML pipeline manifest + Markdown director skill，无代码编排器。对你的价值集中在三点：
1. **质量门禁体系**：渲染前"幻灯片风险"拦截、pre-compose 校验、渲染后强制自审（ffprobe+抽帧+音频分析）、决策审计日志——阶段一"审核/优化"能力的现成范本。
2. **Talking Head / Hybrid / Clip Factory 管线**直接吃实拍素材；Documentary Montage 的 CLIP 语义检索建库思路可用于你的素材库索引。
3. 预算治理（成本预估、花费上限、逐动作审批阈值）与"人审节点"设计吻合。
注意：AGPL；700+ skill 文件体系庞大，建议**拆件借鉴**（reviewer skill、quality gates、checkpoint 协议）而非整体照搬。

#### [FireRed-OpenStoryline](https://github.com/FireRedTeam/FireRed-OpenStoryline) ★3.8k · Apache-2.0 · 小红书 FireRed 团队
意图驱动导演式剪辑：素材搜索/分割/内容理解、few-shot 文案风格迁移、情绪匹配 BGM/音色/字体、卡点、对话式改片、ASR 粗剪去口水词、**剪辑工作流存档为 Skill 换素材批量复用**。最后一点与你"基础建设→规模化出品"的两阶段路线高度一致。有 HF 在线 demo。注意 07-31 后未推送，引入前评估维护状态。

### A4. 渲染/合成层（剪辑结果的包装与交付）

#### [HyperFrames](https://github.com/heygen-com/hyperframes) ★92.4k · Apache-2.0 · HeyGen 官方 · 当天更新
写 HTML/CSS/JS + 可 seek 动画 → 确定性 MP4，agent 原生（skill/CLI/MCP/免费 Studio App）。字幕、动效、标题包装、转场均可代码化精确控制，改一处只动一处。**阶段一做字幕/包装，阶段二做短剧片头/字卡/动效插入，同一套引擎贯穿。** OpenMontage 已内置其为默认渲染引擎之一。

#### [Remotion](https://github.com/remotion-dev/remotion) ★76.5k + [官方 skills](https://github.com/remotion-dev/skills) ★8.3k
React 代码化视频老牌基础设施，官方 agent skills 让 agent 可靠产出合成。与 HyperFrames 二选一即可：团队熟 React 选 Remotion，想更轻/HTML 栈选 HyperFrames。注意 Remotion 为公司规模条件许可（非 OSI 开源）。

---

## B 类：内容制作（阶段二：全 agent 短剧出品）

目标：剧本构建 → 角色/场景/道具资产与一致性 → 分镜 → 生图/生视频提示词 → 生成 → 剪辑合成 → 成片自审。以下按"平台型 / 技能包型 / 导航"分组。

### B1. 平台型工作台（自托管、全流程）

| 项目 | 星数 | 许可 | 定位与取舍 |
|---|---|---|---|
| **[Toonflow](https://github.com/HBAI-Ltd/Toonflow-app)** | ★23.2k | MIT | 短剧/漫剧开源平台：剧本创作、智能分镜、**角色与场景资产管理**、图像/视频生成，无限画布 + AI Agent + 可视化工作流，本地部署、自选模型、MCP 与插件扩展。11-27 更新。**平台型首选**：MIT 无商用顾虑，资产一致性管理是短剧刚需 |
| **[火宝短剧 huobao-drama](https://github.com/chatfire-AI/huobao-drama)** | ★18.1k | ⚠️ 自定义 | 一句话到完整短剧，剧本→成片全自动。热度高但许可非标准（NOASSERTION），商用前必须核条款；11-21 更新 |
| **[Jellyfish](https://github.com/Forget-C/Jellyfish)** | ★7.5k | Apache-2.0 | AI 短剧工作台：剧本拆解、分镜、**角色一致性管理**、视频生成。Python 栈，11-28 更新。许可干净，适合二次开发 |
| **[ArcReel](https://github.com/ArcReel/ArcReel)** | ★6.8k | AGPL-3.0 | 小说/剧本 → 角色/场景/道具资产 → 分镜 → 视频 → 剪映草稿，**跨镜头一致性 + 多供应商 + 费用追踪**。费用追踪与你的预算治理需求契合；AGPL 注意；当天更新 |
| **[LocalMiniDrama](https://github.com/xuanyustudio/LocalMiniDrama)** | ★2.6k | MIT | 本地短剧/漫剧生成，Seedance 2 接入，**数据不出本机**，故事→分镜→成片一站式。隐私/离线优先场景选它 |
| **[BigBanana AI Director](https://github.com/shuyu-labs/BigBanana-AI-Director)** | ★2.5k | ⚠️ 自定义 | 工业化 "Script-to-Asset-to-Keyframe" 工作流，反"抽卡式"生成，强调角色一致性/场景连续性/镜头运动控制。理念值得借鉴，许可需核 |

### B2. 技能包型（直接装进你的 coding agent，与 A 类引擎组合）

| 项目 | 星数 | 许可 | 覆盖环节 |
|---|---|---|---|
| **[shuohao-skills](https://github.com/eternityspring/shuohao-skills)** | ★7.3k | Apache-2.0 | **前期制作**：拆角色、排大纲、场景/道具设定、写剧本、切分镜（character bibles / art bibles / screenplays / storyboards）。剧本构建环节最对口 |
| **[drama-skills](https://github.com/zenstory-ai/drama-skills)** | ★5.2k | MIT | 小说改剧本、视觉设定、分镜、**生图/生视频提示词**、剪辑成片，适配 Claude Code/Codex。与 A 类 ffmpeg-skill/HyperFrames 天然衔接，11-27 更新 |
| **[Seedance2-Storyboard-Generator](https://github.com/liangdabiao/Seedance2-Storyboard-Generator)** | ★3k | 见仓库 | 小说/故事 → 多集视频分镜剧本，专注 **Seedance 2 提示词工程**。你点名的"提示词生成"环节的直接参考 |
| **[video-recap-skills](https://github.com/zenstory-ai/video-recap-skills)** | ★661 | MIT | 自动切镜→看画面写解说词→配音混音→成片，无需 GPU。同团队出品，其"看画面写词"的多模态解说链路可复用到短剧旁白/宣发切片 |

### B3. 导航与选型地图

- **[awesome-short-drama-skills](https://github.com/UnderleveledBuilder/awesome-short-drama-skills)** ★3k · CC0 · 当天更新：短剧/漫剧 skill 精选，覆盖剧本、改编、分镜、Seedance/可灵/MiniMax 提示词，持续收录新仓库。
- **[awesome-claude-video-skills](https://github.com/zhuyansen/awesome-claude-video-skills)** ★3k · 当天更新：180 个视频 skill 仓库分类 + **安全评级** + 16 个端到端实测。安装任何 skill 前先过一遍这里的安全审计。

---

## 两阶段落地路线建议

### 阶段一（现在）：Go3S 素材 → 理解/剪辑/审核/优化闭环
```
素材入库 ── probe/scenes 测量（ffmpeg-skill）
        └─ CLIP/VL 语义索引（借鉴 OpenMontage Documentary Montage + 本会话 qwen-mm vision_chat/omni）
理解选段 ── VideoAgent 架构参考 + FunClip ASR 选段 + 高光打分（Shorts-Generator 逻辑）
剪辑执行 ── ffmpeg-skill cut/join/silence/fit/loudness（MCP 接入你的 agent）
包装合成 ── HyperFrames（字幕/动效/字卡，HTML→MP4）
自审优化 ── ffmpeg-skill verify/look + OpenMontage quality gates/reviewer skill 范式
人审节点 ── 方案审批 / 成本阈值 / 成片放行（OpenMontage checkpoint 协议）
```
**最小起步组合：ffmpeg-skill + HyperFrames + 本会话多模态插件**，三者即可跑通"测量→理解→剪→验→人审"。OpenMontage 与 FireRed 作为治理与风格化能力的拆件来源。

### 阶段二（基建完善后）：全 agent 短剧出品
```
剧本/改编 ── shuohao-skills（角色 bible/大纲/剧本）
资产一致性 ── Toonflow 或 Jellyfish 的角色/场景/道具资产管理
分镜+提示词 ── drama-skills + Seedance2-Storyboard-Generator
视频生成 ── 多供应商路由（ArcReel 费用追踪 / OpenMontage scored selector）
剪辑合成 ── 复用阶段一的 ffmpeg-skill + HyperFrames 引擎
成片自审 ── 复用阶段一 quality gates；人审只保留放行节点
```
**平台底座二选一：Toonflow（MIT，生态最大）或 Jellyfish（Apache，Python 易改）**；技能包路线则 shuohao-skills + drama-skills 直接装进现有 agent，与阶段一引擎无缝叠加——这条路与"只做人审、全 agent 执行"的约束最一致。

### 已剔除及原因（不再列入）
- **Hypit**：克隆爆款/批量变体导向，自定义许可禁多租户，与短剧原创出品不符。
- **OpenDirector**：图片分镜幻灯片型、已停更、不吃实拍素材。
- **MoneyPrinterTurbo / NarratoAI / story-flicks**：主题→库存素材拼接的营销号管线，非短剧叙事，也非实拍精剪。
- **OpenChatCut / pireel / BaoCut / Gitruck / Premiere MCP**：核心价值是"导出工程给人工精修"，与"只做人审不做人工剪辑"冲突。
- **VideoLingo / pyvideotrans**：翻译搬运专项，非当前两阶段需求。
- **editly / SoraWebui / ShortGPT**：停更或过时。
- **VideoDB Director**：理解/搜索能力强但绑定 VideoDB 云，与本地自建路线不符（若日后需要媒体库级云端索引可再评估）。

### 风险与注意
1. **许可**：AGPL（OpenMontage/ArcReel）SaaS 化需开源；huobao-drama/BigBanana 自定义许可商用前逐条核；Remotion 公司规模条件许可。Toonflow/Jellyfish/ffmpeg-skill/drama-skills 等 MIT/Apache 组合最干净。
2. **维护状态**：FireRed-OpenStoryline 近 4 个月未推送；shuohao-skills 11-09 后未更新；引入前跑通 demo 再决定。
3. **skill 安全**：所有 skill 包都会向 agent 注入指令并执行本地命令，安装前审计 SKILL.md/脚本，或参考 awesome 列表安全评级。
4. **数据快照**：本报告为 2026-11-29 实测，该领域周级迭代，落地前复核最新版本。
