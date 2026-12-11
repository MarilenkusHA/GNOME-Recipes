#!/bin/sh
set -eu
DIR=/config/www/neon-control
P="$DIR/panel.js"
M="$DIR/cookbook-entry.js"
BASE=https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/feature/gnome-chef-ha
test -s "$DIR/chef-ha-preview/chef-ha/index.html"
test -f "$P"
test -f "$M"
if grep -Fq 'installCookbookPanel(NeonControlPanel.prototype);' "$P"; then echo 'Already registered'; exit 0; fi
test "$(grep -Fc 'installRobotsPanel(NeonControlPanel.prototype);' "$P")" = 1
test "$(grep -Fc 'export function installCookbookPanel(proto) {}' "$M")" = 1
STAMP=$(date +%Y%m%d-%H%M%S)
TMP="$P.tmp.$$"
MOD="$M.tmp.$$"
trap 'rm -f "$TMP" "$MOD"' EXIT HUP INT TERM
wget -q -O "$MOD" "$BASE/ha/cookbook-entry-ha.js"
grep -Fq 'export function installCookbookPanel(proto)' "$MOD"
{ printf '%s\n' 'import {installCookbookPanel} from "./cookbook-entry.js?v=chef-ha-1";'; sed '/^installRobotsPanel(NeonControlPanel.prototype);$/a installCookbookPanel(NeonControlPanel.prototype);' "$P"; } > "$TMP"
grep -Fq 'installCookbookPanel(NeonControlPanel.prototype);' "$TMP"
cp -p "$P" "$P.before-chef-$STAMP"
cp -p "$M" "$M.before-chef-$STAMP"
chmod 644 "$TMP" "$MOD"
mv "$MOD" "$M"
mv "$TMP" "$P"
echo "GNOME CHEF registered. Reload GNOME HOME."
echo "Backups: $P.before-chef-$STAMP and $M.before-chef-$STAMP"
