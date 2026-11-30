# 成片制作记录 · edit01《七天 · 从澳门到高雄》

> 2026-11-30 · 阶段一第一条成片 · 工作区 video_maker/edit01 · 素材 /Users/gechin/Downloads/go3s

## 1. 成片决策（用户授权自主决定）

| 项 | 决策 | 依据 |
|---|---|---|
| 类型 | 横屏旅行 Vlog 精华片（章节式） | 7 天地理叙事线是素材最强资产；6 精彩镜头作章节锚点 |
| 画幅/规格 | 16:9 · 1920×1080 · 29.97fps · H.264 High · yuv420p limited · bt709 | 68/75 段 4K 横屏风景构图；竖屏裁切损失 >70% 宽；29.97 匹配 70/75 段 |
| 时长 | 249.9s（4:10）：片头 7.5 + 正文 236.4 + 片尾 6 | 4 章 × ~60s，50 选段，平均 4.7s/镜 |
| 声音 | 保留实拍环境声，不铺配乐；-14 LUFS / -1 dBTP（YouTube 规范） | 无授权曲库；旅行真实感；口播/吸面/缆车交会声即节奏点 |
| 包装 | HyperFrames 片头/片尾（HTML→MP4）+ ffmpeg-skill graphics 章节字卡×4、地点 lower-third×8 | 双引擎各司其职：动效字卡 vs 批量字幕图形 |
| 交付 | youtube preset（faststart、平台响度自校）+ 章节标记 + check 全行 | 人审版 v1，后续可加 4K 母版 |

## 2. 选段与复核（理解层闭环）

- 主台账 `素材清单/go3s_master_inventory.json` 的 quality/note 给出初选；`go3s_long_scenes.json` 给出长镜头场景边界。
- **整段概览定位**：14 段不确定/长镜头用 LRV 代理 6×4 联系表目检，修正 #30 自拍窗口(196–200)、#68 隧道出口光(252–262)、#69 眼镜搁栏杆(376–384)、#72 红砖广场(680–686)、#75 书架(121–127)、#63 全景(96–103) 等。
- **窗口抽帧复核**：50 个选段各切 LRV 窗口（cut --accurate）+ 3/4 帧横带，逐条目检；再修 12 处：
  - c03 自动人行道改 72–82（原 60–70 为候机厅而非人行道）
  - c08 莲花站改 10.5–15.5（原 3–8 俯拍行李）
  - c10 轻轨窗外改 25.5–30.5（原窗口右缘半张脸入镜）
  - c17 面碗改 1.6–3.6（原窗口前 2/3 是人脸）
  - c28 环湖路改 13–17（避开挡风玻璃反光重段）
  - c42 绿道改 77.5–82.5、c49 彩绘墙改 76–79.5（避开手部入镜）
  - c44 海滨改 326–331（原 272–277 为停车场桥底）
  - c02 路氹车流整段删除（与 c01 桥景重复）
- 复核图：`edit01/review_overview_*.png`、`review_ch*_*.png`、`review_fix*_1.png`、`review_bookends_1.png`。
- 精彩镜头落点确认：#06 落日窗边(片头)、#11 未用(开场改为片头字卡冲击)、#53 比V(29–36)、#54 点赞(18–25)、#63 交会(160–166，蓝车厢 163s 掠过确认)、#70 黑沙滩揭示(6–12)。

## 3. 工程与渲染

- `edit01/project.json`（52 clips：片头+50 正文+片尾；transition none 硬切；chapters 6；loudness -14/-1；export youtube；check youtube+content）。
- **字卡单遍烧录**：首版用 graphics[] 12 条 → 每条对全片重编码一次（12 代画质损失 + ~70min），已中止；改为 `build_ass.py` 生成 `graphics.ass`（章节卡×4 双行 + lower-third×8 双行，共 24 事件，自带样式/淡入淡出/不透明底框），captions 阶段 `ass=` 单遍烧录。画质代际：clips→join→fit→captions→export 共 5 代。
- 命令：`render.py project.json --cache .render-cache --work work2 --keep --intermediate-preset medium`（clips/join/fit 命中首版缓存）。
- **自审发现并修复**：v2 字卡 ASS _override 标签未加花括号 → `\fad/\an5/\pos` 被当普通文字烧进画面；v3 改为 `{\fad(250,250)\an5\pos(...)}` 后重渲（captions 起后续阶段重跑，clips/join/fit 仍命中缓存）。教训：ASS 特效标签必须包在 `{}` 内；自审抽帧必须覆盖字卡窗口。
- 规格统一在 join 阶段完成：旋转元数据自动转正（10 段 -180°）、24fps→29.97、full→limited range、4K/2.7K→1080p。
- HyperFrames：`hf_open/`、`hf_end/`（vendor GSAP + 本地 CJK @font-face；Chrome 复用 Playwright headless shell；渲染锁目录指到工作区）。
  - 坑位：workspace-write 沙箱下 Chrome 写 ~/Library 缓存崩溃(SIGTRAP) → 需全权限放行渲染命令。
