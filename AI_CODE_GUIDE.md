# מדריך הקוד לעוזר ה-AI (וגם לכל מי שמשנה את האפליקציה)

אפליקציית מעקב אנימה בעברית (PWA), אתר סטטי ב-GitHub Pages: https://amitharel20-prog.github.io/Anime/
המשתמש: עמית, לא מתכנת, כותב בעברית מהטלפון (אנדרואיד). כל שינוי חייב לעבוד במובייל ברוחב 360–430px.

## קבצים
- `index.html` — כל האפליקציה: HTML + CSS (בתוך `<style>`) + JS (בתוך `<script>` אחד גדול). RTL, עברית.
- `he-names.js` — מילון שמות בעברית (`HE_FAN_NAMES` וכו'). מותר לערוך רק כשמבקשים לשנות/להוסיף שם. **אסור לשנות שם עברי שלא ביקשו לשנות.**
- `i18n-en.js` — תרגום ממשק לאנגלית: מילון `"טקסט בעברית":"English"`. כל טקסט ממשק חדש בעברית → להוסיף כאן תרגום.
- `sw.js` — service worker (מטמון, התראות push).
- `version.json` — `{"v":N}`; האפליקציה בודקת אותו כדי לדעת שיש גרסה חדשה.
- `tests/` — הבדיקות האוטומטיות (Playwright) שרצות לפני כל עלייה לאוויר.

## חובה בכל שינוי: העלאת גרסה
1. ב-`index.html`: `const APP_VERSION = N` → N+1, וגם `he-names.js?v=N` ו-`i18n-en.js?v=N` → N+1.
2. `version.json` → `{"v":N+1}`.
3. ב-`sw.js`: `anime-tracker-vN` → `anime-tracker-vN+1`, וכל `v=N` → `v=N+1`.

## מבנה ה-JS (לפי כותרות `/* ---------- ... ---------- */` בקוד)
- **נתונים**: `db = {items:{[id]:entry}, meta:{...}}` נשמר ב-localStorage תחת `animeTracker.v1`. `save()` שומר (בהשהיה), `touch(e)` מעדכן `e.updated` (חובה אחרי כל שינוי בפריט, בשביל הסנכרון).
  פריט ברשימה (`entry`): `id, title (אנגלית), romaji, native, cover, format, year, episodes, status, star, locked, eps:{[n]:{w:true}}, score, air (RELEASING/FINISHED/NOT_YET_RELEASED), next:{ep,at}, genres, studios, prequels, updated`.
- **סטטוסים**: `STATUS` = watching (בצפייה), soon (עונה שנייה בדרך), done (נצפה), hold (בהמתנה), plan (אצפה בעתיד), dropped (נטשתי). "עדיפות" = plan + `star:true`. "נעול" = `locked:true` (מוסתר מאחורי קוד PIN).
- **שפת ממשק**: `uiEn()` = ממשק באנגלית. `isHeLang()` = ממשק בעברית. שמות אנימה: `nameOf(o)` / `tn(o)` (ברירת מחדל אנגלית; עברית רק אם `prefs.heNames`).
- **AniList**: `anilist(query, vars, tries, bg)` — GraphQL. מגבלה: 30 בקשות לדקה. `bg=true` לבקשות רקע (בתור, לאט). `MEDIA_FIELDS` = השדות הרגילים.
- **ניווט**: `current = {tab, detail?, notifs?, ai?, ...}`, `go(state)` לעבור מסך, `render()` מצייר. כל מסך: `renderX()` שכותב ל-`view.innerHTML`. `setHeader(title, back)`.
- **הרשימה שלי**: `renderList()`. העמודות (צ'יפים) בסדר קבוע שעמית ביקש.
- **מסך אנימה**: `renderDetail()`. סדר צפייה: `buildWatchOrder` (רק סדרות וסרטים, לא ספיישלים/OVA).
- **התראות**: `addNotif(key, animeId, text)`, `renderNotifs()` (בסגנון פייסבוק).
- **סנכרון**: Supabase (`SB_URL`, `SB_KEY` ציבורי), `syncNow()`, מיזוג לפי `updated`.
- **עוזר AI**: `renderAI()`, `aiSend()`, `aiApply(actions)`; השרת: פונקציית `anime-ai` ב-Supabase.
- **עזרים**: `$()` = querySelector, `esc()` = בריחת HTML (חובה על כל טקסט מבחוץ!), `toast(text)`, `idle(fn)`.

## עיצוב (CSS)
- צבעים במשתנים: `--bg, --surface, --fg, --muted, --line, --accent...` עם גרסה כהה (`[data-theme=dark]`). להשתמש רק במשתנים, לא בצבעים קבועים, כדי שיעבוד ביום ובלילה.
- כרטיס: `.card`, כפתור: `.btn` / `.btn.primary`, צ'יפ: `.chip`.
- RTL: להשתמש ב-`margin-inline-start` וכו' ולא left/right.

## אזורים מוגנים (השרת דוחה כל שינוי שנוגע בהם)
קוד שמכיל: `SB_URL`, `SB_KEY`, `SYNC_KEY`, `function syncNow`, `function rpc(`, `pinHash`, `function aiCall`, `function aiApply`, `function renderAI`, `AI_KEY`, `APP_VERSION`, `serviceWorker.register`. גם אסור למחוק יותר מ-8% מקובץ. אם הבקשה דורשת לגעת שם — החזר edits ריק והסבר שזה שינוי שצריך לעשות ידנית.

## כללים
- שינוי קטן וממוקד. לא לשכתב חלקים שלא קשורים לבקשה. לא למחוק פיצ'רים.
- כל טקסט חדש בממשק — בעברית, ועם תרגום ב-`i18n-en.js`.
- `esc()` על כל טקסט שמגיע מ-AniList/מהמשתמש לפני שמכניסים ל-HTML.
- לא לגעת ב: מפתחות/סודות, `SB_URL`/`SB_KEY`, הסנכרון, הקוד הנעול (PIN), השמות העבריים במילון.
- אסור: תוכן מיני מפורש, וכל תוכן מיני/רומנטי של דמויות קטינות. מידות גוף מוצגות רק לדמויות שכל הגילאים שלהן בין 18 ל-100.
- הבדיקות (`tests/`) חייבות לעבור; אם שינית התנהגות שבדיקה בודקת — עדכן את הבדיקה בהתאם, לא תמחק אותה.
