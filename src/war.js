import * as THREE from 'three';
import { sites, sitePoint, local } from './airport.js';
import { Unit } from './units.js';
import { Sam } from './game.js';

const rnd = (a, b) => a + Math.random() * (b - a), V = () => new THREE.Vector3();
const pick = w => { let s = 0; for (const k in w) s += w[k]; let r = Math.random() * s; for (const k in w) if ((r -= w[k]) <= 0) return k; return Object.keys(w)[0]; };
// Takımların uçak listesi ve çıkma ağırlıkları
export const ROSTER = [{ kaan: 34, tb2: 20, akinci: 16, f16: 16, f4: 14 }, { f16: 48, f35: 34, f22: 18 }];
export const drawType = (team, early) => pick(team && early ? { f16: 75, f35: 22, f22: 3 } : ROSTER[team]);
const NAMES = ['Türk üssü', 'Amerikan üssü'];
const LAYOUT = {
  kara: [['komuta', -250, 0], ['depo', -250, -240], ['yakit', -250, 230], ['radar', -390, 110], ['ucaksavar', -120, -700], ['ucaksavar', -120, 700], ['ucaksavar', -420, -60], ['sam', -430, -560], ['sam', -430, 560]],
  gemi: [['komuta', 12, 30], ['radar', 21, 118], ['yakit', -21, -128], ['depo', 14, -128], ['ucaksavar', -22, 100], ['ucaksavar', -22, -60], ['ucaksavar', 22, 40], ['sam', -21, 126], ['sam', 20, -146]],
};
const HP = { komuta: 1100, depo: 650, yakit: 520, radar: 480 }; // üssün canını bu yapılar taşır

// Üs Savaşı: iki üs, savunmaları ve sürekli kalkan uçaklar. Canı biten üs kaybeder.
export class War {
  constructor(g) {
    this.g = g; this.t = 0; this.next = [6, 9]; this.warned = [0, 0];
    this.bases = sites.map((s, team) => {
      const parts = [], ship = s.ship; for (const [k, u, v] of LAYOUT[ship ? 'gemi' : 'kara']) {
        const at = sitePoint(s, u, v, V()); let o; if (k === 'sam') { o = new Sam(g, at, team); o.hp = o.maxHp = 110; } else { o = new Unit(g, k, at, team); if (HP[k]) { o.hp = o.maxHp = HP[k]; o.core = true; parts.push(o); } else o.hp = o.maxHp = 80; }
        o.obj.rotation.y = s.a + (ship ? 0 : rnd(-.4, .4)); if (ship) o.obj.scale.setScalar(.62); o.base = team; g.sams.push(o);
      }
      return { team, name: NAMES[team], parts, max: parts.reduce((a, o) => a + o.maxHp, 0), hp: 1 };
    });
    g.say('Amerikan üssünü yok et, kendi üssünü koru', 'warn');
  }
  count(team) { return this.g.planes.filter(p => p.team === team && p.alive && p !== this.g.player && !p.loyal).length; }
  spawn(team) {
    const g = this.g, s = sites[team], type = drawType(team, this.t < 50), at = sitePoint(s, rnd(-300, 300), 1500, V()); at.y = s.y + rnd(420, 800);
    const p = g.addPlane(type, team, at, s.a); p.role = p.T.prop || Math.random() < (team ? .42 : .36) ? 'taarruz' : 'av'; p.misT = rnd(4, 9); if (team === 0) p.slot = rnd(-3, 3);
  }
  update(dt) {
    const g = this.g; this.t += dt; const grow = Math.min(2, Math.floor(this.t / 120)), want = [3, Math.round(3 + g.lv.skill * 1.5) + grow];
    if (this.t > 10) for (const team of [0, 1]) if (this.count(team) < want[team] && (this.next[team] -= dt) <= 0) { this.spawn(team); this.next[team] = rnd(6, 11); }
    for (const b of this.bases) {
      b.hp = b.parts.reduce((a, o) => a + (o.alive ? Math.max(0, o.hp) : 0), 0) / b.max;
      const lv = b.hp < .25 ? 3 : b.hp < .5 ? 2 : b.hp < .75 ? 1 : 0; if (lv > this.warned[b.team]) { this.warned[b.team] = lv; g.say(`${b.name} canı %${Math.ceil(b.hp * 100)}`, b.team ? 'good' : 'bad'); }
      if (b.hp <= 0 && !this.over) {
        this.over = true; const win = b.team === 1; if (win) { g.score += 1500; g.audio.blip(880); } g.cities.airport.sink(b.team);
        const s = sites[b.team]; for (let i = 0; i < 7; i++) { const p = sitePoint(s, rnd(s.ship ? -20 : -350, s.ship ? 20 : -100), rnd(s.ship ? -130 : -300, s.ship ? 130 : 300), V()); p.y += 4; g.later(i * .45, () => { g.fx.explosion(p, 2.6); g.audio.boom(p, 2.4, 'yer'); g.plume(p, 1.4); }); }
        g.later(3.2, () => g.finish(win ? 'Zafer: Amerikan üssü yok edildi' : 'Türk üssü düştü'));
      }
    }
  }
  dist(team, p) { return local(sites[team], p).dist; }
}
