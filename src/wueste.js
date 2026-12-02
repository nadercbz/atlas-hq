// Zone wueste (PLAN_ARSENAL.md, Phase 5): Duenenlandschaft im Sonnenuntergang mit Zombies (src/gegner.js).
// Die Zone liegt weit weg vom Haus im selben Koordinatenraum (Blender x ab 2000), so greift keine Naehe Pruefung des Hauses hier hinein.
// Aufbau:
//   Gelaende        Hoehenfeld als Raster (385 x 385 Knoten auf 420 m). Eine Quelle fuer Netz, Kollision, Schuesse, Gegner und Schatten.
//   Sand Shader     Windrippen, Glitzern, gebackene lange Schatten der Duenen (Strahl zur tiefen Sonne je Texel), Dunst zum Horizont.
//   Himmel          Verlauf Orange, Rosa, Blau, Sonnenscheibe, Schleierwolken, Tafelberge im Dunst.
//   Luft            Sandfahnen an den Kaemmen und treibender Staub (Punkte, die Bewegung rechnet der Shader), Sandsturm Wand als weiche Grenze.
//   Dinge           Felsen, Saeulenreihe, Mauer mit Bogen, Wrack. Kreise sperren den Weg, ihre Schatten sind mitgebacken.
// Das Schwere (Netz, Schatten, Dinge, Gegner) entsteht erst beim ersten Betreten, damit das Haus nicht laenger laedt.
// Koordinaten: Blender (x, y, z hoch), Three = (x, z, -y). Im Code heisst hT(x, z) die Hoehe in Three, hB(x, y) in Blender.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Tuer } from './zonen.js';
import { Gegner } from './gegner.js';

export const WUESTE_X = 2000;
const HALB = 210, N = 385, ZELLE = 2 * HALB / (N - 1), RAND = 142, RAND_ENDE = 154;       // ab RAND bremst der Sandsturm, bei RAND_ENDE ist Schluss
const SONNE_B = new THREE.Vector3(0.24, 1, 0.15).normalize();       // Blender: tief ueber dem Horizont, vor der Tuer
const WIND_B = new THREE.Vector2(-0.58, -0.81).normalize();       // Blender: der Wind kommt von der Sonne her
const SANDFARBE = new THREE.Color(0.42, 0.27, 0.16);       // Grund fuer Einschuesse im Sand (src/waffen.js macht das Loch dunkler als den Grund)
const NEBEL = new THREE.Color().setRGB(0.8, 0.42, 0.22);

// ---------------------------------------------------------------- Rauschen und Hoehe
function zufall(saat) { let s = saat >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function rausch(x, y) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
const glatt = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Profil einer Duene quer zum Wind: weiche Luvseite, scharfer Kamm, steile Leeseite
function profil(t, kamm) { if (t < kamm) { const a = t / kamm; return a * a * (1.9 - 0.9 * a); } const b = (t - kamm) / (1 - kamm); return Math.pow(1 - b, 1.3); }
function duene(x, y, wx, wy, lang, kamm, hoch, saat) {
  const u = (x * wx + y * wy) / lang + (rausch(x / 95 + saat, y / 95) - 0.5) * 1.5 + (rausch(x / 34 + saat * 3, y / 34) - 0.5) * 0.36, v = (-x * wy + y * wx);
  const reihe = Math.floor(u), t = u - reihe, staerke = 0.35 + 1.0 * rausch(v / 70 + reihe * 7.3 + saat, reihe * 3.1);       // jede Duene ist entlang ihres Kamms verschieden hoch
  return profil(t, kamm) * hoch * staerke * (0.6 + 0.6 * rausch(x / 160 + saat * 5, y / 160));
}
// Hoehe in Metern, x und y in Blender relativ zur Tuer
function hoeheRoh(x, y) {
  const r = Math.hypot(x, y), f = glatt(5, 30, r), w = WIND_B;
  const gross = duene(x, y, w.x, w.y, 62, 0.66, 9.0, 1.7), mittel = duene(x, y, w.x * 0.94 - w.y * 0.34, w.y * 0.94 + w.x * 0.34, 21, 0.7, 1.5, 9.2);
  const wogen = (rausch(x / 210 + 4, y / 210 + 9) - 0.5) * 7 + (rausch(x / 60 + 2, y / 60) - 0.5) * 1.2;
  return wogen * (0.3 + 0.7 * f) + (gross + mittel * (0.5 + 0.5 * f)) * f + 0.5;
}

class Gelaende {
  constructor() {
    const G = this.G = new Float32Array(N * N); this.A = new Float32Array(N * N);       // G Sand, A Aufbauten (Felsen, Mauern) nur fuer die Schatten
    for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) G[iz * N + ix] = hoeheRoh(-HALB + ix * ZELLE, HALB - iz * ZELLE);       // Zeile iz liegt bei Three z = -HALB + iz * ZELLE, also Blender y = HALB - iz * ZELLE
    this.schatten = null; this.SN = 512;
  }
  // Hoehe in Three Koordinaten (Welt), bilinear
  hT(x, z, feld = this.G) { const fx = Math.min(N - 1.001, Math.max(0, (x - WUESTE_X + HALB) / ZELLE)), fz = Math.min(N - 1.001, Math.max(0, (z + HALB) / ZELLE)), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * N + ix; return feld[i] * (1 - u) * (1 - v) + feld[i + 1] * u * (1 - v) + feld[i + N] * (1 - u) * v + feld[i + N + 1] * u * v; }
  hB(x, y) { return this.hT(x, -y); }
  // Flaechennormale in Three
  normale(x, z, aus) { const e = 0.6; return aus.set(this.hT(x - e, z) - this.hT(x + e, z), 2 * e, this.hT(x, z - e) - this.hT(x, z + e)).normalize(); }
  // Helligkeit des gebackenen Schattens an einer Stelle (1 = Sonne)
  schattenBei(x, z) { const S = this.schatten; if (!S) return 1; const n = this.SN, ix = Math.min(n - 1, Math.max(0, ((x - WUESTE_X + HALB) / (2 * HALB) * n) | 0)), iz = Math.min(n - 1, Math.max(0, ((z + HALB) / (2 * HALB) * n) | 0)); return S[iz * n + ix] / 255; }
  aufbau(x, z, r, h) { const basis = this.hT(x, z), i0 = Math.max(0, Math.floor((x - r - WUESTE_X + HALB) / ZELLE)), i1 = Math.min(N - 1, Math.ceil((x + r - WUESTE_X + HALB) / ZELLE)), j0 = Math.max(0, Math.floor((z - r + HALB) / ZELLE)), j1 = Math.min(N - 1, Math.ceil((z + r + HALB) / ZELLE));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(WUESTE_X - HALB + i * ZELLE - x, -HALB + j * ZELLE - z); if (d < r + ZELLE * 0.6) this.A[j * N + i] = Math.max(this.A[j * N + i], basis + h - this.G[j * N + i]); } }
  // lange Schatten: von jedem Texel ein Strahl zur Sonne ueber das Hoehenfeld, weicher Rand waechst mit der Entfernung
  backeSchatten() {
    const n = this.SN, S = this.schatten = new Uint8Array(n * n), sx = SONNE_B.x, sz = -SONNE_B.y, l = Math.hypot(sx, sz), dx = sx / l, dz = sz / l, steig = SONNE_B.z / l, G = this.G, A = this.A;
    const H = new Float32Array(N * N); for (let i = 0; i < H.length; i++) H[i] = G[i] + A[i];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = WUESTE_X - HALB + (i + 0.5) / n * 2 * HALB, z = -HALB + (j + 0.5) / n * 2 * HALB, y0 = this.hT(x, z) + 0.06; let hell = 1;
      for (let s = 0.9; s < 120 && hell > 0; s *= 1.17) { const frei = (y0 + s * steig - this.hT(x + dx * s, z + dz * s, H)) / s; if (frei * 9 + 0.12 < hell) hell = frei * 9 + 0.12; }
      S[j * n + i] = Math.max(0, Math.min(1, hell)) * 255; }
    return S;
  }
}

