import * as THREE from 'three';
import { groundHeight } from './world.js';

// Taarruz modunun yer hedefleri. pay: imha edilince bütçeye gelen milyon dolar. kind 'sam' = yer hedefi (oyunun geri kalanı bu adla tanır), unit = türü.
export const UNITS = {
  kamyon: { ad: 'Kamyon', hp: 30, pts: 60, pay: 1.3, r: 6, speed: 8 },
  tank: { ad: 'Tank', hp: 95, pts: 140, pay: 2.5, r: 6, speed: 5 },
  ucaksavar: { ad: 'Uçaksavar', hp: 45, pts: 120, pay: 2.5, r: 6, speed: 0 },
  depo: { ad: 'Mühimmat deposu', hp: 80, pts: 180, pay: 3.5, r: 11, speed: 0 },
  yakit: { ad: 'Yakıt tankları', hp: 90, pts: 170, pay: 3, r: 11, speed: 0 },
  radar: { ad: 'Radar', hp: 80, pts: 160, pay: 3, r: 8, speed: 0 },
  komuta: { ad: 'Komuta merkezi', hp: 130, pts: 250, pay: 4.5, r: 12, speed: 0 },
};
const std = (color, roughness = .85) => new THREE.MeshStandardMaterial({ color, roughness, emissive: 0xffffff, emissiveIntensity: 0 });
const M = { hull: std(0x4d4f38), sand: std(0x8b7d58), dark: std(0x17181a, .6), tent: std(0x5d5f45, .95), hot: std(0x3a332b), crate: std(0x6b5a3a) };
// Termal kamerada motorlar ve gövdeler ortamdan parlak görünür
export function heat(on) { for (const [k, m] of Object.entries(M)) m.emissiveIntensity = on ? { hot: 3.2, dark: .5, tent: .55, crate: .45 }[k] ?? 1.1 : 0; }

