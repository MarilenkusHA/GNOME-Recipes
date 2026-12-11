export function installCookbookPanel(proto){
 if(proto.__chefInstalled)return;proto.__chefInstalled=true;
 const build=proto.build,action=proto.action;
 proto.build=function(...args){
  const result=build.apply(this,args),root=this.shadowRoot,stage=root?.querySelector('.stage'),nav=root?.querySelector('.nav');
  if(!stage||!nav||nav.querySelector('[data-act="cookbook"]'))return result;
  const style=document.createElement('style');style.textContent='.gnome-chef-page[hidden]{display:none!important}.gnome-chef-page{position:absolute;z-index:500;left:105px;right:24px;top:118px;bottom:105px;overflow:hidden;border-radius:0;background:transparent;color-scheme:normal;min-width:0;min-height:0}.gnome-chef-page iframe{display:block;width:100%;height:100%;border:0;background:transparent;color-scheme:normal}.nav button[data-act="cookbook"] svg{width:24px;height:24px;max-width:70%;max-height:70%}.nav button.chef-active{border-color:#30e5ff;box-shadow:0 0 13px #18e5ff70}.nav:has(>[data-act="cookbook"])>button{min-height:0;flex-shrink:1}@media(max-width:700px){.gnome-chef-page{left:60px;right:8px;top:85px;bottom:65px}}';
  root.append(style);
  const button=document.createElement('button');button.type='button';button.dataset.act='cookbook';button.title='Кулинарная книга';button.setAttribute('aria-label','Кулинарная книга');button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6C8 3 4 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2zm0 0v15M5 8h4m-4 4h4m6-4h4m-4 4h4"/></svg>';nav.insertBefore(button,nav.querySelector('[data-act="catalog"]')||null);
  const page=document.createElement('section');page.className='gnome-chef-page';page.hidden=true;page.setAttribute('aria-label','GNOME CHEF');
  const frame=document.createElement('iframe');frame.title='GNOME CHEF';page.append(frame);stage.append(page);
  let previous=null;
  function open(){if(!page.hidden)return;previous=root.activeElement;page.hidden=false;button.classList.add('chef-active');if(!frame.getAttribute('src'))frame.src='/local/neon-control/chef-ha-preview/chef-ha/index.html?v=ha-clear-2';button.focus({preventScroll:true});}
  function close(){if(page.hidden)return;page.hidden=true;button.classList.remove('chef-active');if(previous?.isConnected)previous.focus({preventScroll:true});}
  nav.addEventListener('click',ev=>{const t=ev.target.closest('button[data-act]');if(!t)return;if(t===button){ev.preventDefault();ev.stopImmediatePropagation();open()}else close()},true);
  this._gnChef={open,close,page};return result;
 };
 proto.action=async function(name,...args){if(name==='cookbook'&&this._gnChef){this._gnChef.open();return}this._gnChef?.close();return action.call(this,name,...args)};
}
