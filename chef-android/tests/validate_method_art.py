#!/usr/bin/env python3
from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parents[1]
registry=json.loads((root/"tests/method-art-manifest.json").read_text())
folder=root/"app/src/main/assets/art/methods"
missing=[]
for key,expected in registry.items():
    path=folder/(key+".webp")
    if not path.is_file():missing.append(path.name);continue
    assert hashlib.sha256(path.read_bytes()).hexdigest()==expected,key
if missing:raise SystemExit("Missing approved original-derived resources: "+", ".join(missing))
print("PASS all 12 approved method artwork SHA-256 values")
