// ของจำลองที่ใช้ร่วมกัน: YouTube, Supabase, LRCLIB, MyMemory (ไม่ต้องต่อเน็ตจริง)
const fs = require('fs');
const UMD = fs.readFileSync(process.env.SUPA_UMD, 'utf8');
const FAKE_YT = `window.YT={Player:function(id,o){const el=document.getElementById(id),f=document.createElement('iframe');f.id=id;f.src='about:blank';f.style.background='#600';el.replaceWith(f);
  let t=0;const me=this;Object.assign(this,{setVolume(){},loadVideoById(v){me.vid=v;setTimeout(()=>o.events.onStateChange({data:1}),50)},stopVideo(){},pauseVideo(){o.events.onStateChange({data:2})},playVideo(){o.events.onStateChange({data:1})},
  getCurrentTime(){return t+=.25},getDuration(){return 200},seekTo(){},getVideoData(){return{author:'x'}}});setTimeout(()=>o.events.onReady(),30)}};setTimeout(()=>window.onYouTubeIframeAPIReady&&onYouTubeIframeAPIReady(),10);`;
const tracks = [1, 2, 3].map(i => ({ id: 'vid0000000' + i, title: 'Song ' + i, dur: 200, ch: 'Ch', chId: 'UC1' }));
const LRC = { id: 77, artistName: 'YOASOBI', trackName: 'アイドル', duration: 200, syncedLyrics: '[00:00.10] 無敵の笑顔で\n[00:03.00] 荒らすメディア', plainLyrics: 'x' };
const FAKE_USER = { id: '11111111-1111-1111-1111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'tester@example.com', user_metadata: { full_name: 'Tester' }, app_metadata: { provider: 'google' } };
function setup(page, log, opts = {}) {
  return Promise.all([
    opts.onb ? null : page.addInitScript(() => localStorage.setItem('cdp.onb', 'done')),   // ข้ามบทสอนใช้งาน ยกเว้นเทสต์ที่ทดสอบมันเอง
    page.route(/fonts\.(googleapis|gstatic)/, r => r.abort()),
    page.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, r => r.fulfill({ body: UMD, contentType: 'application/javascript' })),
    page.route(/cdn\.jsdelivr\.net\/npm\/(kuroshiro|pinyin)/, r => r.abort()),
    page.route(/youtube\.com\/iframe_api/, r => r.fulfill({ body: FAKE_YT, contentType: 'application/javascript' })),
    page.route(/i\.ytimg\.com/, r => r.abort()),
    page.route(/mymemory/, r => { const q = new URL(r.request().url()).searchParams.get('q'); r.fulfill({ json: { responseStatus: 200, responseData: { translatedText: q.split('\n').map(x => 'แปล:' + x).join('\n') } } }); }),
    page.route(/functions\/v1\/api/, async r => {
      const u = new URL(r.request().url()), op = u.searchParams.get('op'); log.push('api:' + op);
      if (op === 'disc') { const q = u.searchParams.get('q'); log.push('q:' + q);
        const tr = q === 'test game' || !opts.onb ? tracks : [1, 2, 3].map(i => ({ ...tracks[0], id: (q.replace(/\W/g, '') + 'xxxxxxxxxx').slice(0, 9) + i, title: q + ' song ' + i }));
        return r.fulfill({ json: { name: opts.onb ? q + ' OST' : 'Test OST', kind: 'playlist', tracks: tr, note: '', skippedLong: 0, maxSec: 360 } }); }
      if (op === 'lyrics') return u.searchParams.get('id') ? r.fulfill({ json: { best: LRC, alts: [], sure: true } })
        : r.fulfill({ json: { best: null, sure: false, guess: { artist: '', track: 'Song 1' }, alts: [{ id: 77, artist: 'YOASOBI', track: 'アイドル', dur: 200, synced: true }] } });
      if (op === 'refresh') { const b = JSON.parse(r.request().postData()); const m = {}; b.ids.forEach(i => m[i] = { id: i, title: 'Fresh ' + i, dur: 201, ch: 'C', chId: 'U' }); return r.fulfill({ json: { tracks: m } }); }
      r.fulfill({ status: 404, json: { error: 'x' } });
    }),
    page.route(/supabase\.co\/rest\/v1\/libraries/, async r => {
      const m = r.request().method(); log.push('db:' + m);
      if (m === 'GET') return r.fulfill({ json: log.row && !log.wiped ? [log.row] : [] });   // จำแถวที่บันทึกไว้เหมือนฐานข้อมูลจริง
      log.upserted = JSON.parse(r.request().postData());
      if (m === 'POST') log.row = { data: log.upserted.data, updated_at: log.upserted.updated_at };
      if (m === 'PATCH' && log.row && !log.wiped) log.row = { data: log.upserted.data, updated_at: log.upserted.updated_at };
      if (m === 'PATCH') return r.fulfill({ json: log.wiped ? [] : [{ user_id: log.upserted.user_id || 'x' }] });
      return r.fulfill({ status: 201, json: [] });
    }),
    page.route(/supabase\.co\/auth\/v1\/logout/, r => { log.push('logout'); r.fulfill({ status: 204, body: '' }); }),
    page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: FAKE_USER })),
  ]);
}
module.exports = { setup, FAKE_USER, tracks };
