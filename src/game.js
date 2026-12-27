import * as THREE from 'three';
import { TYPES, PARTS, GEAR, spinProps, aircraft, tearWing, missileMesh, samMesh } from './aircraft.js';
import { groundHeight, rawHeight, U } from './world.js';
import { Alarms } from './alarm.js';
import { baseLocal, basePoint, inBase, paved } from './airport.js';
import { BASE } from './glsl.js';
import { Strike } from './strike.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sst = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const rnd = (a, b) => a + Math.random() * (b - a);
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), qi = new THREE.Quaternion(), UP = V(0, 1, 0), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const BULLET = 1250;
const MIL = .6;    // art yakıcısız en yüksek itkinin payı
const TURN = 1.9;  // dönüşler gerçeğin bu katı sıkıdır; hava savaşı görüş mesafesinde kalır
const FAULTS = { radar: 'Radar', kumanda: 'Uçuş kumandası' };
// Bütçe milyon dolar: füzenin parası ateşlenince ödenir, düşürülen her hedef kaynak getirir
export const COST = { air: 2.5, mam: 1.2, bomba: 3 }, START_BUDGET = 15;
const REWARD = { tb2: 3, f16: 5, f35: 9, kaan: 9, sam: 4 };
export const money = x => `${x.toFixed(1).replace('.', ',')} M$`;
const SIDE = ['Sol', 'Sağ'], PART_HP = .3; // kanat ve motorun dayanımı, gövdeye oranla
// Düşmanın oyuncuya kilidi: füze ancak kilit LOCK_T saniye sürünce ateşlenir, oyuncu uyarılmış olur
const LOCK_T = 3;
const track = (o, on, dt) => { o.lockT = clamp((o.lockT ?? 0) + (on ? dt : -dt * 2), 0, LOCK_T); if (o.lockT >= .4) o.locked = true; else if (!o.lockT) o.locked = false; };

// seek: düşman füzesinin dönme hızı (rad/s); zamanında yapılan sert dönüş füzeyi atlatabilir
export const LEVELS = {
  kolay: { ad: 'Kolay', skill: .62, dmg: .7, spread: .032, mis: 19, turn: .68, seek: .2 },
  normal: { ad: 'Normal', skill: .8, dmg: 1, spread: .022, mis: 12, turn: .86, seek: .27 },
  zor: { ad: 'Zor', skill: 1, dmg: 1.2, spread: .015, mis: 9, turn: 1, seek: .33 },
};

// Mermi ya da füzenin çarptığı parça: ışının ilk girdiği kutu. Hiçbirine girmiyorsa mermi için null;
// füze patlamasının (blast) şarapneli ise en yakın parçaya gider.
// at: hedefe göre en yakın geçiş noktası, dir: hedefe göre gidiş yönü (dünya ekseninde)
const hp1 = V(), hp2 = V();
function partAt(o, at, dir, blast = false) {
  const P = PARTS[o.type], inv = qi.copy(o.q).invert(), a = hp1.copy(at).applyQuaternion(inv).toArray(), d = hp2.copy(dir).applyQuaternion(inv).normalize().toArray();
  const [bw, bh, b0, b1] = P.body, [x0, x1, w0, w1, wy] = P.wing, list = [['govde', 0, [-bw, -bh, b0], [bw, bh, b1]]];
  P.eng.forEach(([x, y, r, z0, z1], i) => list.push(['motor', i, [x - r, y - r, z0], [x + r, y + r, z1]]));
  if (!o.wings[0].lost) list.push(['kanat', 0, [-x1, wy - .25, w0], [-x0, wy + .25, w1]]);
  if (!o.wings[1].lost) list.push(['kanat', 1, [x0, wy - .25, w0], [x1, wy + .25, w1]]);
  let best = null, bt = 1e9, near = null, nd = 1e9;
  for (const b of list) {
    let t0 = -1e9, t1 = 1e9, dd = 0;
    for (let k = 0; k < 3; k++) {
      const lo = b[2][k] - .4, hi = b[3][k] + .4; dd += Math.max(lo - a[k], 0, a[k] - hi) ** 2;
      if (Math.abs(d[k]) < 1e-6) { if (a[k] < lo || a[k] > hi) t0 = 1e9; continue; }
      const p = (lo - a[k]) / d[k], q = (hi - a[k]) / d[k]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    }
    if (t0 <= t1 && t0 < bt) bt = t0, best = b; if (dd < nd) nd = dd, near = b;
  }
  const h = best ?? (blast ? near : null); if (!h) return null;
  return { part: h[0], i: h[1], local: h[2].map((v, k) => (v + h[3][k]) / 2) };
}

