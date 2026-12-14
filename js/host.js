// สุ่มบัดดี้ — หน้าผู้จัด
import { call, poll, isDemo } from './api.js';
import { $, esc, toast } from './ui.js';

const KEY = 'bd_host'; // {room, admin, title} ห้องล่าสุดที่เครื่องนี้สร้าง
const COLORS = ['#FF6B57', '#FFC542', '#17A398', '#7B61FF', '#FF8FB1', '#3BA3FF', '#22C55E', '#F97316'];
let cur = null, data = null, poller = null, busy = false;
if (isDemo()) document.body.insertAdjacentHTML('beforeend', '<span class="demo-pill">โหมดทดลอง</span>');

const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const joinUrl = () => { const u = new URL('j.html', location.href); u.search = ''; u.hash = ''; u.searchParams.set('r', cur.room); if (isDemo() && new URLSearchParams(location.search).has('local')) u.searchParams.set('local', '1'); return u.href; };

function showSetup() {
  poller && poller.stop(); poller = null; cur = null;
  $('#scr-live').hidden = true; $('#scr-setup').hidden = false; $('#newBtn').hidden = true;
  const s = saved();
  $('#resume').hidden = !s;
  if (s) { $('#resume').innerHTML = `ห้องล่าสุด: <b>${esc(s.title)}</b> (${esc(s.room)}) <button class="link" id="resumeBtn">กลับไปห้องนี้</button>`; $('#resumeBtn').onclick = () => enter(s); }
  $('#title').focus();
}

$('#createBtn').onclick = async () => {
  const title = $('#title').value.trim() || 'สุ่มบัดดี้';
  $('#createBtn').disabled = true;
  try {
    const r = await call('create', { title });
    const s = { room: r.room, admin: r.admin, title };
    localStorage.setItem(KEY, JSON.stringify(s));
    enter(s); setTimeout(openZoom, 300);
  } catch (e) { toast(e.message); }
  $('#createBtn').disabled = false;
};
$('#newBtn').onclick = () => { if (confirm('สร้างห้องใหม่? (ห้องเดิมยังอยู่ ผู้เล่นยังดูบัดดี้ของตัวเองได้)')) { $('#title').value = ''; localStorage.removeItem(KEY); showSetup(); } };

function enter(s) {
  cur = s; data = null;
  $('#scr-setup').hidden = true; $('#scr-live').hidden = false; $('#newBtn').hidden = false;
  $('#lvTitle').textContent = s.title; $('#lvCode').textContent = s.room;
  const url = joinUrl(); $('#lvUrl').textContent = url.replace(/^https?:\/\//, '');
  drawQr($('#qr'), url, 300);
  poller = poll(2500, refresh);
}
async function refresh() {
  if (!cur) return;
  try { data = await call('host', { room: cur.room, admin: cur.admin }); render(); }
  catch (e) { if (/ไม่พบห้อง|ไม่มีสิทธิ์/.test(e.message)) { toast(e.message); localStorage.removeItem(KEY); showSetup(); } }
}

let lastNames = '';
function render() {
  const d = data, list = d.players || [], n = list.length, seen = list.filter((p) => p.seen).length;
  if (d.title && d.title !== cur.title) { cur.title = d.title; $('#lvTitle').textContent = d.title; }
  $('#count').textContent = n;
  const st = $('#status'); st.className = 'status ' + d.state;
  if (d.state === 'open') st.innerHTML = n < 3 ? `📱 เปิดรับลงชื่อ — ต้องมีอย่างน้อย 3 คนจึงจะเริ่มสุ่มได้` : `📱 เปิดรับลงชื่อ — พร้อมเมื่อไรกด <b>เริ่มสุ่มบัดดี้</b>`;
  else if (d.state === 'drawn') st.innerHTML = `🎁 สุ่มแล้ว! ให้ทุกคนกดจับฉลากบนมือถือ — จับแล้ว <b>${seen}/${n}</b><div class="bar"><i style="width:${n ? (seen / n) * 100 : 0}%"></i></div>`;
  else st.innerHTML = `🏁 จบกิจกรรมแล้ว — ผู้เล่นยังเปิดดูบัดดี้ของตัวเองได้ (จับแล้ว ${seen}/${n})`;
  $('#actOpen').hidden = d.state !== 'open'; $('#actDrawn').hidden = d.state !== 'drawn';
  $('#startBtn').disabled = busy || n < 3;
  const key = d.state + '|' + list.map((p) => p.name + (p.seen ? '1' : '0')).join(',');
  if (key === lastNames) return; lastNames = key;
  $('#names').innerHTML = n ? list.map((p, i) => {
    if (d.state === 'open') return `<span class="chip"><span class="dot" style="--c:${COLORS[i % COLORS.length]}"></span>${esc(p.name)}<button data-kick="${esc(p.name)}" title="ลบชื่อนี้" aria-label="ลบ ${esc(p.name)}">✕</button></span>`;
    const late = !p.inDraw ? ' <small class="muted">(ไม่ทันรอบนี้)</small>' : '';
    return `<span class="chip ${p.seen ? 'seen' : ''}" title="${p.seen ? 'จับแล้ว' : 'ยังไม่จับ'}"><span class="st">${p.seen ? '✅' : '⏳'}</span>${esc(p.name)}${late}</span>`;
  }).join('') : '<p class="empty">ยังไม่มีใครลงชื่อ — ให้ทุกคนสแกน QR ทางซ้าย 📱</p>';
  document.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => act('kick', { name: b.dataset.kick }, `ลบชื่อ "${b.dataset.kick}"?`)));
}

