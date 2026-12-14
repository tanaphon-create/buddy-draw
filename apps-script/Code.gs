/**
 * สุ่มบัดดี้ (Buddy Draw) — Apps Script backend แบบไม่เก็บข้อมูล
 *
 * - ไม่ใช้ Google Sheet / Drive: ข้อมูลห้องอยู่ใน CacheService ชั่วคราวเท่านั้น
 *   (ไม่มีหน้าจอให้เปิดดู และหายเองภายใน 6 ชั่วโมงหลังใช้งานครั้งล่าสุด หรือทันทีที่ผู้จัดกด "ลบห้อง")
 * - ชื่อบัดดี้ถูกเข้ารหัสด้วยกุญแจที่สร้างบนมือถือของผู้เล่นแต่ละคน
 *   เซิร์ฟเวอร์ใช้กุญแจแค่ตอนกด "เริ่มสุ่ม" แล้วลบทิ้งทันที → หลังสุ่ม เก็บไว้แต่ข้อความที่อ่านไม่ออก
 *   ผู้จัด/เจ้าของระบบจึงไม่รู้ว่าใครได้ใคร มีแต่มือถือของผู้เล่นที่ถอดรหัสได้
 *
 * ติดตั้ง: วางโค้ดนี้ → Deploy → Manage deployments → แก้ไข → New version (URL เดิม)
 */
const TTL = 21600; // 6 ชั่วโมง (สูงสุดของ CacheService)
const cache = () => CacheService.getScriptCache();

