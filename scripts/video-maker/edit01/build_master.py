#!/usr/bin/env python3
"""Assemble the HyperFrames MASTER composition: rich open/chapter/end motion design
plus music-vs-voice alternating mix automation over the rendered body."""
import json, os, shutil, subprocess, sys
from pathlib import Path

ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
ROOT = ED.parent
sys.path.insert(0, str(ED))
import verify as V

TL = json.load(open(ED / "timeline.json"))
OPEN, BODY, END = TL["open_dur"], TL["body_end"], TL["end_dur"]
TOTAL = TL["total"]
CH = TL["chapter_starts"]
BLOCKS = TL["blocks"]
M = ED / "hf_master"
A = M / "assets"
for sub in ("", "vendor", "fonts", "photos"):
    (A / sub).mkdir(parents=True, exist_ok=True)

# ---- assets ----
shutil.copy(ROOT / ".test/hf-demo/assets/vendor/gsap.min.js", A / "vendor/gsap.min.js")
shutil.copy("/Library/Fonts/Arial Unicode.ttf", A / "fonts/cjk.ttf")
shutil.copy(ED / "assets/open_bg.mp4", A / "open_bg.mp4")
shutil.copy(ED / "assets/end_bg.mp4", A / "end_bg.mp4")
photos = ["IMG_20241003_175707_00_034.jpg", "IMG_20241004_143849_00_060.jpg",
          "IMG_20241006_124323_00_098.jpg", "IMG_20241007_101601_00_130.jpg"]
for i, p in enumerate(photos, 1):
    shutil.copy(V.SRC / p, A / "photos" / f"p{i}.jpg")

def skill(*args):
    V.run([str(V.SKILL / args[0])] + list(args[1:]))

# decode-verify sources (incompetech serves truncated containers; trust decoded length)
for name, src in (("day", ED / "music/carefree.mp3"), ("night", ED / "music/fluidscape.mp3")):
    dec = A / f"src_{name}.wav"
    if not dec.exists():
        skill("audio.py", str(src), "-o", str(dec), "--json-brief")
import math
def make_bed(name, copies, xf):
    out = A / f"bed_{name}.wav"
    if out.exists():
        return
    dec = A / f"src_{name}.wav"
    parts = [str(dec)] * copies
    doubled = A / f"bed_{name}_loop.wav"
    skill("join.py", *parts, "--transition", "fade", "--duration", str(xf),
          "-o", str(doubled), "--json-brief")
    skill("cut.py", str(doubled), "--start", "0", "--end", str(TOTAL + 2),
          "-o", str(out), "--json-brief")
make_bed("day", 3, 3)
make_bed("night", 5, 4)
body = ED / "out/body_v2.mp4"
shutil.copy(body, A / "body.mp4")
if not (A / "body.wav").exists():
    skill("audio.py", str(body), "-o", str(A / "body.wav"), "--json-brief")

# ---- automation lanes ----
def lane(changes, t_end, fade_tail=None):
    """changes: [(t, value)] absolute-or-clip-relative; returns points with 0.3s ramps."""
    pts = [{"t": 0, "v": changes[0][1]}]
    prev = changes[0][1]
    for t, v in changes[1:]:
        pts.append({"t": round(max(0, t - 0.3), 3), "v": prev})
        pts.append({"t": round(t + 0.3, 3), "v": v})
        prev = v
    if fade_tail:
        pts.append({"t": round(t_end - fade_tail, 3), "v": prev})
        pts.append({"t": round(t_end, 3), "v": 0.0})
    else:
        pts.append({"t": round(t_end, 3), "v": prev})
    return {"version": 1, "lanes": [{"target": "volume", "points": pts}]}

VOICE_V, MUSIC_V = 1.0, 0.25
amb_changes = [(0.0, VOICE_V if BLOCKS[0]["role"] == "voice" else MUSIC_V)]
for b in BLOCKS[1:]:
    amb_changes.append((b["start"], VOICE_V if b["role"] == "voice" else MUSIC_V))
amb_lane = lane(amb_changes, BODY, fade_tail=1.0)

