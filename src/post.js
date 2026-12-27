import * as THREE from 'three';
import { U, pass, quadMat } from './world.js';
import { HASH, SKY, COVER, CLOUD_BASE, CLOUD_TOP } from './glsl.js';

export const QUALITY = {
  dusuk: { pixel: .8, cloud: 1 / 3, steps: 56, light: 3, msaa: 0, trees: 15000, shadow: 1024 },
  orta: { pixel: 1, cloud: .5, steps: 80, light: 4, msaa: 4, trees: 45000, shadow: 2048 },
  yuksek: { pixel: 1.5, cloud: .5, steps: 120, light: 6, msaa: 4, trees: 90000, shadow: 4096 },
};

const RAY = /* glsl */`
uniform mat4 uCamW; uniform vec2 uTan; uniform vec2 uNF; uniform vec3 uCam;
vec3 viewRay(vec2 uv){ return vec3((uv*2.-1.)*uTan, -1.); }
float distAt(float d, vec3 vr){ return d >= 1. ? 1e6 : uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x))*length(vr); }
`;
const DENS = /* glsl */`
precision highp sampler3D; uniform sampler3D uVol;
float density(vec3 p, bool fine, float far){
  float hf = (p.y-${CLOUD_BASE}.)/${CLOUD_TOP - CLOUD_BASE}.;
  if(hf<0.||hf>1.) return 0.;
  float cov = cloudCover(p.xz); if(cov < .01) return 0.;
  float top = .22 + .78*cov;
  float prof = smoothstep(0.,.07,hf)*(1.-smoothstep(top*.45, top, hf));
  vec3 q = p + vec3(uTime*9., 0., uTime*4.);
  float b = clamp((texture(uVol, q/vec3(4300.,3300.,4300.)).r-.43)/.33, 0., 1.);
  b = b*.8 + .2*clamp((texture(uVol, q/2100.+.31).r-.43)/.33, 0., 1.);
  float th = 1.-cov*.86;
  float d = clamp((b*prof-th)/(1.-th)*1.5, 0., 1.);
  if(d<=0.) return 0.;
  vec3 dt = texture(uVol, q/1150.).gbr;
  float er = dt.x*.62 + dt.y*.38;
  if(fine) er = er*.7 + texture(uVol, q/310.).g*.3;
  er = mix(er, 1.-er, clamp(1.-hf*5.,0.,1.));
  // Uzakta ışın adımı ayrıntıdan büyüktür; ayrıntıyı ortalamaya çekmek çizgilenmeyi önler
  er = mix(er, .52, smoothstep(5000., 17000., far));
  d = clamp((d - (1.-er)*.85)/(1.-(1.-er)*.85)*1.6, 0., 1.);
  return d;
}`;

