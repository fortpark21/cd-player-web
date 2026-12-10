# CD Player (web) — คู่มือสำหรับ Claude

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
```
e2e จำลอง YouTube/Supabase/LRCLIB/MyMemory ทั้งหมด (ไม่ต้องต่อเน็ต) ภาพอยู่ที่ /tmp/cdshots
