#!/usr/bin/env python3
"""Post-render self-review for edit01: overview sheet + graphics-window sheets + probe summary."""
import json, os, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import verify as V

ED = V.ED
FINAL = ED / "out/go3s_seven_days_v1.mp4"
SKILL = V.SKILL

def look(args, out):
    V.run([str(SKILL / "look.py"), str(FINAL)] + args + ["-o", str(out), "--overwrite", "--json-brief"])
    return out

def main():
    proj = json.load(open(ED / "project.json"))
    items = [("FINAL overview 6x4", look(["--tiles", "6x4"], ED / "sr_overview.png"))]
    print(V.stack(items, ED / "review_final_overview.png", width=1100, per_sheet=1))
    gfx = []
    import re
    for ln in (ED / "graphics.ass").read_text(encoding="utf-8").splitlines():
        if not ln.startswith("Dialogue:"):
            continue
        parts = ln.split(",", 9)
        st, en, style, text = parts[1], parts[2], parts[3], parts[9]
        if style not in ("CH", "LTN"):
            continue
        def sec(t):
            h, m, s = t.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
        t0 = sec(st)
        label = re.sub(r"\\[a-z0-9]+(\([^)]*\))?", "", text).replace("\\pos(960,470)", "").strip()
        png = ED / f"sr_gfx_{int(t0*10):05d}.png"
        look(["--at", str(round(t0 + 1.5, 2)), "--guides", "title,action"], png)
        gfx.append((f"{style} @{t0}s {label}", png))
    print(V.stack(gfx, ED / "review_final_gfx.png", width=1100, per_sheet=6))
    p = V.run([str(SKILL / "probe.py"), str(FINAL), "--json"])
    d = json.loads(p)
    print(json.dumps({"duration": d.get("duration"), "video": {k: d["video"].get(k) for k in
                      ("width", "height", "fps", "pix_fmt", "color_range", "color_space", "rotation")},
                      "audio": d.get("audio", {}).get("channel_layout"),
                      "chapters": len(d.get("chapters") or [])}, ensure_ascii=False))

if __name__ == "__main__":
    main()
