import * as THREE from 'three';
import { groundHeight } from './world.js';
import { PARTS } from './aircraft.js';
import { baseLocal, basePoint } from './airport.js';
import { COST, money } from './game.js';

let INK = '#d9f2e3', FOE = '#ff7a52', ALLY = '#8fd0ff', AMB = '#ffcf6b', BAD = '#ff4b3a';
const v = new THREE.Vector3(), a = new THREE.Vector3();

export class Hud {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); }
  resize() { const d = Math.min(devicePixelRatio, 2); this.w = innerWidth; this.h = innerHeight; this.c.width = this.w * d; this.c.height = this.h * d; this.d = d; }
  clear() { this.x.setTransform(1, 0, 0, 1, 0, 0); this.x.clearRect(0, 0, this.c.width, this.c.height); }
  proj(p, cam) {
    v.copy(p).applyMatrix4(cam.matrixWorldInverse); const z = -v.z; a.copy(v).applyMatrix4(cam.projectionMatrix);
    return { x: (a.x * .5 + .5) * this.w, y: (-a.y * .5 + .5) * this.h, z, on: z > 0 && Math.abs(a.x) < .97 && Math.abs(a.y) < .95, vx: v.x, vy: v.y };
  }
  text(s, x, y, size = 13, col = INK, al = 'left', w = 500) { const c = this.x; c.font = `${w} ${size}px Bahnschrift, "DIN Alternate", "Segoe UI", sans-serif`; c.textAlign = al; c.fillStyle = col; c.fillText(s, x, y); }
  line(...p) { const c = this.x; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }
  bar(x, y, w, k, col) { const c = this.x; c.fillStyle = 'rgba(4,14,16,.5)'; c.fillRect(x, y, w, 5); c.fillStyle = col; c.fillRect(x, y, w * Math.max(0, Math.min(1, k)), 5); }
  draw(g, cam, aimDir, best, digital = false) {
    INK = digital ? '#8dffc8' : '#d9f2e3'; ALLY = digital ? '#6fe0ff' : '#8fd0ff';
    const c = this.x, w = this.w, h = this.h, p = g.player; this.clear(); c.setTransform(this.d, 0, 0, this.d, 0, 0);
    c.shadowColor = 'rgba(0,12,16,.75)'; c.shadowBlur = 3; c.lineWidth = 1.6; c.strokeStyle = INK; c.lineCap = 'round';
    if (p.alive) {
      const n = this.proj(a.copy(p.pos).addScaledVector(p.fwd, 900).clone(), cam);
      if (n.z > 0) {
        c.strokeStyle = g.hitT > 0 ? '#fff' : INK; c.beginPath(); c.arc(n.x, n.y, 13, 0, 7); c.stroke(); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.line(n.x + i * 13, n.y + j * 13, n.x + i * 20, n.y + j * 20);
        if (p.heat > .05) { c.strokeStyle = p.over ? BAD : AMB; c.lineWidth = 3; c.beginPath(); c.arc(n.x, n.y, 25, Math.PI * .75, Math.PI * (.75 + 1.5 * Math.min(1, p.heat))); c.stroke(); c.lineWidth = 1.6; }
        if (g.hitT > 0) for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) this.line(n.x + i * 6, n.y + j * 6, n.x + i * 11, n.y + j * 11);
      }
      const m = this.proj(a.copy(p.pos).addScaledVector(aimDir, 900).clone(), cam);
      if (m.z > 0) { c.strokeStyle = 'rgba(217,242,227,.75)'; c.beginPath(); c.arc(m.x, m.y, 4, 0, 7); c.stroke(); }
    }
    // Hedef işaretleri: düşman köşeli, dost yuvarlak
    for (const o of [...g.planes, ...g.sams]) {
      if (!o.alive || o === p) continue; const s = this.proj(o.pos, cam), d = o.pos.distanceTo(p.pos), tgt = o === g.target;
      if (d > 14000) continue; const foe = o.team === 1, col = foe ? FOE : ALLY; c.strokeStyle = col;
      if (s.on) {
        const r = Math.max(tgt ? 15 : 9, Math.min(60, o.r * 1.5 * h / (2 * Math.tan(cam.fov * Math.PI / 360)) / s.z));
        if (foe) { const k = r * .45; c.lineWidth = tgt ? 2.2 : 1.4; for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) this.line(s.x + i * r, s.y + j * (r - k), s.x + i * r, s.y + j * r, s.x + i * (r - k), s.y + j * r); }
        else { c.lineWidth = 1.4; c.beginPath(); c.arc(s.x, s.y - r - 5, 3, 0, 7); c.stroke(); }
        const nm = o.label ?? o.T.name;
        if (tgt || !foe || d < 3500) this.text(nm, s.x, s.y + r + 15, 11, col, 'center');
        if (tgt) {
          this.text((d / 1000).toFixed(1) + ' km', s.x, s.y + r + 29, 12, INK, 'center'); this.bar(s.x - 24, s.y - r - 13, 48, o.hp / (o.maxHp ?? o.T.hp), col);
          if (g.lock > 0) { const full = g.lock >= 1; c.strokeStyle = full ? BAD : AMB; c.lineWidth = 2; c.beginPath(); c.arc(s.x, s.y, r + 14 + (1 - g.lock) * 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * g.lock); c.stroke(); if (full) this.text('KİLİT', s.x, s.y - r - 20, 14, BAD, 'center', 700); }
          if (p.T.gun && d < 2200 && o.kind === 'plane') { // önleme noktası
            const t = d / 1250, q = this.proj(a.copy(o.pos).addScaledVector(o.vel, t).addScaledVector(p.vel, -t).clone(), cam);
            if (q.on) { c.strokeStyle = AMB; c.lineWidth = 1.8; c.setLineDash([3, 4]); this.line(s.x, s.y, q.x, q.y); c.setLineDash([]); c.beginPath(); c.arc(q.x, q.y, 7, 0, 7); c.stroke(); c.fillStyle = AMB; c.beginPath(); c.arc(q.x, q.y, 1.8, 0, 7); c.fill(); }
          }
        }
      } else if (foe && (tgt || d < 5000)) this.edge(s, tgt ? FOE : 'rgba(255,122,82,.55)', tgt ? 11 : 7);
    }
    for (const m of g.missiles) if (m.target === p) { const s = this.proj(m.pos, cam), d = m.pos.distanceTo(p.pos); if (s.on) { c.strokeStyle = BAD; c.lineWidth = 2; this.line(s.x, s.y - 11, s.x + 10, s.y + 7, s.x - 10, s.y + 7, s.x, s.y - 11); this.text(Math.round(d) + ' m', s.x, s.y + 22, 12, BAD, 'center'); } else this.edge(s, BAD, 13); }
    c.lineWidth = 1.6;
    // Sol: hız. Sağ: irtifa
    const cy = h / 2, off = Math.min(w * .27, 400); c.strokeStyle = INK;
    if (!digital) {
    this.text('HIZ km/s', w / 2 - off, cy - 20, 11, INK, 'right'); this.text(Math.round(p.speed * 3.6), w / 2 - off, cy + 8, 27, p.speed < p.T.vs * 1.15 ? BAD : p.speed < p.T.vs * 1.5 ? AMB : INK, 'right', 600);
    this.text(p.engineOut ? 'MOTOR DURDU' : p.ab ? 'ART YAKICI' : `GAZ %${Math.round(p.throttle * 100)}`, w / 2 - off, cy + 27, 12, p.engineOut ? BAD : p.ab ? AMB : INK, 'right'); this.text(`${p.gload.toFixed(1)} G`, w / 2 - off, cy + 44, 12, p.gload > p.T.g * .93 ? BAD : INK, 'right'); this.text(`AoA ${Math.round(p.aoa * 57.3)}°`, w / 2 - off, cy + 61, 12, p.aoa > p.T.aMax * .9 ? AMB : INK, 'right');
    const agl = p.pos.y - groundHeight(p.pos.x, p.pos.z); this.text('İRTİFA m', w / 2 + off, cy - 20, 11); this.text(Math.round(p.pos.y), w / 2 + off, cy + 8, 27, INK, 'left', 600); this.text(`Yer ${Math.round(agl)}`, w / 2 + off, cy + 27, 12, agl < 200 ? BAD : INK);
    }
    this.base(g, p, cam);
    // Alt sol: durum
    const bx = 28, by = h - 34, k = p.hp / p.T.hp; this.text(p.T.name, bx, by - 72, 19, INK, 'left', 600); this.bar(bx, by - 60, 190, k, k > .5 ? INK : k > .25 ? AMB : BAD);
    this.text('Gövde', bx + 200, by - 54, 11); this.text(p.T.mis === 'mam' ? 'MAM-L' : 'Füze', bx, by - 30, 13); this.pips(bx + 62, by - 40, p.T.missiles, p.missiles, INK); this.text('Fişek', bx, by - 8, 13); this.pips(bx + 62, by - 18, p.T.flares, p.flares, AMB);
    if (p.alive && p.fault) this.text(`ARIZA: ${g.faultName.toLocaleUpperCase('tr')}  ${Math.ceil(p.faultT)} sn`, bx, by - 98, 15, BAD, 'left', 700);
    this.damageMap(p, bx + 300, h - 74);
    // Üst: puan
    this.text(String(g.score), w / 2, 38, 27, INK, 'center', 600); this.text(`Dalga ${g.wave || '-'}    Vuruş ${g.kills}    En iyi ${Math.max(best, g.score)}`, w / 2, 58, 13, INK, 'center');
    const price = COST[p.T.mis]; this.text(`Bütçe ${money(g.budget)}`, w / 2, 78, 15, g.budget < price ? BAD : AMB, 'center', 600);
    g.feed.forEach((f, i) => { c.globalAlpha = Math.min(1, f.t); this.text(f.text, 28, 42 + i * 22, 15, { warn: AMB, bad: BAD, good: '#a8f0a0' }[f.kind] ?? INK); }); c.globalAlpha = 1;
    if (p.alive) {
      if (g.incoming.length && g.time % .5 < .32) this.text('FÜZE UYARISI: FİŞEK AT (R)', w / 2, h * .27, 22, BAD, 'center', 700);
      else if (!g.incoming.length && g.enemyLock) this.text('DÜŞMAN KİLİDİ', w / 2, h * .27, 20, AMB, 'center', 700);
      if (p.stalled && g.time % .4 < .27) this.text('STALL: BURNU İNDİR, GAZ VER', w / 2, h * .39, 22, BAD, 'center', 700);
      if (g.terrain !== null && g.time % .4 < .27) this.text('YÜKSEL', w / 2, h * .33, 24, BAD, 'center', 700);
    }
    this.radar(g, p, w - 112, h - 112, 82);
    if (p.type === 'kaan' && !p.grounded && p.alive) { const W = g.wing, n = g.planes.filter(q => q.loyal && q.alive && !q.leave).length; this.text(W.left > 0 ? `KIZILELMA x${n}  ${Math.ceil(W.left)} sn  [G] saldır` : W.cool > 0 ? `KIZILELMA ${Math.ceil(W.cool)} sn` : 'KIZILELMA hazır  [G]', w - 30, h - 212, 14, W.left > 0 ? ALLY : W.cool > 0 ? INK : AMB, 'right', 600); }
  }
  // Üs işareti ve kalkış/iniş yönergesi
  base(g, p, cam) {
    if (!p.alive) return; const { dist } = baseLocal(p.pos), home = basePoint(0, 0, new THREE.Vector3()), need = p.missiles === 0 || p.hp < p.T.hp * .5 || p.engines.some(e => e.hp <= 0), c = this.x;
    if (p.grounded) {
      const kmh = Math.round(p.speed * 3.6), go = Math.round(p.T.vs * 1.12 * 3.6), y = this.h * .3;
      const [m, col] = p.speed < 2 && p.busy ? ['Onarım ve ikmal sürüyor', AMB] : p.speed < 2 ? ['Gaz için W, tam güç için Shift', INK] : p.throttle < .02 && !p.ab ? ['Fren yapılıyor', INK] : kmh < go ? [`Hızlan: ${kmh} / ${go} km/s`, INK] : ['Burnu kaldır: fareyi yukarı it ya da Q', '#a8f0a0'];
      this.text(m, this.w / 2, y, 20, col, 'center', 600); return;
    }
    if (dist < 1500 && !need) return;
    const d = home.sub(p.pos); d.x -= Math.round(d.x / 49152) * 49152; d.z -= Math.round(d.z / 49152) * 49152; const s = this.proj(d.add(p.pos), cam);
    if (s.on) { c.strokeStyle = need ? AMB : ALLY; c.lineWidth = 1.6; this.line(s.x - 7, s.y - 7, s.x + 7, s.y - 7, s.x, s.y + 4, s.x - 7, s.y - 7); this.text(`ÜS ${(dist / 1000).toFixed(1)} km`, s.x, s.y - 13, 12, need ? AMB : ALLY, 'center'); } else if (need) this.edge(s, AMB, 9);
    if (need && dist < 5000 && p.speed > p.T.vs * 2.1) this.text(`İniş için yavaşla: ${Math.round(p.T.vs * 2.1 * 3.6)} km/s altı`, this.w / 2, this.h * .21, 15, AMB, 'center');
    else if (p.flap > .5 && dist < 5000) this.text('Tekerler açık. Piste hizalan, yumuşak alçal.', this.w / 2, this.h * .21, 15, INK, 'center');
  }
  // Uçağın üstten şeması: her parça kendi hasarını gösterir, kopan kanat kesik çizgi kalır
  damageMap(p, x, y) {
    const c = this.x, P = PARTS[p.type], end = Math.max(P.eng[0][4], P.body[3]), len = end - P.body[2], k = 92 / Math.max(len, P.wing[1] * 2), mid = (end + P.body[2]) / 2, X = v => x + v * k, Y = z => y + (z - mid) * k;
    const col = v => v <= 0 ? BAD : v < .4 ? BAD : v < .75 ? AMB : INK, poly = (pts, v, lost) => { c.beginPath(); pts.forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](X(a), Y(b))); c.closePath(); c.strokeStyle = c.fillStyle = col(v); c.lineWidth = 1.3; if (lost) { c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]); } else { c.globalAlpha = .28; c.fill(); c.globalAlpha = 1; c.stroke(); } };
    const [x0, x1, z0, z1] = P.wing, [bw, , b0, b1] = P.body, sw = p.T.prop ? .15 : .62;
    p.wings.forEach((w, i) => { const s = i ? 1 : -1; poly([[s * x0, z0], [s * x1, z0 + (z1 - z0) * sw], [s * x1, z0 + (z1 - z0) * Math.min(.95, sw + .28)], [s * x0, z1]], w.hp, w.lost); });
    poly([[0, b0], [bw, b0 + (b1 - b0) * .45], [bw, b1], [-bw, b1], [-bw, b0 + (b1 - b0) * .45]], p.hp / p.T.hp);
    for (const [i, [ex, , r, e0, e1]] of P.eng.entries()) poly([[ex - r, e0], [ex + r, e0], [ex + r * .8, e1], [ex - r * .8, e1]], p.engines[i].hp, p.engines[i].hp <= 0);
  }
  pips(x, y, n, k, col) { const c = this.x; for (let i = 0; i < n; i++) { c.fillStyle = i < k ? col : 'rgba(217,242,227,.2)'; c.fillRect(x + i * 11, y, 6, 12); } }
  edge(s, col, r) { const c = this.x, an = Math.atan2(-s.vy, s.vx), R = Math.min(this.w, this.h) * .4, x = this.w / 2 + Math.cos(an) * R, y = this.h / 2 + Math.sin(an) * R; c.save(); c.translate(x, y); c.rotate(an); c.fillStyle = col; c.beginPath(); c.moveTo(r, 0); c.lineTo(-r * .7, r * .75); c.lineTo(-r * .3, 0); c.lineTo(-r * .7, -r * .75); c.fill(); c.restore(); }
  radar(g, p, x, y, R) {
    const c = this.x, range = 8000, h = Math.atan2(p.fwd.x, -p.fwd.z); c.save(); c.shadowBlur = 0; c.fillStyle = 'rgba(4,18,20,.45)'; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); c.strokeStyle = 'rgba(217,242,227,.45)'; c.lineWidth = 1; for (const k of [1, .5]) { c.beginPath(); c.arc(x, y, R * k, 0, 7); c.stroke(); }
    this.line(x, y, x - R * .39, y - R * .92); this.line(x, y, x + R * .39, y - R * .92);
    const pt = (o, f) => { const dx = o.x - p.pos.x, dz = o.z - p.pos.z, k = Math.min(1, Math.hypot(dx, dz) / range), an = Math.atan2(dx, -dz) - h; f(x + Math.sin(an) * R * k, y - Math.cos(an) * R * k); };
    for (const o of [...g.planes, ...g.sams]) if (o.alive && o !== p) pt(o.pos, (i, j) => { c.fillStyle = o.team ? FOE : ALLY; if (o.kind === 'sam') c.fillRect(i - 3, j - 3, 6, 6); else { c.beginPath(); o.team ? (c.moveTo(i, j - 5), c.lineTo(i + 4, j + 4), c.lineTo(i - 4, j + 4)) : c.arc(i, j, 3, 0, 7); c.fill(); } if (o === g.target) { c.strokeStyle = INK; c.strokeRect(i - 7, j - 7, 14, 14); } });
    for (const m of g.missiles) if (m.target === p) pt(m.pos, (i, j) => { c.fillStyle = BAD; c.fillRect(i - 2, j - 2, 4, 4); });
    c.fillStyle = INK; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 4, y + 5); c.lineTo(x - 4, y + 5); c.fill(); c.restore(); this.text('8 km', x, y + R + 15, 11, INK, 'center');
  }
}
