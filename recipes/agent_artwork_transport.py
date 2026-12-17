"""Convert original artwork to checked WebP and prepare lossless Git transport.
No network access, no secrets, no image generation and no catalog writes.
"""
import argparse
import base64
import hashlib
import json
import re
from pathlib import Path
from PIL import Image
from import_mobile import validate_art

CHUNK = 700000  # divisible by four; comfortably below the 1 MiB text-read limit
MAX_WEBP = 2 * 1024 * 1024

def prepare(source, kind, output, name):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", name):
        raise ValueError("Unsafe output name")
    output.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as im:
        if getattr(im, "n_frames", 1) != 1:
            raise ValueError("Expected a single original illustration")
        im.load()
        w, h = im.size
        if w * h > 20000000:
            raise ValueError("Image too large")
        if kind in ("still", "icon"):
            if "A" not in im.getbands() or im.getchannel("A").getextrema()[0] != 0:
                raise ValueError("Original must have real transparent background")
            im = im.convert("RGBA")
        else:
            im = im.convert("RGB")
        dest = output / (name+".webp")
        # No resizing, upscaling or automatic cropping.
        im.save(dest, "WEBP", quality=90, method=6, alpha_quality=100)
    data = dest.read_bytes()
    if len(data) > MAX_WEBP:
        raise ValueError("WebP exceeds editor limit; optimize without resizing")
    validate_art(dest.name, data, kind)
    text = base64.b64encode(data).decode("ascii")
    parts = []
    for i, start in enumerate(range(0, len(text), CHUNK), 1):
        content = text[start:start+CHUNK]
        chunk = output / (f"{name}-transfer-{i:02d}.txt")
        chunk.write_text(content, encoding="ascii")
        parts.append({"file": chunk.name, "length": len(content), "sha256": hashlib.sha256(content.encode("ascii")).hexdigest()})
    manifest = {"schema": 1, "kind": kind, "file": dest.name, "width": w, "height": h, "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "gitBlobSha": hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest(),
                "base64Length": len(text), "parts": parts}
    (output/(name+"-transport.json")).write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
    return manifest

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--kind", choices=("dish", "still", "step", "icon"), required=True)
    cli.add_argument("--out", type=Path, required=True)
    cli.add_argument("--name", required=True)
    args = cli.parse_args()
    print(json.dumps(prepare(args.source, args.kind, args.out, args.name), indent=2))
