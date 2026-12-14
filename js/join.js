// สุ่มบัดดี้ — หน้ามือถือผู้เล่น: ลงชื่อ → รอ → กดจับฉลาก → ถอดรหัสชื่อบัดดี้ด้วยกุญแจในเครื่องนี้เท่านั้น
import { call, poll, isDemo, newKey, fmtKey, parseKey, proofOf, openSealed } from './api.js?v=3';
import { $, esc, toast, confetti } from './ui.js?v=3';

const qs = new URLSearchParams(location.search);
let room = (qs.get('r') || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
let me = null, st = null, poller = null, drawing = false, hideT = null, buddy = '';
// โหมดทดลอง: แยกตัวตนต่อแท็บ เพื่อทดสอบหลายคนในเครื่องเดียว
const store = isDemo() ? sessionStorage : localStorage;
if (isDemo()) document.body.insertAdjacentHTML('beforeend', '<span class="demo-pill">โหมดทดลอง</span>');
const meKey = () => 'bd_me_' + room;
const loadMe = () => { try { return JSON.parse(store.getItem(meKey())); } catch { return null; } };
const saveMe = () => store.setItem(meKey(), JSON.stringify(me));
const forget = () => { store.removeItem(meKey()); me = null; buddy = ''; };
const view = (id) => ['roomForm', 'joinForm', 'main'].forEach((k) => ($('#' + k).hidden = k !== id));
const head = () => `<div class="room-name">🎁 ${esc(st?.title || me?.title || 'สุ่มบัดดี้')}</div>`;

/* ───── เลือกห้อง ───── */
$('#roomForm').onsubmit = (e) => {
  e.preventDefault();
  const r = $('#roomIn').value.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (r.length !== 5) return toast('รหัสห้องมี 5 ตัว');
  room = r; const u = new URL(location.href); u.searchParams.set('r', r); history.replaceState(null, '', u); start();
};

async function start() {
  if (!room) { view('roomForm'); $('#roomIn').focus(); return; }
  me = loadMe();
  try { st = await call('me', { room, token: me?.token || '' }); }
  catch (e) {
    if (e.gone) return roomGone();
    toast(e.message, 4000); setTimeout(start, 3000); return;
  }
  if (me && !(await reconcile())) return showJoin();
  if (!me) return showJoin();
  enter();
}
// ชื่อเราหายจากห้อง: ถ้าผู้จัดเปิดรับรอบใหม่ → ลงชื่อใหม่ให้อัตโนมัติด้วยกุญแจใหม่ / ถ้าถูกลบชื่อ → ลงชื่อใหม่เอง
async function reconcile() {
  if (st.name) return true;
  if (st.state === 'open' && st.round > (me.round || 0)) {
    try {
      const key = newKey(), r = await call('join', { room, name: me.name, key });
      me = { token: r.token, name: r.name, key, round: r.round, title: st.title }; buddy = ''; saveMe();
      st = await call('me', { room, token: me.token });
      toast('ผู้จัดเปิดรับชื่อรอบใหม่ — ลงชื่อให้อัตโนมัติแล้ว', 4000);
      return true;
    } catch (e) { toast(e.message, 4000); }
  }
  forget(); return false;
}
function roomGone() {
  poller && poller.stop();
  if (me?.ct && me?.key) return showLocal();
  forget(); room = ''; view('roomForm');
  toast('ไม่พบห้องนี้ (อาจถูกลบแล้ว) — ตรวจรหัสห้อง', 4000);
}

/* ───── ลงชื่อ ───── */
function recoverMode(on) { $('#codeWrap').hidden = !on; $('#joinBtn').textContent = on ? 'เข้าสู่ชื่อเดิม 🔑' : 'ลงชื่อ ✍️'; }
function showJoin() {
  view('joinForm');
  $('#jRoom').textContent = '🎁 ' + (st.title || 'สุ่มบัดดี้');
  const closed = st.state !== 'open';
  recoverMode(closed); $('#codeToggle').hidden = closed;
  if (closed) toast('ปิดรับลงชื่อแล้ว — ถ้าเคยลงชื่อ ใส่ชื่อและรหัสลับ', 4500);
  $('#nameIn').focus();
}
$('#codeToggle').onclick = () => { recoverMode($('#codeWrap').hidden); if (!$('#codeWrap').hidden) $('#codeIn').focus(); };
$('#joinForm').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('#nameIn').value.trim(), recover = !$('#codeWrap').hidden;
  if (!name) { $('#nameIn').focus(); return toast('ใส่ชื่อก่อนนะ'); }
  const key = recover ? parseKey($('#codeIn').value) : newKey();
  if (recover && key.length !== 8) { $('#codeIn').focus(); return toast('รหัสลับมี 8 ตัว'); }
  $('#joinBtn').disabled = true;
  try {
    const r = await call('join', recover ? { room, name, proof: await proofOf(key) } : { room, name, key });
    me = { token: r.token, name: r.name, key, round: r.round || st.round, title: st.title }; saveMe();
    st = await call('me', { room, token: me.token });
    enter(!recover);
  } catch (err) {
    toast(err.message, 4500);
    if (err.taken) { recoverMode(true); $('#codeIn').focus(); }
  }
  $('#joinBtn').disabled = false;
};

