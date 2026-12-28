# בדיקת אזור "פרקים: תמונות ותקצירים" (TMDB) עם נתוני דמה. לא פוגעת ברשימות.
import json, re, pathlib
src=open(pathlib.Path(__file__).parent/'qa2.py',encoding='utf-8').read()
exec(src.split("problems=[]")[0])
from playwright.sync_api import sync_playwright
problems=[]
def chk(c,msg):
    if not c: problems.append(msg)
PNG="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'><rect width='16' height='9' fill='teal'/></svg>"
def tmdb(route):
    u=route.request.url
    if route.request.method=="OPTIONS": return route.fulfill(status=204,headers=CH)
    h={**CH,"content-type":"application/json"}
    if "api_key=BAD" in u: return route.fulfill(status=401,headers=h,body="{}")
    if "/search/tv" in u: return route.fulfill(headers=h,body=json.dumps({"results":[{"id":777,"name":"Anime 100","first_air_date":"2020-04-01","genre_ids":[16],"origin_country":["JP"],"popularity":80}]}))
    if re.search(r"/tv/777/season/1",u):
        he="he-IL" in u
        eps=[{"episode_number":n,"name":("פרק %d"%n) if he and n==1 else "Ep %d"%n,"overview":("תקציר בעברית 1" if he and n==1 else ("" if n==2 else "Overview of episode %d."%n)),"air_date":"2020-04-%02d"%n,"still_path":"/s%d.jpg"%n,"vote_count":5,"vote_average":7.5} for n in range(1,26)]
        return route.fulfill(headers=h,body=json.dumps({"episodes":eps}))
    if re.search(r"/tv/777",u): return route.fulfill(headers=h,body=json.dumps({"id":777,"name":"Anime 100","seasons":[{"season_number":0,"episode_count":2,"air_date":"2019-01-01"},{"season_number":1,"episode_count":25,"air_date":"2020-04-01"},{"season_number":2,"episode_count":12,"air_date":"2021-04-01"}]}))
    route.fulfill(status=404,headers=h,body="{}")
