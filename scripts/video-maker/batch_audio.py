#!/usr/bin/env python3
"""Audio loudness scan + scene counts for all clips via LRV proxies."""
import json, subprocess, sys, re
from pathlib import Path
SRC = Path("/Users/gechin/Downloads/go3s")
OUT = Path("素材清单")
FF = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg"
rows = json.loads((OUT/"go3s_probe_full.json").read_text())
lrvs = {f.name: f for f in SRC.glob("LRV_*.lrv")}
def lrv_for(v):
    p = Path(v).stem.split("_")
    return lrvs.get(f"LRV_{p[1]}_{p[2]}_01_{p[4]}.lrv")
res = []
for i, r in enumerate(rows, 1):
    lrv = lrv_for(r["file"])
    if not lrv: continue
    # volumedetect
    p = subprocess.run([FF,"-hide_banner","-i",str(lrv),"-map","0:a:0","-af","volumedetect","-f","null","-"], capture_output=True, text=True)
    mean = re.search(r"mean_volume:\s*(-?[\d.]+) dB", p.stderr)
    peak = re.search(r"max_volume:\s*(-?[\d.]+) dB", p.stderr)
    res.append({"idx": r["idx"], "file": r["file"], "mean_db": float(mean.group(1)) if mean else None, "peak_db": float(peak.group(1)) if peak else None})
    if i % 15 == 0: print(f"[{i}/{len(rows)}]", file=sys.stderr)
(OUT/"go3s_audio_scan.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
quiet = [x for x in res if x["mean_db"] is not None and x["mean_db"] < -35]
loud = sorted([x for x in res if x["mean_db"] is not None], key=lambda x:-x["mean_db"])[:10]
print(f"done {len(res)}; near-silent(<-35dB): {len(quiet)}")
print("loudest:", [(x['file'],x['mean_db']) for x in loud])
