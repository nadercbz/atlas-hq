// Gegner der Wueste (PLAN_ARSENAL.md, Phase 5): Zombies mit Zustaenden, Treffer Reaktion je Koerperzone, Wellen, Leben des Spielers, Munitionskisten, Ton.
//
// Modelle (Vertrag, liefert der Blender Agent): assets/figuren/gegner.json plus die dort genannten GLB (zombie_a.glb, zombie_b.glb).
//   Liste oder { gegner: [...] }. Je Eintrag: id, datei (oder glb), hoehe, hueft_hoehe, knochen [...],
//   trefferzonen: [{ knochen, zone, radius, a: [x, y, z], b: [x, y, z], schaden_faktor }]  Kapsel in der Ruhepose im Raum der Figur (so liefert es der Blender Agent).
//   Sie wird hier einmal in den Raum ihres Knochens umgerechnet und folgt ihm dann. Mit raum: "knochen" (oder von und bis) gelten die Punkte schon im Raum des Knochens.
//   zone wird auf kopf | brust | arm_l | arm_r | bein_l | bein_r abgebildet (huefte zaehlt als brust, oberarm_l als arm_l, unterschenkel_r als bein_r).
//   Knochen wie bei den Figuren: hips, spine, head, arm_L, forearm_L, arm_R, forearm_R, leg_L, shin_L, leg_R, shin_R. Die Figur schaut nach +Z, oben ist +Y, ihr linkes Bein liegt bei +X.
// Solange es die Dateien nicht gibt, steht eine vorhandene Figur (nader.glb) grau eingefaerbt als Stellvertreter da, ihre Kapseln werden aus dem Skelett gerechnet.
//
// Bewegung direkt an den Knochen wie in src/bewegung.js (gleiche Achsen: Drehung um X negativ = Bein oder Arm nach vorn, positiv = Knie beugen oder vorbeugen).
// Treffer kommen aus src/waffen.js ueber den Vertrag der Zone: strahl() liefert { t, n, ziel }, ziel.treffer({ art, schaden, punkt, richtung, brennt }).
// art kugel: Stoss in Schussrichtung. Minigun (schussart rotation): haelt auf. flamme: setzt in Brand. strahl: schneidet durch mehrere.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m1 = new THREE.Matrix4();
const naeher = (dt, k) => 1 - Math.exp(-dt * k), klemm = (x, a, b) => Math.min(b, Math.max(a, x)), weich = (x) => { x = klemm(x, 0, 1); return x * x * (3 - 2 * x); };
const winkelDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
// Schaden je Zone, Name fuer die Anzeige
export const ZONEN = { kopf: { mal: 2.6 }, brust: { mal: 1 }, arm_l: { mal: 0.6 }, arm_r: { mal: 0.6 }, bein_l: { mal: 0.7 }, bein_r: { mal: 0.7 } };
const TYPEN = { schlurfer: { tempo: 1.25, leben: 100, schlag: 13 }, laeufer: { tempo: 2.9, leben: 70, schlag: 10 } };
const BEIN_KAPUTT = 42, ARM_LAHM = 40, LEBEN_MAX = 100, FERN_AB = 25;
// Wucht eines Kugeltreffers je Schussart (ueberschreibbar je Waffe mit werte.wucht): die Pistole schlaegt hart ein, das Sturmgewehr mittel, die Minigun haelt auf statt zu stossen
const WUCHT = { einzel: 1.45, dauer: 1.0, rotation: 0.6 };
function zoneAus(name) { const n = String(name || '').toLowerCase(), l = /(_l|\.l|links|left)\b|_l_|^l_/.test(n); if (/head|kopf|neck|hals/.test(n)) return 'kopf'; if (/arm|hand|shoulder|schulter/.test(n)) return l ? 'arm_l' : 'arm_r'; if (/leg|shin|bein|schenkel|thigh|calf|foot|fuss|knie/.test(n)) return l ? 'bein_l' : 'bein_r'; return 'brust'; }

