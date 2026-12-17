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
  function viewportState({layoutHeight,height,offsetTop=0,scale=1,editing=false}){
    if(!Number.isFinite(layoutHeight)||!Number.isFinite(height)||height<=0||Math.abs(scale-1)>0.05)return null;
    return {height:Math.round(height),top:Math.max(0,Math.round(offsetTop)),keyboard:editing&&layoutHeight-height>120};
  }
  function watchViewport(){
    const v=root.visualViewport,doc=root.document;if(!v||!doc)return;
    const update=()=>{
      const tag=doc.activeElement?.tagName,editing=['INPUT','TEXTAREA','SELECT'].includes(tag)&&
        !['checkbox','radio','button','file'].includes(doc.activeElement?.type);
      const state=viewportState({layoutHeight:root.innerHeight,height:v.height,offsetTop:v.offsetTop,scale:v.scale,editing});
      const el=doc.documentElement;
      el.classList.toggle('chef-keyboard-open',!!state?.keyboard);
      if(state?.keyboard){el.style.setProperty('--chef-visible-height',state.height+'px');el.style.setProperty('--chef-visible-top',state.top+'px')}
      else{el.style.removeProperty('--chef-visible-height');el.style.removeProperty('--chef-visible-top')}
    };
    const schedule=update;
    v.addEventListener('resize',schedule);v.addEventListener('scroll',schedule);
    for(const event of ['resize','orientationchange','pageshow'])root.addEventListener(event,schedule);
    for(const event of ['focusin','focusout'])doc.addEventListener(event,schedule);
    schedule();
  }
  function init({safe,notice,installHost}){
    watchViewport();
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
    }).catch(()=>notice('Офлайн-режим пока недоступен.'));
    // No skipWaiting, claim, reload, or forced update. A new worker activates after all old clients close.
    document.addEventListener('visibilitychange',()=>{evaluate();if(document.visibilityState==='visible')registration?.update().catch(()=>{})});
    root.addEventListener('online',()=>{if(document.visibilityState==='visible')registration?.update().catch(()=>{})});
    root.addEventListener('pageshow',evaluate);
    root.setInterval(evaluate,1000);
  }
  root.ChefUpdate={canOfferUpdate,inScope,legacyController,viewportState,init};
  if(typeof module!=='undefined')module.exports=root.ChefUpdate;
})(globalThis);
