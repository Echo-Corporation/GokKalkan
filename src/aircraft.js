import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { heat } from './units.js';

// Birim metre. Burun -Z, yukarı +Y, sağ kanat +X.
// Uçuş: vs 1 G'de stall hızı (m/s), g yapısal sınır, aPeak en çok kaldırma veren ve aMax izin verilen hücum açısı (rad),
// thrust art yakıcılı itki ivmesi (m/s²), bleed dönüşte enerji kaybı, pitch/roll en yüksek dönme hızı (rad/s),
// lag kumandaya tepki süresi (sn), post stall sonrası kumanda etkinliği (0-1),
// flip düşük hızda tam lövyeyle hücum açısı sınırını aşıp takla atma hızı (rad/s).
export const TYPES = {
  kaan: {
    name: 'KAAN', role: 'Hava üstünlük savaş uçağı', len: 21, span: 13.6, vmax: 500,
    vs: 76, g: 9, aPeak: .49, aMax: .7, thrust: 11.5, bleed: .22, pitch: 1.1, roll: 3.8, lag: .22, post: .5,
    hp: 130, missiles: 6, flares: 10, stealth: .45, gun: 11, mis: 'air', cam: 27, color: 0x737a80, color2: 0x646b71,
    stats: { Hız: 92, Çeviklik: 90, 'Enerji koruma': 84, Dayanıklılık: 90, Gizlilik: 85 },
  },
  f16: {
    name: 'F-16', role: 'Çok amaçlı hafif savaş uçağı', len: 15, span: 10, vmax: 470,
    vs: 80, g: 7.5, aPeak: .39, aMax: .43, thrust: 11, bleed: .18, pitch: .95, roll: 4.4, lag: .2, post: .12,
    hp: 100, missiles: 4, flares: 8, stealth: 1, gun: 10, mis: 'air', cam: 21, color: 0x8b9298, color2: 0x646c74,
    stats: { Hız: 86, Çeviklik: 66, 'Enerji koruma': 90, Dayanıklılık: 70, Gizlilik: 30 },
  },
  f35: {
    dusman: true, name: 'F-35', role: 'Gizli taarruz uçağı', len: 15.7, span: 10.7, vmax: 430,
    vs: 73, g: 9, aPeak: .54, aMax: .9, thrust: 10, bleed: .2, pitch: 1.25, roll: 3.5, lag: .22, post: .7, flip: 1,
    hp: 115, missiles: 4, flares: 10, stealth: .4, gun: 12, mis: 'air', cam: 22, color: 0x6b7074, color2: 0x5d6266,
    stats: { Hız: 78, Çeviklik: 96, 'Enerji koruma': 66, Dayanıklılık: 82, Gizlilik: 95 },
  },
  f4: {
    name: 'F-4 PHANTOM', role: 'Çift motorlu ağır savaş uçağı', len: 19.2, span: 11.7, vmax: 480,
    vs: 86, g: 6.8, aPeak: .37, aMax: .41, thrust: 10.8, bleed: .26, pitch: .85, roll: 3.2, lag: .27, post: .1,
    hp: 125, missiles: 6, flares: 8, stealth: 1.1, gun: 12, mis: 'air', cam: 25, color: 0x7f8579, color2: 0x5c6356,
    stats: { Hız: 87, Çeviklik: 48, 'Enerji koruma': 72, Dayanıklılık: 84, Gizlilik: 15 },
  },
  f22: {
    dusman: true, name: 'F-22 RAPTOR', role: 'Hava üstünlük savaş uçağı', len: 18.9, span: 13.6, vmax: 520,
    vs: 72, g: 9.5, aPeak: .53, aMax: .95, thrust: 12.8, bleed: .16, pitch: 1.35, roll: 4.2, lag: .19, post: .75, flip: 1,
    hp: 150, missiles: 8, flares: 12, stealth: .3, gun: 13, mis: 'air', cam: 26, color: 0x80868c, color2: 0x666c73,
    stats: { Hız: 98, Çeviklik: 98, 'Enerji koruma': 90, Dayanıklılık: 95, Gizlilik: 98 },
  },
  tb2: {
    name: 'BAYRAKTAR TB2', role: 'Silahlı insansız hava aracı', len: 6.5, span: 12, vmax: 170,
    vs: 38, g: 3, aPeak: .25, aMax: .26, thrust: 2.2, bleed: .3, pitch: .55, roll: 1.4, lag: .45, post: .08,
    hp: 85, missiles: 4, flares: 6, stealth: .5, gun: 9, mis: 'mam', cam: 13, prop: true, dijital: true, color: 0x969b9f, color2: 0x898e92,
    stats: { Hız: 30, Çeviklik: 28, 'Enerji koruma': 25, Dayanıklılık: 45, Gizlilik: 70 },
  },
  kizilelma: {
    name: 'KIZILELMA', role: 'İnsansız savaş uçağı', len: 14.7, span: 10, vmax: 380,
    vs: 68, g: 8.5, aPeak: .5, aMax: .62, thrust: 10, bleed: .2, pitch: 1.3, roll: 4.6, lag: .18, post: .4,
    hp: 95, missiles: 6, flares: 8, stealth: .35, gun: 0, mis: 'air', cam: 20, color: 0x5f666b, color2: 0x51575c, dijital: true,
    stats: { Hız: 70, Çeviklik: 94, 'Enerji koruma': 78, Dayanıklılık: 60, Gizlilik: 92 },
  },
  akinci: {
    name: 'AKINCI', role: 'Taarruzi insansız hava aracı', len: 12.2, span: 20, vmax: 190,
    vs: 42, g: 3, aPeak: .25, aMax: .27, thrust: 2.7, bleed: .3, pitch: .55, roll: 1.1, lag: .5, post: .08,
    hp: 140, missiles: 8, flares: 10, stealth: .7, gun: 11, mis: 'mam', cam: 23, color: 0x8d9397, color2: 0x7f858a, prop: true, dijital: true, bombs: 6,
    stats: { Hız: 34, Çeviklik: 24, 'Enerji koruma': 30, Dayanıklılık: 78, Gizlilik: 55 },
  },
};

