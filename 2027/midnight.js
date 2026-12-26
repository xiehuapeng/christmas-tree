import {openCard,getPhoto} from './cards.js';
import {createShow} from './fireworks.js';
import {hands} from './hands.js';
import {setMusic,chime} from '../music.js';

const $=id=>document.getElementById(id);
const preview=location.hash==='#preview'&&parent!==window;
const params=new URLSearchParams(location.hash.slice(1));
const empty=!location.hash&&!preview;
const demo=empty&&new URLSearchParams(location.search).has('demo');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const fallback='新年的第一场烟花，想和你一起看。';
let data,slot=0,opened=false,counting=false,cam='off',sound=false,cue=0,toastId,autoId;
let privateImages=[];
const noFx={setTheme(){},burst(){},launch(){},setAuto(){},finale(){},destroy(){}};
let fx=noFx;
try{fx=createShow($('sky'),{theme:params.get('theme')||'gold'})}catch{}
$('design').hidden=!empty;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function toast(t){
  clearTimeout(toastId);
  $('notice').textContent=t;$('notice').hidden=false;
  toastId=setTimeout(()=>$('notice').hidden=true,2300)
}
function motion(el,frames,ms){
  if(!reduce.matches)el.animate?.(frames,{duration:ms,easing:'cubic-bezier(.18,.76,.24,1)'})
}
$('music').onclick=async()=>{
  const rev=++cue;
  function mark(v){
    sound=v;$('music').setAttribute('aria-pressed',String(v));
    $('music').setAttribute('aria-label',v?'关闭音乐':'开启音乐');
  }
  const choice=!sound;
  mark(choice);
  const real=await setMusic(choice);
  if(cue!==rev)return;
  mark(real);
  toast(real?'音乐已开启':choice?'音乐加载失败，请再试一次':'已静音')
};
function accept(obj){
  const theme=['gold','blue','pink'].includes(obj.theme)?obj.theme:'gold';
  data={theme,to:String(obj.to||'').slice(0,12),from:String(obj.from||'').slice(0,12),
    msg:(String(obj.msg||'').slice(0,60).trim()||fallback).replace(/\s*\n\s*/g,' '),
    photos:Array.isArray(obj.photos)?obj.photos.slice(0,12):[]};
  document.documentElement.dataset.theme=theme;
  fx.setTheme(theme);
  $('unlock').hidden=true;$('unwrap').hidden=false;$('retry').hidden=true;
  $('name').textContent=data.to?'致 '+data.to:'';
  $('invite').textContent='陪我一起倒数吧';
  $('loading').textContent='';
  const n=data.photos.length;
  $('gift').classList.toggle('plain',n===0);
  $('greet-to').textContent=data.to?data.to+'，新年快乐！':'新年快乐！';
  if(data.to.length>8)$('greet-to').textContent='致 '+data.to;
  $('message').textContent=data.msg;
  const phrases=data.msg.match(/^(.{3,10}[，。！])(.{4,11})$/u);
  if(phrases){
    const lines=phrases.slice(1).map(value=>{
      const span=document.createElement('span');
      span.style.display='inline-block';span.style.maxWidth='100%';
      span.textContent=value;
      return span
    });
    $('message').replaceChildren(...lines);
  }
  $('message').classList.toggle('long',Array.from(data.msg).length>26);
  $('signature').textContent=data.from?'— '+data.from:'';
  $('frame').hidden=!n;
  $('btn-photo').hidden=!n;
  $('prev').hidden=$('next').hidden=n<2;
  $('btn-photo').querySelector('span').textContent=n>1?'下一张':'看照片';
  if(n){setPhoto(0,false);if(n>1)(new Image()).src=data.photos[1]}
  if(data.to)document.title='致 '+data.to+' · 2027 新年烟花';
  updateTip()
}
function showError(e){
  $('loading').textContent=e?.message||'请检查网络后重新加载';
  $('retry').hidden=false;$('unwrap').hidden=true;$('unlock').hidden=true;
}
async function read(pwd=''){
  $('retry').hidden=true;
  if(preview){
    const receive=e=>{
      if(e.origin!==location.origin||e.source!==parent||e.data?.kind!=='preview')return;
      window.removeEventListener('message',receive);accept(e.data.data);
    };
    window.addEventListener('message',receive);
    parent.postMessage('card-ready',location.origin);
    return;
  }
  if(params.has('card')){
    const r=await openCard(params.get('card'),pwd);
    if(r.locked){
      $('unlock').hidden=false;$('invite').textContent='输入密码，打开这份邀请';
      $('loading').textContent='';return;
    }
    $('unlock').hidden=true;
    const urls=[];
    if(r.count){
      let pos=0,done=0;
      $('loading').textContent='正在装入照片…';
      const jobs=Array.from({length:Math.min(3,r.count)},async()=>{
        while(pos<r.count){
          const i=pos++;
          urls[i]=await getPhoto(r.session,i);
          $('loading').textContent='正在装入照片 '+(++done)+' / '+r.count;
        }
      });
      const result=await Promise.allSettled(jobs);
      if(result.some(o=>o.status==='rejected')){
        urls.forEach(u=>URL.revokeObjectURL(u));
        throw new Error('照片没有加载完整，请重试')
      }
      privateImages=urls;
    }
    return accept({...r,photos:urls})
  }
  if(demo)return accept({to:'小鹿',from:'阿屿',msg:'新的一年，也想陪你看日落。',theme:'gold',photos:['./memory.webp','./shore.webp']});
  accept({theme:params.get('theme'),to:params.get('to'),from:params.get('from'),msg:params.get('msg')});
}
$('unlock').onsubmit=async e=>{
  e.preventDefault();
  const btn=$('unlock').querySelector('button');btn.disabled=true;
  $('loading').textContent='正在解锁…';
  try{await read($('pin').value)}
  catch(e){if($('unlock').hidden)showError(e);else $('loading').textContent=e.message}
  finally{btn.disabled=false;$('pin').value='';if(!$('unlock').hidden)$('pin').focus()}
};
$('retry').onclick=()=>{$('loading').textContent='正在加载…';read().catch(showError)};
function finish(){
  if(!counting)return;
  counting=false;opened=true;
  $('clock').hidden=true;
  $('gift').hidden=false;
  fx.setAuto('party');fx.finale();
  clearTimeout(autoId);autoId=setTimeout(()=>fx.setAuto(data.photos.length?'quiet':'party'),3900);
  chime('SCATTER');fitPhoto();
  if(data.photos.length)motion($('frame'),[
    {opacity:0,transform:'translateY(60px) rotate(8deg) scale(.35)'},
    {opacity:1,transform:'translateY(-4px) rotate(-5deg) scale(1.03)',offset:.76},
    {transform:'rotate(-3.5deg)'}],970)
}
let rev=0;
async function start(){
  if(counting||!data)return;
  const my=++rev;
  opened=false;counting=true;
  clearTimeout(autoId);camControl.pause();
  $('notice').hidden=true;$('gift').hidden=true;$('letter').hidden=true;
  if(data.photos.length)setPhoto(0,false);
  updateTip();
  if(reduce.matches)return finish();
  fx.setAuto('off');$('clock').hidden=false;
  for(let value=3;value>0;value--){
    if(!counting||my!==rev)return;
    $('number').textContent=String(value);
    chime('FOCUS');
    motion($('number'),[{opacity:.3,scale:'.68'},{opacity:1,scale:'1'}],460);
    fx.launch(value%2?.23:.77,.18+.06*value);
    await wait(1000);
  }
  if(my===rev)finish()
}
$('unwrap').onclick=start;$('again').onclick=start;$('skip').onclick=finish;
function fitPhoto(){
  const p=$('photo'),album=document.querySelector('.album');
  if(!opened||!p.naturalWidth||$('frame').hidden)return;
  const box=album.getBoundingClientRect(),w=box.width,h=box.height;
  const rim=parseFloat(getComputedStyle($('frame')).paddingTop),foot=document.querySelector('.foot').offsetHeight;
  const ratio=p.naturalWidth/p.naturalHeight;
  const width=Math.min(innerWidth*.73,innerHeight*.49,514,w-rim*2-h*.07-9,(h-foot-rim-3)/(1/ratio+.068));
  const footline=document.querySelector('.foot');
  footline.firstElementChild.hidden=width<218;
  footline.style.justifyContent=width<218?'center':'space-between';
  $('counter').style.fontSize=width<70?'9px':'';
  $('counter').style.letterSpacing=width<70?'0':'';
  p.style.width=Math.max(2,width)+'px';p.style.height=Math.max(2,width/ratio)+'px';
  $('frame').style.width=(Math.max(2,width)+rim*2)+'px';
}
new ResizeObserver(fitPhoto).observe(document.querySelector('.album'));
$('photo').onload=fitPhoto;
$('photo').onerror=()=>toast('照片加载失败，请刷新页面重试');
function setPhoto(n,animate=true){
  const len=data.photos.length;
  if(!len)return;
  slot=(n+len)%len;
  $('photo').src=data.photos[slot];$('photo').alt='第 '+(slot+1)+' 张照片';
  $('counter').textContent=String(slot+1).padStart(2,'0')+' / '+String(len).padStart(2,'0');
  if($('viewer').open){$('large').src=data.photos[slot];$('i').textContent=(slot+1)+' / '+len}
  if(!animate)return;
  chime('FOCUS');
  if(!$('viewer').open){
    motion($('frame'),[{opacity:.35,transform:'perspective(800px) translateX(13%) rotateY(-28deg) rotate(6deg)'},{opacity:1,transform:'rotate(-3.5deg)'}],495);
    fx.burst(slot%2?.19:.81,.25,.94)
  }
}
function enlarge(){
  if(!opened||!data.photos.length)return;
  camControl.pause();$('viewer').showModal();
  setPhoto(slot,false)
}
$('frame').onclick=enlarge;
$('exit').onclick=()=>$('viewer').close();
$('viewer').onclick=e=>{if(e.target===$('viewer'))$('viewer').close()};
$('next').onclick=()=>setPhoto(slot+1);$('prev').onclick=()=>setPhoto(slot-1);
$('btn-photo').onclick=()=>data.photos.length===1?enlarge():setPhoto(slot+1);
let finger;
document.addEventListener('touchstart',e=>{finger=e.touches[0]?.clientX},{passive:true});
document.addEventListener('touchend',e=>{
  if(!opened||!data||data.photos.length<2||finger==null)return;
  const dx=e.changedTouches[0].clientX-finger;finger=null;
  if(Math.abs(dx)>54)setPhoto(slot+(dx<0?1:-1))
},{passive:true});
window.addEventListener('keydown',e=>{
  if(opened&&data?.photos.length>1&&(e.key==='ArrowRight'||e.key==='ArrowLeft'))setPhoto(slot+(e.key==='ArrowRight'?1:-1))
});
function updateTip(){
  $('tip').textContent=cam==='on'?(data?.photos.length>1?'张掌放烟花，捏合换照片':'张开手掌，放一朵烟花'):
  data?.photos.length>1?'左右滑动换照片，点夜空放烟花':'轻点夜空，放一朵烟花';
}
let lastFire=0;
function fire(x,y){
  if(!opened||performance.now()-lastFire<135)return;
  lastFire=performance.now();
  fx.burst(x,Math.min(.77,Math.max(.09,y)),1.15);
  chime('SCATTER')
}
$('fire').onclick=()=>{fx.finale();chime('SCATTER')};
document.addEventListener('click',e=>{
  if(!opened||e.target.closest('button,a,input,dialog')||$('viewer').open)return;
  fire(e.clientX/innerWidth,e.clientY/innerHeight)
});
const camControl=hands({
  video:$('webcam'),
  onStatus(text){$('tip').textContent=text},
  onCamera(status){
    cam=status;$('camera').setAttribute('aria-pressed',String(status==='on'));
    $('camera').querySelector('span').textContent=status==='on'?'关手势':status==='loading'?'取消':'开启手势';
    updateTip()
  },
  canFlip:()=>data?.photos.length>1,
  onAction(action,x,y){if(action==='photo')setPhoto(slot+1);else fire(x,y)}
});
$('camera').onclick=()=>camControl.toggleCamera(cam!=='on'&&cam!=='loading');
window.addEventListener('hashchange',()=>location.reload());
window.addEventListener('pagehide',e=>{
  if(!e.persisted){camControl.destroy();fx.destroy();privateImages.forEach(x=>URL.revokeObjectURL(x))}
});
read().catch(showError);
