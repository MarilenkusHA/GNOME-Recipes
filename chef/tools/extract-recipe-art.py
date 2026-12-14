#!/usr/bin/env python3
"""Read the exact reviewed Android ingredient registry; no generated substitute art."""
import hashlib,io,json,re,subprocess,zipfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
REF="cdbed538cb66f019d5c33182f9bc21dbad555e7e"
ARCHIVE="chef-android/chef-art-v1.zip"
def get(ref,path):return subprocess.check_output(["git","show",ref+":"+path],cwd=ROOT)
z=zipfile.ZipFile(io.BytesIO(get(REF,ARCHIVE)))
registry=get(REF,"chef-android/app/src/main/java/home/gnome/chef/RecipePageIcons.java").decode()
paths=sorted(set(re.findall(r'PATHS\.put\("[^"]+","([^"]+)"\)',registry)))
rows=[]
for path in paths:
    member="art/"+path+".webp"
    if path.startswith("product_icons/"):
        source="recipes/product-icons/"+path.split("/")[1]+".webp"
        raw=get("1444a9224d14ab873f63f9f77f8d2c36d691f7f9",source)
        source_ref="1444a9224d14ab873f63f9f77f8d2c36d691f7f9"
    else:
        source=ARCHIVE+"!/"+member
        raw=z.read(member)
        source_ref=REF
    im=Image.open(io.BytesIO(raw));im.load()
    dest=ROOT/"chef/art"/("recipe-product-"+path.replace("/","-")+".webp")
    dest.write_bytes(raw)
    assert dest.read_bytes()==raw
    rows.append(dict(sourceRef=source_ref,source=source,webPath=str(dest.relative_to(ROOT)),sha256=hashlib.sha256(raw).hexdigest(),size=list(im.size)))
(ROOT/"docs/pwa/RECIPE-ANDROID-ASSETS.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("Exact ingredient artwork:",len(rows))
