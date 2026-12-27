import * as THREE from 'three';
import { BASE, L } from './glsl.js';
import { aircraft, GEAR } from './aircraft.js';

// Üs ekseni: u pistin sağı, v kalkış yönü (metre). Pist, taksi yolu ve apron çizimi world.js'deki arazi gölgelendiricisindedir.
const C = Math.cos(BASE.a), S = Math.sin(BASE.a);
export function baseLocal(p) {
  let dx = p.x - BASE.x, dz = p.z - BASE.z; dx -= Math.round(dx / L) * L; dz -= Math.round(dz / L) * L;
  return { u: dx * C - dz * S, v: -dx * S - dz * C, dist: Math.hypot(dx, dz) };
}
export const basePoint = (u, v, out) => out.set(BASE.x + u * C - v * S, BASE.y, BASE.z - u * S - v * C);
export const inBase = ({ u, v }) => u > -480 && u < 640 && Math.abs(v) < 1780;
export const paved = ({ u, v }) => Math.abs(u) < 25 && Math.abs(v) < 1310 || Math.abs(u - 170) < 13 && Math.abs(v) < 1310
  || u > 170 && u < 482 && Math.abs(v) < 422 || u > 0 && u < 180 && [-1250, -400, 400, 1250].some(k => Math.abs(v - k) < 13);

