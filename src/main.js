import * as THREE from 'three';
import { U, PRESETS, bakeStatic, bakeTime, Terrain, Cities, makeTrees, groundHeight } from './world.js';
import { Pipeline, QUALITY } from './post.js';
import { TYPES, aircraft, spinProps, setThermal } from './aircraft.js';
import { fpv, sensor } from './digital.js';
import { FX } from './fx.js';
import { Game, COST, money } from './game.js';
import { Airport } from './airport.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';

const $ = s => document.querySelector(s);
const store = { get() { try { return JSON.parse(localStorage.getItem('gokkalkan') ?? '{}') ?? {}; } catch { return {}; } }, set(o) { try { localStorage.setItem('gokkalkan', JSON.stringify({ ...this.get(), ...o })); } catch { /* depolama kapalı olabilir */ } } };
const opt = { gorev: 'taarruz', type: 'kaan', time: 'gunduz', level: 'normal', quality: 'orta', best: 0, ...store.get() };
if (!TYPES[opt.type]) opt.type = 'kaan'; if (!PRESETS[opt.time]) opt.time = 'gunduz'; if (!QUALITY[opt.quality]) opt.quality = 'orta';

let renderer, scene, fxScene, cam, pipe, terrain, cities, trees, sun, fx, game, hud, menuPlane, mode = 'load';
const audio = new Sound(), held = new Set(), edge = new Set(), mouse = { gun: false }, aim = { yaw: 0, pitch: 0 };
const ZOOM = [[34, 1], [16, 2], [7.5, 4]];
let camMode = 0, stick = 0, thermal = false, zoom = 0, camUp = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), aimDir = new THREE.Vector3(0, 0, -1), aimQ = new THREE.Quaternion(), M4 = new THREE.Matrix4();

