import { uploadPhoto, createCard, previewCard } from './cards.js';

const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];
const text = (id, value) => { $(id).textContent = value; };
const photos = [];
let selected = 0, theme = 'gold', busy = '', link = '', outdated = false, toastTimer;
const validPassword = () => !$('pwd').value || /^\d{4,6}$/.test($('pwd').value);
const pending = () => photos.filter(p => !p.view?.id).length;
const unreadable = () => photos.some(p => !p.view);
const fields = () => ({to: $('to').value.trim(), from: $('from').value.trim(), msg: $('msg').value.trim(), theme});
const signature = () => JSON.stringify([fields(), $('pwd').value, photos.map(p => p.view?.src)]);
let generatedWith = '';

function toast(s) {
  clearTimeout(toastTimer);
  text('toast', s);
  toastTimer = setTimeout(() => text('toast', ''), 2700);
}

function paint() {
  const {to, from, msg} = fields();
  text('greetTo', to ? '致 ' + to : '');
  text('greetMsg', msg || $('msg').placeholder);
  all('[data-wish]').forEach(b=>b.setAttribute('aria-pressed',String(msg===b.dataset.wish)));
  text('greetFrom', from ? '— ' + from : '');
  text('count', $('msg').value.length + ' / 60');
  $('frame').hidden = !photos[0]?.view;
  if (photos[0]?.view) {
    const src = photos[0].view.src;
    if ($('cover').src !== src) $('cover').src = src;
    document.querySelector('#frame figcaption').textContent = '01 / ' + String(photos.length).padStart(2,'0');
  }
  else $('cover').removeAttribute('src');
  const invalid = !validPassword();
  $('pwd').setAttribute('aria-invalid', String(invalid));
  $('pwdState').classList.toggle('invalid',invalid);
  $('pwdError').hidden = !invalid;
  text('pwdState', invalid ? '格式有误' : $('pwd').value ? '已填写' : '可选');
  text('notice', photos.length || $('pwd').value
    ? '贺卡生成后保留 180 天。' + (photos.length ? '照片会上传，请谨慎分享。' : '')
    : '不放照片、不设密码的贺卡没有到期时间。');
  $('editor').disabled = !!busy;
  $('previewBtn').disabled = $('try').disabled = !!busy || unreadable();
  $('generateBtn').disabled = !!busy || unreadable() || invalid || !!link;
  $('copyBtn').disabled = $('shareBtn').disabled = !link;
  const caption = document.querySelector('#generateBtn span');
  caption.textContent = busy || (link ? '贺卡已生成' : outdated ? '重新生成贺卡' :
    pending() && pending() < photos.length ? '继续上传并生成' : '生成贺卡');
}

function change() {
  if (link) outdated = true;
  clearTimeout(toastTimer);
  text('toast', '');
  generatedWith = link = '';
  $('result').hidden = true;
  $('qrimg').hidden = true;
  $('qrimg').removeAttribute('src');
  text('qrHint', '');
  text('linkbox', '');
  text('feedback', outdated ? '内容已变更，请重新生成再分享。' : '');
  paint();
}

