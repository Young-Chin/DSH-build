#!/usr/bin/env python3
"""Author one ASS file carrying all chapter cards + lower-thirds (single burn pass)."""
import json, os
from pathlib import Path

ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
proj = json.load(open(ED / "project.json"))

def ts(t):
    h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"

HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: CH,Arial Unicode MS,78,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,6,0,1,3,0,5,0,0,0,1
Style: CHS,Arial Unicode MS,34,&H007AD2FF,&H007AD2FF,&H00000000,&H00000000,0,0,0,0,100,100,4,0,1,2,0,5,0,0,0,1
Style: LTN,Arial Unicode MS,46,&H007AD2FF,&H007AD2FF,&H00000000,&HB4000000,-1,0,0,0,100,100,2,0,3,10,0,1,64,64,0,1
Style: LTT,Arial Unicode MS,32,&H00FFFFFF,&H00FFFFFF,&H00000000,&HB4000000,0,0,0,0,100,100,2,0,3,10,0,1,64,64,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

lines = [HEADER]
for g in proj["graphics"]:
    if g["template"] == "chapter":
        continue  # v2: chapter cards are animated HyperFrames overlays, not burned ASS
    a, b = ts(g["start"]), ts(g["end"])
    fade = r"\fad(250,250)"
    if g["template"] == "chapter":
        lines.append(f"Dialogue: 0,{a},{b},CH,,0,0,0,,{{{fade}\\an5\\pos(960,470)}}{g['title']}")
        lines.append(f"Dialogue: 0,{a},{b},CHS,,0,0,0,,{{{fade}\\an5\\pos(960,560)}}{g.get('subtitle','')}")
    else:
        lines.append(f"Dialogue: 0,{a},{b},LTN,,0,0,0,,{{{fade}\\an1\\pos(64,955)}}{g['name']}")
        lines.append(f"Dialogue: 0,{a},{b},LTT,,0,0,0,,{{{fade}\\an1\\pos(64,1015)}}{g['title']}")
(ED / "graphics.ass").write_text("\n".join(lines) + "\n", encoding="utf-8")

proj["captions"] = {"ass": "graphics.ass"}
proj["graphics"] = []
json.dump(proj, open(ED / "project.json", "w"), ensure_ascii=False, indent=1)
print("ass events:", len(lines) - 1, "| captions stage set, graphics cleared")
