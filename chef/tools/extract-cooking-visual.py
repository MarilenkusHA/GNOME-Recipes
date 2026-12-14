#!/usr/bin/env python3
"""Approved Android timer bezels and character art; use the exact PhotoTimerView crop."""
import hashlib,io,json,subprocess
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
REF="cdbed538cb66f019d5c33182f9bc21dbad555e7e"
PREFIX="chef-android/app/src/main/assets/art/"
rows=[]
def transfer(src,dst,box=None):
    raw=subprocess.check_output(["git","show",REF+":"+PREFIX+src],cwd=ROOT)
    im=Image.open(io.BytesIO(raw));im.load()
    data=raw
    if box:
        im=im.crop(box);out=io.BytesIO();im.save(out,format="PNG");data=out.getvalue()
    path=ROOT/"chef/art"/dst;path.write_bytes(data)
    rows.append(dict(sourceRef=REF,source=PREFIX+src,sourceSha256=hashlib.sha256(raw).hexdigest(),webPath=str(path.relative_to(ROOT)),sha256=hashlib.sha256(data).hexdigest(),size=list(im.size),crop=box))
for size,box in [("short",(45,42,395,190)),("long",(50,43,702,192))]:
    for phase in ["active","expired"]:transfer("photo_timers/timer_"+size+"_"+phase+".webp","cook-lcd-"+size+"-"+phase+".png",box)
transfer("photo_timers/timer_button.webp","cook-timer-button.webp")
for name,ext in [("tip","webp"),("waiting","webp"),("warning","png"),("success","webp")]:transfer("cooking_characters/"+name+"."+ext,"cook-character-"+name+"."+ext)
(ROOT/"docs/pwa/COOKING-VISUAL-ASSETS.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n")
print("Exact cooking resources:",len(rows))