ch2_start, ch2_end = CH["ch2"], CH["ch3"]
day_changes = [(0.0, 0.30), (OPEN, 0.5)]
for b in BLOCKS:
    if b["ch"] == "ch2":
        day_changes.append((b["start"], 0.0))
    else:
        day_changes.append((b["start"], 0.06 if b["role"] == "voice" else 0.5))
day_changes.append((OPEN + BODY, 0.28))
day_lane = lane(day_changes, TOTAL, fade_tail=1.6)

night_changes = [(0.0, 0.0), (ch2_start + OPEN, 0.45)]
for b in BLOCKS:
    if b["ch"] == "ch2" and b["role"] == "voice":
        night_changes.append((b["start"] + OPEN, 0.06))
        night_changes.append((b["end"] + OPEN, 0.45))
night_changes.append((ch2_end + OPEN, 0.0))
night_lane = lane(night_changes, TOTAL)

def attr(l):
    return json.dumps(l, separators=(",", ":")).replace('"', "&quot;")

# ---- chapter overlay markup ----
CH_META = {c["id"]: c for c in json.load(open(ED / "edl_draft.json"))["chapters"]}
chap_html, chap_tl = [], []
for i, (cid, st) in enumerate(CH.items(), 1):
    t0 = round(OPEN + st, 3)
    m = CH_META[cid]
    chap_html.append(f'''
      <div id="ch{i}" class="clip" data-start="{t0}" data-duration="3.6" data-track-index="6">
        <div class="chwrap" id="ch{i}w">
          <div class="chnum" id="ch{i}n">{i:02d}</div>
          <div class="chtitle" id="ch{i}t">{m['title']}</div>
          <div class="chrule" id="ch{i}r"></div>
          <div class="chdays" id="ch{i}d">{m['days']}</div>
        </div>
      </div>''')
    chap_tl.append(f'''
      tl.fromTo("#ch{i}w", {{opacity:0}}, {{opacity:1, duration:0.35}}, {t0});
      tl.fromTo("#ch{i}n", {{opacity:0, x:-60}}, {{opacity:1, x:0, duration:0.6, ease:"power3.out"}}, {t0}+0.05);
      tl.fromTo("#ch{i}t", {{opacity:0, clipPath:"inset(0 100% 0 0)"}}, {{opacity:1, clipPath:"inset(0 0% 0 0)", duration:0.7, ease:"power3.inOut"}}, {t0}+0.25);
      tl.fromTo("#ch{i}r", {{scaleX:0}}, {{scaleX:1, duration:0.5, ease:"power2.out"}}, {t0}+0.6);
      tl.fromTo("#ch{i}d", {{opacity:0, y:14}}, {{opacity:1, y:0, duration:0.45}}, {t0}+0.8);
      tl.to("#ch{i}w", {{opacity:0, y:-18, duration:0.4, ease:"power2.in"}}, {t0}+3.1);''')

MAP_PTS = [(250, 620), (620, 330), (700, 430), (640, 640)]  # stylised route: Macau/Taipei/SunMoonLake/Kaohsiung
CITIES = ["澳门", "台北", "日月潭", "高雄"]
map_svg = ['<svg id="map" viewBox="0 0 900 800" width="520" height="462">']
map_svg.append('<path id="route" d="M250 620 C 420 520 520 400 620 330 S 700 380 700 430 S 680 560 640 640" fill="none" stroke="#ffd27a" stroke-width="3" stroke-dasharray="1400" stroke-dashoffset="1400" stroke-linecap="round"/>')
for (x, y), name in zip(MAP_PTS, CITIES):
    map_svg.append(f'<circle class="pin" cx="{x}" cy="{y}" r="9" fill="#ffd27a" opacity="0"/>')
    map_svg.append(f'<text class="pinlabel" x="{x+16}" y="{y+6}" fill="#ffffff" font-size="30" opacity="0" style="paint-order:stroke" stroke="#04060c" stroke-width="6">{name}</text>')
map_svg.append('<circle id="plane" cx="250" cy="620" r="6" fill="#ffffff" opacity="0"/>')
map_svg.append("</svg>")

