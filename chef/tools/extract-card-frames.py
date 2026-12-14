#!/usr/bin/env python3
"""Extract exact Android NinePatch card masters, remove only 1px metadata border."""
import hashlib, io, json, subprocess, zipfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
REF="cdbed538cb66f019d5c33182f9bc21dbad555e7e"
ART=ROOT/"chef/art"
DOC=ROOT/"docs/pwa"
items=[
 ("v1","1.0","chef087_card","deb3a71e7cafea736ce4d45d53bec407b880b14613b2e4329473a5ea1c29ec39"),
 ("v11","1.1","chef087_card_v11","b2732b3754b5bf377499cd82e8f9e04acc0eabb311360bb3d43a4d6fdb6235e7"),
 ("featured","1.1","chef087_featured_v11","a17af68f4bc1448ad6b8b9a677783539763b2732044361ee62f8c66a03cf3739")]
def sha(x):return hashlib.sha256(x).hexdigest()
def segment(pixels):
    indices=[i for i,p in enumerate(pixels) if p==(0,0,0,255)]
    assert indices and indices==list(range(indices[0],indices[-1]+1)),indices
    return indices[0],len(pixels)-indices[-1]-1
def widths(v):
    return " ".join(f"{n/4:g}px" for n in v)
rules=[]
records=[]
ART.mkdir(exist_ok=True)
for name,version,asset,wanted in items:
    archive=f"chef-android/GNOME-CHEF-MASTER-UI-PACK-V{version}.zip"
    member=f"res/drawable-xxxhdpi/{asset}.9.png"
    z=zipfile.ZipFile(io.BytesIO(subprocess.check_output(["git","show",REF+":"+archive],cwd=ROOT)))
    raw=z.read(member)
    assert sha(raw)==wanted,(asset,sha(raw))
    im=Image.open(io.BytesIO(raw)).convert("RGBA")
    w,h=im.size
    left,right=segment([im.getpixel((x,0)) for x in range(1,w-1)])
    top,bottom=segment([im.getpixel((0,y)) for y in range(1,h-1)])
    crop=im.crop((1,1,w-1,h-1));dest=ART/f"card-frame-{name}.png"
    crop.save(dest,format="PNG")
    assert Image.open(dest).convert("RGBA").tobytes()==crop.tobytes()
    slices=[top,right,bottom,left]
    records.append(dict(name=name,androidRef=REF,source=archive+"!/"+member,sourceSha256=sha(raw),sourceSize=[w,h],webPath=str(dest.relative_to(ROOT)),webSha256=sha(dest.read_bytes()),webSize=list(crop.size),slices=slices,cssWidths=[x/4 for x in slices],density="xxxhdpi / 4"))
    rules.append(f"--android-frame-{name}:url('./{dest.name}') {' '.join(map(str,slices))} fill / {widths(slices)} / 0 stretch;")
css="""/* Generated from active Android NinePatch PNGs; original inner pixels are unchanged.
   Keep the existing layout border and padding. CSS border-image paints the nine
   sections behind content and preserves corners at Android xxxhdpi density.
   Do not apply to catalog ChefRelief, selected family rows, recipe outlines,
   notebook paper, round buttons, cooking photo or timer-specific frames. */
:root {
"""+ "\n".join("  "+r for r in rules)+"""
}
@supports (border-image-source: url('card-frame-v11.png')) {
  main[data-home] .panel:not(.home-featured),
  main[data-home] .home-tile,
  main[data-home] .home-actions .home-tile:disabled,
  .family-v2-card,
  .cook-quiet,
  body:has(nav button[data-page="family"][aria-current="page"]) main:has(> .family-v2-card) > .panel {
    background:transparent;
    border-color:transparent;
    box-shadow:none;
    border-image:var(--android-frame-v11);
  }
  main[data-home] .home-featured {
    background:transparent;
    border-color:transparent;
    box-shadow:none;
    border-image:var(--android-frame-featured);
  }
  .family-v2-dialog.frame-v1,.family-v2-dialog.frame-v11 {
    background:transparent;
    border-color:transparent;
    box-shadow:0 12px 40px #3d2c1760;
    border-image:var(--android-frame-v11);
  }
  .family-v2-dialog.frame-v1 {border-image:var(--android-frame-v1)}
  .family-v2-dialog.frame-v1 .family-v2-head,.family-v2-dialog.frame-v1 .family-v2-foot,
  .family-v2-dialog.frame-v11 .family-v2-head,.family-v2-dialog.frame-v11 .family-v2-foot {
    background:transparent;
  }
}
"""
(ART/"card-frames.css").write_text(css,encoding="utf-8")
(DOC/"CARD-FRAMES-ANDROID.json").write_text(json.dumps(records,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
print(json.dumps(records,indent=2))
