// בודק כל רבע שעה אם יצאו פרקים חדשים באנימות שברשימות (בצפייה / אצפה בעתיד / עדיפות / בהמתנה), ושולח התראה לטלפון.
// כשיוצא הפרק האחרון של העונה: התראה "העונה הסתיימה" 🎆
import webpush from "npm:web-push@3.6.7";
import { createClient } from "jsr:@supabase/supabase-js@2";

const VAPID_PUBLIC = "BPP8rJV1i8Xt_cv78O5bJIjwcDc2EuYG8MWzs4pMpWvPwQiGz7ekkwiOTwHQbsj5cal0CyMlQ8cL1aeMOF8Y7d8";
const WINDOW_SEC = 6 * 3600; // פרקים שיצאו ב-6 השעות האחרונות (כפילויות נחסמות בטבלת push_sent)

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

async function anilist(query: string, variables: Record<string, unknown>) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
    if (r.status === 429) { await new Promise(res => setTimeout(res, 2000 * (i + 1))); continue; }
    const j = await r.json();
    if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
    return j.data;
  }
  throw new Error("anilist busy");
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const secret = async (n: string) => (await sb.rpc("push_secret", { p_name: n })).data as string | null;
  const cronKey = await secret("push_cron_key");
  if (!cronKey || req.headers.get("x-cron-key") !== cronKey) return json({ error: "unauthorized" }, 401);
  const priv = await secret("vapid_private");
  if (!priv) return json({ error: "no key" }, 500);
  webpush.setVapidDetails("https://amitharel20-prog.github.io/Anime/", VAPID_PUBLIC, priv);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch (_) { /* ריק */ }
  const test = body.test === true;                               // התראת בדיקה לכל המנויים
  const dry = typeof body.dry === "string" ? body.dry : null;    // בדיקה בלי לשלוח: אילו פרקים יצאו בשבוע האחרון
  const ann = body.ann === true;                                  // פעם ביום: עונות/המשכים חדשים שהוכרזו לאנימות שראית

  const { data: subs, error } = await sb.from("push_subs").select("endpoint, code, sub");
  if (error) return json({ error: error.message }, 500);
  const byCode = new Map<string, { endpoint: string; sub: webpush.PushSubscription }[]>();
  for (const s of subs ?? []) { if (!byCode.has(s.code)) byCode.set(s.code, []); byCode.get(s.code)!.push(s); }

  const now = Math.floor(Date.now() / 1000);
  const report: Record<string, unknown>[] = [];

  const send = async (code: string, payload: Record<string, unknown>) => {
    let ok = 0;
    for (const s of byCode.get(code) ?? []) {
      try {
        await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "normal" });
        ok++;
        await sb.from("push_subs").update({ last_ok: new Date().toISOString() }).eq("endpoint", s.endpoint);
      } catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) await sb.from("push_subs").delete().eq("endpoint", s.endpoint); // המנוי כבר לא קיים בטלפון
        report.push({ code: code.slice(0, 4), sendError: st ?? String(e).slice(0, 120) });
      }
    }
    return ok;
  };

  // בודקים את כל הרשימות (גם בלי טלפון רשום), כדי שהאפליקציה תציג את ההתראות כשנפתחת
  const { data: lists } = await sb.from("anime_sync").select("code");
  const codes = dry ? [dry] : test ? [...byCode.keys()] : (lists ?? []).map((r: { code: string }) => r.code);

  if (ann) {
    const HE_M = ["ינואר","פברואר","מרץ","אפריל","מאי","יוני","יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר"];
    for (const code of codes) {
      const { data: row } = await sb.from("anime_sync").select("data").eq("code", code).maybeSingle();
      const items: Record<string, any> = (row?.data as any)?.items ?? {};
      const deleted: Record<string, unknown> = (row?.data as any)?.deleted ?? {};
      const base = Object.entries(items).filter(([, e]) => e && !e.locked && (e.status === "done" || e.status === "watching")).map(([id]) => Number(id)).filter(Boolean);
      const found = new Map<number, any>();
      for (let i = 0; i < base.length; i += 50) {
        let d;
        try {
          d = await anilist(`query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id title{english romaji} relations{edges{relationType node{id type format status isAdult title{english romaji} startDate{year month} coverImage{medium}}}}}}}`, { ids: base.slice(i, i + 50) });
        } catch (e) { report.push({ code: code.slice(0, 4), annError: String(e).slice(0, 200) }); continue; }
        for (const m of d.Page.media ?? []) for (const ed of m.relations?.edges ?? []) {
          const n = ed.node;
          if (ed.relationType !== "SEQUEL" || !n || n.type !== "ANIME" || n.isAdult) continue;
          if (!["TV", "TV_SHORT", "MOVIE", "ONA"].includes(n.format)) continue;
          if (n.status !== "NOT_YET_RELEASED" && n.status !== "RELEASING") continue;
          if (items[String(n.id)]?.status || deleted[String(n.id)]) continue;
          found.set(n.id, { ...n, from: m.title?.english || m.title?.romaji || "" });
        }
      }
      const { data: seenRows } = await sb.from("ann_seen").select("media_id").eq("code", code);
      const seen = new Set((seenRows ?? []).map((r: { media_id: number }) => r.media_id));
      const first = seen.size === 0; // הרצה ראשונה: רק רושמים, בלי להציף בהתראות
      let sent = 0, fresh = 0;
      for (const [id, n] of found) {
        if (seen.has(id)) continue;
        fresh++;
        await sb.from("ann_seen").insert({ code, media_id: id });
        if (first) continue;
        const title = n.title?.english || n.title?.romaji || "";
        const when = n.startDate?.year ? ` (צפויה ב${n.startDate.month ? HE_M[n.startDate.month - 1] + " " : "־"}${n.startDate.year})` : "";
        // אם העונה כבר משודרת (למשל כי רק עכשיו התחלת את הקודמת) - לא "הוכרזה" אלא "כבר משודרת"
        const text = n.status === "RELEASING" ? `עונה חדשה כבר משודרת: ${title}` : `הוכרזה עונה חדשה: ${title}${when}`;
        const key = `ann:${id}`;
        const { error: dup } = await sb.from("push_sent").insert({ code, key, body: text, anime_id: id, cover: n.coverImage?.medium ?? null });
        if (dup) continue;
        sent += await send(code, { title: "מעקב אנימה", body: text, tag: key, id });
      }
      report.push({ code: code.slice(0, 4), ann: true, checked: base.length, sequels: found.size, fresh, sent, baseline: first });
    }
    return json({ ok: true, report });
  }
  for (const code of codes) {
    if (test) { await send(code, { title: "מעקב אנימה", body: "בדיקה: התראות לטלפון עובדות ✅", tag: "test" }); report.push({ code: code.slice(0, 4), test: true }); continue; }
    const { data: row } = await sb.from("anime_sync").select("data").eq("code", code).maybeSingle();
    const items: Record<string, any> = (row?.data as any)?.items ?? {};
    const watch = Object.entries(items).filter(([, e]) => e && !e.locked && (e.status === "watching" || e.status === "plan" || e.status === "hold") && e.air !== "FINISHED");
    const ids = watch.map(([id]) => Number(id)).filter(Boolean);
    let sent = 0; const found: string[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      let d;
      try {
        d = await anilist(`query($ids:[Int],$a:Int,$b:Int){Page(perPage:50){airingSchedules(mediaId_in:$ids,airingAt_greater:$a,airingAt_lesser:$b,sort:TIME){mediaId episode airingAt media{episodes title{english romaji}}}}}`, { ids: chunk, a: now - (dry ? 7 * 86400 : WINDOW_SEC), b: now + 60 });
      } catch (e) { report.push({ code: code.slice(0, 4), anilistError: String(e).slice(0, 200) }); continue; }
      for (const s of d.Page.airingSchedules ?? []) {
        const key = `ep:${s.mediaId}:${s.episode}`;
        const it = items[String(s.mediaId)] ?? {};
        const title = it.title || s.media?.title?.english || s.media?.title?.romaji || "";
        const last = s.media?.episodes > 1 && s.episode === s.media.episodes;
        if (!last && it.status === "hold") continue; // "בהמתנה": רק התראה על סיום העונה
        const text = last ? `העונה של ${title} הסתיימה! 🎆 יצא הפרק האחרון (פרק ${s.episode})` : s.episode === 1 ? `${title}: הפרק הראשון יצא! 🎉` : `יצא פרק ${s.episode} של ${title}`;
        if (dry) { found.push(text); continue; }
        const { error: dup } = await sb.from("push_sent").insert({ code, key, body: text, anime_id: s.mediaId });
        if (dup) continue; // כבר נשלח
        sent += await send(code, { title: last ? "העונה הסתיימה 🎆" : "מעקב אנימה", body: text, tag: key, id: s.mediaId });
      }
    }
    report.push({ code: code.slice(0, 4), checked: ids.length, sent, ...(dry ? { found } : {}) });
  }
  if (!dry) await sb.from("push_sent").delete().lt("at", new Date(Date.now() - 30 * 86400e3).toISOString()); // ניקוי רשומות ישנות
  return json({ ok: true, subs: subs?.length ?? 0, report });
});
