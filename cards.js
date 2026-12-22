const endpoint='https://43.108.48.44/xmas/v2/';
const idPattern=/^[\w-]{32}$/;
const errors={
  pin:'密码不对，请再试一次', code:'制作码不对，请核对后重试', missing:'贺卡不存在或已过期，请联系送礼人',
  expired:'已选照片过期，请重新选择', slow:'操作太频繁，稍后再试', busy:'服务正忙，稍后再试',
  invalid:'请检查贺卡信息和密码格式', jpeg:'请换一张照片试试', size:'照片太大，请重新选择',
  session:'请重新打开贺卡', storage:'照片暂时无法保存，请稍后重试'
};
async function post(path, data, code) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  try {
    const uploading=path==='upload';
    const res=await fetch(endpoint+path,{
      method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
      headers:uploading?{'Content-Type':'image/jpeg','X-Access-Code':code}:{'Content-Type':'application/json'},
      body:uploading?data:JSON.stringify(data),signal:controller.signal
    });
    if(!res.ok){
      const body=await res.json().catch(()=>({}));
      let err=new Error(errors[body.error]||'服务暂时不可用，请稍后再试');
      err.kind=body.error||'service'; throw err;
    }
    if(path==='photo'){
      const b=await res.blob();
      if(b.type!=='image/jpeg'||!b.size) throw new Error();
      return URL.createObjectURL(b);
    }
    return await res.json();
  }catch(e){
    if(e.kind)throw e;
    throw new Error('网络连接中断，请重试');
  }finally{clearTimeout(timer)}
}
export async function uploadPhoto(blob,code){
  if(!code || !/^[\x20-\x7e]+$/.test(code))throw new Error('请核对制作码');
  const {ref}=await post('upload',blob,code.trim());
  if(!idPattern.test(ref))throw new Error('没有收到照片确认，请重试');
  return ref;
}
export async function createCard({to='',from='',msg='',theme='gold',photos=[],pwd=''}) {
  if(pwd&&!/^\d{4,6}$/.test(pwd))throw new Error('请填写 4 至 6 位数字密码');
  if(photos.some(p=>!idPattern.test(p)))throw new Error('请先完成全部照片上传');
  const dest=new URL('./?v=2',location.href);
  if(photos.length||pwd){
    const {id}=await post('create',{to,from,msg,theme,photos,pwd});
    if(!idPattern.test(id))throw new Error('生成失败，请重试');
    dest.hash='card='+id;
  }else{
    dest.hash=new URLSearchParams({theme,to,from,msg}).toString();
  }
  return dest.href;
}
export function openCard(id,pwd=''){
  if(!idPattern.test(id))throw new Error('链接不完整，请联系送礼人');
  return post('open',{id,pwd});
}
export function getPhoto(session,index){return post('photo',{session,index})}

export function previewCard({to,from,msg,theme,photos=[]}){
  if(document.getElementById('live-preview'))return;
  const top=document.createElement('dialog');
  top.id='live-preview';
  top.style.cssText='margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;background:#130b17;overflow:hidden;position:fixed;inset:0';
  top.setAttribute('aria-label','预览贺卡');
  const frame=document.createElement('iframe');
  frame.src='./?v=2#preview';
  frame.title='贺卡预览';
  frame.allow='camera; autoplay';
  frame.style.cssText='width:100%;height:100%;border:0;display:block;';
  const done=document.createElement('button');
  done.type='button';done.textContent='‹  继续编辑';
  done.style.cssText='position:absolute;left:12px;top:calc(env(safe-area-inset-top,0px) + 10px);z-index:3;font:14px/1.5 system-ui;padding:9px 16px;cursor:pointer;background:#2f1c2ee0;color:#fff1df;border-radius:30px;border:1px solid #ffdea46b;';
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
