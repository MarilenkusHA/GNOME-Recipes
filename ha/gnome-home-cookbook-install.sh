#!/bin/sh
# GNOME HOME cookbook live bridge — install once on Home Assistant.
# Existing GNOME HOME launcher remains unchanged.
set -eu

DIR="/config/www/neon-control/cookbook"
TARGET="$DIR/index.html"
BACKUP="$DIR/index-local-backup.html"

if [ ! -f "$TARGET" ]; then
  echo "ERROR: Existing GNOME HOME cookbook not found: $TARGET" >&2
  exit 1
fi

if ! grep -q 'GNOME_HA_LIVE_BRIDGE_V1' "$TARGET"; then
  if [ -e "$BACKUP" ]; then
    echo "ERROR: backup already exists; refusing to overwrite: $BACKUP" >&2
    exit 1
  fi
  cp -p "$TARGET" "$BACKUP"
  echo "Original cookbook backed up to $BACKUP"
fi

TMP="$DIR/.index-bridge-$$.html"
trap 'rm -f "$TMP"' EXIT HUP INT TERM
cat > "$TMP" <<'HTML'
<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#050916">
<title>Кулинарная книга Гнома — GNOME HOME</title>
<!-- GNOME_HA_LIVE_BRIDGE_V1 -->
<style>
*{box-sizing:border-box}
html,body{height:100%;width:100%;margin:0;background:#050916;color:#fff;font-family:system-ui,sans-serif}
#book{width:100%;height:100%;height:100dvh;border:0;display:block;background:#050916}
#fallback{display:none;position:absolute;inset:0;align-items:center;justify-content:center;flex-direction:column;gap:12px;padding:24px;text-align:center;background:#050916}
#fallback a{color:#8ce4ff;border:1px solid #8ce4ff;border-radius:12px;padding:12px 18px;text-decoration:none}
</style>
</head>
<body>
<iframe id="book" title="Кулинарная книга Гнома" src="https://marilenkusha.github.io/GNOME-Recipes/" allow="fullscreen"></iframe>
<div id="fallback">
  <p>Интернет недоступен. Можно открыть сохранённую локальную версию книги.</p>
  <a href="./index-local-backup.html">Открыть локальную книгу</a>
</div>
<script>
(function(){
  var online=navigator.onLine!==false;
  var frame=document.getElementById('book'),fallback=document.getElementById('fallback');
  function offline(){frame.style.display='none';fallback.style.display='flex'}
  if(!online)offline();
  window.addEventListener('offline',offline);
  window.addEventListener('online',function(){frame.style.display='block';fallback.style.display='none';frame.src='https://marilenkusha.github.io/GNOME-Recipes/'});
})();
</script>
</body>
</html>
HTML
chmod 644 "$TMP"
mv -f "$TMP" "$TARGET"
trap - EXIT HUP INT TERM
echo "Live GNOME cookbook installed. No Home Assistant restart required."
echo "Test: /local/neon-control/cookbook/index.html"
echo "Rollback: cp '$BACKUP' '$TARGET'"
