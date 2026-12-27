import * as THREE from 'three';
import { L, NOISE, HASH, SKY, COVER, CITY, CITY_COUNT, BLOCK, VERT_QUAD, CLOUD_BASE, h1, BASES, BASEGL } from './glsl.js';

const HN = 2048;

export const U = {
  uSky: { value: null }, uNoise: { value: null }, uHeight: { value: null }, uNrm: { value: null }, uVol: { value: null },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCover: { value: .5 }, uNight: { value: 0 }, uHaze: { value: 5e-5 }, uClear: { value: new THREE.Vector4() }, uCrater: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uCity: {
    value: [[0, 0, 2300, .3], [14000, 9000, 1800, 1.1], [-13000, 11000, 2000, -.4], [9000, -15000, 1900, .8],
      [-17000, -12000, 1500, .1], [-3000, 22000, 1600, -.9], [21000, -4000, 1500, .5]].map(c => new THREE.Vector4(...c)),
  },
};

export const PRESETS = {
  gunduz: { el: 40, az: 215, sunCol: [1, .95, .87], sunI: 7.5, skyE: 21, exposure: .62, haze: 2.7e-5, cover: .42, night: 0 },
  gunbatimi: { el: 6.5, az: 238, sunCol: [1, .47, .18], sunI: 7, skyE: 22, exposure: .78, haze: 4e-5, cover: .42, night: .4 },
  gece: { el: 34, az: 160, sunCol: [.55, .7, 1], sunI: .42, skyE: .75, exposure: 1.75, haze: 3e-5, cover: .45, night: 1 },
};

const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false; quadScene.add(quad);
export function pass(renderer, material, target, layer = 0) {
  quad.material = material;
  renderer.setRenderTarget(target, layer);
  renderer.render(quadScene, quadCam);
}
export const quadMat = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: VERT_QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra,
});

let heights = null, ocean = false, land = null;

export function bakeStatic(renderer) {
  // Çok amaçlı tekrarlı gürültü: r,g = fbm, ba = r'nin türevi
  const noise = new THREE.WebGLRenderTarget(1024, 1024, {
    type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8,
  });
  pass(renderer, quadMat(NOISE + `varying vec2 vUv; void main(){
    vec3 a = fbm(vUv, 5, 8, 11); vec3 b = fbm(vUv, 6, 8, 41);
    gl_FragColor = vec4(a.x*.75+.5, b.x*.75+.5, a.yz*.5); }`, {}), noise);
  U.uNoise.value = noise.texture;

  const hrt = new THREE.WebGLRenderTarget(HN, HN, {
    type: THREE.FloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
  });
  pass(renderer, quadMat(NOISE + BASEGL + `varying vec2 vUv; uniform vec4 uCity[${CITY_COUNT}];
    void main(){
      vec2 wp = vUv*${L}.;
      float flat1 = 0., wide = 0.;
      for(int i=0;i<${CITY_COUNT};i++){
        vec2 d = wp-uCity[i].xy; d -= floor(d/${L}.+.5)*${L}.; float r = uCity[i].z, l = length(d);
        flat1 = max(flat1, 1.-smoothstep(r*1.15, r*1.15+900., l));
        wide = max(wide, 1.-smoothstep(r*1.2, r*1.2+4200., l));
      }
      float bl = length(max(abs(baseUV(wp)-vec2(80.,0.))-vec2(560.,1800.), 0.));
      float base = 1.-smoothstep(0., 900., bl); float baseWide = 1.-smoothstep(700., 5200., bl); wide = max(wide, baseWide);
      vec2 warp = fbm(vUv, 6, 4, 3).yz*.0035;
      vec2 uv = vUv + warp;
      float cont = fbm(uv, 3, 7, 21).x + .22;
      cont = max(cont, wide*.2 - .06 + fbm(uv, 12, 4, 25).x*.12);
      cont = max(cont, max(flat1, base)*.2);
      float mm = smoothstep(.02, .5, fbm(uv, 4, 4, 51).x + .13 + (cont-.2)*.35) * (1.-wide);
      // Türev sönümlü sırt gürültüsü: yamaçlar aşınmış, sırtlar keskin çıkar
      vec2 d = vec2(0); float a = .5, ridge = 0.; int fr = 8;
      for(int i=0;i<8;i++){
        vec3 n = gn(uv*float(fr), fr, 71+i);
        d += n.yz*(i<1 ? .35 : .7)*sign(-n.x);
        float v = 1.-abs(n.x)*1.75;
        ridge += a*v*v/(1.+dot(d,d)*.55);
        a *= .52; fr *= 2;
      }
      float hills = fbm(uv, 16, 7, 91).x;
      float land = 34. + (hills*.5+.4)*150.*(1.-wide*.75) + mm*(ridge*3900. - 250.);
      land = mix(max(land, 14.), 24. + hills*7., flat1);
      land = mix(land, ${BASES[0].y.toFixed(1)}, base);
      float shore = smoothstep(-.02, .06, cont);
      gl_FragColor = vec4(mix(-90., land, shore), 0., 0., 1.);
    }`, { uCity: U.uCity }), hrt);
  U.uHeight.value = hrt.texture;
  const px = new Float32Array(HN * HN * 4);
  renderer.readRenderTargetPixels(hrt, 0, 0, HN, HN, px);
  heights = new Float32Array(HN * HN);
  for (let i = 0; i < heights.length; i++) heights[i] = px[i * 4];

  // Hacimsel bulut dokusu: r = Perlin-Worley, g/b = Worley oktavları
  const V = 128;
  const vol = new THREE.WebGL3DRenderTarget(V, V, V, {
    type: THREE.HalfFloatType, depthBuffer: false,
  });
  vol.texture.minFilter = vol.texture.magFilter = THREE.LinearFilter;
  vol.texture.wrapS = vol.texture.wrapT = vol.texture.wrapR = THREE.RepeatWrapping;
  const vm = quadMat(HASH + `varying vec2 vUv; uniform float uZ;
    ivec3 md(ivec3 p, int n){ return ((p%n)+n)%n; }
    float h3(ivec3 p, int s){ return h1(ivec2(p.x + p.z*131, p.y + p.z*57), s); }
    float worley(vec3 p, int n){
      p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float m = 1.;
      for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
        ivec3 o = ivec3(x,y,z), c = md(i+o, n);
        vec3 r = vec3(o) + vec3(h3(c,n), h3(c,n+1), h3(c,n+2)) - f; m = min(m, dot(r,r));
      } return 1.-sqrt(m);
    }
    float g3(ivec3 c, vec3 f, int n){ c = md(c,n); vec3 g = vec3(h3(c,n+9),h3(c,n+10),h3(c,n+11))*2.-1.; return dot(g, f); }
    float perlin(vec3 p, int n){
      p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f*f*(3.-2.*f); float r = 0.;
      for(int k=0;k<8;k++){ ivec3 o = ivec3(k&1,(k>>1)&1,k>>2); vec3 of = vec3(o);
        vec3 w = mix(1.-u, u, of); r += w.x*w.y*w.z*g3(i+o, f-of, n); }
      return r;
    }
    void main(){
      vec3 p = vec3(vUv, uZ);
      float pf = 0., a = .55; int n = 4;
      for(int i=0;i<5;i++){ pf += a*perlin(p, n); n *= 2; a *= .55; }
      pf = clamp(pf*.9+.5, 0., 1.);
      float w0 = worley(p,4)*.625 + worley(p,8)*.25 + worley(p,16)*.125;
      float w1 = worley(p,8)*.625 + worley(p,16)*.25 + worley(p,32)*.125;
      float w2 = worley(p,20)*.6 + worley(p,40)*.4;
      gl_FragColor = vec4(clamp((pf-(w0-1.)*1.) / (2.-w0) , 0., 1.)*.5 + w0*.5, w1, w2, 1.);
    }`, { uZ: { value: 0 } });
  for (let z = 0; z < V; z++) { vm.uniforms.uZ.value = (z + .5) / V; pass(renderer, vm, vol, z); }
  U.uVol.value = vol.texture;
}

