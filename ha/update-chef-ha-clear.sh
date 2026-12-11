#!/bin/sh
set -eu
DIR=/config/www/neon-control
APP="$DIR/chef-ha-preview/chef-ha"
BASE=https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/feature/gnome-chef-ha
STAMP=$(date +%Y%m%d-%H%M%S)
CFG=/config/configuration.yaml
test -s "$APP/chef.css"
test -s "$DIR/cookbook-entry.js"
test "$(grep -c 'module_url:.*neon-control/panel\.js?v=' "$CFG")" = 1
grep -Fq 'cookbook-entry.js?v=chef-ha-2' "$DIR/panel.js" || { echo "Expected existing cookbook registration not found"; exit 1; }
TMP="$DIR/.chef-glass-$STAMP"
mkdir "$TMP"
trap 'rm -rf "$TMP"' EXIT HUP INT TERM
wget -q -O "$TMP/chef.css" "$BASE/chef-ha/chef.css"
wget -q -O "$TMP/index.html" "$BASE/chef-ha/index.html"
wget -q -O "$TMP/cookbook-entry.js" "$BASE/ha/cookbook-entry-ha.js"
grep -Fq 'Embedded GNOME HOME theme' "$TMP/chef.css"
grep -Fq 'ha-clear-2' "$TMP/index.html"
grep -Fq 'ha-clear-2' "$TMP/cookbook-entry.js"
sed 's/cookbook-entry.js?v=chef-ha-2/cookbook-entry.js?v=chef-ha-3/' "$DIR/panel.js" > "$TMP/panel.js"
for f in "$APP/chef.css" "$APP/index.html" "$DIR/cookbook-entry.js" "$DIR/panel.js" "$CFG"; do cp -p "$f" "$f.before-glass-$STAMP"; done
chmod 644 "$TMP/"*
mv "$TMP/chef.css" "$APP/chef.css"
mv "$TMP/index.html" "$APP/index.html"
mv "$TMP/cookbook-entry.js" "$DIR/cookbook-entry.js"
mv "$TMP/panel.js" "$DIR/panel.js"
sed -i '/module_url:.*neon-control\/panel\.js?v=/s/$/-chef-clear2/' "$CFG"
echo "GNOME CHEF transparent theme installed. Run ha core check && ha core restart."
