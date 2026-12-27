// Dünyanın yatay tekrar periyodu (metre). Yükseklik haritası bu aralıkta kesintisiz tekrarlar.
export const L = 49152;
export const CLOUD_BASE = 1700, CLOUD_TOP = 3900;
export const CITY_COUNT = 7;
export const BLOCK = 96;
// Hava üsleri: pistin ortası, kalkış yönü (rad) ve zemin yüksekliği. İlki Türk, ikincisi Amerikan üssü.
export const BASES = [{ x: -1200, z: 5000, a: -.12, y: 26 }, { x: 1500, z: -7400, a: 3, y: 26 }];
const uvOf = (b, k) => `vec2 d${k} = wp - vec2(${b.x.toFixed(1)}, ${b.z.toFixed(1)}); d${k} -= floor(d${k}/${L}.+.5)*${L}.; vec2 u${k} = vec2(d${k}.x*(${Math.cos(b.a).toFixed(6)}) - d${k}.y*(${Math.sin(b.a).toFixed(6)}), -d${k}.x*(${Math.sin(b.a).toFixed(6)}) - d${k}.y*(${Math.cos(b.a).toFixed(6)}));`;
// Yakındaki üssün eksenindeki konum
export const BASEGL = `vec2 baseUV(vec2 wp){ ${uvOf(BASES[0], 0)} ${uvOf(BASES[1], 1)} return dot(u0,u0) < dot(u1,u1) ? u0 : u1; }\n`;

export const HASH = /* glsl */`
uint ih(int x, int y, int s){
  uint h = uint(x)*374761393u + uint(y)*668265263u + uint(s)*2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h = (h ^ (h >> 15)) * 2246822519u;
  return h ^ (h >> 16);
}
float h1(ivec2 p, int s){ return float(ih(p.x, p.y, s) >> 8) / 16777216.0; }
`;

// GLSL'deki h1 ile bit bit aynı sonucu verir; binalar ve yollar aynı ızgarayı paylaşır.
export function h1(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h >>> 8) / 16777216;
}

export const NOISE = HASH + /* glsl */`
vec2 grad2(ivec2 i, int per, int s){
  i = ivec2(((i.x % per) + per) % per, ((i.y % per) + per) % per);
  float a = h1(i, s) * 6.2831853;
  return vec2(cos(a), sin(a));
}
// Periyodik gradyan gürültüsü: x değer, yz türev
vec3 gn(vec2 p, int per, int s){
  vec2 fl = floor(p), f = p - fl; ivec2 i = ivec2(fl);
  vec2 u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.);
  vec2 ga = grad2(i, per, s), gb = grad2(i+ivec2(1,0), per, s);
  vec2 gc = grad2(i+ivec2(0,1), per, s), gd = grad2(i+ivec2(1,1), per, s);
  float va = dot(ga, f), vb = dot(gb, f-vec2(1,0)), vc = dot(gc, f-vec2(0,1)), vd = dot(gd, f-vec2(1));
  return vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd),
    ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du*(u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va));
}
vec3 fbm(vec2 uv, int freq, int oct, int s){
  vec3 r = vec3(0); float a = 1.;
  for(int i=0;i<oct;i++){ vec3 n = gn(uv*float(freq), freq, s+i); r.x += a*n.x; r.yz += a*n.yz; freq *= 2; a *= .5; }
  return r;
}
`;

// Gökyüzü ve sis: eşdikdörtgensel dokudan okunur (three.js'in yönelimiyle aynı).
export const SKY = /* glsl */`
uniform sampler2D uSky;
vec2 skyUv(vec3 d){ return vec2(atan(d.z, d.x)*0.15915494+.5, asin(clamp(d.y,-1.,1.))*0.31830989+.5); }
vec3 skyCol(vec3 d){ return textureLod(uSky, skyUv(d), 0.).rgb; }
uniform float uHaze;
vec3 fogAmount(vec3 cam, vec3 dir, float dist){
  float H = 2600., k = dir.y / H;
  float a = exp(-max(cam.y,0.)/H);
  float od = abs(k*dist) < 1e-3 ? a*dist : a*(1.-exp(-min(max(k*dist,-8.),60.)))/k;
  return 1. - exp(-od*uHaze*vec3(.62,.86,1.25));
}
vec3 fogColor(vec3 dir){ return skyCol(normalize(vec3(dir.x, max(dir.y, .015), dir.z))); }
`;

export const COVER = /* glsl */`
uniform sampler2D uNoise; uniform float uCover, uTime;
float cloudCover(vec2 p){
  p += uTime*vec2(9.,4.);
  float a = textureLod(uNoise, p/31000., 0.).r, b = textureLod(uNoise, p/9500. + .37, 0.).g;
  return smoothstep(uCover, uCover + .3, a*.62 + b*.38);
}
`;

// Şehir ızgarası: arazi, ağaç ve bina kodu aynı kuralları kullanır.
export const CITY = /* glsl */`
uniform vec4 uCity[${CITY_COUNT}];
// xy: blok içi konum (metre), z: şehirde mi (0/1), w: merkeze uzaklık / yarıçap
vec4 cityAt(vec2 wp, out ivec2 cell, out int idx){
  cell = ivec2(0); idx = -1;
  for(int i=0;i<${CITY_COUNT};i++){
    vec2 d = wp - uCity[i].xy; d -= floor(d/${L}.+.5)*${L}.;
    float r = uCity[i].z;
    if(dot(d,d) > r*r*1.7) continue;
    float c = cos(uCity[i].w), s = sin(uCity[i].w);
    vec2 q = vec2(c*d.x + s*d.y, -s*d.x + c*d.y);
    vec2 g = floor(q/${BLOCK}.); cell = ivec2(g); idx = i;
    float rr = length((g+.5)*${BLOCK}.)/r;
    float in1 = rr + (h1(cell, 7+i)-.5)*.35 < 1. ? 1. : 0.;
    return vec4(q - g*${BLOCK}., in1, rr);
  }
  return vec4(0,0,0,9);
}
`;

export const VERT_QUAD = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