/* ───── หลังลงชื่อ ───── */
function enter(fresh = false) {
  view('main'); render(fresh);
  poller && poller.stop();
  poller = poll(3500, async () => {
    if (drawing) return;
    const prev = keyOf();
    try { st = await call('me', { room, token: me.token }); }
    catch (e) { if (e.gone) return roomGone(); throw e; }
    if (!st.name) {
      if (await reconcile()) { render(); return; }
      poller.stop(); toast('ผู้จัดลบชื่อของเราออก ลงชื่อใหม่ได้', 4000); return showJoin();
    }
    if (keyOf() !== prev || keyOf() !== shownKey) render();
  });
}
let shownKey = '';
const keyOf = () => st ? [st.state, st.inDraw, st.seen, st.state === 'open' ? st.count : 0, st.name, st.round].join('|') : '';
const keyBox = () => `<div class="code-box">รหัสลับของเรา <b>${esc(fmtKey(me.key))}</b>ใช้ถอดรหัสชื่อบัดดี้ — มีแค่ในเครื่องนี้ ถ้าจะเปลี่ยนเครื่องให้จดไว้</div>`;

async function render(fresh = false) {
  shownKey = keyOf();
  const m = $('#main'), myName = `<div class="my-name">${esc(st.name)}</div>`;
  if (st.state === 'open') {
    m.innerHTML = `${head()}<div class="big-ico">${fresh ? '🎉' : '⏳'}</div><h2>ลงชื่อแล้ว!</h2>${myName}
      <p class="muted">รอผู้จัดเริ่มสุ่ม<span class="dots"></span><br>ตอนนี้ลงชื่อแล้ว <b>${st.count}</b> คน</p>${keyBox()}`;
    return;
  }
  if (!st.inDraw) {
    m.innerHTML = `${head()}<div class="big-ico">😢</div><h2>ลงชื่อไม่ทันรอบนี้</h2>${myName}<p class="muted">ผู้จัดสุ่มไปก่อนแล้ว — แจ้งผู้จัดให้กด “เปิดรับชื่อรอบใหม่”</p>`;
    return;
  }
  if (!st.seen) {
    m.innerHTML = `${head()}<h2>ถึงเวลาจับฉลาก!</h2>
      <button class="gift idle" id="gift" aria-label="แตะเพื่อจับฉลาก"><span class="box"></span><span class="lid"></span><span class="rib-v"></span><span class="bow">🎀</span><span class="tag">แตะเพื่อจับ!</span></button>
      <div class="hint">🙈 หันจอออกจากเพื่อนก่อนนะ — ชื่อบัดดี้ถอดรหัสได้แค่บนมือถือเครื่องนี้ ไม่มีใครรู้ แม้แต่ผู้จัด</div>`;
    $('#gift').onclick = draw;
    return;
  }
  if (!buddy && (await unseal(st.ct)) == null) return;
  secret(false);
}
async function unseal(ct) {
  const n = await openSealed(me.key, ct);
  if (n == null) { $('#main').innerHTML = `${head()}<div class="big-ico">🔐</div><h2>ถอดรหัสไม่ได้</h2><p class="muted">รหัสลับในเครื่องนี้ไม่ตรงกับตอนลงชื่อ — ลองเข้าด้วยเครื่องเดิม</p>`; return null; }
  buddy = n; me.ct = ct; saveMe();
  return n;
}