class Plane {
  constructor(g, type, team, pos, heading) {
    this.g = g; this.type = type; this.T = TYPES[type]; this.team = team; this.kind = 'plane';
    this.obj = aircraft(type, team); this.pos = this.obj.position; this.pos.copy(pos);
    this.q = this.obj.quaternion; this.q.setFromAxisAngle(Y, heading);
    this.fwd = V(); this.up = V(); this.right = V(); this.vel = V();
    this.speed = this.T.vmax * .6; this.stall = 0; this.stalled = false; this.drop = 1; this.aoa = 0; this.throttle = .6; this.ab = false;
    this.w = V(); this.inp = { pitch: 0, roll: 0, yaw: 0 };
    this.hp = this.T.hp; this.missiles = this.T.missiles; this.flares = this.T.flares;
    this.gunT = 0; this.heat = 0; this.over = false; this.misT = rnd(5, 10); this.flareT = 0; this.reF = 0; this.gload = 1;
    this.alive = true; this.dying = 0; this.r = this.T.span * .55 + 2; this.think = Math.random(); this.jink = 0; this.breakT = 0; this.smokeT = 0; this.trailT = 0;
    this.wings = [{ hp: 1, lost: false }, { hp: 1, lost: false }]; this.engines = PARTS[type].eng.map(() => ({ hp: 1 })); this.tough = 1; this.outT = 0; this.grounded = false; this.flap = 0; this.svcT = 0;
    this.axes(); this.vel.copy(this.fwd).multiplyScalar(this.speed); g.scene.add(this.obj);
  }
  axes() { this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.up.set(0, 1, 0).applyQuaternion(this.q); this.right.set(1, 0, 0).applyQuaternion(this.q); }
  // Verilen dünya yönüne dönmek için lövye komutu üretir: önce yatış, sonra çekiş.
  // Dönme hızı geri beslenir; ataletli uçak hedef yönü aşıp salınmaz.
  steer(dir, gain = 1) {
    const T = this.T, l = t1.copy(dir).applyQuaternion(qi.copy(this.q).invert()), off = Math.acos(clamp(-l.z, -1, 1));
    // Yatış, dönüşün yanında ağırlığı da taşıyacak kadar yukarı bakar; yatay dönüş irtifa yakmaz
    const u = t2.copy(UP).applyQuaternion(qi), side = Math.hypot(l.x, l.y) || 1, hold = .75 / clamp((this.speed / T.vs) ** 2, 1, T.g);
    const aggr = Math.atan2(l.x / side + u.x * hold, l.y / side + u.y * hold), w = sst(.05, .28, off);
    let level = Math.atan2(this.right.y, this.up.y); // sağa yatışta right.y < 0 → düzeltme sola
    const pit = Math.atan2(l.y, Math.max(-l.z, .15)), yaw = Math.atan2(l.x, Math.max(-l.z, .15));
    this.inp.roll = clamp(((level * 1.1 + yaw * 3) * (1 - w) + aggr * 1.6 * w) * .8 + this.w.z / T.roll * .8, -1, 1);
    // Hedef yandayken yatış tamamlanmadan tam çekiş yapma
    this.inp.pitch = clamp(pit * 5 * gain - this.w.x / T.pitch * .5, -.45, 1) * (off > .3 ? clamp(1.25 - Math.abs(aggr) * .75, .12, 1) : 1);
    if (off > .3 && l.y < 0) this.inp.pitch = Math.max(this.inp.pitch, .12);
    // Yan yatmış uçakta dümen burnu yere iter; yalnızca ince nişanda kullanılır
    this.inp.yaw = clamp(yaw * 3.5, -1, 1) * (1 - w); this.snap = off < .6;
    return off;
  }
  // Düz uçuşta istenen hızı tutacak gaz
  setSpeed(v) { this.throttle = clamp((v / this.T.vmax) ** 2 / MIL + (v - this.speed) * .02, 0, 1); }
  // Kumanda yalnızca burnu döndürür. Uçağın yolunu, burun ile yol arasındaki hücum açısının doğurduğu kaldırma büker.
  fly(dt) {
    const T = this.T, V = Math.max(this.vel.length(), 1), weak = this.fault === 'kumanda' ? .55 : 1;
    const vb = t1.copy(this.vel).applyQuaternion(qi.copy(this.q).invert());
    const a = Math.atan2(-vb.y, -vb.z), aa = Math.abs(a), b = Math.asin(clamp(vb.x / V, -1, 1)), side = vb.x;
    // Kopan kanat hiç, delik deşik kanat az taşır; gövde de bir miktar taşır. Kalan taşıma azaldıkça stall hızı yükselir.
    const [wl, wr] = this.wings.map(w => w.lost ? 0 : .7 + .3 * w.hp), carry = (.2 + .4 * (wl + wr)) * (1 + .9 * this.flap), vs = T.vs / Math.sqrt(carry), tilt = wr - wl, torn = this.wings.some(w => w.lost);
    const nAv = (V / vs) ** 2, gMax = T.g * weak * (this.team ? this.g.lv.turn : 1);
    const flip = T.flip && this.flipping && V < vs * 3;
    if (flip) this.stalled = false;
    else if (!this.stalled) { if (aa > T.aMax + .12 || V < vs * 1.02 && aa > T.aPeak * .85 || V < vs * .7) { this.stalled = true; this.drop = Math.random() < .5 ? -1 : 1; } }
    else if (aa < T.aPeak * .8 && V > vs * (1.4 - .4 * T.post)) this.stalled = false;
    this.stall += ((this.stalled ? 1 : 0) - this.stall) * (1 - Math.exp(-dt * 4));

    // Kanat gövdeye hafif açılıdır: seyir hızında burun ufuktayken uçak düz uçar
    const wa = a + T.aPeak * (T.vs / (T.vmax * .6)) ** 2, wb = Math.abs(wa);
    const cl = (wb < T.aPeak ? wb / T.aPeak : Math.max(.12, 1 - (wb - T.aPeak) / 1.3)) * (1 - .75 * this.stall);
    const n = clamp(Math.sign(wa) * cl * nAv, -gMax * .5, gMax * 1.08);
    const lift = 9.81 * n * (torn ? .5 : 1) * (1 + (TURN - 1) * sst(1, 3, Math.abs(n)));
    const vh = t2.copy(this.vel).divideScalar(V), ld = t3.copy(this.up).addScaledVector(vh, -this.up.dot(vh));
    if (ld.lengthSq() > 1e-6) ld.normalize();

    const eff = this.engines.map(e => e.hp > 0 ? .5 + .5 * e.hp : 0), push = eff.reduce((x, y) => x + y) / eff.length; if (!push || torn) this.ab = false; // savrulan uçakta hava alığı akışı bozulur, art yakıcı söner
    const power = (this.ab ? 1 : .03 + (MIL - .03) * this.throttle) * push * (torn ? .5 : 1), brake = !this.ab && this.throttle < .02 ? 2 : 1;
    const s2 = Math.sin(Math.min(aa, Math.PI / 2)) ** 2;
    const drag = T.thrust * (V / T.vmax) ** 2 * (brake + this.flap * .8 + (2 - wl - wr) * (torn ? 1.6 : .6) + (push ? 0 : .3)) + Math.abs(lift) * Math.min(aa, 1) * T.bleed + (aa > T.aPeak ? 9.81 * Math.min(nAv, 8) * (flip ? .3 : .7) * s2 : 0);
    // Dönme hedefi: hücum açısı ve G sınırına gelince burun, yolun bükülme hızından hızlı dönemez.
    // Uzun dönüş en çok kaldırma açısında yapılır; aMax'a yalnızca burnu hedefe çevirirken çıkılır.
    const path = (lift - 9.81 * ld.y) / V, aTop = this.snap ? T.aMax : T.aPeak, aLim = nAv > gMax ? Math.min(aTop, T.aPeak * gMax / nAv) : aTop;
    const auth = Math.max(clamp(nAv / 4, .12, 1), T.post) * (1 - this.stall * (1 - T.post)) * weak, q = T.pitch * auth;
    let px = clamp(this.inp.pitch * q, path - (aLim * .4 + a) * 3, path + (aLim - a) * 3);
    if (flip) px = T.flip;
    // Stall: burun gidiş yönüne düşer, kanatlardan biri bırakır
    const fall = this.stall * (1 - T.post * .5) * clamp(V / vs, .4, 1);
    px = flip ? px : clamp(px, -q, q) - clamp(a, -1, 1) * 1.3 * fall;
    // Sağlam kanadın kaldırması uçağı eksik yana devirir; çekiş arttıkça savrulma hızlanır. Sürüklemesi ve tek kalan motor burnu yana çeker.
    // Kanat kopunca uçuş bilgisayarı burnu tutamaz: burun gidiş yönüne düşer, uçak dönerek yere iner
    if (torn) px = clamp(px, -q * .12, q * .12) - clamp(a, -1, 1) * 2.2 * Math.min(1, nAv);
    const py = -this.inp.yaw * (torn ? .05 : .2) * auth - b * (torn ? 2.2 : .9) * Math.min(1, nAv) - tilt * .16 * Math.min(1, nAv) + (eff.length > 1 ? (eff[0] - eff[1]) * .07 * power : 0);
    const pz = tilt * (torn ? 1.5 * Math.min(1, nAv) + Math.min(Math.abs(n) * 1.2, 4) : clamp(n, -2, 2)) - this.inp.roll * T.roll * auth * (torn ? .35 : 1) * (1 - .45 * Math.min(1, aa / T.aMax)) + this.stall * this.drop * (1 - T.post) * (.8 + .5 * Math.sin(this.g.time * 5));

    this.vel.addScaledVector(this.fwd, T.thrust * power * dt).addScaledVector(ld, lift * dt).addScaledVector(vh, -Math.min(drag * dt, V * .5));
    this.vel.addScaledVector(this.right, -side * (1 - Math.exp(-dt * clamp(.2 + nAv * .15, 0, 1.6)))); this.vel.y -= 9.81 * dt;
    const e = 1 - Math.exp(-dt / T.lag); this.w.x += (px - this.w.x) * e; this.w.y += (py - this.w.y) * e; this.w.z += (pz - this.w.z) * e;
    this.q.multiply(qi.setFromAxisAngle(X, this.w.x * dt)).multiply(qi.setFromAxisAngle(Y, this.w.y * dt)).multiply(qi.setFromAxisAngle(Z, this.w.z * dt)).normalize();
    this.axes(); this.pos.addScaledVector(this.vel, dt);
    this.speed = this.vel.length(); this.aoa = a; this.gload += (n - this.gload) * (1 - Math.exp(-dt * 8));
  }
  // Tekerlekler yerdeyken: hızlanma, burun tekeriyle yön, kalkış hızında burnu kaldırma
  taxi(dt) {
    const T = this.T, g = this.g, b = baseLocal(this.pos), pv = paved(b), want = this.want ?? this.fwd;
    const push = this.engines.reduce((s, e) => s + (e.hp > 0 ? .5 + .5 * e.hp : 0), 0) / this.engines.length; if (!push) this.ab = false;
    const power = (this.ab ? 1 : MIL * this.throttle) * push, v0 = this.speed, brake = !this.ab && this.throttle < .02 ? 7 : 0;
    const v = Math.max(0, v0 + (T.thrust * power - T.thrust * (v0 / T.vmax) ** 2 - .25 - (pv ? 0 : 1.6) - brake) * dt);
    const yaw = Math.atan2(-this.fwd.x, -this.fwd.z); let err = Math.atan2(-want.x, -want.z) - yaw; err -= Math.round(err / 6.28318) * 6.28318;
    const head = yaw + clamp(err * 1.6, -1, 1) * Math.min(.5, v * .06, 9 / Math.max(v, 1)) * dt, lift = T.vs * 1.12;
    this.nose = (this.nose ?? 0) + (clamp(this.pull ? .21 : Math.asin(clamp(want.y, -1, 1)), 0, .21) * sst(T.vs * .75, T.vs, v) - (this.nose ?? 0)) * (1 - Math.exp(-dt * 2.6));
    this.q.setFromEuler(eul.set(this.nose, head, 0, 'YXZ')); this.axes(); this.w.set(0, 0, 0);
    this.vel.set(-Math.sin(head) * v, 0, -Math.cos(head) * v); this.pos.addScaledVector(this.vel, dt); this.pos.y = groundHeight(this.pos.x, this.pos.z) + GEAR[this.type] + this.nose * .8;
    this.speed = v; this.aoa = this.nose; this.gload = 1; this.stalled = false; this.stall = 0; this.flap = 1;
    if (!pv && v > 25 && Math.random() < dt * 20) g.fx.dirt(this.pos, .8);
    if (v > lift && this.nose > .07 && (this.ab || this.throttle > .3)) { this.grounded = false; this.vel.y = 3; this.pos.y += .3; if (!this.flown) { this.flown = true; g.say('Kalkış tamam. Tekerler toplanıyor.', 'good'); } }
    else if (!inBase(b)) this.crash();
    else if (v < 2) this.service(dt); else this.svcT = 0;
  }
  // Üste durunca onarım ve ikmal; motoru ölmüş uçak da olduğu yerde onarılır
  service(dt) {
    const T = this.T, g = this.g, need = this.hp < T.hp || this.missiles < T.missiles || this.flares < T.flares || this.fault || this.wings.some(w => w.hp < 1) || this.engines.some(e => e.hp < 1);
    if (!need) { if (this.busy) { this.busy = false; g.say('Onarım ve ikmal tamam. Kalkabilirsin.', 'good'); g.restored = true; } return; }
    if (!this.busy) { this.busy = true; g.say('Yer ekibi çalışıyor: onarım ve ikmal'); }
    this.hp = Math.min(T.hp, this.hp + T.hp * .12 * dt); for (const w of this.wings) if (!w.lost) w.hp = Math.min(1, w.hp + .15 * dt); for (const e of this.engines) e.hp = Math.min(1, e.hp + .15 * dt); if (this.fault) g.repairSystem();
    if ((this.svcT += dt) > 1.2) { this.svcT = 0; if (this.missiles < T.missiles) this.missiles++; else if (this.flares < T.flares) this.flares = Math.min(T.flares, this.flares + 3); }
  }
  get canLand() { return this === this.g.player && this.flap > .5 && inBase(baseLocal(this.pos)) && this.vel.y > -13 && this.up.y > .86 && this.fwd.y > -.2 && this.speed < this.T.vs * 2.5 && !this.wings.some(w => w.lost); }
  touchDown() {
    const g = this.g, sink = -this.vel.y; if (sink > 7) { this.hp -= this.T.hp * (sink - 6) * .05; g.shake = 1; g.say('Sert iniş: gövde hasar aldı', 'bad'); if (this.hp <= 0) { this.crash(); return; } }
    if (this.vel.y < -1.5 || this.speed > this.T.vs) for (let i = 0; i < 8; i++) g.fx.emit(this.point([rnd(-1.5, 1.5), -GEAR[this.type], 1.5]), t1.set(rnd(-3, 3), 2, rnd(-3, 3)), 1.6, [.6, .6, .6], .45, .6, 4, 0, 1);
    this.grounded = true; this.nose = clamp(Math.asin(clamp(this.fwd.y, -1, 1)), 0, .21); this.speed = Math.hypot(this.vel.x, this.vel.z); g.audio.touch(); g.say('Teker koydun. Durmak için S.');
  }
  crash() { this.hp = 0; this.crashed = true; this.kill(this.last ?? null); this.life = 0; }
  toughen(k) { this.hp *= k; this.tough = k; }
  get engineOut() { return this.engines.every(e => e.hp <= 0); }
  // hit: partAt sonucu, yoksa gövde. blast: füze patlaması parçayı mermiden daha çok hırpalar.
  damage(d, by, hit = null, blast = false) {
    const g = this.g, me = this === g.player; if (!this.alive || me && g.ended) return;
    if (me) { d *= g.lv.dmg; g.shake = Math.min(1.6, g.shake + d * .03); g.hurt = Math.min(1, g.hurt + d * .02); g.audio.hit(); }
    else if (this.team === 0) d *= .4;
    else if (by && by !== g.player) d *= by.loyal ? .9 : .3; // av oyuncuya kalsın
    if (this.breakT <= 0) this.breakT = rnd(1.5, 3); this.last = by;
    const loss = d * (blast ? 1.6 : 1) / (this.T.hp * PART_HP * this.tough); let hull = d, torn = -1;
    if (hit?.part === 'kanat' && !this.wings[hit.i].lost) { const w = this.wings[hit.i]; hull *= blast ? .5 : .25; if ((w.hp -= loss) <= 0) torn = hit.i; }
    else if (hit?.part === 'motor' && this.engines[hit.i].hp > 0) { const e = this.engines[hit.i]; hull *= blast ? .6 : .4; if ((e.hp -= loss) <= 0) this.stopEngine(hit.i); }
    this.hp -= hull; if (torn >= 0) this.loseWing(torn);
    if (this.hp <= 0) this.kill(by); else if (torn >= 0 && !me) this.abandon(by); else if (me) g.breakSystem(d);
  }
  // Kanadı modelden ayırır ve kendi başına düşen enkaza çevirir
  shedWing(i) {
    const g = this.g, w = this.wings[i]; w.hp = 0; w.lost = true;
    const obj = tearWing(this.obj, this.type, i ? 1 : -1), c = obj.userData.center; obj.position.copy(this.point(c.toArray())); obj.quaternion.copy(this.q); g.scene.add(obj);
    const out = V().copy(this.right).multiplyScalar(i ? 14 : -14).addScaledVector(this.up, 12);
    g.debris.push({ obj, pos: obj.position, vel: V().copy(this.vel).multiplyScalar(.9).add(out), ang: V(rnd(-3, 3), rnd(-2, 2), i ? -7 : 7), t: 25 });
  }
  loseWing(i) {
    const g = this.g; this.shedWing(i);
    g.fx.explosion(this.point([(i ? 1 : -1) * PARTS[this.type].cut, 0, 1]).clone(), .35, this.vel); g.audio.boom(this.pos, .6);
    if (this === g.player) g.say(`${SIDE[i]} kanat koptu`, 'bad'); else if (this.last === g.player) g.say(`${this.T.name}: kanadı koptu`, 'good');
  }
  stopEngine(i) {
    const g = this.g; this.engines[i].hp = 0; this.outT = rnd(4, 8); g.fx.explosion(this.point(this.enginePos(i)).clone(), .25, this.vel); g.audio.boom(this.pos, .45);
    const nm = this.engines.length > 1 ? `${SIDE[i ? 0 : 1]} motor` : 'Motor';
    if (this === g.player) g.say(`${nm} durdu`, 'bad'); else if (this.last === g.player) g.say(`${this.T.name}: ${nm.toLocaleLowerCase('tr')} durdu`, 'good');
  }
  enginePos(i) { const [x, y, , , z] = PARTS[this.type].eng[i]; return [x, y, z]; }
  // Mürettebat uçağı bırakır: enkaz patlamaz, kalan kanat ve hızıyla uçuş fiziğine göre düşer
  abandon(by) { this.alive = false; this.wreck = true; this.dying = 0; this.g.onKill(this, by); }
  drift(dt) {
    this.dying += dt; this.ab = false; this.throttle = .2; this.inp.pitch = this.fwd.y > -.45 ? -.15 : 0; this.inp.roll = this.wings[0].lost || this.wings[1].lost ? 0 : .06; this.inp.yaw = 0; this.fly(dt); this.wounds(dt);
    if (this.dying > 150 || this.pos.y < groundHeight(this.pos.x, this.pos.z) + 3 || this.g.cities.hit(this.pos)) { this.g.fx.explosion(this.pos, 1.6); this.g.audio.boom(this.pos, 1.9, 'yer'); this.gone = true; }
  }
  // Parçalardaki hasarın dumanı ve alevi, hasarın olduğu yerden çıkar
  wounds(dt) {
    this.woundT = (this.woundT ?? 0) - dt; if (this.woundT > 0) return; this.woundT = .03; const fx = this.g.fx;
    this.wings.forEach((w, i) => {
      if (w.hp > .55) return; const s = i ? 1 : -1, P = PARTS[this.type], p = this.point([s * (w.lost ? P.cut : (P.cut + P.wing[1]) / 2), P.wing[4], P.wing[3] * .7]);
      if (w.lost) { fx.emit(p, t1.copy(this.vel).multiplyScalar(.8), .35, [16, 6, 1.5], .9, 1.1, .5, 1); fx.emit(p, t1.multiplyScalar(.3), 3, [.05, .05, .05], .7, .9, 7, 0, 1); }
      else fx.emit(p, t1.set(0, 0, 0), 1.6, [.85, .87, .9], .35, .3, 2.2, 0, 1); // yakıt sızıntısı
    });
    this.engines.forEach((e, i) => {
      if (e.hp > .55) return; const p = this.point(this.enginePos(i)), dead = e.hp <= 0, k = dead ? .035 : .28;
      fx.emit(p, t1.copy(this.vel).multiplyScalar(.35), 3, [k, k, k], dead ? .75 : .4, 1, 8, 0, 1); if (dead) fx.emit(p, this.vel, .16, [15, 5, 1.3], .9, 1.2, .5, 1);
    });
  }
  kill(by) {
    this.alive = false; this.dying = .01; this.spin = rnd(1.5, 4) * (Math.random() < .5 ? -1 : 1); this.life = rnd(2, 6);
    this.g.fx.explosion(this.pos, 1.15, this.vel); this.g.audio.boom(this.pos, 1); for (const i of [0, 1]) if (!this.wings[i].lost && Math.random() < .65) this.shedWing(i); this.g.onKill(this, by);
  }
  dive(dt) { // vurulmuş uçak alevler içinde düşer
    if (this.gone) return; // oyuncunun uçağı yok olduktan sonra da listede kalır
    this.dying += dt; const g = this.g;
    this.vel.y -= 26 * dt; this.pos.addScaledVector(this.vel, dt);
    this.q.multiply(qi.setFromAxisAngle(Z, this.spin * dt)); t1.copy(this.vel).normalize();
    qi.setFromUnitVectors(this.fwd, t1); this.q.premultiply(t2q.identity().slerp(qi, Math.min(1, dt * 1.5))); this.axes();
    g.fx.emit(this.pos, t1.copy(this.vel).multiplyScalar(.5), .5, [16, 5, 1.2], 1, 4, 2, 1, 2); g.fx.emit(this.pos, t1.multiplyScalar(.5), 5, [.035, .033, .03], .8, 3, 15, 0, 1);
    if (this.dying > this.life || this.pos.y < groundHeight(this.pos.x, this.pos.z) + 3) { g.fx.explosion(this.pos, 1.5, t1.multiplyScalar(.2)); const low = this.pos.y < groundHeight(this.pos.x, this.pos.z) + 60; g.audio.boom(this.pos, low ? 1.9 : 1.2, low ? 'yer' : 'hava'); this.gone = true; }
  }
  point(local) { return t4.set(...local).applyQuaternion(this.q).add(this.pos); }
  // lead: düşman topu, burnu hedefe yakınken önleme noktasına doğrultulur; isabeti spread belirler
  shoot(dt, spread = .0025, lead = null) {
    this.gunT -= dt; if (!this.T.gun || this.over || this.gunT > 0) return;
    this.gunT = this.team ? .06 : .034; this.heat += this.team ? .012 : .0135; if (this.heat >= 1) this.over = true;
    const p = this.point(this.obj.userData.gun).clone(), s = spread * BULLET;
    const v = t2.copy(lead ?? this.fwd).multiplyScalar(BULLET).add(this.vel).add(t3.set(rnd(-s, s), rnd(-s, s), rnd(-s, s))).clone();
    this.g.bullets.push({ p, v, t: 1.9, team: this.team, dmg: this.T.gun, by: this });
    this.g.fx.emit(p, this.vel, .06, [30, 20, 9], 1, 1.2, .5, 1); this.shotAt = this.g.time;
  }
  fireMissile(target) {
    if (this.missiles <= 0 || !target) return false;
    this.missiles--; this.podSide = -(this.podSide ?? 1); const o = this.obj.userData.pod;
    this.g.launch(this.point([o[0] * this.podSide, o[1] - .5, o[2]]), this.vel, this.fwd, target, this, this.T.mis); return true;
  }
  flare() {
    if (this.flares <= 0 || this.flareT > 0) return false;
    this.flares--; this.flareT = .9; this.flaring = 6; this.flareAt = this.g.time; this.g.audio.flare(this === this.g.player);
    for (const m of this.g.missiles) if (m.target === this && m.pos.distanceTo(this.pos) < 2600 && Math.random() < (this.team ? .55 : .65)) m.decoy = this.pos.clone().add(t1.copy(this.vel).multiplyScalar(.15)), m.target = null;
    return true;
  }
  ai(dt) {
    const g = this.g, L = g.lv, foes = g.targets(1 - this.team);
    this.think -= dt; this.misT -= dt; this.breakT -= dt;
    if (this.think <= 0 || !this.target?.alive) {
      this.think = rnd(2, 5); this.jink = rnd(-1, 1);
      let best = null, bs = 1e9;
      for (const f of foes) { let s = f.pos.distanceTo(this.pos) * (f === g.player ? .75 : 1); if (f.kind === 'sam') s *= this.T.prop ? .6 : 3; for (const o of g.planes) if (o !== this && o.team === this.team && o.target === f) s += 1400; if (s < bs) bs = s, best = f; }
      this.target = best;
    }
    const tgt = this.target, dir = t2.copy(this.fwd); let fire = false; this.throttle = .75; this.ab = false;
    if (this.leave) { // görevi biten KIZILELMA yükselip uzaklaşır
      if ((this.leave -= dt) <= 0) { this.gone = true; this.alive = false; return; }
      this.ab = true; t2.copy(g.player.fwd).multiplyScalar(-1).setY(.25).normalize(); this.steer(t2); return;
    }
    let locking = false;
    if (this.engineOut && (this.outT -= dt) <= 0) { this.abandon(this.last); return; } // motorsuz pilot atlar
    const threat = g.missiles.find(m => m.target === this && m.pos.distanceTo(this.pos) < 1900);
    if (threat && Math.random() < dt * (this.team ? .9 * L.skill : 1.2)) this.flare();
    if (threat || (this.breakT > 0 && !this.T.prop)) { // kırma dönüşü
      const from = threat ? t3.copy(threat.pos).sub(this.pos).normalize() : this.fwd;
      dir.crossVectors(from, UP).multiplyScalar(this.jink > 0 ? 1 : -1).addScaledVector(UP, this.jink * .5).normalize(); this.ab = true;
    } else if (tgt) {
      const d = tgt.pos.distanceTo(this.pos), tof = clamp(d / BULLET, 0, 2);
      const aim = t3.copy(tgt.pos).addScaledVector(tgt.vel, tof).addScaledVector(this.vel, -tof);
      dir.copy(aim).sub(this.pos).normalize();
      const closing = this.fwd.dot(dir);
      if (d < 190 + this.speed * .4 && closing > 0 && tgt.kind === 'plane' && tgt.vel.dot(this.fwd) < this.speed * .85) { dir.addScaledVector(this.right, this.jink > 0 ? .9 : -.9).addScaledVector(UP, .35).normalize(); }
      else if (closing > Math.cos(this.team ? .07 : .05) && d < (this.team ? 1500 : 1300)) { fire = true; (this.lead ??= V()).copy(dir); }
      if (tgt.kind === 'plane') { this.ab = d > 2600; this.setSpeed(Math.max(tgt.speed + (d - 500) * .15, this.T.vs * 2.2)); }
      const range = this.T.prop ? 3500 : 5500;
      const shot = d > 700 && d < range * (.6 + .4 * (tgt.T?.stealth ?? 1)) && closing > .94 && this.missiles > 0;
      locking = shot && tgt === g.player && this.misT < LOCK_T;
      if (this.misT <= 0 && shot && (tgt !== g.player || this.lockT >= LOCK_T) && (this.team === 0 || !g.missiles.some(m => m.target === tgt && m.by.team === 1 && g.time - m.born < 3))) {
        if (this.fireMissile(tgt)) this.misT = (this.team ? L.mis : 13) * rnd(.8, 1.4);
      }
    } else if (this.team === 0 && this !== g.player) { // kol uçuşu
      const p = t3.copy(g.player.pos).addScaledVector(g.player.right, this.slot * 90).addScaledVector(g.player.fwd, -60), d = p.distanceTo(this.pos);
      dir.copy(p).addScaledVector(g.player.fwd, 500).sub(this.pos).normalize(); this.setSpeed(Math.max(g.player.speed + (d - 60) * .12 * Math.sign(t1.copy(p).sub(this.pos).dot(this.fwd)), this.T.vs * 1.6));
    }
    track(this, locking, dt);
    // Çarpışmadan kaçınma ve araziyi önden yoklama
    for (const o of g.planes) if (o !== this && o.alive) { const d = t3.copy(this.pos).sub(o.pos), l = d.length(); if (l < 110) dir.addScaledVector(d, 1.6 / Math.max(l, 1)); }
    let clear = 1e9; for (const s of [1.2, 2.6, 4.2, 6, 8]) { const x = this.pos.x + this.vel.x * s, z = this.pos.z + this.vel.z * s; clear = Math.min(clear, this.pos.y + this.vel.y * s * .8 - groundHeight(x, z)); }
    // Yavaşlayan uçak dönüşü gevşetip hız toplar, yoksa stall olur
    if (this.speed < this.T.vs * 1.7) { this.ab = true; dir.lerp(t3.copy(this.vel).divideScalar(Math.max(this.speed, 1)), sst(1.7, 1.15, this.speed / this.T.vs) * .8); dir.y = Math.min(dir.y, .05); }
    if (clear < 420) { dir.y = Math.max(dir.y, .1) + sst(420, 80, clear) * 2.5; fire = false; }
    if (this.pos.y > 6500) dir.y = Math.min(dir.y, -.2);
    this.steer(dir.normalize(), .9);
    if (fire && this.T.gun) { this.burst = (this.burst ?? 0) + dt; if (this.burst % 2.2 < .8 + L.skill * .5) this.shoot(dt, this.team ? L.spread : .008, this.team ? this.lead : null); else this.gunT -= dt; }
  }
  update(dt) {
    if (!this.alive) { if (!this.gone) this.wreck ? this.drift(dt) : this.dive(dt); return; }
    if (this !== this.g.player) this.ai(dt);
    if (this.grounded) this.taxi(dt); else this.fly(dt);
    if (!this.alive) return;
    if (this === this.g.player && !this.grounded && this.flap > .5) { // yer etkisi: piste yakın hava yastığı alçalmayı yumuşatır
      const h = this.pos.y - groundHeight(this.pos.x, this.pos.z) - GEAR[this.type]; if (h < 14 && this.vel.y < -2.5 && inBase(baseLocal(this.pos))) this.vel.y += (-2.5 - this.vel.y) * (1 - Math.exp(-dt * 2.2 * (1 - h / 14)));
    }
    if (this === this.g.player && !this.grounded) { // flap ve iniş takımı: yavaşken ve alçakken açık
      const h = this.pos.y - groundHeight(this.pos.x, this.pos.z), V1 = this.T.vs, down = this.flap > .5 ? !(h > 35 && this.speed > V1 * 1.5) && h < 700 : h < 450 && this.speed < V1 * 2.2 && baseLocal(this.pos).dist < 6000;
      this.flap = clamp(this.flap + (down ? dt : -dt) / 2.5, 0, 1);
    }
    const gear = this.obj.userData.gear; if (gear) { gear.visible = this.flap > .02; gear.scale.y = Math.max(.05, this.flap); }
    this.heat = Math.max(0, this.heat - dt * .3); if (this.over && this.heat < .25) this.over = false;
    this.wounds(dt); this.flareT -= dt; const fx = this.g.fx;
    this.reF += dt; if (this.flares < this.T.flares && this.reF > 9) { this.flares++; this.reF = 0; }
    if (this.flaring > 0 && Math.random() < dt * 14) { this.flaring--; const s = this.flaring % 2 ? 1 : -1; t1.copy(this.vel).multiplyScalar(.7).addScaledVector(this.right, s * 28).addScaledVector(this.up, -26); fx.emit(this.pos, t1, 2.4, [50, 34, 20], 1, 2.6, 1.6, 1, .7); for (let i = 0; i < 4; i++) fx.emit(this.pos, t2.copy(t1).multiplyScalar(1 - i * .12), 3, [.6, .6, .6], .4, 1, 7, 0, .9); }
    const step = clamp(5 / this.speed, .012, .05); this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = step;
      if (this.hp < this.T.hp * .5) { const bad = this.hp < this.T.hp * .25; fx.emit(this.pos, t1.copy(this.vel).multiplyScalar(.4), 2.5, bad ? [.04, .04, .04] : [.3, .3, .3], bad ? .65 : .35, 1.2, 8, 0, 1); if (bad) fx.emit(this.pos, this.vel, .18, [14, 5, 1.4], .8, 1.6, .5, 1); }
      if (this.gload > 4.5 && !this.T.prop) for (const p of this.obj.userData.tips.slice(0, 1)) for (const s of [1, -1]) if (!this.wings[s > 0 ? 1 : 0].lost) fx.emit(this.point([p[0] * s, p[1], p[2]]), t1.set(0, 0, 0), .75, [.95, .95, .98], clamp((this.gload - 4.5) * .14, 0, .4), .28, 1, 0, 1);
    }
    spinProps(this.obj, dt * 47, this.engines);
    const me = this === this.g.player;
    if (this.g.cities.hit(this.pos)) this.crash();
    else if (!this.grounded && this.pos.y < groundHeight(this.pos.x, this.pos.z) + (me ? GEAR[this.type] : 2.5)) { if (this.canLand) this.touchDown(); else this.crash(); }
  }
}
const t2q = new THREE.Quaternion(), eul = new THREE.Euler();

