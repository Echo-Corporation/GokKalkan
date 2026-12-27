import * as THREE from 'three';
import { groundHeight } from './world.js';
import { COST, money } from './game.js';

// İnsansız uçakların kumanda ekranı: birinci şahıs uçuş göstergesi ve taarruz kamerası
const G = '#8dffc8', D = 'rgba(141,255,200,.42)', W = '#ffd27a', R = '#ff5a48', v = new THREE.Vector3();
const two = n => String(Math.floor(n)).padStart(2, '0'), clock = t => `${two(t / 3600)}:${two(t / 60 % 60)}:${two(t % 60)}.${Math.floor(t * 10 % 10)}`;
const begin = h => { const c = h.x; c.shadowColor = 'rgba(0,14,10,.8)'; c.shadowBlur = 2; c.lineWidth = 1.4; c.lineCap = 'butt'; c.strokeStyle = G; return c; };

function frame(h, g, title) {
  const c = h.x, w = h.w, H = h.h, m = 18, s = 34, p = g.player; c.strokeStyle = D;
  for (const [x, y, i, j] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, H - m, 1, -1], [w - m, H - m, -1, -1]]) h.line(x + i * s, y, x, y, x, y + j * s);
  const link = Math.max(8, Math.round(98 - g.hurt * 60 - (p.fault ? 25 : 0) + Math.sin(g.time * 1.7) * 1.5));
  h.text(title, w - m - 12, m + 20, 13, G, 'right', 600); h.text(`VERİ BAĞI %${link}`, w - m - 12, m + 38, 12, link < 60 ? R : G, 'right'); for (let i = 0; i < 5; i++) { c.fillStyle = i < link / 20 ? (link < 60 ? R : G) : D; c.fillRect(w - m - 128 - i * -5, m + 38 - i * 2.2 - 2, 3, i * 2.2 + 3); }
  if (g.time % 1 < .6) { c.fillStyle = R; c.beginPath(); c.arc(w - m - 118, m + 53, 4, 0, 7); c.fill(); } h.text(`KAYIT ${clock(g.time)}`, w - m - 12, m + 57, 12, G, 'right');
}
function warnings(h, g, y) {
  const p = g.player, w = h.w; if (!p.alive) return;
  if (g.incoming.length) { if (g.time % .5 < .32) h.text('FÜZE UYARISI: FİŞEK AT (R)', w / 2, y, 22, R, 'center', 700); } else if (g.enemyLock) h.text('DÜŞMAN KİLİDİ', w / 2, y, 20, W, 'center', 700);
}
const feed = (h, g, x, y) => { const c = h.x; g.feed.forEach((f, i) => { c.globalAlpha = Math.min(1, f.t); h.text(f.text, x, y + i * 20, 14, { warn: W, bad: R, good: '#d6ffe9' }[f.kind] ?? G); }); c.globalAlpha = 1; };

