# DiscBinder (เดิม CD Player, repo cd-player-web) — คู่มือสำหรับ Claude

เว็บแอปไฟล์เดียว `index.html` (HTML/CSS/JS ล้วน ไม่มี build) โฮสต์บน GitHub Pages จาก branch `main`
ต้นฉบับคือโปรแกรมเดสก์ท็อป `CD-Player.exe` (Node/Express) — เวอร์ชันนี้แยกเซิร์ฟเวอร์ไปเป็น Supabase

## เจ้าของ (Andy)
- ไม่ใช่โปรแกรมเมอร์ อธิบายภาษาไทยง่ายๆ · อยากให้ถามยืนยันน้อยที่สุด ทำเองได้ก็ทำ
- repo ต้อง Public (GitHub Pages ฟรี)

## ส่วนประกอบ
- `index.html` — หน้าเว็บทั้งหมด · `SB_URL`/`SB_KEY` = publishable key (เปิดเผยได้) · ห้ามใส่ secret key
- `supabase/functions/api/` — Edge Function `api` (op=disc|lyrics|refresh) ใช้ secret `YT_API_KEY` · `match.js` จับคู่เนื้อเพลง
- `supabase/migrations/` — ตาราง `libraries` (RLS เจ้าของเท่านั้น), `api_cache`, `rate_hits`, ฟังก์ชัน `rate_hit`
- Google Cloud: โปรเจกต์ `dogwood-abbey-470321-b4` (My First Project, บัญชี fortpark21 = `authuser=1`) — YouTube Data API key + OAuth client "CD Player Web" (In production) · ห้ามแตะโปรเจกต์ Menalars `heroic-district-474413-p4`
- Supabase project: `cd-player-web` ref `brqihthjssozwfucofqm` (สิงคโปร์) — **อย่าแตะโปรเจกต์ Menalars (`oidvrclhnndjnhjfcvyp`)**

## กฎของ YouTube ที่ต้องรักษา (เหตุผลทางกฎหมาย)
1. จอวิดีโอต้องมองเห็นและ ≥ 200x200 ตลอดเวลาที่เล่น ห้ามมีอะไรบัง (`#screen` อยู่ใต้ body โดยตรง ลอยมุมจอเมื่อเปิดแฟ้ม/เนื้อเพลง)
2. ห้ามดึงหน้าเว็บ YouTube (scrape) ใช้ YouTube Data API เท่านั้น · ห้ามซ่อน/ข้ามโฆษณา
3. ข้อมูลวิดีโอที่เก็บต้องรีเฟรชภายใน 30 วัน (`refreshMeta` ทำทุก 25 วัน, แคชเซิร์ฟเวอร์ ≤ 25 วัน)
4. ต้องมีลิงก์ YouTube ToS + privacy.html

## ทดสอบ
```bash
node test/match.test.mjs
python3 -m http.server 8790 &   # ที่โฟลเดอร์ repo
npm i @supabase/supabase-js@2 --prefix /tmp/sb && SUPA_UMD=/tmp/sb/node_modules/@supabase/supabase-js/dist/umd/supabase.js node test/e2e.js
SUPA_UMD=... node test/mobile.e2e.js   # มือถือ: แตะ/ปัด/กดค้างลากด้วยนิ้วจริง (CDP), PWA, ออฟไลน์, หน้านโยบาย
```
e2e จำลอง YouTube/Supabase/LRCLIB/MyMemory ทั้งหมด (ไม่ต้องต่อเน็ต, ของจำลองอยู่ใน `test/mock.js`) ภาพอยู่ที่ /tmp/cdshots

## มือถือ + แอป (PWA)
- จอสัมผัส: แตะแผ่น = เล่น · ปัด = เลื่อนจอ · กดค้าง 0.3 วิ = ลาก · กดค้างนาน 0.7 วิแล้วปล่อย = เปลี่ยนชื่อ (`HOLD_MS`/`RENAME_MS`) · ถังขยะโผล่เฉพาะตอนลาก
- มือถือเปิดแฟ้ม/เนื้อเพลง: จอวิดีโอย้ายไปบนสุดเต็มกว้าง (ตัว iframe ต้อง ≥200px ไม่นับขอบ 2px)
- `manifest.webmanifest`, `sw.js` (เน็ตก่อน-แคชทีหลัง เฉพาะไฟล์ของเว็บเราเอง ห้ามแคชของ YouTube), `icons/` · เปลี่ยนรายการไฟล์ใน sw.js → เพิ่มเลข `CACHE`
- `privacy.html` เขียนตามเกณฑ์ Google OAuth + YouTube API (Limited Use, ลิงก์ ToS/Privacy, การถอนสิทธิ์, การลบข้อมูล) · ปุ่ม “ลบข้อมูลในบัญชี” ในแฟ้ม = ลบแถว `libraries` + ออกจากระบบ · บันทึกครั้งต่อๆ ไปใช้ update (แถวหาย = ถูกลบจากเครื่องอื่น → ออกจากระบบ ไม่สร้างคืน)

## ผู้ใช้ใหม่ (บทสอน + แผ่นเริ่มต้น)
- คลังว่าง + `localStorage['cdp.onb']` ยังไม่ done → หน้าต่าง `#onb` ถามชื่อเรื่องที่ชอบ (ชิป `SUGGEST`) → ค้นด้วย `addFromQuery` → ป้าย `#tip` ชี้แผ่น → เล่นแล้วชี้ปุ่มเนื้อเพลง → เปิดเนื้อเพลง = done
- แผ่นเริ่มต้น `STARTER` = ค้นผ่าน API แบบเงียบ (`addFromQuery(q,true)`) ไม่ฝังรหัสวิดีโอ (ข้อมูล YouTube ต้องรีเฟรชใน 30 วัน และแคชเซิร์ฟเวอร์ใช้ร่วมกันจึงไม่กินโควตา)
- เทสต์: `setup(page, log)` ตั้ง onb=done ให้อัตโนมัติ · ส่ง `{ onb: true }` เพื่อทดสอบบทสอน
- ป้าย `#tip` ห้ามทับจอวิดีโอ (`placeTip` ย้ายขึ้นบนถ้าชน)
