#!/usr/bin/env python3
"""Use the original Android home NinePatch assets, preserving all interior pixels."""
import hashlib, io, subprocess, zipfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/'chef/art'
REF='53887689c1c110941d6d7b78e24469df6750d9b2'
ARCHIVE='chef-android/GNOME-CHEF-MASTER-UI-PACK-V1.2.zip'
ITEMS=[
 ('ribbon','chef087_parchment_ribbon','2aa2170a7260900cbfa8c44727280a8ae80928d44a752a6eaa3b4eecc81cbe84'),
 ('time-plate','chef087_timer_time_plate',None),
]
try:
    raw=subprocess.check_output(['git','show',REF+':'+ARCHIVE],cwd=ROOT,stderr=subprocess.DEVNULL)
except subprocess.CalledProcessError:
    subprocess.run(['git','fetch','--no-tags','origin',REF],cwd=ROOT,check=True)
    raw=subprocess.check_output(['git','show',REF+':'+ARCHIVE],cwd=ROOT)
assert hashlib.sha256(raw).hexdigest() == '8b3ce83e38f48e5e1c0591a3e2ac141215fef9184201ce264da43c269009d76a', 'Android archive digest mismatch'

def segment(pixels):
    indices=[i for i,p in enumerate(pixels) if p==(0,0,0,255)]
    assert indices and indices==list(range(indices[0],indices[-1]+1)),indices
    return indices[0],len(pixels)-indices[-1]-1
rules=[]
with zipfile.ZipFile(io.BytesIO(raw)) as z:
    for name,asset,digest in ITEMS:
        source=z.read('res/drawable-xxxhdpi/'+asset+'.9.png')
        assert digest is None or hashlib.sha256(source).hexdigest()==digest,asset
        print('Original member SHA256:', asset, hashlib.sha256(source).hexdigest())
        im=Image.open(io.BytesIO(source)).convert('RGBA')
        w,h=im.size
        left,right=segment([im.getpixel((x,0)) for x in range(1,w-1)])
        top,bottom=segment([im.getpixel((0,y)) for y in range(1,h-1)])
        crop=im.crop((1,1,w-1,h-1))
        file=ART/('home-android-'+name+'.png')
        crop.save(file,format='PNG')
        assert Image.open(file).convert('RGBA').tobytes()==crop.tobytes()
        sides=[top,right,bottom,left]
        # Android xxxhdpi density; CSS scales the fixed borders when needed.
        slices=' '.join(map(str,sides))
        widths=' '.join(f'{v/4:g}px' for v in sides)
        rules.append(f"  --android-home-{name}:url('./{file.name}') {slices} fill / {widths} / 0 stretch;")
        print(asset,im.size,sides,hashlib.sha256(file.read_bytes()).hexdigest())
(ART/'home-android-frames.css').write_text('/* Exact original Android home NinePatch interiors. */\n:root {\n'+'\n'.join(rules)+'\n}\n',encoding='utf-8')
