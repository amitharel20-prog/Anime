// עוזר ה-AI של אפליקציית האנימה (Gemini של גוגל, במפתח של המשתמש).
// מקבל את השיחה, מכיר את הרשימה של המשתמש, ומחזיר תשובה + פעולות שהאפליקציה מבצעת על הרשימה.
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
const STATUS_HE: Record<string, string> = { watching: "בצפייה", soon: "עונה שנייה בדרך", done: "נצפה", hold: "בהמתנה", plan: "אצפה בעתיד", dropped: "נטשתי" };

async function anilist(query: string, variables: Record<string, unknown>) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
    if (r.status === 429) { await new Promise(res => setTimeout(res, 2000 * (i + 1))); continue; }
    const j = await r.json();
    if (j.errors) throw new Error(j.errors[0]?.message || "AniList error");
    return j.data;
  }
  throw new Error("AniList עמוס כרגע");
}


const APP_GUIDE = `מה יש באפליקציה (כדי להסביר לעמית איך עושים דברים):
- סרגל תחתון: חיפוש, הרשימה שלי, בית, עונתי, הגדרות. למעלה: ✨ (אתה), 🔔 התראות.
- הרשימה שלי: עמודות לפי הסדר: הכל, בצפייה, נצפה, בהמתנה, ⭐ עדיפות, אצפה בעתיד, עונה שנייה בדרך, נטשתי, televizio, 🎡 הגרלה (מגריל אנימה מאצפה בעתיד/עדיפות), נעול (מוגן בקוד, אתה לא רואה אותו). יש חיפוש בתוך הרשימה, מיון וסטטיסטיקות.
- עמוד אנימה: פוסטר, שמות (ראשי באנגלית, עברית מתחת), סטטוס, ציון אישי 1–10 עם סרגל, פרקים (תיבה מתקפלת; כל פרק עם תאריך יציאה וסימון "ראיתי"), סדר צפייה (רק סדרות וסרטים לפי תאריך), עונות וסדרות קשורות, דמויות ראשיות עם מדבבים (לחיצה פותחת דף דמות/מדבב), איפה לצפות, המלצות, סטודיו (לחיצה מציגה את כל האנימות שלו).
- חיפוש: לפי שם (השמות מוצגים בשפה שבה מקלידים) או לפי סטודיו; סינון לפי עונה/ז'אנר ומיון. ז'אנר +18 מופיע רק אם הופעל בהגדרות.
- עונתי: האנימות של העונה הנוכחית/הבאה.
- התראות: פרק חדש (בצפייה/אצפה בעתיד/עדיפות), סיום עונה 🎆, עונה חדשה שהוכרזה לסדרה שראית (נוספת לבד לאצפה בעתיד אם ראית את הקודמת). גם לטלפון כשהאפליקציה סגורה (מופעל בהגדרות).
- הגדרות: תצוגה ושפה (יום/לילה, עברית/English, שמות אנימות באנגלית/עברית), התראות בטלפון, סנכרון בין מכשירים, זיכרון בטלפון, גיבוי ושחזור, ייבוא מ-AniList/MyAnimeList, תוכן למבוגרים, קוד נעילה, העוזר.
- נתונים מ-AniList. כשמסמנים "נצפה" כל הפרקים מסומנים.`;

