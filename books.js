// Books: page analysis (find text lines and words on a page image) and the library bookkeeping.
// Pure functions so they can be unit tested; the screens live in Books.jsx.

export const STATUSES=['toread','reading','done'];
export const STATUS_LABEL={toread:'To read',reading:'Reading',done:'Done'};

// ---------- words saved from a book ----------
export const MAX_BOOK_WORDS=3000;
export function normalizeWords(raw){
  return (Array.isArray(raw)?raw:[]).filter(w=>w&&typeof w.ar==='string'&&w.ar.trim()).slice(-MAX_BOOK_WORDS).map(w=>({
    ar:w.ar.trim(),en:String(w.en||'').slice(0,160),page:Math.max(1,Number.parseInt(w.page,10)||1),t:Number(w.t)||0,deck:String(w.deck||''),cardId:String(w.cardId||'')}));
}
// add a saved word to a book (the same word on the same page is only listed once)
export function addBookWord(lib,id,w){
  return normalizeLibrary({books:lib.books.map(b=>{
    if(b.id!==id)return b;
    const cur=normalizeWords(b.words);const nw=normalizeWords([w]);if(!nw.length)return b;
    const dup=cur.some(x=>x.ar===nw[0].ar&&x.page===nw[0].page);
    return dup?b:{...b,words:[...cur,{...nw[0],t:nw[0].t||Date.now()}]};
  })});
}
export const removeBookWord=(lib,id,idx)=>normalizeLibrary({books:lib.books.map(b=>b.id===id?{...b,words:normalizeWords(b.words).filter((_,i)=>i!==idx)}:b)});

// ---------- roadmap: type (segment), level, order, favourite pages ----------
export const SEGMENTS=[['reading','Reading'],['course','Courses'],['nahw','Nahw'],['sarf','Sarf'],['balagha','Balagha'],['reference','Reference'],['sciences','Islamic sciences']];
export const SEG_KEYS=SEGMENTS.map(x=>x[0]);
export const LEVELS=['A2-B1','B1','B2','B2-C1','C1','C1-C2'];
export const normalizeFavs=raw=>[...new Set((Array.isArray(raw)?raw:[]).map(n=>Number.parseInt(n,10)).filter(n=>n>=1&&n<=5000))].sort((a,b)=>a-b);
// the books of one type, in the order you chose (then by level, then by when they were added)
export function rankedInSeg(lib,seg){
  return lib.books.filter(b=>(b.seg||'')===seg).sort((a,b)=>(a.rank||1e9)-(b.rank||1e9)||LEVELS.indexOf(a.level)-LEVELS.indexOf(b.level)||(a.addedAt||0)-(b.addedAt||0));
}
// renumber a type's books 1..n in the given id order
const renumber=(lib,ids)=>normalizeLibrary({books:lib.books.map(b=>{const i=ids.indexOf(b.id);return i<0?b:{...b,rank:i+1};})});
export function moveInSeg(lib,id,dir){            // dir: -1 up, +1 down, 'top' = read next
  const b=lib.books.find(x=>x.id===id); if(!b||!b.seg) return lib;
  const ids=rankedInSeg(lib,b.seg).map(x=>x.id); const i=ids.indexOf(id);
  if(dir==='top'){ids.splice(i,1);ids.unshift(id);}
  else{const j=i+dir; if(j<0||j>=ids.length) return lib; [ids[i],ids[j]]=[ids[j],ids[i]];}
  return renumber(lib,ids);
}
export function toggleFav(lib,id,page){
  return normalizeLibrary({books:lib.books.map(b=>{ if(b.id!==id) return b; const f=normalizeFavs(b.favs); return {...b,favs:f.includes(page)?f.filter(x=>x!==page):[...f,page]}; })});
}
const keyOf=t=>String(t||'').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g,'');
// Adds the roadmap list to the shelf without duplicating anything: a title already on the shelf (by its 'match' words)
// only receives its type, level and order. Returns {lib, added, matched}.
export function mergeRoadmap(lib,seed){
  let cur=lib,added=0,matched=0;
  for(const s of seed){
    const mk=keyOf(s.match||s.title);
    const have=cur.books.find(b=>keyOf(b.title)===keyOf(s.title)||keyOf(b.title).includes(mk)||(s.alt&&keyOf(b.title).includes(keyOf(s.alt))));
    const meta={seg:s.seg,level:s.level,rank:s.rank,why:s.why||'',author:s.author||undefined,link:s.link||undefined};
    if(have){ matched++; const patch={}; for(const k of ['seg','level','rank','why']) if(!have[k]) patch[k]=meta[k]; cur=updateBook(cur,have.id,patch); }
    else{ added++; cur=addBook(cur,{id:newBookId(),kind:'wish',title:s.title,author:s.author||'',link:s.link||'',note:s.note||'',seg:s.seg,level:s.level,rank:s.rank,why:s.why||'',status:s.status||'toread'}); }
  }
  return {lib:cur,added,matched};
}

