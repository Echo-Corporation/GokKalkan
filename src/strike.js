import * as THREE from 'three';
import { groundHeight, rawHeight, U } from './world.js';
import { nearBase } from './airport.js';
import { missileMesh } from './aircraft.js';
import { Unit } from './units.js';
import { Sam, COST, money } from './game.js';
import { L } from './glsl.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const a1 = V(), a2 = V(), a3 = V();
// Mühimmat: hız (m/s), dönüş (rad/s), etki yarıçapı (m), hasar, patlama büyüklüğü
const AMMO = { mam: { top: 380, turn: 1.5, R: 17, dmg: 140, s: 1.1 }, bomba: { top: 260, turn: 1.1, R: 50, dmg: 280, s: 2.4 } };

// SİHA taarruzu: otomatik pilot bölgenin üstünde tur atar, oyuncu kamerayla hedefi işaretleyip tepeden vurur.
export class Strike {
  constructor(g) {
    this.g = g; this.level = 0; this.center = V(); this.spot = V(); this.tracked = null; this.slip = 0; this.r = 950; this.alt = g.player.type === 'tb2' ? 1150 : 1300; this.alarm = false; this.wait = 0;
    this.load = g.player.T.missiles * 2; this.bombLoad = g.player.T.bombs ?? 0; this.next(g.player.pos);
  }
  // Şehirden, üsten ve sudan uzak, tur atılacak kadar açık ve düzce bir alan
  pick(from) {
    let best = null, bs = 1e9;
    for (let k = 0; k < 500; k++) {
      const a = rnd(0, 6.283), d = rnd(3300, 5400), x = from.x + Math.cos(a) * d, z = from.z + Math.sin(a) * d, h = rawHeight(x, z); if (h < 14 || h > 420 || nearBase({ x, z }) < 3200) continue;
      if (U.uCity.value.some(c => { let dx = x - c.x, dz = z - c.y; dx -= Math.round(dx / L) * L; dz -= Math.round(dz / L) * L; return Math.hypot(dx, dz) < c.z * 1.25 + 350; })) continue;
      let lo = h, hi = h, ring = 0; for (let i = 0; i < 10; i++) { const b = i * .628, c = Math.cos(b), s = Math.sin(b); for (const r of [140, 330]) { const y = rawHeight(x + c * r, z + s * r); lo = Math.min(lo, y); hi = Math.max(hi, y); } for (const r of [900, 1700]) ring = Math.max(ring, rawHeight(x + c * r, z + s * r)); }
      if (lo < 8) continue; const score = (hi - lo) + Math.max(0, ring - h - 450) * .6; if (score < bs) { bs = score; best = V(x, h, z); } if (bs < 25) break;
    }
    return best ?? V(from.x, groundHeight(from.x, from.z), from.z - 4000);
  }
  next(from) {
    const g = this.g, n = ++this.level; g.wave = n; for (const s of g.sams) g.scene.remove(s.obj); g.sams = [];
    this.center.copy(this.pick(from)); this.spot.copy(this.center); this.tracked = null; this.alarm = false; U.uClear.value.set(this.center.x, this.center.z, 430, 0);
    const list = ['depo', 'komuta', ...Array(Math.min(2 + n, 7)).fill('kamyon'), ...Array(Math.min(1 + Math.floor(n * .7), 5)).fill('tank'), ...Array(Math.min(1 + Math.floor(n / 2), 4)).fill('ucaksavar')], used = [];
    const place = min => { for (let k = 0; k < 80; k++) { const a = rnd(0, 6.283), r = rnd(min, 310), x = this.center.x + Math.cos(a) * r, z = this.center.z + Math.sin(a) * r; if (used.every(q => Math.hypot(q[0] - x, q[1] - z) > 34)) { used.push([x, z]); return V(x, groundHeight(x, z), z); } } return this.center.clone(); };
    for (const k of list) g.sams.push(new Unit(g, k, place(k === 'ucaksavar' ? 150 : 20)));
    for (let i = 0; i < Math.min(Math.floor(n / 2), 2); i++) { const s = new Sam(g, place(200)); s.weak = true; g.sams.push(s); }
    const p = g.player; p.missiles = this.load; p.bombs = this.bombLoad; p.flares = p.T.flares;
    g.say(`Bölge ${n}: ${g.sams.length} hedef işaretlendi`, 'warn'); g.audio.blip(520);
  }
  get left() { return this.g.sams.filter(s => s.alive); }
  // Bölge çevresinde sabit irtifada daire; uzaktayken doğrudan bölgeye gider
  orbitDir(p, out) {
    const dx = p.pos.x - this.center.x, dz = p.pos.z - this.center.z, d = Math.hypot(dx, dz) || 1, e = clamp((d - this.r) / this.r * 1.7, -1, 1.4);
    out.set(-dz / d, 0, dx / d); if (d > this.r * 2.2) out.multiplyScalar(.35); out.x -= dx / d * e; out.z -= dz / d * e; out.normalize();
    let ground = 0; for (const s of [0, 3, 7, 12, 18]) ground = Math.max(ground, groundHeight(p.pos.x + p.vel.x * s, p.pos.z + p.vel.z * s));
    out.y = clamp((Math.max(Math.min(this.center.y + this.alt, 1620), ground + 320) - p.pos.y) * .003, -.14, .24); return out.normalize();
  }
  // Kamera nişanını ekrandaki fare hareketi kadar yerde kaydırır
  nudge(dx, dy, cam, h) {
    const d = cam.position.distanceTo(this.spot), k = cam.fov * Math.PI / 180 / h * d * .85; a1.set(this.spot.x - cam.position.x, 0, this.spot.z - cam.position.z); const flat = Math.max(a1.length(), 1), sn = Math.max((cam.position.y - this.spot.y) / d, .2); a1.multiplyScalar(1 / flat);
    if (this.tracked && (this.slip += Math.abs(dx) + Math.abs(dy)) > 70) this.tracked = null; if (this.tracked) return;
    this.spot.x += (-a1.z * dx) * k - a1.x * dy * k / sn; this.spot.z += (a1.x * dx) * k - a1.z * dy * k / sn;
    a2.copy(this.spot).sub(this.center).setY(0); if (a2.length() > 900) { a2.setLength(900); this.spot.x = this.center.x + a2.x; this.spot.z = this.center.z + a2.z; }
  }
  track() {
    const c = this.left.map(u => ({ u, d: u.pos.distanceTo(this.spot) })).sort((a, b) => a.d - b.d), o = c.find(x => x.u !== this.tracked); if (!o) return;
    this.tracked = o.u; this.slip = 0; this.g.say(`Takip: ${o.u.label}`);
  }
  update(dt, inp) {
    const g = this.g, p = g.player; if (g.over) return; this.slip = Math.max(0, this.slip - dt * 60); if (inp.cycle) this.track(); if (this.tracked && !this.tracked.alive) this.tracked = null;
    if (this.tracked) this.spot.copy(this.tracked.pos); this.spot.y = groundHeight(this.spot.x, this.spot.z) + 1;
    if (inp.missile) this.fire('mam'); if (inp.bomb) this.fire('bomba'); if (inp.flare && !p.flare() && p.flares <= 0) g.say('Fişek kalmadı');
    // Yük bölge başına bir kez verilir. Atacak bir şey kalmayınca bölge yarım bırakılır; bütçe bir MAM'a yetmiyorsa görev biter.
    const can = p.missiles > 0 && g.budget >= COST.mam || p.bombs > 0 && g.budget >= COST.bomba;
    if (this.left.length && !can && !g.missiles.some(m => m.laser) && !this.wait) {
      if (g.budget < COST.mam) { g.finish('Bütçe bitti'); return; }
      this.wait = 5; this.quit = true; g.say('Mühimmat bitti, bölge yarım kaldı. Yeni bölgeye geçiliyor.', 'warn');
    }
    if (this.quit) { if ((this.wait -= dt) <= 0) { this.wait = 0; this.quit = false; this.next(this.center); } } else if (!this.left.length) {
      if (!this.wait) { this.wait = 5; const b = 200 * this.level; g.score += b; g.say(`Bölge temiz  +${b}. Yeni bölgeye geçiliyor.`, 'good'); p.hp = p.T.hp; for (const w of p.wings) if (!w.lost) w.hp = 1; if (p.engines.some(e => e.hp <= 0)) g.restored = true; for (const e of p.engines) e.hp = 1; g.repairSystem(); }
      if ((this.wait -= dt) <= 0) { this.wait = 0; this.next(this.center); }
    }
  }
  fire(kind) {
    const g = this.g, p = g.player, A = AMMO[kind], key = kind === 'mam' ? 'missiles' : 'bombs';
    if (kind === 'bomba' && !this.bombLoad) { g.say('Ağır bomba yalnızca AKINCI\'da var'); return; } if (p[key] <= 0) { g.say(kind === 'mam' ? 'MAM kalmadı' : 'Ağır bomba kalmadı', 'warn'); return; }
    const d = p.pos.distanceTo(this.spot); if (d > 4200) { g.say('Menzil dışı: bölgeye yaklaş'); return; }
    const price = COST[kind]; if (g.budget < price) { g.say(`Bütçe yetmiyor: ${kind === 'mam' ? 'MAM' : 'ağır bomba'} ${money(price)}`, 'warn'); return; }
    p[key]--; g.fired++; g.budget -= price; g.spent += price; g.say(`${kind === 'mam' ? 'MAM' : 'Ağır bomba'} ateşlendi  -${money(price)}`); const o = p.obj.userData.pod; p.podSide = -(p.podSide ?? 1); const obj = missileMesh('mam'); if (kind === 'bomba') obj.scale.setScalar(2.4); obj.position.copy(p.point([o[0] * p.podSide, o[1] - .6, o[2]])); g.scene.add(obj);
    g.missiles.push({ obj, pos: obj.position, dir: p.fwd.clone(), speed: Math.max(p.speed, 60), target: null, by: p, kind, laser: A, aim: kind === 'mam' ? this.spot : this.spot.clone(), life: 30, age: 0, born: g.time });
    this.alarm = true; if (kind === 'mam') g.audio.launch(true, p.pos); else g.audio.drop();
  }
  move(m, dt) {
    const g = this.g, A = m.laser; m.age += dt; m.life -= dt; a1.copy(m.aim).sub(m.pos); const l = a1.length(); a1.divideScalar(l || 1);
    if (m.age < .4) m.pos.y -= 9 * dt; else { m.speed += (A.top - m.speed) * Math.min(1, dt * .55); const ang = Math.acos(clamp(a1.dot(m.dir), -1, 1)); if (ang > 1e-4) m.dir.lerp(a1, Math.min(1, A.turn * dt / ang)).normalize(); }
    m.pos.addScaledVector(m.dir, m.speed * dt); m.obj.quaternion.setFromUnitVectors(a2.set(0, 0, -1), m.dir); m.eta = l / Math.max(m.speed, 1);
    if (m.age > .4) g.fx.emit(m.pos, a2.copy(m.dir).multiplyScalar(-8), 2.2, [.7, .7, .72], m.kind === 'mam' ? .35 : .12, .5, 4, 0, 1.2);
    if (m.pos.y < groundHeight(m.pos.x, m.pos.z) + 1 || l < m.speed * dt + 2 || m.life <= 0) this.impact(m);
  }
  impact(m) {
    const g = this.g, A = m.laser; m.life = 0; const at = m.pos.clone(); at.y = Math.max(at.y, groundHeight(at.x, at.z) + 1.5);
    g.fx.explosion(at, A.s); for (let i = 0; i < 5; i++) g.fx.dirt(a3.copy(at).add(a2.set(rnd(-1, 1), 0, rnd(-1, 1)).multiplyScalar(A.R * .4)), 1.5 * A.s); g.audio.boom(at, A.s, 'yer');
    let n = 0; for (const u of g.sams) if (u.alive) { const k = clamp(1.3 - u.pos.distanceTo(at) / A.R, 0, 1); if (k > 0) { n++; u.damage(A.dmg * k, g.player); } }
    if (n) { g.hitT = .2; g.audio.tick(); } else g.say('Iska');
  }
}