index = f'''<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=1920, height=1080"/>
<script src="assets/vendor/gsap.min.js"></script>
<style>
@font-face {{ font-family:"Film CJK"; src:url("assets/fonts/cjk.ttf"); font-weight:400; }}
:root {{ --ink:#fff; --accent:#ffd27a; --ground:#04060c; }}
* {{ margin:0; padding:0; box-sizing:border-box; }}
html,body {{ width:1920px; height:1080px; overflow:hidden; background:var(--ground); }}
#root {{ position:relative; width:100%; height:100%; font-family:"Film CJK",sans-serif; color:var(--ink); }}
video.bg {{ position:absolute; inset:0; width:1920px; height:1080px; object-fit:cover; }}
.grade {{ position:absolute; inset:0; background:linear-gradient(180deg,rgba(4,6,12,.62),rgba(4,6,12,.15) 45%,rgba(4,6,12,.78)); opacity:0; }}
#opengfx, #endgfx {{ position:absolute; inset:0; }}
#openstack {{ position:absolute; left:140px; top:150px; width:820px; }}
#kicker {{ font-size:28px; letter-spacing:.4em; color:var(--accent); opacity:0; }}
#bigtitle {{ font-size:190px; font-weight:700; letter-spacing:.1em; line-height:1.05; margin-top:18px; }}
#bigtitle span {{ display:inline-block; opacity:0; }}
#subtitle {{ font-size:60px; letter-spacing:.28em; margin-top:10px; opacity:0; }}
#openroute {{ font-size:28px; letter-spacing:.22em; margin-top:34px; color:rgba(255,255,255,.85); opacity:0; }}
#mapbox {{ position:absolute; right:120px; top:170px; opacity:0; }}
.polaroid {{ position:absolute; background:#fff; padding:12px 12px 40px; box-shadow:0 18px 50px rgba(0,0,0,.5); opacity:0; }}
.polaroid img {{ display:block; width:250px; height:141px; object-fit:cover; }}
#pol1 {{ right:430px; top:600px; }} #pol2 {{ right:250px; top:640px; }} #pol3 {{ right:90px; top:590px; }}
.chwrap {{ position:absolute; left:120px; top:130px; opacity:0; background:rgba(4,6,12,.72); padding:26px 40px 30px; border-radius:14px; width:max-content; box-shadow:0 16px 44px rgba(0,0,0,.45); }}
.chnum {{ font-size:120px; font-weight:700; color:var(--accent); letter-spacing:.06em; text-shadow:0 4px 24px rgba(0,0,0,.7); }}
.chtitle {{ font-size:64px; font-weight:700; letter-spacing:.14em; margin-top:-14px; text-shadow:0 4px 26px rgba(0,0,0,.65); }}
.chrule {{ width:150px; height:3px; background:var(--accent); margin-top:16px; transform-origin:left center; }}
.chdays {{ font-size:28px; letter-spacing:.3em; color:#ffffff; margin-top:12px; text-shadow:0 2px 14px rgba(0,0,0,.85); }}
#endstack {{ position:absolute; left:0; right:0; top:210px; text-align:center; }}
#endtitle {{ font-size:120px; font-weight:700; letter-spacing:.16em; opacity:0; }}
#endroute {{ font-size:36px; letter-spacing:.26em; margin-top:30px; color:rgba(255,255,255,.9); opacity:0; }}
#enddates {{ font-size:28px; letter-spacing:.34em; color:var(--accent); margin-top:20px; opacity:0; }}
#endcredit {{ font-size:28px; letter-spacing:.12em; color:#ffffff; margin-top:40px; line-height:1.7; opacity:0; text-shadow:0 2px 14px rgba(0,0,0,.9); }}
#endpols {{ position:absolute; left:0; right:0; top:640px; height:260px; }}
#epol1 {{ left:330px; top:20px; }} #epol2 {{ left:640px; top:0px; }} #epol3 {{ left:950px; top:10px; }} #epol4 {{ left:1260px; top:30px; }}
#fadeblack {{ position:absolute; inset:0; background:#000; opacity:0; }}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{TOTAL}" data-width="1920" data-height="1080">
  <video id="obg" class="clip bg" data-start="0" data-duration="{OPEN}" data-track-index="0" src="assets/open_bg.mp4" data-has-audio="true" playsinline></video>
  <video id="bbody" class="clip bg" data-start="{OPEN}" data-duration="{BODY}" data-track-index="0" src="assets/body.mp4" playsinline muted></video>
  <video id="ebg" class="clip bg" data-start="{round(OPEN+BODY,3)}" data-duration="{END}" data-track-index="0" src="assets/end_bg.mp4" data-has-audio="true" playsinline></video>
  <audio id="amb" class="clip" data-start="{OPEN}" data-duration="{BODY}" data-track-index="3" src="assets/body.wav" data-volume="1" data-automation="{attr(amb_lane)}"></audio>
  <audio id="musday" class="clip" data-start="0" data-duration="{TOTAL}" data-track-index="4" src="assets/bed_day.wav" data-volume="1" data-automation="{attr(day_lane)}"></audio>
  <audio id="musnight" class="clip" data-start="0" data-duration="{TOTAL}" data-track-index="5" src="assets/bed_night.wav" data-volume="1" data-automation="{attr(night_lane)}"></audio>
  <div id="opengfx" class="clip" data-start="0" data-duration="{OPEN}" data-track-index="6">
    <div class="grade" id="ograde"></div>
    <div id="openstack">
      <div id="kicker">2024.10.01 — 10.07 · GO3S 实拍</div>
      <div id="bigtitle"><span>七</span><span>天</span></div>
      <div id="subtitle">从澳门到高雄</div>
      <div id="openroute">澳门 → 台北 → 日月潭 → 高雄</div>
    </div>
    <div id="mapbox">{''.join(map_svg)}</div>
    <div class="polaroid" id="pol1"><img src="assets/photos/p1.jpg"/></div>
    <div class="polaroid" id="pol2"><img src="assets/photos/p2.jpg"/></div>
    <div class="polaroid" id="pol3"><img src="assets/photos/p3.jpg"/></div>
  </div>
  {''.join(chap_html)}
  <div id="endgfx" class="clip" data-start="{round(OPEN+BODY,3)}" data-duration="{END}" data-track-index="6">
    <div class="grade" id="egrade"></div>
    <div id="endstack">
      <div id="endtitle">再见，高雄</div>
      <div id="endroute">澳门 → 台北 → 日月潭 → 高雄</div>
      <div id="enddates">2024.10.01 — 10.07 · 七天 · 四座城</div>
      <div id="endcredit">GO3S 实拍 · AGENT 剪辑 · 人审版 V2<br/>Music: Kevin MacLeod — Carefree / Fluidscape (incompetech.com, CC BY 4.0)</div>
    </div>
    <div id="endpols">
      <div class="polaroid" id="epol1"><img src="assets/photos/p1.jpg"/></div>
      <div class="polaroid" id="epol2"><img src="assets/photos/p2.jpg"/></div>
      <div class="polaroid" id="epol3"><img src="assets/photos/p3.jpg"/></div>
      <div class="polaroid" id="epol4"><img src="assets/photos/p4.jpg"/></div>
    </div>
    <div id="fadeblack"></div>
  </div>
</div>
<script>
const tl = gsap.timeline({{ paused:true }});
const E = {round(OPEN+BODY,3)};
tl.to("#ograde", {{opacity:1, duration:1.0}}, 0);
tl.fromTo("#obg", {{scale:1.1}}, {{scale:1.0, duration:{OPEN}, ease:"none"}}, 0);
tl.fromTo("#kicker", {{opacity:0, y:-20}}, {{opacity:1, y:0, duration:0.6}}, 0.4);
tl.fromTo("#bigtitle span", {{opacity:0, y:90, rotate:6}}, {{opacity:1, y:0, rotate:0, duration:0.9, stagger:0.14, ease:"power3.out"}}, 0.8);
tl.fromTo("#subtitle", {{opacity:0, y:26}}, {{opacity:1, y:0, duration:1.0, ease:"power2.out"}}, 1.6);
tl.fromTo("#openroute", {{opacity:0}}, {{opacity:1, duration:0.6}}, 2.3);
tl.fromTo("#mapbox", {{opacity:0, x:40}}, {{opacity:1, x:0, duration:0.7}}, 1.2);
tl.to("#route", {{strokeDashoffset:0, duration:3.2, ease:"power1.inOut"}}, 1.6);
tl.fromTo(".pin", {{opacity:0, scale:0}}, {{opacity:1, scale:1, duration:0.4, stagger:0.8, ease:"back.out(2)"}}, 1.8);
tl.fromTo(".pinlabel", {{opacity:0, x:-10}}, {{opacity:1, x:0, duration:0.4, stagger:0.8}}, 2.0);
tl.fromTo("#plane", {{opacity:0}}, {{opacity:1, duration:0.3}}, 1.6);
tl.to("#plane", {{attr:{{cx:620, cy:330}}, duration:1.2, ease:"power1.inOut"}}, 1.8);
tl.to("#plane", {{attr:{{cx:700, cy:430}}, duration:0.8, ease:"power1.inOut"}}, 3.0);
tl.to("#plane", {{attr:{{cx:640, cy:640}}, duration:1.0, ease:"power1.inOut"}}, 3.8);
tl.fromTo("#pol1", {{opacity:0, y:60, rotate:-14}}, {{opacity:1, y:0, rotate:-6, duration:0.7, ease:"power3.out"}}, 4.6);
tl.fromTo("#pol2", {{opacity:0, y:60, rotate:10}}, {{opacity:1, y:0, rotate:3, duration:0.7, ease:"power3.out"}}, 4.9);
tl.fromTo("#pol3", {{opacity:0, y:60, rotate:-8}}, {{opacity:1, y:0, rotate:8, duration:0.7, ease:"power3.out"}}, 5.2);
tl.to(["#kicker","#bigtitle","#subtitle","#openroute","#mapbox","#pol1","#pol2","#pol3"], {{opacity:0, duration:0.7, ease:"power2.in"}}, {OPEN-0.8});
tl.to("#ograde", {{opacity:0.3, duration:0.7}}, {OPEN-0.8});
{''.join(chap_tl)}
tl.to("#egrade", {{opacity:0.66, duration:0.8}}, E);
tl.fromTo("#endtitle", {{opacity:0, y:50}}, {{opacity:1, y:0, duration:0.9, ease:"power3.out"}}, E+0.3);
tl.fromTo("#endroute", {{opacity:0}}, {{opacity:1, duration:0.7}}, E+0.9);
tl.fromTo("#enddates", {{opacity:0}}, {{opacity:1, duration:0.6}}, E+1.3);
tl.fromTo("#endcredit", {{opacity:0}}, {{opacity:1, duration:0.6}}, E+1.7);
tl.fromTo("#epol1", {{opacity:0, y:80, rotate:-12}}, {{opacity:1, y:0, rotate:-5, duration:0.7, ease:"power3.out"}}, E+1.0);
tl.fromTo("#epol2", {{opacity:0, y:80, rotate:8}}, {{opacity:1, y:0, rotate:2, duration:0.7, ease:"power3.out"}}, E+1.25);
tl.fromTo("#epol3", {{opacity:0, y:80, rotate:-6}}, {{opacity:1, y:0, rotate:-3, duration:0.7, ease:"power3.out"}}, E+1.5);
tl.fromTo("#epol4", {{opacity:0, y:80, rotate:10}}, {{opacity:1, y:0, rotate:6, duration:0.7, ease:"power3.out"}}, E+1.75);
tl.to(["#endtitle","#endroute","#enddates","#endcredit","#epol1","#epol2","#epol3","#epol4"], {{opacity:0, duration:0.8}}, E+{END-1.6});
tl.to("#fadeblack", {{opacity:1, duration:1.2, ease:"power2.inOut"}}, E+{END-1.4});
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
'''
(M / "index.html").write_text(index, encoding="utf-8")
shutil.copy(ROOT / ".test/hf-demo/hyperframes.json", M / "hyperframes.json")
(M / "package.json").write_text(json.dumps({"name": "hf-master", "private": True, "type": "module"}, indent=1))
print(json.dumps({"total": TOTAL, "open": OPEN, "body": BODY, "end": END,
                  "amb_points": len(amb_lane["lanes"][0]["points"]),
                  "day_points": len(day_lane["lanes"][0]["points"]),
                  "night_points": len(night_lane["lanes"][0]["points"])}, ensure_ascii=False))
