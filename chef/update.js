'use strict';
(function(root){
  const EXPECTED='/GNOME-Recipes/chef/';
  function canOfferUpdate({modal=false,busy=false,timers=0,editing=false,cooking=false}={}){
    return !modal&&!busy&&!timers&&!editing&&!cooking;
  }
  function inScope(url){return new URL(url).pathname===EXPECTED}
  async function legacyController(){
    const controller=root.navigator?.serviceWorker?.controller;
    if(!controller)return false;
    return new Promise(resolve=>{
      const channel=new MessageChannel();
      const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(value)};
      const timer=setTimeout(()=>finish(true),700);
      channel.port1.onmessage=e=>finish(e.data?.chefShell!==1);
      try{controller.postMessage({type:'CHEF_SHELL_VERSION'},[channel.port2])}catch{finish(true)}
    });
  }
  function init({safe,notice,installHost}){
    const ua=navigator.userAgent||'',ios=/iPhone|iPad|iPod/.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
    const standalone=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
    if(ios&&!standalone&&installHost){
      let dismissed=false;try{dismissed=sessionStorage.getItem('gnome-chef-install-dismissed')==='1'}catch{}
      if(!dismissed){
        installHost.hidden=false;
        installHost.querySelector('button').onclick=()=>{installHost.hidden=true;try{sessionStorage.setItem('gnome-chef-install-dismissed','1')}catch{}};
      }
    }
    if(!('serviceWorker' in navigator)||!root.isSecureContext||!inScope(new URL('./',location.href)))return;
    const box=document.getElementById('pwa-update');
    let waiting=false,registration=null;
    function evaluate(){if(box)box.hidden=!(waiting&&safe())}
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
      registration=reg;
      function watch(){
        waiting=!!reg.waiting&&!!navigator.serviceWorker.controller;evaluate();
        const worker=reg.installing;
        if(worker)worker.addEventListener('statechange',()=>{waiting=!!reg.waiting&&!!navigator.serviceWorker.controller;evaluate()});
      }
      reg.addEventListener('updatefound',watch);watch();
    }).catch(()=>notice('Не удалось сохранить книгу для работы без интернета. Попробуйте ещё раз.'));
    // No skipWaiting, claim, reload, or forced update. A new worker activates after all old clients close.
    document.addEventListener('visibilitychange',()=>{evaluate();if(document.visibilityState==='visible')registration?.update().catch(()=>{})});
    root.addEventListener('online',()=>{if(document.visibilityState==='visible')registration?.update().catch(()=>{})});
    root.addEventListener('pageshow',evaluate);
    root.setInterval(evaluate,1000);
  }
  root.ChefUpdate={canOfferUpdate,inScope,legacyController,init};
  if(typeof module!=='undefined')module.exports=root.ChefUpdate;
})(globalThis);
