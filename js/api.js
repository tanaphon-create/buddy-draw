// สุ่มบัดดี้ — เชื่อมกับ Apps Script ของระบบนี้ (ไม่เก็บข้อมูล: ห้องอยู่ในหน่วยความจำชั่วคราวของสคริปต์)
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

/* ───── กุญแจ (สร้างและเก็บบนมือถือผู้เล่นเท่านั้น) ───── */
const KC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newKey() { const b = crypto.getRandomValues(new Uint8Array(8)); return Array.from(b, (x) => KC[x % KC.length]).join(''); }
export const fmtKey = (k) => k.slice(0, 4) + '-' + k.slice(4);
export const parseKey = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const enc = new TextEncoder();
async function sha(str) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(str))); }
const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
// ค่าพิสูจน์ตัวตนตอนเปลี่ยนเครื่อง — ส่งแค่ hash ไม่ส่งรหัสจริง
export async function proofOf(key) { return toHex(await sha('h:' + key)); }
// ถอดรหัสชื่อบัดดี้ด้วยกุญแจในเครื่อง (คืน null ถ้ากุญแจผิด)
export async function openSealed(key, ct) {
  const data = Uint8Array.from(atob(ct), (c) => c.charCodeAt(0));
  const ks = [];
  for (let i = 0; ks.length < data.length; i++) ks.push(...(await sha(key + ':' + i)));
  const txt = new TextDecoder().decode(data.map((b, i) => b ^ ks[i]));
  return txt.startsWith('BD|') ? txt.slice(3) : null;
}
async function seal(key, text) {
  const data = enc.encode('BD|' + text), ks = [];
  for (let i = 0; ks.length < data.length; i++) ks.push(...(await sha(key + ':' + i)));
  return btoa(String.fromCharCode(...data.map((b, i) => b ^ ks[i])));
}

/* ───── โหมดทดลอง: จำลองเซิร์ฟเวอร์ใน localStorage (ผู้เล่นแยกตามแท็บ) ───── */
const MK = 'bd_mock2';
const load = () => { try { return JSON.parse(localStorage.getItem(MK)) || {}; } catch { return {}; } };
const rnd = (n, c) => Array.from({ length: n }, () => c[Math.floor(Math.random() * c.length)]).join('');
const clean = (s, m) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, m);
const norm = (s) => clean(s, 40).toLowerCase();
async function mock(a, p) {
  await new Promise((r) => setTimeout(r, 150 + Math.random() * 250));
  const D = load(), save = () => localStorage.setItem(MK, JSON.stringify(D));
  const code = String(p.room || '').toUpperCase(), r = D[code];
  const fail = (error, extra) => { throw Object.assign(new Error(error), extra || {}); };
  const gone = () => fail('ไม่พบห้องนี้ (อาจถูกลบแล้ว) — ตรวจรหัสห้อง', { gone: true });
  const admin = () => { if (!r) fail('ไม่พบห้องนี้ (อาจถูกลบแล้ว)'); if (r.admin !== p.admin) fail('ไม่มีสิทธิ์จัดการห้องนี้'); };
  const me = r && r.players.find((x) => x.token === p.token);
  switch (a) {
    case 'create': { const c = rnd(5, '23456789ABCDEFGHJKMNPQRSTUVWXYZ'), ad = rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789'); D[c] = { title: clean(p.title, 60) || 'สุ่มบัดดี้', admin: ad, state: 'open', round: 1, players: [] }; save(); return { ok: true, room: c, admin: ad }; }
    case 'info': if (!r) gone(); return { ok: true, title: r.title, state: r.state, round: r.round, count: r.players.length };
    case 'join': {
      if (!r) gone();
      const name = clean(p.name, 30); if (!name) fail('ใส่ชื่อก่อนนะ');
      const same = r.players.find((x) => norm(x.name) === norm(name));
      if (p.proof) { if (!same || same.h !== p.proof) fail('ชื่อหรือรหัสลับไม่ถูกต้อง'); return { ok: true, token: same.token, name: same.name }; }
      if (r.state !== 'open') fail('ปิดรับลงชื่อแล้ว');
      if (same && same !== me) fail('ชื่อนี้มีคนลงแล้ว — ถ้าเป็นเราเองที่เปลี่ยนเครื่อง ให้ใส่รหัสลับ', { taken: true });
      if (me) { me.name = name; save(); return { ok: true, token: me.token, name, round: r.round }; }
      if (!/^[A-Z2-9]{8}$/.test(p.key || '')) fail('กุญแจไม่ถูกต้อง ลองรีเฟรชหน้า');
      const n = { token: rnd(24, 'abcdefghijkmnpqrstuvwxyz23456789'), name, k: p.key, h: await proofOf(p.key), ct: '', seen: false, at: Date.now() };
      r.players.push(n); save(); return { ok: true, token: n.token, name, round: r.round };
    }
    case 'me': {
      if (!r) gone();
      const res = { ok: true, title: r.title, state: r.state, round: r.round, count: r.players.length };
      if (me) Object.assign(res, { name: me.name, inDraw: !!me.ct, seen: me.seen }, me.seen ? { ct: me.ct } : {});
      return res;
    }
    case 'draw': {
      if (!r) gone(); if (r.state === 'open') fail('ยังไม่เริ่มจับฉลาก');
      if (!me) fail('ไม่พบชื่อของเราในห้องนี้'); if (!me.ct) fail('ลงชื่อไม่ทันรอบนี้');
      if (!me.seen) { me.seen = true; save(); }
      return { ok: true, ct: me.ct };
    }
    case 'host': admin(); return { ok: true, title: r.title, state: r.state, players: r.players.map((x) => ({ name: x.name, seen: x.seen, inDraw: !!x.ct })) };
    case 'start': {
      admin(); if (r.state !== 'open') fail('สุ่มไปแล้ว — ถ้าจะสุ่มใหม่ ให้เปิดรับชื่อใหม่ก่อน');
      const s = r.players.filter((x) => x.k); if (s.length < 3) fail('ต้องมีอย่างน้อย 3 คน');
      for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
      for (let i = 0; i < s.length; i++) { s[i].ct = await seal(s[i].k, s[(i + 1) % s.length].name); s[i].seen = false; }
      r.players.forEach((x) => delete x.k); r.state = 'drawn'; save(); return { ok: true };
    }
    case 'reopen': admin(); r.players = []; r.state = 'open'; r.round++; save(); return { ok: true };
    case 'kick': admin(); if (r.state !== 'open') fail('ลบชื่อได้เฉพาะตอนเปิดรับลงชื่อ'); r.players = r.players.filter((x) => norm(x.name) !== norm(p.name)); save(); return { ok: true };
    case 'remove': admin(); delete D[code]; save(); return { ok: true };
  }
  fail('ไม่รู้จักคำสั่ง');
}