// Birinci şahıs uçuş ekranı: hareketli şeritler ve ufuk merdiveni; hedef işaretlerini hud.draw çizer
export function fpv(h, g, cam, thermal) {
  const c = begin(h), w = h.w, H = h.h, p = g.player; if (!p.alive) return; frame(h, g, `${p.T.name} / UÇUŞ KUMANDA`);
  const cx = w / 2, cy = H / 2, px = H / (cam.fov * Math.PI / 180), pitch = Math.asin(Math.max(-1, Math.min(1, p.fwd.y))), roll = Math.atan2(-p.right.y, p.up.y);
  c.save(); c.beginPath(); c.rect(cx - 210, cy - 170, 420, 340); c.clip(); c.translate(cx, cy); c.rotate(-roll);
  for (let a = -90; a <= 90; a += 10) { const y = (pitch - a * Math.PI / 180) * px; if (Math.abs(y) > 230) continue; const L = a ? 58 : 150; c.strokeStyle = a ? D : G; if (a < 0) c.setLineDash([7, 5]); h.line(-L, y, -34, y); h.line(34, y, L, y); c.setLineDash([]); if (a) { h.text(a, -L - 6, y + 4, 11, D, 'right'); h.text(a, L + 6, y + 4, 11, D); } }
  c.restore();
  // Yön şeridi
  const hd = (Math.atan2(p.fwd.x, -p.fwd.z) * 57.2958 + 360) % 360, ty = H - 50; c.save(); c.beginPath(); c.rect(cx - 180, ty - 24, 360, 34); c.clip(); c.strokeStyle = D;
  for (let k = Math.floor(hd / 5) * 5 - 40; k <= hd + 45; k += 5) { const x = cx + (k - hd) * 4.6, d = (k + 360) % 360; h.line(x, ty, x, ty - (d % 10 ? 5 : 9)); if (d % 30 === 0) h.text({ 0: 'K', 90: 'D', 180: 'G', 270: 'B' }[d] ?? d / 10, x, ty - 12, 12, G, 'center', 600); } c.restore(); c.strokeStyle = G; h.line(cx - 6, ty + 9, cx, ty + 2, cx + 6, ty + 9); h.text(`${String(Math.round(hd) % 360).padStart(3, '0')}°`, cx, ty + 24, 13, G, 'center', 600);
  // Hız ve irtifa şeritleri
  const tape = (x, val, step, k, al, name, warn) => {
    const s = al === 'right' ? -1 : 1; c.save(); c.beginPath(); c.rect(x - 90, cy - 130, 180, 260); c.clip(); c.strokeStyle = D; h.line(x, cy - 130, x, cy + 130);
    for (let q = Math.floor(val / step) * step - step * 6; q < val + step * 7; q += step) { const y = cy - (q - val) * k; if (q >= 0) { h.line(x, y, x + s * 8, y); h.text(q, x + s * 13, y + 4, 11, D, al); } } c.restore();
    c.fillStyle = 'rgba(3,20,15,.85)'; c.fillRect(x + (s < 0 ? -74 : 4), cy - 14, 70, 28); c.strokeStyle = warn ? R : G; c.strokeRect(x + (s < 0 ? -74 : 4), cy - 14, 70, 28); h.text(Math.round(val), x + s * 39, cy + 7, 19, warn ? R : G, 'center', 700); h.text(name, x + s * 39, cy - 138, 11, G, 'center');
  };
  const off = Math.min(w * .3, 430); tape(cx - off, p.speed * 3.6, 50, .55, 'right', 'HIZ km/s', p.speed < p.T.vs * 1.3); tape(cx + off, p.pos.y, 100, .28, 'left', 'İRTİFA m', false);
  const agl = Math.round(p.pos.y - groundHeight(p.pos.x, p.pos.z)); h.text(`YER ${agl}`, cx + off + 39, cy + 152, 12, agl < 200 ? R : G, 'center'); h.text(p.engineOut ? 'MOTOR DURDU' : p.ab ? 'TAM GÜÇ' : `GAZ %${Math.round(p.throttle * 100)}`, cx - off - 39, cy + 152, 12, p.engineOut ? R : G, 'center'); h.text(`${p.gload.toFixed(1)} G   AoA ${Math.round(p.aoa * 57.3)}°`, cx - off - 39, cy + 170, 12, G, 'center');
  const f = h.proj(v.copy(p.pos).addScaledVector(p.vel, 4).clone(), cam); if (f.on) { c.strokeStyle = G; c.beginPath(); c.arc(f.x, f.y, 6, 0, 7); c.stroke(); h.line(f.x - 15, f.y, f.x - 6, f.y); h.line(f.x + 6, f.y, f.x + 15, f.y); h.line(f.x, f.y - 12, f.x, f.y - 6); }
  h.text(`${thermal ? 'TERMAL' : 'GÜNDÜZ TV'}  [H]`, w - 30, 100, 12, G, 'right');
}