// ---------------------------------------------------------------- Shader
const GLSL_RAUSCH = `
float hsh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rsch(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), f.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * rsch(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
vec3 dunst(vec3 r, vec3 sonne, vec3 nebel){ float s = max(dot(normalize(r.xz), normalize(sonne.xz)), 0.0); return nebel * (1.0 + vec3(0.42, 0.2, 0.02) * pow(s, 4.0)); }`;

function himmelMaterial(sonne) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { uSonne: { value: sonne }, uNebel: { value: NEBEL }, uZeit: { value: 0 }, uSturm: { value: 0 } },
    vertexShader: `varying vec3 vR; void main(){ vR = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; varying vec3 vR; uniform vec3 uSonne, uNebel; uniform float uZeit, uSturm; ${GLSL_RAUSCH}
      float tafel(float az, float saat, float breite, float hoch){ float sek = floor(az / breite), f = az / breite - sek, mitte = 0.3 + 0.4 * hsh(vec2(sek, saat)), halb = 0.1 + 0.2 * hsh(vec2(sek, saat + 3.0)), da = step(0.42, hsh(vec2(sek, saat + 7.0)));
        float t = abs(f - mitte) / halb, kante = hsh(vec2(floor(f * 40.0), sek + saat)) * 0.05, oben = clamp((1.0 - t) / 0.07, 0.0, 1.0) * (1.0 - kante), fuss = clamp((1.5 - t) / 0.6, 0.0, 1.0) * 0.36;
        return max(oben, fuss) * hoch * (0.6 + 0.4 * hsh(vec2(sek, saat + 11.0))) * da; }
      void main(){ vec3 r = normalize(vR); float h = r.y, s = max(dot(r, uSonne), 0.0), az = atan(r.z, r.x) + 3.14159;
        vec3 c = mix(vec3(1.0, 0.48, 0.13), vec3(0.86, 0.3, 0.3), smoothstep(0.0, 0.14, h)); c = mix(c, vec3(0.4, 0.24, 0.5), smoothstep(0.08, 0.32, h)); c = mix(c, vec3(0.1, 0.15, 0.4), smoothstep(0.24, 0.6, h)); c = mix(c, vec3(0.03, 0.05, 0.19), smoothstep(0.55, 1.0, h));
        float gegen = max(-dot(normalize(r.xz), normalize(uSonne.xz)), 0.0); c = mix(c, c * vec3(0.62, 0.7, 1.12), gegen * (1.0 - smoothstep(0.0, 0.55, h)) * 0.75);       // der Himmel gegenueber der Sonne ist kuehler
        c += vec3(1.0, 0.42, 0.08) * pow(s, 4.0) * 0.6 + vec3(1.0, 0.66, 0.3) * pow(s, 40.0) * 0.8;
        // hohe Schleierwolken, von unten rosa angestrahlt
        vec2 w = r.xz / (max(h, 0.0) + 0.16); float wo = fbm(w * vec2(0.55, 1.9) + vec2(uZeit * 0.004, 0.0)) * fbm(w * 0.4 + 5.0); wo = smoothstep(0.27, 0.5, wo) * smoothstep(0.035, 0.2, h) * (1.0 - smoothstep(0.5, 0.9, h));
        vec3 wf = mix(vec3(0.62, 0.36, 0.5), vec3(1.25, 0.62, 0.36), pow(s, 1.6)) * (0.75 + 0.5 * smoothstep(0.3, 0.0, h)); c = mix(c, wf, wo * 0.72);
        c += vec3(7.0, 4.6, 2.2) * smoothstep(0.99962, 0.99982, s) * smoothstep(-0.004, 0.012, h);       // Sonnenscheibe
        // Tafelberge am Horizont, zwei Ketten, die hintere tiefer im Dunst
        float t1 = tafel(az, 3.0, 0.47, 0.05), t2 = tafel(az + 1.3, 21.0, 0.29, 0.088); vec3 berg = mix(vec3(0.32, 0.17, 0.22), vec3(0.75, 0.36, 0.22), pow(s, 3.0) * 0.6);
        c = mix(c, mix(berg, c, 0.62), step(h, t1)); c = mix(c, mix(berg * 0.8, c, 0.3), step(h, t2) * smoothstep(-0.01, 0.0, h));
        vec3 d = dunst(r, uSonne, uNebel); c = mix(c, d, exp(-max(h, 0.0) * mix(30.0, 5.0, uSturm)) * 0.8); if (h < 0.0) c = mix(c, d, smoothstep(0.0, -0.03, h));
        gl_FragColor = vec4(c, 1.0); }` });
}