export class Sam {
  constructor(g, pos) {
    this.g = g; this.kind = 'sam'; this.team = 1; this.obj = samMesh(); this.pos = this.obj.position.copy(pos); this.obj.rotation.y = rnd(0, 6); this.vel = V(); this.speed = 0;
    this.label = 'Hava savunma aracı'; this.pts = 150; this.hp = 45; this.maxHp = 45; this.r = 9; this.alive = true; this.cool = rnd(9, 16); g.scene.add(this.obj);
  }
  damage(d, by) { if (!this.alive) return; this.hp -= d; if (this.hp <= 0) { this.alive = false; this.g.fx.explosion(this.pos, 1.7); this.g.audio.boom(this.pos, 1.5, 'yer'); this.g.onKill(this, by); this.burn = 25; } }
  update(dt) {
    if (!this.alive) { this.burn -= dt; if (Math.random() < dt * 12) this.g.fx.emit(this.pos, t1.set(3, 11, 1), 6, [.03, .03, .03], .8, 4, 20, 0, .4); if (this.burn <= 0) this.gone = true; return; }
    this.cool -= dt; const p = this.g.player; if (!p.alive || this.g.ended) { this.locked = false; return; }
    const d = p.pos.distanceTo(this.pos); t1.copy(p.pos).sub(this.pos); const u = this.obj.userData.turret; u.rotation.y = Math.atan2(-t1.x, -t1.z) - this.obj.rotation.y;
    const shot = d < 5200 && p.pos.y - groundHeight(p.pos.x, p.pos.z) > 130 && t1.y / d > .02; track(this, shot && this.cool < LOCK_T, dt);
    if (this.cool <= 0 && shot && this.lockT >= LOCK_T) {
      this.cool = this.g.lv.mis * rnd(1, 1.5) * (this.weak ? 1.7 : 1); t2.copy(t1).normalize().addScaledVector(UP, .8).normalize();
      this.g.launch(t3.copy(this.pos).addScaledVector(UP, 6), t4.copy(t2).multiplyScalar(60), t2, p, this, 'air'); this.g.fx.dirt(this.pos, 3);
    }
  }
}

