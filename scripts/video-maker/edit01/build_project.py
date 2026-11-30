#!/usr/bin/env python3
"""Build the ffmpeg-skill render project for edit01 from the verified EDL."""
import json, os
from pathlib import Path

ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
SRC = Path("/Users/gechin/Downloads/go3s")
d = json.load(open(ED / "edl_draft.json"))
pol = json.load(open(ED / "policy_v2.json"))
inv = {e["idx"]: e for e in json.load(open(ED.parent / "素材清单/go3s_master_inventory.json"))}
VOICE = set(pol["voice_candidates"]) - {"c27", "c32", "c37"}  # ASR found no speech in these

OPEN = "hf_open/renders/open.mp4"
END = "hf_end/renders/end.mp4"
OPEN_DUR = 9.0
END_DUR = 8.0

clips = []
t = 0.0
starts = {}
blocks = []
for c in d["clips"]:
    starts[c["id"]] = round(t, 3)
    e = inv[c["idx"]]
    src = str(SRC / e["file"])
    cin, cout = c["in"], c["out"]
    if c["id"] in pol["stabilize"]:
        src = f"pre/{c['id']}.mp4"
        cin, cout = 0, round(c["out"] - c["in"], 3)
    clip = {"src": src, "in": cin, "out": cout}
    sp = pol["speed"].get(c["id"], c.get("speed", 1))
    if sp != 1:
        clip["speed"] = sp
    clips.append(clip)
    dur = (cout - cin) / sp
    role = "voice" if c["id"] in VOICE else "music"
    blocks.append({"id": c["id"], "ch": c["ch"], "start": round(t, 3),
                   "end": round(t + dur, 3), "role": role})
    t += dur
body_end = round(t, 3)
total = round(OPEN_DUR + t + END_DUR, 3)

ch_meta = {c["id"]: c for c in d["chapters"]}
ch_first = {}
for c in d["clips"]:
    ch_first.setdefault(c["ch"], starts[c["id"]])

graphics = []
for ch, st in ch_first.items():
    m = ch_meta[ch]
    graphics.append({"template": "chapter", "title": m["title"], "subtitle": m["days"],
                     "start": round(st + 0.2, 2), "end": round(st + 3.4, 2)})

LT = [  # (clip id, name, title)
    ("c07", "澳门", "口岸通道 · 入境"),
    ("c08", "澳门轻轨", "莲花站 · 往氹仔码头"),
    ("c20", "台北", "雨夜 · 居酒屋"),
    ("c24", "台北", "卤肉饭套餐"),
    ("c31", "日月潭", "水上栈桥"),
    ("c38", "日月潭", "缆车 · 山湖俯瞰"),
    ("c46", "高雄", "黑沙滩"),
    ("c48", "高雄", "驳二艺术特区 · 草轨"),
]
for cid, name, title in LT:
    st = starts[cid]
    graphics.append({"template": "lower-third", "name": name, "title": title,
                     "start": round(st + 0.4, 2), "end": round(st + 4.4, 2)})
graphics.sort(key=lambda g: g["start"])

chapters = [{"at": "0:00", "title": "开场 · 七天"}]
for ch, st in ch_first.items():
    chapters.append({"at": f"{int(st//60)}:{st%60:05.2f}", "title": ch_meta[ch]["title"]})
chapters.append({"at": f"{int(body_end//60)}:{body_end%60:05.2f}", "title": "尾声 · 再见高雄"})

project = {
    "output": "out/body_v2.mp4",
    "frame": {"aspect": "16:9", "width": 1920, "fps": 29.97},
    "clips": clips,
    "transition": {"type": "none"},
    "silence": None,
    "brand": "brand.json",
    "captions": None,
    "graphics": graphics,
    "overlays": [],
    "audio": None,
    "loudness": {"lufs": -14, "tp": -1},
    "fit": None,
    "export": {"preset": "youtube", "normalize": True},
    "chapters": chapters,
    "check": {"platform": "youtube", "content": True},
}
json.dump(project, open(ED / "project.json", "w"), ensure_ascii=False, indent=1)
json.dump({"starts": starts, "chapter_starts": ch_first, "body_end": body_end, "total": total,
           "open_dur": OPEN_DUR, "end_dur": END_DUR, "blocks": blocks},
          open(ED / "timeline.json", "w"), ensure_ascii=False, indent=1)
brand = {
    "font_file": "/Library/Fonts/Arial Unicode.ttf",
    "colors": {"primary": "FFD27A", "text": "FFFFFF", "outline": "000000", "background": "0B1D2A"},
    "safe_margin": 60,
    "lang": "zh",
}
json.dump(brand, open(ED / "brand.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps({"clips": len(clips), "graphics": len(graphics), "total_s": total,
                  "chapter_starts": ch_first}, ensure_ascii=False))