export class Airport {
  constructor(scene, mask) {
    const g = this.g = new THREE.Group(); this.boxes = []; g.rotation.y = BASE.a; scene.add(g);
    const lists = new Map(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), E = new THREE.Euler();
    const mat = c => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: .75, metalness: .1, side: THREE.DoubleSide }); mask(m); return m; };
    const mats = { wall: mat(0xb9b6ab), steel: mat(0x7d868a), roof: mat(0x59656b), dark: mat(0x14181b), glass: mat(0x1d3440), red: mat(0xb5301f), white: mat(0xd9dad4), olive: mat(0x565a3f), orange: mat(0xd9691e) };
    const geos = {
      box: new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), cyl: new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, .5, 0),
      cone: new THREE.CylinderGeometry(1, .72, 1, 16).translate(0, .5, 0), arch: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2),
      disc: new THREE.CircleGeometry(1, 24, 0, Math.PI).rotateY(-Math.PI / 2), ball: new THREE.SphereGeometry(1, 18, 12),
    };
    const add = (geo, m, u, y, v, sx, sy, sz, ry = 0, rz = 0) => { const k = geo + m; if (!lists.has(k)) lists.set(k, { geo, m, a: [] }); lists.get(k).a.push(M.compose(P.set(u, y, -v), q.setFromEuler(E.set(0, ry, rz)), Sc.set(sx, sy, sz)).clone()); };
    const solid = (u, v, hx, hz, top) => this.boxes.push({ u, v, hx, hz, top });

    // Hangarlar: kemer çatı, arka duvar, karanlık iç ve sürgülü kapılar
    for (let i = 0; i < 4; i++) {
      const v = -370 + i * 78, u = 520; add('arch', 'steel', u, 0, v, 52, 17, 30); add('disc', 'dark', u - 20, 0, v, 1, 16.6, 29.4); add('disc', 'wall', u + 26, 0, v, 1, 17, 30);
      add('box', 'roof', u - 26.3, 0, v - 24, .6, 11, 9); add('box', 'roof', u - 26.3, 0, v + 24, .6, 11, 9); add('box', 'red', u - 26.5, 14.6, v, .5, 1.1, 14); solid(u, v, 26, 30, 18);
    }
    // Terminal ve kule
    add('box', 'wall', 540, 0, 180, 34, 9, 150); add('box', 'glass', 522.7, 1.5, 180, .8, 5.5, 142); add('box', 'roof', 536, 9, 180, 46, 1.2, 156); add('box', 'wall', 548, 10, 180, 16, 5, 60); add('box', 'glass', 539.8, 11, 180, .6, 3, 56); solid(538, 180, 22, 78, 16);
    add('box', 'wall', 505, 0, -40, 9, 32, 9); add('cone', 'white', 505, 32, -40, 8.4, 3, 8.4); add('cone', 'glass', 505, 35, -40, 9.6, 4.6, 9.6); add('cyl', 'roof', 505, 39.6, -40, 10.4, .9, 10.4); add('cyl', 'red', 505, 40.5, -40, .18, 10, .18); add('ball', 'white', 505, 42.6, -36, 1.7, 1.7, 1.7); solid(505, -40, 10, 10, 50);
    for (let i = 0; i < 4; i++) { add('cyl', 'white', 590, 0, -330 + i * 34, 12, 11, 12); add('cyl', 'roof', 590, 11, -330 + i * 34, 12.2, .5, 12.2); solid(590, -330 + i * 34, 12, 12, 12); }
    // Radar anteni
    add('box', 'olive', 595, 0, 40, 6, 9, 6); add('box', 'red', 595, 11, 40, 1.4, 5, 15, .5); solid(595, 40, 5, 8, 17);
    // Aydınlatma direkleri, rüzgâr tulumu, araçlar
    for (let i = 0; i < 6; i++) { const v = -400 + i * 160; add('cyl', 'steel', 484, 0, v, .28, 22, .28); add('box', 'white', 483, 21.4, v, 1.2, .7, 6); solid(484, v, 1, 1, 22); }
    for (const v of [-1150, 1150]) { add('cyl', 'white', -70, 0, v, .12, 8, .12); add('cone', 'orange', -70, 7.6, v, .75, 4.4, .75, .5, -1.45); }
    const truck = (u, v, r, m, len = 7) => { add('box', m, u, 1, v, 2.5, 2.3, len, r); add('box', 'white', u + Math.sin(r) * -(len / 2 + 1), .9, v + Math.cos(r) * (len / 2 + 1), 2.4, 1.9, 2, r); add('box', 'dark', u, .25, v, 2.2, .8, len + 2.6, r); };
    truck(300, -150, .3, 'olive'); truck(262, 60, 1.4, 'red', 8); truck(415, 240, 0, 'white', 9); truck(425, 265, .2, 'olive'); truck(330, 330, 2, 'steel', 6);
    // Pist boyunca küçük kenar lambaları ve yaklaşma direkleri
    for (let v = -1290; v <= 1290; v += 60) for (const s of [-1, 1]) add('cyl', 'orange', s * 25.5, 0, v, .16, .45, .16);
    for (let i = 1; i <= 6; i++) for (const s of [-1, 1]) add('box', 'orange', 0, .1, s * (1320 + i * 45), 14, .5, .5);

    for (const { geo, m, a } of lists.values()) {
      const im = new THREE.InstancedMesh(geos[geo], mats[m], a.length); a.forEach((x, i) => im.setMatrixAt(i, x)); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
    }
    // Aprondaki uçaklar
    [['f16', 250, -330], ['f16', 250, -300], ['f35', 250, -262], ['kaan', 258, -215], ['tb2', 250, 130], ['tb2', 250, 150], ['kizilelma', 250, 185], ['akinci', 256, 215]].forEach(([t, u, v]) => {
      const o = aircraft(t, 0); o.position.set(u, GEAR[t], -v); o.rotation.y = Math.PI / 2; if (o.userData.gear) o.userData.gear.visible = true; g.add(o); this.boxes.push({ u, v, hx: 9, hz: 6, top: 4.5 });
    });
  }
  update(cam) {
    this.g.position.set(BASE.x + Math.round((cam.x - BASE.x) / L) * L, BASE.y, BASE.z + Math.round((cam.z - BASE.z) / L) * L);
    this.g.visible = Math.hypot(this.g.position.x - cam.x, this.g.position.z - cam.z) < 15000;
  }
  hit(p, r = 2) {
    const h = p.y - BASE.y; if (h > 52) return false; const b = baseLocal(p); if (!inBase(b)) return false;
    return this.boxes.some(x => h < x.top && Math.abs(b.u - x.u) < x.hx + r && Math.abs(b.v - x.v) < x.hz + r);
  }
}