const B = new THREE.BoxGeometry(1, 1, 1), C = new THREE.CylinderGeometry(1, 1, 1, 14), S = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const put = (g, geo, m, x, y, z, sx, sy, sz, rx = 0, rz = 0, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
const wheels = (g, xs, zs, r) => { for (const z of zs) for (const x of xs) put(g, C, M.dark, x, r, z, r, .45, r, 0, Math.PI / 2); };
const MESH = {
  kamyon(g) { put(g, B, M.hull, 0, 1.1, 0, 2.3, .5, 7.4); put(g, B, M.hull, 0, 2.1, -2.8, 2.3, 1.7, 1.7); put(g, B, M.dark, 0, 2.5, -3.67, 2, .7, .06); put(g, C, M.tent, 0, 2.1, 1, 1.2, 4.6, 1.45, Math.PI / 2); put(g, B, M.hot, 0, 1.4, -3.9, 1.6, .8, .5); wheels(g, [-1.1, 1.1], [-2.6, 1.2, 2.7], .55); },
  tank(g) {
    put(g, B, M.sand, 0, 1.15, 0, 2.5, .9, 7); put(g, B, M.dark, -1.55, .75, 0, .7, 1.2, 7.2); put(g, B, M.dark, 1.55, .75, 0, .7, 1.2, 7.2); put(g, B, M.hot, 0, 1.55, 2.7, 2.1, .3, 1.5);
    const t = new THREE.Group(); t.position.set(0, 1.6, -.4); g.add(t); put(t, B, M.sand, 0, .45, 0, 2.5, .85, 3.3); put(t, C, M.dark, 0, .5, -3.7, .12, 4.6, .12, Math.PI / 2); put(t, C, M.sand, .6, .95, .4, .4, .3, .4); g.userData.turret = t;
  },
  ucaksavar(g) {
    put(g, B, M.hull, 0, .9, 0, 2.4, .8, 6); put(g, B, M.hot, 0, 1.3, 2.4, 1.8, .4, 1); wheels(g, [-1.15, 1.15], [-2, 0, 2], .5);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; put(g, B, M.tent, Math.cos(a) * 5.4, .5, Math.sin(a) * 5.4, 2.7, 1, .9, 0, 0, Math.PI / 2 - a); }
    const t = new THREE.Group(); t.position.y = 1.5; g.add(t); put(t, B, M.hull, 0, .5, .3, 1.7, 1, 1.9); const el = new THREE.Group(); el.position.y = .7; t.add(el); for (const x of [-.55, -.25, .25, .55]) put(el, C, M.dark, x, 0, -1.9, .06, 3.4, .06, Math.PI / 2); g.userData.turret = t; g.userData.el = el;
  },
  depo(g) { put(g, C, M.tent, 0, 0, 0, 5.2, 14, 4.2, Math.PI / 2); put(g, B, M.dark, 0, 1.4, -7.02, 4.2, 2.8, .1); for (let i = 0; i < 9; i++) put(g, B, i % 3 ? M.crate : M.hot, 7.4 + (i % 3) * 1.7, .7 + (i > 6 ? 1.4 : 0), -3 + Math.floor(i / 3) * 2.4, 1.5, 1.4, 2); },
  yakit(g) { for (const [x, z] of [[-4.6, -4], [4.6, -4], [0, 4.4]]) { put(g, C, M.crate, x, 3, z, 3.9, 6, 3.9); put(g, C, M.hull, x, 6.1, z, 4, .3, 4); } put(g, B, M.hot, 6.6, 1, 5, 2.4, 2, 3); put(g, C, M.dark, 0, .5, -4, .25, 9, .25, 0, Math.PI / 2); },
  radar(g) { put(g, B, M.hull, 0, 2, 0, 5, 4, 5); put(g, B, M.hot, 3.4, 1, 0, 1.8, 2, 2.6); const t = new THREE.Group(); t.position.set(0, 4.2, 0); g.add(t); put(t, C, M.dark, 0, 1, 0, .4, 2, .4); put(t, B, M.sand, 0, 3.4, 0, 8.5, 3.6, .5, -.18); g.userData.spin = t; },
  komuta(g) {
    put(g, B, M.tent, 0, 1.5, 0, 11, 3, 8); put(g, B, M.hull, 0, 3.15, 0, 11.6, .3, 8.6); put(g, B, M.dark, 0, 1.3, -4.02, 1.5, 2.4, .1); put(g, B, M.hot, 7.4, 1, 1, 2, 1.8, 3.2);
    put(g, C, M.dark, -4, 7, 2.6, .12, 8, .12); const t = new THREE.Group(); t.position.set(2.5, 3.4, 1); g.add(t); put(t, C, M.dark, 0, .8, 0, .15, 1.6, .15); put(t, S, M.sand, 0, 1.9, 0, 1.5, .5, 1.5, -1.1); g.userData.spin = t;
  },
};
const rnd = (a, b) => a + Math.random() * (b - a), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

