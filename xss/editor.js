'use strict';

function statusId(raw) {
  const value=raw.trim();
  try {
    const url=new URL(/^https?:\/\//i.test(value) ? value : 'https://'+value);
    if (url.username || url.password || url.port ||
        !/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/.test(url.hostname)) return null;
    return url.pathname.match(/^\/(?:[a-z0-9_]{1,15}|i\/web)\/status(?:es)?\/([1-9]\d{0,19})(?:\/(?:photo|video)\/\d+)?\/?$/i)?.[1] || null;
  } catch { return null }
}

const timeFormat=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
const dayFormat=new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'short',year:'numeric'});
function normalize(data) {
  const author=data.author || {};
  const handle=author.screen_name || data.user_screen_name;
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle || '')) throw Error('Eksik kullanıcı bilgisi.');
  const date=new Date(data.created_timestamp ? data.created_timestamp*1000 : data.created_at || data.date);
  const items=data.media?.all || data.media_extended ||
    [...(data.media?.photos || []),...(data.media?.videos || [])];
  const urls=items.slice(0,4).map(item=>item.type==='photo' || item.type==='image'
    ? item.url : item.thumbnail_url || item.thumbnail);
  let text=String(data.text || '').trim();
  // Early Twitter photos were appended to the tweet as an http://t.co link.
  if (urls.length) text=text.replace(/(?:^|\s)http:\/\/t\.co\/[a-z0-9]+$/i,'').trimEnd();
  const poll=data.poll?.choices?.map(choice=>'• '+choice.label).join('\n');
  return {
    name:String(author.name || data.user_name || handle).slice(0,160),
    handle, verified:author.verification?.verified===true || author.verified===true || author.is_blue_verified===true,
    avatarURL:author.avatar_url || data.user_profile_image_url, urls, images:[],
    text:[text,poll].filter(Boolean).join('\n\n'),
    date:isNaN(date) ? '' : timeFormat.format(date)+'  ·  '+dayFormat.format(date),
    stats:[data.replies,data.retweets,data.likes,data.views].map(x=>x==null ? null : Number(x))
  };
}