async function init() {
  hud = new Hud($('#hud'));
  renderer = new THREE.WebGLRenderer({ canvas: $('#game'), antialias: false, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = location.hash === '#test'; renderer.autoClear = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  if (!renderer.extensions.get('EXT_color_buffer_float') || !renderer.extensions.get('OES_texture_float_linear')) throw new Error('Ekran kartı kayan noktalı dokuları desteklemiyor.');
  scene = new THREE.Scene(); fxScene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, 1, 1.2, 62000); audio.cam = cam;
  sun = new THREE.DirectionalLight(); sun.castShadow = true; const s = sun.shadow.camera; s.left = s.bottom = -1700; s.right = s.top = 1700; s.near = 10; s.far = 9000; sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.2; scene.add(sun, sun.target);
  await tick('Arazi oluşturuluyor'); bakeStatic(renderer);
  await tick('Şehirler kuruluyor'); terrain = new Terrain(scene); cities = new Cities(scene); cities.airport = new Airport(scene, cities.mask);
  await tick('Işık ve gökyüzü hesaplanıyor'); pipe = new Pipeline(renderer); applyQuality(opt.quality); applyTime(opt.time);
  fx = new FX(fxScene, pipe.fx, U.uSky, scene);
  game = new Game({ scene, fx, audio, cities });
  await tick('Uçaklar hazırlanıyor'); for (const t in TYPES) { aircraft(t, 0); aircraft(t, 1); }
  menu(); buildMenu(); $('#load').hidden = true; mode = 'menu'; $('#menu').hidden = false;
  addEventListener('resize', resize); renderer.setAnimationLoop(frame);
}
const tick = m => { $('#load p').textContent = m; return new Promise(r => setTimeout(r, 30)); };
function resize() {
  const q = QUALITY[opt.quality]; renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * (q.pixel > 1 ? Math.max(1, q.pixel / Math.max(devicePixelRatio, 1)) : q.pixel)); renderer.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); pipe.resize(); hud.resize();
}
function applyQuality(k) {
  opt.quality = k; const q = QUALITY[k]; for (const n of ['mMarch', 'mResolve', 'mComp', 'mDown', 'mUp', 'mFinal']) pipe[n]?.dispose();
  pipe.q = q; renderer.setSize(innerWidth, innerHeight, false); pipe.setQuality(q);
  if (trees) { scene.remove(trees); trees.geometry.dispose(); trees.material.dispose(); } trees = makeTrees(scene, q.trees);
  sun.shadow.mapSize.set(q.shadow, q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; resize();
}
function applyTime(k) { opt.time = k; const P = PRESETS[k]; bakeTime(renderer, scene, k); sun.color.setRGB(...P.sunCol); sun.intensity = P.sunI; pipe.look.uExposure.value = P.exposure; pipe.fresh = true; }

// ---------- Menü ----------
function menu() { game.clear(); fx.tracers([]); game.player = null; mode = 'menu'; if (document.pointerLockElement) document.exitPointerLock(); showPlane(); hud.clear(); }
function showPlane() { if (menuPlane) scene.remove(menuPlane); menuPlane = aircraft(opt.type, 0); menuPlane.position.set(-1500, 1050, 4300); scene.add(menuPlane); }
function buildMenu() {
  const radios = (id, items, key, cb) => {
    const box = $(id); box.innerHTML = '';
    for (const [k, label] of items) { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'radio'; i.name = key; i.value = k; i.checked = opt[key] === k; i.onchange = () => { opt[key] = k; store.set({ [key]: k }); cb?.(k); }; const t = document.createElement('span'); t.textContent = label; l.append(i, t); box.append(l); }
  };
  const info = () => { const T = TYPES[opt.type]; $('#gorev').hidden = !T.prop; $('#pname').textContent = T.name; $('#prole').textContent = T.role; $('#stats').innerHTML = Object.entries(T.stats).map(([k, v]) => `<dt>${k}</dt><dd><i style="width:${v}%"></i></dd>`).join(''); $('#arms').textContent = T.gun ? `Top ve ${T.missiles} güdümlü füze (tanesi ${money(COST[T.mis])}), ${T.flares} fişek.` : `${T.missiles} MAM-L mühimmatı (tanesi ${money(COST[T.mis])}), ${T.flares} fişek. Topu yok, yavaş ve ağır döner.`; if (T.prop && opt.gorev === 'taarruz') $('#arms').textContent = `Bölgenin üstünde tur at, kamerayla işaretle, tepeden vur: bölge başına ${T.missiles * 2} MAM (tanesi ${money(COST.mam)})${T.bombs ? ` ve ${T.bombs} ağır bomba (${money(COST.bomba)})` : ''}. Uçaksavarlar karşılık verir.`; else if (opt.type === 'kaan') $('#arms').textContent += ' G ile iki KIZILELMA çağırır.'; else if (T.dijital) $('#arms').textContent += ' C: birinci şahıs dijital ekran.'; };
  radios('#modes', [['taarruz', 'SİHA taarruzu'], ['hava', 'Hava savaşı']], 'gorev', info);
  radios('#planes', Object.entries(TYPES).map(([k, t]) => [k, t.name]), 'type', () => { showPlane(); info(); });
  radios('#times', [['gunduz', 'Gündüz'], ['gunbatimi', 'Gün batımı'], ['gece', 'Gece']], 'time', applyTime);
  radios('#levels', [['kolay', 'Kolay'], ['normal', 'Normal'], ['zor', 'Zor']], 'level');
  radios('#quals', [['dusuk', 'Düşük'], ['orta', 'Orta'], ['yuksek', 'Yüksek']], 'quality', applyQuality);
  info(); $('#best').textContent = opt.best ? `En iyi puan ${opt.best}` : '';
}
function play() {
  audio.unlock(); if (menuPlane) { scene.remove(menuPlane); menuPlane = null; }
  held.clear(); edge.clear(); mouse.gun = false; fx.reset(); const strike = TYPES[opt.type].prop && opt.gorev === 'taarruz'; game.start(opt.type, opt.level, strike ? 'taarruz' : 'hava'); aim.yaw = -.12; aim.pitch = strike ? -.3 : 0; camMode = strike ? 1 : 0; stick = zoom = 0; heat(false); camUp.set(0, 1, 0); cam.position.copy(game.player.pos).add(v1.set(0, 8, 40)); deadT = 0;
  for (const s of ['#menu', '#dead', '#pause']) $(s).hidden = true; mode = 'play'; pipe.fresh = true; lockPointer();
}
function heat(on) { thermal = on; }
let glowing = false; // malzemelerin termal parlaması; yalnızca termal görüntü ekrandayken açıktır
function lockPointer() { try { $('#game').requestPointerLock?.()?.catch?.(() => { }); } catch { /* imleç kilidi yoksa fare hareketi yine çalışır */ } }
function pause() { if (mode !== 'play' || game.over) return; mode = 'pause'; held.clear(); mouse.gun = false; $('#pause').hidden = false; audio.pause(true); if (document.pointerLockElement) document.exitPointerLock(); $('#resume').focus(); }
function resume() { if (mode !== 'pause') return; mode = 'play'; $('#pause').hidden = true; audio.pause(false); lockPointer(); }
function toMenu() { audio.pause(false); $('#pause').hidden = $('#dead').hidden = true; $('#menu').hidden = false; menu(); buildMenu(); }
$('#go').onclick = play; $('#again').onclick = play; $('#resume').onclick = resume; $('#quit').onclick = $('#back').onclick = toMenu;

// ---------- Girdi ----------
addEventListener('keydown', e => {
  if (mode !== 'play') { if (mode === 'pause' && (e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) resume(); return; }
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return; held.add(e.code); edge.add(e.code);
  if (e.code === 'KeyP' || e.code === 'Escape') pause(); if (e.code === 'KeyC') camMode = 1 - camMode; if (e.code === 'KeyH' && game.player?.T.dijital) heat(!thermal); if (e.code === 'KeyZ') zoom = (zoom + 1) % ZOOM.length; if (e.code === 'KeyM') game.say(audio.mute() ? 'Ses kapalı' : 'Ses açık');
});
addEventListener('keyup', e => held.delete(e.code));
$('#game').addEventListener('mousedown', e => { if (mode !== 'play') return; if (!document.pointerLockElement) lockPointer(); if (e.button === 0) { mouse.gun = true; edge.add('gun'); } if (e.button === 2) edge.add(game.strike ? 'KeyB' : 'KeyF'); });
addEventListener('wheel', e => { if (mode === 'play' && game.strike) zoom = Math.max(0, Math.min(ZOOM.length - 1, zoom - Math.sign(e.deltaY))); }, { passive: true });
addEventListener('mouseup', e => { if (e.button === 0) mouse.gun = false; });
addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
addEventListener('mousemove', e => { if (mode !== 'play') return; if (game.strike && camMode === 1) { if (game.player.alive) game.strike.nudge(e.movementX, e.movementY, cam, innerHeight); return; } const s = .0016; aim.yaw -= e.movementX * s; aim.pitch = Math.max(-1.45, Math.min(1.45, aim.pitch - e.movementY * s)); });
let locked = false; document.addEventListener('pointerlockchange', () => { if (locked && !document.pointerLockElement) pause(); locked = !!document.pointerLockElement; });
addEventListener('blur', pause); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

const any = (...k) => k.some(c => held.has(c));
function control(dt) {
  const p = game.player, r = 1.15 * dt;
  if (game.strike) {
    const S = game.strike, k = 420 * dt; if (camMode === 1) { const dx = (any('ArrowRight') - any('ArrowLeft')) * k, dy = (any('ArrowDown') - any('ArrowUp')) * k; if (dx || dy) S.nudge(dx, dy, cam, innerHeight); }
    if (any('KeyA')) S.r = Math.max(500, S.r - 320 * dt); if (any('KeyD')) S.r = Math.min(2200, S.r + 320 * dt); if (any('KeyW')) S.alt = Math.min(1500, S.alt + 130 * dt); if (any('KeyS')) S.alt = Math.max(600, S.alt - 130 * dt);
    aimDir.set(-Math.sin(aim.yaw) * Math.cos(aim.pitch), Math.sin(aim.pitch), -Math.cos(aim.yaw) * Math.cos(aim.pitch)); stick = 0;
    if (p.alive) { p.snap = true; p.flipping = false; p.steer(S.orbitDir(p, orbit)); const far = p.pos.distanceTo(S.center) > S.r * 2.4; p.ab = far || p.speed < p.T.vs * 1.5; p.setSpeed(p.T.vmax * .55); }
    const e = c => edge.has(c), o = { missile: e('gun') || e('Space') || e('KeyF'), bomb: e('KeyB'), flare: e('KeyR'), cycle: e('Tab') || e('KeyT') }; edge.clear(); return o;
  }
  if (any('ArrowLeft')) aim.yaw += r; if (any('ArrowRight')) aim.yaw -= r; if (any('ArrowUp')) aim.pitch = Math.min(1.45, aim.pitch + r); if (any('ArrowDown')) aim.pitch = Math.max(-1.45, aim.pitch - r);
  aimDir.set(-Math.sin(aim.yaw) * Math.cos(aim.pitch), Math.sin(aim.pitch), -Math.cos(aim.yaw) * Math.cos(aim.pitch));
  if (p.alive) {
    if (any('KeyW')) p.throttle = Math.min(1, p.throttle + dt * .7); if (any('KeyS')) p.throttle = Math.max(0, p.throttle - dt * .7); p.ab = any('ShiftLeft', 'ShiftRight');
    p.steer(aimDir); p.want = aimDir; p.pull = any('KeyQ'); if (any('KeyA')) p.inp.roll = -1; if (any('KeyD')) p.inp.roll = 1;
    // Elle lövye: takla gibi dikey manevralar için burnu doğrudan çeker, nişan burnu izler
    stick = p.grounded ? 0 : any('KeyQ') ? 1 : any('KeyE') ? -1 : 0;
    p.flipping = stick > 0; if (stick) p.snap = true;
    if (stick) { p.inp.pitch = stick > 0 ? 1 : -.6; p.inp.yaw = 0; if (!any('KeyA', 'KeyD')) p.inp.roll = 0; aimDir.copy(p.fwd); aim.yaw = Math.atan2(-p.fwd.x, -p.fwd.z); aim.pitch = Math.asin(Math.max(-1, Math.min(1, p.fwd.y))); }
  }
  const hit = c => edge.has(c), o = { gun: mouse.gun || any('Space'), gunEdge: hit('gun') || hit('Space'), missile: hit('KeyF'), flare: hit('KeyR'), cycle: hit('Tab') || hit('KeyT'), wing: hit('KeyG') };
  edge.clear(); return o;
}
const orbit = new THREE.Vector3();

// ---------- Kamera ----------
let deadT = 0;
function chase(dt) {
  const p = game.player, T = p.T, back = any('KeyV');
  if (!p.alive) { deadT += dt; v1.copy(cam.position).sub(p.pos).setLength(65); v1.y = Math.max(v1.y, 22); if (!p.gone) cam.position.lerp(v2.copy(p.pos).add(v1), 1 - Math.exp(-dt * 2)); cam.position.y = Math.max(cam.position.y, groundHeight(cam.position.x, cam.position.z) + 12); cam.up.set(0, 1, 0); cam.lookAt(p.pos); return; }
  if (camMode === 1 && game.strike) { // karın altındaki kamera, yerdeki nişana kilitli
    p.obj.visible = false; cam.position.copy(p.pos); cam.position.y -= 1.5; cam.up.set(0, 1, 0); cam.lookAt(game.strike.spot); const s = game.shake ** 2 * .004; cam.rotateX((Math.random() - .5) * s); cam.rotateY((Math.random() - .5) * s);
    cam.fov += (ZOOM[zoom][0] - cam.fov) * (1 - Math.exp(-dt * 9)); cam.updateProjectionMatrix(); return;
  }
  if (camMode === 1) {
    p.obj.visible = false; cam.position.copy(p.pos).addScaledVector(p.fwd, T.len * .32).addScaledVector(p.up, T.len * .08); cam.up.copy(p.up); v1.copy(p.fwd).multiplyScalar(back ? -1 : 1); cam.lookAt(v2.copy(cam.position).add(v1));
  } else {
    p.obj.visible = true; const d = T.cam * (1 + (p.speed / T.vmax) * .22);
    // Bakış, nişan yönü ile uçağın burnu arasında; yatışın küçük bir kısmı kameraya geçer
    v1.copy(aimDir).multiplyScalar(back ? -1 : 1).addScaledVector(p.fwd, back ? 0 : .35).normalize();
    camUp.lerp(stick ? v2.copy(p.up) : v2.set(0, 1, 0).addScaledVector(p.up, .3).normalize(), 1 - Math.exp(-dt * (stick ? 7 : 3)));
    if (camUp.lengthSq() < .09) camUp.addScaledVector(p.right, .3); camUp.normalize(); cam.up.copy(camUp);
    cam.position.copy(p.pos).addScaledVector(v1, -d).addScaledVector(camUp, d * .25);
    cam.position.y = Math.max(cam.position.y, groundHeight(cam.position.x, cam.position.z) + 4); cam.lookAt(v3.copy(p.pos).addScaledVector(v1, 160).addScaledVector(camUp, d * .25));
  }
  const s = game.shake ** 2 * .012 + p.stall * .004 + (p.ab ? .0009 : 0); cam.rotateX((Math.random() - .5) * s * 2); cam.rotateY((Math.random() - .5) * s * 2);
  const f = 60 + (p.ab ? 9 : 0) + (p.speed / T.vmax) * 5; cam.fov += (f - cam.fov) * (1 - Math.exp(-dt * 3)); cam.updateProjectionMatrix();
}

function flames() {
  let n = 0; const add = (o, q, k, eng) => { for (const [i, j] of o.userData.jets.entries()) { if (n >= fx.MAXF) return; if (eng && eng[i].hp <= 0) continue; M4.compose(v1.set(j[0], j[1], j[2]).applyQuaternion(q).add(o.position), q, v2.setScalar(j[3])); fx.flames.setMatrixAt(n, M4); fx.fpow.setX(n++, k); } };
  if (mode === 'menu' && menuPlane) add(menuPlane, menuPlane.quaternion, .45); else for (const p of game.planes) if (p.alive && p.obj.visible) add(p.obj, p.q, p.ab ? 1 : p.throttle * .3, p.engines);
  fx.flames.count = n; fx.flames.instanceMatrix.needsUpdate = fx.fpow.needsUpdate = true;
}

let last = null, menuT = 0;
function step(dt) { game.update(dt, control(dt)); fx.update(dt); U.uTime.value += dt; }
function frame(now) {
  const dt = last === null ? 0 : Math.max(0, Math.min((now - last) / 1000, .1)); last = now;
  if (mode === 'play') {
    const n = Math.max(1, Math.ceil(dt * 60 - .25)); for (let i = 0; i < n; i++) step(dt / n);
    chase(dt); const p = game.player; audio.engine(p.ab ? 1 : p.throttle, p.ab, p.T.prop, p.alive && !p.engineOut, camMode === 1, p.alive ? p.speed : 0); audio.others(game.planes, p.alive ? p : null, dt);
    if (game.ended) deadT += dt; if (game.over && deadT > 3 && $('#dead').hidden) { if (game.score > opt.best) { opt.best = game.score; store.set({ best: opt.best }); } $('#deadwhy').textContent = game.ended ?? (p.crashed ? 'Yere çakıldın' : 'Düşürüldün'); $('#deadinfo').textContent = game.strike ? `Puan ${game.score}, bölge ${game.wave}, imha ${game.kills}. ${game.fired} atışa ${money(game.spent)} harcadın. En iyi puan ${opt.best}.` : `Puan ${game.score}, dalga ${game.wave}, vuruş ${game.kills}. ${game.fired} füzeye ${money(game.spent)} harcadın. En iyi puan ${opt.best}.`; $('#dead').hidden = false; audio.engine(0, false, false, false); if (document.pointerLockElement) { locked = false; document.exitPointerLock(); } $('#again').focus(); }
  } else if (mode === 'menu') {
    menuT += dt; fx.update(dt); U.uTime.value += dt; audio.engine(0, false, false, false); audio.others([], null, dt); const T = TYPES[opt.type], a = window.gorunum ?? { a: 2.45 + Math.sin(menuT * .12) * .55, h: .3 + Math.sin(menuT * .17) * .12, d: 1 };
    menuPlane.rotation.set(Math.sin(menuT * .5) * .02, 0, Math.sin(menuT * .4) * .09); spinProps(menuPlane, dt * 47);
    const d = Math.max(T.len, T.span) * 1.22 * a.d; cam.fov = 45; cam.updateProjectionMatrix(); cam.position.copy(menuPlane.position).add(v1.set(Math.sin(a.a) * d, a.h * d, Math.cos(a.a) * d)); cam.up.set(0, 1, 0); cam.lookAt(menuPlane.position);
    if (!window.gorunum) cam.setViewOffset(innerWidth, innerHeight, innerWidth > 900 ? -innerWidth * .17 : 0, 0, innerWidth, innerHeight);
  }
  if (mode === 'play' && cam.view?.enabled) cam.clearViewOffset();
  if (mode === 'pause') return;
  cam.updateMatrixWorld(); draw();
  if (mode !== 'play') return; const p = game.player;
  if (camMode === 1 && game.strike && p.alive) sensor(hud, game, cam, opt.best, { thermal, zoom: ZOOM[zoom][1] });
  else { const dig = camMode === 1 && p.T.dijital && p.alive; hud.draw(game, cam, aimDir, opt.best, dig); if (dig) fpv(hud, game, cam, thermal); }
}
function draw() {
  terrain.update(cam.position); cities.update(cam.position); cities.airport.update(cam.position);
  // Gölge kutusunu doku pikseline oturt: hareket ederken gölgeler titremez
  const tx = 3400 / sun.shadow.mapSize.x, f = v1.set(0, 0, -1).applyQuaternion(cam.quaternion); v2.copy(cam.position).addScaledVector(f.setY(0).normalize(), 1100); if (mode === 'play' && game.strike && camMode === 1) v2.copy(game.strike.spot); v2.y = 40;
  const S = U.uSun.value, r = v3.crossVectors(new THREE.Vector3(0, 1, 0), S).normalize().clone(), u = new THREE.Vector3().crossVectors(S, r), a = v2.dot(r), b = v2.dot(u); v2.addScaledVector(r, Math.round(a / tx) * tx - a).addScaledVector(u, Math.round(b / tx) * tx - b);
  sun.target.position.copy(v2); sun.position.copy(v2).addScaledVector(S, 4500); sun.target.updateMatrixWorld();
  flames(); fx.tracers(game.bullets); if (game.player) { pipe.look.uHurt.value = mode === 'play' ? game.hurt + (game.player.alive ? Math.max(0, .35 - game.player.hp / game.player.T.hp) : .4) : 0; pipe.look.uG.value = mode === 'play' && game.player.alive ? Math.max(0, Math.min(1, (game.player.gload - 6) / 7)) : 0; }
  else pipe.look.uHurt.value = pipe.look.uG.value = 0;
  const dig = mode === 'play' && camMode === 1 && game.player?.alive && game.player.T.dijital; pipe.look.uDig.value = dig ? 1 : 0; const hot = !!(dig && thermal); pipe.look.uTherm.value = hot ? 1 : 0;
  if (hot !== glowing) { glowing = hot; setThermal(hot); }
  pipe.render(scene, fxScene, cam);
}
// Hata ayıklama ve otomatik deneme için
window.oyun = { get mode() { return mode; }, get game() { return game; }, cam, aim, held, edge, opt, play, step, pause, resume, applyTime, applyQuality, draw, chase, get camera() { return cam; }, get renderer() { return renderer; }, get hud() { return hud; }, U, setCam: k => camMode = k, showPlane, audio, heat, setZoom: k => zoom = k };
init().catch(e => { console.error(e); $('#load p').textContent = 'Oyun başlatılamadı: ' + e.message + ' Güncel bir Chrome, Edge veya Firefox ile dene.'; });
