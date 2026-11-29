#!/usr/bin/env python3
"""Scene detection on long clips (>180s) via LRV."""
import json, subprocess, sys
from pathlib import Path
SRC = Path("/Users/gechin/Downloads/go3s")
OUT = Path("素材清单")
SCENES = Path("skills/ffmpeg-skill/scripts/scenes.py")
rows = json.loads((OUT/"go3s_probe_full.json").read_text())
lrvs = {f.name: f for f in SRC.glob("LRV_*.lrv")}
def lrv_for(v):
    p = Path(v).stem.split("_")
    return lrvs.get(f"LRV_{p[1]}_{p[2]}_01_{p[4]}.lrv")
longs = [r for r in rows if r["duration_s"] > 180]
res = []
for i, r in enumerate(longs, 1):
    lrv = lrv_for(r["file"])
    if not lrv: continue
    p = subprocess.run([sys.executable, str(SCENES), str(lrv), "--json"], capture_output=True, text=True)
    try:
        j = json.loads(p.stdout)
        res.append({"file": r["file"], "duration_s": r["duration_s"], "scene_count": j.get("scene_count"),
                    "scenes": [{"start": s["start"], "end": s["end"], "rms": s.get("audio_rms")} for s in (j.get("scenes") or [])],
                    "n_audio_peaks": len(j.get("audio_peaks") or [])})
    except Exception as e:
        print(f"FAIL {r['file']}: {e}", file=sys.stderr)
    print(f"[{i}/{len(longs)}] {r['file']} scenes={res[-1]['scene_count'] if res else '?'}", file=sys.stderr)
(OUT/"go3s_long_scenes.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
print(f"done {len(res)} long clips")
