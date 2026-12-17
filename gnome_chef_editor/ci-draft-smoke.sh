#!/usr/bin/env bash
set -euo pipefail
# HA Supervisor ingress_url already terminates with slash; never append ingress_entry: /.
if grep -Eq '^ingress_entry:' gnome_chef_editor/config.yaml; then echo 'FAIL: use default Ingress root'; exit 1; fi
# Build source pin is checked independently of the Dockerfile and runtime clone.
expected_source="${RED01_EXPECTED_SOURCE:-6cf236711de288d48c31d281fec7d4008ce7842c}"
actual_source=$(docker run --rm --entrypoint git red01-ha:ci -c safe.directory=/opt/red01/source -C /opt/red01/source rev-parse HEAD)
test "$actual_source" = "$expected_source"
for rel in online-editor/server.mjs online-editor/ui.mjs online-editor/authoring.mjs online-editor/author-ui.mjs online-editor/authoring.test.mjs online-editor/core.mjs online-editor/conditional.mjs online-editor/variant-form.mjs online-editor/conditional.test.mjs online-editor/fixtures/conditional-v1/examples.json online-editor/fixtures/conditional-v1/schema.json online-editor/ha-ingress.mjs online-editor/choice-validator.mjs online-editor/choice-contract.test.mjs online-editor/fixtures/choice-v1/examples.json online-editor/fixtures/choice-v1/schema.json online-editor/fixtures/choice-v1/boundaries.json; do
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
# Production-like HA ingress mode: no publishing and no retry, including old queue.
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID,createHash} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,prefix='/api/hassio_ingress/CI-test-token_123456789';
const h={'x-ingress-path':prefix,'x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'},base='http://172.30.32.3:8099';
let cookie='';
async function req(path,data,override={}){return fetch(base+path,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{}),...override},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
// Exercise first unauthenticated document as a browser opens the actual Ingress panel.
const first=await req('/');assert.equal(first.status,200);assert.match(first.headers.get('content-type'),/text\/html/);assert.ok((await first.text()).includes('./ui.mjs'));
assert.equal((await req('/ui.mjs')).status,200);
for(const target of ['//','//?utm_source=chatgpt.com']){const legacy=await fetch(base+target,{headers:h,redirect:'manual'});assert.equal(legacy.status,307,target);assert.equal(legacy.headers.get('location'),prefix+'/');assert.equal(legacy.headers.get('cache-control'),'no-store');}
assert.equal((await fetch(base+'//',{headers:{...h,'x-forwarded-proto':'http'},redirect:'manual'})).status,403);
assert.equal((await fetch(base+'//',{headers:{...h,'x-hass-source':'invalid'},redirect:'manual'})).status,403);
assert.equal((await fetch(base+'//unexpected.invalid/',{headers:h,redirect:'manual'})).status,400);
console.log('PASS: actual Ingress root, static asset, legacy double-slash canonical redirect; invalid context and ambiguous paths denied');
for(const p of ['/api/profile','/api/catalog','/api/recipe/4','/api/recipe/4/history','/api/photo/4','/api/operations','/api/test-client','/api/test-client/catalog'])assert.equal((await req(p)).status,401,p);
assert.equal((await req('/api/profile',null,{'x-forwarded-proto':'http'})).status,403);
assert.equal((await req('/api/login',{owner:'other',password:cfg.password})).status,401);
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);const sc=login.headers.get('set-cookie');assert.ok(sc.includes('Path='+prefix+'/')&&sc.includes('Secure')&&sc.includes('HttpOnly')&&sc.includes('SameSite=Strict'));cookie=sc.split(';')[0];
assert.equal((await (await req('/api/profile')).json()).publicationEnabled,false);
const index=await req('/');assert.match(index.headers.get('content-security-policy'),/frame-ancestors 'self'/);assert.ok((await index.text()).includes('./ui.mjs'));
const r=await (await req('/api/recipe/4')).json(),row=r.rows.find(x=>x.name==='Грецкие орехи');assert.equal(row.quantity,'40 г');
const payload={base:r.base,revision:0,patch:[{kind:'row',index:row.index,oldName:row.name,oldQuantity:row.quantity,name:row.name,quantity:'41 г'}],groups:[]};
const d=await req('/api/recipe/4/draft',payload);assert.equal(d.status,200);const saved=await d.json();assert.equal(saved.revision,1);assert.equal(saved.payload.patch[0].quantity,'41 г');
assert.equal((await req('/api/recipe/4/draft',payload)).status,409);
assert.equal((await req('/api/recipe/4/publish',{revision:1,key:randomUUID()})).status,403);
assert.equal((await req('/api/recipe/4/retry',{key:randomUUID()})).status,403);
assert.deepEqual(await (await req('/api/recipe/4/history')).json(),[]);
const c=await req('/api/test-client/catalog'),bytes=Buffer.from(await c.arrayBuffer());assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),c.headers.get('x-git-blob'));assert.ok(JSON.parse(bytes).find(x=>x.id===4).markdown.split('\n').includes('| Грецкие орехи | 40 г |'));
assert.equal((await req('/api/logout',{})).status,200);assert.equal((await req('/api/profile')).status,401);
console.log('PASS: owner-only API, publish/retry forbidden, stale revision rejected, #004 draft 41 g; catalog still 40 g');
JS
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,prefix='/api/hassio_ingress/CI-test-token_123456789';
const h={'x-ingress-path':prefix,'x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'},base='http://172.30.32.3:8099';let cookie='';
async function req(path,data){return fetch(base+path,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
for(let i=0;i<80;i++){try{if((await req('/api/profile')).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
const r=await (await req('/api/recipe/4')).json();assert.equal(r.draft.revision,1);assert.equal(r.draft.payload.patch[0].quantity,'41 г');
const restore=await req('/api/recipe/4/draft',{base:r.base,revision:1,patch:[],groups:[]});assert.equal(restore.status,200);const rd=await restore.json();assert.equal(rd.revision,2);assert.deepEqual(rd.payload.patch,[]);
const n=await (await req('/api/recipe/3')).json(),nut=n.rows.find(x=>x.name.includes('Грецкие')),step=n.steps.find(x=>x.id==='3-1-3');assert.ok(nut&&step);
const draft=await req('/api/recipe/3/draft',{base:n.base,revision:0,patch:[{kind:'row',index:nut.index,oldName:nut.name,oldQuantity:nut.quantity,name:'Грецкие орехи',quantity:nut.quantity},{kind:'step',id:step.id,oldText:step.text,text:'Сыр крупно натереть, смешать с черносливом. Если выбраны орехи, добавить их измельчёнными.'}],groups:[{id:'nuts',mode:'optional',indices:[nut.index]}]});
assert.equal(draft.status,200);const nd=await draft.json();assert.ok(nd.blocked);assert.equal((await req('/api/recipe/3/publish',{revision:nd.revision,key:randomUUID()})).status,403);
assert.deepEqual(await (await req('/api/recipe/3/history')).json(),[]);
assert.equal((await req('/api/logout',{})).status,200);
console.log('PASS: new session after restart reads 41 g; draft returned to 40 g; #003 optional draft retained');
JS
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,base='http://172.30.32.3:8099',h={'x-ingress-path':'/api/hassio_ingress/CI-test-token_123456789','x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
for(let i=0;i<80;i++){try{if((await fetch(base+'/api/profile',{headers:h})).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
const login=await fetch(base+'/api/login',{method:'POST',headers:{...h,origin,'content-type':'application/json'},body:JSON.stringify({owner:cfg.owner,password:cfg.password})});assert.equal(login.status,200);const headers={...h,cookie:login.headers.get('set-cookie').split(';')[0]};
const n=await (await fetch(base+'/api/recipe/3',{headers})).json();assert.equal(n.draft.revision,1);assert.equal(n.draft.payload.groups[0].mode,'optional');assert.equal(n.draft.payload.patch[0].name,'Грецкие орехи');assert.ok(n.draft.blocked);
const r=await (await fetch(base+'/api/recipe/4',{headers})).json();assert.equal(r.draft.revision,2);assert.deepEqual(r.draft.payload.patch,[]);assert.equal(r.rows.find(x=>x.name==='Грецкие орехи').quantity,'40 г');
const c=await fetch(base+'/api/test-client/catalog',{headers}),bytes=Buffer.from(await c.arrayBuffer());assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),c.headers.get('x-git-blob'));
assert.ok(JSON.parse(bytes).find(x=>x.id===4).markdown.split('\n').includes('| Грецкие орехи | 40 г |'));
assert.deepEqual(await (await fetch(base+'/api/operations',{headers})).json(),[]);
console.log('PASS: restart preserves restored #004 draft and #003 optional; no publication operations');
JS
# Conditional v1 persisted in the actual pinned image, not the public catalog.
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,base='http://172.30.32.3:8099',h={'x-ingress-path':'/api/hassio_ingress/CI-test-token_123456789','x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
let cookie='';async function req(path,data){return fetch(base+path,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
assert.equal((await req('/api/recipe/903')).status,401);
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
assert.equal((await req('/api/photo/903')).status,404);assert.equal((await req('/api/profile')).status,200);
const c=await (await req('/api/recipe/903')).json(),e=structuredClone(c.recipe.conditionalInstructions);
e.steps[0].branches[0].overview='CI: без добавок';
const payload={base:c.base,revision:0,patch:[],groups:[],ingredientChoices:c.recipe.ingredientChoices,conditionalInstructions:e};
const invalid=structuredClone(payload);invalid.conditionalInstructions.safeBase=false;
assert.equal((await req('/api/recipe/903/draft',invalid)).status,422);
assert.equal((await (await req('/api/recipe/903')).json()).draft,null);
const d=await req('/api/recipe/903/draft',payload);assert.equal(d.status,200);assert.equal((await d.json()).revision,1);
assert.equal((await req('/api/recipe/903/publish',{revision:1,key:randomUUID()})).status,403);
const q=await (await req('/api/recipe/904')).json(),choices=structuredClone(q.recipe.ingredientChoices);choices.groups[0].options.reverse();
const one=await req('/api/recipe/904/draft',{base:q.base,revision:0,patch:[],groups:[],ingredientChoices:choices,conditionalInstructions:q.recipe.conditionalInstructions});
assert.equal(one.status,200);assert.equal((await one.json()).payload.ingredientChoices.groups[0].default,'fish');
const catalog=await (await req('/api/test-client/catalog')).json();assert.ok(!catalog.some(r=>[903,904,905].includes(r.id)));
assert.deepEqual(await (await req('/api/operations')).json(),[]);
console.log('PASS: #903 explicit safeBase, missing image 404, #904 reorder stable default, publication denied, no fixture in canonical catalog');
JS
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,base='http://172.30.32.3:8099',h={'x-ingress-path':'/api/hassio_ingress/CI-test-token_123456789','x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
for(let i=0;i<80;i++){try{if((await fetch(base+'/api/profile',{headers:h})).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
const login=await fetch(base+'/api/login',{method:'POST',headers:{...h,origin,'content-type':'application/json'},body:JSON.stringify({owner:cfg.owner,password:cfg.password})});assert.equal(login.status,200);const headers={...h,cookie:login.headers.get('set-cookie').split(';')[0]};
const a=await (await fetch(base+'/api/recipe/903',{headers})).json(),b=await (await fetch(base+'/api/recipe/904',{headers})).json();
assert.equal(a.draft.payload.conditionalInstructions.steps[0].branches[0].overview,'CI: без добавок');
assert.equal(b.draft.payload.ingredientChoices.groups[0].options[0].id,'crab');assert.equal(b.draft.payload.ingredientChoices.groups[0].default,'fish');
assert.deepEqual(await (await fetch(base+'/api/operations',{headers})).json(),[]);
console.log('PASS: conditional v1 drafts survive actual container restart and fresh owner session');
JS
# Full authoring mode, exact image, original source and existing draft untouched.
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,base='http://172.30.32.3:8099',h={'x-ingress-path':'/api/hassio_ingress/CI-test-token_123456789','x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
let cookie='';async function req(p,data){return fetch(base+p,{headers:{...h,...(cookie?{cookie}:{}),...(data?{origin,'content-type':'application/json'}:{})},...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
assert.equal((await req('/api/author/1')).status,401);assert.equal((await req('/api/author/new',{key:randomUUID()})).status,401);
const login=await req('/api/login',{owner:cfg.owner,password:cfg.password});assert.equal(login.status,200);cookie=login.headers.get('set-cookie').split(';')[0];
const old=await (await req('/api/recipe/4')).json(),a=await (await req('/api/author/4')).json();assert.equal(a.legacyRevision,old.draft.revision);
a.doc.meta.title='CI авторское название';a.doc.meta.recipeTip='CI общий совет';a.doc.stepGroups[0].steps[0].advice=[{type:'tip',text:'CI совет шага'},{type:'warning',text:'CI предупреждение'}];
const p={revision:a.revision,sourceBase:a.sourceBase,legacyRevision:a.legacyRevision,doc:a.doc};
const saved=await req('/api/author/4',p);assert.equal(saved.status,200);assert.equal((await saved.json()).revision,1);
assert.equal((await req('/api/author/4',p)).status,409);
assert.equal((await req('/api/recipe/4/draft',{...old.draft.payload,revision:old.draft.revision})).status,409);
assert.deepEqual((await (await req('/api/recipe/4')).json()).draft.payload,old.draft.payload);
assert.equal((await (await req('/api/recipe/4')).json()).recipe.title,old.recipe.title);
const key=randomUUID(),n=await (await req('/api/author/new',{key})).json(),id=n.doc.id;assert.ok(id>=1000);
assert.equal((await (await req('/api/author/new',{key})).json()).doc.id,id);
n.doc.meta.title='CI новый рецепт';n.doc.meta.recipeTip='CI совет';n.doc.ingredients[0]={name:'Мука',quantity:'300 г',group:'Ингредиенты'};Object.assign(n.doc.stepGroups[0].steps[0],{title:'Замес',text:'Замесить тесто'});
assert.equal((await req('/api/author/'+id+'/asset',{data:'invalid',sourceBase:null,legacyRevision:0})).status,422);
const image=await req('/api/photo/1');assert.equal(image.status,200);const bytes=Buffer.from(await image.arrayBuffer());
if(bytes.length<=2097152){const upload=await req('/api/author/'+id+'/asset',{data:bytes.toString('base64'),sourceBase:null,legacyRevision:0});assert.equal(upload.status,201);const {asset}=await upload.json();n.doc.artwork.dish=asset;assert.deepEqual(Buffer.from(await (await req('/api/author/'+id+'/asset/'+asset)).arrayBuffer()),bytes);assert.equal((await req('/api/author/4/asset/'+asset)).status,404)}
const ns=await req('/api/author/'+id,{revision:n.revision,sourceBase:null,legacyRevision:0,doc:n.doc});assert.equal(ns.status,200);
assert.ok((await (await req('/api/catalog?q=CI%20новый')).json()).some(x=>x.id===id&&x.authorDraft));
assert.ok(!(await (await req('/api/test-client/catalog')).json()).some(x=>x.id===id));
assert.equal((await req('/api/recipe/4/publish',{revision:1,key:randomUUID()})).status,403);
console.log('PASS: full private existing/new draft, both advice types, stale edit blocked, old draft unchanged, optional private WebP round-trip, canonical catalog unchanged');
JS
docker restart -t 130 "$app" >/dev/null
docker exec -i "$peer" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';import fs from 'node:fs';
const cfg=JSON.parse(fs.readFileSync('/ci/data/options.json','utf8')),origin=cfg.https_origin,base='http://172.30.32.3:8099',h={'x-ingress-path':'/api/hassio_ingress/CI-test-token_123456789','x-hass-source':'core.ingress','x-forwarded-host':'ha.example.invalid','x-forwarded-proto':'https'};
for(let i=0;i<80;i++){try{if((await fetch(base+'/api/profile',{headers:h})).status===401)break}catch{}await new Promise(r=>setTimeout(r,500))}
const login=await fetch(base+'/api/login',{method:'POST',headers:{...h,origin,'content-type':'application/json'},body:JSON.stringify({owner:cfg.owner,password:cfg.password})});assert.equal(login.status,200);const headers={...h,cookie:login.headers.get('set-cookie').split(';')[0]};
const a=await (await fetch(base+'/api/author/4',{headers})).json();assert.equal(a.doc.meta.title,'CI авторское название');assert.equal(a.doc.meta.recipeTip,'CI общий совет');assert.equal(a.doc.stepGroups[0].steps[0].advice[0].text,'CI совет шага');
const c=await (await fetch(base+'/api/catalog?q=CI%20новый',{headers})).json(),id=c.find(r=>r.authorDraft).id;
const n=await (await fetch(base+'/api/author/'+id,{headers})).json();assert.equal(n.doc.ingredients[0].name,'Мука');assert.equal(n.doc.meta.title,'CI новый рецепт');
if(n.doc.artwork.dish)assert.equal((await fetch(base+'/api/author/'+id+'/asset/'+n.doc.artwork.dish,{headers})).status,200);
console.log('PASS: full authoring existing/new drafts and private artwork survive actual container restart');
JS
docker exec "$app" sh -c 'test -z "$(git -c safe.directory=/data/red01-private/state/repo -C /data/red01-private/state/repo remote)"'
docker exec "$app" sh -c 'test "$(git -c safe.directory=/data/red01-private/state/repo -C /data/red01-private/state/repo rev-parse HEAD)" = "5ba51a6a2fefc7072ac063ef32a089cb81bc48db"'
sudo python3 - "$tmp/data/options.json" "$app" <<'PY'
import json,subprocess,sys
p=json.load(open(sys.argv[1]))["password"]
logs=subprocess.check_output(["docker","logs",sys.argv[2]],stderr=subprocess.STDOUT).decode()
assert p not in logs
PY
echo "PASS: amd64 isolated draft-only HA image; canonical Git HEAD unchanged, no credentials logged"
