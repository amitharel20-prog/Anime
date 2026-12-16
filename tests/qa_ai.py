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
st={"key":False,"calls":0}
def sb2(route):
    u=route.request.url
    if route.request.method=="OPTIONS": return route.fulfill(status=204,headers={**CH,"access-control-allow-headers":"*"})
    if "ai_status" in u: return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"gemini":st["key"],"github":st.get("gh",False)}))
    if "set_ai_key" in u: (st.__setitem__("key",True) if "gemini" in (route.request.post_data or "") else None); return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body="true")
    if "anime-ai" in u:
        body=json.loads(route.request.post_data)
        if body.get("action")=="jobs": return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"github":st.get("gh",False),"jobs":[{"id":"j1","request":"להגדיל את הפוסטרים","status":st.get("job","live"),"summary":"הפוסטרים ברשימה גדולים יותר","message":"","at":"2099-01-01T00:00:00Z","restorable":True}]}))
        if body.get("action")=="check_github": st["gh"]=True; return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"ok":True}))
        if body.get("action")=="restore": st["restored"]=body.get("job"); return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"ok":True}))
        if body.get("action")=="undo": st["job"]="undone"; return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"ok":True}))
        st["calls"]+=1
        chk(len(body["items"])>5 and body["messages"][-1]["role"]=="user", "bad ai request body")
        return route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"reply":"העברתי את Anime 101 לבצפייה 👍","actions":[{"type":"set_status","ids":[101],"status":"watching"},{"type":"set_star","ids":[102],"star":True}]}))
    route.fulfill(status=200,headers={**CH,"content-type":"application/json"},body="[]")
with sync_playwright() as p:
  for scheme in ["light","dark"]:
    st["key"]=False; st["gh"]=False; st["job"]="live"
    b=p.chromium.launch(executable_path=CHROME); pg=b.new_page(viewport={"width":390,"height":844},color_scheme=scheme,device_scale_factor=1); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e.stack)[:400]))
    pg.route("https://graphql.anilist.co/**",al); pg.route("https://mbhfyvhdqlpfmeluurit.supabase.co/**",sb2)
    for pat in ["**/version.json*","https://query.wikidata.org/**","https://api.mymemory.translated.net/**","https://api.jikan.moe/**","https://fonts.**"]: pg.route(pat,lambda r:r.abort())
    pg.goto(INDEX_URL); pg.evaluate("s=>localStorage.setItem('animeTracker.v1',s)",json.dumps(seed))
    pg.evaluate(f"()=>{{localStorage.setItem('animeTracker.v1.prefs',JSON.stringify({{ui2:1,pinReset1:1,lang:'he',theme:'{scheme}'}})); localStorage.setItem('animeTracker.v1.sync',JSON.stringify({{code:'testcode123'}}))}}"); pg.reload(); pg.wait_for_timeout(1200)
    pg.click("#aiBtn"); pg.wait_for_timeout(800)
    chk(pg.locator("#aiKeyIn").count()==1, "setup screen missing")
    pg.fill("#aiKeyIn","AQ.Ab8TESTKEY_0123456789abcdefghij"); pg.click("#aiKeySave"); pg.wait_for_timeout(800)
    chk(pg.locator("#aiIn").count()==1, "chat screen missing after save")
    pg.fill("#aiIn","תעביר את Anime 101 לבצפייה"); pg.click("#aiForm button"); pg.wait_for_timeout(1200)
    chk(pg.evaluate("db.items[101].status")=="watching", "action not applied")
    chk(pg.evaluate("db.items[102].star===true && db.items[102].status==='plan'"), "star not applied")
    chk("העברתי" in pg.inner_text("#aiChat"), "reply not shown")
    chk(pg.evaluate("document.documentElement.scrollWidth")<=392, "overflow")
    pg.wait_for_timeout(600)
    chk(pg.locator("#aiJobBox #aiUndo").count()==1, "job box / undo missing")
    pg.on("dialog", lambda d: d.accept())
    pg.click("#aiUndo"); pg.wait_for_timeout(1500)
    chk(st.get("job")=="undone" and "בוטל" in pg.inner_text("#aiJobBox"), "undo flow failed")
    pg.click("#aiHist"); pg.wait_for_timeout(300)
    chk(pg.locator("[data-restore]").count()==1, "history list missing")
    pg.click("[data-restore]"); pg.wait_for_timeout(1000)
    chk(st.get("restored")=="j1", "restore flow failed")
    pg.click("#aiGhBtn"); pg.wait_for_timeout(400)
    chk(pg.locator("#aiGhIn").count()==1, "github setup missing")
    pg.fill("#aiGhIn","github_pat_TESTTOKEN0123456789abcdefghijkl"); pg.click("#aiGhSave"); pg.wait_for_timeout(1200)
    chk(pg.locator("#aiIn").count()==1 and pg.locator("#aiGhBtn").count()==0, "github save flow failed")
    pg.click("#backBtn"); pg.wait_for_timeout(500); pg.click("[data-tab=settings]"); pg.wait_for_timeout(800)
    chk("מחובר ל-Gemini" in pg.inner_text("#view"), "settings card missing")
    chk(not errs, f"errors {errs}")
    b.close()
print("\n".join(problems) or "AI OK")
import sys
sys.exit(1 if problems else 0)