// Taarruz kamerası: yerdeki nişan, hedef kutuları, uçuş süresi ve tur haritası
export function sensor(h, g, cam, best, { thermal, zoom }) {
  h.clear(); const c = begin(h); c.setTransform(h.d, 0, 0, h.d, 0, 0); const w = h.w, H = h.h, p = g.player, S = g.strike, cx = w / 2, cy = H / 2; frame(h, g, `${p.T.name} / HEDEFLEME KAMERASI`);
  const busy = g.missiles.filter(m => m.laser), d = cam.position.distanceTo(S.spot), lit = busy.some(m => m.kind === 'mam');
  // Nişan
  c.strokeStyle = g.hitT > 0 ? '#fff' : lit ? R : G; c.lineWidth = 1.6; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) h.line(cx + i * 16, cy + j * 16, cx + i * 74, cy + j * 74); c.fillStyle = c.strokeStyle; c.fillRect(cx - 1.5, cy - 1.5, 3, 3);
  const b = 46; for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) h.line(cx + i * b, cy + j * (b - 13), cx + i * b, cy + j * b, cx + i * (b - 13), cy + j * b);
  if (lit) h.text('LAZER AÇIK: NİŞANI TUT', cx, cy + 96, 14, R, 'center', 700); else if (S.tracked) h.text(`TAKİP  ${S.tracked.label.toLocaleUpperCase('tr')}`, cx, cy + 96, 13, G, 'center', 600);
  // Hedef kutuları
  for (const u of g.sams) { if (!u.alive) continue; const s = h.proj(v.copy(u.pos).setY(u.pos.y + 1.5).clone(), cam); if (!s.on) { if (s.z > 0 && u === S.tracked) h.edge(s, W, 9); continue; } const r = Math.max(10, Math.min(130, u.r * H / (2 * Math.tan(cam.fov * Math.PI / 360)) / s.z)), gun = u.unit === 'ucaksavar' || !u.unit; c.strokeStyle = gun ? R : W; c.lineWidth = u === S.tracked ? 2.2 : 1.2; c.strokeRect(s.x - r, s.y - r, r * 2, r * 2); h.text(u.label, s.x, s.y + r + 14, 11, gun ? R : W, 'center'); if (u.hp < u.maxHp) h.bar(s.x - r, s.y - r - 9, r * 2, u.hp / u.maxHp, W); }
  busy.forEach((m, i) => h.text(`${m.kind === 'mam' ? 'MAM' : 'BOMBA'}  ${m.eta === undefined ? '--' : m.eta.toFixed(1)} sn`, cx + 92, cy - 40 + i * 18, 14, W, 'left', 600));
  for (const m of g.missiles) if (m.target === p) { const s = h.proj(m.pos, cam); if (!s.on) h.edge(s, R, 13); else { c.strokeStyle = R; h.line(s.x, s.y - 10, s.x + 9, s.y + 6, s.x - 9, s.y + 6, s.x, s.y - 10); } }
  warnings(h, g, H * .24); if (S.wait) h.text(S.quit ? 'MÜHİMMAT BİTTİ' : 'BÖLGE TEMİZ', cx, H * .3, 24, S.quit ? W : '#d6ffe9', 'center', 700); else if (p.pos.distanceTo(S.center) > S.r * 2.4) h.text(`Bölgeye gidiliyor: ${(p.pos.distanceTo(S.center) / 1000).toFixed(1)} km`, cx, H * .3, 17, W, 'center', 600);
  // Bilgi blokları
  h.text(`Bölge ${S.level}    Kalan ${S.left.length}    Vuruş ${g.kills}`, cx, 42, 15, G, 'center', 600); h.text(`Puan ${g.score}    En iyi ${Math.max(best, g.score)}`, cx, 62, 13, G, 'center'); h.text(`Bütçe ${money(g.budget)}`, cx, 82, 14, g.budget < COST.mam * 2 ? R : W, 'center', 600); feed(h, g, 34, 48);
  const y = H - 128, L = (t, i, col = G) => h.text(t, 34, y + i * 19, 13, col); L(`${thermal ? 'TERMAL' : 'GÜNDÜZ TV'} [H]    YAKINLIK ${zoom}x [tekerlek]`, 0); L(`MESAFE ${Math.round(d)} m    İRTİFA ${Math.round(p.pos.y - S.center.y)} m    HIZ ${Math.round(p.speed * 3.6)}`, 1);
  L(`MAM ${p.missiles} / ${S.load}  ${money(COST.mam)} [sol tık]${S.bombLoad ? `      AĞIR BOMBA ${p.bombs} / ${S.bombLoad}  ${money(COST.bomba)} [sağ tık]` : ''}`, 2, p.missiles ? G : R); L(`FİŞEK ${p.flares} [R]    TAKİP [T]    TUR ${Math.round(S.r)} m [A / D]`, 3); h.text('GÖVDE', 34, y + 82, 12, p.hp < p.T.hp * .4 ? R : G); h.bar(84, y + 76, 150, p.hp / p.T.hp, p.hp < p.T.hp * .4 ? R : G); if (p.fault) L(`ARIZA: ${g.faultName}`, -1, R);
  // Tur haritası (kuzey yukarı)
  const mx = w - 112, my = H - 112, Q = 80, k = Q / Math.max(S.r * 1.25, 1200); c.strokeStyle = D; c.lineWidth = 1; c.fillStyle = 'rgba(3,20,15,.55)'; c.beginPath(); c.arc(mx, my, Q, 0, 7); c.fill(); c.stroke(); c.setLineDash([4, 4]); c.beginPath(); c.arc(mx, my, S.r * k, 0, 7); c.stroke(); c.setLineDash([]);
  for (const u of g.sams) if (u.alive) { c.fillStyle = u.unit === 'ucaksavar' || !u.unit ? R : W; c.fillRect(mx + (u.pos.x - S.center.x) * k - 2, my + (u.pos.z - S.center.z) * k - 2, 4, 4); }
  let ex = (p.pos.x - S.center.x) * k, ey = (p.pos.z - S.center.z) * k; const el = Math.hypot(ex, ey); if (el > Q) { ex *= Q / el; ey *= Q / el; } c.save(); c.translate(mx + ex, my + ey); c.rotate(Math.atan2(p.fwd.x, -p.fwd.z)); c.fillStyle = G; c.beginPath(); c.moveTo(0, -8); c.lineTo(5, 6); c.lineTo(-5, 6); c.fill(); c.restore(); h.text('K', mx, my - Q - 6, 12, G, 'center', 600);
}
