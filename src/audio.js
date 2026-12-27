import genel1 from './seseefektleri/genelalarm1yavas.MP3';
import genel2 from './seseefektleri/genelalarm2orta(1alarmdevami).MP3';
import genel3 from './seseefektleri/genealarm3(genelalarm2devami).MP3';
import kilit from './seseefektleri/kilit(fuzekitlendi).MP3';
import kilit2 from './seseefektleri/kilit2(karsitarafkitlendi).MP3';
import kilit3 from './seseefektleri/kilit3(fuzeyiatesledifuzegeliyor).MP3';
import gecti from './seseefektleri/fuzetehlikesigecti.MP3';
import aktif from './seseefektleri/sistemleraktif.MP3';
import irtifa from './seseefektleri/irtifa(ikaz).MP3';
import arazi from './seseefektleri/arazi(ikaz).MP3';
import yuksel from './seseefektleri/yukselyuksel.MP3';
import ates from './seseefektleri/shooting.MP3';
import atesSon from './seseefektleri/shootngend.MP3';

const FILES = { genel1, genel2, genel3, kilit, kilit2, kilit3, gecti, aktif, irtifa, arazi, yuksel, ates, atesSon };
// Kokpit uyarıları dosyadan, motor ve patlama dahil diğer bütün sesler çalışma anında üretilir.
export class Sound {
  constructor() { this.muted = false; this.cam = null; this.clips = {}; this.playing = new Set(); this.loops = {}; this.firing = new Map(); this.ducked = false; }
  unlock() {
    if (!this.c) {
      const c = this.c = new AudioContext(); this.out = c.createDynamicsCompressor(); this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .7;
      this.master.connect(this.out).connect(c.destination);
      const b = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // Dağlardan dönen uzun yankı
      const ir = c.createBuffer(2, c.sampleRate * 3.4, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); let y = 0; for (let i = 0; i < q.length; i++) { const k = i / q.length; y += (Math.random() * 2 - 1 - y) * (.5 - .42 * k); q[i] = y * (1 - k) ** 2.4 * (i < 2600 ? i / 2600 : 1); } }
      this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .9; this.rev.connect(rg).connect(this.master);
      this.buildEngine(c, b);
      this.voiceBus = c.createGain(); this.voiceBus.gain.value = 1.5; this.voiceBus.connect(this.master);
      this.toneBus = c.createGain(); this.toneBus.gain.value = .6; this.toneBus.connect(this.master);
      this.clips.ariyor = this.makeBeep(720, .3); this.clips.kilitli = this.makeBeep(1250, .09);
      for (const [k, d] of Object.entries(FILES)) c.decodeAudioData(d.slice().buffer).then(b => { this.clips[k] = b; }, e => console.error(`Ses çözülemedi: ${k}`, e));
    }
    if (this.c.state !== 'running') this.c.resume();
  }
  get on() { return this.c?.state === 'running'; }
  pause(p) { if (this.c) p ? this.c.suspend() : this.c.resume(); }
  mute() { this.muted = !this.muted; if (this.c) this.master.gain.value = this.muted ? 0 : .7; return this.muted; }
  loopNoise(rate = 1) { const n = this.c.createBufferSource(); n.buffer = this.noise; n.loop = true; n.playbackRate.value = rate; n.start(0, Math.random() * 1.5); return n; }
  buildEngine(c) {
    const gain = v => { const g = c.createGain(); g.gain.value = v; return g; }, filt = (type, f, q = .7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }, osc = (type, f) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const E = this.E = { bus: gain(0), cabin: filt('lowpass', 18000), air: filt('lowpass', 400), airG: gain(0), whine: [osc('sawtooth', 500), osc('sawtooth', 760)], whineF: filt('bandpass', 1500, 2.5), whineG: gain(0), roarF: filt('lowpass', 210), roarG: gain(0), prop: [osc('sawtooth', 80), osc('square', 161)], propF: filt('lowpass', 650), propG: gain(0) };
    E.bus.connect(E.cabin).connect(this.master); this.loopNoise().connect(E.air).connect(E.airG).connect(E.bus); for (const o of E.whine) o.connect(E.whineF); E.whineF.connect(E.whineG).connect(E.bus);
    this.loopNoise(.55).connect(E.roarF).connect(E.roarG).connect(E.bus); const lfo = osc('sawtooth', 27), lg = gain(.22); lfo.connect(lg).connect(E.roarG.gain); this.roarL = lg; // art yakıcının çatırtısı
    for (const o of E.prop) o.connect(E.propF); E.propF.connect(E.propG).connect(E.bus);
    // Yakından geçen uçaklar için dört ses; yaklaşırken incelir, uzaklaşırken kalınlaşır
    this.fly = Array.from({ length: 4 }, () => { const v = { n: this.loopNoise(), f: filt('lowpass', 900), o: osc('sawtooth', 200), of: filt('bandpass', 900, 1.5), og: gain(.1), g: gain(0), p: c.createStereoPanner(), who: null, d: 0 }; v.n.connect(v.f).connect(v.g); v.o.connect(v.of).connect(v.og).connect(v.g); v.g.connect(v.p).connect(this.master); return v; });
  }
  engine(k, ab, prop, active, inside = false, speed = 0) {
    if (!this.on) return; const t = this.c.currentTime, E = this.E, to = (p, v, q = .15) => p.setTargetAtTime(v, t, q), jet = active && !prop;
    to(E.bus.gain, active || speed > 5 ? 1 : 0); to(E.cabin.frequency, inside ? 1500 : 18000, .1);
    to(E.airG.gain, Math.min(.16, speed / 2600) + (jet ? .06 + k * .13 : 0)); to(E.air.frequency, 260 + speed * 1.6 + (jet ? k * 700 : 0), .2);
    to(E.whineG.gain, jet ? .05 + k * .05 : 0); to(E.whineF.frequency, 900 + k * 1700, .5); E.whine.forEach((o, i) => to(o.frequency, (380 + k * 620) * (i ? 1.507 : 1), .5));
    to(E.roarG.gain, jet ? k * .28 + (ab ? .5 : 0) : 0, .12); to(this.roarL.gain, jet && ab ? .24 : jet ? k * .05 : 0); to(E.roarF.frequency, 130 + k * 130 + (ab ? 160 : 0), .2);
    to(E.propG.gain, active && prop ? .1 + k * .12 : 0); to(E.prop[0].frequency, 62 + k * 44, .3); to(E.prop[1].frequency, 124.6 + k * 88, .3); to(E.propF.frequency, 380 + k * 500, .3);
  }
  others(planes, me, dt) {
    if (!this.on || !this.cam) return; const t = this.c.currentTime, cp = this.cam.position, near = planes.filter(p => p !== me && !p.gone).map(p => ({ p, d: p.pos.distanceTo(cp) })).filter(x => x.d < 2600).sort((a, b) => a.d - b.d).slice(0, 4);
    for (const v of this.fly) if (v.who && !near.some(x => x.p === v.who)) { v.who = null; v.g.gain.setTargetAtTime(0, t, .15); }
    for (const x of near) {
      let v = this.fly.find(q => q.who === x.p); if (!v) { v = this.fly.find(q => !q.who); if (!v) continue; v.who = x.p; v.d = x.d; }
      const appr = dt > 0 ? Math.max(-240, Math.min(230, (v.d - x.d) / dt)) : 0; v.d = x.d; const dop = Math.max(.6, Math.min(2.2, 340 / (340 - appr))), prop = x.p.T.prop, pow = x.p.engineOut ? .25 : x.p.ab ? 1.25 : .8;
      v.g.gain.setTargetAtTime(Math.min(.85, (150 / (x.d + 70)) ** 1.35) * pow * (prop ? .55 : 1), t, .07); v.n.playbackRate.setTargetAtTime(dop, t, .1); v.f.frequency.setTargetAtTime((prop ? 260 : 700 + 2600 * Math.exp(-x.d / 500)) * dop, t, .1); v.o.frequency.setTargetAtTime((prop ? 84 : 430) * dop, t, .1); v.of.frequency.setTargetAtTime((prop ? 300 : 1300) * dop, t, .1); v.og.gain.setTargetAtTime(prop ? .7 : .09, t, .1); v.p.pan.setTargetAtTime(this.pan(x.p.pos), t, .08);
    }
  }
  pan(pos) { const e = this.cam?.matrixWorld.elements; if (!e || !pos) return 0; const x = pos.x - e[12], y = pos.y - e[13], z = pos.z - e[14], l = Math.hypot(x, y, z) || 1; return Math.max(-.85, Math.min(.85, (x * e[0] + y * e[1] + z * e[2]) / l)); }
  // Konumlu ses çıkışı: uzaklaştıkça doğrudan ses azalır, yankı payı artar
  place(pos, dry = 1) {
    const c = this.c, g = c.createGain(), p = c.createStereoPanner(), w = c.createGain(), d = pos && this.cam ? pos.distanceTo(this.cam.position) : 0; g.gain.value = dry; w.gain.value = .12 + .5 * (1 - Math.exp(-d / 1500)); p.pan.value = this.pan(pos); g.connect(p).connect(this.master); g.connect(w).connect(this.rev); return g;
  }
  layer(out, { at = 0, dur, f0, f1, vol, type = 'lowpass', q = .7, attack = .004, rate = 1 }) {
    if (vol < .004) return; const c = this.c, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + .02);
  }
  sub(out, at, f0, f1, dur, vol) { const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02); }
  vol(pos) { if (!pos || !this.cam) return 1; return Math.min(1, 260 / Math.max(260, pos.distanceTo(this.cam.position))); }
  burst(dur, freq, vol, to = freq * .2, q = .7, type = 'lowpass', delay = 0) {
    if (!this.on || vol < .008) return; const c = this.c, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur);
  }
  tone(f0, f1, dur, vol, type = 'sine') {
    if (!this.on) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(this.master); o.start(t); o.stop(t + dur);
  }
  // Ateş eden her uçak ve uçaksavar için tek döngü: ateş sürdükçe shooting döner, kesilince shootngend bir kez çalar.
  // list: o an ateş edenler; oyuncu her zaman, diğerlerinden en yakın üçü duyulur.
  // Çalmakta olan atıcı biraz daha yakın sayılır; sıra ya da menzil sınırında gidip gelen ses kesilip yeniden başlamaz.
  guns(list, me) {
    if (!this.on) return; const t = this.c.currentTime, far = o => o.pos.distanceTo(this.cam.position) * (this.firing.has(o) ? .7 : 1);
    const now = [...list.filter(o => o === me), ...list.filter(o => o !== me && far(o) < 2600).sort((a, b) => far(a) - far(b)).slice(0, 3)];
    for (const [o, v] of this.firing) if (!now.includes(o)) { this.firing.delete(o); v.loop.stop(); if (o.alive && !list.includes(o)) this.clip('atesSon', v.g); }
    for (const o of now) {
      let v = this.firing.get(o);
      if (!v) { const g = this.c.createGain(), p = this.c.createStereoPanner(), loop = this.repeat('ates', g); if (!loop) continue; g.connect(p).connect(this.master); g.gain.value = 0; v = { g, p, loop }; this.firing.set(o, v); }
      v.g.gain.setTargetAtTime(o === me ? .45 : .4 * this.vol(o.pos), t, .01); v.p.pan.setTargetAtTime(o === me ? 0 : this.pan(o.pos), t, .05);
    }
  }
  // Patlama. kind: 'hava' uçak, 'fuze' savaş başlığı, 'yer' yere çarpma. Ses 340 m/s ile gelir; uzaktan yalnızca derin gürleme kalır.
  boom(pos, s = 1, kind = 'hava') {
    if (!this.on) return; const now = this.c.currentTime; this.recent = (this.recent ?? []).filter(t => now - t < .35); if (this.recent.length > 7 && s < 1) return; this.recent.push(now);
    const d = pos && this.cam ? pos.distanceTo(this.cam.position) : 0, at = Math.min(d / 340, 7), ground = kind === 'yer', v = Math.min(1.5, Math.sqrt(s)) / (1 + (d / (ground ? 1500 : 1000)) ** 1.3), air = Math.exp(-d / 900), top = 260 + 7500 * Math.exp(-d / 800), out = this.place(pos);
    this.layer(out, { at, dur: .09 + .05 * s, f0: 7000, f1: 900, vol: 1.1 * v * air, type: 'highpass', attack: .001 }); // şok dalgasının çatlağı
    this.layer(out, { at, dur: 1.1 + .7 * s, f0: Math.min(top, 2600), f1: 55, vol: 1.25 * v });
    this.sub(out, at, ground ? 62 : 84, 23, .9 + .8 * s, 1.15 * v); if (ground) { this.sub(out, at + .16, 48, 20, 1.6 + s, .95 * v); this.layer(out, { at: at + .12, dur: 2.2 + s, f0: 420, f1: 40, vol: .9 * v, attack: .05 }); }
    this.layer(out, { at: at + .1, dur: 2.6 + 1.8 * s + d / 1600, f0: 260, f1: 38, vol: .62 * v, attack: .18, rate: .6 }); // uzayan gürleme
    if (kind === 'fuze') { this.layer(out, { at: at + .01, dur: .5, f0: 3300, f1: 1500, vol: .5 * v * air, type: 'bandpass', q: 7 }); this.layer(out, { at: at + .05, dur: .32, f0: 5200, f1: 700, vol: .55 * v * air, type: 'bandpass', q: 1.2 }); }
    if (d < 1100) for (let i = 0; i < 9 * Math.min(1.6, s); i++) this.layer(out, { at: at + .2 + Math.random() * 1.7, dur: .05 + Math.random() * .12, f0: 1200 + Math.random() * 3800, f1: 500, vol: .17 * v * air * Math.random(), type: 'bandpass', q: 3 }); // düşen parçalar
    if (d > 500) this.layer(out, { at: at + .7 + Math.random() * .5, dur: 2.8, f0: 190, f1: 45, vol: .34 * v, attack: .25, rate: .5 }); // ikinci yankı
  }
  launch(mine, pos) {
    if (!this.on) return; const d = pos && this.cam ? pos.distanceTo(this.cam.position) : 0, v = (mine ? 1 : .9) / (1 + (d / 500) ** 1.3), at = Math.min(d / 340, 5), out = this.place(pos);
    this.layer(out, { at, dur: .12, f0: 5000, f1: 700, vol: .7 * v, type: 'highpass', attack: .001 }); this.layer(out, { at: at + .03, dur: 1.7, f0: 3400, f1: 420, vol: .75 * v, type: 'bandpass', q: .8, attack: .05 }); this.layer(out, { at: at + .03, dur: 2.3, f0: 700, f1: 70, vol: .8 * v, attack: .06 });
  }
  flak(pos) { if (!this.on) return; const d = pos.distanceTo(this.cam.position), out = this.place(pos), v = .5 / (1 + d / 160); this.layer(out, { at: d / 340, dur: .28, f0: 1500, f1: 120, vol: v }); this.sub(out, d / 340, 130, 50, .22, v); }
  drop() { this.burst(.09, 900, .4, 200); this.tone(1500, 380, 2.6, .05); }
  touch() { this.burst(.35, 2600, .3, 700, 2, 'bandpass'); this.burst(.4, 300, .4, 60); }
  flare() { this.burst(.3, 3200, .22, 900, 1, 'bandpass'); }
  hit() { this.burst(.16, 700, .5, 90); }
  tick() { this.tone(1500, 1100, .04, .08, 'square'); }
  blip(f) { this.tone(f, f * 1.5, .16, .12, 'triangle'); }
  lock(state) { this.setLoop('kilit', state); }
  clip(name, bus) {
    const b = this.clips[name]; if (!b || !this.on) return null; const s = this.c.createBufferSource(); s.buffer = b; s.connect(bus);
    this.playing.add(s); s.onended = () => this.playing.delete(s); s.start(); return s;
  }
  // Konuşmanın süresini döndürür; dosya henüz çözülmediyse 0
  len(name) { return this.clips[name]?.duration ?? 0; }
  voice(name) { return this.clip(name, this.voiceBus)?.buffer.duration ?? 0; }
  // Oyundaki tek döngü yöntemi: dosyanın tamamı çalar, bitince aynı dosya baştan başlar
  repeat(name, bus) {
    const b = this.clips[name]; if (!b || !this.on) return null; const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = b; s.loop = true; s.connect(g).connect(bus); s.start();
    return { name, s, stop: () => { const t = this.c.currentTime; g.gain.setTargetAtTime(0, t, .006); s.stop(t + .04); } };
  }
  // Bir kanalda tek döngü tutar; aynı ad verildikçe dokunmaz, null susturur
  setLoop(slot, name) {
    const cur = this.loops[slot]; if (name === (cur?.name ?? null)) return; cur?.stop(); this.loops[slot] = name ? this.repeat(name, slot === 'kilit' ? this.master : this.toneBus) : null;
  }
  get loop() { return this.loops.alarm; }
  loopAlarm(name) { this.setLoop('alarm', name); }
  // Kendi hedefini ararken ve kilitlenince duyulan bip: bir kez üretilir, sonra dosya gibi döner
  makeBeep(f, len) { const sr = this.c.sampleRate, b = this.c.createBuffer(1, sr * len, sr), x = b.getChannelData(0), n = sr * .05; for (let i = 0; i < n; i++) x[i] = Math.sign(Math.sin(i / sr * f * 6.28318)) * .035 * Math.min(1, i / 60, (n - i) / 400); return b; }
  duck(on) { if (this.on && on !== this.ducked) { this.ducked = on; this.toneBus.gain.setTargetAtTime(on ? .22 : .6, this.c.currentTime, .03); } }
  stopAlarms() { this.loopAlarm(null); this.lock(null); for (const v of this.firing.values()) v.loop.stop(); this.firing.clear(); for (const s of this.playing) s.stop(); this.playing.clear(); this.duck(false); }
}