function doGet(e) { return out(handle(e.parameter || {})); }
function doPost(e) {
  let b = {};
  try { b = JSON.parse(e.postData.contents || '{}'); } catch (err) { return out({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' }); }
  return out(handle(b));
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle(p) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const fn = ACTIONS[p.a];
    if (!fn) return { ok: false, error: 'ไม่รู้จักคำสั่ง' };
    return fn(p);
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/* ───── helpers ───── */
const RK = (code) => 'room:' + String(code || '').toUpperCase();
function load(code) { const s = cache().get(RK(code)); return s ? JSON.parse(s) : null; }
function save(code, r) { cache().put(RK(code), JSON.stringify(r), TTL); }
function rnd(n, chars) { let s = ''; for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)]; return s; }
const clean = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => clean(s, 40).toLowerCase();
const GONE = { ok: false, gone: true, error: 'ไม่พบห้องนี้ (อาจถูกลบแล้ว) — ตรวจรหัสห้อง' };

function sha(str) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, str, Utilities.Charset.UTF_8); }
function hex(bytes) { return bytes.map((b) => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
// เข้ารหัส "BD|ชื่อ" ด้วย keystream = SHA-256(key:0), SHA-256(key:1), … (กุญแจใช้ครั้งเดียว)
function seal(key, text) {
  const data = Utilities.newBlob('BD|' + text).getBytes();
  let ks = [];
  for (let i = 0; ks.length < data.length; i++) ks = ks.concat(sha(key + ':' + i));
  return Utilities.base64Encode(data.map((b, i) => b ^ ks[i]));
}
function findMe(r, token) { return r.players.find((x) => x.token === String(token || '~')); }
function needAdmin(p) {
  const r = load(p.room);
  if (!r) throw new Error('ไม่พบห้องนี้ (อาจถูกลบแล้ว)');
  if (!p.admin || r.admin !== String(p.admin)) throw new Error('ไม่มีสิทธิ์จัดการห้องนี้');
  return r;
}
const KEY_RE = /^[A-Z2-9]{8}$/;
const H_RE = /^[0-9a-f]{64}$/;

/* ───── Actions ───── */
const ACTIONS = {
  create(p) {
    let code;
    do { code = rnd(5, '23456789ABCDEFGHJKMNPQRSTUVWXYZ'); } while (load(code));
    const admin = rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789');
    save(code, { title: clean(p.title, 60) || 'สุ่มบัดดี้', admin, state: 'open', round: 1, players: [] });
    return { ok: true, room: code, admin };
  },
  info(p) {
    const r = load(p.room); if (!r) return GONE;
    return { ok: true, title: r.title, state: r.state, round: r.round, count: r.players.length };
  },
  // ลงชื่อ: มือถือส่งกุญแจ (key) มาด้วย ใช้เข้ารหัสตอนเริ่มสุ่มแล้วจะถูกลบ
  join(p) {
    const r = load(p.room); if (!r) return GONE;
    const name = clean(p.name, 30);
    if (!name) return { ok: false, error: 'ใส่ชื่อก่อนนะ' };
    const same = r.players.find((x) => norm(x.name) === norm(name));
    // เปลี่ยนเครื่อง: ชื่อเดิม + รหัสลับ (เครื่องส่งมาแค่ค่า hash ของรหัส ไม่ส่งรหัสจริง)
    if (p.proof) {
      if (!same || same.h !== String(p.proof)) return { ok: false, error: 'ชื่อหรือรหัสลับไม่ถูกต้อง' };
      return { ok: true, token: same.token, name: same.name };
    }
    if (r.state !== 'open') return { ok: false, error: 'ปิดรับลงชื่อแล้ว' };
    const mine = findMe(r, p.token);
    if (same && same !== mine) return { ok: false, taken: true, error: 'ชื่อนี้มีคนลงแล้ว — ถ้าเป็นเราเองที่เปลี่ยนเครื่อง ให้ใส่รหัสลับ' };
    if (mine) { mine.name = name; save(p.room, r); return { ok: true, token: mine.token, name, round: r.round }; }
    const key = String(p.key || '');
    if (!KEY_RE.test(key)) return { ok: false, error: 'กุญแจไม่ถูกต้อง ลองรีเฟรชหน้า' };
    if (r.players.length >= 200) return { ok: false, error: 'ห้องเต็มแล้ว' };
    const token = rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789');
    r.players.push({ token, name, k: key, h: hex(sha('h:' + key)), ct: '', seen: false, at: Date.now() });
    save(p.room, r);
    return { ok: true, token, name, round: r.round };
  },
  me(p) {
    const r = load(p.room); if (!r) return GONE;
    const m = findMe(r, p.token);
    const res = { ok: true, title: r.title, state: r.state, round: r.round, count: r.players.length };
    if (m) { res.name = m.name; res.inDraw = !!m.ct; res.seen = m.seen; if (m.seen) res.ct = m.ct; }
    return res;
  },
  draw(p) {
    const r = load(p.room); if (!r) return GONE;
    if (r.state === 'open') return { ok: false, error: 'ยังไม่เริ่มจับฉลาก' };
    const m = findMe(r, p.token);
    if (!m) return { ok: false, error: 'ไม่พบชื่อของเราในห้องนี้' };
    if (!m.ct) return { ok: false, error: 'ลงชื่อไม่ทันรอบนี้' };
    if (!m.seen) { m.seen = true; save(p.room, r); }
    return { ok: true, ct: m.ct };
  },
  // หน้าผู้จัด: เห็นแค่ชื่อ/ใครจับแล้ว
  host(p) {
    const r = needAdmin(p);
    return { ok: true, title: r.title, state: r.state, players: r.players.map((x) => ({ name: x.name, seen: x.seen, inDraw: !!x.ct })) };
  },
  // สุ่มวงกลมเดียว (ไม่มีใครได้ตัวเอง) → เข้ารหัสด้วยกุญแจของแต่ละคน → ลบกุญแจทิ้ง
  start(p) {
    const r = needAdmin(p);
    if (r.state !== 'open') return { ok: false, error: 'สุ่มไปแล้ว — ถ้าจะสุ่มใหม่ ให้เปิดรับชื่อใหม่ก่อน' };
    const a = r.players.filter((x) => x.k);
    if (a.length < 3) return { ok: false, error: 'ต้องมีอย่างน้อย 3 คน' };
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    a.forEach((x, i) => { x.ct = seal(x.k, a[(i + 1) % a.length].name); x.seen = false; });
    r.players.forEach((x) => { delete x.k; });
    r.state = 'drawn'; save(p.room, r);
    return { ok: true };
  },
  // เปิดรับใหม่: ล้างผลสุ่มและรายชื่อ (กุญแจเดิมถูกลบไปแล้ว) — มือถือที่ยังเปิดอยู่จะลงชื่อใหม่ให้อัตโนมัติด้วยกุญแจใหม่
  reopen(p) {
    const r = needAdmin(p);
    r.players = []; r.state = 'open'; r.round = (r.round || 1) + 1; save(p.room, r);
    return { ok: true };
  },
  kick(p) {
    const r = needAdmin(p);
    if (r.state !== 'open') return { ok: false, error: 'ลบชื่อได้เฉพาะตอนเปิดรับลงชื่อ' };
    r.players = r.players.filter((x) => norm(x.name) !== norm(p.name)); save(p.room, r);
    return { ok: true };
  },
  // ลบห้องและข้อมูลทั้งหมดทันที
  remove(p) {
    needAdmin(p);
    cache().remove(RK(p.room));
    return { ok: true };
  },
};
