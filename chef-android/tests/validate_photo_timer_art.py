#!/usr/bin/env python3
from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parents[1]
registry=json.loads((root/"tests/photo-timer-art-manifest.json").read_text())
folder=root/"app/src/main/assets/art/photo_timers"
missing=[]
for key,entry in registry.items():
    path=folder/key
    if not path.is_file():missing.append(key);continue
    data=path.read_bytes()
    assert data[:4]==b"RIFF" and data[8:12]==b"WEBP",key
    assert hashlib.sha256(data).hexdigest()==entry["sha256"],key
if missing:raise SystemExit("Missing approved photo timer art: "+", ".join(missing))
print("PASS five approved photo timer originals")