// Tekerlekler yerdeyken uçak merkezinin pistten yüksekliği
export const GEAR = { f4: 2.25, f22: 2.15, kaan: 2.2, f16: 2.05, f35: 2, tb2: 1.1, kizilelma: 1.75, akinci: 1.85 };
// Hasar bölgeleri (metre): body [yarım genişlik, yarım yükseklik, z0, z1], wing [x0, x1, z0, z1, y] (iki yana simetrik),
// eng [x, y, yarım genişlik, z0, z1]; sıra jets ile aynıdır. cut kanadın koptuğu yer, stab bu z'nin gerisi kuyruktur.
export const PARTS = {
  kaan: { body: [2.3, .9, -10.4, 5.4], wing: [2.4, 6.8, -2.2, 5.6, .1], eng: [[.92, 0, .85, 5.4, 10], [-.92, 0, .85, 5.4, 10]], cut: 3.3, stab: 6.6 },
  f16: { body: [.9, 1, -7.2, 3.2], wing: [1.2, 4.8, -1, 3.5, .06], eng: [[0, .05, .85, 3.2, 7.2]], cut: 1.85, stab: 4.6 },
  f35: { body: [1.7, 1, -7.7, 3.2], wing: [1.8, 5.3, -1.6, 4.3, .1], eng: [[0, 0, .95, 3.2, 7.4]], cut: 2.5, stab: 4.75 },
  f4: { body: [1.35, .9, -9.4, 3], wing: [1.5, 5.85, -1.4, 5.6, -.35], eng: [[.62, -.25, .62, 3, 7.4], [-.62, -.25, .62, 3, 7.4]], cut: 2.75, stab: 7 },
  f22: { body: [2.2, .85, -9.4, 4.6], wing: [2.3, 6.8, -2, 5.2, .1], eng: [[.88, 0, .85, 4.6, 9], [-.88, 0, .85, 4.6, 9]], cut: 3.55, stab: 6.3 },
  tb2: { body: [.45, .5, -3.3, .9], wing: [.6, 5.95, -.5, .6, .4], eng: [[0, .08, .5, .9, 2.8]], cut: 2.2, stab: 1 },
  kizilelma: { body: [1.25, .85, -7.2, 3.2], wing: [1.35, 5, -.8, 4.5, 0], eng: [[0, .05, .8, 3.2, 7.1]], cut: 2.45, stab: 9 },
  akinci: { body: [.7, .75, -6.2, 5.9], wing: [.9, 10, -.7, .9, .5], eng: [[2.6, .4, .5, -2.6, 1.6], [-2.6, .4, .5, -2.6, 1.6]], cut: 4.2, stab: 1.8 },
};

// ---------- Geometri araçları ----------
function finish(pos, idx) {
  // İşaretli hacim negatifse yüzler içe bakıyordur; sarımı çevir
  let v = 0; const P = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let i = 0; i < idx.length; i += 3) {
    const a = P(idx[i]), b = P(idx[i + 1]), c = P(idx[i + 2]);
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (v < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
function skin(rings, caps = true) {
  const pos = [], idx = [], n = rings[0].length;
  for (const r of rings) for (const p of r) pos.push(...p);
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < n; j++) {
    const a = k * n + j, b = k * n + (j + 1) % n, c = a + n, d = b + n; idx.push(a, b, c, b, d, c);
  }
  if (caps) for (const [k, f] of [[0, 1], [rings.length - 1, 0]]) {
    const c = pos.length / 3, m = [0, 0, 0]; for (const p of rings[k]) for (let i = 0; i < 3; i++) m[i] += p[i] / n; pos.push(...m);
    for (let j = 0; j < n; j++) { const a = k * n + j, b = k * n + (j + 1) % n; f ? idx.push(c, b, a) : idx.push(c, a, b); }
  }
  return finish(pos, idx);
}
// Kesitler: [z, x, y, yarım genişlik, üst, alt, üst üs, alt üs] — aralar Catmull-Rom ile doldurulur
function loft(keys, seg = 36, sub = 5, caps = true) {
  const K = keys.map(k => [k[0], k[1], k[2], k[3], k[4], k[5], k[6] ?? 2, k[7] ?? k[6] ?? 2]), rings = [];
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < K.length - 1; i++) for (let s = 0; s < sub + (i === K.length - 2 ? 1 : 0); s++) {
    const t = s / sub, A = K[Math.max(0, i - 1)], B = K[i], C = K[i + 1], D = K[Math.min(K.length - 1, i + 2)];
    const v = B.map((_, j) => j === 0 ? B[0] + (C[0] - B[0]) * t : cr(A[j], B[j], C[j], D[j], t));
    const ring = [];
    for (let j = 0; j < seg; j++) {
      const a = j / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n = Math.max(1, q >= 0 ? v[6] : v[7]), h = Math.max(.004, q >= 0 ? v[4] : v[5]);
      ring.push([v[1] + Math.max(.004, v[3]) * Math.sign(c) * Math.abs(c) ** (2 / n), v[2] + h * Math.sign(q) * Math.abs(q) ** (2 / n), v[0]]);
    }
    rings.push(ring);
  }
  return skin(rings, caps);
}
// Kanat/kuyruk: [x, y, hücum kenarı z, veter, kalınlık oranı]; n: kalınlık yönü
function surf(secs, n = [0, 1, 0]) {
  const xs = [0, .02, .07, .18, .36, .55, .78, 1], rings = secs.map(([x, y, z, c, t]) => {
    const half = u => u >= 1 ? .0015 : 5 * t * (.2969 * Math.sqrt(u) - .126 * u - .3516 * u * u + .2843 * u ** 3 - .1036 * u ** 4) + .001;
    const up = xs.map(u => [x + n[0] * c * half(u), y + n[1] * c * half(u), z + u * c]);
    const lo = xs.slice(1).map(u => [x - n[0] * c * half(u), y - n[1] * c * half(u), z + u * c]);
    return [...up.reverse(), ...lo];
  });
  return skin(rings);
}
const mirror = g => {
  const m = g.clone(), p = m.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, -p.getX(i));
  const a = m.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]];
  return m;
};
const both = g => [g, mirror(g)];
const lathe = (pts, x, y, z, seg = 28) => {
  const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); g.rotateX(Math.PI / 2); g.translate(x, y, z); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g;
};
const nozzle = (r, len, x, y, z) => lathe([[r * .98, 0], [r, len * .3], [r * .9, len * .7], [r * .74, len], [r * .68, len], [r * .72, len * .5], [r * .5, len * .1], [0, len * .08]], x, y, z, 30);
const intake = (keys, depth = 1.4) => {
  // Dıştan dudağa, dudaktan içeri kıvrılan hava alığı ve karanlık iç yüzü
  const f = keys[0], inner = k => [f[0] + k, f[1], f[2], f[3] * .88, f[4] * .88, f[5] * .88, f[6], f[7] ?? f[6]];
  return { out: loft([inner(.02), ...keys], 28, 4, false), dark: loft([inner(-.012), inner(depth)], 28, 1) };
};
const tube = (r, z0, z1, x, y, nose = r * 3) => lathe([[0, z0 - nose], [r * .55, z0 - nose * .6], [r * .9, z0 - nose * .2], [r, z0], [r, z1], [r * .7, z1 + .04], [0, z1 + .04]], x, y, 0, 14);