let nrmRT, skyRT, envRT;
export function bakeTime(renderer, scene, key) {
  const P = PRESETS[key];
  const el = P.el * Math.PI / 180, az = P.az * Math.PI / 180;
  U.uSun.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  U.uSunCol.value.setRGB(...P.sunCol).multiplyScalar(P.sunI);
  U.uCover.value = P.cover; U.uNight.value = P.night; U.uHaze.value = P.haze;

  nrmRT ??= new THREE.WebGLRenderTarget(HN, HN, {
    type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8,
  });
  // xy: normal, z: güneş görünürlüğü (yumuşak dağ gölgesi), w: ortam kapanması
  pass(renderer, quadMat(`varying vec2 vUv; uniform sampler2D uHeight; uniform vec3 uSun;
    float H(vec2 u){ return max(textureLod(uHeight, u, 0.).r, 0.); }
    void main(){
      float e = 1./${HN}., c = ${L / HN}.;
      float h = H(vUv);
      vec3 n = normalize(vec3(H(vUv-vec2(e,0))-H(vUv+vec2(e,0)), 2.*c, H(vUv-vec2(0,e))-H(vUv+vec2(0,e))));
      float res = 1., t = 40.;
      for(int i=0;i<110;i++){
        vec3 p = vec3(vUv.x*${L}., h+3., vUv.y*${L}.) + uSun*t;
        if(p.y > 3600.) break;
        res = min(res, 26.*(p.y-H(p.xz/${L}.))/t); if(res < 0.) break;
        t += 18. + t*.035;
      }
      float ao = 0.;
      for(int i=0;i<8;i++){ float a = float(i)*.7854; for(float r=3.;r<30.;r*=2.6){ ao += clamp((H(vUv+vec2(cos(a),sin(a))*e*r)-h)/(r*c), 0., 1.); } }
      gl_FragColor = vec4(n.xz, smoothstep(0.,1.,clamp(res,0.,1.)), 1.-clamp(ao/24.*1.5, 0., .75));
    }`, { uHeight: { value: land?.h ?? U.uHeight.value }, uSun: U.uSun }), nrmRT);
  if (!ocean) U.uNrm.value = nrmRT.texture;

  skyRT ??= new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  pass(renderer, quadMat(`varying vec2 vUv; uniform vec3 uSun, uTint; uniform float uE;
    const float R0=6360e3, R1=6440e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6), bO=vec3(.65e-6,1.88e-6,.085e-6); const float bM=5e-6;
    float hit(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, q=b*b-c; return q<0. ? -1. : -b+sqrt(q); }
    vec3 dens(float h){ return vec3(exp(-h/8000.), exp(-h/1200.), max(0.,1.-abs(h-25000.)/15000.)); }
    void main(){
      float ph=(vUv.x-.5)*6.2831853, th=(vUv.y-.5)*3.14159265;
      vec3 d=vec3(cos(th)*cos(ph), sin(th), cos(th)*sin(ph));
      float below = smoothstep(0., -.35, d.y);
      d.y = abs(d.y)*(d.y<0.?.25:1.); d=normalize(d+vec3(0,.004,0));
      vec3 o=vec3(0,R0+900.,0); float tm=hit(o,d,R1), mu=dot(d,uSun);
      vec3 od=vec3(0), sR=vec3(0), sM=vec3(0), ms=vec3(0); float prev=0.;
      for(int i=0;i<40;i++){
        float x=(float(i)+1.)/40., t=tm*x*x, ds=t-prev; vec3 p=o+d*(t-.5*ds); prev=t;
        float h=length(p)-R0; vec3 q=dens(h); od+=q*ds;
        float ts=hit(p,uSun,R1), dl=ts/10.; vec3 ol=vec3(0);
        for(int j=0;j<10;j++) ol+=dens(max(length(p+uSun*(float(j)+.5)*dl)-R0,0.))*dl;
        vec3 T=exp(-(bR*(od.x+ol.x)+bM*1.1*(od.y+ol.y)+bO*(od.z+ol.z)));
        sR+=T*q.x*ds; sM+=T*q.y*ds;
        ms+=exp(-(bR*(od.x*.6+ol.x*.25)+bM*(od.y*.6+ol.y*.25)))*q.x*ds;
      }
      float g=.78, pR=.0596831*(1.+mu*mu), pM=.1193662*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
      vec3 c=uE*(sR*bR*pR+sM*bM*pM+ms*bR*.045);
      c*=uTint;
      vec3 ground=vec3(dot(c,vec3(.33)))*vec3(.42,.42,.36);
      gl_FragColor=vec4(mix(c,ground,below),1.);
    }`, { uSun: U.uSun, uE: { value: P.skyE }, uTint: { value: new THREE.Vector3(...(P.night === 1 ? [.75, .9, 1.25] : [1, 1, 1])) } }), skyRT);
  U.uSky.value = skyRT.texture;
  skyRT.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer);
  envRT?.dispose();
  envRT = pm.fromEquirectangular(skyRT.texture);
  pm.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.0;
}

