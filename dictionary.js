// Bayna Yadayk dictionary (المعجم العربي بين يديك): search + browse logic. Pure functions, unit tested.
// Data files (public/): dictionary.json {entries:[{id,h,n,t,p,pl,see,s:[{d,e:[]}],pg,u}]} and
// dictionary-keys.json {normalizedKey:[entryId]} (headword, present form, masdar, plural).
const TASH=/[ً-ٰٟـۖ-ۭ]/g;
export const LETTERS=['ا','ب','ت','ث','ج','ح','خ','د','ذ','ر','ز','س','ش','ص','ض','ط','ظ','ع','غ','ف','ق','ك','ل','م','ن','ه','و','ي'];
export function normalizeArabic(s){
  return String(s??'').replace(TASH,'').replace(/[إأآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
    .replace(/[^ء-ي ]/g,'').replace(/\s+/g,' ').trim();
}
export function letterOf(entry){ const c=(entry?.n||'')[0]||''; return c==='ء'?'ا':c; }
export function createIndex(entries,keys){
  const byLetter=new Map(); for(const e of entries){ const l=letterOf(e); if(!byLetter.has(l)) byLetter.set(l,[]); byLetter.get(l).push(e); }
  const sorted=Object.keys(keys).sort();
  return {entries,keys,byLetter,sortedKeys:sorted,byId:entries};
}
const PREFIXES=['وال','فال','بال','كال','لل','ال','و','ف','ب','ل','ك','س'];
const SUFFIXES=['هما','كما','هم','هن','كم','كن','ها','نا','ون','ين','ان','ات','ه','ك','ي','ا','ت','ه'];
export function candidateStems(q){
  const plain=new Set(), variants=new Set(); const add=(set,s)=>{ if(s&&s.length>=2&&s!==q) set.add(s); };
  const pre=['',...PREFIXES.filter(p=>q.startsWith(p)&&q.length-p.length>=2)];
  for(const p of pre){ const base=q.slice(p.length); add(plain,base);
    for(const s of SUFFIXES) if(base.endsWith(s)&&base.length-s.length>=2){ const b=base.slice(0,-s.length); add(plain,b); add(variants,b+'ه'); add(variants,b+'ي'); }
  }
  const byLen=(x,y)=>y.length-x.length;
  return [...[...plain].sort(byLen),...[...variants].filter(v=>!plain.has(v)).sort(byLen)];
}
// Returns [{entry, reason}] reason: exact | form | stem | prefix
export function searchDictionary(index,query,limit=40){
  const q=normalizeArabic(query); if(!q||!/[ء-ي]/.test(q)) return [];
  const seen=new Set(), out=[];
  const push=(id,reason)=>{ if(seen.has(id)||out.length>=limit) return; const e=index.byId[id]; if(!e) return; seen.add(id); out.push({entry:e,reason}); };
  const byRank=(key)=>[...(index.keys[key]||[])].sort((a,b)=>((index.byId[a].n===key)?0:1)-((index.byId[b].n===key)?0:1));
  for(const id of byRank(q)){ const e=index.byId[id]; push(id,e.n===q?'exact':'form'); }
  if(out.length===0) for(const s of candidateStems(q)) for(const id of byRank(s)) push(id,'stem');
  // prefix matches on any key
  if(q.length>=2&&out.length<limit){
    const ks=index.sortedKeys; let lo=0,hi=ks.length; while(lo<hi){ const m=(lo+hi)>>1; if(ks[m]<q) lo=m+1; else hi=m; }
    for(let i=lo;i<ks.length&&ks[i].startsWith(q)&&out.length<limit;i++) for(const id of index.keys[ks[i]]) push(id,'prefix');
  }
  return out;
}
export function entriesForLetter(index,letter){ return index.byLetter.get(letter)||[]; }
// Splits text into Arabic word tokens (with their vowels) and everything else, so each word can be tappable.
export function splitArabicTokens(text){
  const re=/[ء-يٱً-ٰٟـ]+/g; const out=[]; let last=0,m; const s=String(text??'');
  while((m=re.exec(s))){ if(m.index>last) out.push({text:s.slice(last,m.index),word:false}); out.push({text:m[0],word:true}); last=m.index+m[0].length; }
  if(last<s.length) out.push({text:s.slice(last),word:false}); return out;
}
let _promise=null;
export function loadDictionary(fetchFn=(typeof fetch!=='undefined'?fetch:null)){
  if(_promise) return _promise;
  _promise=(async()=>{
    const [a,b]=await Promise.all([fetchFn('/dictionary.json'),fetchFn('/dictionary-keys.json')]);
    if(!a.ok||!b.ok) throw new Error('Could not load the dictionary');
    const [d,k]=await Promise.all([a.json(),b.json()]); return createIndex(d.entries,k);
  })().catch(e=>{ _promise=null; throw e; });
  return _promise;
}
