// CD Player — ตัวกลางฝั่งเซิร์ฟเวอร์ (Supabase Edge Function ชื่อ "api")
// - ค้นหาเพลงด้วย YouTube Data API ทางการเท่านั้น (ไม่ดึงหน้าเว็บ YouTube ตามข้อตกลงข้อ III.E.6)
// - คีย์ YouTube อยู่ใน secret YT_API_KEY (ไม่ส่งถึงเบราว์เซอร์)
// - เนื้อเพลงจาก LRCLIB (ฐานข้อมูลเปิด) + จับคู่ด้วย match.js
// - แคชผลไว้ในตาราง api_cache ไม่เกิน 25 วัน (ข้อตกลง YouTube ให้เก็บได้ไม่เกิน 30 วัน)
import { guesses, rank, confident } from './match.js';

const KEY = Deno.env.get('YT_API_KEY') || '';
const SB = Deno.env.get('SUPABASE_URL')!;
const SR = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MAX_SEC = +(Deno.env.get('MAX_TRACK_SECONDS') || 360);
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
class HttpErr extends Error { constructor(public status: number, msg: string) { super(msg); } }

/* ---------- ฐานข้อมูล (service role) ---------- */
const db = (path: string, init: RequestInit = {}) => fetch(`${SB}/rest/v1/${path}`, {
  ...init, headers: { apikey: SR, Authorization: `Bearer ${SR}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
});
async function limited(ip: string, kind: string, max: number) {
  try {
    const r = await db('rpc/rate_hit', { method: 'POST', body: JSON.stringify({ p_ip: kind + ':' + ip, p_window: 300, p_max: max }) });
    return (await r.json()) === false;
  } catch { return false; }
}
async function cached<T>(key: string, hours: number, fn: () => Promise<T>): Promise<T> {
  try {
    const r = await db(`api_cache?key=eq.${encodeURIComponent(key)}&select=value,created_at`);
    const row = (await r.json())?.[0];
    if (row && Date.now() - Date.parse(row.created_at) < hours * 3600e3) return row.value as T;
  } catch { /* ไม่มีแคชก็ทำงานต่อ */ }
  const v = await fn();
  db('api_cache', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key, value: v, created_at: new Date().toISOString() }) }).catch(() => {});
  return v;
}

/* ---------- YouTube Data API ---------- */
type Track = { id: string; title: string; dur: number; ch: string; chId: string };
const clean = (t: string) => t.replace(/[\[【(（][^\]】)）]*(official|audio|lyric|video|hd|4k|mv|ost|soundtrack|full|ver)[^\]】)）]*[\]】)）]/gi, '').replace(/\s{2,}/g, ' ').trim() || t;
const uniq = (a: Track[]) => a.filter((t, i) => a.findIndex(x => x.id === t.id) === i);
async function yt(p: string, params: Record<string, string | number | undefined>) {
  if (!KEY) throw new HttpErr(503, 'ยังไม่ได้ตั้งค่า YouTube API key ที่เซิร์ฟเวอร์');
  const u = new URL('https://www.googleapis.com/youtube/v3/' + p);
  Object.entries({ ...params, key: KEY }).forEach(([k, v]) => v != null && u.searchParams.set(k, String(v)));
  const r = await fetch(u, { signal: AbortSignal.timeout(15000) }), j = await r.json();
  if (!r.ok) {
    const m = j.error?.message || 'YouTube API ' + r.status;
    if (/quota/i.test(m)) throw new HttpErr(503, 'โควตา YouTube ของวันนี้หมดแล้ว ลองใหม่พรุ่งนี้ หรือวางลิงก์ playlist แทน');
    throw new Error(m);
  }
  return j;
}
const isoDur = (s: string) => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
async function videos(ids: string[], all = false): Promise<Track[]> {
  const out: Track[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await yt('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const v of j.items || []) {
      if (!all && v.status?.embeddable === false) continue;
      out.push({ id: v.id, title: clean(v.snippet.title), dur: isoDur(v.contentDetails.duration), ch: v.snippet.channelTitle || '', chId: v.snippet.channelId || '' });
    }
  }
  return uniq(out);
}
async function playlist(id: string) {
  const m = await yt('playlists', { part: 'snippet', id });
  if (!m.items?.length) throw new Error('playlist not available');
  const ids: string[] = []; let tok: string | undefined;
  do {
    const j = await yt('playlistItems', { part: 'contentDetails', playlistId: id, maxResults: 50, pageToken: tok });
    ids.push(...(j.items || []).map((i: any) => i.contentDetails.videoId)); tok = j.nextPageToken;
  } while (tok && ids.length < 100);
  return { title: m.items[0].snippet.title as string, tracks: (await videos(ids)).slice(0, 100) };
}
async function searchPlaylists(q: string, n: number) {
  const s = await yt('search', { part: 'snippet', type: 'playlist', q, maxResults: n });
  const ids = (s.items || []).map((i: any) => i.id.playlistId).filter(Boolean); if (!ids.length) return [];
  const d = await yt('playlists', { part: 'contentDetails', id: ids.join(','), maxResults: n });
  const cnt = new Map((d.items || []).map((i: any) => [i.id, i.contentDetails.itemCount]));
  return ids.map((id: string) => ({ id, count: (cnt.get(id) as number) || 0 }));
}
async function searchVideos(q: string, n: number) {
  const s = await yt('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', q, maxResults: n });
  return videos((s.items || []).map((i: any) => i.id.videoId).filter(Boolean));
}

async function resolve(q: string, deep: boolean) {
  let name = q, kind = 'search', tracks: Track[] = [], note = '';
  const list = q.match(/[?&]list=([\w-]+)/), video = q.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/);
  if (list) {
    let r = null;
    if (!/^RD/.test(list[1])) { try { r = await playlist(list[1]); } catch { /* */ } }
    if (r && r.tracks.length) { name = r.title; kind = 'playlist'; tracks = r.tracks; }
    else if (video) {
      kind = 'video'; tracks = await videos([video[1]]);
      note = /^RD/.test(list[1]) ? 'YouTube Mix อ่านรายการไม่ได้ จึงเพิ่มเฉพาะเพลงในลิงก์' : 'อ่านรายการเพลงใน playlist นี้ไม่ได้ จึงเพิ่มเฉพาะเพลงในลิงก์';
    } else throw new HttpErr(404, 'อ่าน playlist นี้ไม่ได้ (อาจเป็น playlist ส่วนตัว หรือ YouTube Mix)');
  } else if (video) {
    kind = 'video'; tracks = await videos([video[1]]);
    if (!tracks.length) throw new HttpErr(404, 'ไม่พบวิดีโอ หรือเจ้าของไม่อนุญาตให้นำไปเล่นที่อื่น');
  } else {
    const queries = deep ? [`${q} OST soundtrack`, `${q} original soundtrack full`] : [`${q} OST soundtrack`];
    const found = new Map<string, { id: string; count: number }>();
    for (const qq of queries) (await searchPlaylists(qq, 6)).forEach((p: any) => found.set(p.id, p));
    const all = [...found.values()];
    let good = all.filter(p => p.count >= 5).slice(0, deep ? 5 : 1);
    if (!good.length && all[0]) good = [all[0]];
    for (const p of good) { try { tracks.push(...(await playlist(p.id)).tracks); } catch { /* */ } }
    tracks = uniq(tracks);
    if (tracks.length < 3) tracks = uniq([...tracks, ...(await searchVideos(q + ' OST', 25))]);
    tracks = tracks.slice(0, 200);
  }
  const before = tracks.length;
  tracks = tracks.filter(t => !(t.dur > MAX_SEC));
  const skippedLong = before - tracks.length;
  if (!tracks.length) throw new HttpErr(404, skippedLong ? `เพลงที่พบยาวเกิน ${Math.round(MAX_SEC / 60)} นาทีทั้งหมด ลองคำค้นอื่น` : 'ไม่พบเพลง ลองเปลี่ยนคำค้นหรือวางลิงก์ playlist');
  return { name, kind, tracks, note, skippedLong, maxSec: MAX_SEC };
}

/* ---------- เนื้อเพลง (LRCLIB) ---------- */
const UA = { 'User-Agent': 'CD-Player-Web/1.0 (https://github.com/fortpark21/cd-player-web)' };
async function lrc(path: string) {
  const r = await fetch('https://lrclib.net/api/' + path, { headers: UA, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('LRCLIB ' + r.status);
  return r.json();
}
const slim = (x: any) => x && ({ id: x.id, artistName: x.artistName, trackName: x.trackName, duration: x.duration, instrumental: !!x.instrumental, syncedLyrics: x.syncedLyrics || null, plainLyrics: x.plainLyrics || null });
const altOf = (r: any) => ({ id: r.x.id, artist: r.x.artistName, track: r.x.trackName, dur: r.x.duration, synced: !!r.x.syncedLyrics, score: Math.round(r.s * 100) });
async function lyrics(p: URLSearchParams) {
  const id = p.get('id');
  if (id) { const x = slim(await lrc('get/' + encodeURIComponent(id))); if (!x) throw new HttpErr(404, 'ไม่พบเนื้อเพลงนี้แล้ว'); return { best: x, alts: [], sure: true }; }
  const title = (p.get('title') || '').slice(0, 200), ch = (p.get('ch') || '').slice(0, 100), dur = +(p.get('dur') || 0), q = (p.get('q') || '').slice(0, 200);
  let gs = guesses(title, ch);
  if (q) { const m = q.split(/\s+[-–—]\s+/); gs = m.length >= 2 ? [{ artist: m[0].trim(), track: m.slice(1).join(' - ').trim() }, { artist: m.slice(1).join(' - ').trim(), track: m[0].trim() }] : [{ artist: '', track: q.trim() }]; }
  const enc = encodeURIComponent, tries: string[] = [];
  for (const g of gs.slice(0, 2)) if (g.artist) tries.push(`track_name=${enc(g.track)}&artist_name=${enc(g.artist)}`);
  tries.push(`q=${enc(((gs[0]?.artist || '') + ' ' + (gs[0]?.track || '')).trim())}`);
  tries.push(`track_name=${enc(gs[0]?.track || title)}`);
  let pool: any[] = [];
  for (const t of [...new Set(tries)].slice(0, 4)) {
    try { pool.push(...((await lrc('search?' + t)) || []).slice(0, 20)); } catch { /* */ }
    const r = rank(pool, gs, dur, ch);
    if (r[0] && confident(r[0]) && r[0].ts > 0.9) break;          // เจอตรงมากแล้ว ไม่ต้องค้นต่อ
  }
  const ranked = rank(pool, gs, dur, ch);
  const top = ranked[0], sure = !!top && (q ? top.ts >= 0.5 : confident(top));
  return { best: sure ? slim(top.x) : null, alts: ranked.slice(0, 8).map(altOf), sure, guess: gs[0] || null };
}

/* ---------- อัปเดตข้อมูลวิดีโอที่เก็บไว้ (ข้อตกลง YouTube: ต้องรีเฟรชทุก 30 วัน) ---------- */
async function refresh(ids: string[]) {
  ids = [...new Set(ids.filter(i => /^[\w-]{11}$/.test(i)))].slice(0, 200);
  const got = await videos(ids, true), m: Record<string, Track | null> = {};
  ids.forEach(i => m[i] = null);
  got.forEach(t => m[t.id] = t);
  return { tracks: m };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url), ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  try {
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const op = url.searchParams.get('op') || body.op;
    if (op === 'disc') {
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 300), deep = url.searchParams.get('deep') === '1';
      if (!q) throw new HttpErr(400, 'กรอกชื่อหรือลิงก์ก่อน');
      if (await limited(ip, 'disc', 15)) throw new HttpErr(429, 'ค้นหาถี่เกินไป รอสักครู่แล้วลองใหม่');
      return json(await cached('disc:' + q.toLowerCase() + '|' + deep, 12, () => resolve(q, deep)));
    }
    if (op === 'lyrics') {
      if (await limited(ip, 'lyr', 60)) throw new HttpErr(429, 'ค้นหาถี่เกินไป รอสักครู่แล้วลองใหม่');
      const p = url.searchParams, k = 'lyr2:' + ['id', 'title', 'ch', 'dur', 'q'].map(n => p.get(n) || '').join('|').toLowerCase();
      return json(await cached(k, 24 * 7, () => lyrics(p)));
    }
    if (op === 'refresh') {
      if (!Array.isArray(body.ids)) throw new HttpErr(400, 'bad ids');
      if (await limited(ip, 'ref', 10)) throw new HttpErr(429, 'ลองใหม่ภายหลัง');
      return json(await refresh(body.ids));
    }
    throw new HttpErr(404, 'unknown op');
  } catch (e) {
    const status = e instanceof HttpErr ? e.status : 502;
    if (!(e instanceof HttpErr)) console.error(e);
    return json({ error: e instanceof HttpErr ? e.message : 'เซิร์ฟเวอร์ติดต่อ YouTube/LRCLIB ไม่สำเร็จ (' + (e as Error).message + ')' }, status);
  }
});