export class Game {
  constructor(o) { Object.assign(this, o); this.planes = []; this.sams = []; this.missiles = []; this.bullets = []; this.time = 0; this.shake = 0; this.hurt = 0; this.lv = LEVELS.normal; this.feed = []; this.incoming = []; this.debris = []; this.alarms = new Alarms(this.audio); }
  clear() {
    for (const a of [...this.planes, ...this.sams]) this.scene.remove(a.obj);
    for (const m of this.missiles) this.scene.remove(m.obj); for (const d of this.debris) this.scene.remove(d.obj);
    this.debris = []; this.strike = null; U.uClear.value.set(0, 0, 0, 0);
    this.planes = []; this.sams = []; this.missiles = []; this.bullets = []; this.feed = []; this.incoming = []; this.faultCool = 0; this.restored = false; this.enemyLock = false; this.terrain = null; this.alarms.reset();
  }
  start(type, level, mode = 'hava') {
    this.clear(); this.lv = LEVELS[level]; this.level = level; this.wave = 0; this.score = 0; this.kills = 0; this.over = false; this.ended = null; this.between = TYPES[type].prop ? 40 : 12; this.wing = { left: 0, cool: 0 }; this.budget = START_BUDGET; this.fired = 0; this.spent = 0; this.time = 0; this.hurt = 0; this.shake = 0; this.lock = 0; this.target = null;
    const p = basePoint(0, -1240, V()); p.y += GEAR[type]; const me = this.player = new Plane(this, type, 0, p, BASE.a); this.planes.push(me);
    me.grounded = true; me.speed = 0; me.vel.set(0, 0, 0); me.throttle = 0; me.flap = 1;
    if (mode === 'taarruz') { // havada, bölgeye yakın başlar; kol arkadaşı yoktur
      me.grounded = false; me.flown = true; me.flap = 0; me.tough = 2; me.pos.y = 1300; this.strike = new Strike(this); const c = this.strike.center; me.pos.set(c.x + 1900, c.y + this.strike.alt, c.z + 900); me.pos.y = Math.min(me.pos.y, 1600);
      me.q.setFromAxisAngle(Y, Math.atan2(me.pos.x - c.x, me.pos.z - c.z)); me.axes(); me.speed = me.T.vmax * .55; me.vel.copy(me.fwd).multiplyScalar(me.speed); me.throttle = .5; return;
    }
    const mates = type === 'kaan' ? ['f16', 'f35'] : TYPES[type].prop || type === 'kizilelma' ? ['kaan', 'f16'] : ['kaan', type === 'f16' ? 'f35' : 'f16'];
    mates.forEach((t, i) => { const m = new Plane(this, t, 0, V(p.x + (i ? -160 : 160), p.y + 650, p.z + 500), BASE.a); m.slot = i ? -1 : 1; m.toughen(1.6); this.planes.push(m); });
    this.say('Pist senin. Düşman filosu yaklaşıyor.');
  }
  // Görev uçak düşmeden biter: oyuncuya yönelen her tehdit ve uyarı o anda kesilir
  finish(reason) {
    this.ended = reason; this.over = true; this.incoming = []; this.enemyLock = false; this.terrain = null; this.alarms.reset();
    for (const m of this.missiles) if (m.target === this.player) m.target = null; this.bullets = this.bullets.filter(b => b.team === 0);
  }
  // KAAN'ın sadık kanat adamları: iki KIZILELMA bir süre yanında savaşır; çağrı sürerken G onları hedefine yollar
  callWing() {
    const p = this.player, W = this.wing; if (p.type !== 'kaan') { this.say('KIZILELMA çağrısı yalnızca KAAN\'da var'); return; } if (p.grounded) { this.say('Önce havalan'); return; }
    const mine = this.planes.filter(q => q.loyal && q.alive && !q.leave);
    if (W.left > 0 && mine.length) { if (this.target) { for (const q of mine) { q.target = this.target; q.think = 14; } this.say(`KIZILELMA: hedefine saldırıyor`, 'good'); this.audio.blip(700); } return; }
    if (W.cool > 0) { this.say(`KIZILELMA ${Math.ceil(W.cool)} sn sonra hazır`); return; }
    for (const s of [-1, 1]) {
      const at = V().copy(p.pos).addScaledVector(p.fwd, -260).addScaledVector(p.right, s * 95); at.y = Math.max(at.y + 45, groundHeight(at.x, at.z) + 260); const q = new Plane(this, 'kizilelma', 0, at, Math.atan2(-p.fwd.x, -p.fwd.z));
      q.loyal = true; q.slot = s * 1.8; q.speed = Math.max(p.speed + 45, 230); q.vel.copy(q.fwd).multiplyScalar(q.speed); q.misT = rnd(1, 3); q.target = this.target; q.think = 6; q.toughen(1.5); this.planes.push(q);
    }
    W.left = 75; this.say('İki KIZILELMA kolda. G: hedefime saldır', 'good'); this.audio.blip(620); this.audio.launch(false, p.pos);
  }
  wingTick(dt) {
    const W = this.wing, mine = this.planes.filter(q => q.loyal && q.alive); W.cool = Math.max(0, W.cool - dt); if (W.left <= 0) return;
    if ((W.left -= dt) <= 0 || !mine.length) { W.left = 0; W.cool = 60; if (mine.length) this.say('KIZILELMA üsse dönüyor'); for (const q of mine) q.leave = 9; }
  }
  say(text, kind = '') { this.feed.push({ text, kind, t: 5 }); if (this.feed.length > 5) this.feed.shift(); }
  // Ağır isabet bir sistemi geçici olarak devre dışı bırakır; aynı anda en fazla bir arıza olur
  breakSystem(d) {
    const p = this.player; if (p.fault || this.faultCool > 0 || Math.random() > d / 40) return;
    const k = Object.keys(FAULTS); p.fault = k[Math.floor(Math.random() * k.length)]; p.faultT = rnd(9, 13); this.say(`${FAULTS[p.fault]} arızalı`, 'bad');
  }
  repairSystem() { const p = this.player; if (!p.fault) return; this.say(`${FAULTS[p.fault]} yeniden aktif`, 'good'); p.fault = null; this.faultCool = 8; this.restored = true; }
  get faultName() { return FAULTS[this.player.fault]; }
  warnings(dt) {
    const p = this.player, now = this.missiles.filter(m => m.target === p), lost = this.incoming.filter(m => !now.includes(m));
    const missed = !now.length && lost.length > 0 && !lost.some(m => m.hit); this.incoming = now;
    this.enemyLock = [...this.planes, ...this.sams].some(o => o.alive && o.locked);
    if (p.fault) { if ((p.faultT -= dt) <= 0) this.repairSystem(); } else this.faultCool -= dt;
    // Uçuş yolu yere kaç saniye sonra değiyor (yoksa null)
    const calm = p.grounded || p.flap > .3 && baseLocal(p.pos).dist < 6000; // kalkış ve inişte yer uyarısı susar
    this.terrain = calm ? null : [.6, 1.2, 2, 3, 4, 5].find(s => p.pos.y + p.vel.y * s < groundHeight(p.pos.x + p.vel.x * s, p.pos.z + p.vel.z * s) + 40) ?? null;
    this.alarms.update(dt, {
      incoming: now.length > 0, missed, locked: this.enemyLock, terrain: this.terrain !== null, imminent: this.terrain !== null && this.terrain <= 3,
      agl: calm ? 1e4 : p.pos.y - groundHeight(p.pos.x, p.pos.z), sink: p.vel.y < -3, g: p.gload / p.T.g, stall: p.stalled, fault: !!p.fault || p.engines.some(e => e.hp <= 0) || p.wings.some(w => w.lost), restored: this.restored,
    });
    this.restored = false;
  }
  targets(team) { const a = this.planes.filter(p => p.team === team && p.alive); if (team === 1) for (const s of this.sams) if (s.alive) a.push(s); return a; }
  spawnWave() {
    this.wave++; const n = Math.min(2 + Math.ceil(this.wave * .8), 8), p = this.player, slow = p.T.prop;
    const base = Math.atan2(p.fwd.x, p.fwd.z), R = slow ? 3800 : 6200;
    for (let i = 0; i < n; i++) {
      const r = Math.random(), type = slow && i < n * .6 ? 'tb2' : r < .2 ? 'tb2' : r < .62 || this.wave < 2 ? 'f16' : r < .86 ? 'f35' : 'kaan';
      const a = base + (i - (n - 1) / 2) * .22 + rnd(-.05, .05), x = p.pos.x + Math.sin(a) * R, z = p.pos.z + Math.cos(a) * R;
      const y = Math.max(clamp(p.pos.y + rnd(-300, 500), 900, 4500), groundHeight(x, z) + 600);
      const e = new Plane(this, type, 1, V(x, y, z), Math.atan2(x - p.pos.x, z - p.pos.z)); e.toughen(.62 + .3 * this.lv.skill); e.misT = rnd(7, 14); this.planes.push(e);
    }
    let sams = this.wave < 2 && !slow ? 0 : Math.min(1 + Math.floor(this.wave / 2), 4) - this.sams.filter(s => s.alive).length;
    for (let k = 0; k < 60 && sams > 0; k++) {
      const a = base + rnd(-1.1, 1.1), d = rnd(2600, 5200), x = p.pos.x + Math.sin(a) * d, z = p.pos.z + Math.cos(a) * d, h = rawHeight(x, z);
      if (h < 10 || baseLocal({ x, z }).dist < 3000 || Math.abs(rawHeight(x + 24, z) - h) > 2.5 || Math.abs(rawHeight(x, z + 24) - h) > 2.5 || this.cities.hit(V(x, h + 1, z))) continue;
      this.sams.push(new Sam(this, V(x, h, z))); sams--;
    }
    this.say(`Dalga ${this.wave}: ${n} düşman uçağı${this.sams.some(s => s.alive) ? ' ve hava savunması' : ''}`, 'warn'); this.audio.blip(520);
  }
  launch(pos, vel, dir, target, by, kind) {
    const obj = missileMesh(kind); obj.position.copy(pos); this.scene.add(obj); const d = V().copy(dir).normalize();
    this.missiles.push({ obj, pos: obj.position, dir: d, speed: Math.max(vel.length(), 60), target, by, kind, life: 15, age: 0, born: this.time, tr: 0, loft: by.kind === 'sam' });
    this.audio.launch(by === this.player, pos); if (target === this.player) this.say('Füze geliyor!', 'bad');
  }
  onKill(o, by) {
    if (o === this.player) { this.over = true; this.incoming = []; this.alarms.reset(); this.say(o.crashed ? 'Yere çakıldın' : 'Vuruldun', 'bad'); return; }
    const nm = o.label ?? o.T.name;
    if (o.team === 0) { this.say(`Kol arkadaşın düştü: ${nm}`, 'bad'); return; }
    const mine = by === this.player || by?.loyal || (!by && o.last === this.player);
    if (mine) { const pts = (o.pts ?? { tb2: 80, f16: 100, f35: 140, kaan: 180 }[o.type]) * (1 + (this.wave - 1) * .1); this.score += Math.round(pts); this.kills++; const pay = o.pay ?? REWARD[o.kind === 'sam' ? 'sam' : o.type]; this.budget += pay; this.say(this.strike ? `${nm} imha edildi  +${Math.round(pts)}  +${money(pay)}` : `${nm} düşürüldü  +${Math.round(pts)}  +${money(pay)}`, 'good'); this.audio.blip(880); this.killT = 1; }
    else this.say(`${nm} saf dışı`);
  }
  cycle() {
    const c = this.targets(1).filter(t => t.pos.distanceTo(this.player.pos) < 12000).map(t => ({ t, a: Math.acos(clamp(t1.copy(t.pos).sub(this.player.pos).normalize().dot(this.player.fwd), -1, 1)) })).sort((a, b) => a.a - b.a);
    if (!c.length) return;
    // Açı sırası uçak döndükçe değişir; gezilenleri tutmak her hedefe sıra gelmesini sağlar
    if (this.target) this.seen.add(this.target); else this.seen = new Set();
    let o = c.find(x => !this.seen.has(x.t));
    if (!o) { this.seen = new Set([this.target]); o = c.find(x => x.t !== this.target) ?? c[0]; }
    this.target = o.t; this.lock = 0;
  }
  playerWeapons(dt, inp) {
    const p = this.player; if (!this.target?.alive) { this.target = null; this.lock = 0; if (this.targets(1).length) this.cycle(); }
    if (inp.cycle) this.cycle();
    const t = this.target, mam = p.T.mis === 'mam', range = mam ? 4200 : 6000; this.inCone = false;
    if (t) {
      const d = t1.copy(t.pos).sub(p.pos), l = d.length(); this.inCone = p.fault !== 'radar' && l < range && d.dot(p.fwd) / l > Math.cos(mam ? .62 : .4);
      this.lock = clamp(this.lock + (this.inCone ? dt / (.75 + .7 * (1 - (t.T?.stealth ?? 1))) : -dt * 1.5), 0, 1);
    }
    if (inp.gun) { if (p.T.gun) p.shoot(dt); else if (inp.gunEdge) this.say(`${p.T.name} topsuzdur, MAM kullan (F / sağ tık)`); } else p.gunT -= dt;
    if (inp.missile) { const price = COST[p.T.mis];
      if (p.grounded) this.say('Yerdeyken füze atılamaz'); else if (p.missiles <= 0) this.say('Füze bitti: ikmal için üsse in', 'warn'); else if (this.budget < price) this.say(`Bütçe yetmiyor: bir füze ${money(price)}`, 'warn');
      else if (this.lock >= 1 && t) { if (p.fireMissile(t)) { this.lock = 0; this.budget -= price; this.spent += price; this.fired++; this.say(`Füze ateşlendi  -${money(price)}`); } } else this.say(p.fault === 'radar' ? 'Radar arızalı: kilit alınamıyor' : t ? 'Kilit yok: hedefi çembere al' : 'Hedef yok'); }
    if (inp.flare && !p.flare() && p.flares <= 0) this.say('Fişek kalmadı');
    this.audio.lock(t && this.inCone ? this.lock >= 1 ? 'kilitli' : 'ariyor' : null);
  }
  update(dt, inp) {
    this.time += dt; this.shake = Math.max(0, this.shake - dt * 2.2); this.hurt = Math.max(0, this.hurt - dt * .7); this.killT = Math.max(0, (this.killT ?? 0) - dt);
    for (const f of this.feed) f.t -= dt; this.feed = this.feed.filter(f => f.t > 0);
    const p0 = this.player;
    if (this.player.alive && inp.wing) this.callWing(); this.wingTick(dt);
    if (this.strike) { if (p0.alive) this.strike.update(dt, inp); } else if (this.player.alive) {
      this.playerWeapons(dt, inp);
      if (!this.targets(1).some(t => t.kind === 'plane')) {
        if (!p0.grounded) this.between -= dt; if (this.between <= 0) { this.spawnWave(); this.between = 14; }
        else if (this.wave && !this.cleared) { this.cleared = true; const b = 100 * this.wave; this.score += b; this.say(`Dalga temizlendi  +${b}. Füze ikmali için üsse inebilirsin.`, 'good'); const p = this.player; p.hp = Math.min(p.T.hp, p.hp + p.T.hp * .5); p.flares = p.T.flares; this.repairSystem(); if (p.engines.some(e => e.hp <= 0)) this.restored = true; for (const e of p.engines) e.hp = 1; for (const w of p.wings) if (!w.lost) w.hp = 1; }
      } else this.cleared = false;
    }
    for (const a of this.planes) a.update(dt); for (const s of this.sams) s.update(dt);
    // Son atıştan bu yana geçen süre atış aralığını aşınca ateş kesilmiş sayılır
    this.audio.guns([...this.planes, ...this.sams].filter(o => o.alive && this.time - o.shotAt < (o === p0 ? .07 : .16)), p0);
    // Mermiler: adım boyunca doğru parçası - küre testi
    for (const b of this.bullets) {
      b.t -= dt; const s = t1.copy(b.v).multiplyScalar(dt), len2 = s.lengthSq();
      for (const list of [this.planes, this.sams]) for (const o of list) {
        if (o.team === b.team || !o.alive || b.t <= 0) continue;
        const rel = t2.copy(o.pos).sub(b.p).addScaledVector(o.vel, dt * .5), k = clamp(rel.dot(s) / len2, 0, 1);
        if (rel.addScaledVector(s, -k).lengthSq() < o.r * o.r) { b.t = 0; const hit = o.kind === 'plane' ? partAt(o, rel.negate(), t3.copy(b.v).sub(o.vel)) : null; this.fx.spark(hit ? o.point(hit.local) : t3.copy(o.pos), o.vel); if (b.by === this.player) { this.hitT = .12; this.audio.tick(); } o.damage(b.dmg, b.by, hit); }
      }
      b.p.add(s); if (b.t > 0 && b.p.y < 900 && b.p.y < groundHeight(b.p.x, b.p.z)) { b.t = 0; this.fx.dirt(b.p); }
    }
    this.hitT = Math.max(0, (this.hitT ?? 0) - dt); this.bullets = this.bullets.filter(b => b.t > 0);
    for (const m of this.missiles) this.moveMissile(m, dt);
    for (const d of this.debris) {
      d.t -= dt; d.vel.multiplyScalar(Math.exp(-dt * .45)); d.vel.y -= 9.81 * dt; d.pos.addScaledVector(d.vel, dt); d.obj.rotateX(d.ang.x * dt); d.obj.rotateY(d.ang.y * dt); d.obj.rotateZ(d.ang.z * dt);
      if (Math.random() < dt * 25) this.fx.emit(d.pos, t1.copy(d.vel).multiplyScalar(.2), 2.4, [.06, .06, .06], .55, .7, 5, 0, 1);
      if (d.pos.y < groundHeight(d.pos.x, d.pos.z)) { d.t = 0; this.fx.dirt(d.pos, 2); }
    }
    this.debris = this.debris.filter(d => d.t > 0 || (this.scene.remove(d.obj), false));
    this.missiles = this.missiles.filter(m => m.life > 0 || (this.scene.remove(m.obj), false));
    this.planes = this.planes.filter(p => !p.gone || p === this.player || (this.scene.remove(p.obj), false)); this.sams = this.sams.filter(s => !s.gone || (this.scene.remove(s.obj), false));
    if (this.player.gone) this.player.obj.visible = false;
    if (this.player.alive && !this.ended) this.warnings(dt);
  }
  moveMissile(m, dt) {
    if (m.laser) { this.strike.move(m, dt); return; }
    m.age += dt; m.life -= dt; const mam = m.kind === 'mam', top = (mam ? 420 : 880) * (m.by.team && m.target === this.player ? .8 : 1);
    if (m.age < .25) m.pos.y -= 7 * dt; else m.speed += (top - m.speed) * Math.min(1, dt * 1.3);
    const aim = m.target?.alive ? m.target.pos : m.decoy;
    if (aim && m.age > .2) {
      const d = t1.copy(aim).sub(m.pos), l = d.length(), tv = m.target ? m.target.vel : t4.set(0, 0, 0), tof = Math.min(l / m.speed, 3);
      d.addScaledVector(tv, tof * .92).normalize();
      const ang = Math.acos(clamp(d.dot(m.dir), -1, 1)); if (ang > 1.5 && m.age > 1.2) { m.target = null; m.decoy = null; }
      // Oyuncuya gelen füzelerin dönüşü sınırlıdır: sert kırma dönüşüyle atlatılabilir
      // SAM füzesi hedefin üstüne eğimli çıkar; hedef hattına oturana kadar çevik döner, yoksa yakındaki hedefin üstünden geçer
      if (m.loft && (ang < .04 || m.age > 1.5)) m.loft = false;
      const mt = (m.loft ? .75 + .35 * this.lv.skill : m.by.team ? this.lv.seek : 2.1) * dt; if (ang > 1e-4) m.dir.lerp(d, Math.min(1, mt / ang)).normalize();
      if (l < (m.target?.kind === 'sam' ? 10 : 11) + m.speed * dt * .6) { const o = m.target; m.life = 0; m.hit = !!o; this.boom(m); if (o) {
          // Yakınlık tapası biraz önce patlar: şarapnel, füzenin geçeceği noktaya en yakın parçayı bulur
          const rv = t2.copy(m.dir).multiplyScalar(m.speed).sub(o.vel).normalize(), at = t3.copy(m.pos).sub(o.pos); at.addScaledVector(rv, -at.dot(rv)); at.x += rnd(-4.5, 4.5); at.y += rnd(-1, 1); at.z += rnd(-4.5, 4.5);
          this.fx.explosion(o.pos, .5, o.vel); if (m.by.weak) { o.damage(24, m.by, partAt(o, at, rv, true)); return; } o.damage(m.by.team ? 115 : mam ? 125 : 165, m.by, o.kind === 'plane' ? partAt(o, at, rv, true) : null, true);
        } return; }
    }
    m.pos.addScaledVector(m.dir, m.speed * dt); m.obj.quaternion.setFromUnitVectors(t2.set(0, 0, -1), m.dir);
    if (m.age > .22) {
      const n = Math.max(1, Math.ceil(m.speed * dt / 5)), sp = m.speed * dt;
      for (let i = 0; i < n; i++) this.fx.emit(t1.copy(m.pos).addScaledVector(m.dir, -sp * i / n - 2), t2.copy(m.dir).multiplyScalar(-12), 3.4, [.72, .72, .74], .42, .7, 5.5, 0, 1.4, dt * i / n);
      this.fx.emit(t1.copy(m.pos).addScaledVector(m.dir, -2), t2.copy(m.dir).multiplyScalar(m.speed), .07, [34, 18, 7], 1, 1.5, .6, 1);
    }
    if (m.pos.y < groundHeight(m.pos.x, m.pos.z) || this.cities.hit(m.pos)) { m.life = 0; this.boom(m); } else if (m.life <= 0) this.boom(m, .4);
  }
  boom(m, s = .8) { this.fx.explosion(m.pos, s); this.audio.boom(m.pos, s, m.pos.y < groundHeight(m.pos.x, m.pos.z) + 25 ? 'yer' : 'fuze'); const d = m.pos.distanceTo(this.player.pos); if (d < 200) this.shake = Math.min(1.6, this.shake + (1 - d / 200)); }
}
