#!/bin/sh
set -eu
cd /config
DEST=/config/www/neon-control
COMP=/config/custom_components/gnome_rice_timer
CFG=/config/configuration.yaml
test -f "$DEST/panel.js"
test ! -e "$COMP"
test ! -e "$DEST/rice-timer.js"
! grep -q '^gnome_rice_timer:' "$CFG"
test "$(grep -c 'module_url:.*neon-control/panel.js' "$CFG")" -eq 1
test "$(grep -c "^if(!customElements.get('neon-control-panel'))" "$DEST/panel.js")" -eq 1
grep -q 'class="card rice"' "$DEST/panel.js"
status=$(sed -n "s/.*rice:'\(sensor\.[a-z0-9_]*_normal2_status_p_2_1\)'.*/\1/p" "$DEST/panel.js")
printf '%s\n' "$status" | grep -Eq '^sensor\.[a-z0-9_]+_normal2_status_p_2_1$'
tmp=$(mktemp -d)
backup=$(mktemp -d /config/gnome-rice-backup-XXXXXX)
cp -p "$CFG" "$backup/configuration.yaml"
cp -p "$DEST/panel.js" "$backup/panel.js"
changed=0
success=0
cleanup() {
 rc=$?
 if [ "$changed" = 1 ] && [ "$success" = 0 ]; then
  cp -p "$backup/configuration.yaml" "$CFG"
  cp -p "$backup/panel.js" "$DEST/panel.js"
  rm -rf "$COMP"
  rm -f "$DEST/rice-timer.js"
  echo "ROLLBACK: $backup" >&2
 fi
 rm -rf "$tmp"
 exit "$rc"
}
trap cleanup EXIT
mkdir "$tmp/component"
cat > "$tmp/component/manifest.json" <<'MANIFEST'
{
  "domain": "gnome_rice_timer",
  "name": "GNOME Rice Timer",
  "version": "1.0.0",
  "documentation": "https://github.com/MarilenkusHA/GNOME-Recipes",
  "codeowners": [],
  "iot_class": "local_push",
  "requirements": []
}
MANIFEST
cat > "$tmp/component/__init__.py" <<'PYTHON'
"""Read-only learning timer for one Xiaomi rice cooker."""
import json
from datetime import datetime
from statistics import median
from time import time
from homeassistant.core import callback
from homeassistant.helpers.storage import Store
from homeassistant.helpers.event import async_track_state_change_event

DOMAIN = "gnome_rice_timer"
SENSOR = "sensor.gnome_rice_timer"
MODES = {"1": "Обычный рис", "2": "Быстрый рис", "3": "Каша"}

async def async_setup(hass, config):
    status = config[DOMAIN]["status_entity"]
    prefix = status.removeprefix("sensor.").removesuffix("_status_p_2_1")
    start = "notify." + prefix + "_start_cook_a_2_1"
    cancel = "button." + prefix + "_cancel_cooking_a_2_2"
    finish = "event." + prefix + "_cooking_finished_e_2_1"
    store = Store(hass, 1, DOMAIN)
    saved = await store.async_load() or {}
    samples = {k: [int(x) for x in saved.get("samples", {}).get(k, []) if isinstance(x, (int, float)) and 60 <= x <= 21600][-12:] for k in MODES}
    pending = None
    run = None
    last = saved.get("last")

    @callback
    def publish():
        actual = hass.states.get(status)
        state = actual.state if actual else "unknown"
        active = run if state == "Cooking" else None
        mode = active["mode"] if active else None
        values = samples.get(mode, [])
        estimate = int(median(values)) if values else None
        started = active["started"] if active else None
        hass.states.async_set(SENSOR, state, {
            "friendly_name": "GNOME — таймер рисоварки",
            "started_at": started,
            "estimated_end": started + estimate if started is not None and estimate else None,
            "mode": MODES.get(mode, "Не определён") if active else None,
            "samples": len(values),
            "last_completed": last,
            "sample_counts": {k: len(v) for k, v in samples.items()},
            "estimate_method": "median_completed_cycles",
            "icon": "mdi:rice",
        })

    @callback
    def service(event):
        nonlocal pending, run
        d = event.data
        sd = d.get("service_data", {})
        targets = sd.get("entity_id", [])
        if isinstance(targets, str):
            targets = [targets]
        if d.get("domain") == "button" and d.get("service") == "press" and cancel in targets:
            pending = None
            if run:
                run["aborted"] = True
            return
        if d.get("domain") != "notify" or d.get("service") != "send_message" or start not in targets:
            return
        current = hass.states.get(status)
        if not current or current.state != "Idle":
            return
        try:
            args = json.loads(sd.get("message", ""))
            mode = str(args[0]) if isinstance(args, list) and len(args) == 1 else None
        except (ValueError, TypeError, IndexError):
            return
        pending = {"mode": mode if mode in MODES else None, "at": time()}

    @callback
    def state_change(event):
        nonlocal pending, run
        old, new = event.data.get("old_state"), event.data.get("new_state")
        state = new.state if new else "unknown"
        prev = old.state if old else "unknown"
        if state == "Cooking" and prev != "Cooking":
            # Never mistake a reconnect or a Core restart for a confirmed start.
            if prev in ("Idle", "Delay", "Keep Warm"):
                mode = pending["mode"] if pending and 0 <= time() - pending["at"] <= 120 else None
                run = {"mode": mode, "started": new.last_changed.timestamp(), "aborted": False, "ended": None}
            else:
                run = None
            pending = None
        elif state in ("unknown", "unavailable"):
            pending = None
            run = None
        elif prev == "Cooking" and state != "Cooking" and run:
            run["ended"] = new.last_changed.timestamp() if new else time()
        publish()

    @callback
    def completed(event):
        nonlocal run, last
        new, old = event.data.get("new_state"), event.data.get("old_state")
        if not new or new.state in ("unknown", "unavailable") or (old and old.state == new.state):
            return
        if new.attributes.get("event_type") != "Cooking Finished" or not run:
            return
        try:
            end = datetime.fromisoformat(new.state.replace("Z", "+00:00")).timestamp()
        except (ValueError, TypeError):
            return
        if abs(time() - end) > 120 or end <= run["started"]:
            return
        if run["ended"] is not None and abs(end - run["ended"]) > 60:
            return
        duration = round(end - run["started"])
        mode = run["mode"]
        if not run["aborted"] and 60 <= duration <= 21600:
            last = {"duration_seconds": duration, "mode": MODES.get(mode, "Не определён"), "finished_at": end}
            if mode in MODES:
                samples[mode] = (samples[mode] + [duration])[-12:]
            store.async_delay_save(lambda: {"samples": {k: list(v) for k,v in samples.items()}, "last": last}, 1)
        run = None
        publish()

    hass.bus.async_listen("call_service", service)
    async_track_state_change_event(hass, [status], state_change)
    async_track_state_change_event(hass, [finish], completed)
    publish()
    return True

