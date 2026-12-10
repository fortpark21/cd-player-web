// ทดสอบหน้าเว็บแบบไม่ต่อเน็ตจริง: จำลอง YouTube, Supabase, LRCLIB, MyMemory
// ใช้: เปิดเซิร์ฟเวอร์ที่โฟลเดอร์ repo (python3 -m http.server 8790) แล้ว SUPA_UMD=<ไฟล์ supabase.js แบบ umd> node test/e2e.js
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:8790/index.html';
const SHOT = process.env.SHOT || '/tmp/cdshots';
fs.mkdirSync(SHOT, { recursive: true });
const UMD = fs.readFileSync(process.env.SUPA_UMD, 'utf8');
const FAKE_YT = `window.YT={Player:function(id,o){const el=document.getElementById(id),f=document.createElement('iframe');f.id=id;f.src='about:blank';f.style.background='#600';el.replaceWith(f);
  let t=0;const me=this;Object.assign(this,{setVolume(){},loadVideoById(v){me.vid=v;setTimeout(()=>o.events.onStateChange({data:1}),50)},stopVideo(){},pauseVideo(){o.events.onStateChange({data:2})},playVideo(){o.events.onStateChange({data:1})},
  getCurrentTime(){return t+=.25},getDuration(){return 200},seekTo(){},getVideoData(){return{author:'x'}}});setTimeout(()=>o.events.onReady(),30)}};setTimeout(()=>window.onYouTubeIframeAPIReady&&onYouTubeIframeAPIReady(),10);`;
const tracks = [1, 2, 3].map(i => ({ id: 'vid0000000' + i, title: 'Song ' + i, dur: 200, ch: 'Ch', chId: 'UC1' }));
const LRC = { id: 77, artistName: 'YOASOBI', trackName: 'アイドル', duration: 200, syncedLyrics: '[00:00.10] 無敵の笑顔で\n[00:03.00] 荒らすメディア', plainLyrics: 'x' };
const FAKE_USER = { id: '11111111-1111-1111-1111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'tester@example.com', user_metadata: { full_name: 'Tester' }, app_metadata: { provider: 'google' } };
function setup(page, log) {
  return Promise.all([
    page.route(/fonts\.(googleapis|gstatic)/, r => r.abort()),
    page.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, r => r.fulfill({ body: UMD, contentType: 'application/javascript' })),
    page.route(/cdn\.jsdelivr\.net\/npm\/(kuroshiro|pinyin)/, r => r.abort()),
    page.route(/youtube\.com\/iframe_api/, r => r.fulfill({ body: FAKE_YT, contentType: 'application/javascript' })),
    page.route(/i\.ytimg\.com/, r => r.abort()),
    page.route(/mymemory/, r => { const q = new URL(r.request().url()).searchParams.get('q'); r.fulfill({ json: { responseStatus: 200, responseData: { translatedText: q.split('\n').map(x => 'แปล:' + x).join('\n') } } }); }),
    page.route(/functions\/v1\/api/, async r => {
      const u = new URL(r.request().url()), op = u.searchParams.get('op'); log.push('api:' + op);
      if (op === 'disc') return r.fulfill({ json: { name: 'Test OST', kind: 'playlist', tracks, note: '', skippedLong: 0, maxSec: 360 } });
      if (op === 'lyrics') return u.searchParams.get('id') ? r.fulfill({ json: { best: LRC, alts: [], sure: true } })
        : r.fulfill({ json: { best: null, sure: false, guess: { artist: '', track: 'Song 1' }, alts: [{ id: 77, artist: 'YOASOBI', track: 'アイドル', dur: 200, synced: true }] } });
      if (op === 'refresh') { const b = JSON.parse(r.request().postData()); const m = {}; b.ids.forEach(i => m[i] = { id: i, title: 'Fresh ' + i, dur: 201, ch: 'C', chId: 'U' }); return r.fulfill({ json: { tracks: m } }); }
      r.fulfill({ status: 404, json: { error: 'x' } });
    }),
    page.route(/supabase\.co\/rest\/v1\/libraries/, async r => {
      const m = r.request().method(); log.push('db:' + m);
      if (m === 'GET') return r.fulfill({ json: [] });
      log.upserted = JSON.parse(r.request().postData()); return r.fulfill({ status: 201, json: [] });
    }),
    page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: FAKE_USER })),
  ]);
}
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok -', m); };
const centerId = p => p.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id; });