const TOOLS = [{
  functionDeclarations: [
    { name: "set_status", description: "מעביר אנימות שכבר ברשימה לעמודה אחרת, או מסיר אותן מהרשימה (status=remove).",
      parameters: { type: "object", properties: { ids: { type: "array", items: { type: "integer" } }, status: { type: "string", enum: ["watching", "soon", "done", "hold", "plan", "dropped", "remove"] } }, required: ["ids", "status"] } },
    { name: "set_star", description: "מסמן או מוריד כוכב עדיפות (עמודת 'עדיפות' = אצפה בעתיד + כוכב).",
      parameters: { type: "object", properties: { ids: { type: "array", items: { type: "integer" } }, star: { type: "boolean" } }, required: ["ids", "star"] } },
    { name: "mark_episodes", description: "מסמן שצפה בפרקים 1 עד upto (0 = מנקה את כל הסימונים).",
      parameters: { type: "object", properties: { id: { type: "integer" }, upto: { type: "integer" } }, required: ["id", "upto"] } },
    { name: "search_anime", description: "מחפש אנימה ב-AniList לפי שם (באנגלית או רומאג'י). מחזיר מספרי אנימה. השתמש בזה לפני add_anime לאנימה שלא ברשימה.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
    { name: "add_anime", description: "מוסיף לרשימה אנימה חדשה (לפי מספר AniList מ-search_anime) לעמודה מסוימת.",
      parameters: { type: "object", properties: { id: { type: "integer" }, status: { type: "string", enum: ["watching", "soon", "done", "hold", "plan", "dropped"] }, star: { type: "boolean" } }, required: ["id", "status"] } },
    { name: "change_app", description: "מבקש שינוי בעיצוב או בקוד של האפליקציה עצמה (לא ברשימה). כתוב בקשה ברורה ומפורטת בעברית: מה לשנות, איפה, ואיך זה צריך להיראות. השינוי נבדק אוטומטית ועולה לאתר רק אם הבדיקות עוברות.",
      parameters: { type: "object", properties: { request: { type: "string" } }, required: ["request"] } },
    { name: "anime_info", description: "מביא פרטים על אנימה מ-AniList: תקציר, דירוג, ז'אנרים, פרקים, תאריכים, עונות קשורות.",
      parameters: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] } },
  ],
}];


