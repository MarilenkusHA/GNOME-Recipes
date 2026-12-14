import hashlib, json, zipfile
from pathlib import Path
from collections import Counter

pack = Path(__file__).resolve().parents[1] / "chef-art-v1.zip"
if not pack.exists():
    print("Engineering build: artwork archive not uploaded")
    raise SystemExit(0)
with zipfile.ZipFile(pack) as z:
    assert z.testzip() is None
    names = z.namelist()
    assert all("art/categories/"+n+".webp" in names for n in ("oven","air_fryer","bread_maker","mixer","steamer","frying_pan")), "Cooking method art missing"
    assert len(names) == len(set(names))
    manifest = json.loads(z.read("art/manifest.json"))
    files = manifest["files"]
    assert manifest["version"] == 1 and manifest["count"] == len(files) == 92
    assert {x["path"] for x in files} | {"art/manifest.json"} == set(names)
    assert Counter(x["path"].split("/")[1] for x in files) == dict(characters=8, decor=10, kitchen=12, categories=16, functions=8, ingredients=36, launcher=2)
    for x in files:
        p = x["path"]
        assert p.startswith("art/") and p.endswith(".webp") and ".." not in p
        data = z.read(p)
        assert data[:4] == b"RIFF" and data[8:12] == b"WEBP"
        assert hashlib.sha256(data).hexdigest() == x["sha256"]
print("Artwork archive: 92 verified WebP files")