(async () => {
  const b = await chromium.launch();
  // ---------- 1) ไม่ล็อกอิน ----------
  let page = await b.newPage({ viewport: { width: 1366, height: 860 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await setup(page, []);
  await page.goto(BASE); await page.waitForTimeout(600);
  assert(await page.isVisible('#login'), 'เห็นปุ่มล็อกอิน Google');
  assert((await page.textContent('#dir')).includes('โหมดไม่ล็อกอิน'), 'บอกว่าเก็บในเครื่อง');
  assert(!(await page.isVisible('#screen')), 'ยังไม่ใส่แผ่น = ยังไม่แสดงจอ');
  await page.fill('#q', 'test game'); await page.click('#go'); await page.waitForTimeout(500);
  assert((await page.$$('#folders .case')).length === 1, 'ค้นหาแล้วได้แฟ้มใหม่');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cdp2')));
  assert(saved.discs.length === 3 && saved.discs[0].t > 0, 'เซฟลงเครื่อง + มีเวลาดึงข้อมูล');
  await page.click('#folders .disc'); await page.waitForTimeout(400);
  await page.click('#fbtn'); await page.waitForTimeout(400);
  const box = await page.locator('#screen').boundingBox();
  assert(box && box.width >= 200 && box.height >= 200, `จอ YouTube ใหญ่พอ (${box && Math.round(box.width)}x${box && Math.round(box.height)})`);
  assert(await centerId(page) === 'yt', 'ไม่มีอะไรบังจอ');
  await page.screenshot({ path: SHOT + '/1-playing.png' });
  await page.click('#lyb'); await page.waitForTimeout(500);
  assert(await page.isVisible('#lalts button'), 'ไม่มั่นใจ = แสดงรายการให้เลือก ไม่เดามั่ว');
  const fl = await page.locator('#screen').boundingBox();
  assert(fl.width >= 200 && fl.height >= 200 && await centerId(page) === 'yt', 'เปิดเนื้อเพลงแล้วจอยังไม่ถูกบัง');
  await page.click('#lalts button'); await page.waitForTimeout(4500);
  assert((await page.$$('#lbody .ll')).length === 2, 'เลือกแล้วขึ้นเนื้อเพลง');
  assert((await page.textContent('#lbody')).includes('แปล:'), 'มีคำแปลไทย');
  const lyId = await page.evaluate(() => JSON.parse(localStorage.getItem('cdp2')).discs.find(d => d.lyId)?.lyId);
  assert(lyId === 77, 'จำเนื้อเพลงที่เลือกไว้ในแผ่น');
  await page.screenshot({ path: SHOT + '/2-lyrics.png' });
  await page.click('#fbtn'); await page.waitForTimeout(400);
  assert(await centerId(page) === 'yt', 'เปิดแฟ้มแล้วจอยังไม่ถูกบัง');
  await page.click('#fbtn');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('cdp2')); s.discs[1].t = Date.now() - 40 * 864e5; localStorage.setItem('cdp2', JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(700);
  const ref = await page.evaluate(() => JSON.parse(localStorage.getItem('cdp2')).discs[1]);
  assert(ref.title.startsWith('Fresh') && Date.now() - ref.t < 60000, 'แผ่นเก่าถูกอัปเดตข้อมูลจาก YouTube');
  assert(errs.length === 0, 'ไม่มี error ในหน้า: ' + errs.join(' | '));
  // ---------- มือถือ ----------
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await setup(m, []); await m.addInitScript(s => localStorage.setItem('cdp2', s), JSON.stringify(saved));
  await m.goto(BASE); await m.waitForTimeout(500);
  await m.evaluate(() => insert(S.discs[0].id)); await m.waitForTimeout(300);
  await m.screenshot({ path: SHOT + '/3-mobile.png' });
  await m.evaluate(() => setLyrics(true)); await m.waitForTimeout(500);
  const mb = await m.locator('#screen').boundingBox();
  assert(mb.width >= 200 && mb.height >= 200 && await centerId(m) === 'yt', `มือถือ + เนื้อเพลง: จอ ${Math.round(mb.width)}x${Math.round(mb.height)} ไม่ถูกบัง`);
  await m.screenshot({ path: SHOT + '/4-mobile-lyrics.png' });
  // ---------- 2) ล็อกอินแล้ว: ย้ายข้อมูลในเครื่องเข้าบัญชี ----------
  page = await b.newPage({ viewport: { width: 1366, height: 860 } });
  const e2 = []; page.on('pageerror', e => e2.push(e.message));
  const log2 = []; await setup(page, log2);
  const sess = { access_token: 'x.y.z', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: FAKE_USER };
  await page.addInitScript(([s, g]) => { if (window !== top) return; localStorage.setItem('sb-brqihthjssozwfucofqm-auth-token', s); if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdp2', g); sessionStorage.setItem('seeded', 1); } }, [JSON.stringify(sess), JSON.stringify(saved)]);
  await page.goto(BASE); await page.waitForTimeout(800);
  // ถ้า Supabase ไม่ส่ง SIGNED_IN ตอนโหลด (โทเคนปลอม) ให้จำลองการกลับมาจากหน้า Google เอง
  if (!log2.upserted) { await page.evaluate(u => applyUser(u, true), FAKE_USER); await page.waitForTimeout(800); }
  assert(await page.isVisible('#who'), 'แสดงชื่อผู้ใช้');
  assert(log2.upserted && log2.upserted.data.discs.length === 3, 'ส่งข้อมูลขึ้นบัญชี (' + (log2.upserted ? log2.upserted.data.discs.length : 0) + ' แผ่น)');
  assert(await page.evaluate(() => localStorage.getItem('cdp2') === null), 'ล้างข้อมูลโหมดไม่ล็อกอินหลังย้ายเข้าบัญชี');
  assert((await page.textContent('#sync')).includes('✓'), 'สถานะบันทึกในบัญชี');
  await page.screenshot({ path: SHOT + '/5-logged-in.png' });
  assert(e2.length === 0, 'ไม่มี error (ล็อกอิน): ' + e2.join(' | '));
  await b.close();
})();
