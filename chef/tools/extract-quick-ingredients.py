import hashlib,io,json,subprocess,zipfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
REF="cdbed538cb66f019d5c33182f9bc21dbad555e7e"
src="chef-android/chef-art-v1.zip"
member="art/kitchen/vegetable_basket.webp"
raw=zipfile.ZipFile(io.BytesIO(subprocess.check_output(["git","show",REF+":"+src],cwd=ROOT))).read(member)
im=Image.open(io.BytesIO(raw));im.load()
p=ROOT/"chef/art/quick-basket.webp";p.write_bytes(raw)
(ROOT/"docs/pwa/QUICK-INGREDIENTS-ASSETS.json").write_text(json.dumps([dict(sourceRef=REF,source=src+"!/"+member,webPath=str(p.relative_to(ROOT)),sha256=hashlib.sha256(raw).hexdigest(),size=list(im.size))],indent=2)+"\n")

bell_src="chef-android/app/src/main/res/raw/bell.mp3"
bell=subprocess.check_output(["git","show",REF+":"+bell_src],cwd=ROOT)
assert hashlib.sha256(bell).hexdigest()=="5ff55588ff470c06a6c46310f76abb44b945eedf99cb5e9fb0be120796463691"
bp=ROOT/"chef/art/quick-bell.mp3";bp.write_bytes(bell)
manifest=ROOT/"docs/pwa/QUICK-INGREDIENTS-ASSETS.json"
items=json.loads(manifest.read_text());items.append(dict(sourceRef=REF,source=bell_src,webPath=str(bp.relative_to(ROOT)),sha256=hashlib.sha256(bell).hexdigest(),bytes=len(bell)))
manifest.write_text(json.dumps(items,indent=2)+"\n")