- 渲染结果与自审：见 §4（渲染完成后填写）。

## 4. 自审结果（v3，2026-11-30 13:39）

**交付文件**：`edit01/out/go3s_seven_days_v1.mp4` · 249.75s（4:10）· 596 MiB

| 自审项 | 结果 |
|---|---|
| probe | 1920×1080 · 29.97 CFR · h264 High · yuv420p **limited(tv)** · bt709 · rotation 0 · AAC stereo 48kHz · 6 章节标记 |
| check（youtube+content） | **17/19 PASS**；2 WARN 见下 |
| 响度 | **-14.1 LUFS / -1.2 dBTP**（目标 -14/-1；AAC 编码过冲后自动降 ceiling 二次编码修正） |
| 黑帧/冻结/静音/闪帧/帧间隔 | 0% black · 最长冻结 0.0s · 0% silent · 0 flashes · 7485 帧 0 缺口 |
| 抽帧目检 | 全片 6×4 概览 + 12 个字卡窗口（含 title/action 安全框）+ 片头/片尾 8 帧，全部通过 |
| 旋转/色彩 | 10 段 -180° 倒挂全部转正；full→limited 转换正确，画面不发灰 |

**WARN 说明（非失败）**：
1. `subtitles none`：无软字幕轨。口播段未做 ASR 字幕——人审决定是否补（caption.py --transcribe 可加）。
2. `dropouts 6.80s 707ms`：片头字卡黑场尾段的刻意静默呼吸（环境声→0.7s 静默→第一章环境声），属设计意图。

**版本回路**：v1 graphics[] 逐条全片重编码（中止）→ v2 单遍 ASS 但标签未加 `{}` 被烧成文字（自审抽帧发现）→ v3 修复后复验通过。v3 命中缓存 53 阶段（clips/join/fit），仅重跑 captions→loudness→export→chapters→check。

**人审材料**：成片 MP4、[人审审查单_v1.md](edit01/人审审查单_v1.md)、[EDL_v1.csv](edit01/EDL_v1.csv)、复核联系表 `edit01/review_*.png`、自审图 `review_final_*.png`。

## 5. v2 迭代（2026-12-01，人审五条意见）

交付：`edit01/out/go3s_seven_days_v2.mp4` · 256.33s · 1080p30 · -14 LUFS · 6 章节 · check 18/19 PASS（仅"无软字幕轨"WARN）。

1. **口播完整语句**：本地 faster-whisper-small（hf-mirror CT2 模型；系统 python3.9 绕开 bundled runtime 的 Team-ID 签名限制）对 12 个口播候选区做句界 ASR → 9 段重切为完整语句窗口；#27/#32/#37 实测无语音改归音乐段；#70 拆口播倒计时+音乐揭示两段。句界表 `asr/sentences.json`。
2. **长镜头策略**：8 段加速 1.4–2×；4 段手持 vidstab 稳定（先降 1080p 再稳定，4K 直接 vidstab 会超 600s 超时）。
3. **音乐/口播轮转**：incompetech CC-BY 双床（Carefree 白天 / Fluidscape 夜晚）。**坑位**：incompetech 容器时长虚标且下载截断（carefree 标 205s 实解码 124s）→ 以解码后 WAV 为准循环交叉拼接成床；HF `data-automation` volume 包络按 blocks 角色切换（口播：音乐 0.06/环境 1.0；音乐：音乐 0.5/环境 0.25；夜章换床）。波形抽查确认轮转生效。
4. **HF 主合成升级**：`hf_master/` 单合成承载片头（kinetic 片名+路线描线+四城 pin+光点+拍立得）、body、四张暗底章节卡（clip-path 扫显）、片尾（拍立得扇出+CC-BY 署名+淡黑）；lint 对比度错误用章节暗底卡解决；letterSpacing tween 改 y/opacity（非 transform 属性会被 lint 拒）。
5. **解耦**：DSH-build `content/` 暂存区 + 环境变量化管线脚本（commit 4e4e329）。

回路：body 改 → render --cache；混音/动效改 → build_master → HF render(~12min) → finalize_v2（loudness→metadata(_meta 改名)→check→抽帧）。
坑位补记：metadata.py 输出 `<name>_meta.mp4` 而非原地；loop.py 拒纯音频；audio-only cut --accurate 对虚标 mp3 会截断 → 用解码 WAV + copy cut。

## 6. 复跑与上云

- 脚本已同步 DSH-build `scripts/video-maker/edit01/`（verify.py / build_project.py / edl_draft.json / project.json / brand.json / EDL_v1.csv / timeline.json）。
- 复跑顺序：verify.py overview → 目检改 EDL → verify.py windows → 目检 → build_project.py → render.py。
- 云服务器注意：Chrome/字体/npm 缓存路径差异；HF 渲染锁目录与浏览器路径需按机器重设。
