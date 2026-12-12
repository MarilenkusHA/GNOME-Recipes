"""Read-only helpers for recipe standard V1.0."""
from __future__ import annotations
import argparse, json, hashlib, re, sys, math
from pathlib import Path, PurePosixPath
from dataclasses import dataclass, asdict

ROOT = Path(__file__).resolve().parents[2]
STANDARD = ROOT / "docs/recipe-standard"
REGISTRY = STANDARD / "registry"

def unique_object(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError(f"Повторный ключ JSON: {key}")
        out[key] = value
    return out

def invalid_constant(value):
    raise ValueError(f"Недопустимое число JSON: {value}")

def loads(data):
    return json.loads(data, object_pairs_hook=unique_object, parse_constant=invalid_constant)

def load(path):
    return loads(Path(path).read_text(encoding="utf-8-sig"))

def digest(data):
    return hashlib.sha256(data).hexdigest()

def norm(text):
    return " ".join(text.casefold().replace("ё", "е").split())

def safe_path(name):
    if not isinstance(name, str) or not name or "\\" in name or "\x00" in name:
        return False
    if not re.fullmatch(r"[A-Za-z0-9._/-]+", name):
        return False
    return not name.startswith("/") and all(p not in ("", ".", "..") for p in name.split("/"))

def read_relative(root, name):
    if not safe_path(name):
        raise ValueError("Небезопасный путь")
    root = Path(root).resolve()
    p = root.joinpath(*PurePosixPath(name).parts)
    if not p.resolve().is_relative_to(root) or any(x.is_symlink() for x in [p, *p.parents] if x != root and x.is_relative_to(root)):
        raise ValueError("Ссылка за пределы каталога или symlink")
    return p.read_bytes()

def dump(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)+"\n", encoding="utf-8")

@dataclass
class Issue:
    level: str
    code: str
    recipeId: int | None
    path: str
    objectId: str | None
    message: str
    recommendation: str

class Report:
    def __init__(self, mode):
        self.mode = mode
        self.issues = []
        self.details = {}
    def add(self, level, code, rid, path, message, recommendation, object_id=None):
        self.issues.append(Issue(level, code, rid, path, object_id, message, recommendation))
    @property
    def ok(self):
        return not any(x.level=="ERROR" for x in self.issues)
    def extend(self, other):
        self.issues.extend(other.issues)
    def data(self):
        return {"mode":self.mode, "ok":self.ok, "counts":{k:sum(x.level==k for x in self.issues) for k in ("ERROR","WARNING","INFO","MISSING")}, "issues":[asdict(x) for x in self.issues], "details":self.details}
    def finish(self, output=None):
        for x in self.issues:
            print(f"{x.level} {x.code} recipe={x.recipeId} {x.path} {x.objectId or ''}: {x.message} — {x.recommendation}")
        print(json.dumps({"mode":self.mode,"ok":self.ok,"counts":self.data()["counts"]},ensure_ascii=False))
        if output:
            dump(output,self.data())
        return 0 if self.ok else 1

def add_roots(parser):
    parser.add_argument("--canonical-root", type=Path, default=ROOT, help="Checkout main с каноническими ресурсами")
    parser.add_argument("--feature-root", type=Path, default=ROOT, help="Checkout feature с Android ZIP")
    parser.add_argument("--registry", type=Path, default=REGISTRY)
    parser.add_argument("--json-report", type=Path)
