#!/usr/bin/env python3
"""Batch vision analysis of go3s contact sheets via token-plan gateway (qwen VL)."""
import json, base64, time, sys, urllib.request, urllib.error, fcntl
from pathlib import Path

KEY = None
import yaml
d = yaml.safe_load(open(Path.home()/".dsh/.credentials.yaml"))
KEY = (d.get("refs") or {}).get("QMP_DASHSCOPE_API_KEY") or (d.get("refs") or {}).get("ALI_TOKEN_PLAN_API_KEY")
BASE = "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/chat/completions"
MODEL = "qwen3.8-max"
SHEETS = Path("素材清单/sheets")
OUT = Path("素材清单/go3s_视觉理解.jsonl")

done = {}
if OUT.exists():
    for line in OUT.read_text().splitlines():
        if line.strip():
            r = json.loads(line)
            if not r.get("error"): done[r["sheet"]] = r

PROMPT = '视频联系表（抽帧拼图，左上角时间码）。用中文 JSON 输出：{"scene":"场景/地点类型","subject":"主体与活动","pov":"视角/运动感","light":"光线时段","quality":"精彩|可用|普通|废片","note":"一句话剪辑建议"}。若画面颠倒请注明。只输出 JSON。'

def analyze(png, small=False):
    data = png.read_bytes()
    mime = "png"
    if small:
        import tempfile, subprocess
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
            tf.write(data); tmp = tf.name
        outj = tmp + ".jpg"
        subprocess.run(["sips","-Z","1024","-s","format","jpeg","-s","formatOptions","75",tmp,"--out",outj], capture_output=True)
        data = Path(outj).read_bytes(); mime = "jpeg"
        Path(tmp).unlink(missing_ok=True); Path(outj).unlink(missing_ok=True)
    b64 = base64.b64encode(data).decode()
    body = json.dumps({"model": MODEL, "max_tokens": 300, "messages":[{"role":"user","content":[
        {"type":"image_url","image_url":{"url":f"data:image/{mime};base64,{b64}"}},
        {"type":"text","text":PROMPT}]}]}).encode()
    req = urllib.request.Request(BASE, data=body, headers={"Authorization":f"Bearer {KEY}","Content-Type":"application/json"})
    with urllib.request.urlopen(req, timeout=90) as resp:
        j = json.loads(resp.read())
    return j["choices"][0]["message"]["content"]

import sys as _sys
SHARD = int(_sys.argv[1]) if len(_sys.argv)>1 else 0
NSHARD = int(_sys.argv[2]) if len(_sys.argv)>2 else 1
files = sorted(f for f in SHEETS.glob("*.png") if f.name != "test.png")
files = [f for i,f in enumerate(files) if i % NSHARD == SHARD]
ok = err = 0
for i, f in enumerate(files, 1):
    if f.name in done: continue
    for attempt in range(3):
        try:
            try:
                txt = analyze(f)
            except urllib.error.HTTPError as he:
                if he.code == 400: txt = analyze(f, small=True)
                else: raise
            m = txt[txt.find("{"):txt.rfind("}")+1]
            rec = {"sheet": f.name, "analysis": json.loads(m)}
            with OUT.open("a") as fh:
                fcntl.flock(fh, fcntl.LOCK_EX); fh.write(json.dumps(rec, ensure_ascii=False)+"\n"); fcntl.flock(fh, fcntl.LOCK_UN)
            ok += 1
            break
        except Exception as e:
            if attempt == 2:
                with OUT.open("a") as fh:
                    fcntl.flock(fh, fcntl.LOCK_EX); fh.write(json.dumps({"sheet":f.name,"error":str(e)[:150]}, ensure_ascii=False)+"\n"); fcntl.flock(fh, fcntl.LOCK_UN)
                err += 1
                print(f"ERR {f.name}: {e}", file=sys.stderr)
            else: time.sleep(3*(attempt+1))
    if i % 10 == 0: print(f"[{i}/{len(files)}] ok={ok} err={err}", file=sys.stderr)
print(f"DONE ok={ok} err={err}")