// ---------- library ----------
export const emptyLibrary=()=>({v:1,books:[]});
export const newBookId=()=>'b'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
export function normalizeLibrary(raw){
  const books=Array.isArray(raw?.books)?raw.books:[];
  return {v:1,books:books.filter(b=>b&&typeof b.id==='string'&&b.id).map(b=>({
    id:b.id,kind:b.kind==='wish'?'wish':'book',title:String(b.title||'Untitled'),author:String(b.author||''),note:String(b.note||''),link:String(b.link||''),
    status:STATUSES.includes(b.status)?b.status:'toread',pageCount:Number.parseInt(b.pageCount,10)||0,lastPage:Number.parseInt(b.lastPage,10)||1,
    seg:SEG_KEYS.includes(b.seg)?b.seg:'',level:LEVELS.includes(b.level)?b.level:'',rank:Number(b.rank)||0,where:String(b.where||'').slice(0,200),favs:normalizeFavs(b.favs),why:String(b.why||'').slice(0,300),
    uploaded:Number.parseInt(b.uploaded,10)||0,words:normalizeWords(b.words),srcName:String(b.srcName||''),srcSize:Number(b.srcSize)||0,pageW:Number(b.pageW)||0,pageH:Number(b.pageH)||0,addedAt:Number(b.addedAt)||0,uploading:!!b.uploading}))};
}
export const addBook=(lib,b)=>normalizeLibrary({books:[...lib.books,{status:'toread',addedAt:Date.now(),...b}]});
export const updateBook=(lib,id,patch)=>normalizeLibrary({books:lib.books.map(b=>b.id===id?{...b,...patch}:b)});
export const removeBook=(lib,id)=>({...lib,books:lib.books.filter(b=>b.id!==id)});
export function booksByShelf(lib,shelf){
  if(shelf==='wishlist') return lib.books.filter(b=>b.kind==='wish');
  return lib.books.filter(b=>b.kind!=='wish'&&b.status===shelf);
}

// ---------- page analysis ----------
// data = RGBA pixels (Uint8ClampedArray) of a page image. Finds dark (black) text only: coloured pictures and
// headings are ignored. Returns lines top-to-bottom: [{y0,y1,x0,x1,words:[{x0,x1}]}] (words left-to-right by x).
export function analyzePage(data,w,h){
  const ink=(i,j)=>{const k=(j*w+i)*4;return (data[k]<115&&data[k+1]<115&&data[k+2]<135)?1:0;};
  const m0=Math.round(w*0.02), x0=m0, x1=w-m0;
  const minInk=Math.max(2,Math.round(w*0.004));
  const row=new Int32Array(h);
  for(let j=0;j<h;j++){let s=0;for(let i=x0;i<x1;i++)s+=ink(i,j);row[j]=s;}
  const minH=Math.max(6,Math.round(w*0.011)), mergeGap=1, maxH=Math.round(h*0.08);
  let bands=[],st=-1;
  for(let j=0;j<=h;j++){const on=j<h&&row[j]>=minInk; if(on&&st<0)st=j; if(!on&&st>=0){bands.push([st,j]);st=-1;}}
  const merged=[]; for(const b of bands){const l=merged[merged.length-1]; if(l&&b[0]-l[1]<=mergeGap) l[1]=b[1]; else merged.push([...b]);}
  const gapMin=Math.max(3,Math.round(w*0.0065)), wordMin=Math.max(3,Math.round(w*0.005));
  const lines=[];
  for(const [a,b] of merged){
    if(b-a<minH||b-a>maxH) continue; // too thin (noise) or too tall (a picture)
    const col=new Int32Array(w); for(let i=x0;i<x1;i++){let s=0;for(let j=a;j<b;j++)s+=ink(i,j);col[i]=s;}
    const words=[]; let s0=-1,gap=0;
    for(let i=x0;i<x1;i++){ if(col[i]>0){ if(s0<0)s0=i; gap=0; } else if(s0>=0){ gap++; if(gap>=gapMin){ words.push({x0:s0,x1:i-gap+1}); s0=-1; gap=0; } } }
    if(s0>=0) words.push({x0:s0,x1:x1});
    const ws=words.filter(x=>x.x1-x.x0>=wordMin); if(!ws.length) continue;
    lines.push({y0:a,y1:b,x0:ws[0].x0,x1:ws[ws.length-1].x1,words:ws});
  }
  return lines;
}
// Which line/word is at (x,y) of the page image? Returns {li,wi,line,word} or null when the tap isn't near text.
export function hitTest(lines,x,y){
  let best=null,bd=1e9;
  lines.forEach((l,li)=>{const hh=l.y1-l.y0, pad=hh*0.7; if(y<l.y0-pad||y>l.y1+pad) return; const d=Math.abs(y-(l.y0+l.y1)/2); if(d<bd){bd=d;best=li;}});
  if(best==null) return null;
  const line=lines[best]; let wi=-1,wd=1e9;
  line.words.forEach((wd0,i)=>{const d=x<wd0.x0?wd0.x0-x:x>wd0.x1?x-wd0.x1:0; if(d<wd){wd=d;wi=i;}});
  if(wi<0||wd>(line.y1-line.y0)*2) return null;
  return {li:best,wi,line,word:line.words[wi]};
}
// The region of the page to send to the AI for a line (whole line + padding), clipped to the page.
export function cropRect(line,w,h){
  const pv=Math.round((line.y1-line.y0)*0.35)+2, ph=Math.round(w*0.01);
  const x=Math.max(0,line.x0-ph), y=Math.max(0,line.y0-pv), r=Math.min(w,line.x1+ph), b=Math.min(h,line.y1+pv);
  return {x,y,w:r-x,h:b-y};
}

