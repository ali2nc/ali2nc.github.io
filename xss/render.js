'use strict';

// The thumbnails, preview and export use the same palette and drawing code.
const palettes = [
  ['Boğaz', '#70b3ff','#c8eaff','#a392ff','#ffe0d1','#afa5ff','#4966eb','#16358c'],
  ['Gün batımı', '#ff877b','#ffdda1','#fd6b90','#ffb799','#fc6a88','#cf467d','#5e2d72'],
  ['Lavanta', '#a08de7','#e5ddff','#e49bfc','#ffdcf2','#bb8cff','#8855d4','#392978'],
  ['Nane', '#23aeaf','#a0f5ee','#8bdfac','#ecffbc','#51cfa9','#009194','#104154'],
  ['Gece', '#141632','#343366','#39328e','#6367d2','#343975','#191d40','#0a0b1f'],
  ['Kum', '#e1c7aa','#fff5df','#e9c8bb','#fff1d9','#e0bc9b','#b7947d','#835d52'],
  ['Beyaz','#ffffff'], ['Siyah','#101114'], ['Şeffaf']
];

function backdrop(canvas, palette) {
  const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const colors = palette.slice(1);
  if (!colors.length) return;
  if (colors.length === 1) {
    c.fillStyle = colors[0];
    c.fillRect(0, 0, w, h);
    return;
  }
  // Curved bands with a little grain to avoid posterization.
  const rgb = colors.map(hex => hex.slice(1).match(/../g).map(x => parseInt(x,16)));
  const pixels = c.createImageData(w,h), data = pixels.data;
  let seed = 8799, p = 0;
  for (let y=0; y<h; y++) {
    const v = y / h;
    for (let x=0; x<w; x++) {
      const u = x / w;
      const edge = .91 - .44*u - .12*Math.sin(4.8*u+.3);
      const ripple = v-edge;
      const t = Math.min(6, Math.max(0, ripple < 0
        ? 3.55 + ripple*3.9 + .44*u + .22*Math.sin(5*u+4*v)
        : 3.55 + .44*u + .22*Math.sin(5*u+4*v) + 2.2*Math.pow(ripple,.52) + .7*ripple));
      const i=Math.min(5,Math.floor(t)), f=t-i;
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const grain = (seed / 4294967296 - .5)*10;
      for(let k=0;k<3;k++) data[p++] = rgb[i][k]*(1-f)+rgb[i+1][k]*f+grain;
      data[p++]=255;
    }
  }
  c.putImageData(pixels,0,0);
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('tr') : null;
function graphemes(str) {
  return segmenter ? Array.from(segmenter.segment(str), part=>part.segment) : Array.from(str);
}
function wrap(c, text, width) {
  const lines=[];
  if (!text) return lines;
  for (const paragraph of text.split(/\r?\n/)) {
    let line='';
    for (const word of paragraph.match(/\S+|[^\S\n]+/gu) || []) {
      if (c.measureText(line+word).width <= width) {
        line+=word;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line=word.trimStart();
      if (c.measureText(line).width > width) {
        const parts=graphemes(line);
        line='';
        for (const part of parts) {
          if (line && c.measureText(line+part).width>width) {
            lines.push(line);
            line='';
          }
          line+=part;
        }
      }
    }
    lines.push(line.trimEnd());
    if (lines.length>220) throw Error('Bu gönderi tek bir görsele sığmayacak kadar uzun.');
  }
  return lines;
}

function fitLabel(c, text, width) {
  if (c.measureText(text).width <= width) return text;
  const parts=graphemes(text);
  while (parts.length && c.measureText(parts.join('')+'…').width>width) parts.pop();
  return parts.join('')+'…';
}

function box(c,x,y,w,h,r,fill) {
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  if (fill) { c.fillStyle=fill; c.fill() }
}

function imageCover(c,img,x,y,w,h,r) {
  c.save();
  box(c,x,y,w,h,r);
  c.clip();
  const scale=Math.max(w/img.width,h/img.height);
  const iw=img.width*scale, ih=img.height*scale;
  c.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
  c.restore();
}

function avatar(c,post,x,y,size=52) {
  if (post.avatar) return imageCover(c,post.avatar,x,y,size,size,size/2);
  c.save();
  c.translate(x,y);
  c.scale(size/52,size/52);
  box(c,0,0,52,52,26,'#275deb');
  c.clip();
  if (post.sample) {
    const sky=c.createLinearGradient(0,0,0,45);
    sky.addColorStop(0,'#547ca8'); sky.addColorStop(.55,'#ffc294'); sky.addColorStop(1,'#f37b52');
    c.fillStyle=sky; c.fillRect(0,0,52,52);
    box(c,27,14,12,12,6,'#fff6cb');
    c.fillStyle='#674353'; c.fill(new Path2D('M0 16L12 25 17 24 26 32 52 21V52H0Z'));
    c.fillStyle='#1b2c44'; c.fill(new Path2D('M0 29L12 32 20 38 39 29 52 27V52H0Z'));
    c.fillStyle='#0c1828'; c.fill(new Path2D('M0 33L16 40 33 43 52 36V52H0Z'));
  } else {
    c.textAlign='center';
    write(c,graphemes(post.name)[0] || '@',26,35,24,'white',650);
  }
  c.restore();
}

function setFont(c,size,weight=400) {
  c.font=weight+' '+size+'px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif';
}
function write(c,str,x,y,size,color,weight) {
  setFont(c,size,weight);
  c.fillStyle=color;
  c.fillText(str,x,y);
}

const icons=[
  'M20.5 11a8.5 8.5 0 0 1-8.5 8.5H9L4 22l1-6a8.5 8.5 0 1 1 15.5-5Z',
  'M2 8l4-4 4 4M6 4v12q0 3 3 3h4m9-3-4 4-4-4m4 4V8q0-3-3-3h-4',
  'M12 21C8 18 2 14 2 8.7 2 3 9 1 12 6c3-5 10-3 10 2.7C22 14 16 18 12 21Z',
  'M4 21V12M10 21V3M16 21V8M22 21V15'
];
const compact = new Intl.NumberFormat('tr-TR',{notation:'compact', maximumFractionDigits:1});
function metrics(c,stats,x,y,width,color) {
  const available=stats.map((n,i)=>({n,i})).filter(({n})=>Number.isFinite(n));
  available.forEach(({n,i},j)=>{
    const label=compact.format(n);
    setFont(c,15,500);
    const left = x+(width-27-c.measureText(label).width)*j/Math.max(1,available.length-1);
    c.save(); c.translate(left,y); c.scale(.85,.85);
    c.lineJoin='round'; c.lineCap='round'; c.strokeStyle=color; c.lineWidth=1.9;
    c.stroke(new Path2D(icons[i])); c.restore();
    write(c,label,left+27,y+16,15,color,500);
  });
}

function mediaHeight(images,width) {
  if (!images.length) return 0;
  const img=images[0];
  return images.length===1 ? Math.min(width*1.6,width*img.height/img.width) : width*.63;
}
function photos(c,images,x,y,w,h) {
  const n=images.length;
  c.save(); box(c,x,y,w,h,16); c.clip();
  images.forEach((img,i)=>{
    const col=n===3 ? Number(i>0) : i%2;
    const row=n===3 ? Number(i===2) : Math.floor(i/2);
    const iw=n===1 ? w : (w-4)/2, ih=n<3 || (n===3 && !i) ? h : (h-4)/2;
    imageCover(c,img,x+col*(iw+4),y+row*(ih+4),iw,ih,0);
  });
  c.restore();
}

// Measure in card coordinates first. Fixed ratios scale the whole card to fit.
let backgroundCache;
function render(canvas,post,options) {
  const c=canvas.getContext('2d');
  const width=560, inset=28, inside=width-inset*2;
  const dark=options.theme==='dark', glass=options.theme==='glass';
  const ink=dark?'#f5f6f8':'#11151d', muted=dark?'#a8b4c3':'#5c6878';
  const line=dark?'#333c46':'#17244325';
  const images=options.media ? post.images : [];
  const mediaH=mediaHeight(images,inside);
  const showDate=options.date && post.date;
  const showStats=options.stats && post.stats.some(Number.isFinite);
  const quote=post.quote;
  setFont(c,22);
  const lines=wrap(c,post.text,inside-1);
  setFont(c,17);
  const quoted=quote ? wrap(c,quote.text,inside-34) : [];
  const quoteImages=quote && options.media ? quote.images : [];
  const qMediaH=mediaHeight(quoteImages,inside-32);
  const qHeader=56, qTextHeight=quoted.length*24;
  const qImageGap=qMediaH && qTextHeight ? 12 : 0;
  const qHeight=quote ? qHeader+qTextHeight+qImageGap+qMediaH+16 : 0;
  const contentH=(lines.length ? 19+31*lines.length : 0)+(mediaH ? 16+mediaH : 0)+(quote ? 16+qHeight : 0);
  if (!contentH) throw Error('Gönderinin içeriği görünmüyor. Medyayı aç veya başka bir gönderi dene.');
  const height=28+52+contentH+(showDate ? 37 : 0)+(showStats ? 59 : 0)+25;
  const margin=options.pad/100;
  const auto=options.ratio==='auto';
  const w=width/(1-2*margin);
  const h=auto ? height+(w-width) : w/Number(options.ratio);
  const scale=auto ? 1 : Math.min(1,h*(1-2*margin)/height);
  const outputWidth=auto ? Math.min(1800,Math.floor(6000*w/h)) : h>w ? 1440 : 1920;
  const outputHeight=Math.round(outputWidth*h/w);
  if (outputWidth/w*scale<.72 || contentH>5200) throw Error('Gönderi bu orana sığmıyor. Oto oranını seç veya kenar boşluğunu azalt.');
  canvas.width=outputWidth; canvas.height=outputHeight;
  c.imageSmoothingQuality='high';
  const palette=options.palette;
  const key=palette.join('/')+outputWidth+'x'+outputHeight;
  if (backgroundCache?.key!==key) {
    const bg=document.createElement('canvas');
    bg.width=Math.min(1152,outputWidth); bg.height=Math.min(1800,outputHeight);
    backdrop(bg,palette);
    backgroundCache={key,bg};
  }
  c.drawImage(backgroundCache.bg,0,0,outputWidth,outputHeight);
  c.scale(outputWidth/w,outputHeight/h);
  c.translate((w-width*scale)/2,(h-height*scale)/2);
  c.scale(scale,scale);
  c.save();
  if (options.shadow) {
    const unit=outputWidth/w*scale;
    c.shadowColor='#0b153545'; c.shadowBlur=unit*34; c.shadowOffsetY=unit*15;
  }
  box(c,0,0,width,height,24,dark?'#14191f':glass?'rgba(255,255,255,.72)':'#fff');
  c.restore();
  c.strokeStyle=glass?'#ffffffdc':dark?'#ffffff19':'#0000000e';
  c.lineWidth=glass?2:1; c.stroke();
  avatar(c,post,inset,28);
  setFont(c,20,700);
  const name=fitLabel(c,post.name,inside-140);
  write(c,name,inset+66,50,20,ink,700);
  if (post.verified) {
    const x=inset+66+c.measureText(name).width+16;
    c.save(); c.translate(x,43); c.fillStyle='#1d9bf0';
    c.beginPath();
    for (let i=0;i<24;i++) {
      const a=i*Math.PI/12, r=i%2 ? 9.2 : 11;
      c.lineTo(r*Math.cos(a),r*Math.sin(a));
    }
    c.closePath(); c.fill(); c.strokeStyle='white'; c.lineWidth=2;
    c.stroke(new Path2D('M-5 0l3 3 6-6')); c.restore();
  }
  write(c,'@'+post.handle,inset+66,73,17,muted);
  if (options.logo) {
    c.save(); c.translate(width-inset-28,32); c.fillStyle=ink;
    c.fill(new Path2D('M22 1H26L16 12.5 27 27H19L11.8 17.6 3.7 27H0L10 15.3 0 1H8.4L15 10ZM6.8 3.5H4.6L20.1 24.5H22.3Z'));
    c.restore();
  }
  let y=80;
  if (lines.length) {
    y+=19;
    for (const line of lines) {
      write(c,line,inset,y+23,22,ink);
      y+=31;
    }
  }
  if (mediaH) { y+=16; photos(c,images,inset,y,inside,mediaH); y+=mediaH }
  if (quote) {
    y+=16;
    box(c,inset,y,inside,qHeight,16); c.strokeStyle=line; c.lineWidth=1.5; c.stroke();
    const left=inset+16, nameX=left+42;
    avatar(c,quote,left,y+14,32);
    const handle='@'+quote.handle;
    setFont(c,15);
    const handleWidth=c.measureText(handle).width;
    setFont(c,16,700);
    const label=fitLabel(c,quote.name,inside-32-42-8-handleWidth);
    const handleX=nameX+c.measureText(label).width+8;
    write(c,label,nameX,y+36,16,ink,700);
    write(c,handle,handleX,y+36,15,muted);
    quoted.forEach((str,i)=>write(c,str,left,y+qHeader+18+i*24,17,ink));
    if (qMediaH) photos(c,quoteImages,left,y+qHeader+qTextHeight+qImageGap,inside-32,qMediaH);
    y+=qHeight;
  }
  if (showDate) { y+=37; write(c,post.date,inset,y-3,16,muted) }
  if (showStats) {
    y+=18; c.fillStyle=line; c.fillRect(inset,y,inside,1);
    metrics(c,post.stats,inset,y+19,inside,muted);
  }
}