export class Unit {
  constructor(g, unit, pos, team = 1) {
    const U = UNITS[unit]; this.g = g; this.unit = unit; this.kind = 'sam'; this.label = U.ad; this.pts = U.pts; this.pay = U.pay; this.team = team; this.hp = this.maxHp = U.hp; this.r = U.r; this.alive = true; this.locked = false;
    this.obj = new THREE.Group(); MESH[unit](this.obj); this.pos = this.obj.position.copy(pos); this.obj.rotation.y = rnd(0, 6.28); this.vel = new THREE.Vector3(); this.speed = 0; this.phase = rnd(0, 5); this.gunT = 0; this.way = null; g.scene.add(this.obj);
  }
  damage(d, by) {
    if (!this.alive) return; this.hp -= d; if (this.hp > 0) return;
    const g = this.g, big = this.unit === 'depo' || this.unit === 'yakit' ? 2.4 : this.unit === 'komuta' ? 1.8 : 1.1; this.alive = false; this.burn = 60; this.vel.set(0, 0, 0);
    v1.copy(this.pos).y += 2; g.fx.explosion(v1, big); g.audio.boom(this.pos, big, 'yer'); g.blast(this.pos, big, this); if (big > 1.5) g.plume(this.pos, big * .5); if (this.unit === 'depo' || this.unit === 'yakit') this.cook = 5; // depo yanarken mühimmat patlamayı sürdürür
    this.obj.scale.y = .5; this.obj.rotation.z = rnd(-.12, .12); g.onKill(this, by);
  }
  update(dt) {
    const g = this.g;
    if (!this.alive) {
      this.burn -= dt; if (this.burn > 0 && Math.random() < dt * 9) g.fx.emit(this.pos, v1.set(3, 10, 1), 7, [.03, .03, .03], .8, 3.5, 22, 0, .35); if (this.burn > 25 && Math.random() < dt * 7) g.fx.emit(v2.copy(this.pos).setY(this.pos.y + 1.5), v1.set(0, 4, 0), .7, [12, 4, .9], 1, 2.6, 1, 1);
      if (this.cook > 0 && (this.cook -= dt) > 0 && Math.random() < dt * 2.2) { v1.copy(this.pos).add(v2.set(rnd(-8, 8), 2, rnd(-8, 8))); g.fx.explosion(v1, rnd(.3, .7)); g.audio.boom(v1, .7, 'yer'); }
      return;
    }
    const U = UNITS[this.unit], S = g.strike, ud = this.obj.userData;
    if (U.speed && S) { // araçlar bölgede dolaşır, saldırı başlayınca hızlanıp dağılır
      if (!this.way || this.way.distanceTo(this.pos) < 12) { const a = rnd(0, 6.28), r = rnd(60, 330); this.way = new THREE.Vector3(S.center.x + Math.cos(a) * r, 0, S.center.z + Math.sin(a) * r); this.way.y = groundHeight(this.way.x, this.way.z); }
      const want = Math.atan2(-(this.way.x - this.pos.x), -(this.way.z - this.pos.z)); let e = want - this.obj.rotation.y; e -= Math.round(e / 6.28318) * 6.28318; this.obj.rotation.y += Math.max(-.7 * dt, Math.min(.7 * dt, e));
      const sp = U.speed * (S.alarm ? 1.6 : .7) * (Math.abs(e) > 1 ? .4 : 1); this.vel.set(-Math.sin(this.obj.rotation.y) * sp, 0, -Math.cos(this.obj.rotation.y) * sp); this.pos.addScaledVector(this.vel, dt); this.pos.y = groundHeight(this.pos.x, this.pos.z);
      if (Math.random() < dt * 3) g.fx.emit(this.pos, v1.set(0, 1.5, 0), 2.4, [.3, .26, .2], .22, 1.5, 7, 0, 1);
    }
    if (ud.spin) ud.spin.rotation.y += dt * 1.2;
    if (this.unit !== 'ucaksavar' || g.ended || !(g.war || S?.alarm)) return;
    // Üs savunması en yakın karşı uçağa, taarruz modunda oyuncuya ateş eder
    if (g.war && (this.lookT = (this.lookT ?? 0) - dt) <= 0) { this.lookT = .8; let b = null, bd = 2500; for (const q of g.planes) if (q.alive && q.team !== this.team && !q.grounded) { const e = q.pos.distanceTo(this.pos); if (e < bd) { bd = e; b = q; } } this.aim = b; }
    const p = g.war ? this.aim : g.player; if (!p?.alive) return;
    // Uçaksavar: önleme noktasına kısa seriler, bilerek dağınık
    const d = p.pos.distanceTo(this.pos); if (d > 2700) return; v1.copy(p.pos).addScaledVector(p.vel, d / 900).sub(this.pos).normalize();
    ud.turret.rotation.y = Math.atan2(-v1.x, -v1.z) - this.obj.rotation.y; ud.el.rotation.x = Math.asin(v1.y);
    if ((g.time + this.phase) % 5 > 1.3 || (this.gunT -= dt) > 0) return; this.gunT = .11; const s = 27;
    v2.copy(this.pos).addScaledVector(v1, 4).y += 2.2; const v = v1.clone().multiplyScalar(900).add(v3.set(rnd(-s, s), rnd(-s, s), rnd(-s, s)));
    g.bullets.push({ p: v2.clone(), v, t: 3.1, team: this.team, dmg: g.war ? 4 : 3, by: this }); this.shotAt = g.time; g.fx.emit(v2, v1.multiplyScalar(30), .07, [30, 18, 7], 1, 1.3, .5, 1);
    if (Math.random() < .3) { const f = p.pos.clone().add(v3.set(rnd(-90, 90), rnd(-60, 60), rnd(-90, 90))); g.fx.emit(f, v3.set(0, 0, 0), .12, [24, 14, 6], 1, 3, 5, 1); for (let i = 0; i < 3; i++) g.fx.emit(f, v3.set(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)), 3.5, [.07, .07, .07], .7, 2, 9, 0, 1); g.audio.flak(f); }
  }
}
