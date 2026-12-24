'use strict';
(function(root){
  const pages=new Set(['catalog','favorites','plan','shopping','pantry','family','home','timers','cooking','cookingDone']);
  const recipe=/^[1-9]\d*$/;
  function routeHash(r){return r.page==='recipe'?'#/recipe/'+r.id:r.page==='cookRun'?'#/cookRun/'+r.id:'#/'+r.page}
  function parseHash(hash){
    const h=String(hash||'').replace(/^#\/?/,'');
    if(!h)return {route:{page:'home'}};
    if(pages.has(h))return {route:{page:h}};
    const [page,id,...extra]=h.split('/');
    if(page==='cookRun'&&!extra.length&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||''))return {route:{page:'cookRun',id}};
    const validId=recipe.test(id||'')&&Number.isSafeInteger(Number(id))&&!extra.length;
    if(page==='recipe'&&validId)return {route:{page:'recipe',id}};
    if(['recipeSteps','calculator','cook','cookTimer','cookComplete'].includes(page)&&validId)return {route:{page:'recipe',id},notice:'Этот режим будет доступен на следующем этапе.'};
    const fallback=['profile','memberCatalog'].includes(page)?'family':'catalog';
    return {route:{page:fallback},notice:'Этот раздел пока недоступен. Открыта доступная страница.'};
  }
  function createRouter({win=root,render,readView=()=>({}),notice=()=>{},closeWindows=()=>{},restoreWindows=()=>{}}){
    const hist=win.history;
    let current=null,popping=false;
    const validState=s=>s?.chefRoute===1&&s.route&&routeHash(parseHash(routeHash(s.route)).route)===routeHash(s.route)&&Number.isInteger(s.depth)&&s.depth>=0&&Number.isInteger(s.modal)&&s.modal>=0;
    const view=()=>{const v=readView();return {query:typeof v.query==='string'?v.query.slice(0,500):'',category:typeof v.category==='string'?v.category.slice(0,200):'',scroll:Number.isFinite(v.scroll)?Math.max(0,v.scroll):0,homePage:Number.isInteger(v.homePage)?Math.max(0,v.homePage):0,...(v.catalogOptions&&typeof v.catalogOptions==='object'?{catalogOptions:{sort:[0,1,2].includes(v.catalogOptions.sort)?v.catalogOptions.sort:0,max:[0,30,60,90,120,180,240,300].includes(v.catalogOptions.max)?v.catalogOptions.max:0,difficulty:String(v.catalogOptions.difficulty||'').slice(0,100),equipment:String(v.catalogOptions.equipment||'').slice(0,100),favorites:v.catalogOptions.favorites===true,quick:v.catalogOptions.quick===true}}:{})}};
    const entry=(route,depth=0,source='catalog')=>({chefRoute:1,route,depth,source,modal:0,view:{query:'',category:'',scroll:0}});
    function replace(s){hist.replaceState(s,'',routeHash(s.route));current=s}
    function record(){if(!current||popping||current.modal||current.transient)return;const next=view();if(JSON.stringify(next)===JSON.stringify(current.view))return;replace({...current,view:next})}
    function apply(s){current=s;render(s.route,s.view,s.source)}
    function go(route,initialView=null){
      if(!current||popping||current.modal)return false;
      const parsed=parseHash(routeHash(route));route=parsed.route;
      if(routeHash(current.route)===routeHash(route)){if(parsed.notice)notice(parsed.notice);return false}
      record();
      const next=entry(route,current.depth+1,current.route.page==='recipe'?current.source:current.route.page);
      if(route.page==='catalog'&&current.route.page==='catalog')next.view=current.view;
      if(initialView)next.view={...next.view,...initialView};
      hist.pushState(next,'',routeHash(route));apply(next);if(parsed.notice)notice(parsed.notice);return true;
    }
    function replaceRoute(route){
      if(!current||popping||current.modal)return false;
      const parsed=parseHash(routeHash(route));if(parsed.notice)return false;
      const next=entry(parsed.route,current.depth,current.source);
      replace(next);apply(next);return true;
    }
    function openTransient(){
      if(!current||popping||current.modal||current.transient)return false;
      record();
      const next={...current,depth:current.depth+1,transient:true};
      hist.pushState(next,'',routeHash(next.route));current=next;return true;
    }
    function openModal(){
      if(!current||popping)return false;
      if(!current.modal)record();
      const next={...current,modal:current.modal+1};
      hist.pushState(next,'',routeHash(next.route));current=next;return true;
    }
    function back(){
      if(!current||popping)return;
      if(current.modal||current.depth>0){popping=true;hist.back();return}
      if(current.route.page!=='catalog'){closeWindows();replace(entry({page:'catalog'}));apply(current)}
    }
    function pop(e){
      popping=false;
      const previous=current;
      const parsed=parseHash(win.location.hash);
      let s=validState(e.state)?e.state:entry(parsed.route);
      if(!validState(e.state)){replace(s);if(parsed.notice)notice(parsed.notice)}
      // A forward navigation cannot resurrect a closed/private dialog.
      if(s.modal>0&&(!previous||routeHash(s.route)!==routeHash(previous.route)||s.modal>previous.modal)){s={...s,modal:0};replace(s)}
      if(s.transient&&(!previous||s.depth!==previous.depth||!previous.transient)){s={...s,transient:false,modal:0};replace(s)}
      if(previous&&routeHash(s.route)===routeHash(previous.route)&&s.depth===previous.depth){
        current=s;restoreWindows(s.modal);return;
      }
      closeWindows();if(s.modal){s={...s,modal:0};replace(s)}apply(s);
    }
    function start(preferred){
      try{hist.scrollRestoration='manual'}catch{}
      const parsed=parseHash(win.location.hash);
      const old=hist.state;
      if(!preferred&&validState(old)&&routeHash(old.route)===routeHash(parsed.route)){
        replace({...old,modal:0,transient:false});apply(current);
        if(old.modal>0&&old.modal<hist.length){popping=true;hist.go(-old.modal)}
      }else{
        const route=preferred||parsed.route,base=entry({page:route.page==='home'?'home':'catalog'});
        replace(base);
        if(route.page===base.route.page)apply(base);else go(route);
      }
      if(parsed.notice&&!preferred)notice(parsed.notice);
      win.addEventListener('popstate',pop);
      return current;
    }
    function resume(){
      if(!current)return;
      const s=hist.state;
      if(validState(s)&&(routeHash(s.route)!==routeHash(current.route)||s.depth!==current.depth||s.modal!==current.modal))pop({state:s});
    }
    function clearView(){if(current){replace({...current,view:{query:'',category:'',scroll:0}})}}
    return {start,go,replaceRoute,back,openModal,openTransient,record,resume,clearView,get state(){return current},get pending(){return popping}};
  }
  root.ChefRouter={parseHash,routeHash,createRouter};
  if(typeof module!=='undefined')module.exports=root.ChefRouter;
})(globalThis);