export class Pipeline {
  constructor(renderer) {
    this.r = renderer; this.frame = 0; this.prevVP = new THREE.Matrix4(); this.hist = 0;
    this.common = { uCamW: { value: new THREE.Matrix4() }, uTan: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uDepth: { value: null } };
    this.fx = { uDepth: this.common.uDepth, uNF: this.common.uNF, uCloud: { value: null }, uCloudD: { value: null }, uRes: { value: new THREE.Vector2() }, uSunCol: U.uSunCol, uSun: U.uSun };
    this.look = { uExposure: { value: 1 }, uHurt: { value: 0 }, uG: { value: 0 }, uDig: { value: 0 }, uTherm: { value: 0 } };
  }
  setQuality(q) {
    this.q = q;
    const steps = q.steps, C = this.common;
    this.mMarch = quadMat(RAY + SKY + COVER + DENS + `
      uniform sampler2D uDepth; uniform vec3 uSun, uSunCol; uniform float uFrame, uNight; varying vec2 vUv;
      layout(location=0) out vec4 oC; layout(location=1) out vec4 oD;
      float hg(float m, float g){ return .0795775*(1.-g*g)/pow(1.+g*g-2.*g*m, 1.5); }
      void main(){
        vec3 vr = viewRay(vUv), dir = normalize(mat3(uCamW)*vr);
        float sd = distAt(textureLod(uDepth, vUv, 0.).r, vr);
        // Oyuncunun uçağı yok sayılır; bulutla karışımı birleştirme geçişinde yapılır
        if(sd < 150.) sd = 1e6;
        float ta = (${CLOUD_BASE}.-uCam.y)/dir.y, tb = (${CLOUD_TOP}.-uCam.y)/dir.y;
        bool inside = uCam.y > ${CLOUD_BASE}. && uCam.y < ${CLOUD_TOP}.;
        float t0 = inside ? 0. : min(ta,tb), t1 = inside ? max(ta,tb) : max(ta,tb);
        if(abs(dir.y) < 1e-4){ t0 = 0.; t1 = inside ? 4e4 : -1.; }
        t0 = max(t0,0.); t1 = min(min(t1, 42000.), sd);
        oC = vec4(0,0,0,1); oD = vec4(4e4,0,0,1);
        if(t1 <= t0) return;
        float n = fract(52.9829189*fract(dot(gl_FragCoord.xy + 5.588238*mod(uFrame,64.), vec2(.06711056,.00583715))));
        float mu = dot(dir,uSun);
        vec3 amb = (skyCol(vec3(0,1,0))*.5 + skyCol(normalize(vec3(-uSun.x,.25,-uSun.z)))*.5);
        vec3 ambLow = skyCol(normalize(vec3(uSun.z,.05,-uSun.x)))*.55 + vec3(1.,.5,.2)*uNight*.012;
        float p0 = mix(hg(mu,.72), hg(mu,-.18), .35), p1 = hg(mu,.3), p2 = .0795775;
        float T = 1.; vec3 S = vec3(0); float wd = 0., ww = 0.;
        float t = t0, st = max(${(3000 / steps).toFixed(1)}, t0*${(1.75 / steps).toFixed(5)})*2.4; t += st*n; bool dense = false; int empty = 0;
        for(int i=0;i<${steps};i++){
          if(t > t1 || T < .015) break;
          vec3 p = uCam + dir*t; float base = max(${(3000 / steps).toFixed(1)}, t*${(1.75 / steps).toFixed(5)});
          float d = density(p, t < 6000., t);
          if(d > 0.){
            if(!dense){ dense = true; empty = 0; t = max(t - base*1.4, t0); continue; }
            empty = 0;
            float od = 0., ls = 34., lt = 0.;
            for(int j=0;j<${q.light};j++){ lt += ls; od += density(p+uSun*lt, false, t)*ls; ls *= ${q.light > 4 ? '1.75' : '2.3'}; }
            float s = .034, hf = (p.y-${CLOUD_BASE}.)/${CLOUD_TOP - CLOUD_BASE}.;
            // Çoklu saçılma yaklaşımı: üç oktav
            vec3 L = uSunCol*(p0*exp(-od*s) + p1*.52*exp(-od*s*.32) + p2*.42*exp(-od*s*.09))*2.0;
            L *= mix(1., 1.-exp(-d*7.), .45);
            vec3 A = mix(ambLow, amb, clamp(hf*1.5+.12,0.,1.))*(.38+.62*hf)*.95;
            float a = 1.-exp(-d*s*base);
            S += T*a*(L + A); wd += T*a*t; ww += T*a; T *= 1.-a;
            t += base;
          } else { empty++; if(empty > 3) dense = false; t += dense ? base : base*2.4; }
        }
        if(ww > 0.){
          float md = wd/ww; vec3 f = fogAmount(uCam, dir, md);
          float fade = smoothstep(41000., 24000., md);
          T = mix(1., T, fade); S = mix(S*fade, fogColor(dir)*(1.-T), f);
          oD.r = md;
        }
        if(T < .015*1.2) T = 0.;
        oC = vec4(S, T);
      }`, { ...C, uCam: U.uCam, uSky: U.uSky, uHaze: U.uHaze, uNoise: U.uNoise, uCover: U.uCover, uTime: U.uTime, uVol: U.uVol, uSun: U.uSun, uSunCol: U.uSunCol, uNight: U.uNight, uFrame: { value: 0 } },
    { glslVersion: THREE.GLSL3 });

    this.mResolve = quadMat(RAY + `uniform sampler2D uCur, uCurD, uHist; uniform mat4 uPrev; uniform vec2 uPx; uniform float uReset; varying vec2 vUv;
      void main(){
        vec4 c = texture(uCur, vUv), mn = c, mx = c; float d = texture(uCurD, vUv).r;
        for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 o = vUv+vec2(x,y)*uPx; vec4 s = texture(uCur, o); mn = min(mn,s); mx = max(mx,s); d = min(d, texture(uCurD, o).r); }
        vec3 dir = normalize(mat3(uCamW)*viewRay(vUv));
        vec4 h = uPrev*vec4(uCam + dir*d, 1.); vec2 pu = h.xy/h.w*.5+.5;
        float k = (h.w <= 0. || any(lessThan(pu,vec2(0))) || any(greaterThan(pu,vec2(1)))) ? 0. : .9;
        gl_FragColor = mix(c, clamp(texture(uHist, pu), mn, mx), k*uReset);
      }`, { ...C, uCam: U.uCam, uCur: { value: null }, uCurD: { value: null }, uHist: { value: null }, uPrev: { value: this.prevVP }, uPx: { value: new THREE.Vector2() }, uReset: { value: 0 } });

    this.mComp = quadMat(RAY + SKY + COVER + DENS + HASH + `
      uniform sampler2D uColor, uDepth, uCloud; uniform vec3 uSun, uSunCol; uniform float uNight; uniform vec2 uCPx; varying vec2 vUv;
      vec4 clouds(float dist){
        // Derinliğe duyarlı büyütme: dağ ve uçak kenarlarında hale oluşmaz
        vec2 g = vUv/uCPx-.5, b = floor(g), f = g-b; vec4 s = vec4(0); float w = 0.; float ld = log(min(dist,6e4));
        for(int i=0;i<4;i++){ vec2 o = vec2(i&1,i>>1), u = (b+o+.5)*uCPx;
          float dd = distAt(textureLod(uDepth,u,0.).r, viewRay(u)); if(dd<150.) dd = 6e4;
          vec2 l = mix(1.-f,f,o); float k = l.x*l.y/(.02+abs(log(min(dd,6e4))-ld)) + 1e-5; s += textureLod(uCloud,u,0.)*k; w += k; }
        return s/w;
      }
      void main(){
        vec3 vr = viewRay(vUv), dir = normalize(mat3(uCamW)*vr);
        float dist = distAt(texture(uDepth,vUv).r, vr); vec3 c;
        if(dist > 9e5){
          c = skyCol(dir);
          if(dir.y > 0.){
            vec2 cp = (uCam.xz + dir.xz/max(dir.y,.03)*(9500.-uCam.y))/vec2(46000.,17000.);
            float ci = smoothstep(.5,.85,textureLod(uNoise,cp+uTime*.0002,0.).r*.6+textureLod(uNoise,cp*3.1,0.).g*.4)*smoothstep(.06,.3,dir.y);
            c += ci*.16*(uSunCol*.3 + c);
          }
          float m = dot(dir,uSun);
          float disc = uNight > .9 ? smoothstep(.99990,.99992,m)*9. : smoothstep(.99996,.99998,m)*160.;
          c += uSunCol*(disc + pow(max(m,0.),900.)*(uNight>.9?.8:.35));
          if(uNight > .9 && dir.y > 0.){
            vec3 a = abs(dir); vec2 q = (a.x>a.y&&a.x>a.z ? dir.yz/a.x : a.y>a.z ? dir.xz/a.y : dir.xy/a.z)*260.;
            ivec2 ic = ivec2(floor(q)); float hh = h1(ic, 77); vec2 pp = vec2(h1(ic,78),h1(ic,79))*.7+.15;
            if(hh > .93) c += vec3(.9,.95,1.)*exp(-dot(fract(q)-pp,fract(q)-pp)*90.)*pow((hh-.93)/.07,4.)*1.6*smoothstep(0.,.25,dir.y);
          }
        } else c = mix(texture(uColor,vUv).rgb, fogColor(dir), fogAmount(uCam, dir, dist));
        if(dist < 150.){
          float in1 = density(uCam + dir*dist, false, 0.);
          vec4 cl = texture(uCloud, vUv); float T = exp(-in1*dist*.034);
          c = c*T + (cl.a < .9 ? cl.rgb/(1.-cl.a) : fogColor(dir))*(1.-T);
        } else { vec4 cl = clouds(dist); c = c*cl.a + cl.rgb; }
        gl_FragColor = vec4(c, 1.);
      }`, { ...C, uCam: U.uCam, uSky: U.uSky, uHaze: U.uHaze, uNoise: U.uNoise, uCover: U.uCover, uTime: U.uTime, uVol: U.uVol, uSun: U.uSun, uSunCol: U.uSunCol, uNight: U.uNight, uColor: { value: null }, uCloud: { value: null }, uCPx: { value: new THREE.Vector2() } });

    this.mDown = quadMat(`uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
      vec3 s(vec2 o){ vec3 c = min(texture(uT, vUv+o*uPx).rgb, vec3(60.)); if(uFirst>.5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(1.1,3.2,l)/(1.+l*.06); } return c; }
      void main(){ gl_FragColor = vec4(s(vec2(0))*.25 + (s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125 + (s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625, 1.); }`,
    { uT: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.mUp = quadMat(`uniform sampler2D uT; uniform vec2 uPx; uniform float uK; varying vec2 vUv;
      void main(){ vec3 c = vec3(0); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c += texture(uT, vUv+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y)))/16.; gl_FragColor = vec4(c*uK, 1.); }`,
    { uT: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: .8 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.mFinal = quadMat(`uniform sampler2D uT, uB; uniform float uExposure, uHurt, uG, uTime, uDig, uTherm, uNight; varying vec2 vUv;
      float hs(float x){ return fract(sin(x*91.7)*43758.5); }
      vec3 aces(vec3 v){
        v = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;
        v = (v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v, 0., 1.);
      }
      void main(){
        vec2 q = vUv-.5; float r2 = dot(q,q);
        vec2 uv = vUv; // dijital ekran: isabette satırlar kayar, renkler ayrışır
        if(uDig > .5) uv.x += (hs(floor(uv.y*54.)+floor(uTime*24.))-.5)*step(.985-uHurt*.45, hs(floor(uv.y*27.)+floor(uTime*19.)*3.1))*(.004+uHurt*.07);
        vec3 c = texture(uT,uv).rgb + texture(uB,uv).rgb*.16; if(uDig > .5){ vec2 ca = q*(.0016+uHurt*.012); c.r = texture(uT,uv+ca).r + texture(uB,uv).r*.16; c.b = texture(uT,uv-ca).b + texture(uB,uv).b*.16; }
        c = aces(c*uExposure*1.55);
        c = mix(vec3(dot(c,vec3(.2126,.7152,.0722))), c, 1.08);
        if(uTherm > .5){ float l = dot(c, vec3(.3,.6,.1)); l = pow(l, .85)*(.5+uNight*1.3); c = vec3(l*.96, l, l*.97); }
        if(uDig > .5){ c *= .93+.07*sin(gl_FragCoord.y*2.1); c = c*vec3(.95,1.03,.98) + (hs(dot(gl_FragCoord.xy,vec2(.37,.71))+uTime)-.5)*.014; }
        c *= 1.-r2*(.42+uG*1.9);
        c = mix(c, vec3(.55,.02,.01), clamp(uHurt*r2*2.4,0.,.8));
        c = mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c));
        c += (fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;
        gl_FragColor = vec4(c,1.);
      }`, { ...this.look, uTime: U.uTime, uNight: U.uNight, uT: { value: null }, uB: { value: null } });
    this.resize();
  }
  resize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), w = s.x, h = s.y;
    for (const t of this.targets ?? []) t.dispose();
    const hdr = { type: THREE.HalfFloatType, depthBuffer: false };
    const mk = (a, b, o = hdr) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(a)), Math.max(1, Math.round(b)), o);
    this.main = mk(w, h, { type: THREE.HalfFloatType, samples: this.q.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) });
    this.comp = mk(w, h);
    const cw = w * this.q.cloud, ch = h * this.q.cloud;
    this.march = mk(cw, ch, { ...hdr, count: 2 });
    this.res = [mk(cw, ch), mk(cw, ch)];
    this.bloom = []; for (let i = 1; i <= 6; i++) this.bloom.push(mk(w / 2 ** i, h / 2 ** i));
    this.targets = [this.main, this.comp, this.march, ...this.res, ...this.bloom];
    this.fresh = true;
    this.fx.uRes.value.set(w, h);
  }
  render(scene, fxScene, cam) {
    const r = this.r, C = this.common, m = this;
    U.uCam.value.copy(cam.position);
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const tan = Math.tan(cam.fov * Math.PI / 360);
    C.uCamW.value.copy(cam.matrixWorld); C.uTan.value.set(tan * cam.aspect, tan); C.uNF.value.set(cam.near, cam.far); C.uDepth.value = this.main.depthTexture;
    m.mMarch.uniforms.uFrame.value = this.frame++;
    pass(r, m.mMarch, this.march);
    const cur = this.res[this.hist], old = this.res[1 - this.hist], ru = m.mResolve.uniforms;
    ru.uCur.value = this.march.textures[0]; ru.uCurD.value = this.march.textures[1]; ru.uHist.value = old.texture;
    ru.uPx.value.set(1 / cur.width, 1 / cur.height); ru.uReset.value = this.fresh ? 0 : 1; this.fresh = false;
    pass(r, m.mResolve, cur);
    this.prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.hist = 1 - this.hist;
    const cu = m.mComp.uniforms; cu.uColor.value = this.main.texture; cu.uCloud.value = cur.texture; cu.uCPx.value.copy(ru.uPx.value);
    pass(r, m.mComp, this.comp);
    this.fx.uCloud.value = cur.texture; this.fx.uCloudD.value = this.march.textures[1];
    r.setRenderTarget(this.comp); r.render(fxScene, cam);
    let src = this.comp;
    this.bloom.forEach((b, i) => { const u = m.mDown.uniforms; u.uT.value = src.texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i ? 0 : 1; pass(r, m.mDown, b); src = b; });
    for (let i = this.bloom.length - 1; i > 0; i--) { const u = m.mUp.uniforms, b = this.bloom[i]; u.uT.value = b.texture; u.uPx.value.set(1 / b.width, 1 / b.height); pass(r, m.mUp, this.bloom[i - 1]); }
    const f = m.mFinal.uniforms; f.uT.value = this.comp.texture; f.uB.value = this.bloom[0].texture;
    pass(r, m.mFinal, null);
  }
}
