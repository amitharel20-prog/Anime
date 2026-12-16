# בדיקה כללית לאפליקציה עם נתוני דמה (נבנתה מחדש)
import json, time, sys
from playwright.sync_api import sync_playwright
import os, pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
INDEX_URL=(ROOT/'index.html').as_uri()
CHROME=os.environ.get('CHROME','/usr/bin/google-chrome')
now=int(time.time()*1000)
G="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='9' height='12'><rect width='9' height='12' fill='gray'/></svg>"
CH={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
def media(i, **kw):
    m={"id":i,"idMal":i+10000,"isAdult":False,"title":{"romaji":f"Anime {i}","english":f"Anime {i}","native":"アニメ"},"synonyms":[],"coverImage":{"extraLarge":G,"large":G,"medium":G},
       "episodes":12,"format":"TV","status":"FINISHED","seasonYear":2020,"season":"SPRING","startDate":{"year":2020,"month":4,"day":1},"averageScore":75,"genres":["Action","Comedy"],"duration":24,"nextAiringEpisode":None}
    m.update(kw); return m
# franchise: S1(500)->S2(501)->S3(502)->{movie 503 (earlier), S4 504}
FR={500:media(500,startDate={"year":2018,"month":1,"day":1}),501:media(501,startDate={"year":2020,"month":1,"day":1}),502:media(502,startDate={"year":2024,"month":4,"day":1}),
    503:media(503,format="MOVIE",episodes=1,startDate={"year":2026,"month":2,"day":1}),504:media(504,episodes=24,startDate={"year":2026,"month":4,"day":3}),
    505:media(505,format="MOVIE",episodes=1,startDate={"year":2022,"month":11,"day":25}),506:media(506,format="OVA",startDate={"year":2019,"month":1,"day":1})}
REL={500:[("SEQUEL",501)],501:[("PREQUEL",500),("SEQUEL",502),("SIDE_STORY",505),("SIDE_STORY",506)],505:[("PARENT",501)],506:[("PARENT",500)],502:[("PREQUEL",501),("SEQUEL",503),("SEQUEL",504)],503:[("PREQUEL",502)],504:[("PREQUEL",502)]}
def rels(i): return {"edges":[{"relationType":t,"node":{**(FR.get(j) or media(j)),"type":"ANIME"}} for t,j in REL.get(i,[])]}
def full(i):
    m=dict(FR.get(i) or media(i)); m.update({"description":"Desc.","bannerImage":None,"studios":{"nodes":[{"id":5,"name":"Studio X"}]},"externalLinks":[{"site":"Crunchyroll","url":"https://crunchyroll.com","type":"STREAMING","color":"#F88B24","icon":G,"isDisabled":False}],
      "recommendations":{"nodes":[{"rating":5,"mediaRecommendation":media(300+r)} for r in range(4)]},
      "characters":{"edges":[{"role":"MAIN","node":{"id":c,"name":{"full":f"Char {c}","native":"キャラ"},"image":{"large":G,"medium":G}},"voiceActors":[{"name":{"full":"VA","native":"声優"}}]} for c in range(3)]},
      "trailer":None,"streamingEpisodes":[],"relations":rels(i),"airingSchedule":{"nodes":[{"episode":k,"airingAt":1775224800+k*604800} for k in range(1,(m.get("episodes") or 12)+1)]}})
    return m
lst=[media(100+i) for i in range(12)]
state={"fail429":0,"failFull":0}
def al(route):
    if route.request.method=="OPTIONS": return route.fulfill(status=204,headers=CH)
    b=json.loads(route.request.post_data); q=b["query"]; v=b.get("variables") or {}
    if state["fail429"]>0: state["fail429"]-=1; return route.fulfill(status=429,headers={**CH,"Retry-After":"1"},body="{}")
    if "Media(id:$id)" in q:
        if state["failFull"]>0: state["failFull"]-=1; return route.fulfill(status=429,headers={**CH,"Retry-After":"1"},body="{}")
        d={"Media":full(v["id"])}
    elif "id_in:$ids" in q and "relations" in q: d={"Page":{"media":[{**(FR.get(i) or media(i)),"relations":rels(i)} for i in v["ids"]]}}
    elif "Character(id" in q: d={"Character":{"id":0,"name":{"full":"Char 0","native":"キャラ","alternative":[]},"image":{"large":G,"medium":G},"description":"__Age:__ 20","age":"20","gender":"Female","dateOfBirth":{"year":None,"month":3,"day":1},"bloodType":"A","favourites":5,"media":{"edges":[{"characterRole":"MAIN","node":{**media(100),"type":"ANIME"},"voiceActors":[{"id":9,"name":{"full":"VA","native":"声優"},"image":{"medium":G},"languageV2":"Japanese"}]}]}}}
    elif "Staff(id" in q: d={"Staff":{"id":9,"name":{"full":"VA","native":"声優","alternative":[]},"image":{"large":G,"medium":G},"description":"Bio","age":30,"gender":"Female","dateOfBirth":{"year":1995,"month":1,"day":1},"dateOfDeath":{"year":None,"month":None,"day":None},"homeTown":"Tokyo","yearsActive":[2015],"bloodType":"A","favourites":9,"primaryOccupations":["Voice Actress"],"languageV2":"Japanese","characterMedia":{"pageInfo":{"hasNextPage":False},"edges":[{"characterRole":"MAIN","node":{**media(100),"type":"ANIME"},"characters":[{"id":1,"name":{"full":"Char 1","native":None},"image":{"large":G,"medium":G}}]}]}}}
    else: d={"Page":{"pageInfo":{"hasNextPage":False},"media":lst,"studios":[],"airingSchedules":[]},"a":{"media":lst[:2]},"b":{"media":lst[2:4]},"season":{"media":lst},"trending":{"media":lst},"top":{"media":lst},"st":{"studios":[]},"Studio":{"name":"S","media":{"pageInfo":{"hasNextPage":False},"nodes":lst}}}
    route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"data":d}))