function renderAlbum() {
  const n = photos.length;
  text('total', n ? n + ' / 12' : '可选 · 最多 12 张');
  $('uploadBox').hidden = $('fileInput').disabled = n >= 12;
  $('photoTools').hidden = !n;
  $('photoTip').hidden = n > 0;
  $('codeRow').hidden = !n || pending() === 0;
  $('thumbs').replaceChildren();
  if (!n) return;
  photos.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'thumb';
    b.setAttribute('aria-label', i === 0 ? '选择首张照片' : '选择第 ' + (i + 1) + ' 张照片');
    b.setAttribute('aria-pressed', String(i === selected));
    if (p.view) {
      const im = new Image();
      im.src = p.view.src;
      im.alt = '';
      b.append(im);
    } else b.textContent = '读取失败';
    const badge = document.createElement('span');
    badge.textContent = (i ? i + 1 : '首张') + (p.view?.id ? ' ✓' : '');
    b.append(badge);
    b.onclick = () => {
      selected = i;
      renderAlbum();
      $('thumbs').children[i].focus({preventScroll: true});
    };
    $('thumbs').append(b);
  });
  const cur = photos[selected];
  $('first').disabled = $('left').disabled = !selected;
  $('right').disabled = selected === n - 1;
  $('crop').disabled = !cur.view;
  $('undo').hidden = cur.view === cur.base;
  text('progress', unreadable() ? '请移除读取失败的照片，再重新选择。' :
    pending() < n ? '已上传 ' + (n - pending()) + '/' + n + ' 张。首张会在倒数后出现。' :
    '倒数后先看首张。选中照片可排序或裁剪。');
}

function move(to) {
  if (busy || to < 0 || to >= photos.length) return;
  photos.splice(to, 0, photos.splice(selected, 1)[0]);
  selected = to;
  renderAlbum();
  change();
}
$('left').onclick = () => move(selected - 1);
$('right').onclick = () => move(selected + 1);
$('first').onclick = () => move(0);
$('remove').onclick = () => {
  if (busy) return;
  const [p] = photos.splice(selected, 1);
  if (p.view) URL.revokeObjectURL(p.view.src);
  if (p.base && p.base !== p.view) URL.revokeObjectURL(p.base.src);
  selected = Math.max(0, Math.min(selected, photos.length - 1));
  renderAlbum();
  change();
};
$('undo').onclick = () => {
  const p = photos[selected];
  if (busy || !p?.view || p.base === p.view) return;
  URL.revokeObjectURL(p.view.src);
  p.view = p.base;
  renderAlbum();
  change();
};
for (const id of ['to','msg','from','pwd','code']) $(id).addEventListener('input', change);
all('.theme-btn').forEach(btn => {
  btn.onclick = () => {
    if (theme === btn.dataset.theme) return;
    theme = document.documentElement.dataset.theme = btn.dataset.theme;
    all('.theme-btn').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    show?.setTheme(theme);
    show?.burst?.(.25, .23, .78);
    show?.launch?.(.76, .28);
    change();
  };
});

let previousText = '';
all('[data-wish]').forEach(b => {
  b.onclick = () => {
    const current = $('msg').value;
    if (current === b.dataset.wish) return;
    if (!all('[data-wish]').some(other => other.dataset.wish === current)) previousText = current;
    $('restoreText').hidden = !previousText;
    $('msg').value = b.dataset.wish;
    change();
  };
});
$('restoreText').onclick = () => {
  $('msg').value = previousText;
  previousText = '';
  $('restoreText').hidden = true;
  change();
};
$('msg').addEventListener('input', () => {
  previousText = '';
  $('restoreText').hidden = true;
});

async function loadImage(src) {
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = src;
  });
  return img;
}
function jpeg(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve({blob, src: URL.createObjectURL(blob)});
    else reject(new Error('照片处理失败'));
  }, 'image/jpeg', .86));
}
async function compress(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = await loadImage(src);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await jpeg(canvas);
  } finally { URL.revokeObjectURL(src); }
}
$('uploadBox').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  return addFiles(files);
};
async function addFiles(files) {
  if (busy || !files.length || photos.length >= 12) return;
  if (files.length + photos.length > 12) {
    files.length = 12 - photos.length;
    setTimeout(() => toast('最多 12 张，超出的照片未添加'), 0);
  }
  busy = '正在读取照片…';
  change();
  selected = photos.length;
  try {
    for (const file of files) {
      try {
        const base = await compress(file);
        photos.push({base, view: base});
      } catch { photos.push({}); }
    }
  } finally {
    const failed = photos.findIndex(p => !p.view);
    if (failed >= 0) selected = failed;
    busy = '';
    renderAlbum();
    paint();
  }
}

