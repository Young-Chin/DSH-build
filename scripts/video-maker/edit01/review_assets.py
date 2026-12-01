#!/usr/bin/env python3
"""Build read-only review assets: ASR input audio per region + per-clip thumb/preview/source-audio."""
import json, os, sys, concurrent.futures as cf
from pathlib import Path
ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
sys.path.insert(0, str(ED))
import verify as V

REV = ED / "review"
for sub in ("asr_audio", "thumb", "prev", "aud"):
    (REV / sub).mkdir(parents=True, exist_ok=True)
edl = json.load(open(ED / "edl_draft.json"))
pol = json.load(open(ED / "policy_v2.json"))
sent = json.load(open(ED / "asr/sentences.json"))
inv = {e["idx"]: e for e in json.load(open(ED.parent / "素材清单/go3s_master_inventory.json"))}

def lrv(idx):
    return V.SRC / inv[idx]["file"].replace("VID_", "LRV_").replace("_00_", "_01_").replace(".mp4", ".lrv")

def asr_job(cid):
    r = sent[cid]
    out = REV / "asr_audio" / f"{cid}.wav"
    if not out.exists():
        V.run([str(V.SKILL / "cut.py"), str(V.SRC / inv[r["idx"]]["file"]),
               "--start", str(r["region"][0]), "--end", str(r["region"][1]),
               "--accurate", "-o", str(out), "--json-brief"])
    return cid

def clip_job(c):
    cid = c["id"]
    stab = cid in pol["stabilize"]
    base = ED / "pre" / f"{cid}.mp4" if stab else lrv(c["idx"])
    a, b = (0, c["out"] - c["in"]) if stab else (c["in"], c["out"])
    th = REV / "thumb" / f"{cid}.png"
    pv = REV / "prev" / f"{cid}.mp4"
    au = REV / "aud" / f"{cid}.wav"
    if not th.exists():
        V.run([str(V.SKILL / "look.py"), str(base), "--at", str(round((a + b) / 2, 2)),
               "-o", str(th), "--overwrite", "--json-brief"])
    if not pv.exists():
        if stab:
            import shutil
            shutil.copy(base, pv)
        else:
            V.run([str(V.SKILL / "cut.py"), str(base), "--start", str(a), "--end", str(b),
                   "--accurate", "-o", str(pv), "--json-brief"])
    if not au.exists():
        src = ED / "pre" / f"{cid}.mp4" if stab else V.SRC / inv[c["idx"]]["file"]
        sa, sb = (0, c["out"] - c["in"]) if stab else (c["in"], c["out"])
        V.run([str(V.SKILL / "cut.py"), str(src), "--start", str(sa), "--end", str(sb),
               "--accurate", "-o", str(au), "--json-brief"])
    return cid

with cf.ThreadPoolExecutor(max_workers=4) as ex:
    list(ex.map(asr_job, sent.keys()))
    done = list(ex.map(clip_job, edl["clips"]))
print(json.dumps({"asr_regions": len(sent), "clips": len(done)}, ensure_ascii=False))
