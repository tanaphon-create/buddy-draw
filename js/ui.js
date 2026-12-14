export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let tt = null;
export function toast(msg, ms = 2800) {
  document.querySelector('.toast')?.remove(); clearTimeout(tt);
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg });
  t.setAttribute('role', 'status'); document.body.append(t);
  tt = setTimeout(() => t.remove(), ms);
}
export function confetti(n = 120) {
  const box = Object.assign(document.createElement('div'), { className: 'confetti' });
  const C = ['#FF6B57', '#FFC542', '#17A398', '#7B61FF', '#FF8FB1', '#3BA3FF'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.cssText = `left:${Math.random() * 100}%;background:${C[i % C.length]};animation-duration:${2 + Math.random() * 2.5}s;animation-delay:${Math.random() * .6}s;transform:rotate(${Math.random() * 360}deg)`;
    box.append(p);
  }
  document.body.append(box); setTimeout(() => box.remove(), 5500);
}