// 裁剪一直从原始压缩图取样。还原时可复用原图的上传结果。
const dialog = $('cropper'), canvas = $('cropCanvas'), zoom = $('zoom');
let source, cx, cy, drag, scale;
function drawCrop() {
  scale = Math.max(canvas.width / source.width, canvas.height / source.height) * +zoom.value;
  const w = canvas.width / scale, h = canvas.height / scale;
  cx = Math.max(w/2, Math.min(source.width - w/2, cx));
  cy = Math.max(h/2, Math.min(source.height - h/2, cy));
  canvas.getContext('2d').drawImage(source, cx - w/2, cy - h/2, w, h, 0, 0, canvas.width, canvas.height);
}
function setRatio(button) {
  all('[data-ratio]').forEach(b => b.setAttribute('aria-pressed', String(button === b)));
  const ratio = +button.dataset.ratio || source.width / source.height;
  canvas.width = Math.max(1, Math.round(1280 * Math.min(1, ratio)));
  canvas.height = Math.max(1, Math.round(1280 * Math.min(1, 1 / ratio)));
  zoom.value = 1;
  cx = source.width / 2;
  cy = source.height / 2;
  drawCrop();
}
$('crop').onclick = async () => {
  const p = photos[selected];
  if (busy || !p?.base) return;
  try {
    const image = await loadImage(p.base.src);
    if (p !== photos[selected] || busy || dialog.open) return;
    source = image;
    setRatio(document.querySelector('[data-ratio]'));
    dialog.showModal();
  } catch { toast('无法裁剪这张照片，请重新选择。'); }
};
all('[data-ratio]').forEach(b => b.onclick = () => setRatio(b));
canvas.onpointerdown = e => {
  if (drag) return;
  canvas.setPointerCapture(e.pointerId);
  drag = {x:e.clientX, y:e.clientY, id:e.pointerId};
};
canvas.onpointermove = e => {
  if (!drag || e.pointerId !== drag.id) return;
  cx -= (e.clientX - drag.x) * canvas.width / canvas.clientWidth / scale;
  cy -= (e.clientY - drag.y) * canvas.height / canvas.clientHeight / scale;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drawCrop();
};
canvas.onlostpointercapture = () => { drag = null; };
zoom.oninput = drawCrop;
$('cancelCrop').onclick = () => dialog.close();
dialog.onclose = () => { source = drag = null; };
$('applyCrop').onclick = async () => {
  const p = photos[selected];
  $('applyCrop').disabled = true;
  try {
    const next = await jpeg(canvas);
    if (!dialog.open || photos[selected] !== p) { URL.revokeObjectURL(next.src); return; }
    if (p.view !== p.base) URL.revokeObjectURL(p.view.src);
    p.view = next;
    dialog.close();
    renderAlbum();
    change();
  } catch { dialog.close(); toast('裁剪失败，已保留原图。'); }
  finally { $('applyCrop').disabled = false; }
};

$('previewBtn').onclick = $('try').onclick = () => {
  if (busy || unreadable()) return;
  try { previewCard({...fields(), photos: photos.map(p => p.view.src)}); }
  catch (e) { toast(e.message || '无法试玩，请重试。'); }
};

