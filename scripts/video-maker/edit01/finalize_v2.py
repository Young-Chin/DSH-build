#!/usr/bin/env python3
"""Post-master finalize: loudness -> chapters -> check -> self-review sheets."""
import json, os, sys
from pathlib import Path
ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
sys.path.insert(0, str(ED))
import verify as V

TL = json.load(open(ED / "timeline.json"))
OPEN, BODY = TL["open_dur"], TL["body_end"]
MASTER = ED / "hf_master/renders/master_v2.mp4"
FINAL = ED / "out/go3s_seven_days_v2.mp4"

def skill(*a):
    return V.run([str(V.SKILL / a[0])] + list(a[1:]))

# 1 loudness (video copy, audio re-encode)
skill("loudness.py", str(MASTER), "-I", "-14", "--tp", "-1", "-o", str(FINAL), "--json-brief")
# 2 chapters on the delivered file
ch = [{"at": "0:00", "title": "开场 · 七天"}]
meta = {c["id"]: c for c in json.load(open(ED / "edl_draft.json"))["chapters"]}
for cid, st in TL["chapter_starts"].items():
    t = OPEN + st
    ch.append({"at": f"{int(t//60)}:{t%60:05.2f}", "title": meta[cid]["title"]})
t = OPEN + BODY
ch.append({"at": f"{int(t//60)}:{t%60:05.2f}", "title": "尾声 · 再见高雄"})
cf = ED / "chapters_v2.txt"
cf.write_text("\n".join(f"{c['at']} {c['title']}" for c in ch) + "\n", encoding="utf-8")
skill("metadata.py", str(FINAL), "--chapters", str(cf), "--overwrite", "--json-brief")
import shutil
shutil.move(str(FINAL).replace(".mp4", "_meta.mp4"), str(FINAL))
# 3 check
r = skill("check.py", str(FINAL), "--platform", "youtube", "--content", "--json")
d = json.loads(r)
rows = [(x["status"], x["check"], x["value"]) for x in d.get("checks", [])]
bad = [x for x in rows if x[0] != "PASS"]
print("CHECK", len(rows) - len(bad), "/", len(rows), "PASS; non-pass:", bad)
# 4 probe + sheets
p = json.loads(skill("probe.py", str(FINAL), "--json"))
print("PROBE", json.dumps({"duration": p["duration"], "fps": p["video"]["fps"],
                           "range": p["video"]["color_range"], "chapters": len(p.get("chapters") or [])},
                          ensure_ascii=False))
V.run([str(V.SKILL / "look.py"), str(FINAL), "--tiles", "6x4", "-o", str(ED / "sr2_overview.png"),
       "--overwrite", "--json-brief"])
print(V.stack([("FINAL v2 overview", ED / "sr2_overview.png")], ED / "review_v2_overview.png",
              width=1100, per_sheet=1))
gfx = []
for cid, st in TL["chapter_starts"].items():
    t = round(OPEN + st + 1.6, 2)
    png = ED / f"sr2_ch_{cid}.png"
    V.run([str(V.SKILL / "look.py"), str(FINAL), "--at", str(t), "-o", str(png), "--overwrite", "--json-brief"])
    gfx.append((f"chapter {cid} @{t}s", png))
for t in (round(OPEN + 0.5, 2), round(OPEN + BODY + 3.0, 2)):
    png = ED / f"sr2_book_{int(t*10)}.png"
    V.run([str(V.SKILL / "look.py"), str(FINAL), "--at", str(t), "-o", str(png), "--overwrite", "--json-brief"])
    gfx.append((f"bookend @{t}s", png))
print(V.stack(gfx, ED / "review_v2_gfx.png", width=1100, per_sheet=6))
print("FINALIZE DONE")
