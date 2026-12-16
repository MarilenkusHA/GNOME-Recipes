"""Import one GNOME CHEF mobile package into a review checkout (never pushes)."""
import argparse
import io
import json
import re
import stat
import subprocess
import sys
import warnings
import zipfile
from pathlib import Path, PurePosixPath
from PIL import Image
from ingredient_choices import validate_ingredient_choices

MAX_FILE = 16 * 1024 * 1024
MAX_TOTAL = 96 * 1024 * 1024
MAX_ENTRIES = 128
Image.MAX_IMAGE_PIXELS = 20_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)

def fail(message):
    raise ValueError(message)

def read_package(path):
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        if len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_TOTAL:
            fail("Archive exceeds limits")
        out = {}
        for info in infos:
            raw = info.filename
            p = PurePosixPath(raw)
            if p.is_absolute() or "\\" in raw or any(x in (".", "..") for x in raw.split("/") if x) or not p.parts or re.match(r"^[A-Za-z]:", raw):
                fail("Unsafe ZIP path: " + raw)
            if stat.S_ISLNK(info.external_attr >> 16):
                fail("Symlinks are forbidden")
            if info.is_dir():
                continue
            if info.file_size > MAX_FILE or info.flag_bits & 1:
                fail("File too large or encrypted: " + raw)
            name = p.as_posix()
            if name in out:
                fail("Duplicate ZIP path: " + name)
            out[name] = archive.read(info)
        if not out:
            fail("Empty archive")
        # A single outer folder is harmless. No path is ever extracted blindly.
        if "import.json" not in out and not any(re.fullmatch(r"recipe-\d{3,}\.json", n) for n in out):
            roots = {n.split("/")[0] for n in out}
            if len(roots) == 1 and all("/" in n for n in out):
                out = {n.split("/", 1)[1]: b for n, b in out.items()}
        return out

def obj(data, name):
    v = json.loads(data.decode("utf-8-sig"))
    if not isinstance(v, dict):
        fail("Expected JSON object: " + name)
    return v

def expected_art(recipe):
    rid = recipe["id"]
    n = f"{rid:03d}"
    result = {f"recipes/photos/{n}.webp": "dish", f"recipes/ingredients/{n}.webp": "still"}
    if recipe.get("dishImage") != f"recipes/photos/{n}.webp" or recipe.get("ingredientImage") != f"recipes/ingredients/{n}.webp":
        fail("Noncanonical dish or ingredient image path")
    seen = set()
    for group in recipe["stepGroups"]:
        for step in group["steps"]:
            sid = step["id"]
            if not isinstance(sid, str) or not re.fullmatch(rf"{rid}-[0-9A-Za-z-]+", sid) or sid in seen:
                fail("Invalid or duplicate step ID")
            seen.add(sid)
            path = f"recipes/images/{n}/{sid}.webp"
            if step.get("image") != path:
                fail("Noncanonical step image: " + sid)
            result[path] = "step"
    return result

def validate_art(path, data, kind):
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        fail("Not WebP: " + path)
    with Image.open(io.BytesIO(data)) as im:
        if im.format != "WEBP" or getattr(im, "n_frames", 1) != 1:
            fail("Expected static WebP: " + path)
        im.load()
        w, h = im.size
        if kind == "step":
            if w < 1200 or h < 600 or w != h * 2:
                fail(f"Step must be native 2:1, at least 1200x600: {path} ({w}x{h})")
        elif kind == "dish":
            if w < 1000 or abs(w / h - 16 / 9) > .12:
                fail(f"Dish must be wide 16:9, width >=1000: {path} ({w}x{h})")
        else:
            if "A" not in im.getbands() or im.getchannel("A").getextrema()[0] != 0:
                fail("Missing transparent background: " + path)
            if kind == "icon" and (w != h or w < 600):
                fail("Product icon must be square >=600: " + path)
            if kind == "still" and not .8 <= w / h <= 1.25:
                fail("Ingredient still life must be approximately square: " + path)
        return f"{w}x{h}"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    args = parser.parse_args()
    root = args.root.resolve()
    files = read_package(args.archive)
    manifest = obj(files.pop("import.json"), "import.json") if "import.json" in files else {}
    records = [p for p in files if re.fullmatch(r"recipe-\d{3,}\.json", p)]
    if len(records) > 1:
        fail("Exactly one recipe per package")
    incoming = obj(files.pop(records[0]), records[0]) if records else None
    rid = manifest.get("recipeId", incoming.get("id") if incoming else None)
    if type(rid) is not int or rid < 1:
        fail("Positive integer recipeId required")
    n = f"{rid:03d}"
    if records and records[0] != f"recipe-{n}.json":
        fail("Recipe JSON filename does not match ID")
    mode = manifest.get("mode", "new")
    db = root / "data.json"
    original = db.read_text(encoding="utf-8")
    recipes = json.loads(original)
    previous = next((r for r in recipes if r["id"] == rid), None)
    if mode == "new":
        if incoming is None or incoming.get("id") != rid or previous or rid != max((r["id"] for r in recipes), default=0) + 1:
            fail("New recipe requires next unused ID and recipe JSON")
        recipe = incoming
    elif mode == "replace-artwork":
        if previous is None or (incoming is not None and incoming != previous):
            fail("Artwork repair must not change recipe metadata")
        recipe = previous
    else:
        fail("Unknown mode")
    validate_ingredient_choices(recipe, root=root)
    expected = expected_art(recipe)
    writes = {}
    report = []
    supplied = set()
    for path, data in files.items():
        if path in expected:
            kind = expected[path]
            supplied.add(path)
            if mode == "new" and (root / path).exists():
                fail("New recipe would overwrite artwork: " + path)
            dest = path
        elif re.fullmatch(r"product-icons/[a-z][a-z0-9_]{0,63}\.webp", path):
            kind = "icon"
            dest = f"import-review/{n}/{path}"
        elif path == f"recipe-{n}.md":
            if mode != "new":
                fail("Artwork repair must not contain recipe Markdown")
            data.decode("utf-8")
            dest = f"import-review/{n}/{path}"
            writes[dest] = data
            continue
        else:
            fail("Unexpected file: " + path)
        report.append(f"{dest}: {validate_art(path, data, kind)}")
        writes[dest] = data
    if mode == "new" and supplied != set(expected):
        fail("Missing artwork: " + ", ".join(sorted(set(expected) - supplied)))
    if not writes:
        fail("No files to import")
    # Validate all supplied paths and bytes before touching the checkout.
    for dest in writes:
        target = root / dest
        if not target.resolve().is_relative_to(root) or target.is_symlink():
            fail("Unsafe destination: " + dest)
        if dest.startswith("import-review/") and target.exists():
            fail("Review file already exists: " + dest)
    for dest, data in writes.items():
        target = root / dest
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    if mode == "new":
        end = original.rfind("]")
        if end < 0:
            fail("Invalid recipe array")
        before = original[:end].rstrip()
        comma = "," if recipes else ""
        addition = "\n" + "\n".join("  " + line for line in json.dumps(recipe, ensure_ascii=False, indent=2).splitlines()) + "\n"
        db.write_text(before + comma + addition + original[end:], encoding="utf-8")
        assert json.loads(db.read_text(encoding="utf-8"))[:-1] == recipes
    subprocess.run([sys.executable, str(root / "recipes/validate.py")], cwd=root, check=True)
    print(f"Recipe {rid}: {mode}; {len(writes)} files prepared for review")
    for line in report:
        print(line)
    print("Review required: visual fidelity, native resolution, ingredient icon coverage, client sync. No publication to main.")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Import rejected: {exc}")