function missileParts(x, y, z, s = 1, mam = false) {
  const L = mam ? .5 : 1.45, r = mam ? .08 : .085, out = [tube(r * s, z - L * s, z + L * s, x, y)];
  for (const [zz, c, w] of mam ? [[.18, .26, .2]] : [[-.95, .3, .2], [1.0, .42, .27]])
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, dx = Math.cos(a), dy = Math.sin(a);
      out.push(surf([[x + dx * r * s * .8, y + dy * r * s * .8, z + zz * s, c * s, .05], [x + dx * (r + w) * s, y + dy * (r + w) * s, z + (zz + .15) * s, c * s * .55, .05]], [-dy, dx, 0]));
    }
  return out;
}

const BUILD = {
  f16() {
    const paint = [
      loft([[-7.2, 0, -.08, .02, .02, .02], [-6.6, 0, -.05, .2, .2, .2], [-5.6, 0, 0, .42, .42, .4], [-4.4, 0, .04, .56, .55, .5], [-3, 0, .06, .66, .66, .55], [-1, 0, .06, .8, .72, .6, 2.2], [1.5, 0, .05, .92, .68, .72, 2.4], [4, 0, .05, .84, .66, .7, 2.2], [5.9, 0, .05, .62, .6, .6]]),
      loft([[-3.3, 0, .55, .1, .1, .3], [-2, 0, .6, .36, .34, .3], [0, 0, .55, .34, .3, .3], [3, 0, .5, .22, .22, .3]]),
      ...both(surf([[.55, .06, -4.1, 7.6, .012], [.95, .06, -2.6, 6.0, .02], [1.3, .06, -.75, 4.2, .032]])),
      ...both(surf([[.8, .06, -1.2, 4.75, .045], [1.3, .06, -.75, 4.2, .042], [4.65, .06, 2.05, 1.35, .04]])),
      ...both(surf([[.75, 0, 4.0, 2.7, .04], [2.95, -.22, 5.95, 1.0, .035]])),
      surf([[0, .5, 1.7, 4.6, .03], [0, 1.05, 3.0, 3.1, .045], [0, 3.55, 5.05, 1.45, .04]], [1, 0, 0]),
      loft([[2.9, 0, .72, .1, .14, .2], [4.5, 0, .76, .16, .18, .3], [6.35, 0, .78, .1, .16, .16]], 16, 3),
      ...both(surf([[.42, -.52, 4.1, 1.15, .04], [.72, -1.18, 4.65, .6, .04]], [1, .4, 0])),
    ];
    const ink = intake([[-2.75, 0, -.92, .62, .34, .34, 2.4], [-1.9, 0, -.9, .68, .42, .38, 2.4], [0, 0, -.72, .72, .5, .36, 2.2], [2.4, 0, -.45, .7, .4, .32]]);
    const dark = [ink.dark, ...both(tube(.05, 1.6, 4.7, 4.72, .06, .3))]; paint.push(ink.out);
    const wp = [...missileParts(4.82, .06, 2.9), ...missileParts(2.9, -.42, 1.7), ...missileParts(2.0, -.5, 1.3)];
    paint.push(...both(surf([[2.9, .0, 1.2, 1.7, .05], [2.9, -.34, 1.3, 1.4, .06]], [1, 0, 0])), ...both(surf([[2, .0, .7, 1.9, .05], [2, -.42, .8, 1.6, .06]], [1, 0, 0])));
    return {
      paint, dark, white: wp.flatMap(both), metal: [nozzle(.6, 1.35, 0, .05, 5.85)],
      glass: [loft([[-5.15, 0, .3, .1, .1, .2], [-4.5, 0, .42, .33, .36, .3], [-3.5, 0, .52, .42, .52, .3], [-2.5, 0, .6, .38, .4, .3], [-1.75, 0, .64, .22, .2, .3]], 28, 6)],
      jets: [[0, .05, 7.0, .43]], tips: [[4.75, .06, 2.3], [0, 3.55, 6.4]], gun: [-.75, .35, -2.6], pod: [2.9, -.5, 1.7], radome: -5.5,
      decals: [['wing', 3.1, 2.4, 1.15], ['fin', 0, 2.55, 5.25, 1.15]],
    };
  },
  f35() {
    const paint = [
      loft([[-7.7, 0, -.1, .02, .02, .02], [-7.0, 0, -.08, .3, .18, .2, 1.6], [-5.9, 0, -.02, .66, .4, .42, 1.55], [-4.6, 0, .03, 1.0, .6, .62, 1.6], [-3.2, 0, .05, 1.3, .72, .8, 1.8], [-1, 0, .05, 1.75, .82, .95, 2.4], [2, 0, .02, 1.8, .78, .95, 2.7], [4.4, 0, .03, 1.4, .72, .82, 2.5], [6.1, 0, .03, .82, .66, .68, 2.1]]),
      loft([[-3.2, 0, .5, .3, .3, .3], [-1.6, 0, .66, .52, .44, .4], [1, 0, .6, .5, .34, .4], [4, 0, .45, .3, .2, .3]]),
      ...both(surf([[1.5, .1, -1.9, 6.6, .045], [2.2, .1, -1.35, 5.75, .05], [5.3, .1, 1.05, 1.85, .045]])),
      ...both(surf([[1.2, 0, 4.2, 3.2, .04], [1.6, 0, 4.25, 3.35, .045], [3.45, 0, 6.15, 1.35, .04]])),
      ...both(surf([[1.32, .35, 2.5, 3.5, .045], [2.25, 3.0, 4.55, 1.5, .04]], [.94, -.33, 0])),
      ...both(loft([[2, 1.45, .1, .35, .3, .4], [4.6, 1.4, .05, .35, .25, .3], [6.6, 1.35, 0, .18, .1, .12]], 18, 4)),
    ];
    const ink = intake([[-3.75, 1.38, .02, .4, .52, .55, 2.6], [-2.8, 1.42, .02, .48, .62, .68, 2.6], [-1, 1.4, 0, .6, .72, .8, 2.6], [1, 1.3, 0, .55, .7, .75, 2.4]]);
    paint.push(...both(ink.out));
    return {
      paint, dark: [...both(ink.dark), loft([[-6.75, 0, -.3, .1, .05, .12, 1.4], [-6.3, 0, -.42, .16, .1, .14, 1.4], [-5.8, 0, -.4, .1, .05, .1, 1.4]], 12, 2)],
      white: [], metal: [nozzle(.72, 1.35, 0, .03, 6.0)],
      glass: [loft([[-5.8, 0, .28, .12, .08, .2], [-5.0, 0, .42, .4, .4, .3], [-4.0, 0, .54, .5, .6, .3], [-3.0, 0, .62, .46, .5, .3], [-2.3, 0, .7, .3, .3, .3]], 28, 6)],
      jets: [[0, .03, 7.2, .5]], tips: [[5.3, .1, 1.3], [2.25, 3, 5.9]], gun: [-.95, .55, -2.4], pod: [.8, -.95, 0], radome: -6.2,
      decals: [['wing', 3.7, 1.9, 1.25], ['fin', 1.85, 1.9, 4.75, 1.05]],
    };
  },
  kaan() {
    const paint = [
      loft([[-10.4, 0, -.12, .02, .02, .02], [-9.6, 0, -.1, .32, .2, .2, 1.5], [-8.2, 0, -.04, .72, .42, .42, 1.45], [-6.6, 0, .02, 1.05, .6, .6, 1.5], [-5, 0, .05, 1.35, .74, .74, 1.7], [-3, 0, .05, 2.0, .84, .9, 2.4], [0, 0, .04, 2.45, .86, .95, 3], [4, 0, .03, 2.4, .8, .88, 3], [7, 0, .02, 2.0, .62, .66, 3], [8.6, 0, .02, 1.75, .5, .52, 3]]),
      loft([[-5, 0, .55, .3, .3, .3], [-3.2, 0, .74, .52, .46, .4], [0, 0, .68, .55, .36, .4], [4, 0, .55, .4, .2, .3]]),
      ...both(surf([[2.1, .12, -3.0, 9.2, .035], [2.9, .12, -2.1, 8.0, .042], [6.8, .05, 2.35, 2.3, .04]])),
      ...both(surf([[2.0, 0, 6.0, 4.0, .035], [2.6, 0, 6.35, 3.8, .04], [4.75, -.03, 8.75, 1.5, .035]])),
      ...both(surf([[1.95, .4, 3.5, 4.4, .04], [3.15, 3.35, 6.1, 1.9, .035]], [.927, -.375, 0])),
      loft([[6.5, 0, 0, .5, .35, .35, 2.5], [9, 0, 0, .3, .16, .16, 2.5], [10.2, 0, 0, .1, .05, .05]], 16, 4),
    ];
    const ink = intake([[-5.0, 1.72, -.08, .5, .62, .62, 3.2], [-4, 1.76, -.08, .6, .72, .76, 3.2], [-2, 1.75, -.05, .75, .82, .86, 3], [1, 1.7, 0, .7, .8, .85, 3]]);
    paint.push(...both(ink.out));
    return {
      paint, dark: [...both(ink.dark), loft([[-8.6, 0, .36, .05, .05, .1], [-8.25, 0, .44, .13, .13, .1], [-7.9, 0, .46, .1, .1, .1]], 12, 3)],
      white: [], metal: both(nozzle(.62, 1.5, .92, .02, 8.4)),
      glass: [loft([[-7.9, 0, .32, .12, .08, .2], [-7.0, 0, .46, .42, .42, .3], [-5.8, 0, .58, .54, .66, .3], [-4.6, 0, .68, .48, .52, .3], [-3.7, 0, .78, .3, .32, .3]], 28, 6)],
      jets: [[.92, .02, 9.75, .44], [-.92, .02, 9.75, .44]], tips: [[6.8, .05, 2.7], [3.15, 3.35, 7.9]], gun: [1.3, .6, -4], pod: [1, -.95, 0], radome: -8.8,
      decals: [['wing', 4.6, 2.4, 1.5], ['fin', 2.55, 1.95, 6.3, 1.4]],
    };
  },
  // Uzun burun, arkalı önlü iki kişilik kabin, uçları yukarı kırık kanat, aşağı eğik yatay kuyruk
  f4() {
    const paint = [
      loft([[-9.4, 0, -.25, .02, .02, .02], [-8.7, 0, -.22, .3, .3, .3], [-7.4, 0, -.14, .62, .6, .56], [-5.4, 0, 0, .78, .78, .72], [-3, 0, .04, 1.2, .82, .82, 2.4], [0, 0, .04, 1.45, .8, .86, 2.7], [4, 0, .04, 1.32, .76, .8, 2.5], [6.2, 0, .16, .8, .62, .5, 2.2], [9.3, 0, .36, .2, .3, .16]]),
      loft([[-6.4, 0, .5, .15, .1, .2], [-4.4, 0, .72, .46, .34, .3], [-1, 0, .7, .5, .32, .3], [3, 0, .6, .4, .2, .3], [6, 0, .6, .2, .15, .2]]),
      ...both(surf([[1.2, -.45, -2.2, 7.6, .05], [4.25, -.4, 1.75, 3.6, .045], [5.85, .02, 3.95, 2, .04]])), ...both(surf([[.35, .32, 6.5, 2.9, .04], [2.7, -.5, 8.3, 1.3, .04]])),
      surf([[0, .55, 3, 5.9, .03], [0, 1.35, 5.3, 3.5, .045], [0, 3.15, 7.5, 1.5, .04]], [1, 0, 0]), ...both(surf([[3, -.42, 1.2, 2.6, .05], [3, -.85, 1.4, 2.2, .06]], [1, 0, 0])),
    ];
    const ink = intake([[-4.4, 1.12, 0, .36, .66, .62, 3], [-3.4, 1.16, 0, .44, .72, .72, 3], [-1.4, 1.1, 0, .5, .74, .78, 2.8], [1, .95, 0, .45, .7, .76, 2.4]]); paint.push(...both(ink.out));
    return { paint, dark: both(ink.dark), white: [...missileParts(3, -1, 2.4), ...missileParts(.75, -.98, .6)].flatMap(both), metal: both(nozzle(.52, 1.15, .62, -.25, 6.2)), glass: [loft([[-7.1, 0, .28, .1, .08, .2], [-6.4, 0, .42, .38, .42, .3], [-5.2, 0, .56, .44, .52, .3], [-4.2, 0, .6, .46, .5, .3], [-3.1, 0, .66, .4, .42, .3], [-2.2, 0, .74, .22, .2, .3]], 28, 6)], jets: [[.62, -.25, 7.3, .38], [-.62, -.25, 7.3, .38]], tips: [[5.85, .02, 4.8], [0, 3.15, 9]], gun: [0, -.75, -7.4], pod: [3, -1, 2.2], radome: -7.6, decals: [['wing', 3.4, 2.6, 1.3], ['fin', 0, 1.95, 7.35, 1.15]] };
  },
  // Kesişen kenarlı elmas kanat, büyük eğik dikey kuyruklar, düz egzozlar
  f22() {
    const paint = [
      loft([[-9.4, 0, -.1, .02, .02, .02], [-8.7, 0, -.08, .3, .18, .18, 1.5], [-7.4, 0, -.02, .7, .4, .4, 1.45], [-5.9, 0, .03, 1.02, .56, .56, 1.5], [-4.4, 0, .05, 1.35, .68, .68, 1.7], [-2.4, 0, .05, 2.05, .78, .86, 2.6], [1, 0, .04, 2.3, .78, .88, 3.2], [4.6, 0, .03, 2.15, .7, .74, 3.2], [7.2, 0, .02, 1.75, .48, .5, 3.2]]),
      loft([[-4.6, 0, .5, .3, .3, .3], [-2.9, 0, .68, .5, .42, .4], [0, 0, .62, .5, .32, .4], [4, 0, .5, .36, .18, .3]]),
      ...both(surf([[2, .1, -2.7, 8.7, .034], [2.8, .1, -1.9, 7.5, .04], [6.8, .06, 2.1, 1.9, .036]])), ...both(surf([[1.9, 0, 5.2, 4.1, .034], [2.6, 0, 5.5, 4, .04], [4.45, -.02, 7.4, 1.5, .034]])),
      ...both(surf([[2.05, .38, 2.4, 4.7, .042], [3.4, 3.15, 4.7, 2.2, .036]], [.9, -.43, 0])),
    ];
    const ink = intake([[-4.5, 1.6, -.1, .46, .56, .56, 4], [-3.6, 1.66, -.1, .56, .66, .7, 4], [-1.8, 1.65, -.06, .7, .74, .8, 3.4], [.8, 1.55, 0, .64, .72, .78, 3]]); paint.push(...both(ink.out));
    return { paint, dark: both(ink.dark), white: [], metal: both(loft([[6.9, .88, .02, .74, .42, .42, 7], [8, .88, .02, .7, .32, .32, 7], [8.7, .88, .02, .66, .2, .2, 7]], 28, 3)), glass: [loft([[-7.4, 0, .28, .1, .08, .2], [-6.6, 0, .42, .4, .4, .3], [-5.5, 0, .54, .5, .62, .3], [-4.4, 0, .62, .45, .5, .3], [-3.5, 0, .7, .28, .3, .3]], 28, 6)], jets: [[.88, .02, 8.6, .4], [-.88, .02, 8.6, .4]], tips: [[6.8, .06, 2.6], [3.4, 3.15, 6.6]], gun: [1.3, .55, -3.4], pod: [1, -.95, 0], radome: -7.9, decals: [['wing', 4.6, 2, 1.45], ['fin', 2.7, 1.75, 5.3, 1.3]] };
  },
  tb2() {
    const paint = [
      loft([[-3.35, 0, 0, .05, .05, .05], [-3.0, 0, .04, .27, .27, .2], [-2.3, 0, .1, .4, .42, .3, 2.2], [-1.4, 0, .1, .43, .4, .36, 2.3], [0, 0, .06, .42, .34, .38, 2.4], [1.4, 0, .06, .36, .34, .34], [2.3, 0, .08, .24, .26, .24]]),
      surf([[-5.95, .42, -.08, .5, .13], [-2.2, .4, -.42, .95, .14], [0, .4, -.5, 1.05, .15], [2.2, .4, -.42, .95, .14], [5.95, .42, -.08, .5, .13]]),
      ...both(tube(.075, -.3, 3.55, 1.45, .36, .3)),
      ...both(surf([[1.47, .34, 2.95, .68, .1], [.02, 1.42, 3.1, .55, .1]], [.6, .8, 0])),
      ...both(surf([[1.9, .38, -.3, .5, .08], [1.9, .12, -.22, .4, .08]], [1, 0, 0])), ...both(surf([[2.7, .38, -.28, .5, .08], [2.7, .12, -.2, .4, .08]], [1, 0, 0])),
    ];
    const cyl = (r, h, x, y, z, ax) => { const g = new THREE.CylinderGeometry(r, r, h, 14); if (ax === 'x') g.rotateZ(Math.PI / 2); g.translate(x, y, z); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; };
    const ball = new THREE.SphereGeometry(.21, 20, 14); ball.translate(0, -.5, -1.75); ball.deleteAttribute('uv'); ball.deleteAttribute('normal');
    return {
      paint, dark: [ball, cyl(.13, .16, 0, -.28, -1.75), ...both(cyl(.15, .1, .85, -.95, .75, 'x')), cyl(.12, .09, 0, -.92, -2.35, 'x'), loft([[2.25, 0, .08, .12, .12, .12], [2.6, 0, .08, .1, .1, .1], [2.75, 0, .08, .02, .02, .02]], 14, 2)],
      white: [...missileParts(1.9, .02, -.05, 1, true), ...missileParts(2.7, .02, -.02, 1, true)].flatMap(both),
      metal: [...both(cyl(.03, .75, .8, -.6, .75)), cyl(.03, .6, 0, -.62, -2.35)], glass: [],
      jets: [], props: [[0, .08, 2.62]], tips: [[5.95, .42, .15], [0, 1.42, 3.5]], gun: [0, -.3, -2], pod: [1.9, .02, 0], radome: -99,
      decals: [['wing', 4.2, .12, .55], ['fin', .75, .9, 3.35, .42]],
    };
  },
  // Burun kanatçıklı delta gövde, eğik çift kuyruk, kokpit yok
  kizilelma() {
    const paint = [
      loft([[-7.2, 0, -.06, .02, .02, .02], [-6.5, 0, -.02, .34, .24, .2, 1.55], [-5.2, 0, .05, .74, .56, .42, 1.55], [-3.4, 0, .08, 1.05, .76, .6, 1.8], [-1, 0, .06, 1.3, .8, .74, 2.3], [2, 0, .04, 1.3, .74, .74, 2.5], [4.6, 0, .04, 1, .66, .64, 2.3], [6.1, 0, .04, .66, .6, .58]]),
      loft([[-5.4, 0, .4, .12, .06, .2], [-4.3, 0, .55, .42, .32, .3], [-2.4, 0, .62, .46, .34, .3], [1, 0, .55, .3, .22, .3], [3.5, 0, .5, .12, .1, .2]], 24, 4),
      ...both(surf([[1, .02, -1.1, 6.4, .035], [1.7, .02, -.2, 5.3, .042], [5, .02, 3.3, 1.5, .04]])), ...both(surf([[.7, .3, -4.5, 1.7, .04], [2.25, .36, -3.4, .75, .04]])),
      ...both(surf([[.92, .42, 3.2, 3, .045], [1.75, 2.35, 5, 1.25, .04]], [.92, -.39, 0])), ...both(surf([[2.9, 0, 1.6, 1.8, .05], [2.9, -.3, 1.7, 1.5, .06]], [1, 0, 0])),
    ];
    const ink = intake([[-2.9, 1.1, -.2, .32, .42, .42, 2.6], [-2, 1.14, -.2, .4, .5, .5, 2.6], [-.4, 1.08, -.14, .46, .54, .56, 2.5], [1.4, .95, -.05, .4, .5, .54, 2.3]]); paint.push(...both(ink.out));
    const eye = new THREE.SphereGeometry(.2, 18, 12); eye.translate(0, -.34, -5.7); eye.deleteAttribute('uv'); eye.deleteAttribute('normal');
    return { paint, dark: [...both(ink.dark), eye], white: missileParts(2.9, -.42, 2.3).flatMap(both), metal: [nozzle(.62, 1.25, 0, .04, 5.95)], glass: [loft([[-6.35, 0, .06, .05, .06, .1], [-6, 0, .13, .2, .14, .1], [-5.6, 0, .28, .16, .1, .1]], 16, 3)], jets: [[0, .04, 7.05, .44]], tips: [[5, .02, 3.8], [1.75, 2.35, 6.2]], gun: [.8, -.2, -3.2], pod: [2.9, -.45, 2.2], radome: -6.1, decals: [['wing', 2.9, 2.7, 1], ['fin', 1.36, 1.42, 5, .85]] };
  },
  // Uzun açıklıklı kanat, iki turboprop, V kuyruk
  akinci() {
    const paint = [
      loft([[-6.2, 0, -.08, .05, .05, .05], [-5.7, 0, 0, .44, .42, .36], [-4.6, 0, .1, .7, .78, .5, 2.2], [-2.6, 0, .08, .7, .72, .6, 2.3], [1, 0, .05, .62, .56, .56], [4, 0, .12, .4, .4, .34], [5.9, 0, .22, .14, .14, .14]]),
      surf([[-10, .85, .05, .65, .12], [-3.2, .5, -.55, 1.5, .14], [0, .48, -.7, 1.7, .15], [3.2, .5, -.55, 1.5, .14], [10, .85, .05, .65, .12]]),
      ...both(loft([[-2.45, 2.6, .4, .16, .16, .16], [-1.95, 2.6, .4, .4, .42, .42], [0, 2.6, .36, .42, .42, .46], [1.7, 2.6, .4, .16, .2, .22]], 24, 4)), ...both(surf([[.18, .32, 4.1, 1.6, .09], [2.35, 2.45, 5.1, .8, .08]], [.7, -.71, 0])),
      ...[1.5, 4, 5.3].flatMap(x => both(surf([[x, .45, -.3, .7, .08], [x, .1, -.2, .6, .08]], [1, 0, 0]))),
    ];
    const ball = new THREE.SphereGeometry(.3, 20, 14); ball.translate(0, -.55, -4.3); ball.deleteAttribute('uv'); ball.deleteAttribute('normal');
    return { paint, dark: [ball, ...both(tube(.09, .8, 1.5, 2.95, .2, .2))], white: [...missileParts(4, -.02, 0, 1.25, true), ...missileParts(5.3, .02, 0, 1.25, true), ...missileParts(1.5, -.08, 0, 2, true)].flatMap(both), metal: [], glass: [loft([[-5.95, 0, .12, .05, .05, .1], [-5.6, 0, .24, .22, .14, .1], [-5.2, 0, .44, .14, .1, .1]], 16, 3)], jets: [], props: [[2.6, .4, -2.4], [-2.6, .4, -2.4]], blades: 3, blade: 1.35, tips: [[10, .85, .3], [2.35, 2.45, 5.8]], gun: [0, -.3, -4], pod: [4, -.05, 0], radome: -99, decals: [['wing', 6.6, .3, .75], ['fin', 1.45, 1.55, 5.1, .62]] };
  },
};

