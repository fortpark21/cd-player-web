// ทดสอบบนมือถือจำลอง (จอสัมผัสจริงผ่าน CDP): แตะ = เล่น, ปัด = เลื่อนจอ, กดค้าง = ลาก, PWA
// ใช้: python3 -m http.server 8790 (ที่โฟลเดอร์ repo) แล้ว SUPA_UMD=<supabase.js umd> node test/mobile.e2e.js
const { chromium, devices } = require('playwright');
const fs = require('fs');
const { setup } = require('./mock');
const BASE = 'http://localhost:8790/index.html';
const SHOT = process.env.SHOT || '/tmp/cdshots';
fs.mkdirSync(SHOT, { recursive: true });
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exitCode = 1; } else console.log('ok -', m); };
const lib = { v: 3, folders: [{ id: 'f1', name: 'Test OST' }], stacks: [], discs: [
  ...[1, 2, 3].map(i => ({ id: 'd' + i, vid: 'vid0000000' + i, title: 'Song ' + i, dur: 200, loc: 'desk', x: .2 + i * .2, y: .8, r: 0, t: Date.now() })),
  ...[4, 5].map(i => ({ id: 'd' + i, vid: 'vid0000000' + i, title: 'Song ' + i, dur: 200, loc: 'f1', t: Date.now() })),
] };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await setup(p, []);
  await p.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdp2', s); sessionStorage.setItem('seeded', 1); } }, JSON.stringify(lib));
  await p.goto(BASE); await p.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const center = async sel => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const W = p.viewportSize().width;

  // หน้าแรกบนมือถือ
  assert(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'ไม่มีเลื่อนซ้าย-ขวา (ไม่ล้นจอ)');
  assert(await p.evaluate(() => getComputedStyle(document.querySelector('#trash')).opacity === '0'), 'ถังขยะซ่อนอยู่เมื่อไม่ได้ลาก');
  assert((await p.textContent('#hint')).includes('แตะแผ่น'), 'คำแนะนำบอกให้แตะแผ่น');
  await p.screenshot({ path: SHOT + '/m1-home.png' });

  // ปัดนิ้วบนแผ่น = เลื่อนจอ ไม่ใช่ลาก
  await p.evaluate(() => document.querySelector('.desk>.disc[data-id="d1"]').scrollIntoView({ block: 'center' })); await wait(200);
  let [x, y] = await center('.desk>.disc[data-id="d1"]');
  const sy0 = await p.evaluate(() => scrollY);
  await touch('touchStart', x, y); for (let i = 1; i <= 8; i++) { await touch('touchMove', x, y + i * 30); await wait(16); } await touch('touchEnd'); await wait(500);
  const sy1 = await p.evaluate(() => scrollY);
  assert(sy1 < sy0 - 50, `ปัดบนแผ่นแล้วหน้าจอเลื่อน (${sy0} → ${sy1})`);
  assert(await p.evaluate(() => !document.body.classList.contains('drag') && !cur), 'ปัดแล้วไม่เริ่มลาก ไม่เล่นเพลง');

  // แตะ = ใส่แผ่นและเล่น แล้วเลื่อนกลับไปหาเครื่องเล่น
  await p.evaluate(() => document.querySelector('.desk>.disc[data-id="d1"]').scrollIntoView({ block: 'center' })); await wait(300);
  [x, y] = await center('.desk>.disc[data-id="d1"]');
  await touch('touchStart', x, y); await wait(60); await touch('touchEnd'); await wait(900);
  assert(await p.evaluate(() => cur === 'd1'), 'แตะแผ่นแล้วเล่น');
  assert(await p.evaluate(() => scrollY < 5), 'แตะแล้วเลื่อนกลับขึ้นไปเห็นเครื่องเล่น');
  const sb = await p.locator('#screen').boundingBox();
  assert(sb.width >= 200 && sb.height >= 200, `จอ YouTube ใหญ่พอ (${Math.round(sb.width)}x${Math.round(sb.height)})`);
  await p.screenshot({ path: SHOT + '/m2-playing.png' });

  // กดค้างแล้วลากแผ่น d2 ไปใส่เครื่อง (ระหว่างลากถังขยะต้องโผล่)
  await p.evaluate(() => document.querySelector('.desk>.disc[data-id="d2"]').scrollIntoView({ block: 'end' })); await wait(200);
  [x, y] = await center('.desk>.disc[data-id="d2"]');
  await touch('touchStart', x, y); await wait(450);
  assert(await p.evaluate(() => document.body.classList.contains('drag')), 'กดค้างแล้วเข้าโหมดลาก');
  await touch('touchMove', x + 5, y - 20); await wait(100);
  assert(await p.evaluate(() => getComputedStyle(document.querySelector('#trash')).opacity === '1'), 'ระหว่างลาก ถังขยะโผล่');
  await p.screenshot({ path: SHOT + '/m3-dragging.png' });
  // ลากขึ้นไปขอบบนให้หน้าเลื่อนตาม แล้ววางลงเครื่อง
  for (let i = 0; i < 40; i++) { await touch('touchMove', W / 2, 30); await wait(30); }
  const [sx, sy2] = await center('#slot');
  for (let i = 1; i <= 5; i++) { await touch('touchMove', W / 2 + (sx - W / 2) * i / 5, 30 + (sy2 - 30) * i / 5); await wait(30); }
  await touch('touchEnd'); await wait(600);
  assert(await p.evaluate(() => cur === 'd2'), 'กดค้างลากขึ้นไปใส่เครื่องได้ (หน้าเลื่อนตามตอนลากถึงขอบ)');

  // แฟ้ม: เต็มจอ แตะแผ่นแล้วแฟ้มปิดเอง
  await p.tap('#fbtn'); await wait(400);
  const dw = await p.locator('#drawer').boundingBox();
  assert(Math.round(dw.width) === W, `แฟ้มกว้างเต็มจอ (${Math.round(dw.width)}/${W})`);
  await p.screenshot({ path: SHOT + '/m4-drawer.png' });
  const yb = await p.locator('#yt').boundingBox();
  assert(yb.width >= 200 && yb.height >= 200, `เปิดแฟ้มแล้วตัววิดีโอ (ไม่นับขอบ) ยัง ≥ 200x200 (${Math.round(yb.width)}x${Math.round(yb.height)})`);
  await p.tap('#folders .pull'); await wait(600);
  [x, y] = await center('#folders .disc');
  await touch('touchStart', x, y); await wait(60); await touch('touchEnd'); await wait(700);
  assert(await p.evaluate(() => cur === 'd4' && !isOpen()), 'แตะแผ่นในแฟ้ม = เล่น และปิดแฟ้มให้เห็นเครื่อง');

  // เนื้อเพลงเต็มจอ จอวิดีโอไม่ถูกบัง
  await p.tap('#lyb'); await wait(600);
  const lw = await p.locator('#lyr').boundingBox();
  assert(Math.round(lw.width) === W, `แผงเนื้อเพลงกว้างเต็มจอ (${Math.round(lw.width)}/${W})`);
  assert(await p.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id === 'yt'; }), 'เปิดเนื้อเพลงแล้วจอวิดีโอไม่ถูกบัง');
  await p.screenshot({ path: SHOT + '/m5-lyrics.png' });
  await p.tap('#lyx'); await wait(300);

  // PWA
  const man = await p.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert(man.display === 'standalone' && man.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'), 'manifest ครบ (standalone + ไอคอน maskable)');
  const swOk = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  assert(swOk, 'service worker ทำงาน');
  for (const ic of man.icons) { const r = await p.request.get(new URL(ic.src, BASE).href); assert(r.ok(), 'มีไฟล์ไอคอน ' + ic.src); }

  // ไม่มีเน็ต: ยังเปิดหน้าแอปได้
  await ctx.setOffline(true); await p.reload(); await wait(800);
  assert(await p.isVisible('#player'), 'ออฟไลน์ก็ยังเปิดหน้าแอปได้');
  await ctx.setOffline(false);

  // หน้านโยบายความเป็นส่วนตัว
  await p.goto(BASE.replace('index.html', 'privacy.html')); await wait(400);
  const txt = await p.textContent('body');
  assert(txt.includes('Limited Use') && txt.includes('YouTube Terms of Service') && (await p.$('a[href*="security.google.com"]')) !== null, 'นโยบายมีข้อความที่ Google/YouTube ต้องการ');
  assert(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'หน้านโยบายไม่ล้นจอมือถือ');
  await p.screenshot({ path: SHOT + '/m6-privacy.png' });

  // จอเล็ก 360px: ปุ่มเครื่องเล่นไม่ล้น
  const sm = await b.newPage({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  await setup(sm, []); await sm.addInitScript(s => localStorage.setItem('cdp2', s), JSON.stringify(lib));
  await sm.goto(BASE); await sm.waitForTimeout(600); await sm.evaluate(() => insert('d1')); await sm.waitForTimeout(400);
  const last = await sm.locator('#eject').boundingBox(), rep = await sm.locator('#rep').boundingBox();
  assert(last.x + last.width <= 360 && rep.x + rep.width <= 360, 'จอ 360px ปุ่มไม่ล้น');
  assert(!(await sm.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'จอ 360px ไม่ล้นจอ');
  await sm.screenshot({ path: SHOT + '/m7-small.png' });

  // ---------- ผู้ใช้ใหม่: บทสอนใช้งาน + แผ่นเริ่มต้น ----------
  const o = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 }); const n = await o.newPage(); const ol = [];
  n.on('pageerror', e => errs.push('onb: ' + e.message)); await setup(n, ol, { onb: true });
  await n.goto(BASE); await n.waitForTimeout(700);
  assert(await n.isVisible('#onb'), 'ผู้ใช้ใหม่เห็นหน้าถามชื่อเรื่องที่ชอบ');
  await n.screenshot({ path: SHOT + '/o1-welcome.png' });
  await n.tap('#chips button'); await n.waitForTimeout(600);
  assert(!(await n.isVisible('#onb')) && await n.evaluate(() => isOpen()), 'แตะชื่อแนะนำ = ค้นแล้วเปิดแฟ้มให้');
  assert(await n.isVisible('#tip') && (await n.textContent('#tip')).includes('แตะแผ่น'), 'มีป้ายชี้ให้แตะแผ่น');
  await n.waitForFunction(() => S.folders.length === 3, null, { timeout: 5000 }).catch(() => {});
  assert(ol.includes('q:Studio Ghibli') && ol.includes('q:Final Fantasy'), 'ใส่แผ่นเริ่มต้นให้ด้วย');
  await n.screenshot({ path: SHOT + '/o2-tip-disc.png' });
  assert(await n.waitForFunction(() => S.folders.length === 3, null, { timeout: 5000 }).then(() => true, () => false), 'มี 3 แฟ้ม (ของผู้ใช้ + เริ่มต้น 2)');
  await n.waitForTimeout(400);
  assert(await n.isVisible('#tip'), 'ป้ายยังอยู่หลังแผ่นเริ่มต้นโหลดเสร็จ');
  await n.tap('#folders .case.open .pk .disc'); await n.waitForTimeout(1200);
  assert(await n.isVisible('#tip') && (await n.textContent('#tip')).includes('เนื้อเพลง'), 'เล่นแล้ว ป้ายชี้ปุ่มเนื้อเพลง');
  const tb = await n.locator('#tip').boundingBox(), scb = await n.locator('#screen').boundingBox();
  assert(tb.y >= scb.y + scb.height || tb.y + tb.height <= scb.y, 'ป้ายไม่ทับจอวิดีโอ');
  await n.screenshot({ path: SHOT + '/o3-tip-lyrics.png' });
  await n.tap('#lyb'); await n.waitForTimeout(400);
  assert(!(await n.isVisible('#tip')) && await n.evaluate(() => localStorage.getItem('cdp.onb') === 'done'), 'เปิดเนื้อเพลง = จบบทสอน');
  await n.reload(); await n.waitForTimeout(600);
  assert(!(await n.isVisible('#onb')), 'เปิดครั้งต่อไปไม่ขึ้นบทสอนซ้ำ');
  // ข้ามบทสอน = ได้แผ่นเริ่มต้นอย่างเดียว
  const k = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); const kl = [];
  await setup(k, kl, { onb: true }); await k.goto(BASE); await k.waitForTimeout(600);
  await k.screenshot({ path: SHOT + '/o4-welcome-desktop.png' });
  await k.click('#onbskip');
  assert(await k.waitForFunction(() => S.folders.length === 2 && localStorage.getItem('cdp.onb') === 'done', null, { timeout: 5000 }).then(() => true, () => false), 'ข้ามแล้วยังได้แผ่นเริ่มต้น 2 แฟ้ม');
  assert(await k.evaluate(() => S.folders.every(f => f.starter)), 'แผ่นเริ่มต้นถูกทำเครื่องหมายไว้ (ไม่ยัดเข้าบัญชีเดิม)');
  // ค้นไม่สำเร็จ: ต้องเห็นเหตุผลในหน้าต่างบทสอน
  const e3 = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await setup(e3, [], { onb: true });
  await e3.route(/functions\/v1\/api/, r => r.fulfill({ status: 429, json: { error: 'ใช้งานถี่เกินไป' } }));
  await e3.goto(BASE); await e3.waitForTimeout(600); await e3.fill('#onbq', 'x'); await e3.click('#onbgo'); await e3.waitForTimeout(500);
  assert(await e3.isVisible('#onberr') && (await e3.textContent('#onberr')).includes('ถี่เกินไป') && await e3.isVisible('#onb'), 'ค้นไม่สำเร็จ บอกเหตุผลในหน้าต่าง');

  assert(errs.length === 0, 'ไม่มี error ในหน้า: ' + errs.join(' | '));
  await b.close();
})();
