// จับคู่เนื้อเพลงจาก LRCLIB กับวิดีโอ YouTube
// บั๊กเดิม: เลือกผลแรกที่ "ความยาวใกล้สุด" โดยไม่ดูว่าชื่อเพลงตรงไหม → ได้เนื้อร้องของเพลงอื่น
// ตอนนี้: ให้คะแนนจากชื่อเพลง + ศิลปิน + ความยาว และ "ไม่เดา" ถ้าคะแนนต่ำ (ให้ผู้ใช้เลือกเองจากรายการแทน)

const BR = /[\[(【（「『〔<＜][^\])】）」』〕>＞]*[\])】）」』〕>＞]/g;
const NOISE = /\b(official|music|video|lyrics?|lyric video|audio|mv|m\/v|hd|4k|full|ver(sion)?|tv size|op|ed|ost|soundtrack|cover|live|remaster(ed)?|color coded|eng|sub|romaji|kan)\b/gi;

export function norm(s) {
  return String(s || '').normalize('NFKC').toLowerCase()
    .replace(BR, ' ').replace(/\b(feat|ft)\.?\s.*$/i, ' ')
    .replace(NOISE, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

// ความเหมือนของข้อความ 0..1 (ใช้ตัวอักษรคู่ติดกัน ใช้ได้ทั้งภาษาที่ไม่มีเว้นวรรค เช่น ญี่ปุ่น/ไทย)
export function sim(a, b) {
  a = norm(a).replace(/ /g, ''); b = norm(b).replace(/ /g, '');
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a))) return 0.9 * Math.min(a.length, b.length) / Math.max(a.length, b.length) + 0.1;
  const grams = s => { const m = new Map(); const t = [...s]; if (t.length === 1) { m.set(s, 1); return m; } for (let i = 0; i < t.length - 1; i++) { const g = t[i] + t[i + 1]; m.set(g, (m.get(g) || 0) + 1); } return m; };
  const A = grams(a), B = grams(b); let hit = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v; for (const v of B.values()) nb += v;
  for (const [g, v] of A) hit += Math.min(v, B.get(g) || 0);
  return (2 * hit) / (na + nb);
}

const cleanCh = ch => String(ch || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').replace(/\s*(official|channel|music|records?)\s*$/i, '').trim();

// เดา "ศิลปิน / ชื่อเพลง" จากชื่อวิดีโอ + ชื่อช่อง ได้หลายแบบ (ลองทุกแบบแล้วให้คะแนน)
export function guesses(title, ch) {
  const t0 = String(title || '').normalize('NFKC').replace(BR, ' ').replace(/\b(feat|ft)\.?\s[^-–—/|]*/i, ' ').replace(/\s{2,}/g, ' ').trim();
  const c = cleanCh(ch), out = [];
  const add = (artist, track) => { track = (track || '').trim(); artist = (artist || '').trim(); if (track && !out.some(o => o.artist === artist && o.track === track)) out.push({ artist, track }); };
  const q = String(title || '').normalize('NFKC').match(/[「『“"]([^」』”"]{1,80})[」』”"]/);   // ญี่ปุ่นชอบใส่ชื่อเพลงใน 「」
  if (q) { const before = String(title).normalize('NFKC').split(q[0])[0].replace(BR, ' ').trim(); add(before || c, q[1]); add(c, q[1]); }
  const dash = t0.split(/\s+[-–—~]\s+/);
  if (dash.length >= 2) { add(dash[0], dash.slice(1).join(' - ')); add(dash.slice(1).join(' - '), dash[0]); }
  const slash = t0.split(/\s+[\/／|｜]\s+/);
  if (slash.length >= 2) { add(slash[1], slash[0]); add(slash[0], slash[1]); }
  add(c, dash.length >= 2 ? dash.slice(1).join(' - ') : slash.length >= 2 ? slash[0] : t0);
  add(c, t0);
  return out;
}

// ให้คะแนนผลลัพธ์ 1 รายการ (ยิ่งสูงยิ่งตรง)
export function score(x, g, dur, ch) {
  const ts = sim(x.trackName, g.track);
  const as = g.artist ? Math.max(sim(x.artistName, g.artist), sim(x.artistName, cleanCh(ch))) : sim(x.artistName, cleanCh(ch));
  const dd = dur && x.duration ? Math.abs(x.duration - dur) : null;
  const dScore = dd == null ? 0.4 : dd <= 2 ? 1 : dd <= 6 ? 0.75 : dd <= 15 ? 0.4 : dd <= 40 ? 0.1 : 0;
  let s = ts * 0.55 + as * 0.25 + dScore * 0.2;
  if (x.syncedLyrics) s += 0.03;
  return { s, ts, as, dd };
}

// เกณฑ์ "มั่นใจพอจะเลือกให้อัตโนมัติ"
export function confident(r) {
  if (r.ts < 0.6) return false;                       // ชื่อเพลงต้องใกล้เคียง
  if (r.dd != null && r.dd > 25) return false;        // ยาวต่างกันมาก = คนละเวอร์ชัน/คนละเพลง
  if (r.as >= 0.5) return true;                       // ศิลปินตรง
  return r.ts >= 0.85 && r.dd != null && r.dd <= 3;   // ศิลปินไม่ตรง (เช่นช่องอัปโหลดซ้ำ) ต้องชื่อตรงมาก + ความยาวตรงเป๊ะ
}

export function rank(list, gs, dur, ch) {
  const seen = new Set(), out = [];
  for (const x of list) {
    if (!x || seen.has(x.id) || !(x.syncedLyrics || x.plainLyrics || x.instrumental)) continue;
    seen.add(x.id);
    let best = null;
    for (const g of gs) { const r = score(x, g, dur, ch); if (!best || r.s > best.s) best = r; }
    out.push({ x, ...best });
  }
  return out.sort((a, b) => b.s - a.s);
}
