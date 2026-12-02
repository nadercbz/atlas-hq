// Waffensystem (PLAN_ARSENAL.md, Phase 1). Waffen sind Daten: src/waffen_daten.js, ueberschrieben von assets/waffen/waffen.json, sobald es sie gibt.
// Der Code kennt nur fuenf Schussarten (einzel, dauer, rotation, flamme, strahl) und vier Arten nachzuladen (magazin, trommel, tank, zelle).
// Alle Bewegung laeuft im Code an den benannten Teilen des Modells (koerper, magazin, verschluss, abzug, laeufe, zelle, tank) und an der Hand:
// Ziehen, Wegstecken, Rueckstoss als Feder, Verschluss, Abzugsfinger, Nachladen in Schritten mit der linken Hand, Wiegen, Nachziehen, Rennen, Sprung.
// Modelle nach Vertrag: Lauf nach -Z, oben +Y, Ursprung am Griff der rechten Hand, Punkte muendung, griff_l, huelse, visier.
// Gibt es das GLB noch nicht, baut platzhalter() die Waffe aus Grundformen mit denselben Teilenamen und Punkten.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { WAFFEN, NACHLADEN } from './waffen_daten.js';

const GRAD = Math.PI / 180, AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const weich = (x) => x * x * (3 - 2 * x), fen = (k, a, b) => Math.min(1, Math.max(0, (k - a) / (b - a))), naeher = (dt, k) => 1 - Math.exp(-dt * k);
const TEILE = ['koerper', 'magazin', 'verschluss', 'abzug', 'laeufe', 'zelle', 'tank'], PUNKTE = ['muendung', 'griff_l', 'huelse', 'visier', 'zuendung'];
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), e1 = new THREE.Euler();
// Finger je Glied in Bogenmass (wie HAND in farbe.js): Griff der rechten Hand, Stuetze der linken, linke Hand mit Magazin.
// Je Waffe ueberschreibbar in den Daten (haende.r.pose, haende.l.pose), dort stehen nur die Finger, die abweichen.
const FINGER = {
  griff: { index: [0.25, 0.75, 0.35], middle: [1.25, 1.35, 0.7], ring: [1.3, 1.4, 0.75], pinky: [1.35, 1.45, 0.8], thumb: [[0.3, 0, 0], [0.25, 0, 0], [0.3, 0, 0]] },
  stuetze: { index: [0.95, 1.1, 0.7], middle: [1.0, 1.15, 0.75], ring: [1.05, 1.2, 0.8], pinky: [1.1, 1.25, 0.8], thumb: [[-0.12, 0, 0], [0.1, 0, 0], [0.12, 0, 0]] },
  halten: { index: [0.8, 1.0, 0.6], middle: [0.9, 1.1, 0.65], ring: [0.95, 1.15, 0.7], pinky: [1.0, 1.2, 0.7], thumb: [[0.1, 0, 0], [0.25, 0, 0], [0.3, 0, 0]] },
};
// Lage der Haende an der Waffe (Waffenraum: Lauf -Z, oben +Y, rechts +X). Je Hand:
//   ort    = wo die Mitte der Handflaeche liegt (rechts: ab Ursprung der Waffe, links: ab dem Punkt griff_l)
//   finger = Richtung, in die die gestreckten Finger zeigen, palme = Richtung, in die die Handflaeche schaut
//   arm    = Richtung des Unterarms vom Handgelenk weg (der Aermel laeuft dorthin aus dem Bild), das Handgelenk knickt dafuer bis MAX_GELENK
// Standard je Art, ueberschreibbar je Waffe in den Daten (haende: { r: {...}, l: {...}, lade: {...} }). lade = linke Hand, waehrend sie das Magazin fuehrt.
const LINKS_UNTEN = [-0.16, -0.5, 0.2], PALME = new THREE.Vector3(-0.024, 0.006, -0.07), MAX_GELENK = 1.2;       // PALME: Mitte der Handflaeche im Raum des Handmodells (Handgelenk im Ursprung)
const HAENDE = {
  kurz: { r: { ort: [0.03, 0.0, 0.02], finger: [-0.25, -0.2, -1], palme: [-1, 0, 0.2], arm: [0.35, -0.55, 0.75] }, l: { ort: [0, 0, 0], finger: [0.45, -0.1, -1], palme: [1, 0.35, 0.1], arm: [-0.45, -0.6, 0.65] }, lade: { finger: [0.1, 0.75, -0.65], palme: [1, 0, 0.1], arm: [-0.35, -0.75, 0.55] } },
  lang: { r: { ort: [0.03, 0.0, 0.02], finger: [-0.25, -0.2, -1], palme: [-1, 0, 0.2], arm: [0.4, -0.5, 0.75] }, l: { ort: [0, -0.03, 0], finger: [0.6, 0.1, -0.8], palme: [0.15, 1, 0], arm: [-0.5, -0.55, 0.65] }, lade: { finger: [0.1, 0.75, -0.65], palme: [1, 0, 0.1], arm: [-0.35, -0.75, 0.55] } },
};
// Haltung beim Nachladen in der Ich Ansicht (Zusatz zur Grundhaltung, je Waffe ueberschreibbar in halt.lade): ruhig, das Magazin bleibt im Bild
const LADEHALT = { ort: [-0.04, 0.06, 0.0], dreh: [0.28, 0.2, -0.42] };       // leicht angehoben, Muendung etwas hoch, die linke Seite mit dem Magazinschacht dreht sich zum Auge
// Third Person (Raum der Waffe am Drehpunkt in Schulterhoehe, Figur 1,70 m): ort = Griff ab Drehpunkt [rechts, hoch, vor], hoehe = Drehpunkt ueber dem Boden,
// handR und handL = wo die Faust der Figur liegt (Waffenraum, links zusaetzlich zum Ziel der linken Hand), griffL = Griffpunkt der linken Hand, dehn = wie weit sich ein Arm strecken darf,
// schraeg = Oberkoerper dreht die Waffenschulter zurueck, lade = [kipp, gier, roll] beim Nachladen
const TP = { kurz: { ort: [0.12, 0.08, 0.36], hoehe: 0.98, handR: [0.0, -0.02, 0.02], handL: [-0.03, 0, 0.02], dehn: 1.35, schraeg: 0.1, lade: [0.25, 0.1, -0.2] },
  lang: { ort: [0.23, 0.03, 0.24], hoehe: 0.98, handR: [0.03, -0.02, 0], handL: [-0.02, -0.03, 0], griffL: [0, 0.03, -0.14], dehn: 1.35, schraeg: 0.32, lade: [0.2, 0.1, -0.2] } };
const i1 = new THREE.Vector3(), i2 = new THREE.Vector3(), i3 = new THREE.Vector3(), i4 = new THREE.Vector3(), i5 = new THREE.Vector3(), i6 = new THREE.Vector3(), i7 = new THREE.Vector3();
const qh = new THREE.Quaternion(), qg = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vd = new THREE.Vector3();
// Drehung einer Hand aus zwei Richtungen. Handmodell: Finger -Z, Daumen +Y, Handflaeche -X (die linke ist gespiegelt: Handflaeche +X).
function handQuat(finger, palme, links, aus) { const z = va.set(finger[0], finger[1], finger[2]).normalize().negate(), x = vb.set(palme[0], palme[1], palme[2]); if (!links) x.negate(); x.addScaledVector(z, -x.dot(z)).normalize(); vc.crossVectors(z, x); return aus.setFromRotationMatrix(m1.makeBasis(x, vc, z)); }
// Hand setzen: Handflaeche an den Punkt, Drehung q. Der Unterarm bekommt seine eigene Richtung, das Handgelenk gleicht aus (Knochen hand).
function setzeHand(hand, punkt, q, arm, links) {
  const s = hand.szene; va.copy(PALME); if (links) va.x = -va.x; s.position.copy(punkt).sub(va.applyQuaternion(q)); qg.identity();
  if (arm && hand.K.hand) { vb.set(arm[0], arm[1], arm[2]).normalize().applyQuaternion(qb.copy(q).invert()); qg.setFromUnitVectors(AZ, vb); const w = 2 * Math.acos(Math.min(1, Math.abs(qg.w))); if (w > MAX_GELENK) qg.slerp(qb.identity(), 1 - MAX_GELENK / w); }
  s.quaternion.copy(q).multiply(qg);
  if (hand.K.hand) { qb.copy(qg).invert(); if (links) { qb.y = -qb.y; qb.z = -qb.z; } hand.K.hand.quaternion.copy(hand.ruhe.hand).multiply(q2.copy(hand.welt).invert().multiply(qb).multiply(hand.welt)); }
}
// Weg des neuen Magazins je Art: fern = wo die Hand es herholt, ein = Strecke des Einschiebens (beides relativ zur Ruhelage des Teils)
const LADEWEG = { magazin: { fern: [-0.07, -0.36, 0.08], ein: [0, -0.1, 0.02] }, trommel: { fern: [-0.36, -0.3, 0.1], ein: [-0.14, 0, 0] }, tank: { fern: [-0.1, -0.4, 0.1], ein: [0, -0.1, 0] }, zelle: { fern: [-0.08, -0.36, 0.08], ein: [0, -0.09, 0] } };

