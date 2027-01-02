// שרת MCP לקריאה בלבד: מאפשר ל-ChatGPT לקרוא את רשימת האנימות של עמית.
// אבטחה:
// - ההרשאה היא טוקן נפרד (לא קוד הסנכרון) שמופיע בסוף הכתובת. בשרת נשמר רק הגיבוב שלו.
// - אין כאן שום כתיבה לנתוני הרשימה. הכתיבה היחידה היא "last_used" בטבלת הטוקנים.
// - העמודה הנעולה לא יוצאת אף פעם. סדרות +18 יוצאות רק כשמבקשים במפורש (include_adult).
// - יוצאים רק שדות מרשימה מותרת. מפתחות, הגדרות וקוד הסנכרון לא נשלחים.
import { createClient } from "jsr:@supabase/supabase-js@2";

const PROTOCOL = "2025-06-18";
const STATUS: Record<string, string> = { watching: "בצפייה", soon: "עונה שנייה בדרך", done: "נצפה", hold: "בהמתנה", plan: "אצפה בעתיד", dropped: "נטשתי" };
const COLS = ["watching", "done", "hold", "priority", "plan", "soon", "dropped"];
const FORMAT: Record<string, string> = { TV: "TV", TV_SHORT: "TV Short", MOVIE: "Movie", OVA: "OVA", ONA: "ONA", SPECIAL: "Special", MUSIC: "Music" };

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const rpcErr = (id: unknown, code: number, message: string) => json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function sha256hex(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
const norm = (s: unknown) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function watchedList(e: any): number[] {
  return Object.entries(e.eps || {}).filter(([, v]: any) => v && v.w).map(([k]) => +k).filter(n => n > 0).sort((a, b) => a - b);
}
function ranges(ns: number[]) {
  const out: string[] = []; let a = -1, b = -1;
  for (const n of ns) { if (n === b + 1) { b = n; continue; } if (a > 0) out.push(a === b ? `${a}` : `${a}-${b}`); a = b = n; }
  if (a > 0) out.push(a === b ? `${a}` : `${a}-${b}`);
  return out.join(", ");
}
function col(e: any) { return e.status === "plan" && e.star ? "priority" : e.status; }
function colLabel(c: string) { return c === "priority" ? "עדיפות (אצפה בעתיד + כוכב)" : (STATUS[c] || c); }

// רק השדות המותרים
function pub(e: any, full = false) {
  const w = watchedList(e);
  const watched = typeof e.w === "number" ? e.w : w.length;
  const o: any = {
    id: e.id, title: e.title || e.romaji || "", romaji: e.romaji || undefined,
    column: col(e), column_he: colLabel(col(e)),
    starred: !!e.star, score: (e.score ?? null) === null || e.score === "" ? null : Number(e.score),
    episodes_watched: watched, episodes_total: e.episodes || null,
    format: FORMAT[e.format] || e.format || undefined, year: e.year || (e.start && e.start.y) || undefined,
    airing: e.air === "RELEASING" ? "airing" : e.air === "NOT_YET_RELEASED" ? "not yet released" : e.air === "FINISHED" ? "finished" : undefined,
    genres: Array.isArray(e.genres) ? e.genres : undefined,
    updated: e.updated ? new Date(e.updated).toISOString().slice(0, 10) : undefined,
  };
  if (e.adult) o.adult = true;
  if (full) {
    o.native = e.native || undefined;
    o.watched_episodes = ranges(w) || "";
    if (e.next && e.next.ep) o.next_episode = { episode: e.next.ep, airs: e.next.at ? new Date(e.next.at * 1000).toISOString() : undefined };
    if (e.start && e.start.y) o.start_date = [e.start.y, e.start.m, e.start.d].filter(Boolean).join("-");
    o.anilist_url = `https://anilist.co/anime/${e.id}`;
  }
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

const ADULT = { type: "boolean", description: "Include titles marked 18+ on AniList. Default false; only set true when the user explicitly asks for 18+ titles." };
const TOOLS = [
  { name: "list_anime", title: "List my anime",
    description: "List anime in Amit's tracker. Filter by column (watching, done, hold, priority = plan-to-watch with a star, plan, soon = waiting for next season, dropped) and/or starred. Returns title, column, score (1-10), star, episodes watched/total, format, year, genres.",
    inputSchema: { type: "object", properties: {
      column: { type: "string", enum: COLS, description: "Only this column" },
      starred: { type: "boolean", description: "Only starred (true) or only unstarred (false)" },
      sort: { type: "string", enum: ["updated", "score", "title", "year"], description: "Default: updated (most recent first)" },
      limit: { type: "integer", minimum: 1, maximum: 500, description: "Default 100" },
      offset: { type: "integer", minimum: 0 },
      include_adult: ADULT }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } },
  { name: "search_anime", title: "Search my list",
    description: "Search Amit's list by name (English, romaji or Japanese; partial words OK). Use before get_anime when you only know a name.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 50 }, include_adult: ADULT }, required: ["query"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } },
  { name: "get_anime", title: "Get one anime",
    description: "Full details of one anime in Amit's list: column, score, star, exactly which episodes he watched, next airing episode, dates. Give the AniList id, or a name (best match is used).",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, query: { type: "string" }, include_adult: ADULT }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } },
  { name: "get_stats", title: "My stats and taste",
    description: "Statistics and viewing preferences: counts per column, scores (average, distribution, top rated), favourite genres by count and by average score, formats, years, episodes watched, recently finished.",
    inputSchema: { type: "object", properties: { include_adult: ADULT }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } },
];

function matchScore(e: any, q: string) {
  const names = [e.title, e.romaji, e.native].map(norm).filter(Boolean);
  let best = 0;
  for (const n of names) {
    if (n === q) best = Math.max(best, 100);
    else if (n.startsWith(q)) best = Math.max(best, 80);
    else if (n.includes(q)) best = Math.max(best, 60);
    else { const ws = q.split(" ").filter(Boolean); const hit = ws.filter(w => n.includes(w)).length; if (hit) best = Math.max(best, 40 * hit / ws.length); }
  }
  return best;
}

function stats(items: any[]) {
  const byCol: Record<string, number> = {}; for (const c of COLS) byCol[c] = 0;
  for (const e of items) byCol[col(e)] = (byCol[col(e)] || 0) + 1;
  const scored = items.filter(e => e.score !== null && e.score !== undefined && e.score !== "" && !isNaN(Number(e.score)));
  const sc = scored.map(e => Number(e.score));
  const dist: Record<string, number> = {}; for (const s of sc) { const k = String(Math.floor(s)); dist[k] = (dist[k] || 0) + 1; }
  const g: Record<string, { n: number; s: number; k: number }> = {};
  for (const e of items) for (const x of (e.genres || [])) { g[x] = g[x] || { n: 0, s: 0, k: 0 }; g[x].n++; if (e.score != null && e.score !== "") { g[x].s += Number(e.score); g[x].k++; } }
  const genres = Object.entries(g).map(([name, v]) => ({ genre: name, titles: v.n, rated: v.k, avg_score: v.k ? Math.round(v.s / v.k * 100) / 100 : null }));
  const fmt: Record<string, number> = {}; for (const e of items) { const f = FORMAT[e.format] || e.format || "?"; fmt[f] = (fmt[f] || 0) + 1; }
  const years: Record<string, number> = {}; for (const e of items) { const y = e.year || (e.start && e.start.y); if (y) { const d = `${Math.floor(y / 5) * 5}-${Math.floor(y / 5) * 5 + 4}`; years[d] = (years[d] || 0) + 1; } }
  const eps = items.reduce((a, e) => a + (typeof e.w === "number" ? e.w : watchedList(e).length), 0);
  return {
    total_titles: items.length,
    per_column: Object.fromEntries(COLS.map(c => [c, { label_he: colLabel(c), count: byCol[c] || 0 }])),
    starred: items.filter(e => e.star).length,
    scores: { rated: sc.length, average: sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length * 100) / 100 : null, distribution: dist,
      top_rated: scored.sort((a, b) => Number(b.score) - Number(a.score) || (b.updated || 0) - (a.updated || 0)).slice(0, 25).map(e => ({ title: e.title, score: Number(e.score) })) },
    genres_by_count: [...genres].sort((a, b) => b.titles - a.titles).slice(0, 15),
    genres_by_avg_score: genres.filter(x => x.rated >= 3).sort((a, b) => (b.avg_score || 0) - (a.avg_score || 0)).slice(0, 15),
    formats: fmt, years_5y: years, episodes_watched_total: eps,
    recently_finished: items.filter(e => e.status === "done").sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 10).map(e => ({ title: e.title, score: e.score ?? null, date: e.updated ? new Date(e.updated).toISOString().slice(0, 10) : null })),
  };
}