async function fetchPost(id,signal) {
  const services=['https://api.fxtwitter.com/status/','https://api.vxtwitter.com/i/status/'];
  let missing=false;
  for (const prefix of services) {
    const request=new AbortController();
    const cancel=()=>request.abort();
    if (signal.aborted) throw Error('İptal edildi.');
    signal.addEventListener('abort',cancel);
    const timeout=setTimeout(cancel,7600);
    try {
      const response=await fetch(prefix+id,{signal:request.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if (!response.ok) {
        if ([401,404].includes(response.status)) missing=true;
        continue;
      }
      const json=await response.json();
      const raw=json.tweet || json;
      const receivedId=raw.id || raw.tweetID;
      if (receivedId && String(receivedId)!==id) continue;
      const post=normalize(raw);
      const quote=raw.quote || raw.qrt;
      if (quote?.author || quote?.user_screen_name) post.quote=normalize(quote);
      if (post.text || post.urls.length || post.quote) return post;
    } catch { /* Try the next public provider. */ }
    finally { clearTimeout(timeout); signal.removeEventListener('abort',cancel) }
  }
  throw Error(missing ? 'Gönderi bulunamadı. Silinmiş veya gizli olabilir.' :
    'Gönderiye şu an erişilemiyor. Bağlantını kontrol edip tekrar dene.');
}

function loadImage(src) {
  if (typeof src!=='string' || !/^https:\/\/pbs\.twimg\.com\//i.test(src)) return Promise.resolve(null);
  return new Promise(resolve=>{
    const img=new Image();
    img.crossOrigin='anonymous';
    img.referrerPolicy='no-referrer';
    function finish(image) {
      clearTimeout(timer);
      img.onload=img.onerror=null;
      resolve(image);
    }
    const timer=setTimeout(()=>{ finish(null); img.removeAttribute('src') },8000);
    img.onload=()=>finish(img);
    img.onerror=()=>finish(null);
    img.src=src;
  });
}

async function loadAssets(post) {
  const [avatar,...images]=await Promise.all([post.avatarURL,...post.urls].map(loadImage));
  post.avatar=avatar;
  post.images=images.filter(Boolean);
  return post.images.length!==post.urls.length || (!!post.avatarURL && !avatar);
}

const $=id=>document.getElementById(id);
const panel=$('options'), canvas=$('output'), linkField=$('link');
const sample={
  sample:true, name:'Deniz Yılmaz', handle:'ornek', verified:false,
  text:'İstanbul’da en sevdiğim şey, bir kıtadan diğerine geçerken çay içebiliyor olmak. ☕️',
  date:'18:42  ·  12 Eyl 2026', stats:[38,124,2841,98600], images:[]
};
let current=sample, request, toastTimer, frame, valid=false;
const custom=$('custom'), colorLabel=custom.parentElement;
palettes.forEach((palette,index)=>{
  const label=document.createElement('label');
  label.title=palette[0];
  label.className='swatch'+(palette.length===1 ? ' check' : '');
  const input=document.createElement('input');
  input.type='radio'; input.name='background'; input.value=index;
  input.setAttribute('aria-label',palette[0]);
  input.defaultChecked=index===0;
  const tile=document.createElement('canvas');
  tile.width=132; tile.height=96;
  backdrop(tile,palette);
  const tick=document.createElementNS('http://www.w3.org/2000/svg','svg');
  tick.innerHTML='<use href="#tick"/>';
  tick.setAttribute('aria-hidden','true');
  label.append(input,tile,tick);
  $('colors').insertBefore(label,colorLabel);
});

function notify(message) {
  clearTimeout(toastTimer);
  $('toast').textContent=message;
  toastTimer=setTimeout(()=>$('toast').textContent='',3300);
}
function feedback(message='',error=false) {
  $('feedback').textContent=message;
  $('feedback').classList.toggle('error',error);
}
function updateButtons() {
  $('download').disabled=$('clipboard').disabled=!valid || !!request;
  $('create').disabled=!!request;
  $('create').querySelector('span').textContent=request ? 'Bekle…' : 'Oluştur';
  document.querySelector('.loading').hidden=!request;
}
function draw() {
  cancelAnimationFrame(frame);
  const fields=panel.elements, pad=Number($('pad').value);
  $('amount').textContent='%'+pad;
  $('pad').style.setProperty('--p',((pad-2)/22*100)+'%');
  const palette=palettes[fields.background.value] || ['Özel',custom.value];
  const options={theme:fields.theme.value,ratio:fields.ratio.value,pad,palette};
  for (const key of ['date','stats','media','shadow','logo']) options[key]=$(key).checked;
  try {
    render(canvas,current,options);
    valid=true;
    canvas.hidden=false;
    canvas.classList.toggle('check',palette.length===1);
    canvas.setAttribute('aria-label',current.name+' @'+current.handle+' — '+current.text+
      (current.quote ? ' · Alıntı: '+current.quote.name+' @'+current.quote.handle+' — '+current.quote.text : ''));
    $('size').textContent=canvas.width+' × '+canvas.height+' px';
    $('caption').textContent=current.sample ? 'Örnek gönderi' : '@'+current.handle;
    $('mediaRow').hidden=!(current.images.length || current.quote?.images.length);
    $('problem').hidden=true;
  } catch (e) {
    valid=false;
    canvas.hidden=true;
    $('caption').textContent=current.sample ? 'Örnek gönderi' : '@'+current.handle;
    $('size').textContent='—';
    $('problem').hidden=false;
    $('problem').textContent=e.message;
  }
  updateButtons();
}
function scheduleDraw() {
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(draw);
}
panel.addEventListener('input',event=>{
  if (event.target===custom) {
    for (const option of panel.querySelectorAll('[name=background]')) option.checked=false;
    colorLabel.style.background=custom.value;
    colorLabel.classList.add('selected');
  } else if (event.target.name==='background') colorLabel.classList.remove('selected');
  scheduleDraw();
});
panel.addEventListener('reset',()=>{
  colorLabel.classList.remove('selected');
  colorLabel.style.background='';
  scheduleDraw();
});
$('source').addEventListener('submit',async event=>{
  event.preventDefault();
  const id=statusId(linkField.value);
  if (!id) {
    feedback('Bir X gönderi bağlantısı gir. Örnek: x.com/kullanici/status/123456789',true);
    linkField.focus();
    return;
  }
  request?.abort();
  const pending=new AbortController();
  request=pending;
  feedback();
  updateButtons();
  try {
    const post=await fetchPost(id,pending.signal);
    if (pending.signal.aborted) return;
    const incomplete=await Promise.all([loadAssets(post),post.quote && loadAssets(post.quote)]);
    if (pending.signal.aborted) return;
    if (!post.text && !post.images.length && !post.quote) throw Error('Gönderinin medyası yüklenemedi. Tekrar dene.');
    if (!post.text && !post.quote) $('media').checked=true;
    current=post;
    current.id=id;
    if (incomplete.some(Boolean)) feedback('Bazı görseller yüklenemedi. İndirmeden önce önizlemeyi kontrol et.');
    draw();
  } catch(e) {
    if (!pending.signal.aborted) feedback(e.message+' Önizleme değişmedi.',true);
  } finally {
    if (request===pending) { request=null; updateButtons() }
  }
});
linkField.addEventListener('paste',event=>{
  const value=event.clipboardData?.getData('text/plain')?.trim();
  if (!value || !statusId(value)) return;
  event.preventDefault();
  linkField.value=value;
  linkField.dispatchEvent(new Event('input'));
  $('source').requestSubmit();
});
linkField.addEventListener('input',()=>{
  request?.abort(); request=null; updateButtons(); feedback();
});
$('paste').onclick=async()=>{
  try {
    linkField.value=(await navigator.clipboard.readText()).trim();
    linkField.dispatchEvent(new Event('input'));
    $('source').requestSubmit();
  } catch {
    linkField.focus(); linkField.select(); notify('Bağlantıyı alana elle yapıştırabilirsin.');
  }
};
function png() {
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error('PNG')),'image/png'));
}
$('download').onclick=async()=>{
  const filename='XSS-'+(current.id || 'ornek')+'.png';
  try {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(await png());
    a.download=filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  } catch { notify('Görsel oluşturulamadı. Farklı bir boyut dene.') }
};
$('clipboard').hidden=!(window.ClipboardItem && navigator.clipboard?.write);
$('clipboard').onclick=async()=>{
  try {
    await navigator.clipboard.write([new ClipboardItem({'image/png':png()})]);
    notify('Görsel kopyalandı.');
  } catch { notify('Kopyalanamadı. PNG olarak indirebilirsin.') }
};
$('help').onclick=()=>$('guide').showModal();
$('appearance').onclick=()=>{
  const dark=document.documentElement.classList.toggle('night');
  const label=dark ? 'Açık arayüze geç' : 'Koyu arayüze geç';
  $('appearance').title=label;
  $('appearance').setAttribute('aria-label',label);
  $('appearance').querySelector('use').setAttribute('href',dark?'#sun':'#moon');
};
if (matchMedia('(prefers-color-scheme: dark)').matches) $('appearance').click();
if (matchMedia('(max-width:580px)').matches) linkField.placeholder='X bağlantısını yapıştır';
draw();