async function act(a, extra = {}, ask = '') {
  if (ask && !confirm(ask)) return;
  busy = true; render();
  try { await call(a, { room: cur.room, admin: cur.admin, ...extra }); lastNames = ''; await refresh(); }
  catch (e) { toast(e.message); }
  busy = false; data && render();
}
$('#startBtn').onclick = () => act('start', {}, `ปิดรับลงชื่อแล้วเริ่มสุ่มบัดดี้ ${data.players.length} คน?\nหลังจากนี้คนใหม่จะลงชื่อไม่ได้ (เปิดรับเพิ่มได้ภายหลัง แต่ต้องสุ่มใหม่)`);
$('#redrawBtn').onclick = () => act('start', {}, 'สุ่มใหม่ทั้งหมด? ผลเดิมจะหายไป ทุกคนต้องกดจับฉลากใหม่');
$('#reopenBtn').onclick = () => act('reopen', {}, 'เปิดรับลงชื่อเพิ่ม? ผลสุ่มเดิมจะถูกล้าง แล้วต้องกดเริ่มสุ่มใหม่อีกครั้ง');
$('#closeBtn').onclick = () => act('close', {}, 'จบกิจกรรม? ผู้เล่นยังเปิดดูบัดดี้ของตัวเองได้');

/* QR */
function drawQr(el, text, size) {
  el.innerHTML = '';
  const go = () => window.QRCode ? new window.QRCode(el, { text, width: size, height: size, colorDark: '#2E2A4F', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M }) : setTimeout(go, 150);
  go();
}
function openZoom() { if (!cur) return; drawQr($('#qrBig'), joinUrl(), 640); $('#zoomCode').textContent = cur.room; $('#zoom').hidden = false; }
$('#qr').onclick = openZoom;
$('#zoomClose').onclick = () => ($('#zoom').hidden = true);
$('#zoom').onclick = (e) => e.target === $('#zoom') && ($('#zoom').hidden = true);
addEventListener('keydown', (e) => e.key === 'Escape' && ($('#zoom').hidden = true));
$('#copyBtn').onclick = async () => { try { await navigator.clipboard.writeText(joinUrl()); toast('คัดลอกลิงก์แล้ว'); } catch { prompt('คัดลอกลิงก์นี้', joinUrl()); } };

const s = saved();
s ? enter(s) : showSetup();
