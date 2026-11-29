#!/usr/bin/env python3
"""Batch probe go3s footage -> enriched inventory JSON + CSV."""
import json, subprocess, sys, csv
from pathlib import Path

SRC = Path("/Users/gechin/Downloads/go3s")
OUT = Path("素材清单")
PROBE = Path("skills/ffmpeg-skill/scripts/probe.py")

rows = []
files = sorted(SRC.glob("VID_*.mp4"))
for i, f in enumerate(files, 1):
    r = subprocess.run([sys.executable, str(PROBE), str(f), "--json"], capture_output=True, text=True)
    try:
        j = json.loads(r.stdout)
    except Exception:
        print(f"FAIL {f.name}: {r.stderr[:200]}", file=sys.stderr); continue
    v = j.get("video", {}) or {}
    a0 = j.get("audio") or {}
    n_audio = len(j.get("audio_streams") or [])
    rot = v.get("rotation", j.get("rotation", 0))
    rows.append({
        "idx": i, "file": f.name,
        "date": f.name[4:12], "time": f.name[13:19],
        "duration_s": j.get("duration"),
        "width": v.get("width"), "height": v.get("height"),
        "fps": v.get("fps"), "vfr_suspected": v.get("variable_frame_rate_suspected"),
        "rotation": v.get("rotation", 0), "nb_frames": v.get("nb_frames"), "codec": v.get("codec"), "pix_fmt": v.get("pix_fmt"),
        "bit_depth": v.get("bit_depth"), "hdr": v.get("hdr"),
        "color_space": v.get("color_space"), "color_transfer": v.get("color_transfer"),
        "bitrate_mbps": round((j.get("bitrate") or 0)/1e6, 1),
        "size_mb": round((j.get("size_bytes") or 0)/1e6, 1),
        "audio_codec": a0.get("codec"), "channels": a0.get("channels"),
        "sample_rate": a0.get("sample_rate"),
        "has_audio": bool(a0), "n_audio_streams": n_audio,
    })
    print(f"[{i}/{len(files)}] {f.name} rot={rot} vfr={v.get('variable_frame_rate_suspected')}", file=sys.stderr)

(OUT / "go3s_probe_full.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1))
with open(OUT / "go3s_视频清单_v2.csv", "w", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
    w.writeheader(); w.writerows(rows)
print(f"done: {len(rows)} clips")