function qrFailed() {
  $('qrimg').hidden = true;
  $('qrimg').removeAttribute('src');
  text('qrHint', link ? '二维码生成失败，请复制链接分享。' : '');
}
$('qrimg').onerror = qrFailed;
function reveal(url) {
  link = url;
  generatedWith = signature();
  outdated = false;
  text('feedback', '');
  text('linkbox', link);
  text('photoNote', $('pwd').value ? '请将打开密码和链接分开发送。' : '请只与信任的人分享链接或二维码。');
  $('result').hidden = false;
  $('shareBtn').hidden = !navigator.share;
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    const cells = qr.getModuleCount() + 8;
    const pixels = Math.max(1, Math.floor(228 / cells));
    $('qrimg').style.width = 'min(' + (cells * pixels + 18) + 'px,100%)';
    $('qrimg').src = qr.createDataURL(8, 32);
    $('qrimg').hidden = false;
    text('qrHint', '长按保存二维码，或直接复制链接分享。');
  } catch { qrFailed(); }
  $('resultTitle').focus({preventScroll:true});
  $('result').scrollIntoView({block:'start'});
}
$('generateBtn').onclick = async () => {
  if (busy || unreadable() || !validPassword() || link) return;
  const code = $('code').value.trim();
  if (pending() && !code) {
    text('feedback', '生成照片贺卡需要制作码。可以先点「试玩」。');
    $('code').focus();
    return;
  }
  const started = signature();
  clearTimeout(toastTimer);
  text('toast','');
  text('feedback', '');
  try {
    for (const p of photos) {
      if (p.view.id) continue;
      busy = '正在上传 ' + (photos.length - pending() + 1) + '/' + photos.length + '…';
      paint();
      const id = await uploadPhoto(p.view.blob, code);
      if (typeof id !== 'string' || !id.trim()) throw new Error('这张照片没有上传成功，请重试。');
      p.view.id = id;
      renderAlbum();
    }
    if (pending() || started !== signature()) throw new Error('内容有变化，请重新生成。');
    busy = '正在生成…';
    paint();
    const url = await createCard({...fields(), photos: photos.map(p => p.view.id), pwd: $('pwd').value});
    if (started !== signature()) throw new Error('内容有变化，请重新生成。');
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) throw new Error('暂未收到分享链接，请重试。');
    reveal(url);
  } catch (e) {
    if (e.kind === 'expired') {
      // Temporary uploads expire after a day. The compressed blobs remain available locally.
      for (const p of photos) {
        if (p.base) delete p.base.id;
        if (p.view) delete p.view.id;
      }
    }
    text('feedback', e.kind === 'expired' ? '之前上传的照片已过期，再点一次生成即可重新上传。' : e.message || '生成失败，请稍后重试。');
    $('feedback').scrollIntoView({block:'nearest'});
  } finally {
    busy = '';
    renderAlbum();
    paint();
  }
};
function currentLink() {
  if (link && signature() === generatedWith) return link;
  change();
  return '';
}
$('copyBtn').onclick = async () => {
  const url = currentLink();
  if (!url) return;
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch {
    if (url !== currentLink()) return;
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.readOnly = true;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.append(ta);
    ta.select();
    try { copied = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  toast(url !== currentLink() ? '内容已变更，请重新复制。' : copied ? '链接已复制' : '复制失败，请长按链接手动复制。');
};
$('shareBtn').onclick = async () => {
  const url = currentLink();
  if (!url) return;
  try { await navigator.share({title:'陪我倒数吧，送你一场跨年烟花', url}); }
  catch (e) { if (e.name !== 'AbortError') toast('分享失败，请复制链接。'); }
};
window.addEventListener('pageshow', () => {
  if (link && generatedWith !== signature()) change();
  else paint();
});

change();
renderAlbum();
let show;
import('./fireworks.js').then(({createShow}) => {
  const canvas = $('fireworks');
  show = createShow(canvas, {theme});
  // The preview dialog runs its own fireworks. Stop the background canvas while it is covered.
  function refresh() {
    const paused = document.hidden || !!document.querySelector('dialog[open]') ||
      canvas.getBoundingClientRect().bottom <= 0;
    show.setAuto?.(paused ? 'off' : 'intro');
  }
  const observe = new MutationObserver(refresh);
  observe.observe(document.body, {subtree:true, attributeFilter:['open']});
  if ('IntersectionObserver' in window) new IntersectionObserver(refresh).observe(canvas);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pagehide',e=>{
    if (!e.persisted) {observe.disconnect();show.destroy();}
  });
}).catch(()=>{ /* The editor and night scene can still be used offline. */ });
