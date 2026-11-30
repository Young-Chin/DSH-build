#!/usr/bin/env python3
"""Pre-pass for v2: cut+stabilize flagged shaky windows so the project can use them as sources."""
import json, os, sys
from pathlib import Path
ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
sys.path.insert(0, str(ED))
import verify as V

pol = json.load(open(ED / "policy_v2.json"))
edl = json.load(open(ED / "edl_draft.json"))
PRE = ED / "pre"; PRE.mkdir(exist_ok=True)
inv = {e["idx"]: e for e in json.load(open(ED.parent / "素材清单/go3s_master_inventory.json"))}

for c in edl["clips"]:
    if c["id"] not in pol["stabilize"]:
        continue
    src = V.SRC / inv[c["idx"]]["file"]
    cutf = PRE / f"{c['id']}_cut.mp4"
    small = PRE / f"{c['id']}_1080.mp4"
    stab = PRE / f"{c['id']}.mp4"
    if not cutf.exists():
        V.run([str(V.SKILL / "cut.py"), str(src), "--start", str(c["in"]), "--end", str(c["out"]),
               "--accurate", "-o", str(cutf), "--json-brief"])
    if not small.exists():
        V.run([str(V.SKILL / "fit.py"), str(cutf), "--width", "1920", "--height", "1080",
               "-o", str(small), "--json-brief"])
    if not stab.exists():
        V.run([str(V.SKILL / "stabilize.py"), str(small), "--zoom", "6", "--shakiness", "4",
               "--smoothing", "10", "--preset", "veryfast", "-o", str(stab), "--json-brief"])
    print(c["id"], "stabilized", stab.name, flush=True)
print("PRE DONE")
