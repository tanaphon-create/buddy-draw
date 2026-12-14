// สุ่มบัดดี้ — หน้ามือถือผู้เล่น: ลงชื่อ → รอ → กดจับฉลาก → เห็นชื่อบัดดี้เฉพาะจอตัวเอง
import { call, poll, isDemo } from './api.js';
import { $, esc, toast, confetti } from './ui.js';

const qs = new URLSearchParams(location.search);
let room = (qs.get('r') || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
let me = null, st = null, poller = null, drawing = false, hideT = null;
// โหมดทดลอง: แยกตัวตนต่อแท็บ เพื่อทดสอบหลายคนในเครื่องเดียว
const store = isDemo() ? sessionStorage : localStorage;
if (isDemo()) document.body.insertAdjacentHTML('beforeend', '<span class="demo-pill">โหมดทดลอง</span>');
const meKey = () => 'bd_me_' + room;
const loadMe = () => { try { return JSON.parse(store.getItem(meKey())); } catch { return null; } };
const view = (id) => ['roomForm', 'joinForm', 'main'].forEach((k) => ($('#' + k).hidden = k !== id));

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
  catch (e) { toast(e.message, 4000); if (e.gone) { room = ''; view('roomForm'); } else setTimeout(start, 3000); return; }
  if (me && !st.name) { store.removeItem(meKey()); me = null; } // ถูกลบชื่อ
  if (!me) return showJoin();
  enter();
}

/* ───── ลงชื่อ ───── */
function showJoin() {
  view('joinForm');
  $('#jRoom').textContent = '🎁 ' + (st.title || 'สุ่มบัดดี้');
  const closed = st.state !== 'open';
  if (closed) { $('#codeWrap').hidden = false; $('#codeToggle').hidden = true; $('#joinBtn').textContent = 'เข้าสู่ชื่อเดิม'; toast(st.state === 'end' ? 'กิจกรรมจบแล้ว — ถ้าเคยลงชื่อ ใส่ชื่อและรหัส 4 หลัก' : 'ปิดรับลงชื่อแล้ว — ถ้าเคยลงชื่อ ใส่ชื่อและรหัส 4 หลัก', 4500); }
  $('#nameIn').focus();
}
$('#codeToggle').onclick = () => { $('#codeWrap').hidden = !$('#codeWrap').hidden; if (!$('#codeWrap').hidden) $('#codeIn').focus(); };
$('#joinForm').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('#nameIn').value.trim(), code = $('#codeWrap').hidden ? '' : $('#codeIn').value.replace(/\D/g, '');
  if (!name) { $('#nameIn').focus(); return toast('ใส่ชื่อก่อนนะ'); }
  if (!$('#codeWrap').hidden && code.length !== 4) { $('#codeIn').focus(); return toast('ใส่รหัส 4 หลัก'); }
  $('#joinBtn').disabled = true;
  try {
    const r = await call('join', { room, name, code });
    me = { token: r.token, name: r.name, code: r.code };
    store.setItem(meKey(), JSON.stringify(me));
    st = await call('me', { room, token: me.token });
    enter(true);
  } catch (err) {
    toast(err.message, 4500);
    if (err.taken) { $('#codeWrap').hidden = false; $('#codeIn').focus(); }
  }
  $('#joinBtn').disabled = false;
};

/* ───── หลังลงชื่อ ───── */
function enter(fresh = false) {
  view('main'); render(fresh);
  poller = poll(3500, async () => {
    if (drawing) return;
    const prev = st?.state;
    st = await call('me', { room, token: me.token });
    if (!st.name) { store.removeItem(meKey()); me = null; poller.stop(); toast('ผู้จัดลบชื่อของเราออก ลงชื่อใหม่ได้', 4000); return showJoin(); }
    if (prev !== st.state || needRender()) render();
  });
}
let shownKey = '';
const keyOf = () => [st.state, st.inDraw, st.seen, st.state === 'open' ? st.count : 0, st.name].join('|');
const needRender = () => keyOf() !== shownKey;