// ---------- annotations (per book, per page) ----------
// Coordinates are fractions of the PAGE WIDTH (both x and y), so notes stay put at any zoom or screen size.
export const PEN_COLORS=['#111111','#d32f2f','#1565c0','#2e7d32','#f57c00','#6a1b9a'];
export const HL_COLORS=['#ffeb3b','#76ff03','#ff80ab','#40c4ff','#ffab40'];
export const PEN_SIZES=[0.003,0.006,0.011];
export const HL_SIZES=[0.014,0.022,0.034];
export const TEXT_SIZES=[0.022,0.032,0.048];
export const FONTS=[
  {id:'sans',label:'Sans',css:'-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif'},
  {id:'serif',label:'Serif',css:'Georgia,"Times New Roman",serif'},
  {id:'hand',label:'Hand',css:'"Bradley Hand","Segoe Print","Comic Sans MS","Marker Felt",cursive'},
  {id:'arabic',label:'عربي',css:'"Geeza Pro","Noto Naskh Arabic","Traditional Arabic","Scheherazade New",serif'},
  {id:'mono',label:'Mono',css:'ui-monospace,Menlo,Consolas,monospace'},
];
export const emptyNotes=()=>({v:1,strokes:[],texts:[]});
const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
export function normalizeNotes(raw){
  const strokes=(Array.isArray(raw?.strokes)?raw.strokes:[]).filter(s=>s&&Array.isArray(s.pts)&&s.pts.length).map(s=>({
    id:String(s.id||''),t:s.t==='hl'?'hl':'pen',c:String(s.c||'#111111'),w:num(s.w,0.006),
    pts:s.pts.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map(p=>[+p[0],+p[1]])})).filter(s=>s.pts.length);
  const texts=(Array.isArray(raw?.texts)?raw.texts:[]).filter(t=>t&&typeof t.s==='string'&&t.s.trim()).map(t=>({
    id:String(t.id||''),x:num(t.x),y:num(t.y),s:t.s,c:String(t.c||'#111111'),f:FONTS.some(f=>f.id===t.f)?t.f:'sans',size:num(t.size,0.032)}));
  return {v:1,strokes,texts};
}
export const noteId=()=>'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
export const notesEmpty=n=>!n||(!n.strokes.length&&!n.texts.length);
// smooth SVG path through the sampled points
export function strokePath(pts){
  if(!pts.length)return '';
  const f=v=>+v.toFixed(5);
  if(pts.length===1)return `M${f(pts[0][0])} ${f(pts[0][1])}L${f(pts[0][0]+0.0001)} ${f(pts[0][1])}`;
  let d=`M${f(pts[0][0])} ${f(pts[0][1])}`;
  for(let i=1;i<pts.length-1;i++){const mx=(pts[i][0]+pts[i+1][0])/2,my=(pts[i][1]+pts[i+1][1])/2;d+=`Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;}
  const l=pts[pts.length-1];return d+`L${f(l[0])} ${f(l[1])}`;
}
function distSeg(px,py,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy;let t=L?((px-a[0])*dx+(py-a[1])*dy)/L:0;t=Math.max(0,Math.min(1,t));return Math.hypot(px-(a[0]+t*dx),py-(a[1]+t*dy));}
export function textBox(t){const lines=String(t.s).split('\n');const w=Math.max(...lines.map(l=>l.length),1)*t.size*0.6;return {x0:t.x,y0:t.y,x1:t.x+w,y1:t.y+lines.length*t.size*1.35};}
// remove every stroke / text note touched by an eraser of radius r at (x,y)
export function eraseAt(notes,x,y,r){
  const strokes=notes.strokes.filter(s=>{const rr=r+s.w/2;if(s.pts.length===1)return Math.hypot(x-s.pts[0][0],y-s.pts[0][1])>rr;
    for(let i=0;i<s.pts.length-1;i++)if(distSeg(x,y,s.pts[i],s.pts[i+1])<=rr)return false;return true;});
  const texts=notes.texts.filter(t=>{const b=textBox(t);return !(x>=b.x0-r&&x<=b.x1+r&&y>=b.y0-r&&y<=b.y1+r);});
  const changed=strokes.length!==notes.strokes.length||texts.length!==notes.texts.length;
  return {notes:changed?{...notes,strokes,texts}:notes,changed};
}
