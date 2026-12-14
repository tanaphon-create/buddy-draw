// สุ่มบัดดี้ — เชื่อมกับ Apps Script ของระบบนี้เอง (Google Sheet เก็บข้อมูล)
// วาง URL ของ Web app (ลงท้ายด้วย /exec) หลัง Deploy apps-script/Code.gs
export const API_URL = 'https://script.google.com/macros/s/AKfycbypKmqhFmj_gcGf3ynX9NoyTQVyr8ePKTJyeWUFSapTwc-bIRpaOfmQYJ2q4Nr9Tplm/exec';

const forceLocal = new URLSearchParams(location.search).has('local');
export const isDemo = () => forceLocal || !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(API_URL);

export async function call(a, body = {}) {
  if (isDemo()) return mock(a, body);
  let r;
  try { r = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ a, ...body }) }); } // text/plain → ไม่มี preflight
  catch { throw Object.assign(new Error('เชื่อมต่อไม่ได้ — ตรวจอินเทอร์เน็ต'), { net: true }); }
  let j; try { j = await r.json(); } catch { throw new Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง'); }
  if (!j.ok) throw Object.assign(new Error(j.error || 'เกิดข้อผิดพลาด'), { gone: !!j.gone, taken: !!j.taken });
  return j;
}

// เรียกซ้ำทุก ms มิลลิวินาที (หยุดตอนแท็บซ่อน)
export function poll(ms, fn) {
  let t = null, stopped = false, busy = false;
  const tick = async () => {
    if (stopped) return;
    if (document.hidden || busy) { t = setTimeout(tick, ms); return; }
    busy = true; try { await fn(); } catch (e) { console.warn(e); } busy = false;
    if (!stopped) t = setTimeout(tick, ms);
  };
  const vis = () => { if (!document.hidden && !busy) { clearTimeout(t); tick(); } };
  document.addEventListener('visibilitychange', vis);
  tick();
  return { now() { clearTimeout(t); tick(); }, stop() { stopped = true; clearTimeout(t); document.removeEventListener('visibilitychange', vis); } };
}

/* ───── โหมดทดลอง: จำลองเซิร์ฟเวอร์ใน localStorage (เปิดหลายแท็บในเครื่องเดียวได้) ───── */
const MK = 'bd_mock';
const load = () => { try { return JSON.parse(localStorage.getItem(MK)) || { rooms: [], pl: [] }; } catch { return { rooms: [], pl: [] }; } };
const rnd = (n, c) => Array.from({ length: n }, () => c[Math.floor(Math.random() * c.length)]).join('');
const clean = (s, m) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, m);
const norm = (s) => clean(s, 40).toLowerCase();
async function mock(a, p) {
  await new Promise((r) => setTimeout(r, 150 + Math.random() * 250));
  const D = load(), save = () => localStorage.setItem(MK, JSON.stringify(D));
  const room = D.rooms.find((x) => x.room === p.room);
  const list = D.pl.filter((x) => x.room === p.room);
  const fail = (error, extra) => { throw Object.assign(new Error(error), extra || {}); };
  const admin = () => { if (!room) fail('ไม่พบห้องนี้'); if (room.admin !== p.admin) fail('ไม่มีสิทธิ์จัดการห้องนี้'); };
  const me = list.find((x) => x.token === p.token);
  switch (a) {
    case 'create': {
      const r = { room: rnd(5, '23456789ABCDEFGHJKMNPQRSTUVWXYZ'), title: clean(p.title, 60) || 'สุ่มบัดดี้', admin: rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789'), state: 'open' };
      D.rooms.push(r); save(); return { ok: true, room: r.room, admin: r.admin };
    }
    case 'info': if (!room) fail('ไม่พบห้องนี้ — ตรวจรหัสห้อง', { gone: true }); return { ok: true, title: room.title, state: room.state, count: list.length };
    case 'join': {
      if (!room) fail('ไม่พบห้องนี้', { gone: true });
      const name = clean(p.name, 30); if (!name) fail('ใส่ชื่อก่อนนะ');
      const same = list.find((x) => norm(x.name) === norm(name));
      if (same && p.code) { if (same.code !== String(p.code).trim()) fail('รหัส 4 หลักไม่ถูกต้อง'); return { ok: true, token: same.token, name: same.name, code: same.code }; }
      if (room.state !== 'open') fail('ปิดรับลงชื่อแล้ว');
      if (same && same !== me) fail('ชื่อนี้มีคนลงแล้ว — ถ้าเป็นเราเองที่เปลี่ยนเครื่อง ให้ใส่รหัส 4 หลัก', { taken: true });
      if (me) { me.name = name; save(); return { ok: true, token: me.token, name, code: me.code }; }
      const n = { room: p.room, token: rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789'), name, code: rnd(4, '0123456789'), target: '', seen: '', at: Date.now() };
      D.pl.push(n); save(); return { ok: true, token: n.token, name, code: n.code };
    }
    case 'me': {
      if (!room) fail('ไม่พบห้องนี้', { gone: true });
      const res = { ok: true, title: room.title, state: room.state, count: list.length };
      if (me) Object.assign(res, { name: me.name, code: me.code, inDraw: !!me.target, seen: !!me.seen }, me.seen ? { buddy: me.target } : {});
      return res;
    }
    case 'draw': {
      if (!room) fail('ไม่พบห้องนี้', { gone: true });
      if (room.state === 'open') fail('ยังไม่เริ่มจับฉลาก');
      if (!me) fail('ไม่พบชื่อของเราในห้องนี้'); if (!me.target) fail('ลงชื่อไม่ทันรอบนี้');
      if (!me.seen) { me.seen = Date.now(); save(); }
      return { ok: true, buddy: me.target };
    }
    case 'host': admin(); return { ok: true, title: room.title, state: room.state, players: list.sort((x, y) => x.at - y.at).map((x) => ({ name: x.name, seen: !!x.seen, inDraw: !!x.target })) };
    case 'start': {
      admin(); if (list.length < 3) fail('ต้องมีอย่างน้อย 3 คน');
      const s = list.slice(); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
      s.forEach((x, i) => { x.target = s[(i + 1) % s.length].name; x.seen = ''; });
      room.state = 'drawn'; save(); return { ok: true };
    }
    case 'reopen': admin(); list.forEach((x) => { x.target = ''; x.seen = ''; }); room.state = 'open'; save(); return { ok: true };
    case 'kick': { admin(); if (room.state !== 'open') fail('ลบชื่อได้เฉพาะตอนเปิดรับลงชื่อ'); const m = list.find((x) => norm(x.name) === norm(p.name)); if (m) D.pl.splice(D.pl.indexOf(m), 1); save(); return { ok: true }; }
    case 'rename': admin(); room.title = clean(p.title, 60) || room.title; save(); return { ok: true };
    case 'close': admin(); room.state = 'end'; save(); return { ok: true };
  }
  fail('ไม่รู้จักคำสั่ง');
}
