#!/usr/bin/env python3
"""Verify approved original characters, including exact bytes inside review APK."""
from pathlib import Path
import hashlib, json, zipfile, io, sys
from PIL import Image
root=Path(__file__).resolve().parents[1]
folder=root/"app/src/main/assets/art/cooking_characters"
manifest=json.loads((root/"tests/cooking-characters-manifest.json").read_text())
assert set(manifest)=={"tip","warning","waiting","success"}
with zipfile.ZipFile(Path(sys.argv[1]) if len(sys.argv)>1 else root/"app/build/outputs/apk/review/app-review.apk") as apk:
    for kind,entry in manifest.items():
        p=folder/entry["file"]
        assert p.is_file(),f"Missing approved original {kind}: {p}"
        data=p.read_bytes()
        assert hashlib.sha256(data).hexdigest()==entry["sha256"],f"Changed approved original: {kind}"
        im=Image.open(io.BytesIO(data))
        assert im.size==(1024,1536) and im.mode=="RGBA"
        assert im.getchannel("A").getextrema()[0]==0
        assert apk.read("assets/art/cooking_characters/"+entry["file"])==data
        print("PASS exact approved cooking character:",kind)