function sandMaterial(sonne, schattenTex, nebel) {
  return new THREE.ShaderMaterial({ uniforms: { uSonne: { value: sonne }, uSchatten: { value: schattenTex }, uNebel: { value: NEBEL }, uNah: { value: nebel[0] }, uFern: { value: nebel[1] }, uWind: { value: new THREE.Vector2(WIND_B.x, -WIND_B.y) }, uZeit: { value: 0 }, uMitte: { value: new THREE.Vector2(WUESTE_X, 0) }, uHalb: { value: HALB } },
    vertexShader: `attribute float kamm; varying vec3 vW; varying vec3 vN; varying float vK; void main(){ vN = normal; vK = kamm; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; varying vec3 vW; varying vec3 vN; varying float vK; uniform vec3 uSonne, uNebel; uniform sampler2D uSchatten; uniform float uNah, uFern, uZeit, uHalb; uniform vec2 uWind, uMitte; ${GLSL_RAUSCH}
      void main(){ vec3 N = normalize(vN), zuKam = cameraPosition - vW; float ab = length(zuKam); vec3 V = zuKam / ab; vec2 p = vW.xz; float hang = 1.0 - N.y;
        // Windrippen quer zum Wind: feine nah, breite weiter weg. Auf der steilen Leeseite rutscht der Sand glatt.
        float ruhe = 1.0 - smoothstep(0.1, 0.2, hang), verz = rsch(p * 0.55) * 5.5 + rsch(p * 2.1) * 1.3, q = dot(p, uWind) + dot(p - uMitte, vec2(-uWind.y, uWind.x)) * (rsch(p * 0.017) - 0.5) * 0.4;
        float fein = cos(q * 52.0 + verz * 2.2) * (1.0 - smoothstep(4.0, 16.0, ab)), breit = cos(q * 19.0 + verz * 1.7 + rsch(p * 0.23) * 9.0) * (1.0 - smoothstep(9.0, 42.0, ab));
        float fleck = smoothstep(0.3, 0.7, rsch(p * 0.06 + 3.0)); float rippe = (fein * 0.13 + breit * 0.07) * ruhe * (0.2 + 0.8 * fleck); N = normalize(N - vec3(uWind.x, 0.0, uWind.y) * rippe);
        N = normalize(N + (vec3(rsch(p * 37.0), 0.0, rsch(p * 37.0 + 9.0)) - vec3(0.5, 0.0, 0.5)) * 0.12 * (1.0 - smoothstep(3.0, 12.0, ab)));       // Korn
        float schatten = texture2D(uSchatten, (p - uMitte) / (2.0 * uHalb) + 0.5).r, nl = dot(N, uSonne), licht = smoothstep(-0.02, 0.5, nl) * (0.25 + 0.75 * max(nl, 0.0)) * schatten * 1.2;
        vec3 sand = mix(vec3(0.72, 0.43, 0.24), vec3(0.86, 0.58, 0.34), rsch(p * 0.04) * 0.6 + 0.4 * rsch(p * 0.7)); sand = mix(sand, vec3(0.92, 0.66, 0.4), clamp(vK * 2.0, 0.0, 0.5));       // am Kamm liegt heller, feiner Sand
        
        vec3 c = sand * (vec3(1.55, 0.74, 0.3) * licht + vec3(0.1, 0.1, 0.22) * (0.62 + 0.38 * N.y) + vec3(0.16, 0.07, 0.035) * (1.0 - N.y) * 1.2);
        // Glitzern: einzelne Koerner spiegeln die Sonne, wandert mit dem Blick
        vec2 zelle = floor(p * 190.0); float zf = hsh(zelle); vec3 kn = normalize(N + (vec3(hsh(zelle + 3.1), hsh(zelle + 7.7), hsh(zelle + 5.3)) - 0.5) * 1.5);
        float glanz = pow(max(dot(kn, normalize(V + uSonne)), 0.0), 60.0) * step(0.9, zf) * (1.0 - smoothstep(2.0, 11.0, ab)) * schatten; c += vec3(2.6, 1.8, 0.9) * glanz;
        c += vec3(1.0, 0.5, 0.2) * pow(max(dot(reflect(-V, N), uSonne), 0.0), 5.0) * 0.38 * (0.25 + 0.75 * schatten);       // matter Schimmer zur Sonne hin
        float nb = pow(clamp((ab - uNah) / (uFern - uNah), 0.0, 1.0), 1.35); c = mix(c, dunst(-V, uSonne, uNebel), nb);
        gl_FragColor = vec4(c, 1.0); }` });
}

// Sandfahnen und Staub: der Shader traegt jeden Punkt mit dem Wind, auf der CPU bewegt sich nichts
function luftMaterial(sonne, treibend) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uSonne: { value: sonne }, uZeit: { value: 0 }, uPx: { value: 800 }, uWind: { value: new THREE.Vector2(WIND_B.x, -WIND_B.y) }, uNebel: { value: NEBEL }, uSturm: { value: 0 } },
    vertexShader: `attribute vec4 dat; uniform float uZeit, uPx, uSturm; uniform vec2 uWind; uniform vec3 uSonne; varying float vA; varying float vS;
      void main(){ vec3 p = position; float t; ${treibend
        ? `t = fract(dat.x + uZeit * 0.03 * dat.z); vec3 kiste = vec3(64.0, 7.0, 64.0); p += vec3(uWind.x, 0.0, uWind.y) * uZeit * (2.2 + dat.z * 2.4) + vec3(0.0, sin(uZeit * 0.4 + dat.x * 40.0) * 0.5, 0.0); p = mod(p - cameraPosition + kiste * 0.5, kiste) - kiste * 0.5 + cameraPosition; p.y += -2.2; vA = (0.016 + 0.1 * uSturm) * dat.w * (0.6 + 0.4 * sin(uZeit * 0.7 + dat.x * 31.0));`
        : `float boe = 0.5 + 0.5 * sin(uZeit * 0.55 + position.x * 0.045 + position.z * 0.06) * sin(uZeit * 0.21 + position.z * 0.02 + 1.7); t = fract(dat.x + uZeit * 0.22 * dat.z); p += vec3(uWind.x, 0.0, uWind.y) * t * 11.0 * dat.w; p.y += 0.15 + sin(t * 3.14159) * 0.75 * dat.w - t * t * 2.3; vA = sin(t * 3.14159) * (1.0 - t * 0.5) * smoothstep(0.25, 0.75, boe + uSturm) * 0.2;`}
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; vS = pow(max(dot(normalize(p - cameraPosition), uSonne), 0.0), 3.0); float ab = max(-mv.z, 0.3); vA *= smoothstep(0.6, 3.5, ab);
        gl_PointSize = min(dat.y * (${treibend ? '1.0' : '0.5 + 1.6 * t'}) * uPx / ab, 380.0); }`,
    fragmentShader: `precision highp float; varying float vA; varying float vS; uniform vec3 uNebel; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; float w = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(mix(uNebel * vec3(1.0, 0.86, 0.74), vec3(1.5, 0.8, 0.36), vS), w * w * vA); }` });
}