with sync_playwright() as p:
  for lang,scheme in [("he","light"),("en","dark")]:
    b=p.chromium.launch(executable_path=CHROME); pg=b.new_page(viewport={"width":390,"height":844},color_scheme=scheme); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e.stack)[:300]))
    pg.route("https://graphql.anilist.co/**",al); pg.route("https://mbhfyvhdqlpfmeluurit.supabase.co/**",sb)
    pg.route("https://api.themoviedb.org/**",tmdb)
    pg.route("https://image.tmdb.org/**",lambda r:r.fulfill(status=200,headers={**CH,"content-type":"image/svg+xml"},body="<svg xmlns='http://www.w3.org/2000/svg' width='16' height='9'><rect width='16' height='9' fill='teal'/></svg>"))
    for pat in ["**/version.json*","https://query.wikidata.org/**","https://api.jikan.moe/**","https://fonts.**"]: pg.route(pat,lambda r:r.fulfill(status=404,body=""))
    pg.route("https://api.mymemory.translated.net/**",lambda r:r.fulfill(status=200,headers={**CH,"content-type":"application/json"},body=json.dumps({"responseData":{"translatedText":"תקציר מתורגם"}})))
    FR[100]=media(100,episodes=25); FR[101]=media(101,startDate={'year':2021,'month':1,'day':1}); FR[102]=media(102,episodes=12,startDate={'year':2020,'month':4,'day':13})
    pg.goto(INDEX_URL); pg.evaluate("s=>localStorage.setItem('animeTracker.v1',s)",json.dumps(seed))
    pg.evaluate(f"()=>localStorage.setItem('animeTracker.v1.prefs',JSON.stringify({{ui2:1,pinReset1:1,lang:'{lang}',theme:'{scheme}'}}))"); pg.reload(); pg.wait_for_timeout(1200)
    pg.evaluate("go({tab:'list',detail:100})"); pg.wait_for_timeout(1800)
    before=pg.evaluate("JSON.stringify(db.items)")  # אחרי הרענון הרגיל של מסך האנימה, לפני כל נגיעה בתוסף
    chk(pg.locator("#tmHd").count()==1, f"{lang}: section header missing")
    chk(pg.locator(".tep").count()==0, f"{lang}: episodes should be collapsed by default")
    pg.click("#tmHd"); pg.wait_for_timeout(500)
    chk(pg.locator("#tmKey").count()==1, f"{lang}: key prompt missing")
    chk(pg.locator("#tmx[data-host]").count()==0, f"{lang}: no replace mode without key")
    pg.fill("#tmKey","BAD"+"x"*30); pg.click("#tmSave"); pg.wait_for_timeout(1500)
    chk(pg.locator("#tmKey").count()==1 and pg.locator("#tmBody .ep").count()>0, f"{lang}: bad key: prompt shown and regular list kept")
    chk(pg.evaluate("!localStorage.getItem('animeTracker.tmdbKey')"), f"{lang}: bad key cleared")
    pg.fill("#tmKey","a"*32); pg.click("#tmSave"); pg.wait_for_timeout(2000)
    n=pg.locator(".tep").count(); chk(n==25, f"{lang}: expected 25 cards, got {n}")
    chk(pg.locator("#tmBody .ep").count()==0, f"{lang}: cards should replace the regular rows")
    chk(pg.locator("#allW").count()==1, f"{lang}: mark-all tools kept")
    chk(pg.locator(".tep .ttl").first.inner_text().startswith("1. Ep 1"), f"{lang}: numbered title")
    chk(pg.locator(".tep .tmt").first.inner_text().strip()!="" and "TMDB" not in pg.inner_text("#tmBody"), f"{lang}: date shown, no per-episode score")
    chk(pg.locator(".tov:visible").count()==0, f"{lang}: synopsis should be hidden by default")
    chk("日本" not in pg.inner_text("#tmx") and "AI" not in pg.inner_text("#tmx"), f"{lang}: unexpected text in section")
    pg.locator("[data-ov='1']").click(); chk(pg.locator(".tov:visible").count()==1, f"{lang}: show synopsis")
    chk(pg.locator("[data-ov='2']").count()==0, f"{lang}: ep without overview should have no button")
    chk(pg.locator(".tmk").count()==25, f"{lang}: watched buttons")
    pg.locator("[data-mk='3']").click(); pg.wait_for_timeout(600)
    ew=pg.evaluate("JSON.stringify([1,2,3,4].map(n=>!!((db.items[100].eps||{})[n]||{}).w))")
    chk(ew=="[true,true,true,false]", f"{lang}: marking watched {ew}")
    chk(pg.locator(".tmk.on").count()==3 and pg.locator(".tep").count()==25, f"{lang}: buttons updated, cards kept")
    pg.locator("[data-mk='3']").click(); pg.wait_for_timeout(500)
    chk(not pg.evaluate("!!((db.items[100].eps||{})[3]||{}).w"), f"{lang}: unmark")
    chk(pg.evaluate("document.documentElement.scrollWidth")<=392, f"{lang}: horizontal overflow")
    # אין יותר כפתור תרגום / "לא הסדרה הנכונה"; יש כפתור "המשך מפרק"
    chk(pg.locator("#tmFix").count()==0, f"{lang}: wrong-show button should be gone")
    before=pg.evaluate("JSON.stringify(db.items)")
    pg.click("#tmTr"); pg.wait_for_timeout(1500)
    chk("תקציר בעברית 1" in pg.inner_text("#tmx") or pg.locator(".tov[dir=rtl]").count()>0, f"{lang}: Hebrew synopsis after translate")
    pg.click("#tmTr"); pg.wait_for_timeout(300); chk(pg.locator(".tov[dir=rtl]").count()==0, f"{lang}: back to English")
    chk(before==pg.evaluate("JSON.stringify(db.items)"), f"{lang}: db.items changed by translate!")
    chk(pg.locator("#tmx [data-go='3']").count()==1, f"{lang}: continue bar should point at episode 3")
    pg.locator("#tmx [data-go='3']").click(); pg.wait_for_timeout(500)
    chk(pg.locator(".tep[data-n='3'].flash").count()==1, f"{lang}: continue should highlight episode 3")
    pg.locator("#tmx [data-gomk='3']").click(); pg.wait_for_timeout(600)
    chk(pg.evaluate("!!((db.items[100].eps||{})[3]||{}).w"), f"{lang}: quick ✓ marks episode 3")
    chk(pg.locator("#tmx [data-go='4']").count()==1, f"{lang}: continue bar moves to episode 4")
    pg.locator("[data-mk='3']").click(); pg.wait_for_timeout(500)
    # החלטה מיידית בלי הבהוב: עם מיפוי שמור, הכרטיסים (או הרשימה הרגילה במקרה אי-התאמה) מופיעים מיד
    sync=pg.evaluate("""()=>{ const d=JSON.parse(localStorage.getItem('animeTracker.eps.v1')); const out={};
      d.map[100]={tv:777,season:1,count:25,name:'x'}; localStorage.setItem('animeTracker.eps.v1',JSON.stringify(d));
      epsOpen.add(100); detailHTML(100,cacheMedia['100full']); out.cards=document.querySelectorAll('.tep').length; out.wait=!!document.querySelector('.tmwait');
      d.map[101]={tv:777,season:1,count:25,name:'x',tried:1}; localStorage.setItem('animeTracker.eps.v1',JSON.stringify(d));
      epsOpen.add(101); detailHTML(101,cacheMedia['101full']||undefined); out.rows=document.querySelectorAll('#tmBody .ep').length; out.note=(document.getElementById('tmNote')||{}).innerText||''; out.wait2=!!document.querySelector('.tmwait'); return out; }""")
    chk(sync["cards"]==25 and not sync["wait"], f"{lang}: cached mapping should draw cards synchronously {sync}")
    # ללא התאמת תאריכים: מציג את החלק הראשון (12 מתוך 25) עם בורר חלקים, ולא חוזר לרשימה הרגילה
    pg.evaluate("go({tab:'list',detail:101})"); pg.wait_for_timeout(1500)
    pg.evaluate("epsOpen.add(101); detailHTML(101,cacheMedia['101full'])"); pg.wait_for_timeout(2500)
    chk(pg.locator(".tep").count()==12 and pg.locator("[data-part]").count()==3, f"{lang}: unmatched dates show part 1 with part picker: {pg.locator('.tep').count()} {pg.locator('[data-part]').count()}")
    pg.locator("[data-part='1']").click(); pg.wait_for_timeout(600)
    chk(pg.locator(".tep").count()==12 and pg.locator(".tep .ttl").first.inner_text().startswith("1. Ep 13") and pg.locator("[data-part]").count()==0, f"{lang}: picking part 2 shows episodes 13-24 numbered from 1")
    # עונה של TMDB עם כמה חלקים (25 פרקים) מול חלק אחד ב-AniList (12 פרקים שמתחילים ב-13.4): מציג רק את החלק הנכון, ממוספר מ-1
    pg.evaluate("go({tab:'list',detail:102})"); pg.wait_for_timeout(1200)
    pg.evaluate("epsOpen.add(102); detailHTML(102,cacheMedia['102full'])"); pg.wait_for_timeout(2500)
    chk(pg.locator(".tep").count()==12 and pg.locator(".tep .ttl").first.inner_text().startswith("1. Ep 13"), f"{lang}: cour slice shows episodes 13-24 numbered from 1: {pg.locator('.tep').count()}")
    pg.locator("[data-mk='2']").click(); pg.wait_for_timeout(500)
    chk(pg.evaluate("!!((db.items[102].eps||{})[2]||{}).w") and not pg.evaluate("!!((db.items[102].eps||{})[14]||{}).w"), f"{lang}: slice marks local number")
    pg.evaluate("epsOpen.add(9999); go({tab:'search',detail:9999})"); pg.wait_for_timeout(1800)
    chk(pg.locator(".tmk").count()==0, f"{lang}: unlisted anime must have no watched buttons")
    chk(pg.evaluate("!db.items[9999]"), f"{lang}: unlisted anime must not be added")
    chk(not errs, f"{lang}: js errors {errs[:2]}")
    b.close()
print("PROBLEMS:",problems if problems else "none")
raise SystemExit(1 if problems else 0)
