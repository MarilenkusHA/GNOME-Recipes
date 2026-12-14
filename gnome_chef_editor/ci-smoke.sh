#!/usr/bin/env bash
set -euo pipefail
# Build source pin is checked independently of the Dockerfile and runtime clone.
expected_source="d31c959eaa81063a053f2310abcf63df2c950347"
actual_source=$(docker run --rm --entrypoint git red01-ha:ci -c safe.directory=/opt/red01/source -C /opt/red01/source rev-parse HEAD)
test "$actual_source" = "$expected_source"
for rel in online-editor/server.mjs online-editor/ha-ingress.mjs online-editor/choice-validator.mjs online-editor/choice-contract.test.mjs online-editor/fixtures/choice-v1/examples.json online-editor/fixtures/choice-v1/schema.json online-editor/fixtures/choice-v1/boundaries.json; do
  actual=$(docker run --rm --entrypoint sha256sum red01-ha:ci "/opt/red01/source/$rel" | cut -d" " -f1)
  expected=$(git show "$expected_source:$rel" | sha256sum | cut -d" " -f1)
  test "$actual" = "$expected"
done
echo "PASS: exact source SHA and server/fixture byte checks: $actual_source"
tmp=$(mktemp -d)
net="red01-ci-$RANDOM"
app="red01-app-$RANDOM"
peer="red01-supervisor-$RANDOM"
outsider="red01-other-$RANDOM"
cleanup(){ docker rm -f "$app" "$peer" "$outsider" >/dev/null 2>&1 || true; docker network rm "$net" >/dev/null 2>&1 || true; sudo rm -rf "$tmp"; }
trap cleanup EXIT
mkdir "$tmp/data"
# No real credentials. Never write options to Git or print them.
python3 - "$tmp/data/options.json" <<'PY'
import json,secrets,sys
with open(sys.argv[1],"w") as f:json.dump({"https_origin":"https://ha.example.invalid","owner":"ci-owner","password":secrets.token_hex(24)},f)
PY
chmod 600 "$tmp/data/options.json"
docker network create --subnet 172.30.32.0/24 "$net" >/dev/null
docker run -d --name "$app" --network "$net" --ip 172.30.32.3 --memory=512m --cpus=1 --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m -v "$tmp/data:/data" red01-ha:ci >/dev/null
docker run -d --name "$peer" --network "$net" --ip 172.30.32.2 -v "$tmp:/ci:ro" --entrypoint sleep red01-ha:ci infinity >/dev/null
docker run -d --name "$outsider" --network "$net" --ip 172.30.32.4 --entrypoint sleep red01-ha:ci infinity >/dev/null
# HA Supervisor commonly maps 172.30.32.2; only that peer is accepted.
docker exec "$peer" node -e 'const u="http://172.30.32.3:8099/api/profile",h={"x-ingress-path":"/api/hassio_ingress/CI-test-token_123456789","x-hass-source":"core.ingress","x-forwarded-host":"ha.example.invalid","x-forwarded-proto":"https"}; (async()=>{for(let i=0;i<80;i++){try{if((await fetch(u,{headers:h})).status===401)return}catch{}await new Promise(r=>setTimeout(r,500))}throw Error("Not ready")})()'
docker exec "$outsider" node -e 'fetch("http://172.30.32.3:8099/api/profile",{headers:{"x-ingress-path":"/api/hassio_ingress/CI-test-token_123456789","x-hass-source":"core.ingress","x-forwarded-host":"ha.example.invalid","x-forwarded-proto":"https"}}).then(r=>{if(r.status!==403)throw Error("Direct peer not denied")})'
# Actual client from trusted source: login, draft, publish/restart, independent reading.
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,prefix='/api/hassio_ingress/CI-test-token_123456789';
const h={'x-ingress-path':prefix,'x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
const base='http://172.30.32.3:8099';let cookie='';
async function req(path,data,override={}){return fetch(base+path,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{}),...override},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
assert.equal((await req('/api/profile')).status,401);
assert.equal((await req('/api/profile',null,{'x-forwarded-proto':'http'})).status,403);
assert.equal((await req('/api/login',{owner:'other',password:cfg.password})).status,401);
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);const sc=login.headers.get('set-cookie');assert.ok(sc.includes('Path='+prefix+'/')&&sc.includes('Secure')&&sc.includes('HttpOnly'));cookie=sc.split(';')[0];
const index=await req('/');assert.match(index.headers.get('content-security-policy'),/frame-ancestors 'self'/);assert.ok((await index.text()).includes('./ui.mjs'));
const r=await (await req('/api/recipe/4')).json(),row=r.rows.find(x=>x.name==='Грецкие орехи');assert.ok(row);
const d=await req('/api/recipe/4/draft',{base:r.base,revision:0,patch:[{kind:'row',index:row.index,oldName:row.name,oldQuantity:row.quantity,name:row.name,quantity:'41 г'}],groups:[]});assert.equal(d.status,200);assert.equal((await d.json()).blocked,null);
assert.equal((await req('/api/logout',{})).status,200);assert.equal((await req('/api/profile')).status,401);
JS
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID,createHash} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,prefix='/api/hassio_ingress/CI-test-token_123456789',h={'x-ingress-path':prefix,'x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
const base='http://172.30.32.3:8099';let cookie='';
async function req(path,data){return fetch(base+path,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
for(let i=0;i<80;i++){try{if((await req('/api/profile')).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
const r=await (await req('/api/recipe/4')).json();assert.equal(r.draft.revision,1);const key=randomUUID();
assert.equal((await req('/api/recipe/4/publish',{revision:1,key})).status,202);
let op;for(let i=0;i<100;i++){op=(await (await req('/api/recipe/4/history')).json()).find(x=>x.key===key);if(op?.status==='published')break;if(op&&['error','partial','conflict'].includes(op.status))throw Error('Operation failed '+op.status);await new Promise(r=>setTimeout(r,300))}
assert.equal(op.status,'published');assert.match(op.result.notification,/No new recipes/);
const response=await req('/api/test-client/catalog'),bytes=Buffer.from(await response.arrayBuffer());assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),response.headers.get('x-git-blob'));assert.equal(JSON.parse(bytes).find(x=>x.id===4).ingredients.find(x=>x.name==='Грецкие орехи').quantity,'41 г');
JS
# Restart after the actual test publication, then independently read and restore #004.
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID,createHash} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,prefix='/api/hassio_ingress/CI-test-token_123456789';
const h={'x-ingress-path':prefix,'x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'},base='http://172.30.32.3:8099';
let cookie='';
async function req(path,data){return fetch(base+path,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
for(let i=0;i<80;i++){try{if((await req('/api/profile')).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
assert.equal((await req('/api/profile')).status,401);
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
async function waitPublished(id,key){for(let i=0;i<100;i++){const op=(await (await req('/api/recipe/'+id+'/history')).json()).find(x=>x.key===key);if(op?.status==='published')return op;if(op&&['error','partial','conflict'].includes(op.status))throw Error('Operation failed '+op.status);await new Promise(r=>setTimeout(r,300))}throw Error('Publication timeout')}
const r=await (await req('/api/recipe/4')).json();assert.equal(r.rows.find(x=>x.name==='Грецкие орехи').quantity,'41 г');
const history=await (await req('/api/recipe/4/history')).json(),old=history.find(x=>x.status==='published');assert.ok(old);
const restore=await req('/api/recipe/4/draft',{base:r.base,revision:0,patch:[],groups:r.groups,restoreKey:old.key});assert.equal(restore.status,200);const rd=await restore.json();assert.equal(rd.blocked,null);
const key=randomUUID();assert.equal((await req('/api/recipe/4/publish',{revision:rd.revision,key})).status,202);await waitPublished(4,key);
const res=await req('/api/test-client/catalog'),bytes=Buffer.from(await res.arrayBuffer());
assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),res.headers.get('x-git-blob'));
assert.equal(JSON.parse(bytes).find(x=>x.id===4).ingredients.find(x=>x.name==='Грецкие орехи').quantity,'40 г');
const n=await (await req('/api/recipe/3')).json(),nut=n.rows.find(x=>x.name.includes('Грецкие')),step=n.steps.find(x=>x.id==='3-1-3');assert.ok(nut&&step);
const draft=await req('/api/recipe/3/draft',{base:n.base,revision:0,patch:[{kind:'row',index:nut.index,oldName:nut.name,oldQuantity:nut.quantity,name:'Грецкие орехи',quantity:nut.quantity},{kind:'step',id:step.id,oldText:step.text,text:'Сыр крупно натереть, смешать с черносливом. Если выбраны орехи, добавить их измельчёнными.'}],groups:[{id:'nuts',mode:'optional',indices:[nut.index]}]});
assert.equal(draft.status,200);const nd=await draft.json();assert.ok(nd.blocked);
assert.equal((await req('/api/recipe/3/publish',{revision:nd.revision,key:randomUUID()})).status,422);assert.deepEqual(await (await req('/api/recipe/3/history')).json(),[]);
assert.equal((await req('/api/logout',{})).status,200);assert.equal((await req('/api/profile')).status,401);
console.log('PASS: #004 41g after restart, restore 40g, #003 private only, logout');
JS
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,base='http://172.30.32.3:8099',h={'x-ingress-path':'/api/hassio_ingress/CI-test-token_123456789','x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
for(let i=0;i<80;i++){try{if((await fetch(base+'/api/profile',{headers:h})).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
const login=await fetch(base+'/api/login',{method:'POST',headers:{...h,origin,'content-type':'application/json'},body:JSON.stringify({owner:cfg.owner,password:cfg.password})});assert.equal(login.status,200);
const headers={...h,cookie:login.headers.get('set-cookie').split(';')[0]};
const n=await (await fetch(base+'/api/recipe/3',{headers})).json();assert.equal(n.draft.revision,1);assert.ok(n.draft.blocked);
const r=await (await fetch(base+'/api/recipe/4',{headers})).json();assert.equal(r.rows.find(x=>x.name==='Грецкие орехи').quantity,'40 г');
console.log('PASS: private draft and restored history survived app restart');
JS
# Credentials and session identifiers are not logged. Do not output actual logs.
sudo python3 - "$tmp/data/options.json" "$app" <<'PY'
import json,subprocess,sys
p=json.load(open(sys.argv[1]))["password"]
logs=subprocess.check_output(["docker","logs",sys.argv[2]],stderr=subprocess.STDOUT).decode()
assert p not in logs
PY
docker exec "$app" sh -c 'test -z "$(git -c safe.directory=/data/red01-private/state/repo -C /data/red01-private/state/repo remote)"'
echo "PASS: amd64 isolated HA image, denied direct peer, scoped cookie, durable draft and canonical publication"