def sb(route):
    if route.request.method=="OPTIONS": return route.fulfill(status=204,headers=CH)
    route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body="[]")
def entry(i,st,**kw):
    m=FR.get(i) or media(i)
    e={"id":i,"title":m["title"]["english"],"romaji":m["title"]["romaji"],"cover":G,"format":m["format"],"year":m["startDate"]["year"],"episodes":m["episodes"],"status":st,"eps":{},"air":"FINISHED","genres":["Action"],"duration":24,"updated":now,"enChk":now}
    e.update(kw); return e
items={str(i):entry(i,"done",eps={str(k):{"w":True} for k in range(1,13)}) for i in [500,501,502]}
items["504"]=entry(504,"plan"); items["70"]=entry(70,"done"); items["71"]=entry(71,"plan",air="NOT_YET_RELEASED",prequels=[70],start={"y":2027,"m":1,"d":5}); items["72"]=entry(72,"plan",air="NOT_YET_RELEASED",prequels=[]); items["61"]=entry(61,"watching",eps={"1":{"w":True}},air="RELEASING",next={"ep":12,"at":int(time.time())-3600})
for i in range(100,112): items[str(i)]=entry(i,"plan")
seed={"items":items,"meta":{"zeroToHold2":True,"holdToStar1":True,"doneFill1":True,"pendingDone":{k:1 for k in ["locked-batch-2026-11-02","locked-batch-2026-11-02-mal","plan-death-march-2026-11-02","star-crusade-sekirei-2026-11-03"]}}}
problems=[]
def chk(c,msg):
    if not c: problems.append(msg)
