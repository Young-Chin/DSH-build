#!/usr/bin/env python3
"""Generate contact sheets from LRV proxies for all clips."""
import subprocess, sys, json
from pathlib import Path
SRC = Path("/Users/gechin/Downloads/go3s")
OUT = Path("素材清单/sheets"); OUT.mkdir(parents=True, exist_ok=True)
LOOK = Path("skills/ffmpeg-skill/scripts/look.py")
vids = sorted(SRC.glob("VID_*.mp4"))
lrvs = {f.name: f for f in SRC.glob("LRV_*.lrv")}
def match(v):
    # VID_20241001_153322_00_005.mp4 -> LRV_20241001_153322_01_005.lrv
    stem = v.stem  # VID_date_time_00_idx
    parts = stem.split("_")
    key = f"LRV_{parts[1]}_{parts[2]}_01_{parts[4]}.lrv"
    return lrvs.get(key)
meta = json.loads(Path("素材清单/go3s_probe_full.json").read_text()) if Path("素材清单/go3s_probe_full.json").exists() else []
dur = {m["file"]: m["duration_s"] for m in meta}
ok = fail = 0
for i, v in enumerate(vids, 1):
    lrv = match(v)
    if not lrv:
        print(f"NO LRV: {v.name}", file=sys.stderr); fail += 1; continue
    d = dur.get(v.name, 30)
    tiles = "2x2" if d < 15 else ("3x3" if d < 120 else "4x4")
    out = OUT / f"{i:02d}_{v.stem}.png"
    r = subprocess.run([sys.executable, str(LOOK), str(lrv), "--tiles", tiles, "-o", str(out), "--json-brief"], capture_output=True, text=True)
    if out.exists(): ok += 1
    else: fail += 1; print(f"FAIL {v.name}: {r.stderr[:150]}", file=sys.stderr)
    if i % 10 == 0: print(f"[{i}/{len(vids)}]", file=sys.stderr)
print(f"sheets done: ok={ok} fail={fail}")
