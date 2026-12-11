#!/bin/sh
set -eu
DIR=/config/www/neon-control
P="$DIR/panel.js"
M="$DIR/cookbook-entry.js"
BASE=https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/feature/gnome-chef-ha
test -s "$DIR/chef-ha-preview/chef-ha/index.html"
test -f "$P"
test -f "$M"
bump_version(){
 CFG=/config/configuration.yaml
 test "$(grep -c 'module_url:.*neon-control/panel\.js?v=' "$CFG")" = 1 || { echo "Cannot identify unique panel module_url"; return 1; }
 if grep 'module_url:.*neon-control/panel\.js?v=' "$CFG" | grep -q -- '-chef-ha1'; then
  echo "Panel module version already updated."
  return 0
 fi
 cp -p "$CFG" "$CFG.before-chef-$(date +%Y%m%d-%H%M%S)"
 sed -i '/module_url:.*neon-control\/panel\.js?v=/s/$/-chef-ha1/' "$CFG"
 echo "Panel module version updated. Run: ha core check && ha core restart"
}
if grep -Fq 'installCookbookPanel(NeonControlPanel.prototype);' "$P"; then echo 'Already registered'; bump_version; exit 0; fi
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
bump_version
echo "GNOME CHEF registered. Restart HA after configuration check, then reload GNOME HOME."
echo "Backups: $P.before-chef-$STAMP and $M.before-chef-$STAMP"
