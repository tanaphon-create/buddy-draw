/**
 * สุ่มบัดดี้ (Buddy Draw) — Apps Script backend
 * ข้อมูลเก็บใน Google Sheet "สุ่มบัดดี้ — ข้อมูล" (สร้างให้อัตโนมัติครั้งแรก)
 *   แท็บ ห้อง:     room | title | admin | state(open/drawn/end) | created
 *   แท็บ ผู้เล่น:   room | token | name | code | target | seen | at
 * ติดตั้ง: วางโค้ดนี้ใน script.google.com → Deploy → New deployment → Web app
 *   Execute as: Me · Who has access: Anyone → คัดลอก URL (/exec) ไปใส่ใน js/api.js
 */
const SHEET_NAME = 'สุ่มบัดดี้ — ข้อมูล';
const T_ROOM = 'ห้อง', T_PL = 'ผู้เล่น';
const ROOM_H = ['room', 'title', 'admin', 'state', 'created'];
const PL_H = ['room', 'token', 'name', 'code', 'target', 'seen', 'at'];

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

/* ───── Sheet helpers ───── */
function book() {
  const pr = PropertiesService.getScriptProperties();
  let id = pr.getProperty('SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    pr.setProperty('SHEET_ID', ss.getId());
    const a = ss.getSheets()[0]; a.setName(T_ROOM); a.appendRow(ROOM_H); a.setFrozenRows(1);
    const b = ss.insertSheet(T_PL); b.appendRow(PL_H); b.setFrozenRows(1);
    b.getRange('B:B').setNumberFormat('@'); b.getRange('D:D').setNumberFormat('@');
    a.getRange('A:A').setNumberFormat('@'); b.getRange('A:A').setNumberFormat('@');
  }
  return ss;
}
function table(name, head) {
  const sh = book().getSheetByName(name);
  const v = sh.getDataRange().getValues();
  const rows = v.slice(1).map((r, i) => { const o = { _row: i + 2 }; head.forEach((h, j) => (o[h] = r[j])); return o; });
  return { sh, rows };
}
function write(t, o, head) { t.sh.getRange(o._row, 1, 1, head.length).setValues([head.map((h) => o[h] === undefined ? '' : o[h])]); }
function rnd(n, chars) { let s = ''; for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)]; return s; }
const clean = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => clean(s, 40).toLowerCase();

function getRoom(code) {
  const t = table(T_ROOM, ROOM_H);
  const r = t.rows.find((x) => String(x.room) === String(code));
  return r ? { t, r } : null;
}
function players(code) {
  const t = table(T_PL, PL_H);
  return { t, list: t.rows.filter((x) => String(x.room) === String(code)) };
}
function needAdmin(p) {
  const g = getRoom(p.room);
  if (!g) throw new Error('ไม่พบห้องนี้');
  if (!p.admin || String(g.r.admin) !== String(p.admin)) throw new Error('ไม่มีสิทธิ์จัดการห้องนี้');
  return g;
}
// สุ่มแบบวงกลมเดียว: สลับลำดับแล้วให้แต่ละคนได้คนถัดไป → ไม่มีใครได้ชื่อตัวเอง และไม่มีคู่จับกันเอง (เมื่อมี 3 คนขึ้นไป)
function assign(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  a.forEach((p, i) => { p.target = a[(i + 1) % a.length].name; p.seen = ''; });
}