function runTool(name: string, args: any, all: any[]) {
  const adult = args && args.include_adult === true;
  const items = all.filter(e => adult || !e.adult);
  if (name === "list_anime") {
    let l = items;
    if (args.column) l = l.filter(e => col(e) === args.column);
    if (typeof args.starred === "boolean") l = l.filter(e => !!e.star === args.starred);
    const sort = args.sort || "updated";
    l = [...l].sort((a, b) => sort === "score" ? (Number(b.score ?? -1) - Number(a.score ?? -1)) : sort === "title" ? String(a.title).localeCompare(String(b.title)) : sort === "year" ? ((b.year || 0) - (a.year || 0)) : ((b.updated || 0) - (a.updated || 0)));
    const off = Math.max(0, args.offset | 0), lim = Math.min(500, Math.max(1, args.limit || 100));
    return { total: l.length, offset: off, returned: Math.min(lim, Math.max(0, l.length - off)), items: l.slice(off, off + lim).map(e => pub(e)) };
  }
  if (name === "search_anime") {
    const q = norm(args.query); if (!q) return { items: [] };
    const r = items.map(e => [matchScore(e, q), e] as [number, any]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, Math.min(50, args.limit || 15));
    return { query: args.query, items: r.map(x => pub(x[1])) };
  }
  if (name === "get_anime") {
    let e: any = null;
    if (args.id) e = items.find(x => +x.id === +args.id) || null;
    if (!e && args.query) { const q = norm(args.query); e = items.map(x => [matchScore(x, q), x] as [number, any]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0])[0]?.[1] || null; }
    return e ? pub(e, true) : { found: false, note: "Not in the list (or only visible with include_adult)." };
  }
  if (name === "get_stats") return stats(items);
  throw new Error("unknown tool");
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const token = url.pathname.split("/").filter(Boolean).pop() || "";
  if (req.method === "GET") return new Response("Anime tracker MCP (read-only). Use POST.", { status: 405, headers: { Allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 204 });
  if (req.method !== "POST") return new Response(null, { status: 405 });
  if (!/^amr_[\w-]{20,}$/.test(token)) return json({ error: "unauthorized" }, 401);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const h = await sha256hex(token);
  const { data: tk } = await sb.from("mcp_tokens").select("code").eq("token_hash", h).eq("revoked", false).maybeSingle();
  if (!tk) return json({ error: "unauthorized" }, 401);

  let msg: any; try { msg = await req.json(); } catch (_) { return rpcErr(null, -32700, "Parse error"); }
  const handle = async (m: any) => {
    const id = m?.id;
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: id ?? null, error: { code: -32600, message: "Invalid Request" } };
    if (id === undefined) return null; // הודעה (notification) – אין תשובה
    switch (m.method) {
      case "initialize":
        return { jsonrpc: "2.0", id, result: { protocolVersion: m.params?.protocolVersion || PROTOCOL, capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "amit-anime-tracker", title: "Amit's anime list (read-only)", version: "1.0.0" },
          instructions: "Read-only access to Amit's personal anime tracker (data from AniList, kept in his app). Columns: watching, done, hold, priority (plan-to-watch + star), plan, soon (waiting for next season), dropped. Scores are 1-10. Never claim you changed anything - this connection cannot write. Don't include 18+ titles unless he explicitly asks." } };
      case "ping": return { jsonrpc: "2.0", id, result: {} };
      case "tools/list": return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
      case "resources/list": return { jsonrpc: "2.0", id, result: { resources: [] } };
      case "prompts/list": return { jsonrpc: "2.0", id, result: { prompts: [] } };
      case "tools/call": {
        const name = m.params?.name, args = m.params?.arguments || {};
        if (!TOOLS.some(t => t.name === name)) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool" } };
        const { data: row } = await sb.from("anime_sync").select("data").eq("code", tk.code).maybeSingle();
        const all = Object.values((row as any)?.data?.items || {}).filter((e: any) => e && e.status && STATUS[e.status] && !e.locked);
        try {
          const out = runTool(name, args, all);
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false } };
        } catch (e) {
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "Error: " + String(e).slice(0, 200) }], isError: true } };
        }
      }
      default: return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
    }
  };
  // סימון שימוש אחרון (רק בטבלת הטוקנים, לא בנתונים)
  // @ts-ignore EdgeRuntime
  EdgeRuntime.waitUntil(sb.from("mcp_tokens").update({ last_used: new Date().toISOString() }).eq("token_hash", h));
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map(handle))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(msg);
  return out ? json(out) : new Response(null, { status: 202 });
});
