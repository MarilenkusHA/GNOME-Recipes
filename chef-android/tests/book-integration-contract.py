"""Verify the Android wiring that cannot run without an Android runtime."""
from pathlib import Path

src = Path(__file__).resolve().parents[1] / "app/src/main/java/home/gnome/chef"
activity = (src / "MainActivity.java").read_text()
sync = (src / "RecipeSync.java").read_text()
manifest = (src.parents[3] / "AndroidManifest.xml").read_text()
assert 'android.permission.ACCESS_NETWORK_STATE' in manifest
assert 'BOOK_CHECK_INTERVAL_MS=30_000L' in activity
assert activity.count('registerDefaultNetworkCallback(') == 1
assert activity.count('unregisterNetworkCallback(') == 1
assert 'bookNetworkCallback==this' in activity
assert 'BOOK_POLLER.claim(releaseBookResources)' in activity
assert 'BOOK_POLLER.release(releaseBookResources)' in activity
assert activity.count('stopBookPolling();') == 2  # pause and destroy
assert 'catalogPageRemember();catalogPageRefresh(true);' in activity
assert 'foreground&&hasWindowFocus()&&!(getCurrentFocus() instanceof EditText)&&bookRefreshScreen()' in activity
assert 'screen.equals("home")||screen.equals("catalog")||screen.equals("categories")' in activity
assert 'if(!refreshFlight.join(callback))return;' in sync
assert sync.index('stale or divergent manifest') < sync.index('JSONArray recipes=RecipeCatalogNormalize.normalize')
assert sync.index('image hash/format') < sync.index('file.finishWrite(stream);', sync.index('AtomicFile file=state(c);')) < sync.index('current=next;')
assert 'lastBellTap=now;timers.acknowledge(e.key);' in activity
print("Book integration Android wiring: PASS (static, not on-device)")
