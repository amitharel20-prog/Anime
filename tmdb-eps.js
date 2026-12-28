/* ---------- פרקים עם תמונה ותקציר (TMDB) ----------
   תוספת נפרדת: לא נוגעת ברשימות, בסטטוסים או בסימוני הצפייה.
   הנתונים נשמרים רק במטמון משלהם (localStorage: animeTracker.eps.v1) והמפתח ב-animeTracker.tmdbKey. */
(function(){
"use strict";
const LS_KEY="animeTracker.tmdbKey", LS_DATA="animeTracker.eps.v1";
const API="https://api.themoviedb.org/3", IMG="https://image.tmdb.org/t/p/w300";
const PAGE=30, TTL=7*24*3600e3;
const isEn=()=>typeof uiEn==="function"&&uiEn();
const T=(he,en)=>isEn()?en:he;
const E=s=>typeof esc==="function"?esc(s):String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const open=new Set();                 // אנימות שהאזור שלהן פתוח (עד שיוצאים מהאפליקציה)
const shown={};                       // כמה פרקים מוצגים לכל אנימה
const heOn={};                        // לכל אנימה: האם התקצירים מוצגים בעברית
const last={};                        // המצב האחרון שצויר, כדי לצייר מיד אחרי רענון המסך בלי קפיצה

window.tmdbHostOn=function(base,e){ const f=(base&&base.format)||(e&&e.format)||''; return f!=='MOVIE'&&!!getKey(); };
const bad=(n,cnt)=>!!cnt&&Math.abs(n-cnt)>Math.max(2,Math.round(cnt*0.05));
const hostEl=()=>document.querySelector('#tmx[data-host]');
function getKey(){ try{ return (localStorage.getItem(LS_KEY)||"").trim(); }catch(e){ return ""; } }
function setKey(k){ try{ if(k) localStorage.setItem(LS_KEY,k); else localStorage.removeItem(LS_KEY); }catch(e){} }
function readData(){ try{ const d=JSON.parse(localStorage.getItem(LS_DATA)||"{}"); return {map:d.map||{},cache:d.cache||{}}; }catch(e){ return {map:{},cache:{}}; } }
function writeData(d){
  try{
    const ks=Object.keys(d.cache); if(ks.length>40){ ks.sort((a,b)=>d.cache[a].t-d.cache[b].t).slice(0,ks.length-40).forEach(k=>delete d.cache[k]); }
    localStorage.setItem(LS_DATA,JSON.stringify(d));
  }catch(e){}
}
async function tm(path,params){
  const k=getKey(); if(!k) throw new Error("nokey");
  const u=new URL(API+path); Object.entries(params||{}).forEach(([a,b])=>u.searchParams.set(a,b));
  const opt={}; if(k.length>40){ opt.headers={Authorization:"Bearer "+k}; } else u.searchParams.set("api_key",k);
  const r=await fetch(u.toString(),opt);
  if(r.status===401) throw new Error("badkey");
  if(!r.ok) throw new Error("http"+r.status);
  return r.json();
}
function baseName(t){
  return String(t||"").replace(/\s*[:\-–]?\s*(\d+(st|nd|rd|th)\s+season|season\s*\d+|part\s*\d+|final season|cour\s*\d+|the final season)\s*$/i,"").replace(/\s+\d+$/,"").trim();
}
function seasonNumHint(titles){
  for(const t of titles){ if(!t) continue;
    let m=/(\d+)(?:st|nd|rd|th)\s+season/i.exec(t)||/season\s*(\d+)/i.exec(t); if(m) return +m[1];
    if(/final season/i.test(t)) return null; }
  return null;
}
const dayNum=(y,m,d)=>Date.UTC(y,(m||1)-1,d||1)/864e5;
function fitSlice(eps,base,cnt){
  const sd=base&&base.startDate&&base.startDate.year?dayNum(base.startDate.year,base.startDate.month,base.startDate.day):null;
  if(!sd||!cnt||!eps||!eps.length) return null;
  let bi=-1,bd=1e9;
  eps.forEach((x,i)=>{ if(!x.air) return; const p=x.air.split("-").map(Number); const d=Math.abs(dayNum(p[0],p[1],p[2])-sd); if(d<bd){ bd=d; bi=i; } });
  if(bi<0||bd>10) return null;
  const len=Math.min(cnt,eps.length-bi);
  return bad(len,cnt)?null:{offset:bi,len};
}
async function resolve(id,base,e){
  const data=readData(); const old=data.map[id];
  if(old&&!old.none) return old;
  if(old&&old.none&&Date.now()-old.none<14*864e5) return null;
  const titles=[base&&base.title&&base.title.english, base&&base.title&&base.title.romaji, e&&e.title].filter(Boolean);
  const year=(base&&(base.seasonYear||(base.startDate&&base.startDate.year)))||(e&&e.year)||null;
  let best=null;
  for(const t of titles){
    const q=baseName(t); if(!q) continue;
    const r=await tm("/search/tv",{query:q,language:"en-US"});
    const list=(r.results||[]).filter(x=>(x.genre_ids||[]).includes(16));
    const pool=list.length?list:(r.results||[]);
    for(const x of pool){
      const fy=+String(x.first_air_date||"").slice(0,4)||0;
      let sc=0;
      const nn=(x.name||"").toLowerCase(), qq=q.toLowerCase();
      if(nn===qq) sc+=5; else if(nn.indexOf(qq)>-1||qq.indexOf(nn)>-1) sc+=2;
      if((x.origin_country||[]).includes("JP")) sc+=2;
      if(year&&fy&&fy<=year) sc+=1;
      if(year&&fy&&Math.abs(fy-year)<=1) sc+=1;
      sc+=Math.min(1,(x.popularity||0)/100);
      if(!best||sc>best.sc) best={sc,x};
    }
    if(best&&best.sc>=6) break;
  }
  if(!best){ data.map[id]={none:Date.now()}; writeData(data); return null; }
  const tv=best.x.id, det=await tm("/tv/"+tv,{language:"en-US"});
  const seasons=(det.seasons||[]).filter(s=>s.season_number>0&&s.episode_count>0);
  let pick=null;
  const sd=base&&base.startDate&&base.startDate.year?dayNum(base.startDate.year,base.startDate.month,base.startDate.day):null;
  if(sd){ let bd=1e9; seasons.forEach(s=>{ if(!s.air_date) return; const p=s.air_date.split("-").map(Number); const d=Math.abs(dayNum(p[0],p[1],p[2])-sd); if(d<bd){ bd=d; pick=s; } }); if(bd>120) pick=null; }
  if(!pick){ const h=seasonNumHint(titles); if(h) pick=seasons.find(s=>s.season_number===h)||null; }
  if(!pick) pick=seasons.find(s=>s.season_number===1)||seasons[0]||null;
  if(!pick){ data.map[id]={none:Date.now()}; writeData(data); return null; }
  const rec={tv,season:pick.season_number,name:det.name||best.x.name,count:pick.episode_count};
  const cntA=(base&&base.episodes)||(e&&e.episodes)||0;
  if(cntA&&bad(pick.episode_count,cntA)){ try{ const c0=await loadSeason(rec); const f=fitSlice(c0.eps,base,cntA); if(f){ rec.offset=f.offset; rec.count=f.len; } else rec.tried=1; }catch(x){} }
  data.map[id]=rec; writeData(data); return rec;
}
async function loadSeason(rec,refresh){
  const k=rec.tv+"_"+rec.season, data=readData(), c=data.cache[k];
  if(!refresh&&c&&Date.now()-c.t<TTL&&c.eps) return c;
  const r=await tm("/tv/"+rec.tv+"/season/"+rec.season,{language:"en-US"});
  const eps=(r.episodes||[]).map(x=>({n:x.episode_number,name:x.name||"",ov:x.overview||"",air:x.air_date||"",still:x.still_path||"",v:x.vote_count>0?x.vote_average:0}));
  const nc={t:Date.now(),eps,he:(c&&c.he)||null};
  data.cache[k]=nc; writeData(data); return nc;
}
async function loadHe(rec){
  const k=rec.tv+"_"+rec.season, data=readData(), c=data.cache[k]; if(!c) return null;
  if(c.he) return c;
  const r=await tm("/tv/"+rec.tv+"/season/"+rec.season,{language:"he-IL"});
  const he={}; (r.episodes||[]).forEach(x=>{ he[x.episode_number]={name:/[\u0590-\u05FF]/.test(x.name||"")?x.name:"",ov:/[\u0590-\u05FF]/.test(x.overview||"")?x.overview:""}; });
  c.he=he; writeData(data); return c;
}
const fmtDate=s=>{ if(!s) return ""; const p=s.split("-").map(Number); if(!p[0]) return ""; try{ return new Date(p[0],p[1]-1,p[2]).toLocaleDateString(typeof LOC==="function"?LOC():"he-IL",{day:"numeric",month:"numeric",year:"numeric"}); }catch(e){ return s; } };
const okImg=p=>/^\/[\w.\-]+\.(jpe?g|png|webp)$/i.test(p||"");

function css(){
  if(document.getElementById("tmdbCss")) return;
  const s=document.createElement("style"); s.id="tmdbCss";
  s.textContent=`
.tmx .tmhd{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin-top:14px;padding:14px 16px;border-radius:14px;background:var(--surface);border:1px solid var(--line);cursor:pointer}
.tmx .tmhd b{font-size:16px}.tmx .tmhd span{color:var(--muted);font-size:13px}
.tmx .tmbody{margin-top:10px;display:flex;flex-direction:column;gap:10px}
.tmx .tep{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:6px}
.tmx .trow{display:flex;gap:12px;align-items:center}
.tmx .tth{flex:none;width:118px;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:var(--line)}
.tmx .tth img{width:100%;height:100%;object-fit:cover;display:block}
.tmx .tinf{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.tmx .ttl{font-weight:800;line-height:1.25;overflow-wrap:anywhere}
.tmx .tmt{color:var(--muted);font-size:13px}
.tmx .tov{margin:2px 0 0;line-height:1.5;font-size:14px;white-space:pre-line}
.tmx .tact{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.tmx .tep.flash{animation:tflash 1.6s ease}
@keyframes tflash{0%,30%{box-shadow:0 0 0 3px var(--accent,#3d4db7)}100%{box-shadow:0 0 0 0 transparent}}
.tmx .tmk{flex:none;width:44px;height:44px;border-radius:50%;border:2px solid var(--muted);background:transparent;color:var(--muted);display:grid;place-items:center;cursor:pointer;padding:0}
.tmx .tmk svg{width:24px;height:24px}
.tmx .tmk.on{background:var(--accent);border-color:var(--accent);color:#fff}
.tmx .tmwait .eps{display:none}
.tmx .tnote{color:var(--muted);font-size:13px;margin:6px 2px}
.tmx input.tk{width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--fg);direction:ltr}
`;
  document.head.appendChild(s);
}

window.tmdbEpsHTML=function(id,e,base){
  const fmt=(base&&base.format)||(e&&e.format)||"";
  if(fmt==="MOVIE"||getKey()) return "";   // עם מפתח: הכרטיסים מחליפים את רשימת הפרקים הרגילה
  const o=open.has(id);
  return `<div class="tmx" id="tmx" data-id="${id}"><button class="tmhd" id="tmHd" aria-expanded="${o}"><span style="display:flex;flex-direction:column;gap:2px"><b>${T("פרקים: תמונות ותקצירים","Episodes: images & synopses")}</b><span>${T("מ־TMDB. לחץ כדי לפתוח","From TMDB. Tap to open")}</span></span><span aria-hidden="true">${o?"▲":"▼"}</span></button><div id="tmBody"></div></div>`;
};

function keyBox(msg){
  return `<div class="card" style="margin:10px 0 0"><p style="margin:0 0 8px">${msg||T("כדי להציג תקצירים ותמונות של פרקים צריך מפתח חינמי של TMDB. נרשמים ב־themoviedb.org, ואז בהגדרות החשבון ← API מבקשים מפתח (API Key). מדביקים אותו כאן פעם אחת.","To show episode synopses and images you need a free TMDB API key. Sign up at themoviedb.org, then Account settings → API to request a key. Paste it here once.")}</p>
  <input class="tk" id="tmKey" placeholder="TMDB API key" autocomplete="off" spellcheck="false">
  <div class="tact" style="margin-top:8px"><button class="btn primary" id="tmSave">${T("שמור","Save")}</button></div></div>`;
}
function draw(id,rec,c){
  last[id]=Object.assign(last[id]||{},{rec,c});
  const body=document.getElementById("tmBody"); if(!body) return;
  const he=!!heOn[id]&&c.he, cnt=shown[id]||PAGE, off=rec.offset||0;
  // עונה של TMDB שמכילה כמה חלקים של AniList (למשל 26 פרקים מול 13): מציגים רק את החלק הנכון ומספרים מ-1
  const eps=(c.eps||[]).slice(off,rec.offset!=null?off+rec.count:undefined).map((x,i)=>Object.assign({},x,{n:i+1,on:x.n}));
  const mine=(typeof db!=="undefined"&&db.items&&db.items[id])?db.items[id]:null;
  let fl=null; try{ if(typeof fillerOf==="function"&&last[id]&&last[id].e) fl=fillerOf(last[id].e); }catch(x){}
  const list=eps.slice(0,cnt).map(x=>{
    const h=he&&c.he[x.on]||{};
    const name=h.name||x.name, ov=h.ov||x.ov;
    const img=okImg(x.still)?`<img loading="lazy" alt="" src="${IMG}${x.still}">`:"";
    const ftag=fl?(fl.f.has(x.n)?' <span class="fill">FILLER</span>':(fl.m.has(x.n)?' <span class="fill mix">MIXED</span>':'')):'';
    const w=!!(mine&&mine.eps&&mine.eps[x.n]&&mine.eps[x.n].w);
    const mk=last[id]&&last[id].mark?`<button class="tmk${w?" on":""}" data-mk="${x.n}" aria-pressed="${w}" aria-label="${T("סמן כנצפה","Mark as watched")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`:"";
    return `<div class="tep" data-n="${x.n}"><div class="trow"><div class="tth">${img}</div>
      <div class="tinf"><div class="ttl" dir="auto">${x.n}. ${E(name||("Episode "+x.n))}${ftag}</div>
      ${x.air?`<div class="tmt">${E(fmtDate(x.air))}</div>`:""}</div>${mk}</div>
      ${ov?`<div class="tact"><button class="linkbtn" data-ov="${x.n}">${T("הצג תקציר","Show synopsis")}</button></div><p class="tov" data-ovt="${x.n}" data-on="${x.on}" hidden dir="${he&&h.ov?"rtl":"ltr"}" style="text-align:${he&&h.ov?"right":"left"}">${E(ov)}</p>`:""}
      </div>`;
  }).join("");
  const more=eps.length>cnt?`<button class="btn" id="tmMore">${T("הצג עוד פרקים","Show more episodes")} (${eps.length-cnt})</button>`:"";
  // "המשך מאיפה שעצרת": הפרק הראשון שעוד לא סומן (אפשר לדלג על FILLER)
  const tools=((typeof window.contBarHTML==="function")?window.contBarHTML(mine,eps.length,fl,!!(last[id]&&last[id].mark)):"")
    +`<div class="tact"><button class="linkbtn" id="tmTr">${heOn[id]?T("הצג באנגלית","Show in English"):T("תרגם לעברית","Translate to Hebrew")}</button></div>`;
  body.innerHTML=`<div class="tmbody">${tools}${list||`<p class="tnote">${T("לא נמצאו פרקים לעונה הזו.","No episodes found for this season.")}</p>`}${more}<p class="tnote">${E(rec.name||"")} · ${T("עונה","Season")} ${rec.season}</p></div>`;
}
function afterKey(id,base){
  // אחרי שמירת מפתח: מציירים מחדש את מסך האנימה, והכרטיסים מחליפים את רשימת הפרקים הרגילה
  try{ if(typeof epsOpen!=="undefined") epsOpen.add(id); if(typeof detailHTML==="function") detailHTML(id,(typeof cacheMedia!=="undefined"&&cacheMedia[id+"full"])||base); }catch(x){}
}
function saveKeyHandler(id,e,base){
  const sv=document.getElementById("tmSave"); if(!sv) return;
  sv.onclick=()=>{ const v=(document.getElementById("tmKey").value||"").trim(); if(v.length<20){ if(typeof toast==="function") toast(T("המפתח נראה קצר מדי","The key looks too short")); return; } setKey(v); afterKey(id,base); };
}
async function fill(id,e,base,refresh){
  const host=!!hostEl();
  const unwait=()=>{ const b=document.getElementById('tmBody'); if(b) b.classList.remove('tmwait'); };
  const body=document.getElementById("tmBody"); if(!body||!open.has(id)&&!host) return;
  const note=host?document.getElementById("tmNote"):body;       // במצב מחליף: הודעות למעלה, והרשימה הרגילה נשארת עד שהכרטיסים מוכנים
  if(!getKey()){ note.innerHTML=keyBox(); saveKeyHandler(id,e,base); return; }
  note.innerHTML=`<p class="tnote">${T("טוען פרקים…","Loading episodes…")}</p>`;
  try{
    const rec=await resolve(id,base,e);
    if(!document.getElementById("tmBody")) return;
    if(!rec){ unwait(); note.innerHTML=`<p class="tnote">${T("לא מצאתי את הסדרה הזו ב־TMDB, אז נשארת הרשימה הרגילה.","Couldn't find this show on TMDB, so the regular list is shown.")}</p><div class="tact"><button class="linkbtn" id="tmFix">${T("בחירה ידנית","Choose manually")}</button></div>`; const f=document.getElementById("tmFix"); if(f) f.onclick=()=>fixer(id,e,base); return; }
    const c=await loadSeason(rec,refresh);
    if(heOn[id]&&!c.he){ try{ await loadHe(rec); }catch(x){} }
    if(host){
      const cnt=+(hostEl().dataset.cnt)||0;
      let n=rec.offset!=null?rec.count:(c.eps||[]).length;
      if(rec.offset==null&&bad(n,cnt)){
        const f=fitSlice(c.eps,base,cnt), d2=readData();
        if(f){ rec.offset=f.offset; rec.count=f.len; n=f.len; } else if(cnt&&(c.eps||[]).length>cnt+2){ rec.offset=0; rec.count=cnt; rec.guess=1; n=cnt; } else rec.tried=2;
        d2.map[id]=rec; writeData(d2);
      }
      if(bad(n,cnt)){
        unwait(); note.innerHTML=`<p class="tnote">${T(`ב־TMDB יש ${n} פרקים לעונה הזו, ובאפליקציה ${cnt}, אז נשארת הרשימה הרגילה.`,`TMDB has ${n} episodes for this season but the app has ${cnt}, so the regular list is shown.`)}</p><div class="tact"><button class="linkbtn" id="tmFix">${T("זו לא הסדרה/העונה הנכונה?","Wrong show/season?")}</button></div>`;
        const f=document.getElementById("tmFix"); if(f) f.onclick=()=>fixer(id,e,base); return;
      }
      note.innerHTML="";
    }
    draw(id,rec,readData().cache[rec.tv+"_"+rec.season]||c);
    bindBody(id,e,base,rec);
  }catch(err){
    if(!document.getElementById("tmBody")) return;
    unwait();
    if(err&&err.message==="badkey"){ note.innerHTML=keyBox(T("המפתח לא התקבל ב־TMDB. בדוק שהעתקת אותו נכון ונסה שוב.","TMDB didn't accept the key. Check it and try again.")); setKey(""); saveKeyHandler(id,e,base); return; }
    note.innerHTML=`<p class="tnote">${T("לא הצלחתי לטעון עכשיו"+(host?", אז נשארת הרשימה הרגילה":"")+". נסה שוב עוד רגע.","Couldn't load right now"+(host?", so the regular list is shown":"")+". Try again in a moment.")}</p><div class="tact"><button class="linkbtn" id="tmRetry">${T("נסה שוב","Retry")}</button></div>`;
    const rt=document.getElementById("tmRetry"); if(rt) rt.onclick=()=>fill(id,e,base,true);
  }
}
// תרגום מהיר: רק הפרקים שמוצגים כרגע, כמה במקביל, וכל תקציר מתעדכן במקום ברגע שהוא מוכן
const trBusy={};
async function translateVisible(id,rec,first){
  if(typeof mt!=="function") return;
  const k=rec.tv+"_"+rec.season, d0=readData(), c=d0.cache[k]; if(!c||!c.eps) return;
  c.he=c.he||{};
  const off=rec.offset||0, cnt=shown[id]||PAGE;
  const eps=c.eps.slice(off,rec.offset!=null?off+rec.count:undefined).slice(0,cnt);
  // קודם הפרק שנפתח (אם יש), ואז לפי הסדר
  const todo=eps.filter(x=>x.ov&&!(c.he[x.n]&&c.he[x.n].ov)&&!trBusy[k+":"+x.n]);
  if(first) todo.sort((a,b)=>(a.n===first?-1:b.n===first?1:0));
  let i=0, dirty=0, failed=0;
  const save=()=>{ const d=readData(); if(d.cache[k]){ d.cache[k].he=Object.assign(d.cache[k].he||{},c.he); writeData(d); } dirty=0; };
  const worker=async()=>{
    while(i<todo.length && failed<3){
      const x=todo[i++], key=k+":"+x.n; trBusy[key]=1;
      let t=null; try{ t=await mt(x.ov.slice(0,480),"en|he"); }catch(err){}
      delete trBusy[key];
      if(!t){ failed++; continue; }
      (c.he[x.n]||(c.he[x.n]={name:"",ov:""})).ov=t; dirty++;
      if(heOn[id]){ const p=document.querySelector(`#tmBody .tov[data-on="${x.n}"]`); if(p){ p.textContent=t; p.dir="rtl"; p.style.textAlign="right"; } }
      if(dirty>=5) save();
    }
  };
  await Promise.all([worker(),worker(),worker(),worker(),worker()]);
  if(dirty) save();
  if(failed>=3 && typeof toast==="function") toast(T("חלק מהתקצירים לא תורגמו כרגע","Some synopses couldn't be translated right now"));
}
function partsNote(id,e,base,rec){
  const note=document.getElementById("tmNote"); if(!note||!hostEl()||!rec.guess) return;
  const c=readData().cache[rec.tv+"_"+rec.season]; const tot=c&&c.eps?c.eps.length:0, cnt=+hostEl().dataset.cnt||0; if(!tot||!cnt) return;
  const parts=Math.ceil(tot/cnt); if(parts<2) return;
  let b=""; for(let k=0;k<parts;k++) b+=`<button class="btn" data-part="${k}">${T("חלק","Part")} ${k+1}</button> `;
  note.innerHTML=`<p class="tnote">${T("ב־TMDB העונה הזו מאוחדת מכמה חלקים. הצגתי את החלק הראשון. אם זה לא החלק שלך, בחר:","TMDB merges several parts into this season. Showing part 1. If that's not yours, pick:")}</p><div class="tact">${b}</div>`;
  note.querySelectorAll("[data-part]").forEach(pb=>pb.onclick=()=>{ const k=+pb.dataset.part, d=readData(); const r2=d.map[id]; if(!r2) return; r2.offset=k*cnt; r2.count=Math.min(cnt,tot-k*cnt); r2.guess=0; d.map[id]=r2; writeData(d); shown[id]=PAGE; note.innerHTML=""; const cc=readData().cache[r2.tv+"_"+r2.season]; draw(id,r2,cc); bindBody(id,e,base,r2); });
}
function bindBody(id,e,base,rec){
  partsNote(id,e,base,rec);
  const body=document.getElementById("tmBody"); if(!body) return;
  body.querySelectorAll("[data-ov]").forEach(b=>b.onclick=()=>{ const p=body.querySelector(`[data-ovt="${b.dataset.ov}"]`); if(!p) return; p.hidden=!p.hidden; if(!p.hidden&&heOn[id]&&p.dir!=="rtl") translateVisible(id,rec,+p.dataset.on); b.textContent=p.hidden?T("הצג תקציר","Show synopsis"):T("הסתר תקציר","Hide synopsis"); });
  const mo=document.getElementById("tmMore"); if(mo) mo.onclick=()=>{ shown[id]=(shown[id]||PAGE)+PAGE; const cc=readData().cache[rec.tv+"_"+rec.season]; draw(id,rec,cc); bindBody(id,e,base,rec); if(heOn[id]) translateVisible(id,rec); };
  const tr=document.getElementById("tmTr"); if(tr) tr.onclick=async()=>{
    if(heOn[id]){ heOn[id]=false; const cc=readData().cache[rec.tv+"_"+rec.season]; draw(id,rec,cc); bindBody(id,e,base,rec); return; }
    tr.textContent=T("מתרגם…","Translating…"); tr.disabled=true;
    try{ await loadHe(rec); }catch(err){}   // בקשה אחת: מה שכבר מתורגם ב-TMDB
    heOn[id]=true; draw(id,rec,readData().cache[rec.tv+"_"+rec.season]); bindBody(id,e,base,rec);
    translateVisible(id,rec);
  };;
  if(typeof window.contBarBind==="function") window.contBarBind(body, n=>{
    // מוודאים שהפרק מוצג (הרשימה מראה 30 בכל פעם) ואז קופצים אליו
    if((shown[id]||PAGE)<n){ shown[id]=Math.ceil(n/PAGE)*PAGE; const cc=readData().cache[rec.tv+"_"+rec.season]; draw(id,rec,cc); bindBody(id,e,base,rec); }
    const el=document.querySelector(`#tmBody .tep[data-n="${n}"]`); if(el){ el.scrollIntoView({behavior:"smooth",block:"center"}); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
  }, n=>{ const mk=last[id]&&last[id].mark; if(mk) mk(n,true); }, ()=>{ const cc=readData().cache[rec.tv+"_"+rec.season]; draw(id,rec,cc); bindBody(id,e,base,rec); });
  const mk=last[id]&&last[id].mark;
  if(mk) body.querySelectorAll("[data-mk]").forEach(b=>b.onclick=()=>{ const n=+b.dataset.mk, on=!b.classList.contains("on"); mk(n,on); });
}
async function fixer(id,e,base){
  const body=hostEl()?document.getElementById("tmNote"):document.getElementById("tmBody"); if(!body) return;
  const q0=baseName((base&&base.title&&(base.title.english||base.title.romaji))||(e&&e.title)||"");
  body.innerHTML=`<div class="card" style="margin:10px 0 0"><p style="margin:0 0 8px">${T("חפש את הסדרה ב־TMDB ובחר את הנכונה, ואחר כך את העונה.","Search TMDB, pick the right show, then the season.")}</p>
    <input class="tk" id="tmQ" value="${E(q0)}" style="direction:auto"><div class="tact" style="margin-top:8px"><button class="btn primary" id="tmGo">${T("חפש","Search")}</button><button class="linkbtn" id="tmBack">${T("חזרה","Back")}</button></div><div id="tmRes" class="tmbody"></div></div>`;
  document.getElementById("tmBack").onclick=()=>fill(id,e,base);
  document.getElementById("tmGo").onclick=async()=>{
    const res=document.getElementById("tmRes"); res.innerHTML=`<p class="tnote">${T("מחפש…","Searching…")}</p>`;
    try{
      const r=await tm("/search/tv",{query:document.getElementById("tmQ").value,language:"en-US"});
      res.innerHTML=(r.results||[]).slice(0,8).map(x=>`<button class="btn" data-tv="${x.id}" style="text-align:start">${E(x.name)} ${x.first_air_date?`(${E(x.first_air_date.slice(0,4))})`:""}</button>`).join("")||`<p class="tnote">${T("לא נמצא","Nothing found")}</p>`;
      res.querySelectorAll("[data-tv]").forEach(b=>b.onclick=async()=>{
        try{
          const det=await tm("/tv/"+b.dataset.tv,{language:"en-US"});
          const ss=(det.seasons||[]).filter(s=>s.season_number>0&&s.episode_count>0);
          res.innerHTML=ss.map(s=>`<button class="btn" data-sn="${s.season_number}">${T("עונה","Season")} ${s.season_number} · ${s.episode_count} ${T("פרקים","eps")}${s.air_date?` · ${E(s.air_date.slice(0,4))}`:""}</button>`).join("");
          res.querySelectorAll("[data-sn]").forEach(sb=>sb.onclick=async()=>{ const d=readData(); const ss0=ss.find(z=>z.season_number===+sb.dataset.sn); const nr={tv:+b.dataset.tv,season:+sb.dataset.sn,name:det.name,count:ss0?ss0.episode_count:undefined};
          const cA=(base&&base.episodes)||(e&&e.episodes)||0;
          if(cA&&bad(nr.count,cA)){ try{ const c0=await loadSeason(nr); const f=fitSlice(c0.eps,base,cA); if(f){ nr.offset=f.offset; nr.count=f.len; } }catch(x){} }
          d.map[id]=nr; writeData(d); shown[id]=PAGE; heOn[id]=false; fill(id,e,base); });
        }catch(err){ res.innerHTML=`<p class="tnote">${T("שגיאה, נסה שוב","Error, try again")}</p>`; }
      });
    }catch(err){ res.innerHTML=`<p class="tnote">${T("שגיאה, נסה שוב","Error, try again")}</p>`; }
  };
}
window.tmdbEpsBind=function(id,e,base,mark){
  css();
  last[id]=Object.assign(last[id]||{},{mark:mark||null,e:e});
  const hostNode=hostEl();
  if(hostNode){                                    // מצב מחליף: הכרטיסים במקום רשימת הפרקים, בלי הבהוב של הרשימה הישנה
    const L=last[id], body=document.getElementById("tmBody"), note=document.getElementById("tmNote");
    const data=readData(), rec=data.map[id]&&!data.map[id].none?data.map[id]:null, cnt=+hostNode.dataset.cnt||0;
    const noneNow=data.map[id]&&data.map[id].none&&Date.now()-data.map[id].none<14*864e5;
    if(noneNow){ note.innerHTML=`<p class="tnote">${T("לא מצאתי את הסדרה הזו ב־TMDB, אז נשארת הרשימה הרגילה.","Couldn't find this show on TMDB, so the regular list is shown.")}</p><div class="tact"><button class="linkbtn" id="tmFix">${T("בחירה ידנית","Choose manually")}</button></div>`; const f=document.getElementById("tmFix"); if(f) f.onclick=()=>fixer(id,e,base); return; }
    if(rec&&rec.count!=null&&bad(rec.count,cnt)&&(rec.tried===2||rec.offset!=null)){ note.innerHTML=`<p class="tnote">${T(`ב־TMDB יש ${rec.count} פרקים לעונה הזו, ובאפליקציה ${cnt}, אז נשארת הרשימה הרגילה.`,`TMDB has ${rec.count} episodes for this season but the app has ${cnt}, so the regular list is shown.`)}</p><div class="tact"><button class="linkbtn" id="tmFix">${T("זו לא הסדרה/העונה הנכונה?","Wrong show/season?")}</button></div>`; const f=document.getElementById("tmFix"); if(f) f.onclick=()=>fixer(id,e,base); return; }
    const cached=rec&&data.cache[rec.tv+"_"+rec.season];
    const needFit=rec&&rec.offset==null&&rec.count!=null&&cnt&&bad(rec.count,cnt)&&rec.tried!==2;
    if(!needFit&&cached&&cached.eps&&Date.now()-cached.t<TTL){ draw(id,rec,(L&&L.c&&L.rec&&L.rec.tv===rec.tv&&L.rec.season===rec.season)?L.c:cached); bindBody(id,e,base,rec); return; }
    body.classList.add("tmwait"); note.innerHTML=`<p class="tnote">${T("טוען פרקים…","Loading episodes…")}</p>`;
    fill(id,e,base);
    return;
  }
  const hd=document.getElementById("tmHd"); if(!hd) return;
  hd.onclick=()=>{ if(open.has(id)) open.delete(id); else open.add(id); const arrow=hd.lastElementChild; hd.setAttribute("aria-expanded",open.has(id)); if(arrow) arrow.textContent=open.has(id)?"▲":"▼"; const b=document.getElementById("tmBody"); if(!open.has(id)){ if(b) b.innerHTML=""; } else fill(id,e,base); };
  if(open.has(id)) fill(id,e,base);
};

window.tmdbPrefetchAll=async function(){
  // ברקע, בזמן שקט: מחבר כל אנימה ברשימה לסדרה ולעונה ב-TMDB מראש, כדי שהכרטיסים יופיעו מיד ובלי הבהוב
  try{
    if(!getKey()||!navigator.onLine||(navigator.connection&&navigator.connection.saveData)||typeof db==="undefined"||typeof anilist!=="function") return;
    const data=readData();
    const ids=Object.values(db.items).filter(it=>it&&it.status&&!(typeof isHidden==="function"&&isHidden(it))).map(it=>it.id).filter(id=>{ const m=data.map[id]; return !m||(m.none&&Date.now()-m.none>=14*864e5); });
    let done=0;
    for(let i=0;i<ids.length&&done<80;i+=40){
      let media=[];
      try{ const d=await anilist(`query($ids:[Int]){Page(perPage:40){media(id_in:$ids,type:ANIME){id format episodes seasonYear startDate{year month day} title{romaji english}}}}`,{ids:ids.slice(i,i+40)},2,true); media=(d.Page&&d.Page.media)||[]; }catch(x){ return; }
      for(const m of media){
        if(document.visibilityState!=="visible") return;
        if(m.format==="MOVIE") continue;
        try{ await resolve(m.id,m,db.items[m.id]); done++; }catch(x){ if(x&&(x.message==="badkey"||/^http429/.test(x.message))) return; }
        await new Promise(r=>setTimeout(r,450));
      }
    }
  }catch(x){}
};
})();