// ---------------------------------------------------------------- Daten und Modelle
export async function ladeWaffenDaten() {
  const liste = WAFFEN.map(w => ({ ...w, werte: { ...w.werte }, rueck: { ...w.rueck }, halt: { ...w.halt } })); let json = false;
  try {
    const r = await fetch('./assets/waffen/waffen.json', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(), arr = Array.isArray(j) ? j : (j.waffen || Object.values(j)); json = true;
      for (const e of arr) { const w = liste.find(x => x.id === e.id); if (!w) continue; for (const k in e) { if (['werte', 'rueck', 'halt'].includes(k) && e[k] && typeof e[k] === 'object') Object.assign(w[k], e[k]); else w[k] = e[k]; } if (e.bewegung && e.bewegung.verschluss && e.bewegung.verschluss.weg) w.verschlussWeg = e.bewegung.verschluss.weg; const lt = e.bewegung && e.bewegung[e.nachladen_teil || NACHLADEN[w.nachladen].teil]; if (lt && lt.weg) w.ladeEin = lt.achse.map(a => a * lt.weg * 0.85); w.echt = true; }
      for (const w of liste) w.echt = true; }       // fehlt eine Waffe in der Liste, wird ihr GLB trotzdem versucht
  } catch (e) { }
  return { liste, json };
}
const matCache = {};
function mat(o, umgebung) { const k = JSON.stringify(o); if (!matCache[k]) matCache[k] = new THREE.MeshStandardMaterial({ color: o.f || '#888', roughness: o.g ?? 0.5, metalness: o.m ?? 0, envMap: umgebung, envMapIntensity: 0.9, emissive: o.e || '#000', emissiveIntensity: o.e ? 1.6 : 0 }); return matCache[k]; }
// Platzhalter aus Grundformen: gleiche Teilenamen, gleiche Drehpunkte, gleiche Punkte wie das spaetere Modell
export function platzhalter(def, umgebung) {
  const g = new THREE.Group(); g.name = def.id; const teile = {};
  for (const [teil, art, masse, ort, o = {}] of def.form) {
    if (!teile[teil]) { const t = teile[teil] = new THREE.Group(); t.name = teil; t.position.set(...(def.achsen[teil] || [0, 0, 0])); g.add(t); }
    let geo; if (art === 'q') geo = new THREE.BoxGeometry(...masse); else { geo = new THREE.CylinderGeometry(masse[0], masse[0], masse[1], 18); geo.rotateX(Math.PI / 2); }
    const m = new THREE.Mesh(geo, mat({ f: o.f, g: o.g, m: o.m, e: o.e }, umgebung)); m.position.set(...ort); if (o.r) m.rotation.set(...o.r); teile[teil].add(m);
  }
  for (const n in def.punkte) { const p = new THREE.Object3D(); p.name = n; p.position.set(...def.punkte[n]); g.add(p); }
  return g;
}
function findeTeile(modell, def) {
  const teile = {}, punkte = {}; modell.traverse(o => { for (const n of TEILE) if (!teile[n] && o.name && (o.name === n || o.name.startsWith(n + '_') || o.name.startsWith(n + '.'))) teile[n] = o; for (const n of PUNKTE) if (!punkte[n] && o.name && (o.name === n || o.name.startsWith(n + '_') || o.name.startsWith(n + '.'))) punkte[n] = o; if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  for (const n in def.punkte) if (!punkte[n]) { const p = new THREE.Object3D(); p.name = n; p.position.set(...def.punkte[n]); modell.add(p); punkte[n] = p; }      // fehlende Punkte aus den Daten ergaenzen
  return { teile, punkte };
}

// ---------------------------------------------------------------- Teilchen: Funken und Flammen (additiv), Staub, Rauch und Dampf (weich)
class Teilchen {
  constructor(n, additiv) {
    this.n = n; this.z = 0; this.lebt = 0; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.f = new Float32Array(n * 3); this.d = new Float32Array(n * 3);
    this.alt = new Float32Array(n); this.leben = new Float32Array(n); this.g0 = new Float32Array(n); this.g1 = new Float32Array(n); this.grav = new Float32Array(n); this.zug = new Float32Array(n); this.halt = new Float32Array(n).fill(1e9); this.weg = new Float32Array(n);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); geo.setAttribute('farbe', new THREE.BufferAttribute(this.f, 3)); geo.setAttribute('dat', new THREE.BufferAttribute(this.d, 3));
    this.mat = new THREE.ShaderMaterial({ uniforms: { uPx: { value: 800 } }, transparent: true, depthWrite: false, blending: additiv ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 farbe; attribute vec3 dat; uniform float uPx; varying vec3 vF; varying float vA; varying float vK;
        void main(){ vF = farbe; vA = dat.z; vK = dat.x; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = dat.z > 0.0 ? min(dat.y * uPx / max(-mv.z, 0.05), 420.0) : 0.0; }`,
      fragmentShader: additiv ? `precision highp float; varying vec3 vF; varying float vA; varying float vK; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; float s = smoothstep(0.5, 0.05, d);
          vec3 c = vF * mix(vec3(1.7, 1.35, 0.9), vec3(0.9, 0.22, 0.04), smoothstep(0.0, 0.85, vK)); gl_FragColor = vec4(c * s * s * vA, 1.0); }`
        : `precision highp float; varying vec3 vF; varying float vA; varying float vK; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vF, min(1.0, smoothstep(0.5, 0.0, d) * vA * 1.7)); }` });
    this.netz = new THREE.Points(geo, this.mat); this.netz.frustumCulled = false; this.netz.visible = false; this.netz.renderOrder = additiv ? 6 : 5;
  }
  // o: leben, g0, g1 (Groesse Anfang und Ende in m), farbe [r, g, b], grav, zug, halt (Strecke bis zur Wand, danach haftet das Teilchen)
  neu(p, v, o) { const i = this.z; this.z = (this.z + 1) % this.n; const k = i * 3; this.p[k] = p.x; this.p[k + 1] = p.y; this.p[k + 2] = p.z; this.v[k] = v.x; this.v[k + 1] = v.y; this.v[k + 2] = v.z; this.f.set(o.farbe, k);
    this.alt[i] = 0; this.leben[i] = o.leben; this.g0[i] = o.g0; this.g1[i] = o.g1; this.grav[i] = o.grav ?? 0; this.zug[i] = o.zug ?? 0; this.halt[i] = o.halt ?? 1e9; this.weg[i] = 0; this.lebt = Math.max(this.lebt, o.leben + 0.1); this.netz.visible = true; }
  update(dt, px) {
    if (!this.netz.visible) return; this.lebt -= dt; if (this.lebt <= 0) { this.netz.visible = false; this.d.fill(0); this.netz.geometry.attributes.dat.needsUpdate = true; return; } this.mat.uniforms.uPx.value = px;
    for (let i = 0; i < this.n; i++) { const L = this.leben[i]; if (L <= 0) continue; const k = i * 3; this.alt[i] += dt; const a = this.alt[i] / L; if (a >= 1) { this.leben[i] = 0; this.d[k + 2] = 0; continue; }
      const z = Math.exp(-this.zug[i] * dt); this.v[k] *= z; this.v[k + 1] = this.v[k + 1] * z - this.grav[i] * dt; this.v[k + 2] *= z; const sx = this.v[k] * dt, sy = this.v[k + 1] * dt, sz = this.v[k + 2] * dt;
      this.p[k] += sx; this.p[k + 1] += sy; this.p[k + 2] += sz; this.weg[i] += Math.hypot(sx, sy, sz);
      if (this.weg[i] > this.halt[i]) { this.halt[i] = 1e9; this.v[k] *= 0.06; this.v[k + 2] *= 0.06; this.v[k + 1] = 0.5 + Math.random() * 0.6; this.zug[i] = 2.5; this.grav[i] = -0.6; this.leben[i] = this.alt[i] + 0.6 + Math.random() * 0.7; this.g1[i] *= 1.25; }      // an der Flaeche: bleibt kurz haften und zuengelt hoch
      this.d[k] = a; this.d[k + 1] = this.g0[i] + (this.g1[i] - this.g0[i]) * Math.sqrt(a); this.d[k + 2] = Math.min(1, a * 9) * (1 - a) * (1 - a * a * 0.5); }
    const A = this.netz.geometry.attributes; A.position.needsUpdate = true; A.dat.needsUpdate = true; A.farbe.needsUpdate = true;
  }
  leeren() { this.leben.fill(0); this.d.fill(0); this.lebt = 0; this.netz.visible = false; }
}
function leinwand(n, fn) { const c = document.createElement('canvas'); c.width = c.height = n; fn(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

// ---------------------------------------------------------------- Waffen
export class Waffen {
  // o: renderer, kam (Ich Kamera), ton, ich (Figur), blick, umgebung, hud, zone() liefert die aktive Zone, mobil
  constructor(o) {
    Object.assign(this, o); this.liste = []; this.akt = null; this.wunsch = null; this.zust = 'frei'; this.heb = 0; this.zeit = 0; this.feuer = false; this.feuerAlt = false; this.rest = 0; this.kamRest = 0; this.sicht = 0; this.sichtBasis = 62;
    this.streu = 0; this.schwung = new THREE.Vector2(); this.altGier = null; this.altNeig = 0; this.renn = 0; this.luft = 0; this.luftV = 0; this.altSprung = 0; this.zug = 0; this.modus = 'iso'; this.geh = 0; this.blitzT = 9; this.flimmer = { staerke: 0, x: 0.5, y: 0.5 };
    this.feder = {}; for (const n of ['z', 'y', 'kipp', 'gier', 'roll']) this.feder[n] = { x: 0, v: 0 };
    this.fp = new THREE.Group(); this.fp.name = 'waffe_fp'; this.kam.add(this.fp); this.halter = new THREE.Group(); this.fp.add(this.halter); this.fp.visible = false;
    this.tp = new THREE.Group(); this.tp.name = 'waffe_tp'; this.tp.visible = false; this.ich.wurzel.add(this.tp);
    this.links = { ort: new THREE.Vector3(...LINKS_UNTEN), ziel: new THREE.Vector3(...LINKS_UNTEN), pose: 'stuetze', mix: 0 };
    this.herde = []; this.baueFx(); this.schleifen = {}; this.tonSperre = {}; this.fallteile = []; this.fallNr = 0;
  }
  get aktiv() { return this.akt || this.wunsch; }
  get bereit() { return this.zust === 'bereit'; }

  async lade() {
    const { liste, json } = await ladeWaffenDaten(); this.json = json; const lader = new GLTFLoader();
    for (const def of liste) {
      let modell = null; if (def.echt && def.glb) { try { modell = (await lader.loadAsync('./assets/waffen/' + def.glb)).scene; } catch (e) { modell = null; } }
      const echt = !!modell; if (!modell) modell = platzhalter(def, this.umgebung); else modell.traverse(o => { if (o.isMesh && o.material && 'envMapIntensity' in o.material) { o.material.envMap = this.umgebung; o.material.envMapIntensity = 1.25; } }); const { teile, punkte } = findeTeile(modell, def);
      const w = { def, modell, teile, punkte, echt, ruhe: {}, mun: def.werte.magazin, besitz: false, offen: false, vT: 9, ladeT: null, ladeMarke: {}, drall: 0, hitze: 0, glueh: 0, rauch: 0, ueberhitzt: false, auf: 0, strahlAn: false, flammeAn: false, takt: 0 };
      for (const n in teile) w.ruhe[n] = { p: teile[n].position.clone(), q: teile[n].quaternion.clone() };
      if (def.schussart === 'flamme') { const z = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texGlut, color: new THREE.Color(0.5, 0.75, 1.6), blending: THREE.AdditiveBlending, depthWrite: false })); z.scale.setScalar(0.035); (punkte.zuendung || punkte.muendung).add(z); w.zuend = z; }
      if (teile.laeufe) { w.gluehMat = []; teile.laeufe.traverse(x => { if (x.isMesh) { x.material = x.material.clone(); w.gluehMat.push(x.material); } }); }
      this.liste.push(w);
    }
    this.ladeHaende(lader); return this.liste;
  }
  ladeHaende(lader) {
    lader.load('./assets/figuren/hand.glb', (g) => {
      const mache = (szene, spiegeln) => { const K = {}, ruhe = {}; szene.traverse(o => { if (o.name) K[o.name] = o; if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } }); for (const n in K) ruhe[n] = K[n].quaternion.clone(); szene.updateMatrixWorld(true); const welt = K.hand ? K.hand.getWorldQuaternion(new THREE.Quaternion()).premultiply(szene.getWorldQuaternion(new THREE.Quaternion()).invert()) : new THREE.Quaternion(); if (K.forearm) { let am = null; szene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m && /aermel/i.test(m.name || '')) am = m; }); const mm = am ? am.clone() : new THREE.MeshStandardMaterial({ color: '#cabfa6', roughness: 0.8 }); mm.vertexColors = false; if (am) mm.color.multiplyScalar(0.88);
        const zg = new THREE.CylinderGeometry(0.064, 0.047, 0.66, 18, 1, false); zg.rotateX(Math.PI / 2); zg.translate(0, 0.011, 0.61); const zm = new THREE.Mesh(zg, mm); zm.name = 'aermel_lang'; zm.frustumCulled = false; szene.add(zm); K.forearm.attach(zm); }       // der Aermel des Modells endet nach 31 cm: verlaengert, damit er immer aus dem Bild laeuft
      if (spiegeln) szene.scale.x = -1; this.halter.add(szene); return { szene, K, ruhe, welt }; };
      this.handR = mache(g.scene, false);
      try { this.handL = mache(SkeletonUtils.clone(g.scene), true); } catch (e) { this.handL = null; }
    }, undefined, () => { });
  }
  finger(hand, a, b, mix, extra = 0) {
    if (!hand) return; const K = hand.K, P = typeof a === 'string' ? FINGER[a] : a, Z = (typeof b === 'string' ? FINGER[b] : b) || P, t = this.zeit;
    const setz = (n, x, y = 0, z = 0) => { const k = K[n]; if (!k) return; e1.set(x, y, z); k.quaternion.copy(hand.ruhe[n]).multiply(q1.setFromEuler(e1)); };
    ['index', 'middle', 'ring', 'pinky'].forEach((f, i) => { for (let j = 0; j < 3; j++) setz(f + '_' + (j + 1), P[f][j] + (Z[f][j] - P[f][j]) * mix + (i === 0 ? extra * (j === 0 ? 0.25 : j === 1 ? 1 : 0.6) : 0) + Math.sin(t * (1.1 + i * 0.3) + i * 2 + j) * 0.012); });
    for (let j = 0; j < 3; j++) setz('thumb_' + (j + 1), P.thumb[j][0] + (Z.thumb[j][0] - P.thumb[j][0]) * mix, P.thumb[j][1] + (Z.thumb[j][1] - P.thumb[j][1]) * mix, P.thumb[j][2] + (Z.thumb[j][2] - P.thumb[j][2]) * mix);
  }

  // ------------------------------------------------------------ Effekte: Becken fuer Huelsen, Leuchtspuren, Einschussloecher, Muendungsfeuer, Strahl
  baueFx() {
    const fx = this.fx = new THREE.Group(); fx.name = 'waffen_fx'; const null4 = new THREE.Matrix4().makeScale(0, 0, 0);
    this.glut = new Teilchen(this.mobil ? 260 : 620, true); this.dunst = new Teilchen(this.mobil ? 180 : 460, false); fx.add(this.dunst.netz, this.glut.netz);
    this.texGlut = leinwand(64, (x, n) => { const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); });
    const becken = (geo, m, n) => { const i = new THREE.InstancedMesh(geo, m, n); i.frustumCulled = false; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let k = 0; k < n; k++) i.setMatrixAt(k, null4); fx.add(i); return i; };
    // Huelsen
    const HN = this.hN = 36; { const g = new THREE.CylinderGeometry(1, 1, 1, 10); g.rotateX(Math.PI / 2); this.huelsen = becken(g, new THREE.MeshStandardMaterial({ color: '#d4a548', metalness: 1, roughness: 0.28, envMap: this.umgebung }), HN); }
    this.hp = new Float32Array(HN * 3); this.hv = new Float32Array(HN * 3); this.hq = Array.from({ length: HN }, () => new THREE.Quaternion()); this.hw = Array.from({ length: HN }, () => new THREE.Vector3()); this.hl = new Float32Array(HN); this.hg = new Float32Array(HN * 2); this.hb = new Uint8Array(HN); this.hz = 0;
    // Leuchtspuren
    this.sN = 14; this.spuren = becken(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), this.sN); this.sl = new Float32Array(this.sN); this.sm = Array.from({ length: this.sN }, () => new THREE.Matrix4()); this.sz = 0;
    // Einschussloecher und Brandspuren als Aufkleber
    const lochTex = leinwand(128, (x, n) => { const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.16, 'rgba(255,255,255,1)'); g.addColorStop(0.24, 'rgba(255,255,255,.55)'); g.addColorStop(0.55, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n);
      x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 1.5; for (let i = 0; i < 7; i++) { const w = Math.random() * 6.283, r = n * (0.14 + Math.random() * 0.2); x.beginPath(); x.moveTo(n / 2 + Math.cos(w) * n * 0.08, n / 2 + Math.sin(w) * n * 0.08); x.lineTo(n / 2 + Math.cos(w + 0.2) * r, n / 2 + Math.sin(w + 0.2) * r); x.stroke(); } });
    this.lN = this.mobil ? 48 : 110; this.loecher = becken(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: lochTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), this.lN); this.lz = 0; this.loecher.renderOrder = 2;
    for (let i = 0; i < this.lN; i++) this.loecher.setColorAt(i, new THREE.Color(0, 0, 0));
    // Muendungsfeuer: drei Flaechen mit Sternform, jedes Mal anders gedreht und gross, dazu ein Lichtblitz
    const stern = leinwand(128, (x, n) => { x.translate(n / 2, n / 2); for (let i = 0; i < 9; i++) { const w = i / 9 * 6.283 + Math.random() * 0.4, l = n * (0.2 + Math.random() * 0.28), b = n * (0.03 + Math.random() * 0.05); const g = x.createLinearGradient(0, 0, Math.cos(w) * l, Math.sin(w) * l); g.addColorStop(0, 'rgba(255,245,215,1)'); g.addColorStop(0.5, 'rgba(255,170,70,.75)'); g.addColorStop(1, 'rgba(255,90,20,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(-Math.sin(w) * b, Math.cos(w) * b); x.lineTo(Math.cos(w) * l, Math.sin(w) * l); x.lineTo(Math.sin(w) * b, -Math.cos(w) * b); x.fill(); }
      const g = x.createRadialGradient(0, 0, 0, 0, 0, n * 0.2); g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, n * 0.2, 0, 6.3); x.fill(); });
    this.blitz = new THREE.Group(); this.blitzMat = new THREE.MeshBasicMaterial({ map: stern, color: new THREE.Color(3, 2.4, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.blitzMat); if (i === 0) { p.rotation.y = Math.PI / 2; p.position.z = -0.32; } if (i === 1) { p.rotation.x = Math.PI / 2; p.position.z = -0.32; } this.blitz.add(p); }      // zwei Zungen laengs, eine Blume von vorn
    this.blitz.visible = false; this.blitz.renderOrder = 7;
    this.licht = new THREE.PointLight('#ffc27a', 0, 11, 1.6); fx.add(this.licht);
    // Strahl: Kern und Schein, Schein am Einschlag, Aufladen an der Muendung
    const zyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); zyl.rotateX(Math.PI / 2); zyl.translate(0, 0, 0.5);       // lookAt richtet +Z auf das Ziel
    this.strahlKern = new THREE.Mesh(zyl, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4.4, 4.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.strahlSchein = new THREE.Mesh(zyl, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.1, 1.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    const sp = (c) => new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texGlut, color: c, blending: THREE.AdditiveBlending, depthWrite: false })); this.strahlEnde = sp(new THREE.Color(1.2, 2.6, 3.2)); this.strahlStart = sp(new THREE.Color(1.2, 2.6, 3.2));
    { const k = new THREE.CylinderGeometry(0.13, 0.016, 1, 14, 6, true); k.rotateX(Math.PI / 2); k.translate(0, 0, 0.5); this.flammKern = new THREE.Mesh(k, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.25, 0.3), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); this.flammInnen = new THREE.Mesh(k, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 1.4), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); }
    for (const o of [this.strahlKern, this.strahlSchein, this.strahlEnde, this.strahlStart, this.flammKern, this.flammInnen]) { o.visible = false; o.frustumCulled = false; o.renderOrder = 7; fx.add(o); }
  }
  // Zone gewechselt: Effekte ziehen um, alte Spuren verschwinden
  szene(scene) { scene.add(this.fx); this.glut.leeren(); this.dunst.leeren(); const null4 = new THREE.Matrix4().makeScale(0, 0, 0); for (const b of [this.huelsen, this.spuren, this.loecher]) { for (let i = 0; i < b.count; i++) b.setMatrixAt(i, null4); b.instanceMatrix.needsUpdate = true; } this.hl.fill(0); this.sl.fill(0); for (const f of this.fallteile) f.o.removeFromParent(); this.fallteile.length = 0; this.herde.length = 0; this.stoppeSchleifen(); }

  // ------------------------------------------------------------ Toene, alle erzeugt (ton.ctx wie in farbe.js)
  tonAn() { const T = this.ton; return T && T.ctx && T.an && T.ctx.state === 'running'; }
  rauschQuelle() { const c = this.ton.ctx; if (!this.rb || this.rb.sampleRate !== c.sampleRate) { this.rb = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.rb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const q = c.createBufferSource(); q.buffer = this.rb; return q; }
  raus(g, hall = 0.4) { const T = this.ton; g.connect(T.aus); if (hall > 0 && T.hall) { const h = T.ctx.createGain(); h.gain.value = hall; g.connect(h); h.connect(T.hall); } }
  rausch(t, dauer, typ, f0, f1, laut, Q = 1, hall = 0.4) { const c = this.ton.ctx, q = this.rauschQuelle(), f = c.createBiquadFilter(), g = c.createGain(); f.type = typ; f.Q.value = Q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dauer); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, laut), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer); q.connect(f); f.connect(g); this.raus(g, hall); q.start(t, Math.random() * 0.5, dauer + 0.02); }
  welle(t, dauer, form, f0, f1, laut, hall = 0.3) { const c = this.ton.ctx, o = c.createOscillator(), g = c.createGain(); o.type = form; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dauer); g.gain.setValueAtTime(Math.max(0.0002, laut), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer); o.connect(g); this.raus(g, hall); o.start(t); o.stop(t + dauer + 0.02); }
  klang(art, laut = 1, def = null) {
    if (!this.tonAn()) return; const t = this.ton.ctx.currentTime; if (this.tonSperre[art] && t - this.tonSperre[art] < 0.045 && art !== 'schuss') return; this.tonSperre[art] = t; const z = 0.94 + Math.random() * 0.12;
    if (art === 'schuss') { const T = def.ton; this.rausch(t, T.lang, 'bandpass', T.hoch * 2.2 * z, T.hoch * 0.3, 0.6 * T.laut * laut, 0.8, 0.5); this.rausch(t, T.lang * 1.8, 'lowpass', T.hoch, 180, 0.45 * T.laut * laut, 0.7, 0.6); this.welle(t, T.lang * 0.9, 'sine', T.tief * 2.2 * z, T.tief * 0.5, 0.6 * T.laut * laut, 0.25); this.welle(t, 0.02, 'square', 2400 * z, 900, 0.06 * laut, 0); }
    else if (art === 'klick') { this.welle(t, 0.03, 'square', 1900 * z, 900, 0.07 * laut, 0.1); this.rausch(t, 0.03, 'highpass', 3000, 2000, 0.12 * laut, 1, 0.1); }
    else if (art === 'griff') this.rausch(t, 0.16, 'bandpass', 500, 1400, 0.1 * laut, 0.6, 0.15);
    else if (art === 'loesen') { this.welle(t, 0.04, 'square', 1300 * z, 500, 0.08 * laut, 0.1); this.rausch(t + 0.01, 0.1, 'bandpass', 2600, 900, 0.16 * laut, 1.2, 0.2); }
    else if (art === 'einsetzen') { this.welle(t, 0.06, 'triangle', 240 * z, 110, 0.32 * laut, 0.2); this.rausch(t, 0.05, 'bandpass', 3400, 1500, 0.2 * laut, 1.4, 0.2); this.welle(t + 0.035, 0.03, 'square', 2100, 1200, 0.07 * laut, 0.1); }
    else if (art === 'zurueck') { this.rausch(t, 0.09, 'bandpass', 1800, 3600, 0.18 * laut, 1.6, 0.2); this.welle(t + 0.07, 0.03, 'square', 1500, 800, 0.06 * laut, 0.1); }
    else if (art === 'vor') { this.rausch(t, 0.05, 'bandpass', 4200, 1600, 0.26 * laut, 1.5, 0.25); this.welle(t + 0.02, 0.05, 'triangle', 330 * z, 150, 0.3 * laut, 0.2); }
    else if (art === 'zisch') this.rausch(t, 0.32, 'highpass', 2400, 5200, 0.14 * laut, 0.7, 0.2);
    else if (art === 'summen') { this.welle(t, 0.45, 'sawtooth', 110, 440, 0.06 * laut, 0.3); this.welle(t, 0.45, 'sine', 660, 1760, 0.05 * laut, 0.4); }
    else if (art === 'huelse') { this.welle(t, 0.09, 'sine', 3900 * z, 3500 * z, 0.035 * laut, 0.5); this.welle(t, 0.05, 'sine', 5800 * z, 5400 * z, 0.02 * laut, 0.5); }
    else if (art === 'magboden') { this.welle(t, 0.07, 'triangle', 300 * z, 120, 0.2 * laut, 0.4); this.rausch(t, 0.06, 'bandpass', 2200, 800, 0.14 * laut, 1, 0.4); }
    else if (art === 'putz') { this.rausch(t, 0.09, 'lowpass', 1800 * z, 300, 0.26 * laut, 0.7, 0.7); this.welle(t, 0.05, 'sine', 170, 70, 0.14 * laut, 0.4); }
    else if (art === 'metall') { this.welle(t, 0.28, 'sine', 2300 * z, 2250 * z, 0.09 * laut, 0.8); this.welle(t, 0.2, 'sine', 3650 * z, 3600 * z, 0.05 * laut, 0.8); this.rausch(t, 0.03, 'highpass', 4000, 3000, 0.16 * laut, 1, 0.5); }
    else if (art === 'ziehen') { this.rausch(t, 0.2, 'bandpass', 700, 2200, 0.1 * laut, 0.6, 0.15); this.welle(t + 0.16, 0.03, 'square', 1700 * z, 900, 0.05 * laut, 0.1); }
    else if (art === 'weg') this.rausch(t, 0.18, 'bandpass', 1800, 500, 0.08 * laut, 0.6, 0.15);
    else if (art === 'heiss') { this.rausch(t, 0.7, 'highpass', 3000, 6500, 0.2 * laut, 0.7, 0.4); this.welle(t, 0.3, 'sawtooth', 500, 90, 0.07 * laut, 0.3); }
  }
  // Dauerton, dessen Lautstaerke und Hoehe jedes Bild nachgestellt werden: Motor der Minigun, Fauchen des Flammenwerfers, Summen des Lasers
  schleife(name, laut, hoehe) {
    let s = this.schleifen[name]; if (!this.tonAn()) return; const c = this.ton.ctx, t = c.currentTime;
    if (!s) { if (laut < 0.004) return; s = this.schleifen[name] = { g: c.createGain(), f: c.createBiquadFilter(), n: this.rauschQuelle(), o: [] }; s.g.gain.value = 0; s.n.loop = true; s.f.type = name === 'flamme' ? 'lowpass' : 'bandpass'; s.f.Q.value = name === 'flamme' ? 0.5 : 1.1; s.n.connect(s.f); s.f.connect(s.g);
      if (name !== 'flamme') for (const [form, mal, an] of (name === 'motor' ? [['sawtooth', 1, 0.5], ['square', 6, 0.12]] : [['sawtooth', 1, 0.35], ['sawtooth', 1.012, 0.35], ['sine', 4, 0.3]])) { const o = c.createOscillator(), og = c.createGain(); o.type = form; og.gain.value = an; o.connect(og); og.connect(s.g); o.start(); s.o.push([o, mal]); }
      this.raus(s.g, 0.35); s.n.start(); }
    s.g.gain.setTargetAtTime(laut, t, 0.03); s.f.frequency.setTargetAtTime(name === 'flamme' ? 500 + hoehe * 900 : name === 'motor' ? 300 + hoehe * 2200 : 900 + hoehe * 2400, t, 0.04); for (const [o, mal] of s.o) o.frequency.setTargetAtTime((name === 'motor' ? 26 + hoehe * 150 : 170 + hoehe * 190) * mal, t, 0.04);
    if (laut < 0.004 && s.g.gain.value < 0.004) { try { s.n.stop(); for (const [o] of s.o) o.stop(); } catch (e) { } s.g.disconnect(); delete this.schleifen[name]; }
  }
  stoppeSchleifen() { for (const n in this.schleifen) { const s = this.schleifen[n]; try { s.n.stop(); for (const [o] of s.o) o.stop(); s.g.disconnect(); } catch (e) { } } this.schleifen = {}; }

  // ------------------------------------------------------------ Besitz und Wechsel
  nimm(w) { if (w.besitz) return; w.besitz = true; w.modell.removeFromParent(); this.waehle(w); this.klang('griff'); if (this.hud) this.hud.inventar(this.liste, w); }
  // zuruecklegen: erst wegstecken, dann legt aufAblage(w) das Modell wieder auf seinen Platz
  lege(w) { if (!w.besitz) return; w.besitz = false; if (this.akt === w || this.wunsch === w) { this.waehle(null); w.ablegen = true; } else if (this.aufAblage) this.aufAblage(w); if (this.hud) this.hud.inventar(this.liste, this.wunsch); }
  waehle(w) {
    if (w === this.wunsch && (w === this.akt || this.zust === 'weg')) return; if (w && !w.besitz) return; this.wunsch = w;
    if (this.akt && this.akt !== w) { if (this.zust !== 'weg') { this.brichAb(this.akt); this.zust = 'weg'; this.klang('weg'); } }      // Wechsel bricht Nachladen und Feuer sauber ab
    else if (!this.akt && w) this.ziehe(w); else if (this.akt === w && this.zust === 'weg') this.zust = 'ziehen';
    if (this.hud) this.hud.inventar(this.liste, w);
  }
  nummer(n) { const w = this.liste.find(x => x.def.platz === n && x.besitz); if (w) this.waehle(w); return !!w; }
  weiter(r) { const b = this.liste.filter(x => x.besitz); if (b.length < 2) return false; const i = b.indexOf(this.wunsch); this.waehle(b[(i + r + b.length) % b.length]); return true; }
  ziehe(w) { this.akt = w; this.zust = 'ziehen'; this.heb = 0; this.einhaengen(); this.ruheStellen(w); this.streu = w.def.werte.streu[0]; this.klang('ziehen'); for (const n in this.feder) { this.feder[n].x = 0; this.feder[n].v = 0; } this.links.ort.set(...LINKS_UNTEN); if (this.hud) this.hud.zeige(w); }
  einhaengen() { const w = this.akt; if (!w) return; const ziel = this.modus === 'fp' ? this.halter : this.tp; if (w.modell.parent !== ziel) { ziel.add(w.modell); w.modell.position.set(0, 0, 0); w.modell.rotation.set(0, 0, 0); w.modell.scale.setScalar(1); } }
  brichAb(w) { w.ladeT = null; w.strahlAn = false; w.flammeAn = false; w.auf = 0; this.zeigeStrahl(false); }
  ruheStellen(w) { for (const n in w.teile) { const t = w.teile[n]; if (n === 'laeufe') { t.position.copy(w.ruhe[n].p); continue; } t.position.copy(w.ruhe[n].p); t.quaternion.copy(w.ruhe[n].q); t.visible = true; } if (w.offen && w.teile.verschluss) w.teile.verschluss.position.z += w.def.verschlussWeg || 0; }
  modusWechsel(m) { this.modus = m; this.einhaengen(); this.altGier = null; }
  // Vorrat: w.reserve ist die Munition ausserhalb des Magazins. undefined = kein Vorrat noetig (Halle, Haus), Infinity = geht nie aus.
  // Eine Zone schaltet ihn mit vorratAn(fn) ein (fn(w) liefert den Startwert) und mit vorratAus() wieder ab. Nachladen nimmt nur, was da ist.
  vorratAn(fn) { for (const w of this.liste) w.reserve = fn(w); }
  vorratAus() { const alt = new Map(); for (const w of this.liste) { alt.set(w, w.reserve); delete w.reserve; } return alt; }
  fuelle(w) { const voll = w.def.werte.magazin; if (w.reserve === undefined || w.reserve === Infinity) { w.mun = voll; return; } const neu = Math.min(voll, w.mun + Math.max(0, w.reserve)); w.reserve -= neu - w.mun; w.mun = neu; }
  nachladen() { const w = this.akt; if (!w || this.zust !== 'bereit' || w.mun >= w.def.werte.magazin) return false;
    if (w.reserve !== undefined && w.reserve <= 0) { if (this.hud) this.hud.melde('Keine Munition. Kisten im Sand suchen', 1800); return false; } this.brichAb(w); this.zust = 'laden'; w.ladeT = 0; w.ladeMarke = {}; w.warLeer = w.mun <= 0; return true; }

  // Waffe auf ihrer Tafel ausrichten: die Mitte ihres Umrisses (nicht der Griff) liegt mittig, etwas ueber der Tafelmitte, weil unten der Name steht.
  // Die Halle legt die Waffe mit dem Griff als Bezug ab, hier wird nur entlang der Wand und in der Hoehe nachgeschoben.
  zentriere(w) {
    const p = w.platzOrt, m = w.modell; if (!m.parent || !p.mitte || !p.n || p.art !== 'wand') { w.zentPos = (w.zentPos || new THREE.Vector3()).copy(m.position); return; }
    if (!w.umriss) { m.updateWorldMatrix(true, true); const k = new THREE.Box3().setFromObject(m); w.umriss = k.getCenter(new THREE.Vector3()).applyMatrix4(m1.copy(m.matrixWorld).invert()); }
    v1.copy(w.umriss).applyQuaternion(m.quaternion); v2.set(p.n.z, 0, -p.n.x); v3.copy(p.mitte).sub(m.position).sub(v1); m.position.addScaledVector(v2, v3.dot(v2)); m.position.y += v3.y + 0.07; w.zentPos = (w.zentPos || new THREE.Vector3()).copy(m.position);
  }
  // ------------------------------------------------------------ Nachladen: jeder Schritt als weiche Bewegung an den Teilen, linke Hand fuehrt
  ladeBewegung(w, dt) {
    const N = NACHLADEN[w.def.nachladen], W = w.def.ladeEin ? { fern: LADEWEG[w.def.nachladen].fern, ein: w.def.ladeEin } : LADEWEG[w.def.nachladen], T = w.def.werte.ladeZeit, alt = w.ladeT / T; w.ladeT += dt; const k = Math.min(1, w.ladeT / T), teil = w.teile[N.teil], R = teil && w.ruhe[N.teil], L = this.links;
    for (const [bei, art] of N.toene) if (alt <= bei && k > bei) this.klang(art, 1, w.def);
    const marke = (n, bei, fn) => { if (!w.ladeMarke[n] && k >= bei) { w.ladeMarke[n] = true; fn(); } };
    if (teil) {
      if (N.drehen) { const d = k < N.raus ? -weich(fen(k, 0.06, N.raus)) * 2.2 : (1 - weich(fen(k, N.holen[0] + (N.drin - N.holen[0]) * 0.7, N.drin))) * 2.2; teil.quaternion.copy(R.q).multiply(q1.setFromAxisAngle(AZ, d)); }
      if (k < N.raus) teil.position.copy(R.p).y -= weich(fen(k, N.raus - 0.05, N.raus)) * 0.006;       // Sperre loest sich
      marke('raus', N.raus, () => { this.fallen(w, teil); teil.visible = false; this.stoss('y', -0.006); this.stoss('kipp', 0.02); });
      if (k >= N.holen[0]) { teil.visible = true; const h1 = N.holen[0] + (N.drin - N.holen[0]) * 0.72, a = weich(fen(k, N.holen[0], h1)), b = fen(k, h1, N.drin), bb = 1 - b * b;
        teil.position.set(R.p.x + (W.fern[0] - W.ein[0]) * (1 - a) + W.ein[0] * bb, R.p.y + (W.fern[1] - W.ein[1]) * (1 - a) + W.ein[1] * bb, R.p.z + (W.fern[2] - W.ein[2]) * (1 - a) + W.ein[2] * bb); }
      marke('drin', N.drin, () => { this.fuelle(w); this.stoss('y', 0.012); this.stoss('kipp', -0.04); this.stoss('roll', 0.03); });
    }
    // Verschluss oder Ladehebel: zurueckziehen, dann schnellt er vor. War die Waffe leer geschossen, steht er schon hinten.
    const V = w.teile.verschluss, weg = w.def.verschlussWeg || 0.04, v = fen(k, N.verschluss[0], N.verschluss[1]);
    if (V) { let off = w.offen ? weg : 0; if (v > 0) off = v < 0.62 ? Math.max(off, weich(v / 0.62) * weg) : weg * (1 - Math.min(1, (v - 0.62) / 0.16) ** 2); V.position.copy(w.ruhe.verschluss.p).z += off; }
    marke('vor', N.verschluss[0] + (N.verschluss[1] - N.verschluss[0]) * 0.72, () => { w.offen = false; this.stoss('z', -0.012); this.stoss('kipp', -0.03); });
    // linke Hand: laesst los, holt das neue Teil, schiebt es ein, greift an den Verschluss, zurueck an die Stuetze
    const lo = this.haende(w).lade.ort || [0, -0.06, 0], zuTeil = (t, dx, dy, dz) => L.ziel.copy(t.position).add(v1.set(dx, dy, dz));
    if (k < N.raus) { if (teil) zuTeil(teil, lo[0], lo[1], lo[2]); L.pose = 'halten'; }
    else if (k < N.holen[0]) { L.ziel.set(...LINKS_UNTEN); L.pose = 'halten'; }
    else if (k < N.drin + 0.03) { if (teil) zuTeil(teil, lo[0], lo[1], lo[2]); L.pose = 'halten'; }
    else if (k < N.verschluss[1] && V) { zuTeil(V, -0.02, 0.01, 0.02); L.pose = 'halten'; }
    else { L.pose = 'stuetze'; this.linksRuhe(w); }
    this.ladePose = weich(fen(k, 0, 0.14)) * (1 - weich(fen(k, 0.86, 1)));       // Waffe kippt zum Laden herein und kehrt in den Anschlag zurueck
    if (k >= 1) { w.ladeT = null; this.zust = 'bereit'; this.ruheStellen(w); }
  }
  haende(w) { if (w.hd && w.hdVon === w.def.haende) return w.hd; const H = HAENDE[w.def.halt.zwei ? 'lang' : 'kurz'], D = w.def.haende || {}, mische = (h, d, grund) => { const o = { ...h, ...(d || {}) }; o.pose = { ...FINGER[grund], ...(o.pose || {}) }; return o; };
    w.hdVon = w.def.haende; return w.hd = { r: mische(H.r, D.r, 'griff'), l: mische(H.l, D.l, 'stuetze'), lade: mische(H.lade, D.lade, 'halten') }; }
  linksRuhe(w) { const p = w.punkte.griff_l; this.links.ziel.copy(p ? p.position : v1.set(0, 0, -0.2)).add(v2.set(...this.haende(w).l.ort)); }
  // das alte Magazin faellt heraus und bleibt liegen
  fallen(w, teil) {
    const o = teil.clone(true); teil.updateWorldMatrix(true, false); teil.matrixWorld.decompose(v1, q1, v2); o.position.copy(v1); o.quaternion.copy(q1); o.scale.copy(v2); o.visible = true; this.fx.add(o);
    const v = v3.set(0, -0.6, 0).applyQuaternion(this.kam.getWorldQuaternion(q2)).add(v2.set(this.ich.vel ? this.ich.vel.x : 0, 0, this.ich.vel ? -this.ich.vel.y : 0));
    this.fallteile.push({ o, v: v.clone(), w: new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 3, Math.random() * 6 - 3), ruht: false, h: 0.02, n: 0 }); if (this.fallteile.length > 8) this.fallteile.shift().o.removeFromParent();
  }

  // ------------------------------------------------------------ Schuss
  stoss(n, wert) { const f = this.feder[n]; f.v += wert * Math.sqrt(this.akt ? this.akt.def.rueck.hart : 200) * 1.15; }
  zielStrahl(streuGrad) {
    const kam = this.kamAktiv || this.kam; kam.updateMatrixWorld(true); const o = kam.getWorldPosition(new THREE.Vector3()), d = kam.getWorldDirection(new THREE.Vector3());
    if (streuGrad > 0) { const r = Math.sqrt(Math.random()) * streuGrad * GRAD, w = Math.random() * 6.283; v1.set(1, 0, 0).applyQuaternion(kam.getWorldQuaternion(q1)); v2.set(0, 1, 0).applyQuaternion(q1); d.addScaledVector(v1, Math.cos(w) * Math.tan(r)).addScaledVector(v2, Math.sin(w) * Math.tan(r)).normalize(); }
    if (this.modus !== 'fp') o.addScaledVector(d, Math.min(this.blick.abstand || 4, 2.4) + 0.7);       // Third Person: der Strahl beginnt hinter der Figur
    return { o, d };
  }
  muendung(w, aus) { const p = w.punkte.muendung; p.updateWorldMatrix(true, false); return aus.setFromMatrixPosition(p.matrixWorld); }
  schuss(w) {
    const D = w.def, R = D.rueck, Wt = D.werte; w.mun--; w.takt = 0; w.vT = 0; this.zug = 1; this.rest = Math.max(this.rest, -1 / 30) + 60 / Wt.kadenz;       // der Rest des Bildes zaehlt mit: die Kadenz stimmt unabhaengig von der Bildrate
    const { o, d } = this.zielStrahl(this.streu + this.geh * 0.9 + this.luft * 2); const zone = this.zone(); const h = zone.strahl ? zone.strahl(o, d, Wt.reichweite) : null;
    const ende = o.clone().addScaledVector(d, h ? h.t : Math.min(Wt.reichweite, 70)), mp = this.muendung(w, new THREE.Vector3());
    this.spur(mp, ende); if (h) { this.einschlag(ende, h.n, h.mat || 'putz', d, 1, false, h.farbe); if (h.ziel && h.ziel.treffer) { const r = h.ziel.treffer({ art: 'kugel', schaden: Wt.schaden, punkt: ende, richtung: d }); if (this.hud) this.hud.treffer(r); } }
    // Rueckstoss als Feder: nach hinten, nach oben, die Muendung kippt hoch, leicht seitlich, je Waffe eigene Werte
    const seite = (Math.random() - 0.5) * 2; this.stoss('z', R.z); this.stoss('y', R.y); this.stoss('kipp', R.kipp * (0.85 + Math.random() * 0.3)); this.stoss('gier', R.seite * seite); this.stoss('roll', R.roll * (Math.random() - 0.5) * 2);
    this.blick.neig = Math.min(1.2, this.blick.neig + R.kamera); this.blick.gier += R.kamera * 0.35 * seite; this.kamRest += R.kamera * (1 - R.bleibt); this.sicht += R.sicht;
    this.streu = Math.min(Wt.streu[2], this.streu + Wt.streu[1]);
    // Muendungsfeuer mit zufaelliger Form und Lichtblitz
    const B = this.blitz; w.punkte.muendung.add(B); B.visible = true; this.blitzT = 0; const gr = D.blitz * (0.75 + Math.random() * 0.6); B.scale.setScalar(gr); B.rotation.z = Math.random() * 6.283; B.children[2].scale.setScalar(0.55 + Math.random() * 0.5); B.children[0].scale.set(0.7 + Math.random() * 0.6, 0.35 + Math.random() * 0.35, 1); B.children[1].scale.set(0.35 + Math.random() * 0.35, 0.7 + Math.random() * 0.6, 1);
    this.licht.position.copy(mp).addScaledVector(d, 0.25); this.licht.color.set('#ffc27a'); this.licht.intensity = 10 * (0.8 + Math.random() * 0.4);
    for (let i = 0; i < 3; i++) this.glut.neu(mp, v1.copy(d).multiplyScalar(6 + Math.random() * 9).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4)), { leben: 0.08 + Math.random() * 0.1, g0: 0.012, g1: 0.004, farbe: [1.4, 1.0, 0.5], grav: 4, zug: 3 });
    w.rauch = Math.min(1.6, w.rauch + (D.schussart === 'rotation' ? 0.03 : 0.16)); w.glueh = Math.min(1, w.glueh + 0.012);
    if (w.punkte.huelse && D.huelse) this.huelse(w);
    if (w.mun <= 0 && D.verschlussOffen) w.offen = true;
    this.klang('schuss', 1, D);
  }
  huelse(w) {
    const i = this.hz; this.hz = (this.hz + 1) % this.hN; const P = w.punkte.huelse; P.updateWorldMatrix(true, false); v1.setFromMatrixPosition(P.matrixWorld); P.getWorldQuaternion(q1);
    v2.set(1.9 + Math.random() * 1.2, 1.5 + Math.random() * 0.9, 0.5 + Math.random() * 0.7).applyQuaternion(q1); if (this.ich.vel) { v2.x += this.ich.vel.x; v2.z -= this.ich.vel.y; }
    this.hp.set([v1.x, v1.y, v1.z], i * 3); this.hv.set([v2.x, v2.y, v2.z], i * 3); this.hq[i].copy(q1); this.hw[i].set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 12, 20 + Math.random() * 30); this.hl[i] = 4; this.hg.set(w.def.huelse, i * 2); this.hb[i] = 0;       // Drall: die Huelse wirbelt
  }
  spur(a, b) { const i = this.sz; this.sz = (this.sz + 1) % this.sN; const l = a.distanceTo(b); if (l < 0.6) return; m1.lookAt(a, b, AY); q1.setFromRotationMatrix(m1); const len = Math.min(l * 0.55, 14), von = v1.copy(a).lerp(b, 0.12 + Math.random() * 0.25); v2.copy(b).sub(a).normalize(); this.sm[i].compose(von.addScaledVector(v2, len / 2), q1, v3.set(0.012, 0.012, len)); this.sl[i] = 0.055; }
  // Einschlag je Material: Putz staubt, Metall funkt. Dazu das Loch als Aufkleber.
  // koerper (Zombies): kein Loch, keine Funken, kein Metallklang. Nur etwas Staub, Fetzen und Ton macht src/gegner.js selbst.
  // grund: Farbe der getroffenen Flaeche (THREE.Color) oder null. Das Loch ist immer dunkler als sein Grund.
  einschlag(p, n, material, d, staerke = 1, brand = false, grund = null) {
    if (material === 'koerper') { if (!brand) for (let i = 0; i < Math.round(3 * staerke); i++) this.dunst.neu(p, v1.copy(n).multiplyScalar(0.3 + Math.random() * 0.9).add(v2.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).multiplyScalar(0.7)), { leben: 0.4 + Math.random() * 0.35, g0: 0.03, g1: 0.2 + Math.random() * 0.14, farbe: [0.34, 0.25, 0.18], grav: -0.15, zug: 3 }); return; }
    if (material !== 'ziel') { const i = this.lz; this.lz = (this.lz + 1) % this.lN; q1.setFromUnitVectors(AZ, n); q2.setFromAxisAngle(AZ, Math.random() * 6.283); const s = brand ? 0.1 + Math.random() * 0.08 : (material === 'metall' ? 0.045 : 0.075) * (0.8 + Math.random() * 0.5);
      m1.compose(v1.copy(p).addScaledVector(n, 0.006), q1.multiply(q2), v2.set(s, s, 1)); this.loecher.setMatrixAt(i, m1); this.loecher.setColorAt(i, this.lochFarbe(material, grund, brand)); this.loecher.instanceMatrix.needsUpdate = true; this.loecher.instanceColor.needsUpdate = true; }
    const zurueck = v3.copy(d).reflect(n).normalize();
    if (material === 'putz' || material === 'sand') { const sf = material === 'sand' ? [0.55, 0.38, 0.24] : [0.5, 0.49, 0.47]; for (let i = 0; i < Math.round(5 * staerke); i++) this.dunst.neu(p, v1.copy(n).multiplyScalar(0.6 + Math.random() * 1.6).add(v2.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(0.9)), { leben: 0.5 + Math.random() * 0.6, g0: 0.03, g1: 0.24 + Math.random() * 0.2, farbe: sf, grav: -0.25, zug: 3.2 });
      for (let i = 0; i < Math.round(4 * staerke); i++) this.dunst.neu(p, v1.copy(zurueck).multiplyScalar(1.5 + Math.random() * 3).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.6)), { leben: 0.4 + Math.random() * 0.4, g0: 0.012, g1: 0.008, farbe: [0.7, 0.68, 0.64], grav: 9, zug: 0.6 }); }       // Brocken
    else for (let i = 0; i < Math.round(9 * staerke); i++) this.glut.neu(p, v1.copy(zurueck).multiplyScalar(2 + Math.random() * 7).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4)), { leben: 0.15 + Math.random() * 0.35, g0: 0.014, g1: 0.004, farbe: [1.5, 1.05, 0.5], grav: 9, zug: 1.2 });
    if (!brand) { const ab = p.distanceTo(this.kam.getWorldPosition(v1)); this.klang(material === 'putz' || material === 'sand' ? 'putz' : 'metall', Math.max(0.12, 1 - ab / 45)); }
  }
  // Farbe des Lochs je Material, nie heller als der Grund: Putz graubraun, Metall fast schwarz und kuehl, Sand dunkel und warm, Brand russig
  lochFarbe(material, grund, brand) {
    const c = this._lf || (this._lf = new THREE.Color()); let h = material === 'metall' ? 0.03 : material === 'sand' ? 0.06 : 0.085;
    if (grund && grund.isColor) h = Math.min(h, (grund.r * 0.3 + grund.g * 0.59 + grund.b * 0.11) * (material === 'metall' ? 0.3 : 0.38));
    if (brand) h = Math.min(h, 0.03); h = Math.max(h, 0.003);
    return material === 'metall' ? c.setRGB(h * 0.94, h * 0.97, h * 1.06) : brand ? c.setRGB(h * 1.2, h * 0.9, h * 0.78) : material === 'sand' ? c.setRGB(h * 1.25, h * 0.95, h * 0.7) : c.setRGB(h * 1.05, h, h * 0.93);
  }
  zeigeStrahl(an) { for (const o of [this.strahlKern, this.strahlSchein, this.strahlEnde]) o.visible = an; }

  // Schussarten. s.feuer ist die gehaltene Taste, im selben Bild ausgewertet.
  feuern(w, dt, kann) {
    const D = w.def, Wt = D.werte, art = D.schussart, druck = this.feuer && !this.feuerAlt; this.rest -= dt; w.takt += dt;
    const leer = () => { if (druck) { this.klang('klick'); this.zug = 0.6; this.stoss('kipp', 0.006); if (this.hud) this.hud.leer(); } };
    if (art === 'einzel') { if (kann && druck) { if (w.mun > 0) { if (this.rest <= 0) this.schuss(w); } else leer(); } }
    else if (art === 'dauer') { if (kann && this.feuer) { if (w.mun > 0) { let n = 0; while (this.rest <= 0 && w.mun > 0 && n++ < 3) this.schuss(w); } else leer(); } }
    else if (art === 'rotation') {
      const an = kann && this.feuer; w.drall = Math.max(0, Math.min(1, w.drall + (an ? dt / Wt.anlauf : -dt / (Wt.anlauf * 1.7)))); if (w.teile.laeufe) w.teile.laeufe.rotateZ(-w.drall * dt * 70);
      if (an && w.drall > 0.9) { if (w.mun > 0) { let n = 0; while (this.rest <= 0 && w.mun > 0 && n++ < 4) this.schuss(w); } else leer(); }
      this.schleife('motor', w.drall > 0.01 ? 0.05 + w.drall * 0.12 : 0, w.drall); if (w.drall > 0.05) { this.stoss('roll', (Math.random() - 0.5) * 0.004 * w.drall); }
    }
    else if (art === 'flamme') {
      const an = kann && this.feuer && w.mun > 0; if (kann && this.feuer && w.mun <= 0) leer(); if (an !== w.flammeAn) { w.flammeAn = an; if (an) this.klang('zisch'); } w.druck = (w.druck || 0) + ((an ? 1 : 0) - (w.druck || 0)) * naeher(dt, an ? 9 : 5);
      if (an) { w.mun = Math.max(0, w.mun - Wt.verbrauch * dt); this.flamme(w, dt); this.stoss('z', 0.0025 * Math.random()); this.stoss('roll', (Math.random() - 0.5) * 0.01); }
      this.schleife('flamme', w.druck * 0.3, w.druck * (0.7 + 0.3 * Math.sin(this.zeit * 31)));
    }
    else if (art === 'strahl') {
      const will = kann && this.feuer && w.mun > 0 && !w.ueberhitzt; if (kann && this.feuer && w.mun <= 0) leer(); w.auf = will ? Math.min(1, w.auf + dt / Wt.aufladen) : Math.max(0, w.auf - dt * 6); const an = will && w.auf >= 1;       // erst aufladen, dann der Strahl
      if (an) { w.mun = Math.max(0, w.mun - Wt.verbrauch * dt); w.hitze = Math.min(1, w.hitze + Wt.hitze[0] * dt); this.strahl(w, dt); if (w.hitze >= 1) { w.ueberhitzt = true; this.klang('heiss'); } }
      else w.hitze = Math.max(0, w.hitze - Wt.hitze[1] * dt); if (w.ueberhitzt && w.hitze < 0.35) w.ueberhitzt = false;
      if (an !== w.strahlAn) { w.strahlAn = an; this.zeigeStrahl(an); } const S = this.strahlStart; S.visible = w.auf > 0.02; if (S.visible) { this.muendung(w, S.position); S.scale.setScalar(0.05 + w.auf * 0.12 + (an ? Math.random() * 0.05 : 0)); }
      this.schleife('strahl', an ? 0.11 : w.auf * 0.05, an ? 0.6 + w.hitze * 0.4 : w.auf * 0.5);
      if (!an && (w.ueberhitzt || w.hitze > 0.25)) { w.dampf = (w.dampf || 0) + dt * (w.ueberhitzt ? 52 : 30) * (0.3 + w.hitze); while (w.dampf >= 1) { w.dampf--; v3.set((Math.random() - 0.5) * 0.03, 0.012, Math.random() * 0.3); w.punkte.muendung.localToWorld(v3);
          this.dunst.neu(v3, v1.set((Math.random() - 0.5) * 0.25, 0.45 + Math.random() * 0.5, (Math.random() - 0.5) * 0.25), { leben: 0.9 + Math.random() * 0.7, g0: 0.035, g1: 0.24 + Math.random() * 0.14, farbe: [0.3, 0.35, 0.42], grav: -0.5, zug: 1.5 }); } this.flimmerZiel = Math.max(this.flimmerZiel || 0, 0.8 * w.hitze); this.flimmerOrt = this.muendung(w, new THREE.Vector3()); }       // Abkuehlen: Dampf steigt vom heissen Lauf auf, dunkel genug fuer die helle Halle
    }
  }
  flamme(w, dt) {
    const Wt = w.def.werte, { o, d } = this.zielStrahl(0), mp = this.muendung(w, new THREE.Vector3()), zone = this.zone(), h = zone.strahl ? zone.strahl(o, d, Wt.reichweite + 2) : null; const wand = h ? Math.max(0.3, h.t - mp.distanceTo(o) * 0.5) : 1e9;
    const ziel = o.clone().addScaledVector(d, Math.min(h ? h.t : Wt.reichweite, Wt.reichweite)), richt = ziel.sub(mp).normalize(); w.emit = (w.emit || 0) + dt * (this.mobil ? 110 : 260);
    w.richt = (w.richt || richt.clone()).lerp(richt, naeher(dt, 14)).normalize(); const fl = 1 + 0.12 * Math.sin(this.zeit * 47) + 0.08 * Math.sin(this.zeit * 29), lang = Math.min(1.9, wand) * (w.druck || 0);       // Kern mit Traegheit: er folgt dem Schwenk leicht verzoegert
    for (const [m, br, la] of [[this.flammKern, 1, 1], [this.flammInnen, 0.5, 0.62]]) { m.visible = lang > 0.05; m.position.copy(mp); m.lookAt(v1.copy(mp).add(w.richt)); m.scale.set(br * fl, br * (2 - fl), Math.max(0.05, lang * la * fl)); }
    while (w.emit >= 1) { w.emit--; const sp = 13 + Math.random() * 5; v1.copy(richt).multiplyScalar(sp).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(sp * Math.tan(Wt.kegel * GRAD) * 0.9)); if (this.ich.vel) { v1.x += this.ich.vel.x * 0.6; v1.z -= this.ich.vel.y * 0.6; }
      this.glut.neu(v3.copy(mp).addScaledVector(richt, Math.random() * 0.25), v1, { leben: 0.5 + Math.random() * 0.3, g0: 0.07, g1: 0.5 + Math.random() * 0.35, farbe: [1.15, 0.5 + Math.random() * 0.12, 0.1], grav: -1.4, zug: 1.9, halt: wand * (0.92 + Math.random() * 0.14) });
      if ((w.emitN = (w.emitN || 0) + 1) % 3 === 0) this.dunst.neu(v3, v1, { leben: 0.42 + Math.random() * 0.25, g0: 0.05, g1: 0.34 + Math.random() * 0.2, farbe: [1.0, 0.34 + Math.random() * 0.22, 0.03], grav: -1.2, zug: 2.0, halt: wand * (0.92 + Math.random() * 0.14) }); }
    if (Math.random() < dt * 9) this.dunst.neu(v3.copy(mp).addScaledVector(richt, 3 + Math.random() * 4), v1.copy(richt).multiplyScalar(2).setY(1.2), { leben: 1.2, g0: 0.3, g1: 1.3, farbe: [0.16, 0.15, 0.15], grav: -0.8, zug: 1 });
    this.licht.position.copy(mp).addScaledVector(richt, Math.min(3, wand * 0.7)); this.licht.color.set('#ff8a3a'); this.licht.intensity = 8 * (0.75 + 0.25 * Math.sin(this.zeit * 37) * Math.sin(this.zeit * 23));       // das Licht folgt der Flamme
    this.flimmerZiel = 2.6; this.flimmerOrt = v3.copy(mp).addScaledVector(richt, Math.min(1.6, wand * 0.6)).clone();
    // die Flamme haftet: wo sie auf eine Flaeche trifft, bleibt ein Brandherd, der nachbrennt
    if (h && h.t < Wt.reichweite && h.mat !== 'koerper') { w.herdT = (w.herdT || 0) - dt; if (w.herdT <= 0) { w.herdT = 0.05; this.herd(o.clone().addScaledVector(d, h.t).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.45)), h.n); } }
    // Schaden im Kegel, Brandspur an der Wand
    for (const z of (zone.ziele || [])) { v1.copy(z.ort).sub(mp); const l = v1.length(); if (l < Wt.reichweite && l < wand + 0.6 && v1.normalize().dot(richt) > Math.cos((Wt.kegel + 6) * GRAD)) { const r = z.treffer({ art: 'flamme', schaden: Wt.schaden * dt, punkt: z.ort, richtung: richt, brennt: Wt.brennt }); if (this.hud && r) this.hud.treffer(r, true); } }
    w.brandT = (w.brandT || 0) - dt; if (h && h.t < Wt.reichweite && w.brandT <= 0 && h.mat !== 'koerper') { w.brandT = 0.09; this.einschlag(o.clone().addScaledVector(d, h.t).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3)), h.n, h.mat === 'ziel' ? 'ziel' : 'putz', d, 0, true, h.farbe); }
  }
  // Brandherd an einer Flaeche: ein naher Herd wird aufgefrischt, sonst entsteht ein neuer (hoechstens 16)
  herd(p, n) { for (const H of this.herde) if (H.p.distanceToSquared(p) < 0.045) { H.t = Math.min(3.4, H.t + 0.45); return; } if (this.herde.length >= 16) this.herde.shift(); this.herde.push({ p: p.addScaledVector(n, 0.03), n: n.clone(), t: 1.7 + Math.random() * 1.1, e: Math.random() }); }
  strahl(w, dt) {
    const Wt = w.def.werte, zone = this.zone(), mp = this.muendung(w, new THREE.Vector3()); let { o, d } = this.zielStrahl(0), rest = Wt.reichweite, ende = null, n = null, material = 'putz', durch = Wt.durchdringt, grund = null;
    for (let i = 0; i < 6 && rest > 0; i++) { const h = zone.strahl ? zone.strahl(o, d, rest) : null; if (!h) break; const p = o.clone().addScaledVector(d, h.t);
      if (h.ziel && h.ziel.treffer && durch-- > 0) { const r = h.ziel.treffer({ art: 'strahl', schaden: Wt.schaden * dt, punkt: p, richtung: d }); if (this.hud && r) this.hud.treffer(r, true); if (h.mat !== 'koerper' && Math.random() < dt * 40) this.einschlag(p, h.n, 'metall', d, 0.4, true); o = p.addScaledVector(d, 0.06); rest -= h.t + 0.06; continue; }      // durchdringt Ziele
      ende = p; n = h.n; material = h.mat || 'putz'; grund = h.farbe || null; break; }
    if (!ende) ende = o.clone().addScaledVector(d, rest);
    const l = mp.distanceTo(ende), puls = 1 + 0.18 * Math.sin(this.zeit * 70) + Math.random() * 0.08; for (const [m, r] of [[this.strahlKern, 0.011], [this.strahlSchein, 0.045]]) { m.position.copy(mp); m.lookAt(ende); m.scale.set(r * puls, r * puls, l); }
    this.strahlEnde.position.copy(ende); this.strahlEnde.scale.setScalar(n ? 0.3 * puls : 0.001);
    this.licht.position.copy(n ? v1.copy(ende).addScaledVector(n, 0.3) : mp); this.licht.color.set(w.def.farbe || '#7fe3ff'); this.licht.intensity = 8 * puls;
    if (n) { w.brandT = (w.brandT || 0) - dt; if (!w.brandOrt || w.brandOrt.distanceTo(ende) > 0.05 || w.brandT <= 0) { w.brandOrt = ende.clone(); w.brandT = 0.25; this.einschlag(ende, n, material, d, 0.35, true, grund); }       // Brandspur folgt dem Strahl
      if (Math.random() < dt * 60) this.glut.neu(ende, v1.copy(n).multiplyScalar(1 + Math.random() * 3).add(v2.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3)), { leben: 0.2 + Math.random() * 0.3, g0: 0.012, g1: 0.004, farbe: [0.7, 1.3, 1.6], grav: 6, zug: 1 }); }
    this.stoss('roll', (Math.random() - 0.5) * 0.004); this.flimmerZiel = 0.9 + w.hitze * 0.8; this.flimmerOrt = mp.clone();
  }

  // ------------------------------------------------------------ jedes Bild
  // s: { modus, feuer, tempo, gier, neig, phase (Schritt der Figur), sprungH, vy, kamera (aktive Kamera), frei (false = Eingabe gesperrt) }
  update(dt, s) {
    this.zeit += dt; this.kamAktiv = s.kamera || this.kam; if (s.modus !== this.modus) this.modusWechsel(s.modus); this.feuerAlt = this.feuer; this.feuer = !!s.feuer && s.frei !== false && (s.modus === 'fp' || s.modus === 'tp'); const w = this.akt; this.flimmerZiel = 0;
    // Ziehen und Wegstecken mit eigener Bewegung
    if (this.zust === 'ziehen') { this.heb = Math.min(1, this.heb + dt / (w.def.halt.zwei ? 0.42 : 0.3)); if (this.heb >= 1) this.zust = 'bereit'; }
    else if (this.zust === 'weg') { this.heb = Math.max(0, this.heb - dt / 0.24); if (this.heb <= 0) { this.ruheStellen(w); w.modell.removeFromParent(); if (w.ablegen) { w.ablegen = false; if (this.aufAblage) this.aufAblage(w); } this.akt = null; this.zust = 'frei'; if (this.wunsch) this.ziehe(this.wunsch); else if (this.hud) this.hud.zeige(null); } }
    const a = this.akt; this.fp.visible = !!a && s.modus === 'fp'; this.tp.visible = !!a && s.modus !== 'fp' && s.modus !== 'flug';
    if (this.armGedehnt && !this.tp.visible) { this.armGedehnt = false; const k = this.ich.koerper && this.ich.koerper.k; if (k) for (const n of ['arm_R', 'arm_L']) if (k[n]) k[n].scale.setScalar(1); }
    if (a) {
      const D = a.def, kann = this.zust === 'bereit'; this.geh = Math.min(1, s.tempo / 2.4);
      if (this.zust === 'laden') this.ladeBewegung(a, dt); else { this.ladePose = 0; this.links.pose = 'stuetze'; this.linksRuhe(a); }
      if (this.zust === 'bereit' || this.zust === 'laden') this.feuern(a, dt, kann && this.zust === 'bereit'); else { a.drall = Math.max(0, a.drall - dt); this.schleife('motor', 0, 0); this.schleife('flamme', 0, 0); this.schleife('strahl', 0, 0); }
      // Verschluss faehrt beim Schuss zurueck und vor, Abzug und Abzugsfinger
      a.vT += dt; if (this.zust !== 'laden' && a.teile.verschluss && D.verschlussWeg) { const zyk = Math.min(0.09, 30 / (D.werte.kadenz || 400)), k = Math.min(1, a.vT / zyk); a.teile.verschluss.position.copy(a.ruhe.verschluss.p).z += D.verschlussWeg * (a.offen ? 1 : k < 1 ? Math.sin(Math.PI * Math.pow(k, 0.7)) : 0); }       // schnell zurueck, etwas langsamer vor. Leer geschossen bleibt er hinten stehen.
      this.zug += ((this.feuer && kann ? 1 : 0) - this.zug) * naeher(dt, 22); if (a.teile.abzug) a.teile.abzug.quaternion.copy(a.ruhe.abzug.q).multiply(q1.setFromAxisAngle(AX, -0.32 * this.zug));
      // Streuung beruhigt sich, Rauch nach laengerem Feuer, Laeufe gluehen nach
      this.streu += (D.werte.streu[0] - this.streu) * naeher(dt, 5.5); a.rauch = Math.max(0, a.rauch - dt * 0.45); a.glueh = Math.max(0, a.glueh - dt * 0.12);
      if (a.rauch > 0.55 && a.takt > 0.06 && Math.random() < dt * 26 * Math.min(1, a.rauch)) { this.muendung(a, v3); this.dunst.neu(v3, v1.set((Math.random() - 0.5) * 0.25, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.25), { leben: 1.1 + Math.random() * 0.8, g0: 0.02, g1: 0.2 + Math.random() * 0.15, farbe: [0.27, 0.27, 0.29], grav: -0.35, zug: 1.3 }); }
      if (a.gluehMat) for (const m of a.gluehMat) { m.emissive.setRGB(1, 0.28, 0.05); m.emissiveIntensity = Math.max(0, a.glueh - 0.12) * 3.2; }
      if (a.zuend) { a.zuend.scale.setScalar(0.03 + Math.random() * 0.014); a.zuend.material.opacity = 0.75 + Math.random() * 0.25; }       // die Zuendflamme brennt immer
      this.pose(dt, s, a);
    } else { this.ladePose = 0; }
    for (const x of this.liste) { if (x !== a && x.drall > 0) x.drall = 0; if (!x.besitz && x !== a && x.platzOrt && !(x.zentPos && x.zentPos.equals(x.modell.position))) this.zentriere(x); }
    // Kamera: Stoss klingt ab, Sichtfeld Impuls
    if (this.kamRest > 1e-5) { const r = this.kamRest * naeher(dt, 7); this.blick.neig -= r; this.kamRest -= r; }
    if (s.modus !== 'flug') { this.sicht *= Math.exp(-dt * 13); const fov = this.sichtBasis + this.sicht; if (Math.abs(this.kam.fov - fov) > 0.004) { this.kam.fov = fov; this.kam.updateProjectionMatrix(); } }
    this.fxUpdate(dt, s);
    if (this.hud) this.hud.stand(a ? { w: a, mun: Math.ceil(a.mun - 1e-6), mag: a.def.werte.magazin, streu: this.streu + this.geh * 0.9 + this.luft * 2, laden: this.zust === 'laden' ? a.ladeT / a.def.werte.ladeZeit : null, hitze: a.def.schussart === 'strahl' ? a.hitze : null, heiss: a.ueberhitzt, drall: a.def.schussart === 'rotation' ? a.drall : null, sichtbar: this.zust !== 'frei' && (s.modus === 'fp' || s.modus === 'tp') } : null);
  }
  // Lage der Waffe im Bild: Grundhaltung, Heben, Nachziehen, Wiegen im Schritt, Rennen, Sprung und Landung, Atmen, Rueckstoss, Nachlade Haltung
  pose(dt, s, w) {
    const D = w.def, H = D.halt, R = D.rueck, F = this.feder;
    for (const n in F) { const f = F[n]; f.v += (-R.hart * f.x - R.daempf * f.v) * dt; f.x += f.v * dt; }
    if (this.altGier === null) { this.altGier = s.gier; this.altNeig = s.neig; } let dg = s.gier - this.altGier; if (dg > Math.PI) dg -= 2 * Math.PI; if (dg < -Math.PI) dg += 2 * Math.PI; const dn = s.neig - this.altNeig; this.altGier = s.gier; this.altNeig = s.neig;
    this.schwung.x += (THREE.MathUtils.clamp(dg * 3.2, -0.22, 0.22) - this.schwung.x) * naeher(dt, 8); this.schwung.y += (THREE.MathUtils.clamp(dn * 3.2, -0.22, 0.22) - this.schwung.y) * naeher(dt, 8);
    this.renn += ((s.tempo > 3.9 && this.zust === 'bereit' && !this.feuer ? 1 : 0) - this.renn) * naeher(dt, 7);
    // Sprung und Landung: die Waffe haengt der Bewegung nach und federt, bei der Landung sackt sie durch und nickt
    const sh = s.sprungH || 0, ziel = THREE.MathUtils.clamp(-(s.vy || 0) * 0.014, -0.075, 0.075); if (this.altSprung > 0 && sh === 0) { this.luftV -= 1.25; F.kipp.v -= 1.6; F.roll.v += 0.9; } this.altSprung = sh; this.luftAn = (this.luftAn || 0) + ((sh > 0.03 ? 1 : 0) - (this.luftAn || 0)) * naeher(dt, 12); this.luftV += ((ziel - this.luft) * 90 - this.luftV * 12) * dt; this.luft += this.luftV * dt;
    // linke Hand folgt weich ihrem Ziel (gilt in beiden Ansichten)
    const L = this.links; L.ort.lerp(L.ziel, naeher(dt, this.zust === 'laden' ? 13 : 11)); L.mix += ((L.pose === 'halten' ? 1 : 0) - L.mix) * naeher(dt, 10);
    if (s.modus !== 'fp') { this.poseTp(dt, s, w); return; }
    this.nahT = (this.nahT || 0) - dt; if (this.nahT <= 0) { this.nahT = 0.08; const z = this.zone(), k = this.kam; k.updateMatrixWorld(true); const hh = z.strahl ? z.strahl(k.getWorldPosition(v1), k.getWorldDirection(v2), 1.0) : null; this.nahZiel = hh && !hh.ziel ? THREE.MathUtils.clamp((0.95 - hh.t) / 0.5, 0, 1) : 0; } this.nah = (this.nah || 0) + ((this.nahZiel || 0) - (this.nah || 0)) * naeher(dt, 9);       // nah an einer Wand zieht sich die Waffe zurueck und kippt hoch
    const h = this.heb, hw = this.zust === 'weg' ? h * h : 1 - (1 - h) ** 3, tief = 1 - hw, nah = this.nah, geh = this.geh * (1 - this.luftAn), t = this.zeit, ph = s.phase || 0, lp = this.ladePose || 0, re = this.renn, hoch = this.kam.aspect < 1, LH = H.lade || LADEHALT;
    const x = (hoch ? H.ort[0] * 0.62 : H.ort[0]), P = this.halter.position, E = this.halter.rotation, sw = Math.sin(ph), cw = Math.cos(ph);
    // Wiegen im Schritt: liegende Acht (seitlich einmal, senkrecht zweimal je Doppelschritt), die Waffe rollt und giert leicht mit
    P.set(x + this.schwung.x * 0.11 + cw * 0.016 * geh + H.renn[0] * re + lp * LH.ort[0],
      H.ort[1] - nah * 0.05 - tief * 0.36 + Math.sin(t * 1.5) * 0.0028 * (1 - geh) - Math.abs(sw) * 0.021 * geh - this.schwung.y * 0.09 + H.renn[1] * re + this.luft + F.y.x + lp * LH.ort[1],
      H.ort[2] + F.z.x + H.renn[2] * re + lp * LH.ort[2] + tief * 0.08 + nah * 0.22 + Math.abs(sw) * 0.006 * geh);
    E.set(H.dreh[0] + F.kipp.x + nah * 0.75 - tief * 1.05 + this.schwung.y * 0.45 + Math.sin(t * 1.5 + 1) * 0.004 - re * 0.22 + lp * LH.dreh[0] - this.luft * 1.5 + Math.sin(ph * 2) * 0.014 * geh,
      H.dreh[1] + F.gier.x + this.schwung.x * 0.55 + re * 0.42 + tief * 0.5 + lp * LH.dreh[1] + sw * 0.02 * geh,
      H.dreh[2] + F.roll.x + this.schwung.x * 0.35 + tief * 0.55 + lp * LH.dreh[2] + re * 0.12 + cw * 0.034 * geh);
    // Haende: rechte fest am Griff, Abzugsfinger kruemmt sich. Linke am Vorderschaft, beim Laden fuehrt sie das Magazin.
    const HD = this.haende(w);
    if (this.handR) { setzeHand(this.handR, v2.set(HD.r.ort[0], HD.r.ort[1], HD.r.ort[2]), handQuat(HD.r.finger, HD.r.palme, false, qh), HD.r.arm, false); this.finger(this.handR, HD.r.pose, HD.r.pose, 0, this.zug * (HD.r.zug ?? 0.3)); }
    const hl = this.handL; if (hl) { handQuat(HD.l.finger, HD.l.palme, true, qh); const A = this.armL || (this.armL = [0, 0, 1]), m = L.mix; if (m > 0.002) qh.slerp(handQuat(HD.lade.finger, HD.lade.palme, true, q1), m);
      for (let i = 0; i < 3; i++) A[i] = HD.l.arm[i] + (HD.lade.arm[i] - HD.l.arm[i]) * m; setzeHand(hl, L.ort, qh, A, true); this.finger(hl, HD.l.pose, HD.lade.pose, m); }
  }
  // Third Person: die Waffe liegt in echter Groesse vor der Brust, Lauf in Blickrichtung. Beide Arme greifen hin (Zwei Knochen IK an Oberarm und Unterarm),
  // der Oberkoerper folgt dem Blick und steht leicht schraeg, Rueckstoss und Nachladen laufen am Koerper mit.
  poseTp(dt, s, w) {
    const ich = this.ich, K = ich.koerper, F = this.feder, D = w.def, hw = this.zust === 'weg' ? this.heb : 1 - (1 - this.heb) ** 2, lp = this.ladePose || 0, T = { ...TP[D.halt.zwei ? 'lang' : 'kurz'], ...(D.tp || {}) }, mass = (ich.hoehe || 1.7) / 1.7, geh = this.geh, ph = s.phase || 0;
    if (K && !K._waffe) { K._waffe = true; const alt = K.zusatz; K.zusatz = (k, t, g) => { if (alt) alt(k, t, g); const W = this; if (!W.akt || W.modus === 'fp') return; const a = W.tpHeb || 0, n = W.tpNeig || 0, r = W.feder.kipp.x, sch = W.tpSchraeg || 0;
      k.dreh('spine', AX, (-n * 0.5 - r * 0.4) * a); k.dreh('head', AX, -n * 0.3 * a); k.dreh('spine', AY, -sch * a); k.dreh('head', AY, sch * 0.85 * a);
      k.dreh('arm_R', AX, -0.9 * a); k.dreh('arm_L', AX, -0.9 * a); k.dreh('forearm_R', AX, -0.5 * a); k.dreh('forearm_L', AX, -0.5 * a); }; }       // Arme grob nach vorn, den Rest stellt die IK
    // Der Lauf zeigt auf den Punkt, auf den die Kamera zielt (sie steht hoeher als die Waffe): so haengt die Waffe nicht nach unten, wenn die Kamera leicht herabschaut
    this.tpT = (this.tpT || 0) - dt; const hoehe = T.hoehe * mass, wp = ich.wurzel.position; if (this.tpT <= 0 || !this.tpPunkt) { this.tpT = 0.1; const { o, d } = this.zielStrahl(0), z = this.zone(), hh = z.strahl ? z.strahl(o, d, 60) : null; (this.tpPunkt || (this.tpPunkt = new THREE.Vector3())).copy(o).addScaledVector(d, hh ? Math.max(hh.t, 3) : 40); }
    const zn = Math.atan2(this.tpPunkt.y - wp.y - hoehe, Math.max(1.5, Math.hypot(this.tpPunkt.x - wp.x, this.tpPunkt.z - wp.z))); this.tpN = this.tpN === undefined ? zn : this.tpN + (zn - this.tpN) * naeher(dt, 10);
    this.tpHeb = hw; this.tpNeig = this.tpN; this.tpSchraeg = T.schraeg;
    const neig = this.tpN * hw + F.kipp.x * 0.7 - (1 - hw) * 0.95 + lp * T.lade[0]; this.tp.rotation.set(neig, Math.PI + F.gier.x + lp * T.lade[1], F.roll.x + lp * T.lade[2], 'YXZ');
    // Drehpunkt in Schulterhoehe, die Waffe schwenkt um ihn mit dem Blick hoch und runter. Raum der Figur: vorn +Z, rechts -X
    v1.set(-T.ort[0], T.ort[1], T.ort[2] + F.z.x * 1.2).multiplyScalar(mass); v1.y -= (Math.abs(Math.sin(ph)) * 0.012 * geh + (1 - hw) * 0.12) * mass - this.luft * 0.6; e1.set(-neig, 0, 0); v1.applyEuler(e1);
    this.tp.position.set(0, hoehe + (ich.modell && ich.modell.position ? ich.modell.position.y : 0), 0).add(v1); this.tp.scale.setScalar(1);
    if (K && K.k && K.k.arm_R && K.k.forearm_R && w.modell.parent === this.tp) { ich.wurzel.updateMatrixWorld(true); const M = w.modell, wm = ich.wurzel.matrixWorld;
      vd.set(-0.75, -1, -0.25).transformDirection(wm); this.armIK(K.k.arm_R, K.k.forearm_R, M.localToWorld(v1.set(T.handR[0], T.handR[1], T.handR[2])), vd, T.dehn);
      if (K.k.arm_L && K.k.forearm_L) { vd.set(0.75, -1, -0.25).transformDirection(wm); const gl = T.griffL, m = this.links.mix; v1.copy(this.links.ort); if (gl) v1.set(gl[0], gl[1], gl[2]).lerp(this.links.ort, m);       // die kurzen Arme der Figur reichen nicht bis zum Vorderschaft: eigener Griffpunkt, beim Laden fuehrt die Hand das Magazin
        this.armIK(K.k.arm_L, K.k.forearm_L, M.localToWorld(v1.add(v2.set(T.handL[0], T.handL[1], T.handL[2]))), vd, T.dehn); } this.armGedehnt = true; }
  }
  // Wo sitzt die Hand der Figur? Die Figuren haben keinen Handknochen, die Hand haengt am Unterarm und liegt in der Ruhelage nicht auf seiner Achse.
  // Einmal aus dem Netz gemessen: Schwerpunkt des fernsten Fuenftels aller Punkte, die am Unterarm haengen (im Raum des Knochens).
  handOrt(unter) {
    if (unter.userData.handOrt) return unter.userData.handOrt; const aus = unter.userData.handOrt = new THREE.Vector3(0, 0.2, 0); let netz = null; if (this.ich.modell && this.ich.modell.traverse) this.ich.modell.traverse(o => { if (!netz && o.isSkinnedMesh && o.skeleton.bones.includes(unter)) netz = o; }); if (!netz) return aus;
    const bi = netz.skeleton.bones.indexOf(unter), m = new THREE.Matrix4().multiplyMatrices(netz.skeleton.boneInverses[bi], netz.bindMatrix), P = netz.geometry.attributes.position, SI = netz.geometry.attributes.skinIndex, SW = netz.geometry.attributes.skinWeight, pkt = [], v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { let g = 0; for (let j = 0; j < 4; j++) if (SI.getComponent(i, j) === bi) g += SW.getComponent(i, j); if (g > 0.6) { v.fromBufferAttribute(P, i).applyMatrix4(m); pkt.push([v.lengthSq(), v.x, v.y, v.z]); } }
    if (pkt.length < 8) return aus; pkt.sort((a, b) => b[0] - a[0]); const n = Math.max(4, Math.round(pkt.length * 0.2)); aus.set(0, 0, 0); for (let i = 0; i < n; i++) { aus.x += pkt[i][1]; aus.y += pkt[i][2]; aus.z += pkt[i][3]; } return aus.multiplyScalar(1 / n);
  }
  // Zwei Knochen IK: Oberarm und Unterarm so drehen, dass die Hand am Ziel liegt. pol = wohin der Ellbogen zeigt, dehn = wie weit sich der Arm strecken darf.
  armIK(ober, unter, ziel, pol, dehn = 1) {
    ober.scale.setScalar(1); ober.updateWorldMatrix(true, true); const H = this.handOrt(unter), S = i1.setFromMatrixPosition(ober.matrixWorld), E = i2.setFromMatrixPosition(unter.matrixWorld); let l1 = S.distanceTo(E), l2 = H.length() * i7.setFromMatrixColumn(unter.matrixWorld, 0).length(); if (!(l1 > 1e-5) || !(l2 > 1e-5)) return;
    const d = i3.copy(ziel).sub(S); let dist = d.length(); if (!(dist > 1e-5)) return; d.multiplyScalar(1 / dist);
    const st = THREE.MathUtils.clamp(dist / ((l1 + l2) * 0.97), 1, dehn); if (st > 1.001) { ober.scale.setScalar(st); ober.updateWorldMatrix(false, true); E.setFromMatrixPosition(unter.matrixWorld); l1 *= st; l2 *= st; }       // Comic Figur: der Arm darf sich etwas strecken
    dist = THREE.MathUtils.clamp(dist, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), p = i4.copy(pol).addScaledVector(d, -pol.dot(d)); if (p.lengthSq() < 1e-8) p.set(0, -1, 0); p.normalize();
    const En = i5.copy(S).addScaledVector(d, a).addScaledVector(p, h), Tn = i6.copy(S).addScaledVector(d, dist);
    this.richte(ober, E.sub(S).normalize(), i7.copy(En).sub(S).normalize()); this.richte(unter, i2.copy(H).transformDirection(unter.matrixWorld), i7.copy(Tn).sub(En).normalize());
  }
  richte(k, von, nach) { q1.setFromUnitVectors(von, nach); k.getWorldQuaternion(q2).premultiply(q1); k.parent.getWorldQuaternion(q1).invert(); k.quaternion.copy(q1.multiply(q2)); k.updateWorldMatrix(false, true); }
  fxUpdate(dt, s) {
    const px = innerHeight * this.renderer.getPixelRatio() / (2 * Math.tan(this.kamAktiv.fov * GRAD / 2)); this.glut.update(dt, px); this.dunst.update(dt, px);
    // Muendungsfeuer steht nur fuer einen Wimpernschlag, das Licht klingt ab
    this.blitzT += dt; if (this.blitz.visible && this.blitzT > 0.045) this.blitz.visible = false; const a = this.akt, dauer = a && (a.flammeAn || a.strahlAn); if (!dauer) this.licht.intensity *= Math.exp(-dt * 38); if (this.licht.intensity < 0.02) this.licht.intensity = 0;
    if (!(a && a.strahlAn) && this.strahlKern.visible) this.zeigeStrahl(false); if (!(a && a.flammeAn && (a.druck || 0) > 0.05)) { this.flammKern.visible = false; this.flammInnen.visible = false; } if (!(a && a.auf > 0.02)) this.strahlStart.visible = false;
    // Brandherde: Flammen zuengeln an der Flaeche hoch, werden kleiner und verloeschen mit etwas Rauch. Licht und Flimmern bleiben, solange es brennt.
    for (let i = this.herde.length - 1; i >= 0; i--) { const H = this.herde[i]; H.t -= dt; if (H.t <= 0) { this.herde.splice(i, 1); continue; } const st = Math.min(1, H.t / 1.3); H.e += dt * (this.mobil ? 16 : 30) * (0.35 + 0.65 * st);
      while (H.e >= 1) { H.e--; v1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.26); v1.addScaledVector(H.n, -v1.dot(H.n)); v3.copy(H.p).add(v1); v2.copy(H.n).multiplyScalar(0.12 + Math.random() * 0.2); v2.y += 0.6 + Math.random() * 0.9 * st;
        this.glut.neu(v3, v2, { leben: 0.3 + Math.random() * 0.3, g0: 0.05 + 0.08 * st, g1: 0.16 + Math.random() * 0.14 * st, farbe: [1.15, 0.48 + Math.random() * 0.16, 0.08], grav: -1.3, zug: 2.2 });
        this.dunst.neu(v3, v2.multiplyScalar(0.8), { leben: 0.28 + Math.random() * 0.26, g0: 0.07 + 0.07 * st, g1: 0.1 + Math.random() * 0.1 * st, farbe: [1.0, 0.36 + Math.random() * 0.2, 0.03], grav: -1.1, zug: 2.4 }); }       // deckende Flamme: additiv allein verschwindet auf weissen Flaechen
      if (Math.random() < dt * 4) this.dunst.neu(v3.copy(H.p).addScaledVector(H.n, 0.1), v1.copy(H.n).multiplyScalar(0.25).setY(0.9 + Math.random() * 0.4), { leben: 1.2 + Math.random() * 0.6, g0: 0.08, g1: 0.45, farbe: [0.15, 0.14, 0.14], grav: -0.4, zug: 1 }); }
    if (this.herde.length && !dauer) { const H = this.herde[this.herde.length - 1], st = Math.min(1, H.t / 1.3); this.licht.position.copy(H.p).addScaledVector(H.n, 0.35); this.licht.color.set('#ff8a3a'); this.licht.intensity = Math.max(this.licht.intensity, 4 * st * (0.75 + 0.25 * Math.sin(this.zeit * 31)));
      if (!this.flimmerZiel) { this.flimmerZiel = 1.5 * st; this.flimmerOrt = (this.flimmerOrt || new THREE.Vector3()).copy(H.p); } }
    // Hitzeflimmern: Staerke und Ort im Bild (die Zonen Nachbearbeitung liest das)
    this.flimmer.staerke += ((this.flimmerZiel || 0) - this.flimmer.staerke) * naeher(dt, this.flimmerZiel ? 6 : 2.2); if (this.flimmerOrt && this.flimmer.staerke > 0.01) { v1.copy(this.flimmerOrt).project(this.kamAktiv); this.flimmer.x = v1.x * 0.5 + 0.5; this.flimmer.y = v1.y * 0.5 + 0.5; }
    // Huelsen: Flug mit Drall, prallen am Boden ab und klingen
    const boden = this.ich.wurzel.position.y - (this.ich.sprungH || 0); let lebt = false;
    for (let i = 0; i < this.hN; i++) { if (this.hl[i] <= 0) continue; lebt = true; this.hl[i] -= dt; const k = i * 3; if (this.hb[i] < 3) { this.hv[k + 1] -= 9.8 * dt; this.hp[k] += this.hv[k] * dt; this.hp[k + 1] += this.hv[k + 1] * dt; this.hp[k + 2] += this.hv[k + 2] * dt;
        const W = this.hw[i]; q1.setFromEuler(e1.set(W.x * dt, W.y * dt, W.z * dt)); this.hq[i].multiply(q1);
        if (this.hp[k + 1] < boden + this.hg[i * 2]) { this.hp[k + 1] = boden + this.hg[i * 2]; this.hb[i]++; if (this.hb[i] === 1) this.klang('huelse', 0.9); else if (this.hb[i] === 2) this.klang('huelse', 0.4); this.hv[k + 1] = Math.abs(this.hv[k + 1]) * 0.38; this.hv[k] *= 0.55; this.hv[k + 2] *= 0.55; W.multiplyScalar(0.45); if (this.hb[i] >= 3) { this.hq[i].setFromEuler(e1.set(0, Math.random() * 6.283, 0)); } } }
      const g = this.hl[i] > 0 ? Math.min(1, this.hl[i] * 3) : 0; m1.compose(v1.set(this.hp[k], this.hp[k + 1], this.hp[k + 2]), this.hq[i], v2.set(this.hg[i * 2] * g, this.hg[i * 2] * g, this.hg[i * 2 + 1] * g)); this.huelsen.setMatrixAt(i, m1); }
    if (lebt || this.hLebt) this.huelsen.instanceMatrix.needsUpdate = true; this.hLebt = lebt;
    // Leuchtspuren
    let sp = false; for (let i = 0; i < this.sN; i++) { if (this.sl[i] <= -1) continue; this.sl[i] -= dt; if (this.sl[i] > 0) this.spuren.setMatrixAt(i, this.sm[i]); else { m1.makeScale(0, 0, 0); this.spuren.setMatrixAt(i, m1); this.sl[i] = -2; } sp = true; } if (sp) this.spuren.instanceMatrix.needsUpdate = true;
    // herausgefallene Magazine
    for (const f of this.fallteile) { if (f.ruht) continue; f.v.y -= 9.8 * dt; f.o.position.addScaledVector(f.v, dt); f.o.rotateX(f.w.x * dt); f.o.rotateZ(f.w.z * dt);
      if (f.o.position.y < boden + f.h) { f.o.position.y = boden + f.h; f.n++; this.klang('magboden', f.n === 1 ? 1 : 0.4); f.v.y = Math.abs(f.v.y) * 0.3; f.v.x *= 0.5; f.v.z *= 0.5; f.w.multiplyScalar(0.4); if (f.n >= 2 || f.v.y < 0.5) { f.ruht = true; f.o.rotation.set(Math.PI / 2, 0, Math.random() * 6.283); f.o.position.y = boden + 0.014; } } }
  }
}
