#!/bin/sh
# Switch only the existing cookbook entry; leave GNOME HOME layout untouched.
set -eu
FILE=/config/www/neon-control/cookbook-entry.js
BACKUP="$FILE.before-chef-ha"
OLD=/local/neon-control/cookbook/index.html
NEW=/local/neon-control/chef-ha-preview/chef-ha/index.html
test -s /config/www/neon-control/chef-ha-preview/chef-ha/index.html
test -f "$FILE"
if grep -Fq "$NEW" "$FILE"; then
 echo "GNOME CHEF already connected"
 exit 0
fi
grep -Fq "$OLD" "$FILE" || { echo "Existing cookbook URL not found; no changes made"; exit 1; }
test ! -e "$BACKUP" || { echo "Backup exists; no changes made"; exit 1; }
TMP="$FILE.tmp.$$"
trap 'rm -f "$TMP"' EXIT HUP INT TERM
sed "s|$OLD|$NEW|g" "$FILE" > "$TMP"
grep -Fq "$NEW" "$TMP"
cp -p "$FILE" "$BACKUP"
chmod 644 "$TMP"
mv "$TMP" "$FILE"
echo "GNOME CHEF connected to existing GNOME HOME cookbook entry."
echo "Reload GNOME HOME (Ctrl+F5), then open the cookbook."
echo "Rollback: cp '$BACKUP' '$FILE'"