// ---------- İşaretler ----------
const canvasTex = draw => {
  const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
const disc = (x, cx, cy, r, f) => { x.fillStyle = f; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
const marks = {
  roundel: () => canvasTex(x => { disc(x, 128, 128, 124, '#c8102e'); disc(x, 128, 128, 84, '#f2f2f0'); disc(x, 128, 128, 44, '#c8102e'); }),
  flag: () => canvasTex(x => {
    // Bayrak 3:2; kare dokunun ortasında, dışı saydam
    x.fillStyle = '#c8102e'; x.fillRect(0, 43, 256, 170); disc(x, 96, 128, 43, '#fff'); disc(x, 107, 128, 34, '#c8102e');
    x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = Math.PI + i * Math.PI / 5, r = i % 2 ? 8.2 : 21.5; x.lineTo(158 + Math.cos(a) * r, 128 + Math.sin(a) * r); } x.fill();
  }),
  // Düşük görünürlüklü yıldız ve şerit
  abd: () => canvasTex(x => { const g = '#3a4046', w = '#a9afb4'; x.fillStyle = g; x.fillRect(4, 92, 248, 72); x.fillStyle = w; x.fillRect(12, 100, 232, 56); disc(x, 128, 128, 70, g); x.fillStyle = w; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 25 : 64; x.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } x.fill(); }),
  foe: () => canvasTex(x => { x.translate(128, 128); x.rotate(Math.PI / 4); x.fillStyle = '#16181b'; x.fillRect(-86, -86, 172, 172); x.fillStyle = '#d8572a'; x.fillRect(-52, -52, 104, 104); x.fillStyle = '#16181b'; x.fillRect(-18, -18, 36, 36); }),
};
const texCache = {}; const mark = k => texCache[k] ??= marks[k]();

