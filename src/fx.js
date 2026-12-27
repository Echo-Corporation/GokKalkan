import * as THREE from 'three';
import { groundHeight } from './world.js';

// Efektler bulut geçişinden sonra çizilir; derinlik ve bulut örtmesini gölgelendirici elle uygular.
const OCC = /* glsl */`
uniform sampler2D uDepth, uCloud, uCloudD; uniform vec2 uNF, uRes; varying float vZ;
float sceneZ(){ float d = texture2D(uDepth, gl_FragCoord.xy/uRes).r; return d >= 1. ? 1e6 : uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
float occ(float soft){
  vec2 uv = gl_FragCoord.xy/uRes; float a = clamp((sceneZ()-vZ)/soft, 0., 1.);
  float cd = texture2D(uCloudD, uv).r; return a * mix(texture2D(uCloud, uv).a, 1., step(vZ, cd));
}`;
const N = 15000;

// Patlamadan kopan metal parçalar: savrulur, hava direnciyle yavaşlar, sonra yaprak gibi dönerek süzülür
const MAX = 1100, D = new THREE.Object3D(), ax = new THREE.Vector3();
class Shards {
  constructor(scene, fx) {
    this.fx = fx; this.list = []; this.next = 0;
    const g = new THREE.BufferGeometry(); // yırtık, hafif bükük sac parçası
    g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.2, .1, .06, -.5, .5, -.04, -.05, .28, .05, .42, -.15, -.05, .5, -.42, .04, .22, .02, .11, .02], 3));
    g.setIndex([6, 1, 0, 6, 2, 1, 6, 3, 2, 6, 4, 3, 6, 5, 4, 6, 0, 5]); const n = g.toNonIndexed(); n.computeVertexNormals();
    this.m = new THREE.InstancedMesh(n, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .38, metalness: .7, side: THREE.DoubleSide, envMapIntensity: 1.3 }), MAX);
    this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.m.frustumCulled = false; this.m.count = 0; this.m.setColorAt(0, new THREE.Color(1, 1, 1)); this.col = new THREE.Color(); scene.add(this.m);
  }
  burst(p, n, power, vel) {
    for (let i = 0; i < n; i++) {
      const big = Math.random() < .14, size = big ? 1.3 + Math.random() * 1.7 : .3 + Math.random() * .75, v = new THREE.Vector3(Math.random() - .5, Math.random() - .42, Math.random() - .5).normalize().multiplyScalar(power * (.25 + Math.random()) * (big ? .6 : 1));
      if (vel) v.addScaledVector(vel, .55 + Math.random() * .3);
      const s = { p: p.clone(), v, size, sx: .5 + Math.random() * .9, a: new THREE.Vector3(Math.random(), Math.random(), Math.random()).normalize(), r: Math.random() * 6, w: (5 + Math.random() * 14) * (big ? .5 : 1), t: 0, life: 13 + Math.random() * 13, fall: 3 + Math.random() * 5.5, ph: Math.random() * 6.28, burn: Math.random() < (big ? .75 : .1) ? 1.5 + Math.random() * 3 : 0, c: .2 + Math.random() * .6 };
      if (this.list.length < MAX) this.list.push(s); else { this.list[this.next] = s; this.next = (this.next + 1) % MAX; }
    }
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; s.t += dt; const slow = 1 - Math.exp(-dt * (.9 + .25 / s.size)); // küçük parça çabuk durur
      s.v.x += (Math.sin(s.t * 1.7 + s.ph) * 7 - s.v.x) * slow; s.v.z += (Math.cos(s.t * 1.3 + s.ph) * 7 - s.v.z) * slow; s.v.y += (-s.fall - s.v.y) * slow;
      s.p.addScaledVector(s.v, dt); s.r += s.w * dt * (.35 + .65 * Math.exp(-s.t * .35));
      if (s.burn > s.t && Math.random() < dt * 28) { this.fx.emit(s.p, ax.set(0, 1, 0), 1.6, [.09, .085, .08], .5, .35, 3, 0, 1); this.fx.emit(s.p, ax.copy(s.v).multiplyScalar(.6), .22, [20, 8, 2], 1, s.size * .7, .2, 1); }
      if (s.t > s.life || s.p.y < groundHeight(s.p.x, s.p.z)) { L[i] = L[L.length - 1]; L.pop(); }
    }
    this.m.count = L.length;
    L.forEach((s, i) => { D.position.copy(s.p); D.quaternion.setFromAxisAngle(s.a, s.r); const k = s.size * Math.min(1, (s.life - s.t) * 1.5); D.scale.set(k * s.sx, k, k); D.updateMatrix(); this.m.setMatrixAt(i, D.matrix); const h = s.burn > s.t ? 1 : 0; this.m.setColorAt(i, this.col.setRGB(s.c + h * .7, s.c + h * .12, s.c)); });
    this.m.instanceMatrix.needsUpdate = this.m.instanceColor.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, shared, skyU, solid) {
    this.scene = scene; this.shared = shared; this.time = 0; this.head = 0; this.dirty = [N, 0]; this.shards = new Shards(solid, this);
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2);
    g.index = q.index; g.setAttribute('position', q.attributes.position);
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aP = at('aP', 4); this.aV = at('aV', 4); this.aC = at('aC', 4); this.aS = at('aS', 4);
    for (let i = 0; i < N; i++) this.aP.setW(i, -999);
    g.instanceCount = N;
    this.uT = { value: 0 };
    // aP: konum+doğum, aV: hız+ömür, aC: renk+opaklık, aS: boy0, boy1, toplamsallık, sürükleme
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...shared, uT: this.uT, uSky: skyU },
      vertexShader: `attribute vec4 aP, aV, aC, aS; uniform float uT; varying vec2 vQ; varying vec4 vC; varying vec3 vR, vUp; varying float vZ, vAdd, vK, vSeed;
        void main(){
          float t = uT-aP.w, k = t/aV.w; if(k<0.||k>1.){ gl_Position = vec4(2,2,2,1); return; }
          float dr = max(aS.w,.001); vec3 p = aP.xyz + aV.xyz*(1.-exp(-t*dr))/dr;
          p.y += (1.-aS.z)*t*.8;
          float s = mix(aS.x, aS.y, 1.-(1.-k)*(1.-k)); float a = float(gl_InstanceID)*2.399 + t*.25; vSeed = fract(float(gl_InstanceID)*.6180);
          vec2 r = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;
          vec4 mv = viewMatrix*vec4(p,1.); mv.xy += r*s; vZ = -mv.z; vQ = position.xy; vC = aC; vAdd = aS.z; vK = k;
          vR = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*r.x + vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*r.y;
          vUp = vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
          gl_Position = projectionMatrix*mv; }`,
      fragmentShader: OCC + `uniform vec3 uSun, uSunCol; uniform sampler2D uSky; varying vec2 vQ; varying vec4 vC; varying vec3 vR, vUp; varying float vAdd, vK, vSeed;
        float hh(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
        void main(){
          float r = length(vQ); if(r > 1.) discard;
          float n = vn(vQ*2.2+vSeed*50.)*.6 + vn(vQ*5.+vSeed*90.)*.4;
          float fade = min(1., vK*14.)*(1.-vK);
          float o = occ(mix(4., 1.5, vAdd)) * smoothstep(1.5, 9., vZ);
          float sm = smoothstep(1., .15, r + (n-.5)*.9);
          vec3 nn = normalize(vR + vUp*sqrt(max(0.,1.-r*r))*.9);
          vec3 amb = textureLod(uSky, vec2(.5,.95), 0.).rgb;
          vec3 lit = vC.rgb*(uSunCol*(dot(nn,uSun)*.5+.5)*.26 + amb*1.1);
          float a = sm*vC.a*fade*o;
          vec3 fire = vC.rgb*exp(-r*r*2.6)*(.45+.9*n)*vC.a*pow(1.-vK,1.4)*o*smoothstep(1.,.75,r);
          gl_FragColor = vec4(mix(lit*a, fire, vAdd), a*(1.-vAdd));
        }`,
    });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; scene.add(m);

    this.tracerMat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared },
      vertexShader: `attribute vec3 aA, aB, aCol; varying float vZ, vX, vY; varying vec3 vC; void main(){
        vec4 a = viewMatrix*vec4(aA,1.), b = viewMatrix*vec4(aB,1.); if(a.z>-.5||b.z>-.5){ gl_Position=vec4(2,2,2,1); return; }
        vec4 p = mix(a,b,position.y+.5); vec2 d = normalize(b.xy/-b.z - a.xy/-a.z + 1e-5); p.xy += vec2(-d.y,d.x)*position.x*(.22 + -p.z*.0022);
        vZ=-p.z; vX=position.x*2.; vY=position.y+.5; vC=aCol; gl_Position = projectionMatrix*p; }`,
      fragmentShader: OCC + `varying float vX, vY; varying vec3 vC; void main(){ gl_FragColor = vec4(vC*exp(-vX*vX*5.)*vY*occ(.5), 1.); }`,
    });
    const tg = new THREE.InstancedBufferGeometry(), p1 = new THREE.PlaneGeometry(1, 1); tg.index = p1.index; tg.setAttribute('position', p1.attributes.position);
    this.MAXT = 700; this.tr = ['aA', 'aB', 'aCol'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.MAXT * 3), 3); a.setUsage(THREE.DynamicDrawUsage); tg.setAttribute(n, a); return a; });
    this.tg = tg; tg.instanceCount = 0; const tm = new THREE.Mesh(tg, this.tracerMat); tm.frustumCulled = false; scene.add(tm);

    this.flameMat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...shared, uT: this.uT },
      vertexShader: `attribute float aPow; varying float vZ, vL, vF, vP; void main(){ vP = aPow; vL = position.z; vec3 q = vec3(position.xy, position.z*(.6+aPow*4.6));
        vec3 nn = normalize(mat3(modelViewMatrix*instanceMatrix)*vec3(position.xy,.0001)); vec4 mv = modelViewMatrix*instanceMatrix*vec4(q,1.); vF = abs(dot(nn, normalize(-mv.xyz))); vZ=-mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: OCC + `uniform float uT; varying float vL, vF, vP; void main(){
        float sh = .5+.5*cos(vL*30.); float fl = .88+.12*sin(uT*90.+vL*20.);
        vec3 c = mix(vec3(.55,.55,1.4), vec3(1.6,.62,.2), smoothstep(.0,.7,vL)) + vec3(1.2,.8,.5)*pow(sh,5.)*(1.-vL);
        gl_FragColor = vec4(c*pow(1.-vL,1.6)*vF*vF*fl*(.12+vP*2.1)*occ(.25), 1.); }`,
    });
    const fg = new THREE.CylinderGeometry(.35, 1, 1, 20, 8, true); fg.translate(0, .5, 0); fg.rotateX(Math.PI / 2);
    this.MAXF = 40; this.fpow = new THREE.InstancedBufferAttribute(new Float32Array(this.MAXF), 1); this.fpow.setUsage(THREE.DynamicDrawUsage); fg.setAttribute('aPow', this.fpow);
    this.flames = new THREE.InstancedMesh(fg, this.flameMat, this.MAXF); this.flames.frustumCulled = false; this.flames.count = 0; scene.add(this.flames);
  }
  emit(p, v, life, color, alpha, s0, s1, add = 0, drag = 1, back = 0) {
    const i = this.head; this.head = (i + 1) % N;
    this.aP.setXYZW(i, p.x, p.y, p.z, this.time - back); this.aV.setXYZW(i, v.x, v.y, v.z, life);
    this.aC.setXYZW(i, color[0], color[1], color[2], alpha); this.aS.setXYZW(i, s0, s1, add, drag);
    this.dirty[0] = Math.min(this.dirty[0], i); this.dirty[1] = Math.max(this.dirty[1], i);
  }
  reset() { for (let i = 0; i < N; i++) this.aP.setW(i, -999); this.dirty = [0, N - 1]; this.shards.list.length = 0; }
  // Su: sert çarpmada yüksek sütun ve geniş serpinti, yavaş girişte alçak köpük. s büyüklük, power dikeylik.
  splash(p, s = 1, power = 1, vel = null) {
    const v = new THREE.Vector3(), r = () => Math.random() - .5, W = [1.15, 1.22, 1.28], n = Math.min(70, Math.round(26 * s)); p = p.clone(); p.y = .5;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, q = Math.random(); v.set(Math.cos(a) * 9 * s * q, (14 + 30 * Math.random()) * s ** .6 * power, Math.sin(a) * 9 * s * q); if (vel) v.addScaledVector(vel, .12 * Math.random()); this.emit(p, v, (1.4 + Math.random() * 1.7) * s ** .3, W, .75, .9 * s, (4 + 6 * Math.random()) * s ** .8, 0, 1.15); }
    for (let i = 0; i < n * .8; i++) { const a = Math.random() * 6.283; v.set(Math.cos(a), .1, Math.sin(a)).multiplyScalar((10 + 26 * Math.random()) * s ** .7); this.emit(p, v, 2.2 + Math.random() * 2.4, W, .5, 1.6 * s, 11 * s ** .8, 0, 1.3); }
  }
  // Sis halkası: patlamanın basınç dalgası
  ring(p, s, vel) { const v = new THREE.Vector3(); for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; v.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(150 * s); if (vel) v.addScaledVector(vel, .5); this.emit(p, v, .5, [1.1, 1.05, 1], .22, 3 * s, 15 * s, 0, 2.6); } }
  explosion(p, s = 1, vel = null) {
    if (s >= .9) { this.ring(p, Math.min(s, 2.2), vel); this.emit(p, vel ?? new THREE.Vector3(), .09, [160, 130, 100], 1, 26 * s, 52 * s, 1); }
    this.shards.burst(p, Math.round(150 * s), 38 + 34 * s, vel);
    const v = new THREE.Vector3(), r = () => Math.random() - .5, b = vel ?? v.clone();
    this.emit(p, b, .22, [60, 42, 26], 1, 10 * s, 34 * s, 1);
    for (let i = 0; i < 26; i++) { v.set(r(), r(), r()).normalize().multiplyScalar(60 * s * Math.random()).addScaledVector(b, .35); this.emit(p, v, .5 + Math.random() * .7, [15, 5.2, 1.2], 1, 3 * s, 13 * s, 1, 2.6); }
    for (let i = 0; i < 24; i++) { v.set(r(), r(), r()).normalize().multiplyScalar(48 * s * Math.random()).addScaledVector(b, .3); const k = .05 + Math.random() * .1; this.emit(p, v, 3 + Math.random() * 3.5, [k, k, k], .85, 5 * s, 24 * s, 0, 1.8); }
    for (let i = 0; i < 18; i++) { v.set(r(), r(), r()).normalize().multiplyScalar(170 * s).addScaledVector(b, .5); this.emit(p, v, .6 + Math.random(), [22, 10, 3], 1, .9 * s, .3, 1, .9); }
    // Gecikmeli ikinci alev, uzun süre asılı kalan is ve parıldayan kıvılcımlar
    if (s < .5) return;
    for (let i = 0; i < 12; i++) { v.set(r(), r() + .2, r()).normalize().multiplyScalar(34 * s * Math.random()).addScaledVector(b, .28); this.emit(p, v, .9 + Math.random() * .8, [9, 2.8, .6], 1, 5 * s, 17 * s, 1, 1.6, -.12 - Math.random() * .2); }
    for (let i = 0; i < 14; i++) { v.set(r(), r(), r()).normalize().multiplyScalar(24 * s * Math.random()).addScaledVector(b, .22); const k = .03 + Math.random() * .05; this.emit(p, v, 7 + Math.random() * 6, [k, k, k * .95], .6, 8 * s, 34 * s, 0, 1.2); }
    for (let i = 0; i < 40; i++) { v.set(r(), r(), r()).normalize().multiplyScalar(110 * s * (.3 + Math.random())).addScaledVector(b, .45); this.emit(p, v, 1 + Math.random() * 1.8, [26, 13, 4], 1, .35, .12, 1, 1.5); }
  }
  spark(p, v) { this.shards.burst(p, 3, 26, v); for (let i = 0; i < 5; i++) this.emit(p, new THREE.Vector3((Math.random() - .5) * 50, (Math.random() - .5) * 50, (Math.random() - .5) * 50).add(v), .2 + Math.random() * .2, [22, 13, 5], 1, 1, 1.6, 1, 2); this.emit(p, v, .8, [.25, .25, .25], .4, 1, 5, 0, 1); }
  dirt(p, s = 1) { for (let i = 0; i < 7; i++) this.emit(p, new THREE.Vector3((Math.random() - .5) * 9, 8 + Math.random() * 16, (Math.random() - .5) * 9), 1 + Math.random(), [.2, .17, .13], .6, 1.5 * s, 6 * s, 0, 1.8); }
  tracers(list) {
    const [A, B, C] = this.tr, n = Math.min(list.length, this.MAXT);
    for (let i = 0; i < n; i++) { const b = list[i], c = b.team ? [16, 5, 1.6] : [15, 11, 4.5]; A.setXYZ(i, b.p.x - b.v.x * .016, b.p.y - b.v.y * .016, b.p.z - b.v.z * .016); B.setXYZ(i, b.p.x, b.p.y, b.p.z); C.setXYZ(i, ...c); }
    this.tg.instanceCount = n; for (const a of this.tr) a.needsUpdate = true;
  }
  update(dt) {
    this.shards.update(dt); this.time += dt; this.uT.value = this.time;
    if (this.dirty[1] >= this.dirty[0]) {
      for (const a of [this.aP, this.aV, this.aC, this.aS]) { a.clearUpdateRanges(); a.addUpdateRange(this.dirty[0] * 4, (this.dirty[1] - this.dirty[0] + 1) * 4); a.needsUpdate = true; }
      this.dirty = [N, 0];
    }
  }
}
