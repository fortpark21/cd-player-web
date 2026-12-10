import { guesses, rank, confident } from '../supabase/functions/api/match.js';
import assert from 'node:assert';
const L = (id, artistName, trackName, duration, synced = true) => ({ id, artistName, trackName, duration, syncedLyrics: synced ? '[00:01.00] x' : null, plainLyrics: 'x' });
function pick(title, ch, dur, list) {
  const r = rank(list, guesses(title, ch), dur, ch);
  return r[0] && confident(r[0]) ? r[0].x.id : null;
}
// 1) ชื่อเพลงในวงเล็บญี่ปุ่น
assert.equal(pick('YOASOBI「アイドル」 Official Music Video', 'Ayase / YOASOBI', 213,
  [L(1, 'Ado', 'うっせぇわ', 213), L(2, 'YOASOBI', 'アイドル', 214), L(3, 'YOASOBI', '夜に駆ける', 261)]), 2);
// 2) ความยาวใกล้กันแต่คนละเพลง ต้องไม่เลือกเพลงผิด
assert.equal(pick('Lady Gaga, Bruno Mars - Die With A Smile (Official Music Video)', 'Lady Gaga', 252,
  [L(1, 'Kesha', 'Die Young', 252), L(2, 'Lady Gaga & Bruno Mars', 'Die With a Smile', 251)]), 2);
// 3) เพลงเกมบรรเลง: ไม่มีอันไหนตรงจริง → ต้องไม่เดา
assert.equal(pick('Main Theme', 'Nintendo', 120, [L(1, 'Metallica', 'The Unforgiven', 120), L(2, 'Some Band', 'Main Theme Song', 240)]), null);
// 4) ผลเดียวที่ความยาวตรงแต่ชื่อไม่ตรง → ไม่เดา (ต้นเหตุบั๊กเดิม)
assert.equal(pick('Hikaru Utada - First Love', 'Hikaru Utada', 260, [L(1, 'Aimer', 'Kataomoi', 260)]), null);
// 5) ช่อง Topic + ชื่อเพลงล้วน
assert.equal(pick('Shape of You', 'Ed Sheeran - Topic', 234, [L(1, 'Ed Sheeran', 'Shape of You', 233), L(2, 'Ed Sheeran', 'Perfect', 263)]), 1);
// 6) แบบ ชื่อเพลง / ศิลปิน
assert.equal(pick('Lemon / 米津玄師', 'Kenshi Yonezu 米津玄師', 255, [L(1, '米津玄師', 'Lemon', 256), L(2, 'Lemon Demon', 'Two Trucks', 255)]), 1);
// 7) ไทย
assert.equal(pick('ทางของฝุ่น - อะตอม ชนกันต์ [Official MV]', 'Atom Chanakan', 300, [L(1, 'อะตอม ชนกันต์', 'ทางของฝุ่น', 298), L(2, 'Bodyslam', 'ความเชื่อ', 300)]), 1);
console.log('match tests ok');
