import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ingressContext} from './ha-ingress.mjs';
const origin='https://ha.example.invalid:8123',prefix='/api/hassio_ingress/abc123DEF_1234567890';
function req(headers={},peer='172.30.32.2'){return {socket:{remoteAddress:peer},headers:{'x-ingress-path':prefix,'x-hass-source':'core.ingress','x-forwarded-proto':'https','x-forwarded-host':'ha.example.invalid:8123',...headers}}}
test('HA Ingress: strictly trusted peer, exact configured HTTPS origin, scoped cookie and same-origin iframe',()=>{
 assert.deepEqual(ingressContext(req(),origin),{cookiePath:prefix+'/',frameAncestors:"'self'"});
 assert.equal(ingressContext(req({},'::ffff:172.30.32.2'),origin).cookiePath,prefix+'/');
 for(const peer of ['127.0.0.1','172.30.32.3','192.168.31.108'])assert.throws(()=>ingressContext(req({},peer),origin),/Ingress only/);
 for(const path of ['/','/api/hassio_ingress/../../bad','/api/hassio_ingress/abc;Path=/','/api/hassio_ingress/short'])assert.throws(()=>ingressContext(req({'x-ingress-path':path}),origin),/Invalid Ingress route/);
 assert.throws(()=>ingressContext(req({'x-hass-source':'other'}),origin),/Invalid Ingress route/);
 assert.throws(()=>ingressContext(req({'x-forwarded-proto':'http'}),origin),/HTTPS/);
 assert.throws(()=>ingressContext(req({'x-forwarded-host':'evil.example.invalid'}),origin),/HTTPS/);
 assert.throws(()=>ingressContext(req({'x-forwarded-host':'ha.example.invalid:8123, evil.example.invalid'}),origin),/HTTPS/);
});