function sturmMaterial(sonne) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, uniforms: { uZeit: { value: 0 }, uNebel: { value: NEBEL }, uSonne: { value: sonne } },
    vertexShader: `varying vec3 vP; varying vec3 vW; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; varying vec3 vP; varying vec3 vW; uniform float uZeit; uniform vec3 uNebel, uSonne; ${GLSL_RAUSCH}
      void main(){ float az = atan(vP.z, vP.x), n = fbm(vec2(az * 9.0 + uZeit * 0.035, vP.y * 0.07 - uZeit * 0.05)), m = fbm(vec2(az * 23.0 - uZeit * 0.05, vP.y * 0.2 + n * 2.0));
        float yy = vP.y + 12.0, oben = 1.0 - smoothstep(3.0 + n * 9.0, 11.0 + n * 15.0, yy); vec3 c = dunst(normalize(vW - cameraPosition), uSonne, uNebel) * (0.62 + 0.5 * m) * vec3(1.0, 0.93, 0.86); gl_FragColor = vec4(c, oben * (0.62 + 0.3 * m)); }` });
}

// ---------------------------------------------------------------- Dinge: Felsen, Ruinen, Wrack
function leinwand(b, h, fn) { const c = document.createElement('canvas'); c.width = b; c.height = h; fn(c.getContext('2d'), b, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function felsGeometrie(saat) {
  // 2.000 Dreiecke je Fels (vorher 500): die Lagen brauchen die Aufloesung
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 9), 1e-4), P = g.attributes.position, z = zufall(saat), ox = z() * 50, oy = z() * 50, v = new THREE.Vector3();
  // Schichtung: waagerechte Lagen, leicht gewellt und geneigt. Jede Lage springt etwas vor oder zurueck (Baenke und Ueberhaenge), an den Lagerfugen ist der Stein ausgewittert.
  // aFels je Punkt: x = wie tief in der Fuge (dort liegt Sand), y = Hoehe in Lagen (Farbbaender im Material).
  const N = P.count, fels = new Float32Array(N * 2), lagen = 6 + Math.floor(z() * 3), vers = Array.from({ length: lagen + 3 }, () => (z() - 0.5) * 0.22);
  for (let i = 0; i < N; i++) { v.fromBufferAttribute(P, i); const n = v.clone().normalize(); let r = 0.74 + 0.46 * rausch(n.x * 1.6 + ox, n.y * 1.6 + n.z * 1.9 + oy) + 0.16 * rausch(n.x * 4.3 + oy, n.z * 4.3 + n.y * 3.7 + ox);
    const hy = (n.y * 0.5 + 0.5) * lagen + 0.55 * rausch(n.x * 2.1 + ox, n.z * 2.1 + oy) + n.x * 0.3, L = Math.floor(hy), f = hy - L, fuge = Math.max(0, 1 - Math.min(f, 1 - f) / 0.17), seite = 1 - Math.abs(n.y) ** 3;
    r *= 1 + (vers[Math.max(0, Math.min(lagen + 2, L + 1))] - fuge * fuge * 0.09) * seite;
    v.copy(n).multiplyScalar(r); v.y *= 0.74; if (v.y > 0.5) v.y = 0.5 + (v.y - 0.5) * 0.4;       // oben abgeflacht wie eine Tafel
    P.setXYZ(i, v.x, v.y, v.z); fels[i * 2] = fuge * seite; fels[i * 2 + 1] = hy / lagen; }
  g.setAttribute('aFels', new THREE.BufferAttribute(fels, 2)); g.computeVertexNormals(); return g;
}
// Sandstein: helle und rostige Baender je Lage, Sand in den Fugen und auf allem, was nach oben zeigt, dazu warmes Streiflicht von der tiefen Sonne (auch die Schattenseite glueht leicht nach)
function felsMaterial(stein, sonne) {
  const m = new THREE.MeshStandardMaterial({ map: stein, color: '#ffd9b4', roughness: 0.93 });
  m.onBeforeCompile = (sh) => { sh.uniforms.uSonne = { value: sonne.clone().normalize() };
    sh.vertexShader = 'attribute vec2 aFels; varying vec2 vFels; varying vec3 vFelsN; varying vec3 vFelsW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vFels = aFels; vec4 fw = vec4(transformed, 1.0); vec3 fn = objectNormal;
      #ifdef USE_INSTANCING
        fw = instanceMatrix * fw; fn = mat3(instanceMatrix) * fn;
      #endif
      vFelsW = (modelMatrix * fw).xyz; vFelsN = mat3(modelMatrix) * fn;`);
    sh.fragmentShader = 'uniform vec3 uSonne; varying vec2 vFels; varying vec3 vFelsN; varying vec3 vFelsW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 fN = normalize(vFelsN); float fLage = vFels.y * 7.0, fBand = step(0.5, fract(fLage * 0.5)), fFein = fract(fLage * 3.0);
      float fKorn = dot(diffuseColor.rgb, vec3(0.34));       // Helligkeit der Steintextur: bricht Baender und Sandkanten auf
      diffuseColor.rgb = (diffuseColor.rgb * 1.25 + 0.2) * mix(vec3(1.0, 0.8, 0.62), vec3(0.86, 0.56, 0.4), fBand) * (0.92 + 0.2 * smoothstep(0.0, 0.25, fFein) * smoothstep(1.0, 0.75, fFein));
      float fSand = max(smoothstep(0.3, 0.85, vFels.x), smoothstep(0.52, 0.9, fN.y + (fKorn - 0.3) * 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.6, 0.38) * (0.85 + fKorn * 0.5), fSand * 0.9);`)
      .replace('#include <opaque_fragment>', `{ vec3 fL = normalize(uSonne), fV = normalize(cameraPosition - vFelsW); float fHalb = dot(fN, fL) * 0.5 + 0.5, fStreif = pow(1.0 - max(dot(fN, fV), 0.0), 3.0) * smoothstep(-0.25, 0.5, dot(fN, fL));
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.55, 0.3) * (fHalb * fHalb * 0.42 + fStreif * 0.7); }
      #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'wueste-fels'; return m;
}

export function baueWueste(o) {
  const { B, umgebung, ton } = o, X = WUESTE_X, scene = new THREE.Scene(), gel = new Gelaende(), sonne = new THREE.Vector3(SONNE_B.x, SONNE_B.z, -SONNE_B.y), NEBEL_WEIT = [34, 300];
  scene.fog = new THREE.Fog(NEBEL, NEBEL_WEIT[0] + 20, NEBEL_WEIT[1] + 10);
  const himmel = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), himmelMaterial(sonne)); himmel.frustumCulled = false; himmel.renderOrder = -5; scene.add(himmel);
  const licht = new THREE.DirectionalLight('#ffa35c', 2.6); licht.position.copy(sonne).multiplyScalar(80).add(B(X, 0, 0)); licht.target.position.copy(B(X, 0, 0)); scene.add(licht, licht.target); scene.add(new THREE.HemisphereLight('#8f90cc', '#c98258', 1.15));
  // Tuer zurueck: ein einzelner weisser Rahmen im Sand
  const tz = gel.hB(X, 0) + 0.02, weiss = new THREE.MeshStandardMaterial({ color: '#f3f2ee', roughness: 0.55, envMap: umgebung, envMapIntensity: 0.3 });
  const block = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.42, 0.12), weiss); block.position.copy(B(X, -0.065, tz + 1.21 - 0.06)); scene.add(block);
  const sockel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 0.9), weiss); sockel.position.copy(B(X, 0.08, tz - 0.26)); scene.add(sockel);       // Schwelle, halb im Sand
  const tuer = new Tuer(scene, B, { ort: [X, 0, tz], normal: [0, 1], text: 'ARSENAL', farbe: '#bfe9ff', ton, umgebung, hell: true });
  const kreise = [[X, -0.07, 0.75]], fest = [block], luft = [], strahler = new THREE.Raycaster(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();       // Kreise in Blender: [x, y, radius]
  let sand = null, gegner = null, gebaut = false, spuren = null, spurNr = 0, zeit = 0, sturm = 0, windTon = null, altSchritt = -1, meldT = 0;

  // Kollision: Hoehe aus dem Raster, Kreise sperren, der Sandsturm bremst weich. Gleiche Schnittstelle wie Nav.
  const nav = {
    hoehe: (x, y) => gel.hB(x, y), flaecheBei: () => 'wueste', weg: () => null,
    bewege(p, dx, dy) {
      const r0 = Math.hypot(p.x - X, p.y); let x = p.x + dx, y = p.y + dy; const r1 = Math.hypot(x - X, y);
      if (r1 > RAND && r1 > r0) { const k = 1 - glatt(RAND, RAND_ENDE, r1), ax = (x - X) / r1, ay = y / r1, raus = dx * ax + dy * ay; x -= ax * raus * (1 - k); y -= ay * raus * (1 - k); }       // nach aussen wird jeder Schritt kuerzer, laengs und zurueck bleibt frei
      const steig = (gel.hB(x, y) - gel.hB(p.x, p.y)) / Math.max(1e-4, Math.hypot(x - p.x, y - p.y)); if (steig > 0.5) { const k = Math.max(0.3, 1 - (steig - 0.5) * 1.6); x = p.x + (x - p.x) * k; y = p.y + (y - p.y) * k; }       // steile Leeseite: der Sand gibt nach
      for (const c of kreise) { const ex = x - c[0], ey = y - c[1], d = Math.hypot(ex, ey), r = c[2] + 0.34; if (d < r && d > 1e-5) { x = c[0] + ex / d * r; y = c[1] + ey / d * r; } }
      return new THREE.Vector3(x, y, gel.hB(x, y));
    },
  };
  // Strahl gegen den Sand: Schritte so gross wie der Abstand zum Boden, dann eingrenzen
  function sandStrahl(o, d, max) {
    let t = 0, alt = 0; if (o.y < gel.hT(o.x, o.z)) return 0;
    for (let i = 0; i < 90 && t < max; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, frei = y - gel.hT(x, z);
      if (frei < 0.01) { let a = alt, b = t; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (o.y + d.y * m - gel.hT(o.x + d.x * m, o.z + d.z * m) > 0) a = m; else b = m; } return b; }
      alt = t; t += Math.max(0.25, frei * 0.6); if (d.y > 0 && y > 40) return null; }
    return null;
  }
  // ---------------------------------------------------------------- alles Schwere, erst beim ersten Betreten
  function baue() {
    gebaut = true; const z = zufall(77), stein = new THREE.TextureLoader().load('./assets/tex/bergfels.webp'), stahl = new THREE.TextureLoader().load('./assets/tex/stahl.webp'); for (const t of [stein, stahl]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
    stein.repeat.set(3, 2);
    // Felsen: drei Formen, je ein Becken
    const felsMat = felsMaterial(stein, sonne), nester = [[-22, 24, 7], [30, 52, 9], [-52, 66, 8], [58, -14, 7], [-44, -38, 9], [14, 118, 8], [84, 70, 7], [-96, 20, 8], [-8, -72, 6], [102, -52, 7], [-78, 104, 8], [44, -96, 7]], je = [[], [], []];
    for (const [nx, ny, anz] of nester) for (let i = 0; i < anz; i++) { const w = z() * 6.283, d = Math.sqrt(z()) * 9, gr = i === 0 ? 2.2 + z() * 1.8 : 0.35 + z() * z() * 1.6, bx = X + nx + Math.cos(w) * d, by = ny + Math.sin(w) * d; je[(z() * 3) | 0].push([bx, by, gr, z() * 6.283, 0.75 + z() * 0.6]); }
    je.forEach((liste, k) => { const netz = new THREE.InstancedMesh(felsGeometrie(11 + k * 5), felsMat, liste.length); liste.forEach(([bx, by, gr, dreh, hoch], i) => { const p = B(bx, by, gel.hB(bx, by) + gr * 0.12 * hoch); q1.setFromEuler(new THREE.Euler((z() - 0.5) * 0.5, dreh, (z() - 0.5) * 0.5)); m1.compose(p, q1, v1.set(gr, gr * hoch, gr)); netz.setMatrixAt(i, m1); if (gr > 0.7) { kreise.push([bx, by, gr * 0.78]); gel.aufbau(bx, -by, Math.max(0.9, gr * 0.8), gr * 0.62 * hoch); } }); netz.instanceMatrix.needsUpdate = true; netz.computeBoundingSphere(); scene.add(netz); fest.push(netz); });
    // Ruinen aus Kalkstein und ein Wrack: wenige Netze, je Material eins
    const steinT = [], metallT = [], teil = (liste, geo, bx, by, hoch, dreh = [0, 0, 0], sperr = 0, schattenH = 0) => { const g = geo.clone(); const gn = g.index ? g.toNonIndexed() : g; { const Pp = gn.attributes.position, Nn = gn.attributes.normal, U = gn.attributes.uv; for (let i = 0; i < Pp.count; i++) { const ax = Math.abs(Nn.getX(i)), ay = Math.abs(Nn.getY(i)), az = Math.abs(Nn.getZ(i)); if (ay > ax && ay > az) U.setXY(i, Pp.getX(i) * 0.4, Pp.getZ(i) * 0.4); else if (ax > az) U.setXY(i, Pp.getZ(i) * 0.4, Pp.getY(i) * 0.4); else U.setXY(i, Pp.getX(i) * 0.4, Pp.getY(i) * 0.4); } }       // Fugenbild in echter Groesse, bevor das Teil gedreht wird
      gn.applyMatrix4(m1.compose(B(bx, by, gel.hB(bx, by) + hoch), q1.setFromEuler(new THREE.Euler(dreh[0], dreh[1], dreh[2])), v1.set(1, 1, 1))); liste.push(gn); if (sperr) kreise.push([bx, by, sperr]); if (schattenH) gel.aufbau(bx, -by, Math.max(0.9, sperr), schattenH); };
    const kiste = (b, h, t) => new THREE.BoxGeometry(b, h, t), walze = (r, h, n = 14, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n);
    // Saeulenreihe: zwei tragen noch den Sturz, drei sind gebrochen, eine liegt
    { const ox = X - 30, oy = 44; [[0, 5.2], [3.4, 5.2], [6.8, 2.6], [10.2, 3.7], [13.6, 1.3]].forEach(([dx, h], i) => { teil(steinT, walze(0.52, h, 14, 0.44), ox + dx, oy, h / 2 - 0.3, [0, 0, (i - 2) * 0.012], 0.7, h); teil(steinT, kiste(1.5, 0.4, 1.5), ox + dx, oy, 0.0); if (h > 5) teil(steinT, kiste(1.3, 0.34, 1.3), ox + dx, oy, h - 0.2); });
      teil(steinT, kiste(5.2, 0.6, 1.2), ox + 1.7, oy, 5.4, [0, 0, 0], 0, 0); teil(steinT, walze(0.5, 3.6, 14, 0.44), ox + 9, oy - 3.4, 0.32, [Math.PI / 2 - 0.06, 0.5, 0], 0.9, 0.9); teil(steinT, walze(0.5, 1.4, 14, 0.46), ox + 12.6, oy - 2.2, 0.3, [Math.PI / 2, 1.9, 0.1], 0.7, 0.8); teil(steinT, kiste(2.4, 0.55, 1.1), ox + 5.5, oy + 2.6, 0.12, [0.1, 0.7, 0.16], 1.0, 0.6); }
    // Mauer mit Bogen: zwei Wangen, Sturz aus Keilsteinen, abgebrochene Verlaengerung
    { const ox = X + 36, oy = 28, w = 0.5; for (const [dx, b, h] of [[-4.2, 3.4, 4.4], [-1.3, 1.2, 4.9], [2.3, 1.2, 4.9], [5.0, 3.2, 3.1], [8.4, 3.0, 1.5]]) { const ax = ox + Math.cos(w) * dx, ay = oy + Math.sin(w) * dx; teil(steinT, kiste(b, h, 0.9), ax, ay, h / 2 - 0.4, [0, w, 0], 0, 0); for (let k = -b / 2 + 0.45; k <= b / 2 - 0.3; k += 0.9) { kreise.push([ox + Math.cos(w) * (dx + k), oy + Math.sin(w) * (dx + k), 0.55]); gel.aufbau(ox + Math.cos(w) * (dx + k), -(oy + Math.sin(w) * (dx + k)), 0.9, h - 0.4); } }
      for (let i = 0; i < 7; i++) { const a = Math.PI * (i + 0.5) / 7, dx = 0.5 + Math.cos(a) * 1.5; teil(steinT, kiste(0.78, 0.6, 0.95), ox + Math.cos(w) * dx, oy + Math.sin(w) * dx, 3.6 + Math.sin(a) * 1.5, [0, w, a - Math.PI / 2]); }
      teil(steinT, kiste(1.4, 0.7, 1.0), ox + 3, oy - 3.5, 0.15, [0.2, 1.1, 0.1], 0.8, 0.6); teil(steinT, kiste(0.9, 0.6, 0.8), ox - 2.5, oy - 2.8, 0.1, [0.3, 0.4, 0.3], 0.6, 0.5); }
    // Wrack: halb versunkener Rumpf mit Spanten, eine Tragflaeche ragt schraeg aus dem Sand
    { const ox = X + 8, oy = 84, rumpf = new THREE.CylinderGeometry(2.3, 1.5, 15, 18, 1, true, 0.5, Math.PI * 1.3); teil(metallT, rumpf, ox, oy, 0.4, [Math.PI / 2 - 0.1, 0.9, 0.5]);
      for (let i = 0; i < 6; i++) { const k = -6 + i * 2.4, r = 2.25 - (k + 7.5) * 0.045; teil(metallT, new THREE.TorusGeometry(r, 0.1, 6, 22, Math.PI * 1.25), ox + Math.sin(0.9) * k, oy - Math.cos(0.9) * k, 0.45 + k * 0.1, [0, 0.9, 0.9]); }
      teil(metallT, kiste(8.5, 0.22, 3.0), ox - 5.5, oy + 3.2, 1.9, [0.12, 0.45, 0.5], 0, 0); teil(metallT, kiste(3.2, 2.6, 0.2), ox + 7.5, oy - 6.2, 1.2, [0.2, 0.9, -0.2], 0, 0); teil(metallT, walze(0.85, 2.6, 16), ox - 9, oy - 4, 0.5, [1.3, 0.3, 0.4], 1.2, 1.2);
      for (let k = -6; k <= 6; k += 2) { kreise.push([ox + Math.sin(0.9) * k, oy - Math.cos(0.9) * k, 1.9]); gel.aufbau(ox + Math.sin(0.9) * k, -(oy - Math.cos(0.9) * k), 2.0, 2.3 + k * 0.1); } for (let k = 0; k < 4; k++) { kreise.push([ox - 3.5 - k * 1.5, oy + 2.2 + k * 0.7, 1.0]); gel.aufbau(ox - 3.5 - k * 1.5, -(oy + 2.2 + k * 0.7), 1.3, 1.2 + k * 0.6); } }
    // ein zweites Mauerstueck weit hinten als Marke
    { const ox = X - 64, oy = -24; teil(steinT, kiste(6, 3.6, 1.0), ox, oy, 1.4, [0.03, 2.1, 0], 0, 0); teil(steinT, kiste(2.2, 5.6, 1.0), ox - 2.6, oy + 4.4, 2.4, [0, 2.1, 0.02], 0, 0); teil(steinT, walze(0.6, 2.2, 12), ox + 4.5, oy - 2.5, 0.35, [1.5, 0.3, 0], 0.9, 0.9); for (let k = -4; k <= 3; k += 1.3) { kreise.push([ox + Math.cos(2.1) * k * -1, oy + Math.sin(2.1) * k, 0.7]); gel.aufbau(ox - Math.cos(2.1) * k, -(oy + Math.sin(2.1) * k), 1.0, 3.2); } }
    const fugen = leinwand(512, 512, (x, b, h) => { const zz = zufall(5); x.fillStyle = '#c9c9c9'; x.fillRect(0, 0, b, h); for (let r = 0; r < 8; r++) { let px = -(r % 2) * 50 - zz() * 30; while (px < b) { const w = 70 + zz() * 80, t = 150 + zz() * 90; x.fillStyle = `rgb(${t + 12},${t},${t - 14})`; x.fillRect(px + 2, r * 64 + 2, w - 4, 60); px += w; } }
      for (let i = 0; i < 1400; i++) { const t = zz() * 255; x.fillStyle = `rgba(${t},${t},${t},${0.03 + zz() * 0.07})`; x.fillRect(zz() * b, zz() * h, 1 + zz() * 5, 1 + zz() * 3); } for (let i = 0; i < 26; i++) { x.strokeStyle = 'rgba(40,30,25,.5)'; x.lineWidth = 1 + zz() * 1.5; x.beginPath(); let cx = zz() * b, cy = zz() * h; x.moveTo(cx, cy); for (let k = 0; k < 5; k++) { cx += (zz() - 0.5) * 50; cy += zz() * 40; x.lineTo(cx, cy); } x.stroke(); } });
    fugen.wrapS = fugen.wrapT = THREE.RepeatWrapping; fugen.anisotropy = 4; const ruine = new THREE.Mesh(mergeGeometries(steinT), new THREE.MeshStandardMaterial({ map: fugen, bumpMap: fugen, bumpScale: 2.2, color: '#d9a27c', roughness: 0.94 })), wrack = new THREE.Mesh(mergeGeometries(metallT), new THREE.MeshStandardMaterial({ map: stahl, color: '#b9816a', roughness: 0.62, metalness: 0.55, envMap: umgebung, envMapIntensity: 0.5, side: THREE.DoubleSide })); scene.add(ruine, wrack); fest.push(ruine, wrack);
    gel.aufbau(X, 0.07, 0.95, 2.5);       // die Tuer wirft auch einen Schatten
    // Sand: Netz aus dem Raster, Normalen aus den Nachbarn, Woelbung als Zeichen fuer den Kamm
    const G = gel.G, pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), kamm = new Float32Array(N * N), idx = new Uint32Array((N - 1) * (N - 1) * 6), kaemme = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, h = G[k], l = G[j * N + Math.max(0, i - 1)], r = G[j * N + Math.min(N - 1, i + 1)], u = G[Math.max(0, j - 1) * N + i], d = G[Math.min(N - 1, j + 1) * N + i];
      pos[k * 3] = X - HALB + i * ZELLE; pos[k * 3 + 1] = h; pos[k * 3 + 2] = -HALB + j * ZELLE; v1.set(l - r, 2 * ZELLE, u - d).normalize(); nor[k * 3] = v1.x; nor[k * 3 + 1] = v1.y; nor[k * 3 + 2] = v1.z; kamm[k] = Math.max(0, h - (l + r + u + d) / 4);
      if (kamm[k] > 0.14 && Math.hypot(pos[k * 3] - X, pos[k * 3 + 2]) < 175) kaemme.push(k); }
    let n = 0; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i, b = a + 1, c = a + N, d = c + 1; if (Math.abs(G[b] - G[c]) < Math.abs(G[a] - G[d])) { idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d; } else { idx[n++] = a; idx[n++] = c; idx[n++] = d; idx[n++] = a; idx[n++] = d; idx[n++] = b; } }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); sg.setAttribute('kamm', new THREE.BufferAttribute(kamm, 1)); sg.setIndex(new THREE.BufferAttribute(idx, 1)); sg.computeBoundingSphere();
    const st = new THREE.DataTexture(gel.backeSchatten(), gel.SN, gel.SN, THREE.RedFormat, THREE.UnsignedByteType); st.magFilter = st.minFilter = THREE.LinearFilter; st.needsUpdate = true;
    sand = new THREE.Mesh(sg, sandMaterial(sonne, st, NEBEL_WEIT)); sand.frustumCulled = false; scene.add(sand);
    // Sandfahnen an den Kaemmen
    { const anz = Math.min(o.mobil ? 900 : 2600, kaemme.length * 2), p = new Float32Array(anz * 3), dat = new Float32Array(anz * 4); for (let i = 0; i < anz; i++) { const k = kaemme[(z() * kaemme.length) | 0]; p[i * 3] = pos[k * 3] + (z() - 0.5) * 1.6; p[i * 3 + 1] = pos[k * 3 + 1]; p[i * 3 + 2] = pos[k * 3 + 2] + (z() - 0.5) * 1.6; dat.set([z(), 0.9 + z() * 1.8, 0.6 + z() * 0.8, 0.5 + Math.min(1.2, kamm[k] * 2.5)], i * 4); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('dat', new THREE.BufferAttribute(dat, 4)); const fahnen = new THREE.Points(g, luftMaterial(sonne, false)); fahnen.frustumCulled = false; fahnen.renderOrder = 4; scene.add(fahnen); luft.push(fahnen); }
    // treibender Staub um die Kamera
    { const anz = o.mobil ? 180 : 420, p = new Float32Array(anz * 3), dat = new Float32Array(anz * 4); for (let i = 0; i < anz; i++) { p[i * 3] = z() * 64; p[i * 3 + 1] = z() * z() * 7; p[i * 3 + 2] = z() * 64; dat.set([z(), 1.5 + z() * 3.5, z(), 0.4 + z() * 0.6], i * 4); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('dat', new THREE.BufferAttribute(dat, 4)); const staub = new THREE.Points(g, luftMaterial(sonne, true)); staub.frustumCulled = false; staub.renderOrder = 4; scene.add(staub); luft.push(staub); }
    // Sandsturm Wand am Rand der Welt
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(RAND_ENDE + 9, RAND_ENDE + 9, 40, 72, 1, true), sturmMaterial(sonne)); wand.position.copy(B(X, 0, 14)); wand.frustumCulled = false; wand.renderOrder = 3; scene.add(wand); luft.push(wand);
    // Fussspuren: ein Becken aus flachen Abdruecken, der aelteste wird ueberschrieben
    const st2 = leinwand(64, 128, (x, b, h) => { x.clearRect(0, 0, b, h); const g = x.createRadialGradient(b / 2, h / 2, 2, b / 2, h / 2, b / 2); g.addColorStop(0, 'rgba(40,18,10,.85)'); g.addColorStop(0.6, 'rgba(40,18,10,.6)'); g.addColorStop(1, 'rgba(40,18,10,0)'); x.fillStyle = g; x.save(); x.translate(b / 2, h / 2); x.scale(1, 1.9); x.beginPath(); x.arc(0, 0, b / 2, 0, 6.3); x.fill(); x.restore(); x.strokeStyle = 'rgba(255,214,160,.5)'; x.lineWidth = 3; x.beginPath(); x.ellipse(b / 2, h / 2 + 3, b * 0.36, h * 0.4, 0, 0.2, Math.PI - 0.2); x.stroke(); });
    const sq = new THREE.PlaneGeometry(1, 1); sq.rotateX(-Math.PI / 2); spuren = new THREE.InstancedMesh(sq, new THREE.MeshBasicMaterial({ map: st2, transparent: true, depthWrite: false, opacity: 0.62, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), o.mobil ? 90 : 260); spuren.frustumCulled = false; spuren.renderOrder = 1; m1.makeScale(0, 0, 0); for (let i = 0; i < spuren.count; i++) spuren.setMatrixAt(i, m1); scene.add(spuren);
    // Gegner
    gegner = new Gegner({ scene, gel, ton, hud: o.hud, ich: o.ich, blick: o.blick, waffen: o.waffen, umgebung, mobil: o.mobil, touch: o.touch, sonne, kreise, mitte: [X, 0], rand: RAND, spur, einstieg: () => zone.start, renderer: o.renderer }); zone.gegner = gegner; zone.ziele = gegner.ziele; gegner.lade();
  }
  // Abdruck im Sand: x, z in Three, gier = Blickrichtung, seite -1 links, +1 rechts
  function spur(x, z, gier, seite = 0, gross = 1) { if (!spuren) return; const s = Math.sin(gier), c = Math.cos(gier); x += c * seite * 0.11; z -= s * seite * 0.11; gel.normale(x, z, v2); q1.setFromUnitVectors(v1.set(0, 1, 0), v2).multiply(new THREE.Quaternion().setFromAxisAngle(v1, gier + seite * 0.12));
    m1.compose(v1.set(x, gel.hT(x, z) + 0.012, z), q1, v2.set(0.15 * gross, 1, 0.33 * gross)); spuren.setMatrixAt(spurNr, m1); spurNr = (spurNr + 1) % spuren.count; spuren.instanceMatrix.needsUpdate = true; }
  // Wind: Rauschen durch ein wanderndes Filter, Boeen ueber die Lautstaerke
  function wind(an) {
    const T = ton; if (!an) { if (windTon) { try { windTon.q.stop(); windTon.g.disconnect(); } catch (e) { } windTon = null; } return; }
    if (windTon || !T || !T.ctx || !T.an || T.ctx.state !== 'running') return; const c = T.ctx, b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = l * 3 + (Math.random() * 2 - 1) * 0.12; }
    const q = c.createBufferSource(), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain(); q.buffer = b; q.loop = true; f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.value = 420; f2.type = 'highpass'; f2.frequency.value = 90; g.gain.value = 0; q.connect(f); f.connect(f2); f2.connect(g); g.connect(T.aus); q.start(); windTon = { q, f, g };
  }
  const zone = {
    name: 'wueste', titel: 'Wüste', scene, nav, sperre: fest, boden: 'teppich', belichtung: 1.0, tonung: THREE.ACESFilmicToneMapping, bloom: [0.3, 0.75, 1.3], tuer, ziele: [], gel, gegner: null, kreise, start: tuer.ankunft(1.8),
    strahl(o, d, max) {
      let best = null; const ts = sandStrahl(o, d, max); if (ts !== null && ts < max) { const p = v1.copy(o).addScaledVector(d, ts); best = { t: ts, n: gel.normale(p.x, p.z, new THREE.Vector3()), mat: 'sand', farbe: SANDFARBE }; }
      strahler.set(o, d); strahler.far = best ? best.t : max; const t = strahler.intersectObjects(fest, false)[0]; if (t) { const n = t.face ? t.face.normal.clone().transformDirection(t.object.matrixWorld) : d.clone().negate(); if (n.dot(d) > 0) n.negate(); best = { t: t.distance, n, mat: t.object.material.metalness > 0.3 ? 'metall' : 'putz', farbe: t.object.userData.grund || t.object.material.color || null }; }
      if (gegner) { const g = gegner.strahl(o, d, best ? best.t : max); if (g) best = g; }
      return best;
    },
    update(dt, s) {
      zeit += dt; const kam = s.kamera; himmel.position.copy(kam.position); tuer.update(dt); if (!gebaut) return;
      if (kam.far < 400) { kam.far = 430; kam.updateProjectionMatrix(); }       // der Sand reicht weiter als die 170 m des Hauses
      const boden = gel.hT(kam.position.x, kam.position.z) + 0.25; if (kam.position.y < boden) { kam.position.y = boden; kam.updateMatrixWorld(true); }       // die Schulterkamera taucht nie in die Duene
      const ich = o.ich, r = Math.hypot(ich.pos.x - X, ich.pos.y); sturm += (glatt(RAND - 34, RAND_ENDE, r) - sturm) * Math.min(1, dt * 3);
      const px = innerHeight * (o.renderer ? o.renderer.getPixelRatio() : 1) / (2 * Math.tan(kam.fov * Math.PI / 360));
      sand.material.uniforms.uZeit.value = zeit; himmel.material.uniforms.uZeit.value = zeit; himmel.material.uniforms.uSturm.value = sturm; for (const l of luft) { const u = l.material.uniforms; u.uZeit.value = zeit; if (u.uPx) { u.uPx.value = px; u.uSturm.value = sturm; } }
      const nah = NEBEL_WEIT[0] * (1 - sturm * 0.8), fern = NEBEL_WEIT[1] * (1 - sturm * 0.78); sand.material.uniforms.uNah.value = nah; sand.material.uniforms.uFern.value = fern; scene.fog.near = nah + 20; scene.fog.far = fern + 10;
      if (sturm > 0.75 && o.hud && (meldT -= dt) <= 0) { meldT = 4; o.hud.melde('Sandsturm. Hier geht es nicht weiter', 2200); }
      // Spuren des Spielers bei jedem Fussaufsatz
      const K = ich.koerper; if (K && K.schrittNr !== altSchritt) { if (altSchritt >= 0 && !ich.sprungH) spur(ich.wurzel.position.x, ich.wurzel.position.z, ich.gier, K.schrittNr % 2 ? 1 : -1); altSchritt = K.schrittNr; }
      wind(true); if (windTon) { const t = ton.ctx.currentTime, boe = 0.5 + 0.5 * Math.sin(zeit * 0.55) * Math.sin(zeit * 0.21 + 1.7); windTon.g.gain.setTargetAtTime(0.05 + 0.07 * boe + 0.22 * sturm, t, 0.3); windTon.f.frequency.setTargetAtTime(330 + 380 * boe + 500 * sturm, t, 0.4); }
      if (gegner) gegner.update(dt, { kamera: kam, zeit });
    },
    betreten() { tuer.schliesse(); if (!gebaut) baue(); altSchritt = -1; if (gegner) gegner.start(); },
    verlassen() { wind(false); if (gegner) gegner.stop(); const kam = o.kam; if (kam && kam.far > 400) { kam.far = 170; kam.updateProjectionMatrix(); } },
  };
  return zone;
}