with sync_playwright() as p:
  for lang,scheme in [("he","light"),("en","dark")]:
    state["failFull"]=0; state["fail429"]=0
    b=p.chromium.launch(executable_path=CHROME); pg=b.new_page(viewport={"width":390,"height":844},color_scheme=scheme); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e.stack)[:400]))
    pg.route("https://graphql.anilist.co/**",al); pg.route("https://mbhfyvhdqlpfmeluurit.supabase.co/**",sb)
    for pat in ["**/version.json*","https://query.wikidata.org/**","https://api.mymemory.translated.net/**","https://api.jikan.moe/**","https://fonts.**"]: pg.route(pat,lambda r:r.abort())
    pg.goto(INDEX_URL); pg.evaluate("s=>localStorage.setItem('animeTracker.v1',s)",json.dumps(seed))
    pg.evaluate(f"()=>localStorage.setItem('animeTracker.v1.prefs',JSON.stringify({{ui2:1,pinReset1:1,lang:'{lang}',theme:'{scheme}'}}))"); pg.reload(); pg.wait_for_timeout(1200)
    for tab in ["home","list","search","seasonal","settings"]:
        pg.click(f"[data-tab={tab}]"); pg.wait_for_timeout(700)
        chk(pg.evaluate("document.documentElement.scrollWidth")<=392, f"{lang} {tab}: horizontal overflow")
    pg.click("[data-tab=search]"); pg.wait_for_timeout(500); pg.fill("#q","Anime 10"); pg.wait_for_timeout(1500)
    chk(pg.locator("#sug .sugi").count()>0 and pg.locator("#sug [data-tid]").count()==0, f"{lang} suggestions not in query language")
    pg.press("#q","Enter"); pg.wait_for_timeout(1500)
    chk(pg.locator("#sr .row").count()>0 and pg.locator("#sr .row [data-tid]").count()==0, f"{lang} results not in query language")
    pg.fill("#q","אנימה"); pg.wait_for_timeout(1200)
    pg.click("[data-tab=list]"); pg.wait_for_timeout(500)
    if lang=="he":
        pg.click("[data-tab=list]"); pg.wait_for_timeout(400)
        pg.evaluate("heCache[101]={t:'שםבדיקה',src:'wiki'}; renderList()"); pg.wait_for_timeout(300)
        chk("שםבדיקה" not in pg.evaluate("tn(db.items[101])"), "he: names Hebrew by default")
        pg.evaluate("go({tab:'list',detail:101})"); pg.wait_for_timeout(1200)
        chk("שםבדיקה" in pg.inner_text(".hero") and "שםבדיקה" not in pg.inner_text(".hero h2"), "he: detail should show English title with Hebrew below")
        pg.evaluate("prefs.heNames=true"); chk("שםבדיקה" in pg.evaluate("tn(db.items[101])"), "he: Hebrew names option not working")
        pg.evaluate("prefs.heNames=false")
    # detail S4: dates + watch order with S4 in main chain (movie must not cut the chain)
    pg.evaluate("epsOpen.add(504),go({tab:'list',detail:504})"); pg.wait_for_timeout(2500)
    chk(pg.locator(".epdate").count()==24, f"{lang} S4 dates: {pg.locator('.epdate').count()}")
    chain=pg.evaluate("()=>{const k=Object.keys(woStore)[0]; return k?woStore[k].chain:[]}")
    chk(chain==[500,501,505,502,503,504], f"{lang} watch-order chain {chain}")
    chk("25.11.2022" in pg.inner_text("#woBox") and "3.4.2026" in pg.inner_text("#woBox"), f"{lang} watch-order dates missing")
    # 429 on detail -> retry note then success
    state["failFull"]=3; pg.evaluate("delete fullStore[101]; delete cacheMedia['101full']; go({tab:'list',detail:101})"); pg.wait_for_timeout(1500)
    pg.wait_for_timeout(40000); chk(pg.evaluate("!!(cacheMedia['101full'])"), f"{lang} detail retry after 429 failed")
    pg.evaluate("go({tab:'list',char:{id:0,amal:null,ck:'char 0',adult:false,img:''}})"); pg.wait_for_timeout(1500); chk(pg.locator(".chfacts>div").count()>0, f"{lang} character page empty")
    pg.evaluate("go({tab:'list',staff:{id:9}})"); pg.wait_for_timeout(1200); chk(pg.locator(".sfc").count()>0, f"{lang} staff page empty")
    pg.evaluate("prefs.lastRefresh=0; refreshing=false; refreshFromAniList()"); pg.wait_for_timeout(4000)
    chk(pg.evaluate("notifs().some(n=>n.key==='ep:61:12' && /🎆/.test(n.text))"), f"{lang} finale notification missing: "+str(pg.evaluate("notifs().map(n=>n.key+' '+n.text)")))
    pg.click("#bellBtn"); pg.wait_for_timeout(600)
    chk(pg.locator(".fbbadge.end").count()==1, f"{lang} finale badge missing")
    chk(pg.locator(".fwx").count()==1, f"{lang} fireworks did not show")
    if lang=="en": chk("has finished" in pg.inner_text(".fbn"), f"en finale text not translated: {pg.inner_text('.fbn')[:200]}")
    chk(not errs, f"{lang} page errors: {errs[:3]}")
    b.close()
print("\n".join(problems) if problems else "NO PROBLEMS FOUND")
sys.exit(1 if problems else 0)
