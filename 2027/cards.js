import {createCard as save} from '../cards.js';
export {uploadPhoto,openCard,getPhoto} from '../cards.js';

export async function createCard(fields){
  const link=new URL(await save(fields));
  const dest=new URL('./?v=1',location.href);
  dest.hash=link.hash;
  return dest.href;
}

export function previewCard({to,from,msg,theme,photos=[]}){
  if(document.getElementById('live-preview'))return;
  const top=document.createElement('dialog');
  top.id='live-preview';
  top.style.cssText='margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;background:#07152c;overflow:hidden;position:fixed;inset:0';
  top.setAttribute('aria-label','预览贺卡');
  const frame=document.createElement('iframe');
  frame.src='./?v=1#preview';
  frame.title='贺卡预览';
  frame.allow='camera; autoplay';
  frame.style.cssText='width:100%;height:100%;border:0;display:block;';
  const done=document.createElement('button');
  done.type='button';done.textContent='‹  继续编辑';
  done.style.cssText='position:absolute;left:12px;top:calc(env(safe-area-inset-top,0px) + 10px);z-index:3;font:14px/1.5 system-ui;padding:9px 16px;cursor:pointer;background:#0a1c3aee;color:#fff1df;border-radius:30px;border:1px solid #ffdea46b;';
  function receive(e){
    if(e.origin===location.origin && e.source===frame.contentWindow && e.data==='card-ready'){
      frame.contentWindow.postMessage({kind:'preview',data:{to,from,msg,theme,photos}},location.origin);
    }
  }
  const before=document.documentElement.style.overflow;
  function close(){window.removeEventListener('message',receive);document.documentElement.style.overflow=before;top.remove()}
  top.addEventListener('close',close,{once:true}); done.onclick=()=>top.close();
  window.addEventListener('message',receive);
  top.append(frame,done);document.body.append(top);
  document.documentElement.style.overflow='hidden';top.showModal();
}