/* ───── Actions ───── */
const ACTIONS = {
  create(p) {
    const t = table(T_ROOM, ROOM_H);
    let code;
    do { code = rnd(5, '23456789ABCDEFGHJKMNPQRSTUVWXYZ'); } while (t.rows.some((x) => String(x.room) === code));
    const admin = rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789');
    t.sh.appendRow([code, clean(p.title, 60) || 'สุ่มบัดดี้', admin, 'open', new Date()]);
    return { ok: true, room: code, admin };
  },
  // ข้อมูลสาธารณะของห้อง (มือถือใช้ตอนเปิดหน้า)
  info(p) {
    const g = getRoom(p.room);
    if (!g) return { ok: false, gone: true, error: 'ไม่พบห้องนี้ — ตรวจรหัสห้อง' };
    return { ok: true, title: g.r.title, state: g.r.state, count: players(p.room).list.length };
  },
  join(p) {
    const g = getRoom(p.room);
    if (!g) return { ok: false, gone: true, error: 'ไม่พบห้องนี้' };
    const name = clean(p.name, 30);
    if (!name) return { ok: false, error: 'ใส่ชื่อก่อนนะ' };
    const P = players(p.room);
    const same = P.list.find((x) => norm(x.name) === norm(name));
    // เปลี่ยนเครื่อง: ชื่อเดิม + รหัส 4 หลัก → ได้ตัวตนเดิมคืน
    if (same && p.code) {
      if (String(same.code) !== String(p.code).trim()) return { ok: false, error: 'รหัส 4 หลักไม่ถูกต้อง' };
      return { ok: true, token: same.token, name: same.name, code: String(same.code) };
    }
    const mine = p.token && P.list.find((x) => String(x.token) === String(p.token));
    if (g.r.state !== 'open') return { ok: false, error: 'ปิดรับลงชื่อแล้ว' };
    if (same && same !== mine) return { ok: false, taken: true, error: 'ชื่อนี้มีคนลงแล้ว — ถ้าเป็นเราเองที่เปลี่ยนเครื่อง ให้ใส่รหัส 4 หลัก' };
    if (mine) { mine.name = name; write(P.t, mine, PL_H); return { ok: true, token: mine.token, name, code: String(mine.code) }; }
    const token = rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789'), code = rnd(4, '0123456789');
    P.t.sh.appendRow([p.room, token, name, code, '', '', new Date()]);
    return { ok: true, token, name, code };
  },
  // สถานะของฉัน — ไม่ส่งชื่อบัดดี้ จนกว่าจะกดจับ
  me(p) {
    const g = getRoom(p.room);
    if (!g) return { ok: false, gone: true, error: 'ไม่พบห้องนี้' };
    const P = players(p.room);
    const m = P.list.find((x) => String(x.token) === String(p.token || '~'));
    const res = { ok: true, title: g.r.title, state: g.r.state, count: P.list.length };
    if (m) { res.name = m.name; res.code = String(m.code); res.inDraw = !!m.target; res.seen = !!m.seen; if (m.seen) res.buddy = m.target; }
    return res;
  },
  draw(p) {
    const g = getRoom(p.room);
    if (!g) return { ok: false, gone: true, error: 'ไม่พบห้องนี้' };
    if (g.r.state === 'open') return { ok: false, error: 'ยังไม่เริ่มจับฉลาก' };
    const P = players(p.room);
    const m = P.list.find((x) => String(x.token) === String(p.token || '~'));
    if (!m) return { ok: false, error: 'ไม่พบชื่อของเราในห้องนี้' };
    if (!m.target) return { ok: false, error: 'ลงชื่อไม่ทันรอบนี้' };
    if (!m.seen) { m.seen = new Date(); write(P.t, m, PL_H); }
    return { ok: true, buddy: m.target };
  },
  // หน้าครู: เห็นแค่ใครลงชื่อ/ใครจับแล้ว ไม่เห็นว่าใครได้ใคร
  host(p) {
    const g = needAdmin(p);
    const list = players(p.room).list.sort((a, b) => new Date(a.at) - new Date(b.at)).map((x) => ({ name: x.name, seen: !!x.seen, inDraw: !!x.target }));
    return { ok: true, title: g.r.title, state: g.r.state, players: list };
  },
  start(p) {
    const g = needAdmin(p);
    const P = players(p.room);
    if (P.list.length < 3) return { ok: false, error: 'ต้องมีอย่างน้อย 3 คน' };
    assign(P.list);
    P.list.forEach((x) => write(P.t, x, PL_H));
    g.r.state = 'drawn'; write(g.t, g.r, ROOM_H);
    return { ok: true };
  },
  reopen(p) {
    const g = needAdmin(p);
    const P = players(p.room);
    P.list.forEach((x) => { x.target = ''; x.seen = ''; write(P.t, x, PL_H); });
    g.r.state = 'open'; write(g.t, g.r, ROOM_H);
    return { ok: true };
  },
  kick(p) {
    const g = needAdmin(p);
    if (g.r.state !== 'open') return { ok: false, error: 'ลบชื่อได้เฉพาะตอนเปิดรับลงชื่อ' };
    const P = players(p.room);
    const m = P.list.find((x) => norm(x.name) === norm(p.name));
    if (m) P.t.sh.deleteRow(m._row);
    return { ok: true };
  },
  rename(p) {
    const g = needAdmin(p);
    g.r.title = clean(p.title, 60) || g.r.title; write(g.t, g.r, ROOM_H);
    return { ok: true };
  },
  close(p) {
    const g = needAdmin(p);
    g.r.state = 'end'; write(g.t, g.r, ROOM_H);
    return { ok: true };
  },
};
