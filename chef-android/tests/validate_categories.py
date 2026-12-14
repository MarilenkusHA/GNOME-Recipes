#!/usr/bin/env python3
"""TZ12 scoped source and artwork checks; not a visual acceptance test."""
from pathlib import Path
import re
import sys
import subprocess
import zipfile

root = Path(__file__).resolve().parents[1]
src = root / "app/src/main/java/home/gnome/chef"
main = (src / "MainActivity.java").read_text(encoding="utf-8")
page = (src / "CategoriesPage.java").read_text(encoding="utf-8")
rules = (src / "CategoriesPageRules.java").read_text(encoding="utf-8")
keys = re.findall(r'(?:dish|tool|new Tile)\("([a-z_]+)"', rules)
assert len(keys) == len(set(keys)) == 16, keys
paths = ["art/categories/" + key + ".webp" for key in keys]
with zipfile.ZipFile(root / "chef-art-v1.zip") as archive:
    for path in paths:
        data = archive.read(path)
        assert data[:4] == b"RIFF" and data[8:12] == b"WEBP", path
if "--staged" in sys.argv:
    stage = root / "app/build/generated/chefArt/assets"
    for path in paths:
        assert (stage / path).is_file(), path
base = subprocess.check_output(["git", "show", "ac7056eea33876427376259e876c77915233ec0b:chef-android/app/src/main/java/home/gnome/chef/MainActivity.java"], cwd=root, text=True, encoding="utf-8")
def between(source, first, last):
    return source.split(first, 1)[1].split(last, 1)[0]
assert between(main, "private static final String[][] CATEGORY_TILES=", "private boolean matchesCategory") == between(base, "private static final String[][] CATEGORY_TILES=", "private boolean matchesCategory")
assert between(main, "private boolean matchesCategory(", "private final CategoriesPageRules.State") .strip() == between(base, "private boolean matchesCategory(", "private void showCategories()").strip()
nav_base = subprocess.check_output(["git","show","7c87708a6cbd55c54785b0ea6205d856e0f31290:chef-android/app/src/main/java/home/gnome/chef/MainActivity.java"],cwd=root,text=True)
assert between(main, "private View masterNavigation()", "private static final String[][] CATEGORY_TILES") == between(nav_base, "private View masterNavigation()", "private static final String[][] CATEGORY_TILES")
assert main.count("add(shell,masterNavigation(),0);") == 1
assert 'categoriesState.consumeReturn()' in main
assert 'categoriesState.snapshot()' in main and 'categoriesState.restore(' in main
assert 'catalogPageResetAdvanced();favoritesOnly=false;fastFilter=false;' in main
assert 'query=match.catalogQuery;categoryFilter=match.tile.category;navigate("catalog")' in main
assert 'new CategoriesPage(this,art,homeWidth()-2,categoriesState,catalogPageEntries' in main
assert 'ChefRelief.card(card,14)' in page
assert 'art.view("categories/"+match.tile.key' in page
assert 'ImageView.ScaleType.FIT_CENTER' in page
assert 'Ничего не нашли' in page and 'Очистить поиск' in page
assert 'Все разделы' not in page
print("TZ12: 16 source artwork paths and scoped integration PASS" + (" (staged verified)" if "--staged" in sys.argv else ""))
