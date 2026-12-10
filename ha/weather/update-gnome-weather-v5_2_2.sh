#!/bin/sh
set -eu
cd /config
DEST=/config/www/neon-control
CFG=/config/configuration.yaml
COMP=/config/custom_components/gnome_moon
test -f "$DEST/weather-page.js"
test -f "$DEST/panel.js"
test ! -e "$COMP"
! grep -q '^gnome_moon:' "$CFG"
test "$(grep -c 'module_url:.*neon-control/panel.js' "$CFG")" -eq 1
for cmd in awk sed sha256sum mktemp; do
  command -v "$cmd" >/dev/null || { echo "ERROR: missing $cmd" >&2; exit 1; }
done
printf '%s  %s\n' '1278ccb230c1c94fe998afedf8badd4f4bbaa641371c3597a1c1193b74e71444' "$DEST/weather-page.js" | sha256sum -c - || { echo 'ERROR: source is not expected v5.0; no files changed' >&2; exit 1; }
echo 'PASS: original v5.0 verified'
tmp=$(mktemp -d)
backup=$(mktemp -d /config/gnome-weather-v52-backup-XXXXXX)
cp -p "$CFG" "$backup/configuration.yaml"
cp -p "$DEST/panel.js" "$backup/panel.js"
cp -p "$DEST/weather-page.js" "$backup/weather-page.js"
changed=0
success=0
cleanup() {
 rc=$?
 if [ "$changed" = 1 ] && [ "$success" = 0 ]; then
  cp -p "$backup/configuration.yaml" "$CFG"
  cp -p "$backup/panel.js" "$DEST/panel.js"
  cp -p "$backup/weather-page.js" "$DEST/weather-page.js"
  rm -rf "$COMP"
  echo "ROLLBACK: $backup" >&2
 fi
 rm -rf "$tmp"
 exit "$rc"
}
trap cleanup EXIT
mkdir "$tmp/component"
cat > "$tmp/component/manifest.json" <<'MANIFEST'
{
  "domain": "gnome_moon",
  "name": "GNOME Moon Phase",
  "version": "1.0.0",
  "documentation": "https://github.com/MarilenkusHA/GNOME-Recipes",
  "codeowners": [],
  "iot_class": "cloud_polling",
  "requirements": []
}
MANIFEST
cat > "$tmp/component/__init__.py" <<'PYTHON'
"""GNOME WEATHER: daily lunar phase from MET Norway."""
import asyncio
import logging
import math
from datetime import timedelta
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util

DOMAIN = "gnome_moon"
ENTITY = "sensor.gnome_moon_phase"
_LOGGER = logging.getLogger(__name__)
PHASES = ("new_moon", "waxing_crescent", "first_quarter", "waxing_gibbous", "full_moon", "waning_gibbous", "last_quarter", "waning_crescent")