async function draw() {
  if (drawing) return; drawing = true;
  const g = $('#gift'); g.classList.remove('idle'); g.classList.add('shake');
  if (navigator.vibrate) navigator.vibrate([40, 60, 40, 60, 40]);
  try {
    const [r] = await Promise.all([call('draw', { room, token: me.token }), new Promise((ok) => setTimeout(ok, 1600))]);
    if ((await unseal(r.ct)) != null) {
      g.classList.remove('shake'); g.classList.add('open');
      await new Promise((ok) => setTimeout(ok, 550));
      st.seen = true; st.ct = r.ct; shownKey = keyOf();
      secret(true);
      confetti(); if (navigator.vibrate) navigator.vibrate([100, 50, 200]);
    }
  } catch (e) { g.classList.remove('shake'); g.classList.add('idle'); toast(e.message, 4000); }
  drawing = false;
}

// แสดงชื่อบัดดี้: แตะเพื่อซ่อน/แสดง ซ่อนเองหลัง 15 วินาที — ตอนซ่อนไม่มีชื่ออยู่บนหน้าเลย
function secret(show, gone = false) {
  $('#main').innerHTML = `${head()}
    <h2>${show ? '🎉 บัดดี้ของเราคือ…' : 'บัดดี้ของเรา'}</h2>
    <div class="slip ${show ? 'rise' : 'hide'}" id="slip" role="button" tabindex="0" aria-label="แตะเพื่อแสดงหรือซ่อนชื่อบัดดี้">
      <small>บัดดี้ของ ${esc(me.name)}</small>
      <div class="who" id="who"></div>
      <div class="tap" id="tap"></div>
    </div>
    <p class="muted">🤫 อย่าบอกใครนะ! ไม่มีใครรู้ แม้แต่ผู้จัด</p>
    ${gone ? '<div class="code-box">ผู้จัดลบห้องแล้ว — ชื่อนี้เหลืออยู่แค่ในเครื่องนี้</div>' : keyBox()}
    <button class="link" id="forgetBtn">🗑 ลบออกจากเครื่องนี้</button>`;
  const slip = $('#slip');
  const set = (v) => {
    slip.classList.toggle('hide', !v);
    $('#who').textContent = v ? buddy : '🔒 • • • •';
    $('#tap').textContent = v ? '👆 แตะเพื่อซ่อน' : '👆 แตะเพื่อดูชื่อ';
    clearTimeout(hideT); if (v) hideT = setTimeout(() => set(false), 15000);
  };
  slip.onclick = () => set(slip.classList.contains('hide'));
  slip.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), slip.click());
  $('#forgetBtn').onclick = () => {
    if (!confirm('ลบชื่อบัดดี้และรหัสลับออกจากเครื่องนี้? จดชื่อบัดดี้ไว้ก่อนนะ')) return;
    poller && poller.stop(); forget();
    $('#main').innerHTML = `${head()}<div class="big-ico">🧹</div><h2>ลบออกจากเครื่องแล้ว</h2><p class="muted">ไม่มีข้อมูลบัดดี้เหลือในเครื่องนี้</p>`;
  };
  set(show);
}
async function showLocal() {
  view('main');
  const n = buddy || (await openSealed(me.key, me.ct));
  if (n == null) { forget(); return roomGone(); }
  buddy = n; secret(false, true);
}
// ซ่อนชื่อเมื่อสลับแอป/ล็อกจอ
document.addEventListener('visibilitychange', () => { if (document.hidden) { const s = $('#slip'); if (s && !s.classList.contains('hide')) s.click(); } });

start();
