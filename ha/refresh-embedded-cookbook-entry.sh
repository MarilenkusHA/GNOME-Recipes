#!/bin/sh
# Make GNOME HOME reopen the refreshed local cookbook without an extra iframe.
set -eu
FILE=/config/www/neon-control/cookbook-entry.js
BACKUP=/config/www/neon-control/cookbook-entry.before-refresh.js
OLD="else focusBook();"
NEW="else frame.src='/local/neon-control/cookbook/index.html?v='+Date.now();"
[ -f "$FILE" ] || { echo "ERROR: cookbook entry module not found" >&2; exit 1; }
if grep -Fq "$NEW" "$FILE"; then
  echo "GNOME HOME cookbook reload patch already installed"
  exit 0
fi
COUNT=$(grep -Fo "$OLD" "$FILE" | wc -l | tr -d ' ')
[ "$COUNT" = "1" ] || { echo "ERROR: expected one precise hook, found $COUNT; no changes" >&2; exit 1; }
if [ -e "$BACKUP" ]; then
  echo "ERROR: existing backup found; refusing to overwrite $BACKUP" >&2
  exit 1
fi
cp -p "$FILE" "$BACKUP"
TMP="$FILE.tmp.$$"
trap 'rm -f "$TMP"' EXIT HUP INT TERM
sed "s|else focusBook();|else frame.src='/local/neon-control/cookbook/index.html?v='+Date.now();|" "$FILE" > "$TMP"
grep -Fq "$NEW" "$TMP" || { echo "ERROR: patch not applied" >&2; exit 1; }
chmod --reference="$FILE" "$TMP" 2>/dev/null || chmod 644 "$TMP"
mv "$TMP" "$FILE"
trap - EXIT HUP INT TERM
echo "GNOME HOME cookbook now refreshes its local iframe every time it opens."
echo "Open GNOME HOME again; reload the dashboard once to load the updated module."
echo "Rollback: cp '$BACKUP' '$FILE'"
