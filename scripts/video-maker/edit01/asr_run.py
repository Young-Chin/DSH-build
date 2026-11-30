#!/usr/bin/env python3
"""Local faster-whisper ASR over speech regions -> sentence boundaries (source-clock seconds)."""
import json, os, sys
from pathlib import Path

ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
LIB = ED / "asr/pylibs39"
MODEL = ED / "asr/fw-small"
sys.path.insert(0, str(LIB))
SRC = Path("/Users/gechin/Downloads/go3s")
INV = {e["idx"]: e for e in json.load(open(ED.parent / "素材清单/go3s_master_inventory.json"))}

REGIONS = [  # (clip_id, idx, region_start, region_end)
    ("c09", 16, 20, 34), ("c11", 19, 8, 26), ("c15", 30, 185, 215),
    ("c20", 34, 0, 12), ("c22", 40, 0, 31), ("c27", 46, 0, 40),
    ("c32", 53, 24, 47), ("c33", 54, 12, 38), ("c36", 61, 14, 26),
    ("c37", 61, 396, 410), ("c38", 63, 0, 20), ("c46", 70, 0, 13),
]

def main():
    from faster_whisper import WhisperModel
    m = WhisperModel(str(MODEL), device="cpu", compute_type="int8")
    out = {}
    for cid, idx, a, b in REGIONS:
        f = SRC / INV[idx]["file"]
        segs, info = m.transcribe(str(f), language="zh", word_timestamps=True,
                                  vad_filter=True, vad_parameters=dict(min_silence_duration_ms=300))
        rows = []
        for s in segs:
            if s.end < a or s.start > b:
                continue
            rows.append({"start": round(a + s.start, 2), "end": round(a + s.end, 2),
                         "text": s.text.strip(),
                         "words": [{"w": w.word, "s": round(a + w.start, 2), "e": round(a + w.end, 2)}
                                   for w in (s.words or [])]})
        out[cid] = {"idx": idx, "region": [a, b], "sentences": rows}
        print(cid, len(rows), flush=True)
    json.dump(out, open(ED / "asr/sentences.json", "w"), ensure_ascii=False, indent=1)
    print("DONE")

if __name__ == "__main__":
    main()
