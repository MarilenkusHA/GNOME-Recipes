#!/bin/sh
# GNOME HOME: refresh the SAME local cookbook from GitHub Pages.
# Do not install an iframe wrapper or change the GNOME HOME panel.
set -eu
TARGET="/config/www/neon-control/cookbook/index.html"
DIR="/config/www/neon-control/cookbook"
URL="https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/index.html"
BACKUP="$DIR/index-before-auto-sync.html"
BRIDGE_BACKUP="$DIR/index-local-backup.html"
TMP="$DIR/.cookbook-sync-$$.html"
trap 'rm -f "$TMP"' EXIT HUP INT TERM
mkdir -p "$DIR"
if [ -f "$TARGET" ] && grep -q 'GNOME_HA_LIVE_BRIDGE_V1' "$TARGET"; then
 if [ ! -f "$BRIDGE_BACKUP" ]; then echo "ERROR: bridge active, backup missing; refusing to overwrite" >&2; exit 1; fi
 echo "Restoring original embedded cookbook before sync"
 cp "$BRIDGE_BACKUP" "$TARGET"
fi
if [ ! -f "$TARGET" ]; then echo "ERROR: local cookbook not found" >&2; exit 1; fi
if ! grep -q 'gnomeCookbookRemote' "$TARGET"; then echo "ERROR: current book does not support TV remote; refusing to replace" >&2; exit 1; fi
if [ ! -f "$BACKUP" ]; then cp -p "$TARGET" "$BACKUP"; fi
# Cache bypass, avoid partial writes, guard against an error page masquerading as HTML.
if command -v curl >/dev/null 2>&1; then
 curl -fL --connect-timeout 12 --max-time 90 --retry 2 -H 'Cache-Control: no-cache' "$URL" -o "$TMP"
else
 wget -q -T 40 -O "$TMP" "$URL"
fi
BYTES=$(wc -c < "$TMP")
if [ "$BYTES" -lt 2000000 ] || [ "$BYTES" -gt 20000000 ]; then
 echo "ERROR: suspicious downloaded size: $BYTES bytes" >&2; exit 1
fi
for REQUIRED in '<!DOCTYPE html>' 'const DATA=' 'function renderContents' 'gnomeCookbookRemote' 'GNOME_SYNC_V2'; do
 if ! grep -q "$REQUIRED" "$TMP"; then echo "ERROR: downloaded book missing $REQUIRED" >&2; exit 1; fi
done
if cmp -s "$TMP" "$TARGET"; then echo "GNOME HOME cookbook already current"; exit 0; fi
chmod 644 "$TMP"
mv -f "$TMP" "$TARGET"
echo "GNOME HOME embedded cookbook updated successfully ($BYTES bytes)"
echo "Original version backup: $BACKUP"
