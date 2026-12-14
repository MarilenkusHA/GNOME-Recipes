// HAOS Ingress adapter. No Supervisor token/API or direct host port.
export const INGRESS_PEER='172.30.32.2';
export function ingressContext(req,origin){
  const peer=req.socket.remoteAddress;
  if(peer!==INGRESS_PEER&&peer!=='::ffff:'+INGRESS_PEER)throw Object.assign(Error('Ingress only'),{status:403});
  const h=req.headers,base=h['x-ingress-path'];
  if(typeof base!=='string'||!/^\/api\/hassio_ingress\/[A-Za-z0-9_-]{16,128}\/?$/.test(base)||h['x-hass-source']!=='core.ingress')throw Object.assign(Error('Invalid Ingress route'),{status:403});
  const u=new URL(origin);
  if(u.protocol!=='https:'||h['x-forwarded-proto']!=='https'||h['x-forwarded-host']!==u.host)throw Object.assign(Error('Откройте Home Assistant по согласованному HTTPS-адресу'),{status:403});
  // Scope cookies to this app route. Never accept a caller-selected origin.
  return {cookiePath:base.replace(/\/$/,'')+'/',frameAncestors:"'self'"};
}
