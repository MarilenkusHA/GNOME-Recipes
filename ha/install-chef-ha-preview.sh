#!/bin/sh
# Preview only. Never replace the active GNOME HOME cookbook.
set -eu
BASE=https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/feature/gnome-chef-ha
DEST=/config/www/neon-control/chef-ha-preview
TMP="$DEST.tmp.$$"
trap 'rm -rf "$TMP"' EXIT HUP INT TERM
mkdir -p "$TMP/chef-ha" "$TMP/recipes"
for f in index.html chef.js chef.css landscape.js cooking.js planning.js profile.js remote.js boot.js android-art.zip shopping_recipe_frames.webp; do
 wget -q -O "$TMP/chef-ha/$f" "$BASE/chef-ha/$f"
done
unzip -t "$TMP/chef-ha/android-art.zip" >/dev/null
unzip -q "$TMP/chef-ha/android-art.zip" -d "$TMP/chef-ha"
for f in catalog_header.webp paper_main.webp; do
 wget -q -O "$TMP/chef-ha/art/decor/$f" "$BASE/chef-ha/art/decor/$f"
done
wget -q -O "$TMP/data.json" "https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/data.json"
wget -q -O "$TMP/index.html" "https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/index.html"
# Existing canonical HTML contains embedded photos; individual recipe assets are
# fetched by the preview from the public canonical source.
test -f "$TMP/chef-ha/art/decor/cottage.webp"
test -f "$TMP/chef-ha/art/decor/catalog_header.webp"
if [ -e "$DEST" ]; then mv "$DEST" "$DEST.backup-$(date +%Y%m%d-%H%M%S)"; fi
mv "$TMP" "$DEST"
echo "Preview: /local/neon-control/chef-ha-preview/chef-ha/index.html"
