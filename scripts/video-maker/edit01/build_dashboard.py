#!/usr/bin/env python3
"""Build the read-only production review dashboard (single self-contained HTML + relative media)."""
import json, os, re, sys, html
from pathlib import Path
ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
sys.path.insert(0, str(ED))
import verify as V

REV = ED / "review"
TL = json.load(open(ED / "timeline.json"))
EDL = json.load(open(ED / "edl_draft.json"))
POL = json.load(open(ED / "policy_v2.json"))
SENT = json.load(open(ED / "asr/sentences.json"))
OPEN, BODY, TOTAL = TL["open_dur"], TL["body_end"], TL["total"]
inv = {e["idx"]: e for e in json.load(open(ED.parent / "素材清单/go3s_master_inventory.json"))}
roles = {b["id"]: b for b in TL["blocks"]}

# music automation actually rendered (parse master composition)
master = (ED / "hf_master/index.html").read_text(encoding="utf-8")
lanes = {}
for aid in ("amb", "musday", "musnight"):
    m = re.search(r'id="%s"[^>]*data-automation="([^"]+)"' % aid, master)
    lanes[aid] = json.loads(m.group(1).replace("&quot;", '"'))["lanes"][0]["points"]

blocks = []
for c in EDL["clips"]:
    b = roles[c["id"]]
    sp = POL["speed"].get(c["id"], c.get("speed", 1))
    stab = c["id"] in POL["stabilize"]
    win = (c["in"], c["out"])  # source clock, also for stabilized clips
    risks = []
    inside = []
    for s in SENT.get(c["id"], {}).get("sentences", []):
        if s["start"] < win[0] < s["end"]:
            risks.append(f"起点 {win[0]}s 切在句中：{s['text']}（{s['start']}–{s['end']}）")
        if s["start"] < win[1] < s["end"]:
            risks.append(f"终点 {win[1]}s 切在句中：{s['text']}（{s['start']}–{s['end']}）")
        if win[0] <= s["start"] and s["end"] <= win[1]:
            inside.append(s["text"])
    blocks.append({
        "id": c["id"], "ch": c["ch"], "idx": c["idx"], "file": inv[c["idx"]]["file"],
        "in": c["in"], "out": c["out"], "speed": sp, "stab": stab, "role": b["role"],
        "start": b["start"], "end": b["end"], "dur": round(b["end"] - b["start"], 2),
        "label": c["label"], "risks": risks, "inside": inside,
        "thumb": f"thumb/{c['id']}.png", "prev": f"prev/{c['id']}.mp4", "aud": f"aud/{c['id']}.wav",
    })

asr = []
for cid, r in SENT.items():
    asr.append({"id": cid, "idx": r["idx"], "region": r["region"],
                "audio": f"asr_audio/{cid}.wav", "sentences": r["sentences"],
                "window": next((b["in"], b["out"]) for b in blocks if b["id"] == cid) if cid in roles else None})

chk = json.loads(V.run([str(V.SKILL / "check.py"), str(ED / "out/go3s_seven_days_v2.mp4"),
                        "--platform", "youtube", "--content", "--json"]))
checks = [{"status": x["status"], "check": x["check"], "value": x["value"], "expected": x["expected"]}
          for x in chk.get("checks", [])]

chapters = [{"id": k, "title": v, "start": TL["chapter_starts"][k], "abs": round(OPEN + TL["chapter_starts"][k], 2)}
            for k, v in {c["id"]: c["title"] for c in EDL["chapters"]}.items()]

DATA = {"meta": {"title": "七天 · 从澳门到高雄", "version": "v2", "total": TOTAL, "open": OPEN,
                 "body": BODY, "fps": 30, "film": "../out/go3s_seven_days_v2.mp4"},
        "chapters": chapters, "blocks": blocks, "asr": asr, "lanes": lanes,
        "checks": checks,
        "music": {"day": "Carefree — Kevin MacLeod (incompetech.com, CC BY 4.0)",
                  "night": "Fluidscape — Kevin MacLeod (incompetech.com, CC BY 4.0)",
                  "night_span": [round(OPEN + TL["chapter_starts"]["ch2"], 2),
                                 round(OPEN + TL["chapter_starts"]["ch3"], 2)]},
        "policy": POL}
import shutil
shutil.copy(ED / "dashboard_template.html", REV / "index.html")
(REV / "data.js").write_text("const DATA = " + json.dumps(DATA, ensure_ascii=False) + ";", encoding="utf-8")
print(json.dumps({"blocks": len(blocks), "asr": len(asr), "checks": len(checks),
                  "risk_clips": [b["id"] for b in blocks if b["risks"]]}, ensure_ascii=False))