PYTHON
cat > "$tmp/rice-timer.js" <<'JS'
const SENSOR='sensor.gnome_rice_timer';
const clock=n=>{n=Math.max(0,Math.floor(n));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
export function installRiceTimer(proto){
 const {build,update,clock:baseClock}=proto;
 function render(p){
  const node=p.shadowRoot?.querySelector('.gn-rice-timer');if(!node)return;
  const s=p.hass?.states?.[SENSOR],a=s?.attributes||{},active=s?.state==='Cooking'&&p.hass?.connected!==false;
  node.hidden=!active;
  if(!active)return;
  const now=Date.now()/1000;
  let label='Таймер',value='—',detail='Начало не зафиксировано';
  if(typeof a.started_at==='number'&&Number.isFinite(a.started_at)&&a.started_at<=now){
   const elapsed=now-a.started_at;
   label='Прошло';value=clock(elapsed);detail='Нет статистики режима';
   if(typeof a.estimated_end==='number'&&Number.isFinite(a.estimated_end)){
    if(a.estimated_end>now){label='Осталось ≈';value=clock(Math.ceil(a.estimated_end-now));detail='По '+a.samples+' циклам';}
    else{detail='Дольше расчётного времени';}
   }else if(a.mode==='Не определён'){detail='Режим не определён';}
  }
  node.querySelector('small').textContent=label;
  node.querySelector('strong').textContent=value;
  node.querySelector('span').textContent=detail;
 }
 proto.build=function(...args){
  const r=build.apply(this,args);
  const art=this.shadowRoot?.querySelector('.card.rice [data-art="rice"]');
  if(art&&!art.querySelector('.gn-rice-timer')){
   const style=document.createElement('style');style.textContent='.card.rice .gn-rice-timer{position:absolute;z-index:8;bottom:0;left:2px;right:2px;padding:5px 3px;text-align:center;background:linear-gradient(145deg,#071826eF,#111d30f5);border:1px solid #53eaff;border-radius:9px;box-shadow:0 0 7px #36cfe999;color:#e6fbff;pointer-events:none;line-height:1.15}.card.rice .gn-rice-timer[hidden]{display:none!important}.gn-rice-timer small,.gn-rice-timer span{display:block;font-size:12px}.gn-rice-timer strong{display:block;font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;color:#65faff;text-shadow:0 0 8px #15b9f1}.gn-rice-timer span{font-size:10px;color:#c5dbea}';
   this.shadowRoot.append(style);
   const node=document.createElement('div');node.className='gn-rice-timer';node.hidden=true;node.innerHTML='<small>Таймер</small><strong>—</strong><span></span>';art.append(node);
  }
  render(this);return r;
 };
 proto.update=function(...args){const r=update.apply(this,args);render(this);return r};
 proto.clock=function(...args){const r=baseClock.apply(this,args);render(this);return r};
}

JS
if command -v python3 >/dev/null 2>&1; then python3 -m py_compile "$tmp/component/__init__.py"; rm -rf "$tmp/component/__pycache__"; fi
awk 'NR==1 {print "import {installRiceTimer} from \"./rice-timer.js?v=1.0.0\";"} /^if\(!customElements.get\(/ {print "installRiceTimer(NeonControlPanel.prototype);"} {print}' "$DEST/panel.js" > "$tmp/panel.js"
test "$(grep -c 'installRiceTimer(NeonControlPanel.prototype);' "$tmp/panel.js")" -eq 1
sed '/module_url:.*neon-control\/panel.js/ s/$/-rice.1/' "$CFG" > "$tmp/configuration.yaml"
printf '\n# GNOME rice cooker read-only timer\ngnome_rice_timer:\n  status_entity: %s\n' "$status" >> "$tmp/configuration.yaml"
changed=1
mkdir -p /config/custom_components
mv "$tmp/component" "$COMP"
mv "$tmp/rice-timer.js" "$DEST/rice-timer.js"
cat "$tmp/panel.js" > "$DEST/panel.js"
cat "$tmp/configuration.yaml" > "$CFG"
ha core check
success=1
echo "GNOME RICE TIMER v1.0 installed; backups: $backup"
echo "Restart HA after the current cooking cycle has finished."
