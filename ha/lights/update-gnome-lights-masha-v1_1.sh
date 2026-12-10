#!/bin/sh
set -eu
D=/config/www/neon-control
F=/config/configuration.yaml
A="$D/assets/v5"
stop(){ echo "ERROR: $*" >&2; exit 1; }
test -f "$D/panel.js" || stop 'panel.js missing'
test -f "$F" || stop 'configuration.yaml missing'
test "$(grep -c 'module_url:.*neon-control/panel.js' "$F")" -eq 1 || stop 'Panel registration differs'
test -s "$A/scene-5-off.webp" && test -s "$A/scene-5-on.webp" || stop 'Reference artwork missing'
test ! -e "$A/scene-9-off.webp" && test ! -e "$A/scene-9-on.webp" || stop 'Scene 9 already exists'
! grep -q 'gnome-lights-masha-v1.1' "$D/panel.js" || stop 'Already installed'
W=$(mktemp -d)
B=$(mktemp -d /config/gnome-lights-masha-backup-XXXXXX)
cp -p "$D/panel.js" "$B/panel.js"
cp -p "$F" "$B/configuration.yaml"
changed=0
success=0
cleanup(){
 rc=$?
 if [ "$changed" = 1 ] && [ "$success" = 0 ]; then
  cp -p "$B/panel.js" "$D/panel.js"
  cp -p "$B/configuration.yaml" "$F"
  rm -f "$A/scene-9-off.webp" "$A/scene-9-on.webp"
  echo "ROLLBACK: $B" >&2
 fi
 rm -rf "$W"
 exit "$rc"
}
trap cleanup EXIT
cat > "$W/patch.awk" <<'AWK'
function rep(s,a,b,k,   p){p=index(s,a); if(!p)return s; hits[k]++; return substr(s,1,p-1) b substr(s,p+length(a))}
{
 if(/^const E=/){
  $0=rep($0,"'light.vannaia_svet'","'light.smart_bulb_2'","bathroom")
  p=index($0,"lights:[")
  if(p){
   begin=p+length("lights:[")
   q=index(substr($0,begin),"]")
   if(q){
    items=substr($0,begin,q-1)
    n=split(items,ids,",")
    if(n==9 && index(items,"'light.smart_bulb_2'") && !index(items,"'light.smart_bulb'")){
     $0=substr($0,1,begin+q-2) ",'light.smart_bulb'" substr($0,begin+q-1)
     hits["entity"]++
    }else{
     print "ERROR: expected 9 original light entities, found " n > "/dev/stderr"
    }
   }
  }
 }
 if(/^const L=/){
  $0=rep($0,"'orb']];","'orb'],['Комната Маши','ceiling']];","name")
 }
 if(/lightCard\(\[name,kind\],i\)\{return/){
  $0=rep($0,"[1].includes(i)?'featured':''","''","width")
 }
 $0=rep($0,"[1,0,4,2,7,3,6,5,8].map(i=>this.lightCard(L[i],i))","[1,9,0,4,2,7,3,6,5,8].map(i=>this.lightCard(L[i],i))","order")
 print
}
END{
 if(hits["bathroom"]!=1 || hits["entity"]!=1 || hits["name"]!=1 || hits["width"]!=1 || hits["order"]!=1){
  print "ERROR: unexpected source anchors; no files changed" > "/dev/stderr"
  for(k in hits) print k ": " hits[k] > "/dev/stderr"
  exit 1
 }
 print "// gnome-lights-masha-v1.1"
}
AWK
awk -f "$W/patch.awk" "$D/panel.js" > "$W/panel.js"
grep -qF "'light.smart_bulb_2'" "$W/panel.js" || stop 'Bathroom binding missing'
grep -qF "'light.smart_bulb'" "$W/panel.js" || stop 'Masha binding missing'
grep -qF '[1,9,0,4,2,7,3,6,5,8]' "$W/panel.js" || stop 'Card order missing'
awk '/module_url:.*neon-control\/panel\.js/{sub(/[[:space:]]*$/,"-lights-masha11")} {print}' "$F" > "$W/configuration.yaml"
grep -q 'module_url:.*neon-control/panel.js.*-lights-masha11$' "$W/configuration.yaml" || stop 'Cache version missing'
if command -v node >/dev/null 2>&1; then
 node --input-type=module --check < "$W/panel.js"
 echo 'JS SYNTAX: PASS'
fi
echo 'PATCH ANCHORS: PASS (5/5)'
changed=1
cp -p "$A/scene-5-off.webp" "$A/scene-9-off.webp"
cp -p "$A/scene-5-on.webp" "$A/scene-9-on.webp"
cat "$W/panel.js" > "$D/panel.js"
cat "$W/configuration.yaml" > "$F"
ha core check
grep -qF 'gnome-lights-masha-v1.1' "$D/panel.js" || stop 'Installed marker missing'
success=1
echo 'GNOME LIGHTS MASHA v1.1: PASS'
echo "BACKUP: $B"
echo 'Run ha core restart, then Ctrl+F5.'