function decalGeo(mesh, c, size, dir, flip) {
  // Işın gönderip yüzeye oturan çıkartma üretir
  const N = 8, pos = [], uv = [], idx = [], ray = new THREE.Raycaster(), d = new THREE.Vector3(...dir), ok = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const a = (i / N - .5) * size, b = (j / N - .5) * size;
    const o = Math.abs(d.y) > .5 ? new THREE.Vector3(c[0] + a, c[1] - d.y * 5, c[2] + b) : new THREE.Vector3(c[0] - d.x * 5, c[1] - b, c[2] + a);
    ray.set(o, d); const h = ray.intersectObject(mesh)[0];
    ok.push(!!h); const p = h ? h.point : o; pos.push(p.x - d.x * .015, p.y - d.y * .015, p.z); uv.push(flip ? 1 - i / N : i / N, 1 - j / N);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, q = [a, a + 1, a + N + 1, a + N + 2]; if (q.every(k => ok[k])) idx.push(q[0], q[2], q[1], q[1], q[2], q[3]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------- Malzemeler ----------
function paintMaterial(c1, c2, radome) {
  const m = new THREE.MeshPhysicalMaterial({ color: c1, roughness: .5, metalness: .12, specularIntensity: .6, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uC2 = { value: new THREE.Color(c2) }; sh.uniforms.uRad = { value: radome };
    sh.vertexShader = 'varying vec3 vO, vON;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position; vON = normal;');
    sh.fragmentShader = `varying vec3 vO, vON; uniform vec3 uC2; uniform float uRad;
      float hh(vec2 p){ return fract(sin(dot(p,vec2(41.7,289.3)))*43758.5); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
      float ln(float d, float w){ float a = fwidth(d); return (1.-smoothstep(w, w+a*1.2, abs(d)))*clamp(w*2.5/max(a,1e-4),0.,1.); }
    ` + sh.fragmentShader.replace('#include <color_fragment>', `
        vec2 q = abs(vON.y) > .55 ? vO.xz : vO.yz; vec2 aq = vec2(abs(q.x), q.y);
        float w = vn(q*.75)*.6 + vn(q*2.6+7.)*.4;
        vec3 col = mix(diffuseColor.rgb, uC2, smoothstep(.44,.56, w + (vON.y > .2 ? .12 : -.3)));
        float row = floor(aq.y/1.7);
        float pl = ln((fract(aq.y/1.7)-.5)*1.7, .011);
        pl = max(pl, ln((fract(aq.x/1.35+hh(vec2(row,2.))*.8)-.5)*1.35, .008)*.7);
        vec2 rv = fract(aq*vec2(7.,7.))-.5; float riv = (1.-smoothstep(.05,.09,length(rv)))*step(abs((fract(aq.y/1.7)-.5)*1.7),.1)*(1.-smoothstep(.1,.3,fwidth(aq.y*7.)));
        float streak = vn(vec2(q.x*9., q.y*.7));
        col *= .95 + .1*vn(q*5.); col *= 1. - .07*smoothstep(.55,.9,streak);
        col *= 1. - .3*pl - .12*riv;
        float rad = 1.-smoothstep(uRad-.02,uRad+.02,vO.z); col = mix(col, uC2*.62, rad*.75);
        diffuseColor.rgb = col; float pr = .56 + .1*streak + .1*pl;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pr;');
  };
  m.customProgramCacheKey = () => 'boya';
  return m;
}
const M = {
  dark: new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: .55, side: THREE.DoubleSide }),
  metal: new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: .36, metalness: .95, side: THREE.DoubleSide }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x2b2010, roughness: .06, metalness: .6, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.6 }),
  white: new THREE.MeshStandardMaterial({ color: 0xb8bbbd, roughness: .45, metalness: .15 }),
  sam: new THREE.MeshStandardMaterial({ color: 0x4a4b34, roughness: .85 }),
};
const crease = g => toCreasedNormals(g, .62);
const merge = list => crease(mergeGeometries(list.map(g => { const h = g.index ? g : g.clone(); if (!h.index) h.setIndex([...Array(h.attributes.position.count).keys()]); return h; })));

const cache = {};
export function aircraft(type, team) {
  const key = type + team;
  if (!cache[key]) {
    const T = TYPES[type], B = BUILD[type](), root = new THREE.Group(), foe = team !== 0;
    const mats = { paint: paintMaterial(T.color, T.color2, B.radome), dark: M.dark, metal: M.metal, glass: M.glass, white: M.white };
    let body;
    for (const k of ['paint', 'dark', 'metal', 'glass', 'white']) if (B[k].length) {
      const m = new THREE.Mesh(merge(B[k]), mats[k]); m.castShadow = true; root.add(m); if (k === 'paint') body = m;
    }
    const dm = k => new THREE.MeshStandardMaterial({ map: mark(k), transparent: true, alphaTest: .5, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
    const wing = dm(foe ? 'abd' : 'roundel'), fin = dm(foe ? 'abd' : 'flag');
    for (const d of B.decals) {
      if (d[0] === 'wing') for (const s of [1, -1]) for (const u of [-1, 1]) root.add(new THREE.Mesh(decalGeo(body, [s * d[1], .1, d[2]], d[3], [0, u, 0], false), wing));
      else for (const s of [1, -1]) root.add(new THREE.Mesh(decalGeo(body, [s * d[1], d[2], d[3]], d[4], [-s, 0, 0], s > 0), fin));
    }
    cache[key] = { root, B };
  }
  const { root, B } = cache[key], o = root.clone();
  o.userData = { jets: B.jets, tips: B.tips, gun: B.gun, pod: B.pod };
  if (type !== 'tb2') { // iniş takımı: burun ve iki ana dikme
    const w = new THREE.Group(), H = GEAR[type], P = PARTS[type], z1 = type === 'kaan' ? 2.2 : 1.6, x1 = Math.min(P.body[0] + .55, 2), leg = (x, z, r, t) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(.07, .09, H - r, 8), M.white); l.position.set(x * .92, -(H - r) / 2, z); l.rotation.z = x * .06;
      for (const s of t > 1 ? [-1, 1] : [0]) { const k = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .2, 18), M.dark); k.rotation.z = Math.PI / 2; k.position.set(x + s * .16, r - H, z); w.add(k); }
      const d = new THREE.Mesh(new THREE.BoxGeometry(.05, .55, .9), M.white); d.position.set(x * .92 + .16 * Math.sign(x || 1), -H * .52, z); w.add(l, d);
    };
    leg(0, P.body[2] * .55, .28, 2); leg(x1, z1, .38, 1); leg(-x1, z1, .38, 1); for (const m of w.children) m.castShadow = true; w.visible = false; o.add(w); o.userData.gear = w;
  }
  o.userData.props = (B.props ?? []).map(at => {
    const p = new THREE.Group(), n = B.blades ?? 2, k = (B.blade ?? .86) / .86; for (let i = 0; i < n; i++) { const g = surf([[.06, 0, -.05, .1, .2], [.45 * k, 0, -.07, .14 * k, .12], [.86 * k, 0, -.04, .07 * k, .1]], [0, 1, 0]); g.rotateX(.5); const m = new THREE.Mesh(crease(g), M.dark); m.rotation.z = i / n * Math.PI * 2; p.add(m); }
    if (B.blades) { const hub = new THREE.Mesh(new THREE.SphereGeometry(.2, 14, 10), M.dark); hub.scale.z = 1.6; p.add(hub); } p.position.set(...at); o.add(p); return p;
  });
  return o;
}

// Geometriyi kırık çizgisinden ikiye böler: uçakta kalan ve kopan parça
const splits = new Map();
function split(geo, P, side) {
  const key = geo.uuid + side; if (splits.has(key)) return splits.get(key);
  const g = geo.index ? geo.toNonIndexed() : geo, names = Object.keys(g.attributes), A = names.map(n => g.attributes[n]), pos = g.attributes.position;
  const out = [names.map(() => []), names.map(() => [])];
  const vert = i => A.map(a => Array.from(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize)));
  const pi = names.indexOf('position'), dist = v => { const [x, , z] = v[pi]; return x * side - P.cut - .16 * Math.sin(z * 5.3) - .08 * Math.sin(z * 13); };
  const push = (o, poly) => { for (let k = 1; k < poly.length - 1; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) v.forEach((c, n) => o[n].push(...c)); };
  for (let i = 0; i < pos.count; i += 3) {
    const t = [vert(i), vert(i + 1), vert(i + 2)], d = t.map(dist);
    const tail = (t[0][pi][2] + t[1][pi][2] + t[2][pi][2]) / 3 > P.stab, high = (t[0][pi][1] + t[1][pi][1] + t[2][pi][1]) / 3 > .8;
    if (tail || high || d.every(x => x <= 0)) { push(out[0], t); continue; }
    if (d.every(x => x > 0)) { push(out[1], t); continue; }
    const a = [], b = [];
    for (let k = 0; k < 3; k++) {
      const n = (k + 1) % 3; (d[k] > 0 ? b : a).push(t[k]);
      if (d[k] > 0 !== d[n] > 0) { const u = d[k] / (d[k] - d[n]), m = t[k].map((c, q) => c.map((x, w) => x + (t[n][q][w] - x) * u)); a.push(m); b.push(m); }
    }
    push(out[0], a); push(out[1], b);
  }
  const res = out.map(o => { if (!o[pi].length) return null; const r = new THREE.BufferGeometry(); names.forEach((n, k) => r.setAttribute(n, new THREE.Float32BufferAttribute(o[k], A[k].itemSize))); return r; });
  splits.set(key, res); return res;
}
// Kanadı uçaktan ayırır; kopan parçayı kendi ağırlık merkezi etrafında dönecek bir grup olarak verir
// Çakılmada gövdeyi burun, orta ve kuyruk olarak ayırır; her parça kendi enkaz grubudur
export function breakBody(obj, type) {
  const P = PARTS[type], a = P.body[2] * .28, b = Math.max(2, P.stab * .55), out = [0, 1, 2].map(() => new THREE.Group()), mid = [(P.body[2] + a) / 2, (a + b) / 2, b + 2.2];
  for (const m of obj.children) {
    if (!m.isMesh || !m.visible) continue; const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position, names = Object.keys(g.attributes), sets = [[], [], []];
    for (let i = 0; i < p.count; i += 3) { const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3 + Math.sin(p.getX(i) * 7 + p.getY(i) * 5) * .25; sets[z < a ? 0 : z < b ? 1 : 2].push(i, i + 1, i + 2); }
    sets.forEach((l, k) => { if (!l.length) return; const r = new THREE.BufferGeometry(); for (const n of names) { const A = g.attributes[n], s = A.itemSize, v = new Float32Array(l.length * s); l.forEach((q, w) => { for (let c = 0; c < s; c++) v[w * s + c] = A.array[q * s + c]; }); r.setAttribute(n, new THREE.BufferAttribute(v, s)); } const d = new THREE.Mesh(r, m.material); d.position.z = -mid[k]; d.castShadow = true; out[k].add(d); });
  }
  return out.map((g, k) => { g.userData.center = [0, 0, mid[k]]; return g; }).filter(g => g.children.length);
}
export function tearWing(obj, type, side) {
  const P = PARTS[type], [, x1, z0, z1, y] = P.wing, center = new THREE.Vector3(side * (P.cut + x1) / 2, y, (z0 + z1) / 2), piece = new THREE.Group();
  for (const m of obj.children) {
    if (!m.isMesh || !m.visible) continue; const [keep, cut] = split(m.geometry, P, side);
    if (cut) { const d = new THREE.Mesh(cut, m.material); d.castShadow = m.castShadow; d.position.copy(center).negate(); piece.add(d); }
    if (keep) m.geometry = keep; else m.visible = false;
  }
  piece.userData.center = center; return piece;
}

// Pervaneleri döndürür; durmuş motorun pervanesi döner halde kalmaz
export const spinProps = (o, a, live) => o.userData.props?.forEach((p, i) => { if (!live || live[i]?.hp > 0) p.rotation.z += a; });
// Termal kamera: egzoz ve yer hedefleri parlar
export function setThermal(on) { M.metal.emissive.setHex(0xffffff); M.metal.emissiveIntensity = on ? 2.5 : 0; M.sam.emissive.setHex(0xffffff); M.sam.emissiveIntensity = on ? 1.2 : 0; heat(on); }

let misCache = {};
export function missileMesh(kind) {
  misCache[kind] ??= merge(missileParts(0, 0, 0, 1.25, kind === 'mam'));
  const m = new THREE.Mesh(misCache[kind], M.white); return m;
}
export function samMesh() {
  const g = new THREE.Group(), box = (x, y, z, sx, sy, sz, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), M.sam); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  box(0, 1.5, 0, 3, 1.1, 9); box(0, 2.6, -3.5, 2.8, 1.8, 2);
  for (const z of [-3.2, -1.1, 1.2, 3.2]) for (const x of [-1.4, 1.4]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.65, .65, .5, 14), M.dark); w.rotation.z = Math.PI / 2; w.position.set(x, .65, z); g.add(w); }
  const t = new THREE.Group(); t.position.set(0, 2.4, 1.6); g.add(t);
  for (const x of [-.95, 0, .95]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, 5.6, 14), M.sam); m.rotation.x = -Math.PI / 2 + .9; m.position.set(x, 1.7, -1); m.castShadow = true; t.add(m); }
  g.userData.turret = t; return g;
}