function render(fresh = false) {
  shownKey = keyOf();
  const m = $('#main'), title = `<div class="room-name">🎁 ${esc(st.title || 'สุ่มบัดดี้')}</div>`;
  const myName = `<div class="my-name">${esc(st.name)}</div>`;
  const code = `<div class="code-box">รหัสส่วนตัวของเรา <b>${esc(st.code)}</b>จำไว้ ถ้าเปลี่ยนเครื่องจะใช้ชื่อ + รหัสนี้เข้าใหม่</div>`;
  if (st.state === 'open') {
    m.innerHTML = `${title}<div class="big-ico">${fresh ? '🎉' : '⏳'}</div><h2>ลงชื่อแล้ว!</h2>${myName}
      <p class="muted">รอผู้จัดเริ่มสุ่ม<span class="dots"></span><br>ตอนนี้ลงชื่อแล้ว <b>${st.count}</b> คน</p>${code}`;
    return;
  }
  if (!st.inDraw) {
    m.innerHTML = `${title}<div class="big-ico">😢</div><h2>ลงชื่อไม่ทันรอบนี้</h2>${myName}<p class="muted">ผู้จัดสุ่มไปก่อนแล้ว — แจ้งผู้จัดให้กด “เปิดรับชื่อเพิ่ม”</p>`;
    return;
  }
  if (!st.seen) {
    m.innerHTML = `${title}<h2>ถึงเวลาจับฉลาก!</h2>
      <button class="gift idle" id="gift" aria-label="แตะเพื่อจับฉลาก"><span class="box"></span><span class="lid"></span><span class="rib-v"></span><span class="bow">🎀</span><span class="tag">แตะเพื่อจับ!</span></button>
      <div class="hint">🙈 หันจอออกจากเพื่อนก่อนนะ — ชื่อบัดดี้จะเห็นได้แค่บนจอของเราเท่านั้น</div>`;
    $('#gift').onclick = draw;
    return;
  }
  secret(st.buddy, false);
}

async function draw() {
  if (drawing) return; drawing = true;
  const g = $('#gift'); g.classList.remove('idle'); g.classList.add('shake');
  if (navigator.vibrate) navigator.vibrate([40, 60, 40, 60, 40]);
  try {
    const [r] = await Promise.all([call('draw', { room, token: me.token }), new Promise((ok) => setTimeout(ok, 1600))]);
    g.classList.remove('shake'); g.classList.add('open');
    await new Promise((ok) => setTimeout(ok, 550));
    st.seen = true; st.buddy = r.buddy; shownKey = keyOf();
    secret(r.buddy, true);
    confetti(); if (navigator.vibrate) navigator.vibrate([100, 50, 200]);
  } catch (e) { g.classList.remove('shake'); g.classList.add('idle'); toast(e.message, 4000); }
  drawing = false;
}

// แสดงชื่อบัดดี้: แตะเพื่อซ่อน/แสดง และซ่อนเองหลัง 15 วินาที
function secret(name, show) {
  $('#main').innerHTML = `<div class="room-name">🎁 ${esc(st.title || 'สุ่มบัดดี้')}</div>
    <h2>${show ? '🎉 บัดดี้ของเราคือ…' : 'บัดดี้ของเรา'}</h2>
    <div class="slip ${show ? 'rise' : 'hide'}" id="slip" role="button" tabindex="0" aria-label="แตะเพื่อแสดงหรือซ่อนชื่อบัดดี้">
      <small>บัดดี้ของ ${esc(st.name)}</small>
      <div class="who" id="who"></div>
      <div class="tap" id="tap"></div>
    </div>
    <p class="muted">🤫 อย่าบอกใครนะ! เป็นความลับระหว่างเรา</p>
    <div class="code-box">รหัสส่วนตัว <b>${esc(st.code)}</b>ปิดหน้านี้แล้วกลับมาดูใหม่ได้ ถ้าเปลี่ยนเครื่องใช้ชื่อ + รหัสนี้</div>`;
  const slip = $('#slip');
  const set = (v) => {
    slip.classList.toggle('hide', !v);
    $('#who').textContent = v ? name : '🔒 • • • •'; // ตอนซ่อนไม่มีชื่อจริงอยู่บนหน้าเลย
    $('#tap').textContent = v ? '👆 แตะเพื่อซ่อน' : '👆 แตะเพื่อดูชื่อ';
    clearTimeout(hideT); if (v) hideT = setTimeout(() => set(false), 15000);
  };
  slip.onclick = () => set(slip.classList.contains('hide'));
  slip.onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), slip.click());
  set(show);
}
// ซ่อนชื่อเมื่อสลับแอป/ล็อกจอ
document.addEventListener('visibilitychange', () => { if (document.hidden) { const s = $('#slip'); if (s && !s.classList.contains('hide')) s.click(); } });

start();