// ---------------------------------------------------------------- Modelle nach Vertrag laden, sonst Stellvertreter
async function ladeModelle() {
  const lader = new GLTFLoader(), typen = []; let liste = [];
  try { const r = await fetch('./assets/figuren/gegner.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); liste = Array.isArray(j) ? j : (j.gegner || j.figuren || j.modelle || Object.entries(j).map(([id, e]) => ({ id, ...e }))); } } catch (e) { liste = []; }
  for (const e of liste) { const datei = e.datei || e.glb || (e.id ? e.id + '.glb' : null); if (!datei) continue; try { const g = await lader.loadAsync('./assets/figuren/' + datei); const typ = bereite(g.scene, e, false); typen.push(typ);
      // leichte Fassung fuer die Ferne (rund 8.000 Dreiecke, gleiches Skelett, gleiche UV): <name>_fern.glb oder e.fern. Fehlt sie, bleibt es beim vollen Netz.
      const fern = e.fern || datei.replace(/\.glb$/i, '_fern.glb'); try { const k = await fetch('./assets/figuren/' + fern, { method: 'HEAD' }); if (k.ok) { const f = await lader.loadAsync('./assets/figuren/' + fern); f.scene.traverse(o => { if (o.isSkinnedMesh && !typ.fernGeo) { typ.fernGeo = o.geometry; o.material.dispose && Object.values(o.material).forEach(t => t && t.isTexture && t.dispose()); } }); } } catch (err2) { }
    } catch (err) { console.warn('Gegner Modell fehlt:', datei); } }
  if (!typen.length) {       // Stellvertreter: eine vorhandene Figur mit Armen
    let e = { id: 'nader', datei: 'nader.glb', hoehe: 1.7 }; try { const r = await fetch('./assets/figuren/figuren.json'); if (r.ok) { const f = (await r.json()).find(x => x.id === 'nader'); if (f) e = { ...f, huefthoehe: f.gelenke && f.gelenke.huefte }; } } catch (err) { }
    try { const g = await lader.loadAsync('./assets/figuren/' + e.datei); typen.push(bereite(g.scene, e, true)); } catch (err) { console.warn('Gegner: kein Modell ladbar'); }
  }
  return typen;
}
export function bereite(szene, e, stellvertreter) {
  szene.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(szene), bh = box.max.y - box.min.y; let hoehe = +e.hoehe || bh; if (e.hoehe && bh > 0.01 && Math.abs(bh - hoehe) / hoehe > 0.06) { szene.scale.multiplyScalar(hoehe / bh); szene.updateMatrixWorld(true); }
  const K = {}; szene.traverse(o => { if (o.isBone) K[o.name] = o; }); const P = (n) => K[n] ? new THREE.Vector3().setFromMatrixPosition(K[n].matrixWorld) : null;
  const kapseln = []; const roh = e.trefferzonen || e.zonen || e.kapseln; const rohListe = Array.isArray(roh) ? roh : roh ? Object.entries(roh).map(([knochen, k]) => ({ knochen, ...k })) : [];
  const ms = szene.scale.x; for (const k of rohListe) { const kn = k.knochen || k.bone; if (!K[kn]) continue; const imKnochen = k.raum === 'knochen' || !!k.von, a = new THREE.Vector3(...(k.von || k.a || k.start || [0, 0, 0])), b = new THREE.Vector3(...(k.bis || k.b || k.ende || [0, +(k.laenge || k.l || 0.2), 0]));
    const rad = +(k.radius || k.r || 0.1); if (!imKnochen) { const l = a.distanceTo(b); if (l > 2 * rad) { const ri = b.clone().sub(a).multiplyScalar(rad / l); a.add(ri); b.sub(ri); } else { a.lerp(b, 0.5); b.copy(a); }       // a und b sind die aeusseren Enden: die Kappen liegen innen, sonst reicht der Kopf bis in die Brust
      const inv = m1.copy(K[kn].matrixWorld).invert(); a.multiplyScalar(ms).applyMatrix4(inv); b.multiplyScalar(ms).applyMatrix4(inv); }       // Raum der Figur: an den Knochen haengen
    kapseln.push({ knochen: kn, zone: ZONEN[k.zone || k.name || k.art] ? (k.zone || k.name || k.art) : zoneAus(k.zone || k.name || kn), r: +(k.radius || k.r || 0.1) * (imKnochen ? 1 : ms), mal: +k.schaden_faktor || 0, a, b }); }
  if (!kapseln.length) {       // Kapseln aus dem Skelett: Strecken im Modellraum, umgerechnet in den Raum des Knochens
    const h = hoehe, lokal = (kn, zone, A, Bp, r) => { if (!K[kn] || !A || !Bp) return; const inv = m1.copy(K[kn].matrixWorld).invert(); kapseln.push({ knochen: kn, zone, r, a: A.clone().applyMatrix4(inv), b: Bp.clone().applyMatrix4(inv) }); };
    const kopf = P('head'), hips = P('hips'), hoch = (p, d) => p && p.clone().add(new THREE.Vector3(0, d, 0));
    if (kopf) { const kr = Math.max(0.09, (h - kopf.y) * 0.46); lokal('head', 'kopf', hoch(kopf, kr * 0.75), hoch(kopf, (h - kopf.y) - kr * 0.85), kr); }
    if (hips && kopf) { lokal('spine', 'brust', hoch(hips, 0.06 * h), hoch(kopf, -0.05 * h), 0.125 * h); lokal('hips', 'brust', hoch(hips, -0.04 * h), hoch(hips, 0.05 * h), 0.12 * h); }
    for (const [s, z] of [['L', 'l'], ['R', 'r']]) { const arm = P('arm_' + s), unter = P('forearm_' + s), bein = P('leg_' + s), schien = P('shin_' + s);
      if (arm && unter) { lokal('arm_' + s, 'arm_' + z, arm, unter, 0.045 * h); lokal('forearm_' + s, 'arm_' + z, unter, unter.clone().add(unter.clone().sub(arm).multiplyScalar(1.15)), 0.042 * h); }
      if (bein && schien) { lokal('leg_' + s, 'bein_' + z, bein, schien, 0.07 * h); lokal('shin_' + s, 'bein_' + z, schien, new THREE.Vector3(schien.x, 0.04, schien.z), 0.06 * h); } }
  }
  const hp = P('hips');
  return { id: e.id || 'gegner', szene, hoehe, huefte: +(e.hueft_hoehe || e.huefthoehe || e.huefte || (hp ? hp.y : hoehe * 0.5)), kapseln, stellvertreter, arme: !!K.arm_L };
}
// Stellvertreter grau einfaerben: Textur entsaettigen, fahler Ton
function grau(m) { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.22);'); }; m.customProgramCacheKey = () => 'gegner-grau'; }

// ---------------------------------------------------------------- Teilchen: Staub und Fetzen (weich), Flammen und Glut (additiv)
class Wolke {
  constructor(n, additiv) {
    this.n = n; this.z = 0; this.lebt = 0; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.f = new Float32Array(n * 3); this.d = new Float32Array(n * 3); this.alt = new Float32Array(n); this.leben = new Float32Array(n); this.g0 = new Float32Array(n); this.g1 = new Float32Array(n); this.grav = new Float32Array(n); this.zug = new Float32Array(n);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); geo.setAttribute('farbe', new THREE.BufferAttribute(this.f, 3)); geo.setAttribute('dat', new THREE.BufferAttribute(this.d, 3));
    this.mat = new THREE.ShaderMaterial({ uniforms: { uPx: { value: 800 } }, transparent: true, depthWrite: false, blending: additiv ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 farbe; attribute vec3 dat; uniform float uPx; varying vec3 vF; varying float vA; varying float vK; void main(){ vF = farbe; vA = dat.z; vK = dat.x; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = dat.z > 0.0 ? min(dat.y * uPx / max(-mv.z, 0.05), 360.0) : 0.0; }`,
      fragmentShader: additiv ? `precision highp float; varying vec3 vF; varying float vA; varying float vK; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; float s = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(vF * mix(vec3(1.6, 1.2, 0.7), vec3(0.9, 0.2, 0.03), smoothstep(0.0, 0.85, vK)) * s * s * vA, 1.0); }`
        : `precision highp float; varying vec3 vF; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vF, min(1.0, smoothstep(0.5, 0.0, d) * vA * 1.05)); }` });
    this.netz = new THREE.Points(geo, this.mat); this.netz.frustumCulled = false; this.netz.visible = false; this.netz.renderOrder = additiv ? 6 : 5;
  }
  neu(p, vx, vy, vz, leben, g0, g1, farbe, grav = 0, zug = 0) { const i = this.z, k = i * 3; this.z = (i + 1) % this.n; this.p[k] = p.x; this.p[k + 1] = p.y; this.p[k + 2] = p.z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz; this.f[k] = farbe[0]; this.f[k + 1] = farbe[1]; this.f[k + 2] = farbe[2]; this.alt[i] = 0; this.leben[i] = leben; this.g0[i] = g0; this.g1[i] = g1; this.grav[i] = grav; this.zug[i] = zug; this.lebt = Math.max(this.lebt, leben + 0.1); this.netz.visible = true; }
  update(dt, px) {
    if (!this.netz.visible) return; this.lebt -= dt; if (this.lebt <= 0) { this.netz.visible = false; this.d.fill(0); this.netz.geometry.attributes.dat.needsUpdate = true; return; } this.mat.uniforms.uPx.value = px;
    for (let i = 0; i < this.n; i++) { const L = this.leben[i]; if (L <= 0) continue; const k = i * 3; this.alt[i] += dt; const a = this.alt[i] / L; if (a >= 1) { this.leben[i] = 0; this.d[k + 2] = 0; continue; } const z = Math.exp(-this.zug[i] * dt); this.v[k] *= z; this.v[k + 1] = this.v[k + 1] * z - this.grav[i] * dt; this.v[k + 2] *= z; this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt; this.d[k] = a; this.d[k + 1] = this.g0[i] + (this.g1[i] - this.g0[i]) * Math.sqrt(a); this.d[k + 2] = Math.min(1, a * 9) * (1 - a) * (1 - a * a * 0.5); }
    const A = this.netz.geometry.attributes; A.position.needsUpdate = true; A.dat.needsUpdate = true; A.farbe.needsUpdate = true;
  }
  leeren() { this.leben.fill(0); this.d.fill(0); this.lebt = 0; this.netz.visible = false; }
}

// ---------------------------------------------------------------- ein Zombie
class Zombie {
  constructor(typ, nr, G) {
    this.G = G; this.nr = nr; this.M = typ; this.aktiv = false; this.wurzel = new THREE.Group(); this.kipp = new THREE.Group(); this.wurzel.add(this.kipp); this.modell = SkeletonUtils.clone(typ.szene); this.kipp.add(this.modell); this.wurzel.visible = false;
    this.k = {}; this.ruhe = {}; this.welt = {}; this.d = {}; this.modell.updateMatrixWorld(true); const inv = this.modell.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.modell.traverse(o => { if (o.isBone) { this.k[o.name] = o; this.ruhe[o.name] = o.quaternion.clone(); this.welt[o.name] = o.getWorldQuaternion(new THREE.Quaternion()).premultiply(inv); this.d[o.name] = new THREE.Quaternion(); }
      if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; const m = o.material = o.material.clone(); m.roughness = 0.8; m.metalness = 0; m.envMap = null; this.grund = typ.stellvertreter ? new THREE.Color(0.62, 0.7, 0.6) : m.color.clone(); if (typ.stellvertreter) grau(m); m.emissive = new THREE.Color(0, 0, 0); this.mat = m; this.netz = o;
        if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.boundingSphere.radius *= 1.9; o.frustumCulled = true; } else o.frustumCulled = false; } });
    // Ferne: zweites Netz am selben Skelett und mit demselben Material, es ist immer nur eines von beiden sichtbar (Umschalten in Gegner.update)
    this.fern = null; if (typ.fernGeo && this.netz && this.netz.isSkinnedMesh) { const n = this.netz, f = new THREE.SkinnedMesh(typ.fernGeo, n.material); f.position.copy(n.position); f.quaternion.copy(n.quaternion); f.scale.copy(n.scale); n.parent.add(f); f.bind(n.skeleton, n.bindMatrix); f.castShadow = f.receiveShadow = false; f.boundingSphere = n.boundingSphere.clone(); f.frustumCulled = true; f.visible = false; this.fern = f; }
    this.kap = typ.kapseln.map(c => ({ ...c, bone: this.k[c.knochen] })).filter(c => c.bone);
    this.F = {}; for (const n of ['kopfX', 'kopfZ', 'rumpfX', 'rumpfY', 'armL', 'armR', 'beinL', 'beinR', 'hock']) this.F[n] = { x: 0, v: 0 };
    this.ziel = { ort: new THREE.Vector3(), radius: 0.5, treffer: (info) => G.treffer(this, info, 'brust', this.ziel.ort) }; this.strahlPunkt = new THREE.Vector3(); this.saat = Math.random() * 100;
  }
  dreh(name, achse, winkel) { const d = this.d[name]; if (d && winkel) d.premultiply(q1.setFromAxisAngle(achse, winkel)); }
  setze(x, z, typName, lebenMal) {
    const T = TYPEN[typName]; this.typ = typName; this.T = T; this.x = x; this.z = z; this.y = this.G.gel.hT(x, z); this.gier = Math.random() * 6.283; this.vx = 0; this.vz = 0; this.tempo = 0; this.phase = Math.random() * 6; this.zeit = Math.random() * 10; this.hp = T.leben * lebenMal; this.hpMax = this.hp;
    this.zust = 'aufsteigen'; this.t = 0; this.tot = false; this.beinS = [0, 0]; this.armS = [0, 0]; this.brennT = 0; this.kohle = 0; this.halt = 0; this.taumel = 0; this.heiss = 0; this.slow = 0; this.kriecht = false; this.starr = false; this.fallX = 0; this.fallZ = 0; this.fall = 0; this.heb = 0; this.ziX = x; this.ziZ = z; this.irrT = 0; this.stoehnT = 1 + Math.random() * 6; this.wach = false; this.schlug = false; this.rest = 0; this.schrittAlt = 0; this.tief = -this.M.hoehe * 1.02; this.hell = 1; this.ruck = 0; if (this.fern) { this.fern.visible = false; this.netz.visible = true; }
    for (const n in this.F) { this.F[n].x = 0; this.F[n].v = 0; } this.aktiv = true; this.wurzel.visible = true; this.kipp.rotation.set(0, 0, 0); this.mat.color.copy(this.grund); this.mat.emissive.setRGB(0, 0, 0); this.stelle();
  }
  frei() { this.aktiv = false; this.wurzel.visible = false; }
  stelle() { this.wurzel.position.set(this.x, this.y + this.tief, this.z); this.wurzel.rotation.y = this.gier; }
  get lebt() { return this.aktiv && !this.tot; }
  get liegt() { return this.zust === 'liegen' || this.zust === 'versinken' || this.zust === 'fallen'; }
  // Kopf oder Brust in der Welt (fuer Flammen, Ton, Effekte)
  ort(aus, hoch = 0.62) { return aus.set(this.x, this.y + this.tief + this.M.hoehe * hoch * (this.kriecht || this.liegt ? 0.25 : 1), this.z); }

  // Entscheiden: was will der Zombie in diesem Zustand
  denke(dt, S) {
    const G = this.G, dx = S.px - this.x, dz = S.pz - this.z, ab = Math.hypot(dx, dz); this.t += dt; let ziel = 0, zx = dx, zz = dz;
    if (this.starr && (this.zust === 'irren' || this.zust === 'wittern' || this.zust === 'verfolgen')) { this.zielTempo = 0; this.zx = 0; this.zz = 0; this.ab = ab; return; }       // Pruefhilfe: steht still und entscheidet nichts (Bildfolgen der Treffer)
    switch (this.zust) {
      case 'aufsteigen': this.tief = -this.M.hoehe * 1.02 * (1 - weich(this.t / 1.5)); if (this.t < 1.3 && Math.random() < dt * 30) G.staubBei(this.x + (Math.random() - 0.5) * 0.6, this.y + 0.1, this.z + (Math.random() - 0.5) * 0.6, 1); if (this.t >= 1.5) { this.tief = 0; this.wechsel(S.alarm ? 'verfolgen' : 'irren'); } break;
      case 'irren': {
        this.irrT -= dt; if (this.irrT <= 0 || Math.hypot(this.ziX - this.x, this.ziZ - this.z) < 0.6) { this.irrT = 3 + Math.random() * 5; const w = Math.atan2(dx, dz) + (Math.random() - 0.5) * 3.6, l = 3 + Math.random() * 7; this.ziX = this.x + Math.sin(w) * l; this.ziZ = this.z + Math.cos(w) * l; this.rast = Math.random() < 0.3 ? 1 + Math.random() * 2 : 0; }
        if (this.rast > 0) { this.rast -= dt; ziel = 0; } else { ziel = 0.5; zx = this.ziX - this.x; zz = this.ziZ - this.z; }
        const vorn = (Math.sin(this.gier) * dx + Math.cos(this.gier) * dz) / Math.max(ab, 0.01);       // riecht nach vorn weiter als nach hinten
        if (S.spielerLebt && (ab < (vorn > 0.2 ? 19 : 8) || (S.laut > 0 && ab < 60) || S.alarm)) this.wechsel('wittern');
        break; }
      case 'wittern': ziel = 0; if (this.t > this.dauer) { this.wechsel('verfolgen'); G.stoehne(this, 1.2); } break;
      case 'verfolgen': {
        if (!S.spielerLebt) { this.wechsel('irren'); break; } ziel = this.T.tempo; if (this.kriecht) ziel = 0.55; else if (this.beinS[0] >= BEIN_KAPUTT || this.beinS[1] >= BEIN_KAPUTT) ziel *= 0.5; if (this.brennT > 0) ziel = Math.max(ziel * 1.3, this.kriecht ? 0.8 : 2.3);
        if (ab < (this.kriecht ? 1.1 : 1.45) && this.brennT <= 0.01) this.wechsel('angriff'); if (this.brennT > 0) { const w = Math.sin(this.zeit * 3.1 + this.saat) * 0.9; zx = dx * Math.cos(w) - dz * Math.sin(w); zz = dx * Math.sin(w) + dz * Math.cos(w); }       // brennend rennt er im Zickzack weiter
        break; }
      case 'angriff': ziel = this.t < 0.34 ? 0.5 : 0; if (!this.schlug && this.t >= 0.4) { this.schlug = true; const vorn = Math.sin(this.gier) * dx + Math.cos(this.gier) * dz; G.klang('schwung', this.x, this.z, 0.7); if (ab < 2.0 && vorn > ab * 0.35) G.spielerTreffer(this); } if (this.t > 1.05) this.wechsel('verfolgen'); break;
      case 'taumeln': ziel = 0; if (this.t > this.dauer) this.wechsel(this.wach || S.alarm ? 'verfolgen' : 'wittern'); break;
      case 'fallen': ziel = 0; this.fall = Math.min(1, this.t / 0.62); if (this.fall >= 1 && !this.dumpf) { this.dumpf = true; G.klang('fall', this.x, this.z, 0.8); for (let i = 0; i < 10; i++) G.staubBei(this.x + (Math.random() - 0.5) * 1.2 + Math.sin(this.gier) * this.fallX * 0.8, this.y + 0.1, this.z + (Math.random() - 0.5) * 1.2 + Math.cos(this.gier) * this.fallX * 0.8, 1.4); } if (this.t > 0.7) this.wechsel('liegen'); break;
      case 'liegen': ziel = 0; if (this.tot) { if (this.t > 2.4) this.wechsel('versinken'); } else if (this.t > this.dauer) { if (this.beinS[0] >= BEIN_KAPUTT && this.beinS[1] >= BEIN_KAPUTT) { this.kriecht = true; this.fallX = 1; this.fallZ = 0; this.wechsel('verfolgen'); } else this.wechsel('aufstehen'); } break;
      case 'aufstehen': ziel = 0; this.fall = 1 - weich(this.t / 1.0); if (this.t >= 1.0) { this.fall = 0; this.fallX = 0; this.fallZ = 0; this.wechsel('verfolgen'); } break;
      case 'versinken': ziel = 0; this.tief = -this.t * 0.22; if (Math.random() < dt * 8) G.staubBei(this.x + (Math.random() - 0.5), this.y + 0.05, this.z + (Math.random() - 0.5), 0.8); if (this.t > 2.6) this.frei(); break;
    }
    // Brennen: zehrt, bis er faellt
    if (this.brennT > 0 && !this.tot) { this.brennT -= dt; this.kohle = Math.min(1, this.kohle + dt * 0.22); this.hp -= 15 * dt; if (this.hp <= 0) G.stirb(this, 0, 1, 'brust', true); }
    this.zielTempo = ziel * (1 - 0.9 * this.halt) * (1 - 0.6 * this.slow); this.zx = zx; this.zz = zz; this.ab = ab;
  }
  wechsel(z) { this.zust = z; this.t = 0; if (z === 'wittern') { this.dauer = 0.7 + Math.random() * 0.8; this.wach = true; } if (z === 'angriff') this.schlug = false; if (z === 'fallen') { this.dumpf = false; this.fall = 0; } if (z === 'liegen') this.dauer = 1.1 + Math.random() * 1.2; if (z === 'verfolgen') this.wach = true; }

  // Bewegen und Knochen stellen. dt kann mehrere Bilder umfassen (ferne Zombies rechnen seltener)
  bewege(dt, S) {
    const G = this.G, H = this.M.hoehe, F = this.F; this.zeit += dt; const t = this.zeit;
    // Federn der Treffer Reaktion
    for (const n in F) { const f = F[n], hart = n === 'hock' ? 90 : 120, daempf = n.startsWith('kopf') ? 8.5 : 10.5; f.v += (-hart * f.x - daempf * f.v) * dt; f.x = klemm(f.x + f.v * dt, -1.4, 1.4); }
    this.halt = Math.max(0, this.halt - dt * 1.6); this.slow = Math.max(0, this.slow - dt * 1.4); this.taumel = Math.max(0, this.taumel - dt * 0.55); this.heiss = Math.max(0, this.heiss - dt * 1.5);
    // Richtung und Tempo
    const zl = Math.hypot(this.zx, this.zz), kann = this.zust === 'irren' || this.zust === 'verfolgen' || this.zust === 'angriff' || this.zust === 'wittern';
    if (kann && zl > 0.05) { const wunsch = this.zust === 'wittern' ? Math.atan2(S.px - this.x, S.pz - this.z) : Math.atan2(this.zx, this.zz), d = winkelDiff(wunsch, this.gier), rate = (this.kriecht ? 1.6 : this.zust === 'wittern' ? 2.6 : 3.6) * dt; this.gier += klemm(d, -rate, rate); }
    this.tempo += (this.zielTempo - this.tempo) * naeher(dt, 5);
    let mx = Math.sin(this.gier) * this.tempo + this.vx, mz = Math.cos(this.gier) * this.tempo + this.vz; const zug = Math.exp(-dt * 4.5); this.vx *= zug; this.vz *= zug;
    if (!this.liegt && this.zust !== 'aufsteigen') { for (const o of G.liste) { if (o === this || !o.aktiv || o.liegt) continue; const ex = this.x - o.x, ez = this.z - o.z, d2 = ex * ex + ez * ez; if (d2 < 0.72 && d2 > 1e-5) { const d = Math.sqrt(d2), k = (0.85 - d) / d * 2.2; mx += ex * k; mz += ez * k; } }       // Abstand halten
      let nx = this.x + mx * dt, nz = this.z + mz * dt; for (const c of G.kreise) { const ex = nx - c[0], ez = nz + c[1], d = Math.hypot(ex, ez), r = c[2] + 0.3; if (d < r && d > 1e-5) { const qx = -ez / d, qz = ex / d, seite = (qx * mx + qz * mz) >= 0 ? 1 : -1; nx = c[0] + ex / d * r + qx * seite * this.tempo * dt * 0.8; nz = -c[1] + ez / d * r + qz * seite * this.tempo * dt * 0.8; } }       // um Felsen und Mauern herum
      { const ex = nx - S.px, ez = nz - S.pz, d = Math.hypot(ex, ez), r = this.kriecht ? 0.75 : 0.98; if (d < r && d > 1e-5) { nx = S.px + ex / d * r; nz = S.pz + ez / d * r; } }       // nie in den Spieler hinein
      const rr = Math.hypot(nx - G.mitte[0], nz + G.mitte[1]); if (rr > G.rand + 6) { nx = G.mitte[0] + (nx - G.mitte[0]) / rr * (G.rand + 6); nz = -G.mitte[1] + (nz + G.mitte[1]) / rr * (G.rand + 6); }
      this.x = nx; this.z = nz; }
    this.y = G.gel.hT(this.x, this.z);
    // ---- Knochen
    for (const n in this.d) this.d[n].identity();
    const g = Math.min(1, this.tempo / 0.7), sLen = H * (this.kriecht ? 0.22 : 0.3), alt = this.phase; this.phase += Math.PI * this.tempo * dt / sLen; const p = this.phase, s = Math.sin(p), c = Math.cos(p), sg = (this.saat % 2 < 1 ? 1 : -1);
    if (Math.floor(p / Math.PI) !== Math.floor(alt / Math.PI) && g > 0.3 && !this.liegt) { this.schrittNr = (this.schrittNr || 0) + 1; if (this.ab < 26) { G.spur(this.x, this.z, this.gier, this.schrittNr % 2 ? 1 : -1, this.kriecht ? 1.5 : 1); if (this.ab < 14) G.klang('schlurf', this.x, this.z, 0.22); } }
    const kL = this.beinS[0] >= BEIN_KAPUTT ? 1 : 0, kR = this.beinS[1] >= BEIN_KAPUTT ? 1 : 0, lahmL = this.armS[0] >= ARM_LAHM ? 1 : 0, lahmR = this.armS[1] >= ARM_LAHM ? 1 : 0, brand = this.brennT > 0 && !this.tot ? 1 : 0;
    const zielHeb = this.zust === 'verfolgen' ? 1 : this.zust === 'wittern' ? 0.35 : this.zust === 'irren' ? 0.12 : this.heb; this.heb += (zielHeb - this.heb) * naeher(dt, 4);
    const liegen = this.fall, steh = 1 - liegen;
    if (this.kriecht && this.zust !== 'fallen' && this.zust !== 'liegen') {       // Kriechen: Arme ziehen abwechselnd, Beine schleifen, Kopf hoch
      this.dreh('arm_L', AX, -2.45 + 0.6 * s * (1 - lahmL)); this.dreh('arm_R', AX, -2.45 - 0.6 * s * (1 - lahmR)); this.dreh('forearm_L', AX, -0.5 - 0.4 * Math.max(0, -s)); this.dreh('forearm_R', AX, -0.5 - 0.4 * Math.max(0, s)); this.dreh('arm_L', AZ, 0.25); this.dreh('arm_R', AZ, -0.25);
      this.dreh('head', AX, -0.75 + F.kopfX.x); this.dreh('head', AY, 0.2 * s + F.kopfZ.x * 0.5); this.dreh('spine', AX, -0.22 + F.rumpfX.x * 0.5); this.dreh('spine', AY, 0.18 * s); this.dreh('leg_L', AX, 0.1 + 0.06 * s); this.dreh('leg_R', AX, 0.1 - 0.06 * s); this.dreh('leg_L', AZ, 0.12); this.dreh('leg_R', AZ, -0.14); this.dreh('shin_L', AX, 0.15 + F.beinL.x); this.dreh('shin_R', AX, 0.3 + F.beinR.x);
    } else {
      // Beine: steifer Schlurfgang, ein kaputtes Bein wird nachgezogen
      const A = 0.36 * g * steh, knie = 0.75 * g * steh, kniL = knie * Math.pow(0.5 + 0.5 * c, 2.2) * (1 - kL * 0.85) + kL * 0.2, kniR = knie * Math.pow(0.5 - 0.5 * c, 2.2) * (1 - kR * 0.85) + kR * 0.2, hock = Math.max(0, F.hock.x);
      this.dreh('leg_L', AX, -A * s * (1 - kL * 0.7) - 0.07 * g - kniL * 0.3 - hock * 0.7 - liegen * 0.25 * sg); this.dreh('leg_R', AX, A * s * (1 - kR * 0.7) - 0.07 * g - kniR * 0.3 - hock * 0.7 + liegen * 0.2 * sg);
      this.dreh('shin_L', AX, kniL + Math.max(0, F.beinL.x) + hock * 1.3 + liegen * 0.5); this.dreh('shin_R', AX, kniR + Math.max(0, F.beinR.x) + hock * 1.3 + liegen * 0.25); this.dreh('leg_L', AZ, kL * 0.14 + liegen * 0.18); this.dreh('leg_R', AZ, -kR * 0.14 - liegen * 0.22);
      this.dreh('hips', AY, 0.1 * s * g); this.dreh('hips', AZ, 0.07 * s * g + (kL - kR) * 0.07 * steh);
      // Rumpf und Kopf: vorgebeugt, schief, plus die Federn der Treffer
      let rX = (0.2 + 0.1 * this.heb) * steh + F.rumpfX.x + 0.02 * Math.sin(t * 1.3 + this.saat), rY = -0.16 * s * g + F.rumpfY.x, rZ = 0.07 * Math.sin(t * 0.7 + this.saat) + (kL - kR) * 0.1 * steh, kX = -0.12 * steh + F.kopfX.x, kY = 0.07 * s * g, kZ = 0.2 * sg * steh + 0.05 * Math.sin(t * 1.1 + this.saat) + F.kopfZ.x;
      let aL = -(0.2 + 1.5 * this.heb * (1 - lahmL)) + 0.1 * Math.sin(t * 2.0 + this.saat) + 0.25 * s * g * (1 - this.heb), aR = -(0.2 + 1.62 * this.heb * (1 - lahmR)) + 0.1 * Math.sin(t * 2.3 + this.saat * 2) - 0.25 * s * g * (1 - this.heb), uL = -0.14 - 0.28 * this.heb, uR = -0.1 - 0.2 * this.heb, zL = -0.3 + 0.12 * this.heb, zR = 0.3 - 0.12 * this.heb;
      if (this.zust === 'wittern') { kY += 0.6 * Math.sin(this.t * 5.2); kX -= 0.28; rX -= 0.1; }
      if (this.zust === 'angriff') { const a = this.t, aus = weich(a / 0.34), schlag = weich((a - 0.36) / 0.14), zur = weich((a - 0.65) / 0.4), w = aus * (1 - schlag); aL += (-1.5 * w - 0.25 * schlag * (1 - zur)) * (1 - lahmL); aR += (-1.7 * w - 0.3 * schlag * (1 - zur)) * (1 - lahmR); uL -= 0.7 * w; uR -= 0.8 * w; rX += -0.28 * w + 0.62 * schlag * (1 - zur); kX += -0.3 * w + 0.3 * schlag * (1 - zur); }
      if (this.zust === 'taumeln') { const k = 1 - this.t / this.dauer; zL += 0.75 * k * (0.6 + 0.4 * Math.sin(t * 9)); zR -= 0.75 * k * (0.6 + 0.4 * Math.sin(t * 8 + 1)); aL += 0.5 * k; aR += 0.5 * k; rX -= 0.2 * k; }
      if (this.zust === 'aufsteigen') { const k = 1 - weich(this.t / 1.5); aL -= 2.2 * k; aR -= 2.4 * k; kX -= 0.5 * k; zL += 0.3 * k; zR -= 0.3 * k; }
      if (brand) { aL += -0.9 + 0.8 * Math.sin(t * 11 + this.saat); aR += -0.9 + 0.8 * Math.sin(t * 12.3 + 2); zL += 0.5 + 0.3 * Math.sin(t * 9); zR -= 0.5 + 0.3 * Math.sin(t * 8); kY += 0.5 * Math.sin(t * 14); rZ += 0.15 * Math.sin(t * 7); }
      if (liegen > 0) { const l = liegen; aL = aL * (1 - l) + (-0.3 * this.fallX) * l; aR = aR * (1 - l) + (-0.5 * this.fallX) * l; zL += 0.95 * l; zR -= 0.8 * l; uL -= 0.3 * l; kZ += 0.3 * l * sg; rX = rX * (1 - l * 0.6); }
      this.dreh('spine', AX, rX); this.dreh('spine', AY, rY); this.dreh('spine', AZ, rZ); this.dreh('head', AX, kX); this.dreh('head', AY, kY); this.dreh('head', AZ, kZ);
      this.dreh('arm_L', AX, aL + F.armL.x); this.dreh('arm_R', AX, aR + F.armR.x); this.dreh('arm_L', AZ, zL); this.dreh('arm_R', AZ, zR); this.dreh('forearm_L', AX, uL - Math.abs(F.armL.x) * 0.5); this.dreh('forearm_R', AX, uR - Math.abs(F.armR.x) * 0.5);
    }
    for (const n in this.d) { const W = this.welt[n]; q2.copy(W).invert().multiply(this.d[n]).multiply(W); this.k[n].quaternion.copy(this.ruhe[n]).multiply(q2); }
    // Koerper als Ganzes: wippen, hinken, hocken, kippen
    const hink = H * 0.05 * steh * g * (kL * Math.max(0, -s) + kR * Math.max(0, s)), fa = this.kriecht && this.zust !== 'fallen' && this.zust !== 'liegen' ? 1 : this.fall * this.fall * (3 - 2 * this.fall) * (1 + 0.06 * Math.sin(Math.min(1, this.fall) * Math.PI));
    this.modell.position.y = H * 0.012 * g * Math.cos(2 * p) * steh - hink - Math.max(0, F.hock.x) * H * 0.16;
    this.ruck = Math.max(0, (this.ruck || 0) - dt * 3.5); this.kipp.rotation.set(this.fallX * fa * 1.5 + this.ruck * (this.ruckR || 0) * 0.22 * (1 - fa), 0, -this.fallZ * fa * 1.5); this.kipp.position.y = fa * H * 0.085;
    this.stelle();
    // Farbe: Schatten der Duenen, Verkohlen, Gluehen
    const hellZiel = 0.42 + 0.58 * G.gel.schattenBei(this.x, this.z); this.hell += (hellZiel - this.hell) * naeher(dt, 6); const dunkel = this.hell * (1 - this.kohle * 0.86); this.mat.color.copy(this.grund).multiplyScalar(dunkel);
    if (brand) this.mat.emissive.setRGB(0.9, 0.28, 0.03).multiplyScalar(0.5 + 0.35 * Math.sin(t * 23) * Math.sin(t * 17)); else if (this.heiss > 0.01) this.mat.emissive.setRGB(0.15, 0.7, 0.95).multiplyScalar(this.heiss * 0.9); else if (this.kohle > 0.05 && !this.tot) this.mat.emissive.setRGB(0.5, 0.1, 0).multiplyScalar(this.kohle * 0.25); else this.mat.emissive.setRGB(0, 0, 0);
  }
}

// ---------------------------------------------------------------- alle zusammen: Wellen, Treffer, Spieler, Kisten, Ton
export class Gegner {
  // o: scene, gel (Gelaende), ton, hud, ich, blick, waffen (Waffen oder Funktion, die sie liefert), umgebung, mobil, touch, sonne, kreise [[x, y, r] Blender], mitte [x, y], rand, spur(x, z, gier, seite, gross), einstieg(), renderer
  constructor(o) {
    Object.assign(this, o); this.liste = []; this.ziele = []; this.typen = []; this.bereit = false; this.laeuft = false; this.zeit = 0; this.bild = 0; this.N = o.mobil ? 22 : 46;
    this.welle = 0; this.phase = 'aus'; this.rest = 0; this.spawnT = 0; this.pauseT = 0; this.zaehler = 0; this.wellenZeit = 0; this.leben = LEBEN_MAX; this.schutzT = 0; this.totT = 0; this.heilT = 0; this.laut = 0; this.wackel = 0; this.wx = 0; this.wy = 0; this.altMun = null; this.tonT = {}; this.stoehnSperre = 0; this.kisten = []; this.messe = { ms: 0, n: 0 };
    this.fx = new THREE.Group(); this.fx.name = 'gegner_fx'; o.scene.add(this.fx); this.glut = new Wolke(o.mobil ? 300 : 900, true); this.staub = new Wolke(o.mobil ? 220 : 520, false); this.fx.add(this.staub.netz, this.glut.netz);
    this.feuerLicht = new THREE.PointLight('#ff8a3a', 0, 14, 1.6); this.fx.add(this.feuerLicht);
    // lange Schatten: je Figur ein Streifen ueber den Sand, von der Sonne weg
    const SN = this.N + 1, SEG = 5; this.schSeg = SEG; const pos = new Float32Array(SN * (SEG + 1) * 2 * 3), uv = new Float32Array(SN * (SEG + 1) * 2 * 2), idx = []; for (let i = 0; i < SN; i++) for (let k = 0; k <= SEG; k++) { const b = (i * (SEG + 1) + k) * 2; uv.set([0, k / SEG, 1, k / SEG], b * 2); if (k < SEG) idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); sg.setIndex(idx);
    const c = document.createElement('canvas'); c.width = 32; c.height = 128; { const x = c.getContext('2d'), g = x.createLinearGradient(0, 128, 0, 0); g.addColorStop(0, 'rgba(26,12,30,.72)'); g.addColorStop(0.5, 'rgba(26,12,30,.4)'); g.addColorStop(1, 'rgba(26,12,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 128); const q = x.createLinearGradient(0, 0, 32, 0); q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(0.3, 'rgba(0,0,0,0)'); q.addColorStop(0.7, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = q; x.fillRect(0, 0, 32, 128); }
    this.schatten = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide })); this.schatten.frustumCulled = false; this.schatten.renderOrder = 2; o.scene.add(this.schatten);
    const sl = Math.hypot(o.sonne.x, o.sonne.z); this.schX = -o.sonne.x / sl; this.schZ = -o.sonne.z / sl; this.schLang = Math.min(7.5, 1 / Math.max(0.05, o.sonne.y / sl));       // Laenge je Meter Hoehe
    this.baueKisten();
  }
  get W() { return typeof this.waffen === 'function' ? this.waffen() : this.waffen; }
  async lade() {
    try { this.typen = await ladeModelle(); } catch (e) { console.warn('Gegner: Laden fehlgeschlagen', e); this.typen = []; } if (!this.typen.length) return false;
    this.bereit = true; this.stellvertreter = this.typen.every(t => t.stellvertreter); return true;
  }
  // Becken nach und nach fuellen, damit kein Bild lange haengt
  fuelle(n = 2) { while (n-- > 0 && this.liste.length < this.N && this.bereit) { const z = new Zombie(this.typen[this.liste.length % this.typen.length], this.liste.length, this); this.scene.add(z.wurzel); this.liste.push(z); } }

  // ------------------------------------------------------------ Zone betreten und verlassen
  start() {
    this.laeuft = true; this.raeume(); this.welle = 0; this.phase = 'warten'; this.zaehler = 0; this.leben = LEBEN_MAX; this.totT = 0; this.schutzT = 0; const W = this.W, hud = this.hud;
    if (W && !this.vorratLaeuft) { this.vorratLaeuft = true; this.reserven = this.reserven || new Map(); W.vorratAn(w => this.reserven.has(w) ? this.reserven.get(w) : this.vorrat(w, 2)); }       // Vorrat gilt nur in der Wueste, das Waffensystem rechnet ihn selbst ab (src/waffen.js: vorratAn, fuelle, nachladen)
    if (hud && hud.kampf) { hud.kampf(true); hud.leben(this.leben, LEBEN_MAX); hud.welle(0, 0, 0); }
    this.streueKisten(4);
  }
  stop() {
    this.laeuft = false; this.raeume(); this.phase = 'aus'; const W = this.W; if (W && this.vorratLaeuft) { this.vorratLaeuft = false; this.reserven = W.vorratAus(); }
    if (this.hud && this.hud.kampf) this.hud.kampf(false); for (const k of this.kisten) k.g.visible = false; this.wackelWeg();
  }
  vorrat(w, magazine) { return w.def.schussart === 'einzel' ? Infinity : Math.round(w.def.werte.magazin * magazine); }       // die Pistole geht nie aus
  raeume() { for (const z of this.liste) z.frei(); this.glut.leeren(); this.staub.leeren(); this.ziele.length = 0; this.feuerLicht.intensity = 0; }

  // ------------------------------------------------------------ Wellen
  anzahl(n) { return Math.min(this.N - 2, 6 + n * 4); }
  starteWelle(n) {
    this.welle = n; this.phase = 'laeuft'; this.rest = this.anzahl(n); this.spawnT = 0.6; this.wellenZeit = 0; this.klang('welle', null, null, 1);
    if (this.hud && this.hud.banner) this.hud.banner('Welle ' + n, this.rest + ' Zombies'); if (n > 1) this.streueKisten(3 + Math.min(3, (n / 2) | 0));
  }
  spawn() {
    const ich = this.ich, px = ich.pos.x, pz = -ich.pos.y; let z = null; for (const k of this.liste) if (!k.aktiv) { z = k; break; } if (!z) return false;
    for (let i = 0; i < 12; i++) { const w = Math.random() * 6.283, d = 26 + Math.random() * 22, x = px + Math.sin(w) * d, zz = pz + Math.cos(w) * d; if (Math.hypot(x - this.mitte[0], zz + this.mitte[1]) > this.rand - 8) continue; if (this.kreise.some(c => Math.hypot(x - c[0], zz + c[1]) < c[2] + 0.8)) continue;
      const laeufer = this.welle >= 3 && Math.random() < Math.min(0.4, (this.welle - 2) * 0.1); z.setze(x, zz, laeufer ? 'laeufer' : 'schlurfer', 1 + (this.welle - 1) * 0.07); this.rest--; return true; }
    return false;
  }
  aktive() { let n = 0; for (const z of this.liste) if (z.lebt) n++; return n; }
  wellen(dt) {
    const ich = this.ich, hud = this.hud;
    if (this.phase === 'warten') { if (this.bereit && this.liste.length >= 8 && (Math.hypot(ich.pos.x - this.mitte[0], ich.pos.y - this.mitte[1]) > 7 || this.laut > 0)) this.starteWelle(1); return; }
    if (this.phase === 'laeuft') {
      this.wellenZeit += dt; const lebend = this.aktive(), gleich = Math.min(this.N, 10 + this.welle * 4); this.spawnT -= dt;
      if (this.rest > 0 && lebend < gleich && this.spawnT <= 0) { if (this.spawn()) this.spawnT = 0.25 + Math.random() * (lebend < 5 ? 0.3 : 0.9); else this.spawnT = 0.2; }
      if (this.rest <= 0 && lebend === 0) { this.phase = 'pause'; this.pauseT = 7; if (hud && hud.banner) hud.banner('Welle ' + this.welle + ' geschafft', 'Nächste Welle in 7 Sekunden'); this.klang('geschafft', null, null, 1); }
      if (hud && hud.welle) hud.welle(this.welle, this.rest + lebend, this.zaehler); return;
    }
    if (this.phase === 'pause') { this.pauseT -= dt; if (this.pauseT <= 0) this.starteWelle(this.welle + 1); }
  }

  // ------------------------------------------------------------ Treffer
  // Strahl gegen die Kapseln der Zombies. Liefert { t, n, ziel, mat } wie der Vertrag der Zone.
  strahl(o, d, max) {
    let best = null, bt = max, bz = null, bk = null;
    for (const z of this.liste) {
      if (!z.aktiv || z.zust === 'versinken' || z.zust === 'aufsteigen' && z.t < 0.5) continue; if (z.strahlBild === this.bild && o.distanceToSquared(z.strahlPunkt) < 0.03) continue;       // der Laser zaehlt jeden Zombie nur einmal
      const H = z.M.hoehe; v1.set(z.x, z.y + H * 0.5, z.z).sub(o); const tm = v1.dot(d); if (tm < -1.5 || tm > bt + 1.5) continue; if (v1.lengthSq() - tm * tm > H * H * 1.1) continue;
      for (const c of z.kap) { const M = c.bone.matrixWorld; v2.copy(c.a).applyMatrix4(M); v3.copy(c.b).applyMatrix4(M); const t = strahlKapsel(o, d, v2, v3, c.r); if (t !== null && t < bt && t >= 0) { bt = t; bz = z; bk = c; } }
    }
    if (!bz) return null; const z = bz, zone = bk.zone, p = o.clone().addScaledVector(d, bt); z.strahlBild = this.bild; z.strahlPunkt.copy(p);
    return { t: bt, n: d.clone().negate(), mat: 'koerper', ziel: { zombie: z, zone, treffer: (info) => this.treffer(z, info, zone, info.punkt || p, bk.mal) } };
  }
  treffer(z, info, zone, punkt, mal = 0) {
    if (!z.aktiv || z.tot) return null; const W = this.W, art = info.art || 'kugel', d = info.richtung || v4.set(0, 0, 1), fx = Math.sin(z.gier), fz = Math.cos(z.gier), lz = d.x * fx + d.z * fz, lx = d.x * fz - d.z * fx, F = z.F;
    const schaden = info.schaden * (art === 'kugel' ? (mal || ZONEN[zone].mal) : 1); z.hp -= schaden; if (!z.wach || z.zust === 'irren' || z.zust === 'wittern') { z.wach = true; if (z.zust === 'irren' || z.zust === 'wittern') z.wechsel('verfolgen'); }
    if (art === 'kugel') {
      const def = W && W.akt && W.akt.def, minigun = !!def && def.schussart === 'rotation', wucht = info.wucht || (def && (def.werte.wucht || WUCHT[def.schussart])) || 1, st = klemm(info.schaden / 30, 0.25, 1.5) * 1.25 * wucht; let stoss = 0;
      if (zone === 'kopf') { F.kopfX.v += lz * 15 * st; F.kopfZ.v -= lx * 9 * st; F.rumpfX.v += lz * 3 * st; stoss = 0.9; z.taumel += 0.55 * st; }
      else if (zone === 'brust') { F.rumpfX.v += lz * 9.5 * st; F.rumpfY.v += lx * 4 * st; F.kopfX.v -= lz * 4 * st; F.armL.v += 3 * st; F.armR.v += 3 * st; stoss = 2.5; z.taumel += 0.36 * st; }
      else if (zone === 'arm_l' || zone === 'arm_r') { const i = zone === 'arm_l' ? 0 : 1; F[i ? 'armR' : 'armL'].v += 15 * st * (lz < 0 ? 1 : -1); F.rumpfY.v += (i ? -6 : 6) * st * (lz < 0 ? 1 : -1); z.armS[i] += schaden / ZONEN[zone].mal; stoss = 0.6; z.taumel += 0.15 * st; }
      else { const i = zone === 'bein_l' ? 0 : 1, war = z.beinS[i] >= BEIN_KAPUTT; F[i ? 'beinR' : 'beinL'].v += 10 * st; F.hock.v += 4.5 * st; z.beinS[i] += schaden / ZONEN[zone].mal; stoss = 0.5; z.taumel += 0.2 * st; z.slow = Math.min(1, z.slow + 0.5);
        if (!war && z.beinS[i] >= BEIN_KAPUTT && z.hp > 0 && !z.liegt && !z.kriecht) { z.fallX = 1; z.fallZ = 0; z.wechsel('fallen'); this.klang('knack', z.x, z.z, 0.8); } }       // das Bein knickt ein: er stuerzt, danach hinkt oder kriecht er
      if (minigun) { z.halt = Math.min(1, z.halt + 0.24); stoss *= 0.3; z.taumel -= 0.1 * st; F.rumpfX.v += lz * 2; } else z.slow = Math.min(1, z.slow + 0.35);
      z.vx += d.x * stoss * st * 1.5; z.vz += d.z * stoss * st * 1.5; z.ruck = Math.min(1, (z.ruck || 0) + 0.5 * st); z.ruckR = lz >= 0 ? 1 : -1;       // Rueckstoss am Koerper: er rutscht in Schussrichtung und kippt kurz nach hinten
      this.staubBei(punkt.x, punkt.y, punkt.z, 0.45 + 0.4 * Math.min(1.6, wucht) * (zone === 'kopf' ? 1.3 : 1));       // Staubwolke am Einschlag
      if (zone === 'kopf' && W && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) W.bildHalt = Math.max(W.bildHalt || 0, minigun ? 0.02 : 0.05);       // Kopftreffer: das Bild haelt kurz an (hoechstens 60 ms), arsenal.js bremst die Zeit
      if (z.taumel > 1 && z.hp > 0 && !z.liegt && z.zust !== 'aufsteigen') { z.taumel = 0; z.dauer = 0.45 + Math.random() * 0.4; z.wechsel('taumeln'); z.vx += d.x * 1.6; z.vz += d.z * 1.6; }
      this.fetzen(punkt, d, (zone === 'kopf' ? 1.4 : 1) * (0.7 + 0.5 * Math.min(1.6, wucht)), z.kohle); this.klang(zone === 'kopf' ? 'kopf' : 'treffer', z.x, z.z, 1);
    } else if (art === 'flamme') { if (z.brennT <= 0) { this.klang('brand', z.x, z.z, 1); this.stoehne(z, 1.5); } z.brennT = Math.max(z.brennT, info.brennt || 4.5, z.hp / 15 + 0.4); /* wer brennt, brennt bis zum Ende: er laeuft noch einige Sekunden weiter und faellt dann */ z.kohle = Math.min(1, z.kohle + 0.004); }
    else { z.heiss = 1; z.slow = Math.min(1, z.slow + 0.12); F.rumpfX.v += lz * 0.6; if (Math.random() < 0.35) { this.staub.neu(punkt, (Math.random() - 0.5) * 0.6, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6, 0.6, 0.04, 0.3, [0.75, 0.82, 0.9], -0.4, 1.5); this.glut.neu(punkt, -d.x * 2 + (Math.random() - 0.5) * 3, Math.random() * 3, -d.z * 2 + (Math.random() - 0.5) * 3, 0.25, 0.03, 0.008, [0.5, 1.2, 1.6], 6, 1); } }
    const tot = z.hp <= 0; if (tot) this.stirb(z, lx, lz, zone, art === 'flamme');
    return { schaden, zone, kopf: zone === 'kopf' && art === 'kugel', tot, leise: art !== 'kugel' };
  }
  stirb(z, lx, lz, zone, brand) {
    if (z.tot) return; z.tot = true; z.hp = 0; this.zaehler++; if (!z.liegt) { if (brand || z.kriecht) { z.fallX = 1; z.fallZ = 0; } else if (Math.abs(lz) >= Math.abs(lx) * 0.8) { z.fallX = lz >= 0 ? 1 : -1; z.fallZ = 0; } else { z.fallX = 0; z.fallZ = lx > 0 ? 1 : -1; } if (z.kriecht) { z.wechsel('liegen'); z.fall = 1; } else z.wechsel('fallen'); } else if (z.zust === 'liegen') z.t = 0;
    z.kriecht = false; this.klang('tod', z.x, z.z, 1); if (this.hud && this.hud.welle) this.hud.welle(this.welle, this.rest + this.aktive(), this.zaehler);
  }
  // Staub und Stofffetzen am Einschlag, in Schussrichtung und zurueck
  fetzen(p, d, st, kohle = 0) {
    const f = kohle > 0.4 ? [0.04, 0.03, 0.03] : [0.16, 0.13, 0.1];
    for (let i = 0; i < 6 * st; i++) this.staub.neu(p, d.x * (0.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 1.2, d.z * (0.5 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 0.4, 0.04, 0.22 + Math.random() * 0.2, [0.4, 0.27, 0.18], -0.2, 3);
    for (let i = 0; i < 5 * st; i++) this.staub.neu(p, d.x * (1 + Math.random() * 3.5) + (Math.random() - 0.5) * 2.5, 0.8 + Math.random() * 2.6, d.z * (1 + Math.random() * 3.5) + (Math.random() - 0.5) * 2.5, 0.5 + Math.random() * 0.5, 0.03 + Math.random() * 0.03, 0.022, f, 9.5, 0.7);
    for (let i = 0; i < 2 * st; i++) this.staub.neu(p, -d.x * (0.5 + Math.random() * 1.5) + (Math.random() - 0.5), 0.5 + Math.random(), -d.z * (0.5 + Math.random() * 1.5) + (Math.random() - 0.5), 0.4, 0.03, 0.16, [0.36, 0.25, 0.17], 0, 3);
  }
  staubBei(x, y, z, gr) { v4.set(x, y, z); this.staub.neu(v4, (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.7, 0.12 * gr, 0.6 * gr, [0.5, 0.33, 0.2], -0.1, 1.6); }

  // ------------------------------------------------------------ Spieler
  spielerTreffer(z) {
    if (this.schutzT > 0 || this.totT > 0) return; const ich = this.ich, B = this.blick, dx = z.x - ich.pos.x, dz = z.z + ich.pos.y, l = Math.hypot(dx, dz) || 1;
    this.leben = Math.max(0, this.leben - z.T.schlag - Math.random() * 4); this.schutzT = 0.55; this.heilT = 6; ich.vel.x -= dx / l * 6.5; ich.vel.y += dz / l * 6.5;       // Stoss weg vom Zombie (Blender: y = -z)
    const g = B.gier, vor = dx * -Math.sin(g) + dz * -Math.cos(g), rechts = dx * Math.cos(g) - dz * Math.sin(g); this.wackel = Math.min(1, this.wackel + 0.7); this.klang('schmerz', null, null, 1);
    if (this.hud && this.hud.schaden) { this.hud.schaden(Math.atan2(rechts, vor)); this.hud.leben(this.leben, LEBEN_MAX); }
    if (this.leben <= 0) { this.totT = 2.6; this.klang('ende', null, null, 1); if (this.hud && this.hud.tod) this.hud.tod(true, this.welle); }
  }
  // Bei null Leben: die Welle beginnt neu, der Spieler steht wieder an der Tuer
  neustart() {
    const ich = this.ich, s = this.einstieg(), W = this.W; this.raeume(); ich.pos.set(...s.pos); ich.vel.set(0, 0); ich.tempo = 0; this.blick.gier = Math.atan2(-s.blick[0], s.blick[1]); this.blick.neig = 0; ich.gier = this.blick.gier + Math.PI; ich.zielGier = ich.gier;
    this.leben = LEBEN_MAX; this.schutzT = 1.5; if (W) for (const w of W.liste) { if (w.besitz) { w.mun = w.def.werte.magazin; w.offen = false; w.reserve = Math.max(w.reserve || 0, this.vorrat(w, 2)); } }
    if (this.hud && this.hud.tod) { this.hud.tod(false); this.hud.leben(this.leben, LEBEN_MAX); } this.streueKisten(4); this.starteWelle(Math.max(1, this.welle));
  }
  wackelWeg() { this.blick.gier -= this.wx; this.blick.neig -= this.wy; this.wx = 0; this.wy = 0; this.wackel = 0; }

  // ------------------------------------------------------------ Munitionskisten
  baueKisten() {
    const oliv = new THREE.MeshStandardMaterial({ color: '#59603f', roughness: 0.7, metalness: 0.25 }), band = new THREE.MeshStandardMaterial({ color: '#23251f', roughness: 0.5, metalness: 0.7 }), hell = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 0.9) });
    const c = document.createElement('canvas'); c.width = c.height = 64; { const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); } const tex = new THREE.CanvasTexture(c);
    const sg = new THREE.CylinderGeometry(0.05, 0.16, 9, 10, 1, true); sg.translate(0, 4.5, 0);
    for (let i = 0; i < 7; i++) { const g = new THREE.Group(), unten = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.34, 0.46), oliv); unten.position.y = 0.17; const deckel = new THREE.Group(); deckel.position.set(0, 0.34, -0.23); const d = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.48), oliv); d.position.set(0, 0.05, 0.23); deckel.add(d);
      for (const x of [-0.24, 0.24]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.48), band); b.position.set(x, 0.17, 0); g.add(b); const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.5), band); b2.position.set(x, 0.05, 0.23); deckel.add(b2); }
      const marke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.01), hell); marke.position.set(0, 0.2, 0.235); const schein = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1.6, 1.15, 0.5), blending: THREE.AdditiveBlending, depthWrite: false })); schein.position.y = 0.75; schein.scale.setScalar(1.1);
      const saeule = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.85, 0.35), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      g.add(unten, deckel, marke, schein, saeule); g.visible = false; this.scene.add(g); this.kisten.push({ g, deckel, schein, saeule, an: false, auf: 0, t: 0, x: 0, z: 0 }); }
  }
  streueKisten(n) {
    const mx = this.mitte[0], mz = -this.mitte[1]; for (const k of this.kisten) { if (n <= 0) break; if (k.an) continue;
      for (let i = 0; i < 14; i++) { const w = Math.random() * 6.283, d = 14 + Math.random() * 58, x = mx + Math.sin(w) * d, z = mz + Math.cos(w) * d; if (this.kreise.some(c => Math.hypot(x - c[0], z + c[1]) < c[2] + 1.2) || this.kisten.some(o => o.an && Math.hypot(o.x - x, o.z - z) < 12)) continue;
        k.x = x; k.z = z; k.an = true; k.auf = 0; k.t = 0; k.g.visible = true; k.g.position.set(x, this.gel.hT(x, z) - 0.07, z); this.gel.normale(x, z, v1); k.g.quaternion.setFromUnitVectors(AY, v1).multiply(q1.setFromAxisAngle(AY, Math.random() * 6.283)); k.deckel.rotation.x = 0; k.schein.visible = k.saeule.visible = true; n--; break; } }
  }
  kistenUpdate(dt) {
    const ich = this.ich, px = ich.pos.x, pz = -ich.pos.y, W = this.W;
    for (const k of this.kisten) { if (!k.an) continue; k.t += dt; k.schein.material.opacity = 0.6 + 0.4 * Math.sin(k.t * 3); k.saeule.material.opacity = 0.05 + 0.03 * Math.sin(k.t * 2.1);
      if (!k.auf && Math.hypot(px - k.x, pz - k.z) < 1.5) { k.auf = 0.001; k.schein.visible = k.saeule.visible = false; let text = []; if (W) for (const w of W.liste) { if (!w.besitz || w.reserve === undefined || w.reserve === Infinity) continue; const plus = Math.round(w.def.werte.magazin * (w.def.schussart === 'rotation' ? 1 : 2)); w.reserve += plus; text.push('+' + plus + ' ' + w.def.name); }
        this.leben = Math.min(LEBEN_MAX, this.leben + 15); if (this.hud) { this.hud.melde(text.length ? 'Munition: ' + text.join(', ') : 'Kiste geöffnet. +15 Leben', 2400); if (this.hud.leben) this.hud.leben(this.leben, LEBEN_MAX); } this.klang('kiste', null, null, 1); }
      if (k.auf) { k.auf += dt; k.deckel.rotation.x = -1.9 * weich(k.auf / 0.35) * (1 + 0.08 * Math.sin(Math.min(1, k.auf / 0.6) * 9.4) * (1 - Math.min(1, k.auf / 0.6))); if (k.auf > 3) { k.g.position.y -= dt * 0.25; if (k.auf > 5.5) { k.an = false; k.g.visible = false; } } } }
  }

  // ------------------------------------------------------------ jedes Bild
  update(dt, s) {
    if (!this.laeuft) return; const t0 = performance.now(); this.zeit += dt; this.bild++; const ich = this.ich, kam = s.kamera, W = this.W, hud = this.hud; this.kamX = kam.position.x; this.kamZ = kam.position.z; kam.getWorldDirection(v1); this.rx = -v1.z; this.rz = v1.x; const bx = v1.x, bz = v1.z; { const l = Math.hypot(this.rx, this.rz) || 1; this.rx /= l; this.rz /= l; }
    if (this.bereit && this.liste.length < this.N) this.fuelle(2);
    // Schuesse hoeren, Vorrat nach dem Nachladen abrechnen
    this.laut = Math.max(0, this.laut - dt); if (W && W.akt) { const a = W.akt; if (this.altW === a && a.mun < this.altMun - 1e-4) this.laut = 0.6; if (a.flammeAn || a.strahlAn) this.laut = 0.3;
      this.altW = a; this.altMun = a.mun; }
    // Spieler: Schutz, Heilen, Tod und Neustart
    this.schutzT = Math.max(0, this.schutzT - dt); if (this.totT > 0) { this.totT -= dt; ich.vel.set(0, 0); if (this.totT <= 0) this.neustart(); } else if (this.leben < LEBEN_MAX && (this.heilT -= dt) <= 0) { this.leben = Math.min(LEBEN_MAX, this.leben + 2.5 * dt); if (hud && hud.leben) hud.leben(this.leben, LEBEN_MAX); }
    { const B = this.blick, ruhig = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; B.gier -= this.wx; B.neig -= this.wy; this.wackel = Math.max(0, this.wackel - dt * 2.4); const st = this.wackel * this.wackel * (ruhig ? 0.2 : 1); this.wx = st * 0.035 * Math.sin(this.zeit * 41); this.wy = st * 0.03 * Math.sin(this.zeit * 53 + 1); B.gier += this.wx; B.neig += this.wy; }       // Stoss im Blick, klingt ab
    this.wellen(dt);
    // Zombies: nah jedes Bild, fern seltener
    const S = { px: ich.pos.x, pz: -ich.pos.y, spielerLebt: this.totT <= 0, laut: this.laut, alarm: this.phase === 'laeuft' && this.wellenZeit > 22 }; this.ziele.length = 0; let brennt = null, bd = 1e9, n = 0;
    for (const z of this.liste) { if (!z.aktiv) continue; n++; const dx = z.x - this.kamX, dz = z.z - this.kamZ, ab = Math.hypot(dx, dz), vorn = dx * bx + dz * bz > -2, takt = ab < 38 && vorn ? 1 : ab < 80 && (vorn || ab < 14) ? 2 : 4;
      if (z.fern) { const nah = z.fern.visible ? ab < FERN_AB - 2 : ab < FERN_AB + 2; if (nah === z.fern.visible) { z.fern.visible = !nah; z.netz.visible = nah; } }       // ab rund 25 m das leichte Netz, 4 m Spielraum gegen Flackern
      z.rest += dt; if ((this.bild + z.nr) % takt === 0) { const d = Math.min(z.rest, 0.12); z.rest = 0; z.denke(d, S); if (z.aktiv) z.bewege(d, S); }
      if (!z.aktiv) continue; if (!z.tot) { z.ort(z.ziel.ort); z.ziel.radius = z.M.hoehe * 0.3; this.ziele.push(z.ziel); z.stoehnT -= dt; if (z.stoehnT <= 0) { z.stoehnT = (z.zust === 'verfolgen' ? 3 : 6) + Math.random() * 6; if (ab < 45) this.stoehne(z, z.zust === 'verfolgen' ? 1 : 0.6); } }
      if (z.brennT > 0 || (z.tot && z.kohle > 0.3 && z.t < 3 && z.zust !== 'versinken')) { const rate = (z.brennT > 0 ? (ab < 35 ? 55 : 16) : 8) * dt, H = z.M.hoehe; for (let i = Math.floor(rate + Math.random()); i > 0; i--) { const c = z.kap[(Math.random() * z.kap.length) | 0]; v2.copy(c.a).lerp(c.b, Math.random()).applyMatrix4(c.bone.matrixWorld); this.glut.neu(v2, (Math.random() - 0.5) * 0.6 + z.vx * 0.3, 0.9 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6 + z.vz * 0.3, 0.35 + Math.random() * 0.35, 0.16 * H, 0.05 * H, [1.1, 0.5 + Math.random() * 0.15, 0.1], -1.6, 1.2); }
        if (Math.random() < dt * 5) { z.ort(v2, 1); this.staub.neu(v2, (Math.random() - 0.5) * 0.4, 1 + Math.random(), (Math.random() - 0.5) * 0.4, 1.3, 0.2, 0.9, [0.1, 0.09, 0.09], -0.5, 0.8); } if (z.brennT > 0 && ab < bd) { bd = ab; brennt = z; } if (z.brennT > 0 && Math.random() < dt * 3 && ab < 30) this.klang('knister', z.x, z.z, 0.5); }
    }
    this.anzahlAktiv = n;
    if (brennt) { brennt.ort(this.feuerLicht.position, 0.7); this.feuerLicht.intensity = 9 * (0.75 + 0.25 * Math.sin(this.zeit * 31) * Math.sin(this.zeit * 19)); } else this.feuerLicht.intensity *= Math.exp(-dt * 8);
    this.kistenUpdate(dt); this.schattenUpdate();
    const px = innerHeight * (this.renderer ? this.renderer.getPixelRatio() : 1) / (2 * Math.tan(kam.fov * Math.PI / 360)); this.glut.update(dt, px); this.staub.update(dt, px);
    const ms = performance.now() - t0; this.messe.ms += (ms - this.messe.ms) * 0.05; this.messe.max = Math.max(ms, (this.messe.max || 0) * 0.995);
  }
  // Schattenstreifen ueber das Gelaende legen
  schattenUpdate() {
    const P = this.schatten.geometry.attributes.position, A = P.array, SEG = this.schSeg, gel = this.gel, qx = -this.schZ, qz = this.schX; let i = 0;
    const lege = (x, z, hoch, breit) => { const sonne = gel.schattenBei(x, z), lang = sonne < 0.25 ? 0 : Math.min(8, hoch * this.schLang) * sonne, b0 = (i * (SEG + 1)) * 6; for (let k = 0; k <= SEG; k++) { const f = k / SEG, cx = x + this.schX * lang * f, cz = z + this.schZ * lang * f, w = breit * (1 + f * 0.9) * (lang > 0 ? 1 : 0); for (let s = 0; s < 2; s++) { const ex = cx + qx * w * (s ? 1 : -1), ez = cz + qz * w * (s ? 1 : -1), o = b0 + (k * 2 + s) * 3; A[o] = ex; A[o + 1] = gel.hT(ex, ez) + 0.03; A[o + 2] = ez; } } i++; };
    const ich = this.ich; lege(ich.pos.x, -ich.pos.y, (ich.hoehe || 1.7) * 0.95, 0.2);
    for (const z of this.liste) { if (i > this.N) break; if (!z.aktiv || z.zust === 'versinken') continue; const steh = z.kriecht ? 0.25 : 1 - 0.8 * z.fall, sicht = klemm((z.M.hoehe + z.tief) / z.M.hoehe, 0, 1); lege(z.x, z.z, z.M.hoehe * steh * sicht * 0.95, 0.2 + 0.25 * (1 - steh)); }
    const voll = i * (SEG + 1) * 6; for (let k = voll; k < A.length && k < this.schVoll; k++) A[k] = 0; this.schVoll = voll; this.schatten.geometry.setDrawRange(0, i * SEG * 6); P.needsUpdate = true;
  }

  // ------------------------------------------------------------ Ton, alles erzeugt ueber ton.ctx. x, z = Ort in der Welt (null = beim Spieler)
  tonAn() { const T = this.ton; return T && T.ctx && T.an && T.ctx.state === 'running'; }
  raus(x, z, laut) {
    const c = this.ton.ctx, g = c.createGain(); let l = laut, pan = 0; if (x !== null && x !== undefined) { const dx = x - this.kamX, dz = z - this.kamZ, ab = Math.hypot(dx, dz); l *= 1 / (1 + (ab / 7) * (ab / 7)); pan = klemm((dx * this.rx + dz * this.rz) / Math.max(ab, 1), -1, 1) * 0.8; }
    g.gain.value = l; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.ton.aus); if (this.ton.hall) { const h = c.createGain(); h.gain.value = 0.25; p.connect(h); h.connect(this.ton.hall); } } else g.connect(this.ton.aus);
    return { g, l };
  }
  rauschPuffer() { const c = this.ton.ctx; if (!this.rb || this.rb.sampleRate !== c.sampleRate) { this.rb = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.rb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return this.rb; }
  rausch(ziel, t, dauer, typ, f0, f1, laut, Q = 1) { const c = this.ton.ctx, q = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); q.buffer = this.rauschPuffer(); f.type = typ; f.Q.value = Q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dauer); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, laut), t + Math.min(0.012, dauer * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer); q.connect(f); f.connect(g); g.connect(ziel); q.start(t, Math.random() * 0.5, dauer + 0.03); }
  tonWelle(ziel, t, dauer, form, f0, f1, laut) { const c = this.ton.ctx, o = c.createOscillator(), g = c.createGain(); o.type = form; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dauer); g.gain.setValueAtTime(Math.max(0.0002, laut), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dauer); o.connect(g); g.connect(ziel); o.start(t); o.stop(t + dauer + 0.03); }
  klang(art, x, z, laut = 1) {
    if (!this.tonAn()) return; const c = this.ton.ctx, t = c.currentTime; if (this.tonT[art] && t - this.tonT[art] < (art === 'treffer' || art === 'kopf' ? 0.03 : 0.07)) return; this.tonT[art] = t; const R = this.raus(x, z, laut); if (R.l < 0.012) return; const g = R.g, zf = 0.9 + Math.random() * 0.2;
    if (art === 'treffer') { this.rausch(g, t, 0.09, 'lowpass', 900 * zf, 180, 0.5, 0.8); this.tonWelle(g, t, 0.08, 'sine', 150 * zf, 60, 0.4); }
    else if (art === 'kopf') { this.rausch(g, t, 0.05, 'bandpass', 2600 * zf, 900, 0.5, 1.4); this.tonWelle(g, t, 0.1, 'sine', 210 * zf, 70, 0.5); this.rausch(g, t + 0.01, 0.12, 'lowpass', 700, 150, 0.35, 0.7); }
    else if (art === 'tod') { this.tonWelle(g, t, 0.5, 'sawtooth', 120 * zf, 48, 0.16); this.rausch(g, t, 0.4, 'lowpass', 500, 120, 0.3, 0.6); }
    else if (art === 'fall') { this.tonWelle(g, t, 0.2, 'sine', 90, 38, 0.6); this.rausch(g, t, 0.3, 'lowpass', 600, 120, 0.45, 0.6); }
    else if (art === 'knack') { this.rausch(g, t, 0.04, 'bandpass', 1800 * zf, 700, 0.6, 2); this.tonWelle(g, t, 0.06, 'square', 320 * zf, 110, 0.14); }
    else if (art === 'schlurf') this.rausch(g, t, 0.22, 'bandpass', 900 * zf, 380, 0.3, 0.7);
    else if (art === 'schwung') this.rausch(g, t, 0.24, 'bandpass', 380, 1500, 0.4, 1.2);
    else if (art === 'brand') { this.rausch(g, t, 0.6, 'lowpass', 400, 1800, 0.5, 0.6); this.tonWelle(g, t, 0.4, 'sawtooth', 70, 140, 0.1); }
    else if (art === 'knister') { for (let i = 0; i < 3; i++) this.rausch(g, t + Math.random() * 0.2, 0.03, 'highpass', 2500 + Math.random() * 2000, 2000, 0.3, 1); }
    else if (art === 'schmerz') { this.tonWelle(g, t, 0.28, 'sine', 95, 40, 0.8); this.rausch(g, t, 0.18, 'lowpass', 500, 110, 0.6, 0.7); this.rausch(g, t, 0.06, 'bandpass', 1500, 600, 0.3, 1); }
    else if (art === 'ende') { this.tonWelle(g, t, 1.6, 'sawtooth', 110, 34, 0.22); this.tonWelle(g, t, 1.6, 'sine', 55, 28, 0.5); }
    else if (art === 'welle') { this.tonWelle(g, t, 1.5, 'sawtooth', 58, 55, 0.12); this.tonWelle(g, t, 1.5, 'sawtooth', 87.3, 82, 0.08); this.tonWelle(g, t + 0.05, 1.2, 'sine', 174, 165, 0.1); this.rausch(g, t, 1.4, 'bandpass', 300, 900, 0.1, 0.5); }
    else if (art === 'geschafft') { for (const [i, f] of [220, 277, 330, 440].entries()) this.tonWelle(g, t + i * 0.09, 0.7, 'sine', f, f * 0.995, 0.11); }
    else if (art === 'kiste') { this.rausch(g, t, 0.05, 'bandpass', 2200, 900, 0.4, 1.4); this.tonWelle(g, t, 0.08, 'triangle', 260, 120, 0.3); this.tonWelle(g, t + 0.12, 0.5, 'sine', 880, 876, 0.1); this.tonWelle(g, t + 0.2, 0.5, 'sine', 1320, 1316, 0.07); }
    else if (art === 'sand') this.rausch(g, t, 0.16, 'bandpass', 1300 * zf, 500, 0.16, 0.6);
  }
  // Stoehnen: tiefe Saege durch zwei wandernde Formanten, leicht zitternd. Laut und Lage haengen am Abstand.
  stoehne(z, st = 1) {
    if (!this.tonAn()) return; const c = this.ton.ctx, t = c.currentTime; if (t < this.stoehnSperre) return; const R = this.raus(z.x, z.z, 0.5 * st); if (R.l < 0.01) return; this.stoehnSperre = t + 0.3;
    const dauer = 0.8 + Math.random() * 1.1, f0 = (z.typ === 'laeufer' ? 105 : 72) * (0.85 + Math.random() * 0.3), o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (1.12 + Math.random() * 0.2), t + dauer * 0.4); o.frequency.linearRampToValueAtTime(f0 * 0.82, t + dauer); lfo.frequency.value = 5 + Math.random() * 9; lg.gain.value = f0 * 0.05; lfo.connect(lg); lg.connect(o.frequency);
    f1.type = 'bandpass'; f1.Q.value = 3.5; f1.frequency.setValueAtTime(480, t); f1.frequency.linearRampToValueAtTime(700 + Math.random() * 200, t + dauer * 0.5); f1.frequency.linearRampToValueAtTime(380, t + dauer); f2.type = 'bandpass'; f2.Q.value = 5; f2.frequency.setValueAtTime(1050, t); f2.frequency.linearRampToValueAtTime(1300, t + dauer);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + dauer * 0.25); g.gain.linearRampToValueAtTime(0.6, t + dauer * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dauer); const g2 = c.createGain(); g2.gain.value = 0.45; o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g2); g2.connect(g); g.connect(R.g); o.start(t); lfo.start(t); o.stop(t + dauer + 0.05); lfo.stop(t + dauer + 0.05);
    this.rausch(R.g, t, dauer, 'bandpass', 600, 420, 0.12, 2);
  }
}

// Strahl gegen Kapsel (Strecke a bis b, Radius r): Abstand der naechsten Punkte, dann zurueck bis zur Huelle
const kA = new THREE.Vector3(), kB = new THREE.Vector3();
function strahlKapsel(o, d, a, b, r) {
  kA.copy(b).sub(a); kB.copy(o).sub(a); const aa = kA.dot(kA), ad = kA.dot(d), ab = kA.dot(kB), bd = kB.dot(d), nenn = aa - ad * ad; let s = nenn > 1e-9 ? klemm((ab - ad * bd) / nenn, 0, 1) : 0, t = s * ad - bd; if (t < 0) { t = 0; s = aa > 1e-9 ? klemm(ab / aa, 0, 1) : 0; }
  const ex = kB.x + d.x * t - kA.x * s, ey = kB.y + d.y * t - kA.y * s, ez = kB.z + d.z * t - kA.z * s, d2 = ex * ex + ey * ey + ez * ez; if (d2 > r * r) return null; return Math.max(0, t - Math.sqrt(r * r - d2));
}
