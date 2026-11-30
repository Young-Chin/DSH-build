#!/usr/bin/env python3
"""Go3S edit01 selection verification on LRV proxies.
Modes:
  overview  - coarse 6x4 contact sheets of uncertain source clips (locate moments)
  windows   - cut each EDL window from LRV + 4x1/3x1 strip, assemble per-chapter sheets
All media ops go through ffmpeg-skill scripts; PIL only assembles labeled PNGs.
"""
import json, subprocess, sys, os, concurrent.futures as cf
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ED = Path(os.environ.get("VIDEO_CONTENT_ROOT") or Path(__file__).resolve().parent)
ROOT = Path(os.environ.get("VIDEO_WORKSPACE") or ED.parent)
SKILL = Path(os.environ.get("FFMPEG_SKILL_SCRIPTS") or ROOT / "skills/ffmpeg-skill/scripts")
SRC = Path(os.environ.get("GO3S_SRC") or "/Users/gechin/Downloads/go3s")
WIN = ED / "win"; WIN.mkdir(exist_ok=True)
OV = ED / "ov"; OV.mkdir(exist_ok=True)
INV = json.load(open(ROOT / "素材清单/go3s_master_inventory.json"))
BY_IDX = {e["idx"]: e for e in INV}
FONT_PATH = "/System/Library/Fonts/STHeiti Medium.ttc"

def lrv_for(idx):
    f = BY_IDX[idx]["file"]
    return SRC / f.replace("VID_", "LRV_").replace("_00_", "_01_").replace(".mp4", ".lrv")

def run(args):
    p = subprocess.run([sys.executable] + args, capture_output=True, text=True, timeout=600)
    if p.returncode != 0:
        raise RuntimeError(f"cmd failed: {args}\n{p.stderr[-800:]}")
    return p.stdout

def font(size):
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except Exception:
        return ImageFont.load_default()

def label_bar(text, width, h=30):
    bar = Image.new("RGB", (width, h), (18, 18, 24))
    d = ImageDraw.Draw(bar)
    d.text((8, 5), text, font=font(19), fill=(255, 220, 120))
    return bar

def stack(items, out, width=1100, per_sheet=6):
    """items: list of (label, png_path). Writes out stem_1.png ..."""
    strips = []
    for label, png in items:
        im = Image.open(png).convert("RGB")
        im = im.resize((width, int(im.height * width / im.width)))
        strips.append((label, im))
    sheets = []
    for i in range(0, len(strips), per_sheet):
        chunk = strips[i:i+per_sheet]
        H = sum(label_bar(l, width).height + im.height + 8 for l, im in chunk)
        sheet = Image.new("RGB", (width, H), (0, 0, 0))
        y = 0
        for l, im in chunk:
            bar = label_bar(l, width); sheet.paste(bar, (0, y)); y += bar.height
            sheet.paste(im, (0, y)); y += im.height + 8
        p = str(out).replace(".png", f"_{i//per_sheet+1}.png")
        sheet.save(p); sheets.append(p)
    return sheets

def overview_job(idx):
    png = OV / f"ov_{idx:02d}.png"
    if not png.exists():
        run([str(SKILL/"look.py"), str(lrv_for(idx)), "--tiles", "6x4", "-o", str(png), "--json-brief"])
    e = BY_IDX[idx]
    return (f"#{idx:02d} {e['file']} dur={e['duration_s']:.0f}s rot={e.get('rotation') or 0} | {e['scene'][:40]}", png)

def window_job(c):
    idx = c["idx"]; cid = c["id"]
    mp4 = WIN / f"{cid}.mp4"; png = WIN / f"{cid}.png"
    if not mp4.exists():
        run([str(SKILL/"cut.py"), str(lrv_for(idx)), "--start", str(c["in"]), "--end", str(c["out"]),
             "--accurate", "-o", str(mp4), "--json-brief"])
    if not png.exists():
        dur = c["out"] - c["in"]
        tiles = "4x1" if dur >= 5 else "3x1"
        run([str(SKILL/"look.py"), str(mp4), "--tiles", tiles, "-o", str(png), "--json-brief"])
    sp = f" x{c['speed']}" if c.get("speed") else ""
    return (f"{cid} #{idx:02d} {c['in']}-{c['out']}s ({c['out']-c['in']:.1f}s{sp}) {c['label']}", png)

def main():
    mode = sys.argv[1]
    edl = json.load(open(ED / "edl_draft.json"))
    if mode == "overview":
        idxs = sorted({c["idx"] for c in edl["clips"] if c.get("uncertain")} | {edl["bookends"]["end"]["idx"]})
        with cf.ThreadPoolExecutor(max_workers=4) as ex:
            items = list(ex.map(overview_job, idxs))
        sheets = stack(items, ED / "review_overview.png", width=1100, per_sheet=4)
        print(json.dumps({"overviews": len(items), "sheets": sheets}, ensure_ascii=False))
    elif mode == "windows":
        with cf.ThreadPoolExecutor(max_workers=4) as ex:
            results = list(ex.map(window_job, edl["clips"]))
        by_ch = {}
        for c, item in zip(edl["clips"], results):
            by_ch.setdefault(c["ch"], []).append(item)
        out = {}
        for ch, items in by_ch.items():
            out[ch] = stack(items, ED / f"review_{ch}.png", width=1100, per_sheet=6)
        print(json.dumps(out, ensure_ascii=False))
    else:
        raise SystemExit("mode: overview|windows")

if __name__ == "__main__":
    main()