async def async_setup(hass, config):
    last_day = None
    lock = asyncio.Lock()

    async def refresh(now=None):
        nonlocal last_day
        async with lock:
            day = dt_util.now().date().isoformat()
            if last_day == day:
                return
            try:
                # The phase is global. Use a fixed reference meridian, not home coordinates.
                async with async_get_clientsession(hass).get(
                    "https://api.met.no/weatherapi/sunrise/3.0/moon",
                    params={"lat": "0", "lon": "0", "date": day, "offset": "+00:00"},
                    headers={"User-Agent": "GNOME-WEATHER/5.2.2 (https://github.com/MarilenkusHA/GNOME-Recipes)"},
                    timeout=20,
                ) as response:
                    response.raise_for_status()
                    payload = await response.json()
                phase_data = payload["properties"]["moonphase"]
                angle = float(phase_data["value"] if isinstance(phase_data, dict) else phase_data)
                if not math.isfinite(angle) or not 0 <= angle <= 360:
                    raise ValueError("Invalid lunar phase")
                phase = PHASES[int((angle + 22.5) // 45) % 8]
                hass.states.async_set(ENTITY, phase, {
                    "friendly_name": "GNOME Weather Moon Phase",
                    "source": "MET Norway — Sunrise 3.0",
                    "date": day,
                    "phase_angle": round(angle, 2),
                    "illumination_percent": round(50 * (1 - math.cos(math.radians(angle))), 1),
                    "icon": "mdi:moon-waning-crescent",
                })
                last_day = day
            except Exception as exc:
                _LOGGER.warning("Unable to refresh lunar phase: %s", exc)
                hass.states.async_set(ENTITY, "unavailable", {"friendly_name": "GNOME Weather Moon Phase", "source": "MET Norway"})

    hass.states.async_set(ENTITY, "unknown", {"friendly_name": "GNOME Weather Moon Phase"})
    async_track_time_interval(hass, refresh, timedelta(hours=1))
    hass.async_create_task(refresh())
    return True

PYTHON
cat > "$tmp/scale.css" <<'CSS'
/* GNOME WEATHER readability v5.2 */
.gn-weather .gw-reference{max-width:1320px}
.gn-weather .gw-brand small,.gn-weather .gw-status{font-size:clamp(14px,1.4cqw,19px)}
.gn-weather .gw-small-row{grid-template-columns:repeat(6,minmax(0,1fr))}
.gn-weather .gw-tile{aspect-ratio:auto;min-height:clamp(156px,17cqw,218px);padding:10px 5px;gap:6px;justify-content:center}
.gn-weather .gw-tile img{flex:none;width:100%!important;height:clamp(82px,10cqw,132px)!important;max-height:none!important;object-fit:contain}
.gn-weather .gw-tilelabel{font-size:clamp(14px,1.55cqw,21px);line-height:1.15;overflow-wrap:anywhere}
.gn-weather .gw-tileval{font-size:clamp(21px,2.4cqw,34px);line-height:1.13}
.gn-weather .gw-tileval.gw-moonval{font-size:clamp(15px,1.6cqw,22px);white-space:normal}
.gn-weather .gw-wstat label{font-size:clamp(13px,1.4cqw,19px)}
.gn-weather .gw-wstat b{font-size:clamp(18px,2.2cqw,30px)}
.gn-weather .gw-info-row{grid-template-columns:28fr 38fr 34fr;min-height:0;align-items:stretch}
.gn-weather .gw-info{min-height:216px;padding:12px;gap:10px;overflow:visible}
.gn-weather .gw-info h3{font-size:clamp(15px,1.65cqw,22px);white-space:normal;line-height:1.2;padding-bottom:8px}
.gn-weather .gw-timebody{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10px}
.gn-weather .gw-clocknum{font-size:clamp(36px,5.1cqw,65px);line-height:1}
.gn-weather .gw-date{font-size:clamp(15px,1.7cqw,22px);border:0;padding:0;line-height:1.25}
.gn-weather .gw-currentbody{display:grid;grid-template-columns:minmax(76px,34%) minmax(0,1fr);grid-template-rows:1fr auto;align-content:center;align-items:center;gap:6px 10px;font-size:clamp(15px,1.7cqw,23px);line-height:1.25}
.gn-weather .gw-currenticon{width:100%;height:104px;display:grid;place-items:center;align-self:center}
.gn-weather .gw-currenticon img{width:100%!important;height:104px!important;max-height:none!important;object-fit:contain}
.gn-weather .gw-sun{grid-column:1/-1;border-left:0;border-top:1px solid #48dcf86a;padding:6px 0 0;text-align:center;line-height:1.3;font-size:clamp(14px,1.35cqw,18px)}
.gn-weather .gw-forecast{flex:1;align-items:center;min-height:0}
.gn-weather .gw-day{display:grid;grid-template-rows:auto 104px auto;align-content:center;align-items:center;justify-items:center;gap:5px;font-size:clamp(15px,1.5cqw,21px);padding:0 4px;line-height:1.2}
.gn-weather .gw-day>div{display:grid;place-items:center;align-self:center;min-width:0}
.gn-weather .gw-day img{width:100%!important;height:104px!important;max-height:none!important;object-fit:contain}
.gn-weather .gw-day span:last-child{white-space:normal;font-size:clamp(15px,1.55cqw,22px)}
.gn-weather .gw-tabs button,.gn-weather .gw-ranges button{font-size:clamp(14px,1.5cqw,19px);padding:10px 4px}
.gn-weather .gw-legend,.gn-weather .gw-history{font-size:clamp(13px,1.35cqw,17px)}
@container(max-width:900px){.gn-weather .gw-small-row{grid-template-columns:repeat(3,minmax(0,1fr))}.gn-weather .gw-info-row{grid-template-columns:1fr 1fr}.gn-weather .gw-info:last-child{grid-column:1/-1}.gn-weather .gw-day img{max-width:130px!important}.gn-weather .gw-tempfoot{font-size:clamp(10px,1.35cqw,15px)}}
@container(max-width:670px){.gn-weather .gw-info-row{grid-template-columns:1fr}.gn-weather .gw-info:last-child{grid-column:auto}.gn-weather .gw-info{min-height:206px}.gn-weather .gw-tile{min-height:150px}.gn-weather .gw-tile img{height:82px!important}.gn-weather .gw-tilelabel{font-size:14px}.gn-weather .gw-tileval{font-size:20px}.gn-weather .gw-wstat label{font-size:13px}.gn-weather .gw-wstat b{font-size:18px}.gn-weather .gw-tabs{grid-template-columns:repeat(3,minmax(0,1fr))}.gn-weather .gw-tabs button{font-size:14px;white-space:normal}.gn-weather .gw-brand small,.gn-weather .gw-status{font-size:13px}}

/* Wind compass: preserve square geometry, separate needle and readout */
.gn-weather .gw-meter-row{grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}
.gn-weather .gw-wind{aspect-ratio:1602/800;min-height:270px;display:grid;grid-template-rows:auto minmax(0,1fr);padding:12px;gap:8px}
.gn-weather .gw-wind h3{margin:0;font-size:clamp(16px,1.9cqw,24px)}
.gn-weather .gw-wind .gw-meterbody{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);grid-template-rows:minmax(0,1fr);align-items:stretch;gap:10px;min-height:0}
.gn-weather .gw-wind .gw-dial-wrap{display:grid;place-items:center;container-type:size;height:100%;min-height:0;min-width:0}
.gn-weather .gw-wind .gw-dial-box{position:relative;width:min(100cqw,100cqh);height:auto;max-height:none;max-width:none;aspect-ratio:1}
.gn-weather .gw-wind .gw-dial-number{position:absolute;left:50%;right:auto;top:49%;width:auto;transform:translate(-50%,-50%);white-space:nowrap;line-height:1;font-size:clamp(17px,12cqw,36px);z-index:2}
.gn-weather .gw-wind .gw-windstats{display:grid;grid-template-rows:repeat(4,minmax(0,1fr));height:auto;align-self:stretch;gap:3px;min-width:0;min-height:0}
.gn-weather .gw-wind .gw-wstat{grid-template-columns:24px minmax(0,1fr);gap:7px;align-items:center;padding:3px 0}
.gn-weather .gw-wind .gw-wstat label{white-space:normal;line-height:1.15;font-size:clamp(13px,1.45cqw,19px)}
.gn-weather .gw-wind .gw-wstat b{line-height:1.15;font-size:clamp(18px,2.1cqw,29px)}
.gn-weather .gw-wind .gw-windmark{font-size:23px}
@container(max-width:900px){.gn-weather .gw-meter-row{grid-template-columns:1fr}.gn-weather .gw-wind{min-height:275px;max-height:none}.gn-weather .gw-wind .gw-wstat label{font-size:16px}.gn-weather .gw-wind .gw-wstat b{font-size:22px}}
@container(max-width:450px){.gn-weather .gw-wind{aspect-ratio:auto;min-height:0}.gn-weather .gw-wind .gw-meterbody{grid-template-columns:1fr;grid-template-rows:220px auto}.gn-weather .gw-wind .gw-windstats{grid-template-columns:1fr 1fr;grid-template-rows:repeat(2,minmax(60px,auto));gap:5px 10px}.gn-weather .gw-wind .gw-wstat{grid-template-columns:18px minmax(0,1fr);gap:4px}.gn-weather .gw-wind .gw-wstat label{font-size:13px}.gn-weather .gw-wind .gw-wstat b{font-size:20px}}
.gn-weather .gw-day>div{height:104px!important}
.gn-weather .gw-uvclass{font-size:clamp(13px,1.3cqw,17px)}

CSS
cat > "$tmp/patch.awk" <<'AWK'
function replace_once(line, old, new, key,    j) {
  j=index(line,old)
  if(j){count[key]++;return substr(line,1,j-1) new substr(line,j+length(old))}
  return line
}
{
  if ($0 ~ /^function makeMarkup\(\)/) {
    print "const readabilityCSS = " sprintf("%c",96)
    while ((getline cssline < cssfile)>0) print cssline
    close(cssfile)
    print sprintf("%c",96) ";"
    print "const gnWeatherVersion = '5.2.2';"
    count["css"]++
  }
  $0=replace_once($0,"style.textContent=css;","style.textContent=css+readabilityCSS;","style")
  $0=replace_once($0,"states['sensor.moon_phase']?.state||states['sensor.moon']?.state","states['sensor.gnome_moon_phase']?.state","moon")
  $0=replace_once($0,"<section class=\"gw-skin gw-instrument\"><h3>","<section class=\"gw-skin gw-instrument gw-wind\"><h3>","wind")
  $0=replace_once($0,"M372 90 L325 300 L372 266 L419 300 Z","M372 148 L340 220 L372 203 L404 220 Z","needle")
  $0=replace_once($0," 372 365)"," 372 372)","rotation")
  $0=replace_once($0,"Метеостанция UCTECH FT0310 · Задний двор","Метеостанция UCTECH FT0310 · Задний двор · v5.2.2","version")
  print
}
END {
  n=0
  for(k in count){if(count[k]!=1){print "ERROR: patch " k " count " count[k] > "/dev/stderr";exit 2};n++}
  if(n!=7){print "ERROR: not all patch anchors matched (" n "/7)" > "/dev/stderr";exit 2}
}
AWK
awk -v cssfile="$tmp/scale.css" -f "$tmp/patch.awk" "$DEST/weather-page.js" > "$tmp/weather-page.js"
sed "s|weather-page\.js?v=5\.0\.0|weather-page.js?v=5.2.2|" "$DEST/panel.js" > "$tmp/panel.js"
grep -qF 'weather-page.js?v=5.2.2' "$tmp/panel.js" || { echo 'ERROR: weather import not updated' >&2; exit 1; }
sed '/module_url:.*neon-control\/panel\.js/ s/[[:space:]]*$//; /module_url:.*neon-control\/panel\.js/ s/$/-weather522/' "$CFG" > "$tmp/configuration.yaml"
grep -q 'module_url:.*neon-control/panel.js.*-weather522$' "$tmp/configuration.yaml" || { echo 'ERROR: panel version not updated' >&2; exit 1; }
printf '\n# GNOME WEATHER online lunar phase\ngnome_moon: {}\n' >> "$tmp/configuration.yaml"
echo 'PASS: all seven patch anchors and cache versions verified'
if command -v node >/dev/null 2>&1; then node --check --input-type=module < "$tmp/weather-page.js"; fi
changed=1
mkdir -p /config/custom_components
mv "$tmp/component" "$COMP"
cat "$tmp/weather-page.js" > "$DEST/weather-page.js"
cat "$tmp/panel.js" > "$DEST/panel.js"
cat "$tmp/configuration.yaml" > "$CFG"
echo 'Checking Home Assistant configuration...'
ha core check
grep -qF 'const gnWeatherVersion' "$DEST/weather-page.js"
grep -qF 'weather-page.js?v=5.2.2' "$DEST/panel.js"
test -s "$COMP/__init__.py"
success=1
echo 'PASS: installed files verified'
echo "GNOME WEATHER v5.2.2 installed; backups: $backup"
echo "Restart HA to load the new lunar phase sensor."