const DEEP = -60; // okyanus haritasında deniz tabanı
// Harita değişimi: okyanusta yükseklik ve normal dokuları tek piksellik düz denizle değişir, gölgelendiriciler aynı kalır
export function setMap(name) {
  land ??= { h: U.uHeight.value }; ocean = name === 'okyanus';
  land.sh ??= new THREE.DataTexture(new Float32Array([DEEP, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); land.sn ??= new THREE.DataTexture(new Float32Array([0, 0, 1, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); land.sh.needsUpdate = land.sn.needsUpdate = true;
  U.uHeight.value = ocean ? land.sh : land.h; U.uNrm.value = ocean ? land.sn : nrmRT.texture;
}
export const isWater = (x, z) => rawHeight(x, z) < 0;
export function rawHeight(x, z) {
  if (ocean) return DEEP;
  let u = (x / L - Math.floor(x / L)) * HN - .5, v = (z / L - Math.floor(z / L)) * HN - .5;
  const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv, m = HN - 1;
  const a = heights[(iv & m) * HN + (iu & m)], b = heights[(iv & m) * HN + ((iu + 1) & m)];
  const c = heights[((iv + 1) & m) * HN + (iu & m)], d = heights[((iv + 1) & m) * HN + ((iu + 1) & m)];
  return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
}
export const groundHeight = (x, z) => Math.max(0, rawHeight(x, z));

export const LIGHTMASK = /* glsl */`
uniform sampler2D uNrm; uniform vec3 uSun, uCam; uniform float uNight;
float sunMask(vec3 wp){
  float m = textureLod(uNrm, wp.xz/${L}., 0.).z;
  float t = (${CLOUD_BASE + 500}.-wp.y)/max(uSun.y,.12);
  return m * (1. - .82*cloudCover(wp.xz + uSun.xz*max(t,0.)));
}
`;
export const share = (sh, ...names) => names.forEach(n => { sh.uniforms[n] = U[n]; });
const FOREST = /* glsl */`
float forestAt(vec2 wp, float h, float ny){
  float n = textureLod(uNoise, wp/7300., 0.).g*.65 + textureLod(uNoise, wp/1500., 0.).r*.35;
  return smoothstep(.52,.6,n + smoothstep(150.,600.,h)*.12) * step(8.,h) * (1.-smoothstep(1300.,1750.,h)) * smoothstep(.72,.85,ny);
}
`;

export class Terrain {
  constructor(scene) {
    this.N = 160; this.levels = [];
    const N = this.N, g = new THREE.BufferGeometry(), pos = [], idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(i - N / 2, 0, j - N / 2);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      (i + j) & 1 ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    g.setIndex(idx);
    for (let l = 0; l < 6; l++) {
      const hole = { value: new THREE.Vector4(0, 0, -1, 0) };
      const m = new THREE.Mesh(g, this.material(hole, 24 * 2 ** l));
      m.frustumCulled = false; m.receiveShadow = l < 3; m.scale.set(24 * 2 ** l, 1, 24 * 2 ** l);
      scene.add(m); this.levels.push({ m, hole, cell: 24 * 2 ** l });
    }
  }
  material(hole, cell) {
    const mat = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 });
    mat.onBeforeCompile = sh => {
      share(sh, 'uHeight', 'uNrm', 'uNoise', 'uCam', 'uSun', 'uTime', 'uCover', 'uCity', 'uNight', 'uCrater');
      sh.uniforms.uHole = hole;
      sh.vertexShader = `uniform sampler2D uHeight; uniform vec3 uCam; varying vec3 vW;\n` + sh.vertexShader
        .replace('#include <begin_vertex>', `
          vec2 gi = position.xz;
          vec2 w0 = (modelMatrix*vec4(gi.x,0.,gi.y,1.)).xz;
          vec2 dc = abs(w0-uCam.xz)/${(cell * this.N / 2).toFixed(1)};
          float mk = smoothstep(.72,.94,max(dc.x,dc.y));
          gi -= fract(gi*.5)*2.*mk;
          vW = (modelMatrix*vec4(gi.x,0.,gi.y,1.)).xyz;
          vW.y = max(0., textureLod(uHeight, vW.xz/${L}., 0.).r);
          vec3 transformed = vec3(gi.x, vW.y, gi.y);`);
      sh.fragmentShader = `varying vec3 vW; uniform vec4 uHole; uniform vec4 uCrater[6]; uniform sampler2D uHeight;\n` + HASH + COVER + CITY + LIGHTMASK + FOREST + BASEGL + `float bx(vec2 p, vec2 c, vec2 h, float aa){ vec2 q = abs(p-c)-h; return 1.-smoothstep(-aa, aa, max(q.x,q.y)); }\n` + sh.fragmentShader
        .replace('#include <color_fragment>', `
          if(abs(vW.x-uHole.x) < uHole.z && abs(vW.z-uHole.y) < uHole.z) discard;
          vec2 wp = vW.xz; float dist = length(vW-uCam); float burn = 0.;
          for(int i=0;i<6;i++) if(uCrater[i].z > 0.){ float cd = distance(wp, uCrater[i].xy)/uCrater[i].z; if(cd < .98) discard; burn = max(burn, smoothstep(3.6, 1., cd)); }
          vec4 tn = texture2D(uNrm, wp/${L}.);
          float rawH = texture2D(uHeight, wp/${L}.).r;
          vec3 nW = normalize(vec3(tn.x, sqrt(max(.02,1.-dot(tn.xy,tn.xy))), tn.y));
          vec4 n1 = texture2D(uNoise, wp/9000.), n2 = texture2D(uNoise, wp/1130.), n3 = texture2D(uNoise, wp/137.), n4 = texture2D(uNoise, wp/21.);
          float ny = nW.y, h = vW.y; vec3 alb, emis = vec3(0); float rough = .95, foamy = 0.;
          bool water = rawH < 0.;
          if(water){
            float dep = -rawH;
            alb = mix(vec3(.05,.17,.17), vec3(.006,.03,.055), smoothstep(0.,45.,dep));
            float far = smoothstep(300.,9000.,dist);
            vec2 w1 = texture2D(uNoise, wp/310. + uTime*vec2(.006,.004)).ba, w2 = texture2D(uNoise, wp/83. - uTime*vec2(.011,-.007)).ba, w3 = texture2D(uNoise, wp/1900. + uTime*.001).ba;
            vec2 wn = (w1*.05 + w2*.045 + w3*.04)*(1.-far*.6);
            nW = normalize(vec3(wn.x, 1., wn.y));
            rough = mix(.13, .3, far);
            foamy = smoothstep(9.+n3.r*9., 0., dep)*(.4+.6*smoothstep(.45,.7,n3.r+sin(dep*.8-uTime*.8)*.12));
            if(dep > 35.) foamy = smoothstep(.66,.8, n3.r*.62+n4.r*.38)*smoothstep(.42,.62,n2.g)*.55*(1.-far*.7); // açık denizde köpüklü dalga tepeleri
            alb = mix(alb, vec3(.62,.66,.66), foamy); rough = mix(rough, .8, foamy);
          } else {
            nW = normalize(nW + vec3(n2.b,0.,n2.a)*.11 + vec3(n3.b,0.,n3.a)*.09*smoothstep(6000.,500.,dist) + vec3(n4.b,0.,n4.a)*.12*smoothstep(900.,50.,dist));
            float v = n2.r*.6 + n3.r*.4;
            vec3 grass = mix(vec3(.085,.115,.035), vec3(.17,.165,.07), smoothstep(.35,.68,v*.6+n1.r*.4));
            // Tarlalar: satır kaydırmalı, düzensiz parseller
            float plain = smoothstep(.955,.985,ny)*smoothstep(420.,180.,h)*smoothstep(.40,.5,n1.g+.03);
            vec2 fp = mat2(.86,.51,-.51,.86)*wp/vec2(330.,190.); float row = floor(fp.y);
            fp.x += h1(ivec2(int(row),3),5)*7.; ivec2 fc = ivec2(floor(fp)); float fh = h1(fc,9), fk = h1(fc,10);
            vec3 crop = fh<.3 ? vec3(.24,.2,.085) : fh<.55 ? vec3(.10,.135,.035) : fh<.78 ? vec3(.055,.095,.026) : vec3(.17,.115,.065);
            crop *= .82 + .36*fk;
            float stripes = sin((fk<.5?fp.x*330.:fp.y*190.)*1.4)*.07*smoothstep(1500.,200.,dist);
            crop *= 1.+stripes + (n3.r-.5)*.35;
            vec2 fe = min(fract(fp),1.-fract(fp))*vec2(330.,190.);
            crop = mix(vec3(.045,.065,.024), crop, smoothstep(3.,7.+dist*.0018,min(fe.x,fe.y)));
            alb = mix(grass, crop, plain);
            float fo = forestAt(wp, h, ny);
            alb = mix(alb, vec3(.026,.046,.017)*(.6+.8*n4.r)*(.7+.6*n2.g), fo*.92);
            vec3 rock = mix(vec3(.15,.13,.115), vec3(.30,.27,.235), smoothstep(.25,.75,n3.g*.5+n2.r*.5));
            rock *= .82+.3*sin(h*.045+n2.r*9.)*.5+.15;
            float rk = 1.-smoothstep(.70,.86,ny+(n2.g-.5)*.22);
            alb = mix(alb, mix(vec3(.17,.15,.085),vec3(.21,.185,.14),n2.r), smoothstep(1150.,1650.,h+(n2.r-.5)*500.));
            alb = mix(alb, rock, rk);
            float sn = smoothstep(1500.,1900.,h+(n2.r-.5)*650.+(n1.r-.5)*500.)*smoothstep(.56,.74,ny+(n3.r-.5)*.14);
            alb = mix(alb, vec3(.80,.84,.90), sn); rough = mix(rough,.62,sn);
            alb = mix(vec3(.36,.31,.22), alb, smoothstep(2.,11.,rawH+n3.r*4.));
            ivec2 cell; int ci; vec4 c = cityAt(wp, cell, ci);
            if(c.z > .5 && rawH > 5.){
              vec2 e = min(c.xy, ${BLOCK}.-c.xy); float rd = min(e.x,e.y);
              float aa = .4 + dist*.0012;
              float park = step(h1(cell, 31), .1);
              vec3 pave = mix(vec3(.17,.165,.155), vec3(.24,.225,.2), n3.g);
              pave = mix(pave, vec3(.07,.10,.035)*(.7+.6*n4.r), max(park, step(.58,n3.r)*.7));
              float rw = 7.5;
              vec3 asph = vec3(.062,.063,.067)*(.85+.3*n4.r);
              float along = e.x<e.y ? c.y : c.x;
              float dash = step(.5, fract(along/9.))*smoothstep(1400.,300.,dist);
              asph = mix(asph, vec3(.5), (1.-smoothstep(.12,.12+aa*.35,rd))*dash*.8);
              alb = mix(asph, pave, smoothstep(rw-aa, rw+aa, rd));
              alb = mix(alb, vec3(.33), smoothstep(aa+.5,0.,abs(rd-rw-.8))*.35);
              rough = .85;
              float road = 1.-smoothstep(rw-aa, rw+aa, rd);
              // Gece: sokak lambaları ve akan araç farları
              float lamp = exp(-pow(abs(fract(along/32.)-.5)*32.,2.)/90.)*exp(-pow(rd-6.,2.)/40.);
              float dirn = (e.x<e.y ? c.x<e.x+.01 : c.y<e.y+.01) ? 1. : -1.;
              float lane = exp(-pow((rd-3.2)/1.1,2.));
              float car = step(.8, h1(ivec2(floor(along/14.-dirn*uTime*1.1)), cell.x+cell.y*7)) * exp(-pow((fract(along/14.-dirn*uTime*1.1)-.5)*7.,2.));
              float nearK = smoothstep(7000.,1500.,dist);
              emis += uNight*(vec3(1.,.55,.2)*(lamp*.17*nearK + road*.035 + .006) + (dirn>0.?vec3(1.,.92,.75):vec3(1.,.08,.03))*car*lane*1.5*nearK);
            }
          }
          // Hava üssü: pist, taksi yolu, bağlantılar, apron ve çizgiler
          vec2 bp = baseUV(wp);
          if(!water && bp.x > -480. && bp.x < 640. && abs(bp.y) < 1780.){
            float aa = .08 + dist*.0011, av = abs(bp.y), au = abs(bp.x), nr = .85+.3*n4.r;
            float edge = smoothstep(0., 60., min(min(bp.x+480., 640.-bp.x), 1780.-av));
            alb = mix(alb, mix(vec3(.105,.135,.05), vec3(.15,.155,.07), n3.r)*(.93+.12*step(.5,fract(bp.x/18.))), edge);
            float rwy = bx(bp, vec2(0), vec2(24.,1300.), aa), taxi = bx(bp, vec2(170.,0.), vec2(11.,1300.), aa), ap = bx(bp, vec2(330.,0.), vec2(150.,420.), aa);
            for(int i=0;i<4;i++) taxi = max(taxi, bx(bp, vec2(86.,i<2 ? (i==0?-1250.:-400.) : (i==2?400.:1250.)), vec2(85.,11.), aa));
            vec2 sl = abs(fract(bp/7.5)-.5)*7.5; float joint = smoothstep(.10+aa, 0., 3.75-max(sl.x,sl.y))*smoothstep(900.,100.,dist);
            alb = mix(alb, vec3(.30,.295,.28)*nr*(1.-.35*joint), ap);
            alb = mix(alb, vec3(.115,.115,.12)*nr, taxi*(1.-ap));
            float rub = smoothstep(14.,2.,au)*smoothstep(420.,80.,abs(av-960.))*(.5+.5*n3.r);
            alb = mix(alb, vec3(.085,.086,.09)*nr*(1.-.55*rub), rwy);
            float w = max(aa, .02), mk = 0.;
            mk = max(mk, bx(vec2(bp.x, (fract(bp.y/60.)-.5)*60.), vec2(0), vec2(.45,15.), w)*step(av,1235.));
            mk = max(mk, bx(vec2(au,av), vec2(22.4,650.), vec2(.45,650.), w));
            mk = max(mk, bx(vec2((fract(au/3.6)-.5)*3.6, av), vec2(0,1277.), vec2(.9,15.), w)*step(1.8,au)*step(au,21.6));
            mk = max(mk, bx(vec2(au,av), vec2(9.,1000.), vec2(3.,22.), w)); mk = max(mk, bx(vec2(au,av), vec2(9.,850.), vec2(1.5,11.), w));
            alb = mix(alb, vec3(.62), mk*rwy*(.75+.25*n4.r)*(1.-.4*rub));
            float ty = bx(bp, vec2(170.,0.), vec2(.25,1300.), w); alb = mix(alb, vec3(.62,.42,.05), ty*(1.-smoothstep(600.,2500.,dist)));
            rough = .85; nW = normalize(mix(nW, vec3(0,1,0), max(max(rwy,taxi),ap)*.85));
            float lr = .5 + dist*.0016, ld = length(vec2(au-25.5, (fract(bp.y/60.+.5)-.5)*60.));
            float gl = .25 + uNight; vec3 lc = av > 1270. ? (bp.y < 0. ? vec3(.1,1.,.3) : vec3(1.,.1,.05)) : vec3(1.,.8,.45);
            if(av < 1302.) emis += lc*exp(-ld*ld/(lr*lr))*gl*2.2*smoothstep(9000.,2500.,dist);
            float bdl = length(vec2(abs(bp.x-170.)-12., (fract(bp.y/40.)-.5)*40.)); if(av < 1300.) emis += vec3(.1,.25,1.)*exp(-bdl*bdl/(lr*lr))*gl*1.3*smoothstep(6000.,1500.,dist);
            emis += uNight*vec3(1.,.75,.45)*ap*(.035+.10*exp(-pow(fract((bp.y+400.)/160.+.5)-.5,2.)*22.)*smoothstep(330.,480.,bp.x));
          }
          alb = mix(alb, vec3(.018,.016,.014), burn*.9*(.6+.5*n4.r));
          diffuseColor.rgb = alb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix*vec4(nW,0.)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float smk = sunMask(vW); reflectedLight.directDiffuse *= smk; reflectedLight.directSpecular *= smk;
          reflectedLight.indirectDiffuse *= tn.w; if(!water) reflectedLight.indirectSpecular *= .25;
          totalEmissiveRadiance += emis;`);
    };
    mat.customProgramCacheKey = () => 'arazi' + cell;
    return mat;
  }
  update(cam) {
    for (let l = 0; l < this.levels.length; l++) {
      const { m, cell } = this.levels[l], s = cell * 2;
      m.position.set(Math.round(cam.x / s) * s, 0, Math.round(cam.z / s) * s);
      const p = this.levels[l - 1];
      if (p) this.levels[l].hole.value.set(p.m.position.x, p.m.position.z, p.cell * this.N / 2 - 3, 0);
    }
  }
}

export function makeTrees(scene, count) {
  const S = 5200, src = new THREE.BufferGeometry(), pos = [], nor = [], tint = [];
  const cone = (y0, y1, r, k) => {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, b = (i + 1) / 6 * Math.PI * 2, m = (a + b) / 2;
      pos.push(Math.cos(b) * r, y0, Math.sin(b) * r, Math.cos(a) * r, y0, Math.sin(a) * r, 0, y1, 0);
      for (const q of [b, a, m]) nor.push(Math.cos(q) * .8, .6, Math.sin(q) * .8);
      tint.push(k * .5, k * .5, k);
    }
  };
  cone(.08, .62, .24, .8); cone(.4, 1, .17, 1.15);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 1));
  const off = new Float32Array(count * 3);
  for (let i = 0; i < off.length; i++) off[i] = Math.random();
  g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 3));
  g.instanceCount = count;
  const mat = new THREE.MeshStandardMaterial({ roughness: .95, envMapIntensity: .7 });
  mat.onBeforeCompile = sh => {
    share(sh, 'uHeight', 'uNrm', 'uNoise', 'uCam', 'uSun', 'uTime', 'uCover', 'uCity', 'uNight', 'uClear');
    sh.vertexShader = `uniform vec4 uClear; attribute vec3 off; attribute float tint; uniform sampler2D uHeight, uNrm; uniform vec3 uCam; varying vec3 vW; varying float vT;\n` + HASH + COVER + CITY + FOREST + BASEGL + sh.vertexShader
      .replace('#include <begin_vertex>', `
        vec2 w = uCam.xz + (fract(off.xy - uCam.xz/${S}. + .5)-.5)*${S}.;
        float gh = textureLod(uHeight, w/${L}., 0.).r; vec2 nn = textureLod(uNrm, w/${L}., 0.).xy;
        float f = step(.35, forestAt(w, gh, sqrt(max(0.,1.-dot(nn,nn)))));
        ivec2 cc; int ci; vec4 ct = cityAt(w, cc, ci); if(ct.z > .5) f = step(h1(cc,31),.1)*step(9.5,min(min(ct.x,ct.y),${BLOCK}.-max(ct.x,ct.y)))*.6;
        else if(ct.w < 1.05) f = 0.;
        if(distance(w, uClear.xy) < uClear.z) f = 0.; // taarruz bölgesi açık arazidir
        vec2 bp = baseUV(w); if(bp.x > -520. && bp.x < 680. && abs(bp.y) < 2300.) f = 0.;
        f *= smoothstep(${S / 2}., ${S / 2 - 700}., length(w-uCam.xz));
        float sc = (9.+off.z*11.)*f;
        vec3 transformed = vec3(w.x, gh-.6, w.y) + position*sc*vec3(1.+off.z*.5, 1., 1.+off.z*.5);
        vW = transformed; vT = tint*(.75+.5*fract(off.z*17.));`);
    sh.fragmentShader = `varying vec3 vW; varying float vT;\n` + COVER + LIGHTMASK + sh.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vec3(.042,.072,.024)*vT;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float smk = sunMask(vW); reflectedLight.directDiffuse *= smk; reflectedLight.directSpecular *= smk*.2; reflectedLight.indirectSpecular *= .15;`);
  };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m);
  return m;
}

// ---------- Şehirler ----------
export class Cities {
  constructor(scene) {
    this.groups = []; this.boxes = [];
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, .5, 0);
    const roof = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1); roof.rotateY(Math.PI / 4); roof.translate(0, .5, 0);
    const dome = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const minaret = new THREE.CylinderGeometry(.8, 1, 1, 10); minaret.translate(0, .5, 0);
    const spike = new THREE.ConeGeometry(1, 1, 10); spike.translate(0, .5, 0);
    const wall = this.wallMaterial();
    const plain = c => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: .8 }); this.mask(m, c); return m; };
    const tile = plain(0x8a4028), stone = plain(0xb9ad98), lead = plain(0x6d7c82);
    U.uCity.value.forEach((c, ci) => {
      const g = new THREE.Group(), map = new Map(), R = c.z, n = Math.ceil(R * 1.2 / BLOCK);
      const lists = { box: [], roof: [], dome: [], min: [], spike: [] };
      const ca = Math.cos(c.w), sa = Math.sin(c.w);
      const add = (kind, x, y, z, sx, sy, sz, rot = 0, col = null) => lists[kind].push({ x, y, z, sx, sy, sz, rot, col });
      for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
        const cx = (i + .5) * BLOCK, cz = (j + .5) * BLOCK, rr = Math.hypot(cx, cz) / R;
        if (rr + (h1(i, j, 7 + ci) - .5) * .35 >= 1 || h1(i, j, 31) < .1) continue;
        const wx = c.x + ca * cx - sa * cz, wz = c.y + sa * cx + ca * cz, gy = rawHeight(wx, wz);
        if (gy < 8) continue;
        const cellBoxes = []; map.set(i + ',' + j, cellBoxes);
        const solid = (x, z, sx, sz, top) => cellBoxes.push({ x, z, hx: sx / 2, hz: sz / 2, top });
        const y = gy - 4, r = h1(i, j, 40), core = Math.max(0, 1 - rr * 1.9);
        const tone = k => { const t = h1(i, j, k), u = h1(i, j, k + 1); return [.52 + .3 * t, .5 + .27 * t - .04 * u, .46 + .24 * t - .1 * u]; };
        if (r > .985 && rr > .12) {
          // Cami: kübik gövde, ana kubbe, yarım kubbeler ve minareler
          add('box', cx, y, cz, 34, 17, 34, 0, [.7, .66, .57]); solid(cx, cz, 34, 34, gy + 30);
          add('dome', cx, y + 17, cz, 14, 13, 14);
          for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add('dome', cx + a * 12, y + 14, cz + b * 12, 7.5, 7, 7.5);
          for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            add('min', cx + a * 21, y, cz + b * 21, 1.6, 46, 1.6); add('min', cx + a * 21, y + 32, cz + b * 21, 2.6, 1.6, 2.6);
            add('spike', cx + a * 21, y + 46, cz + b * 21, 1.7, 9, 1.7); solid(cx + a * 21, cz + b * 21, 4, 4, gy + 52);
          }
        } else if (core > 0 && r < .3 + core * .5) {
          // Merkez: kademeli gökdelenler
          const w = 26 + h1(i, j, 41) * 20, d = 26 + h1(i, j, 42) * 20, H = 45 + core * 190 * (.35 + h1(i, j, 43) ** 1.6), glass = [.16, .22, .28];
          const col = h1(i, j, 44) < .6 ? glass : tone(45);
          add('box', cx, y, cz, 62, 12, 62, 0, tone(47));
          add('box', cx, y, cz, w, H * .72, d, 0, col); add('box', cx, y + H * .72, cz, w * .72, H * .28, d * .72, 0, col);
          if (H > 150) add('min', cx, y + H, cz, .8, 26, .8);
          solid(cx, cz, w, d, gy + H); solid(cx, cz, 62, 62, gy + 9);
        } else if (rr < .72) {
          // Apartman adaları: yola bakan sıra bloklar
          for (let k = 0; k < 4; k++) {
            const s = 50 + k * 7, H = 12 + Math.floor(h1(i, j, s) * (3 + (1 - rr) * 9)) * 3.2;
            const w = 24 + h1(i, j, s + 1) * 9, d = 15 + h1(i, j, s + 2) * 8, sw = k % 2;
            const ox = (k < 2 ? -1 : 1) * 19, oz = (k % 3 ? 1 : -1) * 20;
            add('box', cx + ox, y, cz + oz, sw ? d : w, H + 4, sw ? w : d, 0, tone(s + 3));
            solid(cx + ox, cz + oz, sw ? d : w, sw ? w : d, gy + H);
            if (h1(i, j, s + 5) < .45) add('roof', cx + ox, y + H + 4, cz + oz, (sw ? d : w) * 1.05, 4, (sw ? w : d) * 1.05);
            else add('box', cx + ox, y + H + 4, cz + oz, 5, 3, 4, 0, [.5, .5, .5]);
          }
        } else {
          // Dış mahalleler: kiremit çatılı evler
          for (let k = 0; k < 9; k++) {
            const s = 90 + k * 5; if (h1(i, j, s) < .22) continue;
            const x = cx + (k % 3 - 1) * 25 + (h1(i, j, s + 1) - .5) * 6, z = cz + (Math.floor(k / 3) - 1) * 25 + (h1(i, j, s + 2) - .5) * 6;
            const w = 10 + h1(i, j, s + 3) * 5, d = 9 + h1(i, j, s + 4) * 4, H = 6 + Math.floor(h1(i, j, s + 1) * 3) * 3;
            add('box', x, y, z, w, H + 4, d, 0, tone(s + 3)); add('roof', x, y + H + 4, z, w * 1.12, 3.4, d * 1.12); solid(x, z, w, d, gy + H);
          }
        }
      }
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color();
      const inst = []; const build = (list, geo, mat, shadow) => {
        if (!list.length) return;
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((b, k) => { im.setMatrixAt(k, M.compose(P.set(b.x, b.y, b.z), q, Sc.set(b.sx, b.sy, b.sz))); if (b.col) im.setColorAt(k, C.setRGB(...b.col)); });
        im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); g.add(im); inst.push({ im, list });
      };
      build(lists.box, box, wall, true); build(lists.roof, roof, tile, true); build(lists.dome, dome, lead, true);
      build(lists.min, minaret, stone, true); build(lists.spike, spike, lead, true);
      g.rotation.y = -c.w; scene.add(g);
      this.groups.push({ g, c, map, ca, sa, inst });
    });
  }
  mask(mat, color) {
    mat.onBeforeCompile = sh => {
      share(sh, 'uNrm', 'uNoise', 'uCam', 'uSun', 'uTime', 'uCover', 'uNight');
      sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = 'varying vec3 vW;\n' + COVER + LIGHTMASK + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float smk = sunMask(vW); reflectedLight.directDiffuse *= smk; reflectedLight.directSpecular *= smk;`);
    };
    mat.customProgramCacheKey = () => 'sehirduz';
  }
  wallMaterial() {
    const mat = new THREE.MeshStandardMaterial({ roughness: .85 });
    mat.onBeforeCompile = sh => {
      share(sh, 'uNrm', 'uNoise', 'uCam', 'uSun', 'uTime', 'uCover', 'uNight');
      sh.vertexShader = 'varying vec3 vW, vL, vLN, vS; varying float vId;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vL = position*vS; vLN = normal; vW = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        vId = fract(dot(instanceMatrix[3].xz, vec2(.1731,.3719)));`);
      sh.fragmentShader = 'varying vec3 vW, vL, vLN, vS; varying float vId;\n' + HASH + COVER + LIGHTMASK + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float win = 0., lit = 0., rf = .85; vec3 base = diffuseColor.rgb; float tower = step(base.r, .3);
          float dc = length(vW-uCam);
          if(abs(vLN.y) < .5){
            float u = abs(vLN.x) > .5 ? vL.z+vS.z*.5 : vL.x+vS.x*.5, ww = abs(vLN.x) > .5 ? vS.z : vS.x;
            float nb = max(1., floor(ww/mix(3.4,2.2,tower))), cu = u/ww*nb, cv = (vL.y-4.)/3.2;
            vec2 f = fract(vec2(cu,cv)), fw = fwidth(vec2(cu,cv));
            vec2 lo = mix(vec2(.24,.3), vec2(.05,.1), tower), hi = mix(vec2(.76,.82), vec2(.95,.93), tower);
            vec2 s = smoothstep(lo-fw, lo+fw, f)*(1.-smoothstep(hi-fw, hi+fw, f));
            float blurK = smoothstep(.35,.9,max(fw.x,fw.y));
            win = mix(s.x*s.y, (hi.x-lo.x)*(hi.y-lo.y), blurK) * step(0.,cv);
            ivec2 wc = ivec2(floor(vec2(cu,cv))); float hh = h1(wc, int(vId*9999.)+int(vLN.x*3.+vLN.z*7.));
            lit = mix(step(1.-.34*uNight-.05*step(.3,uNight), hh), .13*uNight, blurK)*win;
            base *= .9+.16*fract(vId*77.);
            base *= mix(1., .75, smoothstep(.9,.98,f.y)*(1.-tower)*(1.-blurK));
            diffuseColor.rgb = mix(base, mix(vec3(.03,.04,.05), vec3(.035,.06,.085), tower), win);
            rf = mix(.85, .1, win);
            float shop = (1.-smoothstep(4.,7.5,vL.y))*uNight*step(vS.y,60.);
            totalEmissiveRadiance += lit*mix(vec3(1.,.62,.28), vec3(.8,.9,1.), step(.72,fract(hh*131.)))*(.55+.9*fract(hh*57.)) + shop*vec3(1.,.6,.3)*.12;
          } else { diffuseColor.rgb = mix(vec3(.24,.23,.22), base*.6, .3)*(.85+.3*fract(vId*31.)); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rf;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float smk = sunMask(vW); reflectedLight.directDiffuse *= smk; reflectedLight.directSpecular *= smk;
          reflectedLight.indirectDiffuse *= mix(.55, 1., smoothstep(4., 40., vL.y)); reflectedLight.indirectSpecular *= mix(.3,1.,win);`);
    };
    return mat;
  }
  update(cam) {
    for (const { g, c } of this.groups) {
      if (ocean) { g.visible = false; continue; }
      g.position.set(c.x + Math.round((cam.x - c.x) / L) * L, 0, c.y + Math.round((cam.z - c.y) / L) * L);
      g.visible = Math.hypot(g.position.x - cam.x, g.position.z - cam.z) < 26000;
    }
  }
  // Uçağın çarptığı binaları çökertir: üst katlar yıkılır, cephe kararır. restore eski haline getirir.
  wreck(p, r = 15) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(); let n = 0; if (ocean) return 0; this.broken ??= [];
    for (const G of this.groups) {
      const { c, ca, sa, inst, map } = G; let dx = p.x - c.x, dz = p.z - c.y; dx -= Math.round(dx / L) * L; dz -= Math.round(dz / L) * L; if (dx * dx + dz * dz > c.z * c.z * 1.7) continue; const x = ca * dx + sa * dz, z = -sa * dx + ca * dz;
      for (const { im, list } of inst) { list.forEach((b, k) => {
        if (Math.abs(b.x - x) > b.sx / 2 + r * .45 || Math.abs(b.z - z) > b.sz / 2 + r * .45 || b.dead) return; b.dead = true; this.broken.push([im, b, k]); n++;
        const over = b.y > p.y - 30 && b.sy < 30, h = over ? .001 : b.sy * Math.max(.18, Math.min(.72, (p.y - b.y) / b.sy * .75)); im.setMatrixAt(k, M.compose(P.set(b.x, b.y, b.z), q.setFromEuler(new THREE.Euler(.03, .02, .035)), S.set(over ? .001 : b.sx, h, over ? .001 : b.sz))); if (b.col) im.setColorAt(k, C.setRGB(b.col[0] * .32, b.col[1] * .3, b.col[2] * .28));
      }); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
      for (const b of map.get(Math.floor(x / BLOCK) + ',' + Math.floor(z / BLOCK)) ?? []) if (Math.abs(x - b.x) < b.hx + r * .45 && Math.abs(z - b.z) < b.hz + r * .45) { b.top0 ??= b.top; b.top = Math.min(b.top, p.y); }
    } return n;
  }
  restore() {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), C = new THREE.Color(); for (const [im, b, k] of this.broken ?? []) { b.dead = false; im.setMatrixAt(k, M.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz))); if (b.col) { im.setColorAt(k, C.setRGB(...b.col)); im.instanceColor.needsUpdate = true; } im.instanceMatrix.needsUpdate = true; }
    if (this.broken?.length) for (const { map } of this.groups) for (const l of map.values()) for (const b of l) if (b.top0) b.top = b.top0; this.broken = [];
  }
  hit(p) {
    if (this.airport?.hit(p)) return true; if (ocean || p.y > 320) return false;
    for (const { c, map, ca, sa } of this.groups) {
      let dx = p.x - c.x, dz = p.z - c.y; dx -= Math.round(dx / L) * L; dz -= Math.round(dz / L) * L;
      if (dx * dx + dz * dz > c.z * c.z * 1.7) continue;
      const x = ca * dx + sa * dz, z = -sa * dx + ca * dz;
      const list = map.get(Math.floor(x / BLOCK) + ',' + Math.floor(z / BLOCK));
      return !!list && list.some(b => Math.abs(x - b.x) < b.hx + 2 && Math.abs(z - b.z) < b.hz + 2 && p.y < b.top);
    }
    return false;
  }
}