// ---------- שינויי קוד: טיוטה בענף ai/... ← בדיקות ב-GitHub ← עולה לאתר רק אם הכל עבר ----------
const REPO = "amitharel20-prog/Anime";
const EDITABLE = ["index.html", "i18n-en.js", "he-names.js"];
// אזורים מוגנים: העוזר לא יכול לגעת בהם (סנכרון, מפתחות, קוד נעילה, העוזר עצמו, הבדיקות)
const PROTECTED = ["SB_URL", "SB_KEY", "SYNC_KEY", "function syncNow", "function rpc(", "pinHash", "function aiCall", "function aiApply", "function renderAI", "AI_KEY", "APP_VERSION", "serviceWorker.register"];
function guardEdits(edits: any[], files: Record<string, string>) {
  const problems: string[] = [];
  for (const e of edits) {
    const hit = PROTECTED.find(t => String(e.find).includes(t) || (String(e.replace).includes(t) !== String(e.find).includes(t)));
    if (hit) problems.push(`אסור לשנות קוד שמכיל "${hit}" (אזור מוגן). מצא דרך אחרת בלי לגעת בו.`);
  }
  return problems;
}
function sizeProblems(work: Record<string, string>, orig: Record<string, string>) {
  const p: string[] = [];
  for (const f of EDITABLE) if (work[f].length < orig[f].length * 0.92) p.push(`${f} התקצר ביותר מ-8% - אסור למחוק חלקים גדולים מהאפליקציה.`);
  return p;
}
async function gh(token: string, path: string, init: RequestInit = {}, raw = false) {
  const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "User-Agent": "anime-ai", Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${t.slice(0, 200)}`);
  return raw ? t : (t ? JSON.parse(t) : {});
}
function bumpVersion(files: Record<string, string>) {
  const v = Number((files["index.html"].match(/APP_VERSION = (\d+)/) || [])[1]);
  if (!v) throw new Error("לא מצאתי APP_VERSION");
  const n = v + 1;
  files["index.html"] = files["index.html"].replace(`APP_VERSION = ${v}`, `APP_VERSION = ${n}`).replaceAll(`he-names.js?v=${v}`, `he-names.js?v=${n}`).replaceAll(`i18n-en.js?v=${v}`, `i18n-en.js?v=${n}`);
  files["version.json"] = JSON.stringify({ v: n }) + "\n";
  files["sw.js"] = files["sw.js"].replaceAll(`anime-tracker-v${v}`, `anime-tracker-v${n}`).replaceAll(`v=${v}`, `v=${n}`);
  return n;
}
function syntaxErrors(files: Record<string, string>) {
  const errs: string[] = [];
  const scripts = [...files["index.html"].matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  for (const sc of scripts) { try { new Function(sc); } catch (e) { errs.push("index.html: " + String(e).slice(0, 200)); } }
  try { new Function(files["i18n-en.js"]); } catch (e) { errs.push("i18n-en.js: " + String(e).slice(0, 200)); }
  try { new Function(files["he-names.js"]); } catch (e) { errs.push("he-names.js: " + String(e).slice(0, 200)); }
  return errs;
}
async function geminiJSON(key: string, prompt: string, schema: any, deadline: number) {
  // הדגם המהיר (lite) עונה בשניות גם על כל הקוד; הדגם הכבד לוקח יותר מהזמן שהשרת מרשה
  let last = "";
  const tries: [string, string][] = [["gemini-flash-lite-latest", "minimal"], ["gemini-flash-lite-latest", "low"], ["gemini-flash-lite-latest", "minimal"], ["gemini-flash-lite-latest", "low"]];
  for (let i = 0; i < tries.length; i++) {
    const [model, think] = tries[i];
    if (last) await new Promise(res => setTimeout(res, 4000 * i));
    const left = deadline - Date.now();
    if (left < 15000) break;
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), Math.min(left - 5000, 60000));
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, signal: ac.signal,
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: schema, thinkingConfig: { thinkingLevel: think } } }),
      });
      const t = await r.text();
      if (r.ok) { const j = JSON.parse(t); const txt = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || "").join(""); return JSON.parse(txt); }
      last = `${r.status}: ${t.slice(0, 200)}`;
      if (r.status === 401 || r.status === 403) break;
    } catch (e) { last = String(e).includes("abort") ? "timeout" : String(e).slice(0, 200); }
    finally { clearTimeout(tm); }
  }
  if (/503|UNAVAILABLE|high demand|timeout/i.test(last) || !last) throw new Error("השרת של גוגל עמוס כרגע. נסה שוב בעוד כמה דקות.");
  throw new Error("Gemini: " + last);
}
const EDIT_SCHEMA = { type: "object", properties: { summary: { type: "string" }, edits: { type: "array", items: { type: "object", properties: { file: { type: "string", enum: EDITABLE }, find: { type: "string" }, replace: { type: "string" } }, required: ["file", "find", "replace"] } } }, required: ["summary", "edits"] };
async function runJob(sb: any, job: any, gkey: string, token: string, testLog = "") {
  const deadline = Date.now() + 125000; // השרת עוצר משימה אחרי 150 שניות
  const upd = (o: any) => sb.from("ai_jobs").update({ ...o, updated_at: new Date().toISOString() }).eq("id", job.id);
  try {
    const ref = await gh(token, "/git/ref/heads/main");
    const base = ref.object.sha;
    const files: Record<string, string> = {};
    const want = [...EDITABLE, "sw.js", "AI_CODE_GUIDE.md"];
    const got = await Promise.all(want.map(f => gh(token, `/contents/${f}?ref=${base}`, {}, true)));
    want.forEach((f, i) => files[f] = got[i]);
    const orig = { ...files };
    let feedback = testLog ? `\n\nניסיון קודם לבקשה הזאת נכשל בבדיקות האוטומטיות. זה סוף הפלט של הבדיקות - תקן את הסיבה:\n${testLog}` : "";
    const needNames = /שם|שמות|עברית/.test(job.request);
    let result: any = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt && deadline - Date.now() < 30000) break;
      const prompt = `אתה מתכנת שעורך אפליקציית ווב קיימת. בקשת המשתמש (עמית):\n"""${job.request}"""\n\n${files["AI_CODE_GUIDE.md"]}\n\nהחזר JSON: summary = משפט בעברית פשוטה על מה ששינית; edits = רשימת החלפות. בכל החלפה: find = קטע מדויק שמופיע בקובץ בדיוק פעם אחת (העתק אותו תו-בתו, כולל רווחים; קצר ככל האפשר אבל ייחודי), replace = הטקסט החדש במקומו.\nאל תשנה מספרי גרסה (זה נעשה אוטומטית). שינוי מינימלי שעושה בדיוק את מה שביקשו. אם הבקשה לא אפשרית או מסוכנת, החזר edits ריק ו-summary שמסביר למה.${feedback}\n\n===== index.html =====\n${files["index.html"]}\n\n===== i18n-en.js =====\n${files["i18n-en.js"]}${needNames ? `\n\n===== he-names.js =====\n${files["he-names.js"]}` : ""}`;
      const out = await geminiJSON(gkey, prompt, EDIT_SCHEMA, deadline);
      const work: Record<string, string> = { ...orig };
      const problems: string[] = [];
      for (const e of out.edits || []) {
        if (!EDITABLE.includes(e.file)) { problems.push(`קובץ לא מורשה: ${e.file}`); continue; }
        const n = e.find ? work[e.file].split(e.find).length - 1 : 0;
        if (n !== 1) { problems.push(`ב-${e.file} הקטע ${JSON.stringify(String(e.find).slice(0, 80))} נמצא ${n} פעמים (צריך בדיוק 1)`); continue; }
        work[e.file] = work[e.file].replace(e.find, () => e.replace);
      }
      if (!(out.edits || []).length) { await upd({ status: "failed", summary: out.summary || "", message: out.summary || "לא נמצא שינוי לעשות" }); return; }
      problems.push(...guardEdits(out.edits || [], orig));
      if (!problems.length) problems.push(...sizeProblems(work, orig));
      if (!problems.length) problems.push(...syntaxErrors(work));
      if (!problems.length) { result = { out, work }; break; }
      feedback = `\n\nבניסיון הקודם היו בעיות, תקן אותן:\n- ${problems.join("\n- ")}`;
    }
    if (!result) { await upd({ status: "failed", message: "העוזר לא הצליח לכתוב שינוי תקין. נסה לבקש משהו קטן וממוקד יותר." }); return; }
    const work = result.work;
    bumpVersion(work);
    const changed = Object.keys(work).filter(f => f !== "AI_CODE_GUIDE.md" && work[f] !== orig[f]);
    const baseCommit = await gh(token, `/git/commits/${base}`);
    const tree: any[] = [];
    for (const f of changed) { const b = await gh(token, "/git/blobs", { method: "POST", body: JSON.stringify({ content: work[f], encoding: "utf-8" }) }); tree.push({ path: f, mode: "100644", type: "blob", sha: b.sha }); }
    const t = await gh(token, "/git/trees", { method: "POST", body: JSON.stringify({ base_tree: baseCommit.tree.sha, tree }) });
    const c = await gh(token, "/git/commits", { method: "POST", body: JSON.stringify({ message: `AI: ${String(result.out.summary || job.request).slice(0, 120)}`, tree: t.sha, parents: [base] }) });
    const branch = `ai/${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}-${String(job.id).slice(0, 6)}`;
    await gh(token, "/git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: c.sha }) });
    await upd({ status: "testing", branch, base_sha: base, commit_sha: c.sha, summary: result.out.summary || "", message: "" });
  } catch (e) {
    await upd({ status: "failed", message: String(e).includes("עמוס") ? String(e).replace(/^Error: /, "") : "תקלה: " + String(e).slice(0, 250) });
  }
}
async function failLog(token: string, runId: number) {
  try {
    const jobsR = await gh(token, `/actions/runs/${runId}/jobs`);
    const jb = jobsR.jobs?.[0]; if (!jb) return "";
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/jobs/${jb.id}/logs`, { headers: { Authorization: `Bearer ${token}`, "User-Agent": "anime-ai" } });
    const t = await r.text();
    const lines = t.split("\n").map(l => l.replace(/^\S+Z\s/, "")).filter(l => !/^##\[|^\s*$|agent-proxy|Downloading|Collecting|Installing/.test(l));
    return lines.slice(-60).join("\n").slice(-4000);
  } catch (_) { return ""; }
}
async function refreshJobs(sb: any, code: string, token: string | null, gkey: string | null = null) {
  const { data: jobs } = await sb.from("ai_jobs").select("*").eq("code", code).order("created_at", { ascending: false }).limit(10);
  for (const j of jobs ?? []) {
    if (j.status === "editing" && Date.now() - Date.parse(j.updated_at) > 3 * 60e3) { j.status = "failed"; j.message = "העוזר לא סיים בזמן. נסה שוב."; await sb.from("ai_jobs").update({ status: j.status, message: j.message }).eq("id", j.id); }
    if (j.status === "testing" && token && j.branch) {
      try {
        const runs = await gh(token, `/actions/runs?branch=${encodeURIComponent(j.branch)}&per_page=1`);
        const run = runs.workflow_runs?.[0];
        if (run && run.status === "completed") {
          if (run.conclusion === "success") { const ref = await gh(token, "/git/ref/heads/main"); j.status = "live"; j.merged_sha = ref.object.sha; j.message = ""; }
          else if ((j.attempts || 0) < 1 && gkey) {
            // ניסיון תיקון אוטומטי אחד: העוזר רואה למה הבדיקות נכשלו ומנסה שוב
            const log = await failLog(token, run.id);
            j.status = "editing"; j.message = "הבדיקות מצאו בעיה - העוזר מתקן ומנסה שוב…"; j.attempts = (j.attempts || 0) + 1;
            await sb.from("ai_jobs").update({ status: j.status, message: j.message, attempts: j.attempts, updated_at: new Date().toISOString() }).eq("id", j.id);
            try { await gh(token, `/git/refs/heads/${j.branch}`, { method: "DELETE" }); } catch (_) { /* */ }
            // @ts-ignore EdgeRuntime
            EdgeRuntime.waitUntil(runJob(sb, j, gkey, token, log));
            continue;
          }
          else { j.status = "failed"; j.message = "הבדיקות מצאו בעיה, אז השינוי לא עלה. האתר לא השתנה."; try { const jobsR = await gh(token, `/actions/runs/${run.id}/jobs`); const st = jobsR.jobs?.[0]?.steps?.find((s: any) => s.conclusion === "failure"); if (st) j.message += ` (נכשל בשלב: ${st.name})`; } catch (_) { /* */ } }
          await sb.from("ai_jobs").update({ status: j.status, merged_sha: j.merged_sha, message: j.message, updated_at: new Date().toISOString() }).eq("id", j.id);
        }
      } catch (_) { /* ננסה בפעם הבאה */ }
    }
  }
  return (jobs ?? []).map((j: any) => ({ id: j.id, request: j.request, status: j.status, summary: j.summary, message: j.message, at: j.created_at, restorable: !!j.base_sha && (j.status === "live" || j.status === "undone") }));
}
// שחזור: האפליקציה חוזרת בדיוק למצב שהיה לפני שינוי מסוים של העוזר (עם מספר גרסה חדש)
async function restoreBefore(sb: any, code: string, token: string, jobId: string) {
  const { data: j } = await sb.from("ai_jobs").select("*").eq("code", code).eq("id", jobId).maybeSingle();
  if (!j?.base_sha) return { error: "לא מצאתי את נקודת השחזור." };
  const ref = await gh(token, "/git/ref/heads/main");
  const files: Record<string, string> = {};
  for (const f of ["index.html", "i18n-en.js", "he-names.js", "sw.js", "version.json"]) files[f] = await gh(token, `/contents/${f}?ref=${j.base_sha}`, {}, true);
  const curV = Number((await gh(token, `/contents/version.json?ref=${ref.object.sha}`, {}, true)).match(/\d+/)?.[0] || 0);
  const oldV = Number(files["version.json"].match(/\d+/)?.[0] || 0);
  for (let v = oldV; v <= curV; v++) bumpVersion(files);
  const headCommit = await gh(token, `/git/commits/${ref.object.sha}`);
  const tree: any[] = [];
  for (const f of Object.keys(files)) { const b = await gh(token, "/git/blobs", { method: "POST", body: JSON.stringify({ content: files[f], encoding: "utf-8" }) }); tree.push({ path: f, mode: "100644", type: "blob", sha: b.sha }); }
  const t = await gh(token, "/git/trees", { method: "POST", body: JSON.stringify({ base_tree: headCommit.tree.sha, tree }) });
  const c = await gh(token, "/git/commits", { method: "POST", body: JSON.stringify({ message: `Restore app to before AI change ${j.branch}`, tree: t.sha, parents: [ref.object.sha] }) });
  await gh(token, "/git/refs/heads/main", { method: "PATCH", body: JSON.stringify({ sha: c.sha }) });
  await sb.from("ai_jobs").update({ status: "undone", updated_at: new Date().toISOString() }).eq("code", code).in("status", ["live"]).gte("created_at", j.created_at);
  return { ok: true };
}
async function undoLast(sb: any, code: string, token: string) {
  const { data: jobs } = await sb.from("ai_jobs").select("*").eq("code", code).eq("status", "live").order("created_at", { ascending: false }).limit(1);
  const j = jobs?.[0];
  if (!j) return { error: "אין שינוי של העוזר שאפשר לבטל." };
  const ref = await gh(token, "/git/ref/heads/main");
  const head = await gh(token, `/git/commits/${ref.object.sha}`);
  if (!String(head.message).includes(j.branch)) return { error: "אחרי השינוי של העוזר היו עוד עדכונים, אז אי אפשר לבטל אוטומטית. אפשר להשתמש ב'היסטוריית שינויים ושחזור'." };
  const prev = head.parents[0].sha;
  // הקבצים כמו לפני השינוי, אבל עם מספר גרסה חדש (כדי שהטלפון יטען את החזרה)
  const files: Record<string, string> = {};
  for (const f of ["index.html", "i18n-en.js", "he-names.js", "sw.js", "version.json"]) files[f] = await gh(token, `/contents/${f}?ref=${prev}`, {}, true);
  const curV = Number((await gh(token, `/contents/version.json?ref=${ref.object.sha}`, {}, true)).match(/\d+/)?.[0] || 0);
  const prevV = Number(files["version.json"].match(/\d+/)?.[0] || 0);
  for (let v = prevV; v < curV; v++) bumpVersion(files);
  bumpVersion(files);
  const tree: any[] = [];
  for (const f of Object.keys(files)) { const b = await gh(token, "/git/blobs", { method: "POST", body: JSON.stringify({ content: files[f], encoding: "utf-8" }) }); tree.push({ path: f, mode: "100644", type: "blob", sha: b.sha }); }
  const prevCommit = await gh(token, `/git/commits/${prev}`);
  const t = await gh(token, "/git/trees", { method: "POST", body: JSON.stringify({ base_tree: prevCommit.tree.sha, tree }) });
  const c = await gh(token, "/git/commits", { method: "POST", body: JSON.stringify({ message: `Undo AI change: ${j.branch}`, tree: t.sha, parents: [ref.object.sha] }) });
  await gh(token, "/git/refs/heads/main", { method: "PATCH", body: JSON.stringify({ sha: c.sha }) });
  await sb.from("ai_jobs").update({ status: "undone", updated_at: new Date().toISOString() }).eq("id", j.id);
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any = {};
  try { body = await req.json(); } catch (_) { return json({ error: "bad request" }, 400); }
  const code = String(body.code || "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // מהירות: את כל הרשימה מורידים מהשרת רק אם הטלפון לא שלח אותה
  const hasItems = body.items && typeof body.items === "object";
  const [{ data: row }, { data: keys }] = await Promise.all([
    sb.from("anime_sync").select(hasItems || body.action ? "code" : "data").eq("code", code).maybeSingle(),
    sb.from("ai_keys").select("gemini, github").eq("code", code).maybeSingle(),
  ]);
  if (!code || !row) return json({ error: "צריך להפעיל סנכרון באפליקציה לפני שמשתמשים בעוזר." }, 403);
  const key = keys?.gemini;
  const ghToken: string | null = keys?.github || null;
  if (body.action === "check_github") {
    if (!ghToken) return json({ ok: false, error: "אין מפתח GitHub" });
    try { const r = await gh(ghToken, ""); return json({ ok: !!r.permissions?.push, error: r.permissions?.push ? "" : "למפתח אין הרשאת כתיבה (Contents: Read and write)" }); }
    catch (e) { return json({ ok: false, error: String(e).slice(0, 200) }); }
  }
  if (body.action === "jobs") return json({ jobs: await refreshJobs(sb, code, ghToken, key || null), github: !!ghToken });
  if (body.action === "restore") { if (!ghToken) return json({ error: "אין מפתח GitHub" }); try { return json(await restoreBefore(sb, code, ghToken, String(body.job || ""))); } catch (e) { return json({ error: String(e).slice(0, 200) }); } }
  if (body.action === "undo") { if (!ghToken) return json({ error: "אין מפתח GitHub" }); try { return json(await undoLast(sb, code, ghToken)); } catch (e) { return json({ error: String(e).slice(0, 200) }); } }
  if (!key) return json({ error: "nokey" }, 400);

  // הרשימה: מהטלפון (הכי עדכני) או מהשרת. בלי הנעול.
  const items: Record<string, any> = hasItems ? body.items : ((row as any).data?.items ?? {});
  const mine = Object.values(items).filter((e: any) => e && e.status && !e.locked);
  const lines = mine.map((e: any) => {
    const w = typeof e.w === "number" ? e.w : Object.values(e.eps || {}).filter((x: any) => x && x.w).length;
    const done = e.status === "done" || e.status === "dropped";
    return [e.id, e.title, (e.status === "plan" && e.star) ? "עדיפות" : STATUS_HE[e.status] || e.status, done && w === e.episodes ? "" : `${w}/${e.episodes || "?"}`, e.format && e.format !== "TV" ? e.format : "", e.year || "", e.score ? "ציון " + e.score : "", e.air === "RELEASING" ? "משודרת" : e.air === "NOT_YET_RELEASED" ? "עוד לא יצאה" : "", (e.genres || []).slice(0, 2).join("/")].filter(Boolean).join("|");
  });
  const today = new Date().toISOString().slice(0, 10);
  // מספרים מוכנים מראש (כדי שלא יספור לבד ויטעה)
  const cnt: Record<string, number> = {};
  for (const e of mine as any[]) { const k = (e.status === "plan" && e.star) ? "עדיפות" : STATUS_HE[e.status] || e.status; cnt[k] = (cnt[k] || 0) + 1; }
  const stats = `ספירה מדויקת לפי עמודות: ${Object.entries(cnt).map(([k, v]) => `${k}: ${v}`).join(", ")}. (אצפה בעתיד לא כולל עדיפות.) השתמש במספרים האלה ואל תספור בעצמך.`;
  const system = `אתה העוזר של עמית באפליקציית מעקב האנימה שלו. ענה בעברית, קצר וידידותי.
עמודות: בצפייה, עונה שנייה בדרך, נצפה, בהמתנה, עדיפות (אצפה בעתיד עם כוכב), אצפה בעתיד, נטשתי.
אתה יכול לשנות את הרשימה בעזרת הכלים. לפני פעולה על הרבה אנימות (יותר מ-5) או מחיקה, תאר מה תעשה ובקש אישור, אלא אם כבר אישר.
כשמזכירים אנימה, השתמש בשם האנגלי שלה. אל תמציא מספרי אנימה: קח אותם מהרשימה או מ-search_anime.
${APP_GUIDE}
${ghToken ? "אפשר לבקש ממך שינויים באפליקציה עצמה (עיצוב, טקסטים, כפתורים, מסכים, שמות בעברית): השתמש ב-change_app עם בקשה מפורטת. לפני כן, אם הבקשה לא ברורה, שאל שאלה אחת. אחרי שקראת לו, אמור לעמית שהשינוי בעבודה ושייקח כמה דקות (כתיבה + בדיקות), ושאם משהו לא יצא טוב יש כפתור ביטול ושחזור. שינויים קטנים מצליחים הרבה יותר מגדולים - אם מבקשים משהו גדול, הצע לפרק לשלבים. אתה לא יכול לשנות את הסנכרון, הקוד הנעול, השרת, ההתראות בשרת או את עצמך." : "שינויים בעיצוב או בקוד של האפליקציה עוד לא מחוברים; אם מבקשים, אמור שצריך ללחוץ למטה במסך העוזר על 'לאפשר שינויים באפליקציה' ולחבר GitHub."}
הרשימה של עמית (מספר | שם | עמודה | פרקים שראה/סה"כ | סוג | שנה | ציון שלו | מצב שידור | ז'אנרים):
${lines.join("\n")}
(סה"כ ${lines.length} אנימות. פרקים מוצגים רק כשלא ראה הכל.)
${stats}
היום: ${today}.`;

  const contents: any[] = (Array.isArray(body.messages) ? body.messages : []).slice(-20).map((m: any) =>
    ({ role: m.role === "user" ? "user" : "model", parts: [{ text: String(m.text || "").slice(0, 4000) }] }));
  const actions: any[] = [];

  // מהירות: בלי "חשיבה" ארוכה. אם המודל לא מכיר את ההגדרה - מנסים בלעדיה.
  const models: string[] = body.model ? [String(body.model)] : MODELS;
  const think = body.think ?? "minimal";
  const timing: any[] = [];
  const callGemini = async () => {
    let last = "";
    for (let pass = 0; pass < 3; pass++) {
    if (pass) { if (!/503|UNAVAILABLE|high demand/i.test(last)) break; await new Promise(res => setTimeout(res, 3000 * pass)); }
    for (const model of models) {
      for (const tc of [think === "none" ? null : { thinkingLevel: think }, null]) {
        const t0 = Date.now();
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, tools: TOOLS, generationConfig: { temperature: 0.4, ...(tc ? { thinkingConfig: tc } : {}) } }),
        });
        const t = await r.text();
        timing.push({ model, tc: !!tc, ms: Date.now() - t0, status: r.status });
        if (r.ok) return JSON.parse(t);
        last = `${r.status}: ${t.slice(0, 300)}`;
        if (r.status === 401 || r.status === 403) throw new Error(last); // מפתח לא תקין
        if (!(r.status === 400 && tc && /thinking/i.test(t))) break; // 400 על ההגדרה של החשיבה → ננסה בלעדיה
      }
    }
    }
    throw new Error(last);
  };

  try {
    for (let round = 0; round < 6; round++) {
      const res = await callGemini();
      const content = res.candidates?.[0]?.content;
      if (!content?.parts?.length) return json({ reply: "לא הצלחתי לענות על זה. נסה לנסח אחרת.", actions });
      contents.push({ role: "model", parts: content.parts });
      const calls = content.parts.filter((p: any) => p.functionCall);
      if (!calls.length) {
        const reply = content.parts.map((p: any) => p.text || "").join("").trim();
        console.log("ai timing", JSON.stringify(timing), "prompt chars", system.length);
        return json({ reply: reply || "בוצע ✅", actions, ...(body.debug ? { timing } : {}) });
      }
      const responses: any[] = [];
      for (const p of calls) {
        const { name, args } = p.functionCall; let out: any = { ok: true };
        try {
          if (name === "search_anime") {
            const d = await anilist(`query($s:String){Page(perPage:6){media(search:$s,type:ANIME,sort:SEARCH_MATCH){id format episodes seasonYear status isAdult title{english romaji}}}}`, { s: args.query });
            out = { results: d.Page.media.map((m: any) => ({ id: m.id, title: m.title.english || m.title.romaji, romaji: m.title.romaji, format: m.format, year: m.seasonYear, episodes: m.episodes, status: m.status, inList: !!items[String(m.id)]?.status })) };
          } else if (name === "anime_info") {
            const d = await anilist(`query($id:Int){Media(id:$id,type:ANIME){id format episodes duration seasonYear status averageScore genres description(asHtml:false) startDate{year month day} endDate{year month day} nextAiringEpisode{episode airingAt} title{english romaji} studios(isMain:true){nodes{name}} relations{edges{relationType node{id format status seasonYear title{english romaji}}}}}}`, { id: args.id });
            const m = d.Media; out = { ...m, description: String(m.description || "").replace(/<[^>]+>/g, "").slice(0, 700), relations: m.relations.edges.filter((e: any) => ["PREQUEL", "SEQUEL", "SIDE_STORY", "PARENT"].includes(e.relationType)).slice(0, 10).map((e: any) => ({ rel: e.relationType, id: e.node.id, title: e.node.title.english || e.node.title.romaji, format: e.node.format, year: e.node.seasonYear, status: e.node.status })) };
          } else if (name === "change_app") {
            if (!ghToken) out = { ok: false, error: "GitHub לא מחובר" };
            else {
              const { data: running } = await sb.from("ai_jobs").select("id").eq("code", code).in("status", ["editing", "testing"]).limit(1);
              if (running?.length) out = { ok: false, error: "יש כבר שינוי אחד בעבודה; צריך לחכות שיסתיים." };
              else {
                const { data: job } = await sb.from("ai_jobs").insert({ code, request: String(args.request).slice(0, 2000) }).select().single();
                // @ts-ignore EdgeRuntime קיים בשרת של Supabase
                EdgeRuntime.waitUntil(runJob(sb, job, key, ghToken));
                actions.push({ type: "job_started", id: job.id });
                out = { ok: true, started: true };
              }
            }
          } else if (["set_status", "set_star", "mark_episodes", "add_anime"].includes(name)) {
            const ids: number[] = args.ids || [args.id];
            const bad = ids.filter((id) => name !== "add_anime" && (!items[String(id)]?.status || items[String(id)]?.locked));
            if (bad.length) out = { ok: false, error: "האנימות האלה לא ברשימה: " + bad.join(",") };
            else { actions.push({ type: name, ...args }); out = { ok: true }; }
          } else out = { ok: false, error: "כלי לא מוכר" };
        } catch (e) { out = { ok: false, error: String(e).slice(0, 200) }; }
        responses.push({ functionResponse: { name, response: out } });
      }
      contents.push({ role: "user", parts: responses });
    }
    return json({ reply: "זה לקח יותר מדי צעדים. נסה לבקש בחלקים.", actions });
  } catch (e) {
    const s = String(e);
    if (/API key not valid|API_KEY_INVALID|PERMISSION_DENIED|401|403/.test(s)) return json({ error: "badkey" }, 400);
    if (/429|RESOURCE_EXHAUSTED/.test(s)) return json({ error: "quota" }, 429);
    if (/503|UNAVAILABLE|overloaded/i.test(s)) return json({ error: "busy" }, 503);
    return json({ error: s.slice(0, 300) }, 500);
  }
});
