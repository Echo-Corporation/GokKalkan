// Kokpit uyarıları: neyin ne zaman çalacağına burada karar verilir, sesi audio.js çalar.
// Aynı anda tek sesli uyarı ve tek alarm tonu duyulur; tonlar konuşma sırasında kısılır.
const GENEL_T = 7; // genel alarm 1 ve 2'nin süresi (sn); 3, sorun bitene kadar sürer
const G_ON = .93, G_OFF = .85, LOW = 200; // G, uçağın yapısal sınırına oranla

export class Alarms {
  constructor(audio) { this.audio = audio; this.reset(); }
  reset() {
    this.queue = []; this.voice = null; this.voiceT = 0; this.tone = null; this.genT = 0; this.idle = 0;
    this.lockT = 0; this.lockGap = 0; this.terrT = 0; this.low = false; this.gOn = false; this.gT = 0; this.audio.stopAlarms();
  }
  say(name, prio, ttl = 1.5) { if (!this.pending(name)) this.queue.push({ name, prio, ttl }); }
  pending(name) { return this.voice === name || this.queue.some(q => q.name === name); }

  // s: { incoming, missed, locked, terrain, imminent, agl, sink, g, stall, fault, restored }
  update(dt, s) {
    this.lockGap -= dt;
    // Kilit kısa süre kopup geri gelirse baştan başlamaz, kilit2 ile sürer
    if (s.locked) { if (this.lockGap <= 0) this.lockT = 0; this.lockT += dt; this.lockGap = 4; }
    if (s.missed) this.say('gecti', 3, 3);
    if (s.restored) this.say('aktif', 1, 6);

    // Engebeli arazide uyarı saniyede birkaç kez gidip gelir; kısa boşluklar aynı uyarı sayılır
    const was = this.terrT > 0; this.terrT = s.terrain ? .8 : this.terrT - dt; const terr = this.terrT > 0;
    if (terr && !was) this.say('arazi', 4);
    // say, çalan ya da sıradaki sesi yeniden istemez: tehlike sürdükçe dosya ancak bitince baştan çalar
    if (s.imminent && !this.pending('arazi')) this.say('yuksel', 5); else if (!s.imminent) this.queue = this.queue.filter(q => q.name !== 'yuksel');
    if (s.agl < LOW && s.sink && !this.low) { this.low = true; if (!terr) this.say('irtifa', 2); } else if (s.agl > LOW * 1.5) this.low = false;

    this.gOn = s.g > (this.gOn ? G_OFF : G_ON); this.gT = this.gOn ? this.gT + dt : 0;
    const general = terr || s.stall || this.gT > .8 || s.fault;
    if (general) this.idle = 0; else if ((this.idle += dt) > .6) this.genT = 0;
    const level = 'genel' + (this.genT < GENEL_T ? 1 : this.genT < GENEL_T * 2 ? 2 : 3);

    this.voiceT -= dt; if (this.voiceT <= 0) this.voice = null;
    for (const q of this.queue) q.ttl -= dt; this.queue = this.queue.filter(q => q.ttl > 0);
    if (!this.voice && this.queue.length) {
      const q = this.queue.reduce((a, b) => b.prio > a.prio ? b : a); this.queue.splice(this.queue.indexOf(q), 1);
      this.voice = q.name; this.voiceT = this.audio.voice(q.name) + .12;
    }
    this.audio.duck(!!this.voice);

    let want = s.incoming ? 'kilit3' : terr ? level : s.locked ? (this.lockT < this.audio.len('kilit') * 2 ? 'kilit' : 'kilit2') : general ? level : null;
    // Önce sesli asistan bir kez konuşur, alarm ardından başlar
    if (terr && want === level && this.pending('arazi')) want = null;
    if (want === level) this.genT += dt; // yalnızca duyulan süre sayılır; füze alarmı araya girerse sıra kaldığı yerden sürer
    this.tone = want; this.audio.loopAlarm(want);
  }
}
