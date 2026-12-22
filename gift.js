import {openCard,getPhoto} from './cards.js';
import {chime,setMusic} from './music.js';
const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const inPreview=location.hash==='#preview'&&parent!==window;
const hash=new URLSearchParams(location.hash.slice(1));
const legacy=new URLSearchParams(location.search);
const cid=hash.get('card');
let card,privatePhotos,opened=false,started=false,engine,mode='TREE',camera='off',music=false;
let timer,coachTimer,serial=0,firstView=true;
const bottom=$('status'),letter=$('letter'),loading=$('loading');
const defaultHint='拖动可旋转，点下方按钮也能玩';
const firstPhoto='./assets/photos/02.jpg';
function notice(msg){$('notice').textContent=msg;$('notice').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,3300)}
function showError(e){
  $('retry').hidden=false;loading.textContent=e?.message||'网络连接中断，请重试';
  $('unwrap').hidden=true;
}
function snow(){
  const wrap=$('snow');
  for(let n=0;n<(innerWidth<600?60:124);n++){
    const dot=document.createElement('i'),sz=Math.random()*3+.9;
    dot.style.cssText='left:'+Math.random()*100+'%;top:'+Math.random()*100+'%;--time:'+(6+Math.random()*9)+'s;animation-delay:-'+Math.random()*10+'s';
    if(n%11===0)dot.className='sparkle';
    else{dot.style.width=dot.style.height=sz+'px';if(n%7===0)dot.style.boxShadow='0 0 13px 3px #ffe4b650'}
    wrap.append(dot)
  }
}
snow();
if(inPreview)document.documentElement.classList.add('preview');
$('music').onclick=async()=>{
  const enabled=!music;const rev=++serial;
  function sync(on){
    music=on;$('music').setAttribute('aria-pressed',String(on));
    $('music').setAttribute('aria-label',on?'关闭音乐':'开启音乐');
  }
  sync(enabled);
  const actual=await setMusic(enabled);
  if(rev!==serial)return;
  sync(actual);notice(actual?'音乐已开启':enabled?'暂时无法播放音乐，请重试':'已静音')
};
function showTo(name){
  const text=name||'亲爱的你';
  $('name').textContent=text;
  const n=Array.from(text).length;
  $('name').style.fontSize=n>6?'6.8cqw':n>5?'8cqw':'';
}
function showPin(){
  $('unlock').hidden=false;$('unwrap').hidden=true;loading.textContent='';
  showTo('一份惊喜');
}
function allowOldPhoto(p){
  try {
    const u=new URL(p,location.href);
    return u.protocol==='https:' || u.origin===location.origin;
  }catch{return false}
}
function accept(data){
  card={to:String(data.to||'').slice(0,12),from:String(data.from||'').slice(0,12),
    msg:String(data.msg||'').slice(0,60),theme:['pink','blue','gold'].includes(data.theme)?data.theme:'gold',
    photos:Array.isArray(data.photos)?data.photos.slice(0,12):[]};
  document.documentElement.dataset.theme=card.theme;
  showTo(card.to);$('unlock').hidden=true;$('pin').value='';
  $('cover').onerror=()=>{$('cover').onerror=null;$('cover').src=firstPhoto};
  $('cover').src=card.photos[0]||firstPhoto;
  loading.textContent='';$('unwrap').hidden=false;
  if(card.to)document.title='圣诞快乐 · 致 '+card.to;
  // Start fetching the local renderer only after the gift becomes accessible.
  if(!navigator.connection?.saveData)import('./tree.js').catch(()=>{});
}
async function readCard(pwd=''){
  $('retry').hidden=true;
  if(inPreview){
    const get=e=>{
      if(e.source!==parent||e.origin!==location.origin||e.data?.kind!=='preview')return;
      window.removeEventListener('message',get);accept(e.data.data);
    };
    window.addEventListener('message',get);parent.postMessage('card-ready',location.origin);return;
  }
  if(cid){
    const result=await openCard(cid,pwd);
    if(result.locked)return showPin();
    $('unlock').hidden=true;$('pin').value='';
    const urls=[];
    if(result.count){
      // A small queue keeps network and decode pressure bounded on phones.
      loading.textContent='正在装入照片…';
      let cursor=0,complete=0;
      const jobs=Array.from({length:Math.min(3,result.count)},async()=>{
        while(cursor<result.count){
          const i=cursor++;
          urls[i]=await getPhoto(result.session,i);
          loading.textContent='正在装入照片 '+(++complete)+' / '+result.count;
        }
      });
      const resultSet=await Promise.allSettled(jobs);
      if(resultSet.some(j=>j.status==='rejected')){
        urls.forEach(url=>URL.revokeObjectURL(url));throw new Error('照片没有加载完整，请重新加载');
      }
      privatePhotos=urls;
    }
    return accept({...result,photos:urls});
  }
  const p=hash.has('theme')?hash:legacy;
  if(p===legacy&&p.get('pwd')){
    if(!pwd)return showPin();
    if(h(pwd)!==p.get('pwd')){loading.textContent='密码不对，请再试一次';return}
  }
  const photos=(p.get('photos')||'').split(',').map(x=>x.trim()).filter(x=>x&&allowOldPhoto(x)).slice(0,12);
  accept({theme:p.get('theme'),to:p.get('to'),from:p.get('from'),msg:p.get('msg'),photos})
}
window.addEventListener('pagehide',e=>{
  if(!e.persisted){engine?.destroy();privatePhotos?.forEach(url=>URL.revokeObjectURL(url))}
});
window.addEventListener('hashchange',()=>location.reload());
$('unlock').onsubmit=async e=>{
  e.preventDefault();
  const btn=$('unlock').querySelector('button');btn.disabled=true;
  loading.textContent='正在解锁…';
  try{await readCard($('pin').value)}
  catch(err){if($('unlock').hidden)showError(err);else loading.textContent=err.message}
  finally{btn.disabled=false;if(!$('unlock').hidden){$('pin').value='';$('pin').focus()}}
};
$('retry').onclick=()=>{loading.textContent='正在取信…';readCard().catch(showError)};
function writeLetter(){
  $('greet-to').textContent=card.to?'致 '+card.to:'';
  const msg=card.msg||(card.to||card.from?'愿你今夜好梦，明日有光':'愿每一颗星，都替我祝你平安');
  const line=$('message');
  const chars=Array.from(msg.trim().replace(/\s*\n\s*/g,' '));
  if(chars.length>26)line.classList.add('long');
  const interval=Math.min(110,2600/chars.length);
  chars.forEach((s,i)=>{
    const char=document.createElement('span');char.textContent=s;char.style.animationDelay=(.48+i*interval/1000)+'s';line.append(char)
  });
  $('signature').textContent=card.from?'— '+card.from:'';
}
let lastIndex=-1;
function onMode(next,index,count){
  if(mode!==next||(next==='FOCUS'&&index!==lastIndex))chime(next);
  lastIndex=index;
  mode=next;
  for(const btn of document.querySelectorAll('[data-mode]'))btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
  $('btn-photo').querySelector('span').textContent=mode==='FOCUS'&&index>=0?(index+1)+' / '+count:'看照片';
  if(camera==='off')bottom.textContent=mode==='FOCUS'?(count>1?'再点一次换照片，拖动返回星海':'拖动返回星海'):defaultHint;
}
function onCamera(state){
  camera=state;
  $('camera').setAttribute('aria-pressed',String(state==='on'));
  $('camera').querySelector('span').textContent=state==='loading'?'取消开启':state==='on'?'关闭手势':'开启手势';
  if(state==='off')bottom.textContent=defaultHint;
}
function stopCoach(){clearTimeout(coachTimer);$('coach').hidden=true}
function teach(){
  if(reduce||!firstView)return;
  firstView=false;
  const seen='holiday-hand-tips-v2';
  try{if(!inPreview&&localStorage.getItem(seen))return}catch{}
  let step=0;
  const items=[['hand','张开手掌，散成星海'],['pinch','捏一下看照片，再捏换图'],['fist','握拳，星光聚回树上']];
  const tip=$('coach');
  const show=()=>{
    if(step===items.length){stopCoach();return}
    try{if(!inPreview)localStorage.setItem(seen,'1')}catch{}
    const [kind,text]=items[step++];
    tip.hidden=false;tip.querySelector('use').setAttribute('href','#'+kind);tip.querySelector('span').textContent=text;
    tip.animate?.([{opacity:0},{opacity:1}],{duration:300});
    coachTimer=setTimeout(show,2100)
  };
  coachTimer=setTimeout(show,2200);
}
$('coach').onclick=stopCoach;
$('make-own').hidden=inPreview||!!cid||!!location.hash||['photos','from','to','msg','pwd'].some(k=>legacy.has(k));
window.addEventListener('keydown',e=>{
  if(!opened||e.repeat||e.ctrlKey||e.altKey||e.metaKey||$('guide').open||e.key.toLowerCase()!=='h')return;
  document.body.classList.toggle('controls-hidden');
});
$('help').onclick=()=>{stopCoach();$('guide').showModal()};
$('close-guide').onclick=()=>$('guide').close();
$('camera').onclick=()=>{stopCoach();engine?.toggleCamera(camera!=='on'&&camera!=='loading')};
for(const btn of document.querySelectorAll('[data-mode]'))btn.onclick=()=>{stopCoach();engine?.setMode(btn.dataset.mode)};
$('canvas-container').addEventListener('pointerdown',stopCoach);
function fallback(){
  const img=new Image();img.id='simple';
  const urls=card.photos.length?card.photos:Array.from({length:6},(_,i)=>'./assets/photos/0'+(i+1)+'.jpg');
  const holder=$('canvas-container');holder.replaceChildren(img);let index=-1;
  function setMode(m){
    img.className=m.toLowerCase();
    if(m==='FOCUS')index=(index+1)%urls.length;
    img.src=m==='FOCUS'?urls[index]:'./assets/tree-'+card.theme+'.jpg';
    onMode(m,index,urls.length);bottom.textContent='当前设备使用轻量预览，点按钮查看照片'
  }
  setMode('TREE');img.onclick=()=>setMode('FOCUS');
  $('camera').hidden=true;$('help').hidden=true;$('btn-scatter').hidden=true;
  return {setMode,destroy(){}}
}
async function unwrap(){
  if(!card||opened||started)return;
  started=true;$('unwrap').disabled=true;
  $('unwrap').textContent='正在点亮…';
  writeLetter();$('gift').hidden=false;
  try{
    const mod=await import('./tree.js');
    engine=await mod.startTree({theme:card.theme,photos:card.photos,onStatus:msg=>bottom.textContent=msg,onCamera,onMode});
  }catch{engine=fallback()}
  document.body.classList.add('opening');
  await sleep(reduce?0:980);
  $('letter').hidden=true;opened=true;
  if(!$('camera').hidden)teach();
}
$('parcel').onclick=()=>{if(card)unwrap();else if(!$('unlock').hidden)$('pin').focus()};
$('unwrap').onclick=unwrap;
showTo('亲爱的你');$('cover').src=firstPhoto;
readCard().catch(showError);
// Compatibility for previously issued static links only.
function h(s){var x=14695981039346656037n;var t='christmas-tree:'+s;for(var i=0;i<t.length;i++){x^=BigInt(t.charCodeAt(i));x=(x*1099511628211n)&18446744073709551615n;}return x.toString(16).padStart(16,'0');}
