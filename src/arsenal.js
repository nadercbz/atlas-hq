// Zone arsenal (PLAN_ARSENAL.md, Phase 1): die weisse Halle als begehbarer Rohbau, 12 x 36 x 6 m, Lichtvouten, heller Boden mit weicher Spiegelung,
// 30 nummerierte Waffenplaetze (24 an den Waenden, 6 auf zwei Regalinseln), drei Zielscheiben, Tuer zurueck ins Haus und Tuer zur Wueste.
// Dazu starteSpiel(): haengt Zonen, Tueren, Waffen und Anzeige zusammen. main.js ruft nur diese eine Funktion und die Haken des Rueckgabe Objekts.
// Die Halle liegt weit weg vom Haus im selben Koordinatenraum (Blender x ab 1000): keine Naehe Pruefung des Hauses greift hier hinein.
// Phase 4: das gebackene Modell (assets/arsenal/halle.glb mit licht_LM0 und licht_LM1, Daten in halle.json) ersetzt Waende, Decke, Inseln, Tafeln, Ablagen und Haken.
// Aus dem Code bleiben: der spiegelnde Boden, Nummern, Namensschilder, Waffen, Tueren, Zielscheiben. Laedt das Modell nicht, steht der Rohbau wie vorher (Test: ?halle=roh oder ?halle=fehler).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Zonen, KastenNav, Tuer } from './zonen.js';
import { Waffen } from './waffen.js';
import { Hud } from './hud.js';
import { baueWueste } from './wueste.js';
import { TUER_TUEREN, baueTuerenraum, baueKundenraum } from './tueren.js';

export const ARSENAL_X = 1000, HALLE = { breite: 12, laenge: 36, hoehe: 6 };
// Tuer im Haus: Ebene 1 (z = 5), Halle unter dem Oberdeck, freie rote Wand in der Ecke x = 40, y = 40 zwischen Pilaster (y 35,8) und Ecke. Siehe artifacts/tuer_stelle_nader.webp.
export const TUER_HAUS = { ort: [39.99, 38.04, 5.0], normal: [-1, 0] };

function leinwand(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
// viele beschriftete Flaechen in einem Netz: mitte, rechts und hoch als halbe Kanten, uv als [u0, v0, u1, v1]
function flaechen(liste, material) {
  const pos = [], uv = [], idx = []; let n = 0;
  for (const { m, r, h, uv: u } of liste) { pos.push(m.x - r.x - h.x, m.y - r.y - h.y, m.z - r.z - h.z, m.x + r.x - h.x, m.y + r.y - h.y, m.z + r.z - h.z, m.x + r.x + h.x, m.y + r.y + h.y, m.z + r.z + h.z, m.x - r.x + h.x, m.y - r.y + h.y, m.z - r.z + h.z); uv.push(u[0], u[1], u[2], u[1], u[2], u[3], u[0], u[3]); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const o = new THREE.Mesh(g, material); o.frustumCulled = false; return o;
}

// Zielscheibe: haengt an einem Arm, schwingt bei Treffern zurueck, dreht sich bei Randtreffern, je Ring andere Reaktion und anderer Ton
class Ziel {
  constructor(scene, ort, tex, klang, fahrt = 0, umgebung = null) {
    this.klang = klang; this.fahrt = fahrt; this.basis = ort.clone(); this.R = 0.42; this.w = 0; this.wv = 0; this.d = 0; this.dv = 0; this.blitz = 0; this.brennt = 0; this.t = Math.random() * 6; this.ort = new THREE.Vector3();
    const g = this.gruppe = new THREE.Group(); g.position.copy(ort); scene.add(g); const stahl = new THREE.MeshStandardMaterial({ color: '#2b2d31', metalness: 0.8, roughness: 0.4, envMap: umgebung, envMapIntensity: 0.6 });
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 8), stahl); arm.position.y = -0.25; g.add(arm); this.dreh = new THREE.Group(); this.dreh.position.y = -0.5 - this.R; g.add(this.dreh);
    const rand = new THREE.Mesh(new THREE.CylinderGeometry(this.R, this.R, 0.03, 40), stahl); rand.rotation.x = Math.PI / 2; this.dreh.add(rand);
    this.mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55 }); this.scheibe = new THREE.Mesh(new THREE.CircleGeometry(this.R - 0.012, 40), this.mat); this.scheibe.position.z = 0.017; this.scheibe.userData.ziel = this; this.dreh.add(this.scheibe);
    this.glut = new THREE.Mesh(new THREE.CircleGeometry(this.R, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); this.glut.position.z = 0.02; this.dreh.add(this.glut);
  }
  treffer(i) {
    if (i.art === 'flamme') { this.brennt = Math.max(this.brennt, i.brennt || 2); this.wv += i.schaden * 0.06; return { brand: true }; }
    const l = this.scheibe.worldToLocal(i.punkt.clone()), r = Math.hypot(l.x, l.y), punkte = Math.max(1, Math.min(10, 10 - Math.floor(r / this.R * 10)));
    if (i.art === 'strahl') { this.wv += i.schaden * 0.03; this.blitz = Math.max(this.blitz, 0.5); this.brennt = Math.max(this.brennt, 0.4); return { brand: true }; }
    const kraft = 0.7 + i.schaden * 0.075; this.wv += kraft * (punkte >= 9 ? 1.5 : punkte >= 6 ? 1 : 0.6); this.dv += l.x / this.R * kraft * (punkte >= 9 ? 0.4 : 2.6);      // Mitte: wuchtig nach hinten. Rand: die Scheibe dreht sich weg
    this.blitz = punkte >= 9 ? 1 : punkte >= 6 ? 0.6 : 0.35; this.klang(punkte); return { punkte };
  }
  update(dt) {
    this.t += dt; if (this.fahrt) this.gruppe.position.x = this.basis.x + Math.sin(this.t * 0.55) * this.fahrt;
    this.wv += (-26 * this.w - 2.2 * this.wv) * dt; this.w += this.wv * dt; this.dv += (-34 * this.d - 3 * this.dv) * dt; this.d += this.dv * dt; this.gruppe.rotation.x = THREE.MathUtils.clamp(this.w, -1.3, 1.3); this.dreh.rotation.y = this.d;
    this.blitz = Math.max(0, this.blitz - dt * 5); this.brennt = Math.max(0, this.brennt - dt); const f = Math.min(1, this.brennt) * (0.45 + 0.25 * Math.sin(this.t * 31) * Math.sin(this.t * 17));
    this.glut.material.opacity = Math.min(1, this.blitz * 0.9 + f); this.glut.material.color.setRGB(3, 2.4 - f * 1.3, 1.6 - f * 1.4); this.scheibe.getWorldPosition(this.ort);
  }
}

// ---------------------------------------------------------------- das gebackene Modell
const HALLE_PFAD = './assets/arsenal/';
// Leuchtflaechen: Helligkeit im Bild je Name (die Werte im GLB sind Lichtstaerken fuer Cycles und viel zu hoch fuer den Bildschirm)
const LEUCHT = { licht_decke: 1.8, licht_band: 3.4, licht_voute: 2.2, licht_linie: 2.4, licht_tuer_haus: 2.0, licht_tuer_wueste: 2.0 };
// Die Lichtkarte wird mit der Skala aus halle.json entpackt (4). HELL ist der Anteil der Belichtung fuer das gebackene Licht: gemessen liegt die Wand entpackt bei 1,5 bis 3,
// das waere mit der Belichtung der Zone (1,15, auf Waffen, Tueren und Teilchen abgestimmt) ueberstrahlt. So bleibt die Wand weiss mit Zeichnung, und alles mit Echtzeitlicht sieht aus wie vorher.
const HELL = 0.66;
// laedt halle.json und halle.glb. Wirft bei jedem Fehler, der Aufrufer baut dann den Rohbau.
export async function ladeHalle() {
  const wahl = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('halle') : null; if (wahl === 'roh') return null;
  const frist = (p, ms, was) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error(was + ': keine Antwort nach ' + ms / 1000 + ' s')), ms))]);
  const antwort = await frist(fetch(HALLE_PFAD + 'halle.json'), 8000, 'halle.json'); if (!antwort.ok) throw new Error('halle.json: ' + antwort.status);
  const daten = await antwort.json(); if (!daten.kollision || !daten.materialien || !daten.licht) throw new Error('halle.json unvollstaendig');
  const gltf = await frist(new GLTFLoader().loadAsync(HALLE_PFAD + (wahl === 'fehler' ? 'halle_fehlt.glb' : 'halle.glb')), 20000, 'halle.glb');
  let netze = 0; gltf.scene.traverse(o => { if (o.isMesh) netze++; }); if (!netze) throw new Error('halle.glb ohne Netze');
  return { daten, szene: gltf.scene };
}
// Materialien je Name aus halle.json. LM0 und LM1 mit Lichtkarte (zweiter UV Satz, flipY false, sRGB, Skala aus den Daten), EMI, GLAS und SCHRIFT ohne.
// blitz: gemeinsame Uniforms fuer das Echtzeitlicht der Waffen (Muendungsfeuer, Flamme, Strahl), das auf die gebackenen Flaechen obendrauf kommt.
function hallenMaterialien(modell, umgebung, blitz) {
  const { daten, szene } = modell, skala = daten.licht.skala || 4, karten = {}, cache = {}, lm = [];
  // Das gebackene Licht rauscht fein (256 Samples). Beim Laden wird die Karte auf halbe Groesse gerechnet und leicht geglaettet, das nimmt die Flecken von den dunklen Tafeln und der Decke. Schatten bleiben weich.
  const glaetten = (t) => { try { const im = t.image, c = document.createElement('canvas'); c.width = im.width >> 1; c.height = im.height >> 1; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; if ('filter' in x) x.filter = 'blur(1.2px)'; x.drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; } catch (e) { } };
  for (const g of ['LM0', 'LM1']) { const t = new THREE.TextureLoader().load(HALLE_PFAD + ((daten.licht.dateien || {})[g] || `licht_${g}.webp`), glaetten, undefined, () => { console.warn('Arsenal: Lichtkarte ' + g + ' fehlt, Flaechen ohne gebackenes Licht'); for (const m of lm) if (m.lightMap === t) { m.lightMap = null; m.needsUpdate = true; } });
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.anisotropy = 4; karten[g] = t; }
  const mitBlitz = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.uBlitzP = blitz.p; sh.uniforms.uBlitzF = blitz.f;
    sh.vertexShader = 'varying vec3 vBW; varying vec3 vBN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vBW = (modelMatrix * vec4(transformed, 1.0)).xyz; vBN = mat3(modelMatrix) * normal;');
    sh.fragmentShader = 'uniform vec3 uBlitzP; uniform vec3 uBlitzF; varying vec3 vBW; varying vec3 vBN;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `vec3 bL = uBlitzP - vBW; float bD = max(length(bL), 0.05), bK = clamp(1.0 - pow(bD / 11.0, 4.0), 0.0, 1.0);
      outgoingLight += diffuseColor.rgb * uBlitzF * max(dot(normalize(vBN), bL / bD), 0.0) * bK * bK / max(pow(bD, 1.6), 0.01);
      #include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'arsenal-blitz'; return m; };
  const mache = (name, gruppe) => {
    const d = daten.materialien[name] || { farbe: [0.8, 0.8, 0.8], rauheit: 0.6, metall: 0 }, c = new THREE.Color(...d.farbe);
    if (gruppe === 'EMI') return new THREE.MeshBasicMaterial({ color: c.multiplyScalar(LEUCHT[name] || 2) });
    if (gruppe === 'GLAS') return new THREE.MeshStandardMaterial({ color: c, roughness: d.rauheit, metalness: 0, transparent: true, opacity: 0.13, depthWrite: false, envMap: umgebung, envMapIntensity: 0.9, side: THREE.DoubleSide });
    if (gruppe === 'SCHRIFT') return new THREE.MeshBasicMaterial({ color: c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    let m; if (d.metall >= 0.5) m = new THREE.MeshStandardMaterial({ color: c, roughness: d.rauheit, metalness: d.metall, envMap: umgebung, envMapIntensity: 0.4, lightMap: karten[gruppe], lightMapIntensity: skala * HELL * Math.PI });
    else m = mitBlitz(new THREE.MeshBasicMaterial({ color: c, lightMap: karten[gruppe], lightMapIntensity: skala * HELL * Math.PI }));
    lm.push(m); return m;
  };
  const netze = { alle: [], huelle: [], boden: null };
  szene.traverse(o => { if (!o.isMesh) return; let g = o; while (g && !daten.gruppen.includes(g.name)) g = g.parent; const gruppe = g ? g.name : 'LM1', name = o.material.name, k = name + '|' + gruppe;
    o.material = cache[k] || (cache[k] = mache(name, gruppe)); o.userData.mat = (daten.materialien[name] || {}).metall >= 0.5 || gruppe === 'GLAS' ? 'metall' : 'putz'; o.castShadow = o.receiveShadow = false;
    if (name === 'boden_hell') { netze.boden = o; return; } if (gruppe === 'GLAS') o.renderOrder = 2; if (gruppe !== 'SCHRIFT') netze.alle.push(o); if (gruppe === 'LM0') netze.huelle.push(o); });
  return { netze, karten, skala };
}

// ---------------------------------------------------------------- die Halle. modell: Ergebnis von ladeHalle() oder null (dann Rohbau)
export function baueArsenal({ B, umgebung, ton, mobil }, waffen, klangZiel, modell = null) {
  const scene = new THREE.Scene(), X = ARSENAL_X, { breite: BR, laenge: LA, hoehe: HO } = HALLE, P = (x, y, z) => B(X + x, y, z), fest = [], roh = !modell, D = modell ? modell.daten : null;
  const blitz = { p: { value: new THREE.Vector3() }, f: { value: new THREE.Color(0, 0, 0) } }; let M = null, waende = [], lichtdecke = null;
  if (modell) { M = hallenMaterialien(modell, umgebung, blitz); modell.szene.position.copy(P(0, 0, 0)); modell.szene.updateMatrixWorld(true); scene.add(modell.szene); fest.push(...M.netze.alle); }
  scene.background = new THREE.Color('#c8cacd');
  scene.add(new THREE.HemisphereLight('#ffffff', '#c9ced6', 0.7)); { const d = new THREE.DirectionalLight('#ffffff', 0.55); d.position.copy(P(4, 10, 12)); d.target.position.copy(P(6, 18, 0)); scene.add(d, d.target); }
  // Waende: weiss, das Licht der Vouten faellt von oben herab (Verlauf), Fugen alle 3 m. Echtzeitlicht (Muendungsfeuer, Flamme, Strahl) kommt obendrauf.
  const verlauf = leinwand(256, 512, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffffff'); g.addColorStop(0.06, '#f6f6f6'); g.addColorStop(0.3, '#d9dadc'); g.addColorStop(0.75, '#c2c4c7'); g.addColorStop(0.95, '#a4a7ab'); g.addColorStop(1, '#6f7276'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, 0, 2, h); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(2, 0, 1, h); });
  if (roh) {
  const wand = (lang, mx, my, dreh) => { const t = verlauf.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(lang / 3, 1); t.needsUpdate = true; const m = new THREE.Mesh(new THREE.PlaneGeometry(lang, HO), new THREE.MeshStandardMaterial({ color: '#8f9195', roughness: 0.92, metalness: 0, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.62 })); m.position.copy(P(mx, my, HO / 2)); m.rotation.y = dreh; m.userData.mat = 'putz'; scene.add(m); fest.push(m); return m; };
  waende = [wand(LA, 0, LA / 2, Math.PI / 2), wand(LA, BR, LA / 2, -Math.PI / 2), wand(BR, BR / 2, 0, Math.PI), wand(BR, BR / 2, LA, 0)];
  // Decke: leuchtende Flaeche oben, darunter sechs abgehaengte Felder. Durch die Fugen faellt das Licht: die Lichtvouten.
  lichtdecke = new THREE.Mesh(new THREE.PlaneGeometry(BR, LA), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.45, 3.55) })); lichtdecke.rotation.x = Math.PI / 2; lichtdecke.position.copy(P(BR / 2, LA / 2, HO)); scene.add(lichtdecke); fest.push(lichtdecke);
  const felder = new THREE.InstancedMesh(new THREE.BoxGeometry(BR - 1.3, 0.16, 5.05), new THREE.MeshStandardMaterial({ color: '#7d8084', roughness: 0.95, emissive: '#ffffff', emissiveIntensity: 0.3 }), 6); { const m = new THREE.Matrix4(); for (let i = 0; i < 6; i++) { m.setPosition(P(BR / 2, 3 + i * 6, HO - 0.42)); felder.setMatrixAt(i, m); } } felder.userData.mat = 'putz'; scene.add(felder); fest.push(felder);
  }
  // Boden: glatt und hell, spiegelt die Halle weich (am Handy ohne Spiegel)
  // Mit Modell: die Bodenplatten des Modells sind die Spiegelflaeche (Fugen bleiben offen, darunter liegt die dunkle Fugenplatte), ihr zweiter UV Satz holt das gebackene Licht.
  let boden, bodenGeo = new THREE.PlaneGeometry(BR, LA); const bodenFarbe = roh ? new THREE.Color(0.5, 0.505, 0.52) : new THREE.Color(...D.materialien.boden_hell.farbe);
  if (M && M.netze.boden) { const q = M.netze.boden; q.visible = false; bodenGeo = q.geometry.clone().rotateX(Math.PI / 2); bodenGeo.setAttribute('lm', bodenGeo.getAttribute('uv1') || bodenGeo.getAttribute('uv')); }
  else if (M) bodenGeo.setAttribute('lm', bodenGeo.getAttribute('uv'));
  if (!mobil) {
    boden = new Reflector(bodenGeo, { textureWidth: Math.round(innerWidth * 0.6), textureHeight: Math.round(innerHeight * 0.6), color: bodenFarbe, multisample: 0, clipBias: 0.003, shader: {
      name: 'ArsenalBoden', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, tLicht: { value: M ? M.karten.LM0 : null }, uLicht: { value: M ? M.skala * HELL : 0 } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; ${M ? 'attribute vec2 lm;' : ''} varying vec2 vLm; void main(){ vLm = ${M ? 'lm' : 'vec2(0.0)'}; vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; uniform vec3 color; uniform sampler2D tDiffuse; uniform sampler2D tLicht; uniform float uLicht; varying vec4 vUv; varying vec3 vW; varying vec2 vLm;
        void main(){ vec2 uv = vUv.xy / vUv.w; vec3 V = normalize(cameraPosition - vW); float fres = 0.22 + 0.6 * pow(1.0 - max(V.y, 0.0), 3.0);
          vec3 r = vec3(0.0); for (int i = 0; i < 10; i++) { float a = float(i) * 2.399963, l = sqrt((float(i) + 0.5) / 10.0) * 0.0045; r += texture2D(tDiffuse, uv + vec2(cos(a), sin(a) * 2.0) * l).rgb; } r = min(r / 10.0, vec3(2.5));      // weich: mehrere Proben, nach unten staerker verwischt
          vec2 g = abs(fract(vW.xz / 3.0) - 0.5) * 3.0; float fuge = smoothstep(1.488, 1.497, max(g.x, g.y));
          vec3 grund = uLicht > 0.0 ? color * texture2D(tLicht, vLm).rgb * uLicht : color * (1.0 - fuge * 0.28);      // mit Modell: gebackenes Licht, die Fugen sind echte Luecken
          gl_FragColor = vec4(grund * (1.0 - fres * 0.5) + r * fres, 1.0); }` } });
  } else if (M && M.netze.boden) { boden = M.netze.boden; boden.visible = true; }
  else boden = new THREE.Mesh(bodenGeo, new THREE.MeshStandardMaterial({ color: '#d9dadc', roughness: 0.35, metalness: 0, envMap: umgebung, envMapIntensity: 0.5, emissive: '#ffffff', emissiveIntensity: 0.55 }));
  if (boden.parent) fest.push(boden); else { boden.rotation.x = -Math.PI / 2; boden.position.copy(M && M.netze.boden ? P(0, 0, 0) : P(BR / 2, LA / 2, 0)); boden.userData.mat = 'putz'; scene.add(boden); fest.push(boden); }
  // Regalinseln in der Mitte
  const inselMat = new THREE.MeshStandardMaterial({ color: '#a9abaf', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.3 }), INSELN = [8.6, 18.6], sperren = [];
  if (D) for (const k of D.kollision) sperren.push([X + k.x0, k.y0, X + k.x1, k.y1]);       // Inseln, Podeste, Kugelfaenge aus halle.json
  else for (const y0 of INSELN) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 3.4), inselMat); m.position.copy(P(BR / 2, y0 + 1.7, 0.475)); m.userData.mat = 'putz'; scene.add(m); fest.push(m); sperren.push([X + BR / 2 - 0.6, y0, X + BR / 2 + 0.6, y0 + 3.4]);
    const kante = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.03, 3.46), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.95, 2.05) })); kante.position.copy(P(BR / 2, y0 + 1.7, 0.03)); scene.add(kante); }
  // 30 Plaetze: 1 bis 12 linke Wand, 13 bis 24 rechte Wand, 25 bis 30 auf den Inseln
  const PLAETZE = [], HOEHE = 1.34;
  for (let i = 0; i < 24; i++) { const links = i < 12, yc = 4.6 + (i % 12) * 2.4; PLAETZE.push({ nr: i + 1, art: 'wand', links, yc, mitte: P(links ? 0 : BR, yc, HOEHE), n: new THREE.Vector3(links ? 1 : -1, 0, 0), steh: [X + (links ? 1.0 : BR - 1.0), yc] }); }
  for (let i = 0; i < 6; i++) { const yc = INSELN[i < 3 ? 0 : 1] + 0.6 + (i % 3) * 1.1; PLAETZE.push({ nr: 25 + i, art: 'insel', yc, mitte: P(BR / 2, yc, 0.95), n: new THREE.Vector3(0, 1, 0), steh: [X + BR / 2, yc] }); }
  if (D && D.plaetze) for (const d of D.plaetze) { const p = PLAETZE[d.nr - 1]; if (!p) continue; p.yc = d.ort[1]; p.mitte.copy(P(...d.ort)); p.steh = [X + d.steh[0], d.steh[1]]; if (p.art === 'wand') { p.links = d.seite === 'links'; p.n.set(d.blick[0], 0, 0); } }
  const nullM = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1);
  // Rueckwand je Wandplatz (hell hinterleuchtet), Ablage und zwei Haken. Mit Modell entfaellt das, die Teile sind dort gebaut.
  if (roh) { const tafel = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 0.92), new THREE.MeshStandardMaterial({ color: '#2f3237', roughness: 0.7, emissive: '#3a3e45', emissiveIntensity: 0.35 }), 24), ablage = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.022, 1.9), new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.5, metalness: 0.6 }), 24), haken = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), new THREE.MeshStandardMaterial({ color: '#b9bcc2', roughness: 0.3, metalness: 1, envMap: umgebung }), 48);
  PLAETZE.slice(0, 24).forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.links ? Math.PI / 2 : -Math.PI / 2); nullM.compose(p.mitte.clone().addScaledVector(p.n, 0.012), q, s1); tafel.setMatrixAt(i, nullM);
    nullM.compose(p.mitte.clone().addScaledVector(p.n, 0.055).setY(0.86), new THREE.Quaternion(), s1); ablage.setMatrixAt(i, nullM); q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    for (let k = 0; k < 2; k++) { nullM.compose(p.mitte.clone().addScaledVector(p.n, 0.065).add(new THREE.Vector3(0, -0.045, k ? 0.2 : -0.2)), q, s1); haken.setMatrixAt(i * 2 + k, nullM); } });
  scene.add(tafel, ablage, haken); }
  // Nummern (ein Netz), Platzhalter fuer leere Plaetze (ein Netz)
  const zahlen = leinwand(1024, 512, (x) => { x.clearRect(0, 0, 1024, 512); x.fillStyle = '#ffffff'; x.font = '600 74px -apple-system, "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i < 30; i++) x.fillText(String(i + 1).padStart(2, '0'), (i % 8) * 128 + 64, Math.floor(i / 8) * 128 + 68); });
  const frei = leinwand(512, 256, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 4; x.setLineDash([18, 14]); x.beginPath(); x.roundRect(14, 40, w - 28, h - 80, 26); x.stroke(); x.setLineDash([]); x.fillStyle = 'rgba(255,255,255,.4)'; x.font = '500 34px -apple-system, "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; try { x.letterSpacing = '10px'; } catch (e) { } x.fillText('FREI', w / 2 + 5, h / 2 + 2); });
  const zl = [], fl = [], hoch = new THREE.Vector3(0, 1, 0), uvZ = (i) => [(i % 8) / 8, 1 - (Math.floor(i / 8) + 1) / 4, (i % 8) / 8 + 1 / 8, 1 - Math.floor(i / 8) / 4];
  const belegt = (nr) => waffen.liste.some(w => w.def.platz === nr);
  for (const p of PLAETZE) { const i = p.nr - 1;
    if (p.art === 'wand') { const r = new THREE.Vector3(p.n.z, 0, -p.n.x); zl.push({ m: p.mitte.clone().addScaledVector(p.n, 0.016).addScaledVector(r, -0.8).add(new THREE.Vector3(0, 0.33, 0)), r: r.clone().multiplyScalar(0.085), h: hoch.clone().multiplyScalar(0.085), uv: uvZ(i) });
      if (!belegt(p.nr)) fl.push({ m: p.mitte.clone().addScaledVector(p.n, 0.016), r: r.clone().multiplyScalar(0.62), h: hoch.clone().multiplyScalar(0.31), uv: [0, 0, 1, 1] }); }
    else { const r = new THREE.Vector3(1, 0, 0), h = new THREE.Vector3(0, 0, -1); zl.push({ m: p.mitte.clone().add(new THREE.Vector3(-0.44, 0.004, 0)), r: r.clone().multiplyScalar(0.08), h: h.clone().multiplyScalar(0.08), uv: uvZ(i) });
      if (!belegt(p.nr)) fl.push({ m: p.mitte.clone().add(new THREE.Vector3(0.08, 0.004, 0)), r: h.clone().multiplyScalar(-0.42), h: r.clone().multiplyScalar(0.19), uv: [0, 0, 1, 1] }); }
  }
  const schrift = (t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); scene.add(flaechen(zl, schrift(zahlen))); if (fl.length) scene.add(flaechen(fl, schrift(frei)));
  // Kontaktschatten als weiche Verlaeufe (ein Netz): am Fuss der Waende, in den Ecken, um die Inseln, unter den Ablagen. Dazu Sockelleiste und Lichtlinie je Platz.
  if (roh) { const st = leinwand(8, 128, (x, w, h) => { const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(10,12,16,.62)'); g.addColorStop(0.35, 'rgba(10,12,16,.22)'); g.addColorStop(1, 'rgba(10,12,16,0)'); x.clearRect(0, 0, w, h); x.fillStyle = g; x.fillRect(0, 0, w, h); }), sl = [], V = (x, y, z) => new THREE.Vector3(x, y, z), U = [0, 0, 1, 1];
    const E = 0.006; sl.push({ m: P(0.7, LA / 2, E), r: V(0, 0, LA / 2), h: V(0.7, 0, 0), uv: U }, { m: P(BR - 0.7, LA / 2, E), r: V(0, 0, LA / 2), h: V(-0.7, 0, 0), uv: U }, { m: P(BR / 2, 0.7, E), r: V(BR / 2, 0, 0), h: V(0, 0, -0.7), uv: U }, { m: P(BR / 2, LA - 0.7, E), r: V(BR / 2, 0, 0), h: V(0, 0, 0.7), uv: U });
    for (const [wx, nx] of [[0, 1], [BR, -1]]) for (const [wy, ny] of [[0, 1], [LA, -1]]) { sl.push({ m: P(wx + nx * E, wy + ny * 0.6, HO / 2), r: V(0, HO / 2, 0), h: V(0, 0, -ny * 0.6), uv: U }, { m: P(wx + nx * 0.6, wy + ny * E, HO / 2), r: V(0, HO / 2, 0), h: V(nx * 0.6, 0, 0), uv: U }); }
    for (const y0 of INSELN) { const cx = BR / 2, cy = y0 + 1.7; sl.push({ m: P(cx - 0.95, cy, E), r: V(0, 0, 1.7), h: V(-0.35, 0, 0), uv: U }, { m: P(cx + 0.95, cy, E), r: V(0, 0, 1.7), h: V(0.35, 0, 0), uv: U }, { m: P(cx, y0 - 0.35, E), r: V(0.6, 0, 0), h: V(0, 0, 0.35), uv: U }, { m: P(cx, y0 + 3.75, E), r: V(0.6, 0, 0), h: V(0, 0, -0.35), uv: U }); }
    for (const p of PLAETZE.slice(0, 24)) { sl.push({ m: p.mitte.clone().addScaledVector(p.n, 0.008).setY(0.86 - 0.16), r: V(0, 0, 0.95), h: V(0, -0.16, 0), uv: U }); sl.push({ m: p.mitte.clone().addScaledVector(p.n, 0.008).setY(HOEHE - 0.46 - 0.09), r: V(0, 0, 0.95), h: V(0, -0.09, 0), uv: U }); }
    const sm = flaechen(sl, new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); sm.renderOrder = 1; scene.add(sm);
    const sockel = new THREE.MeshStandardMaterial({ color: '#34363b', roughness: 0.6 }); for (const [lx, ly, mx, my] of [[0.02, LA, 0.01, LA / 2], [0.02, LA, BR - 0.01, LA / 2], [BR, 0.02, BR / 2, 0.01], [BR, 0.02, BR / 2, LA - 0.01]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(lx, 0.1, ly), sockel); b.position.copy(P(mx, my, 0.05)); scene.add(b); }
    const linie = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 1.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.7, 2.9) }), 24); PLAETZE.slice(0, 24).forEach((p, i) => { nullM.compose(p.mitte.clone().addScaledVector(p.n, 0.02).setY(HOEHE + 0.47), new THREE.Quaternion(), s1); linie.setMatrixAt(i, nullM); }); scene.add(linie); }
  // Waffen auf ihre Plaetze legen, mit Namensschild
  const ablegen = (w) => { const p = PLAETZE[w.def.platz - 1]; if (!p) return; const m = w.modell, L = w.def.masse || 0.5; m.rotation.set(0, 0, 0); m.scale.setScalar(1);
    if (p.art === 'wand') { m.position.copy(P(p.links ? 0.13 : BR - 0.13, p.yc + (p.links ? -1 : 1) * L * 0.34, HOEHE - 0.06)); m.rotation.y = p.links ? 0 : Math.PI; } else m.position.copy(P(BR / 2, p.yc - L * 0.34, 0.95 + 0.115));
    scene.add(m); w.platzOrt = p; };
  for (const w of waffen.liste) { ablegen(w); const p = PLAETZE[w.def.platz - 1]; if (!p || p.art !== 'wand') continue;
    const t = leinwand(512, 128, (x, b, h) => { x.clearRect(0, 0, b, h); x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.font = '600 50px -apple-system, "Helvetica Neue", Arial, sans-serif'; try { x.letterSpacing = '6px'; } catch (e) { } x.fillText(String(w.def.name).toUpperCase(), 6, 44); x.font = '400 26px -apple-system, "Helvetica Neue", Arial, sans-serif'; x.fillStyle = 'rgba(255,255,255,.62)'; try { x.letterSpacing = '2px'; } catch (e) { } x.fillText(w.def.art + (w.echt ? '' : ' (Platzhalter)'), 6, 100); });
    const r = new THREE.Vector3(p.n.z, 0, -p.n.x); scene.add(flaechen([{ m: p.mitte.clone().addScaledVector(p.n, 0.016).addScaledVector(r, -0.38).add(new THREE.Vector3(0, -0.36, 0)), r: r.clone().multiplyScalar(0.5), h: hoch.clone().multiplyScalar(0.125), uv: [0, 0, 1, 1] }], schrift(t))); }
  // Tueren: hinten zurueck ins Haus, vorn zur Wueste
  const TD = (name, ort, normal) => { const t = D && (D.tueren || []).find(x => x.name === name); return t ? { ort: [X + t.ort[0], t.ort[1], t.ort[2]], normal: t.normal, breite: t.breite, hoehe: t.hoehe } : { ort, normal }; };
  const tuerZurueck = new Tuer(scene, B, { ...TD('zurueck', [X + BR / 2, 0.005, 0], [0, 1]), text: 'ATLAS HQ', farbe: '#ffc08a', ton, umgebung, hell: true }), tuerWueste = new Tuer(scene, B, { ...TD('wueste', [X + BR / 2, LA - 0.005, 0], [0, -1]), text: 'WÜSTE', farbe: '#ffb070', ton, umgebung, hell: true });
  // drei Zielscheiben am Ende der Halle: zwei fest neben der Tuer, eine faehrt quer
  const ringe = leinwand(512, 512, (x, w) => { const farben = ['#f4f4f2', '#f4f4f2', '#16171a', '#16171a', '#3a8fd0', '#3a8fd0', '#e0453a', '#e0453a', '#f0c63a', '#f0c63a']; for (let i = 0; i < 10; i++) { x.beginPath(); x.arc(w / 2, w / 2, w / 2 * (1 - i / 10), 0, 6.3); x.fillStyle = farben[i]; x.fill(); x.lineWidth = 2; x.strokeStyle = i === 2 || i === 3 ? '#f4f4f2' : '#16171a'; x.stroke(); } });
  const ZO = D && D.schiessbahn && D.schiessbahn.ziele && D.schiessbahn.ziele.length === 3 ? D.schiessbahn.ziele : [[2.5, LA - 0.9, 2.9], [BR - 2.5, LA - 0.9, 2.9], [BR / 2, LA - 5.5, 3.3]], fangY = D && D.schiessbahn ? D.schiessbahn.kugelfang_y + 0.08 : LA;
  const ziele = [new Ziel(scene, P(...ZO[0]), ringe, klangZiel, 0, umgebung), new Ziel(scene, P(...ZO[1]), ringe, klangZiel, 0, umgebung), new Ziel(scene, P(...ZO[2]), ringe, klangZiel, 3.4, umgebung)];
  const schiene = new THREE.Mesh(new THREE.BoxGeometry(8, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: '#2b2d31', metalness: 0.8, roughness: 0.4, envMap: umgebung, envMapIntensity: 0.6 })); schiene.position.copy(P(ZO[2][0], ZO[2][1], ZO[2][2] + 0.02)); scene.add(schiene);
  for (let i = 0; i < 2; i++) { const l = fangY - ZO[i][1], a = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, l), schiene.material); a.position.copy(ziele[i].basis).add(new THREE.Vector3(0, 0.02, -l / 2)); scene.add(a); }       // Ausleger bis zur Wand, mit Modell bis zum Rahmen des Kugelfangs
  if (!roh) for (const dx of [-3.9, 3.9]) { const h = 5.5 - ZO[2][2] - 0.045, s = new THREE.Mesh(new THREE.BoxGeometry(0.03, h, 0.03), schiene.material); s.position.copy(P(ZO[2][0] + dx, ZO[2][1] + 0.012, ZO[2][2] + 0.045 + h / 2)); scene.add(s); }       // die Schiene haengt an zwei Staeben am Deckenfeld
  const nav = new KastenNav({ x0: X, y0: 0, x1: X + BR, y1: LA, z: 0, sperren, id: 'arsenal' }), strahler = new THREE.Raycaster(), scheiben = ziele.map(z => z.scheibe), alle = [...fest, ...scheiben];
  return {
    name: 'arsenal', titel: 'Arsenal', scene, nav, sperre: roh ? [...waende, lichtdecke] : M.netze.huelle, boden: 'fliese', belichtung: 1.15, bloom: roh ? [0.22, 0.5, 1.7] : [0.2, 0.5, 2.6], gebacken: !roh, daten: D, blitz, PLAETZE, ziele, tuerZurueck, tuerWueste, ablegen, start: tuerZurueck.ankunft(1.6),
    strahl(o, d, max) { strahler.set(o, d); strahler.far = max; const t = strahler.intersectObjects(alle, false)[0]; if (!t) return null; const n = t.face ? t.face.normal.clone().transformDirection(t.object.matrixWorld) : d.clone().negate(); if (n.dot(d) > 0) n.negate(); const z = t.object.userData.ziel, mc = t.object.material && t.object.material.color; return { t: t.distance, n, ziel: z || null, mat: z ? 'ziel' : (t.object.userData.mat || 'putz'), farbe: t.object.userData.grund || (mc && mc.isColor ? mc : null) }; },
    // naechster Platz zum Spieler (Blender Position), hoechstens 1,7 m
    platzBei(p) { let b = null, bd = 1.7; for (const pl of PLAETZE) { const d = Math.hypot(p.x - pl.steh[0], p.y - pl.steh[1]); if (d < bd) { bd = d; b = pl; } } return b; },
    update(dt) { for (const z of ziele) z.update(dt); tuerZurueck.update(dt); tuerWueste.update(dt); const l = waffen.licht; if (l && l.isLight) { l.getWorldPosition(blitz.p.value); blitz.f.value.copy(l.color).multiplyScalar(l.intensity / Math.PI); } },
    betreten() { tuerZurueck.schliesse(); tuerWueste.schliesse(); },
  };
}

// ---------------------------------------------------------------- alles zusammen. c kommt aus main.js:
// { renderer, scene, persCam, ich, blick, B, ton, umgebung, farbe, TOUCH, MOBIL, modus(), setzeModus(m), kopfReset() }
export async function starteSpiel(c) {
  const { renderer, persCam, ich, blick, B, ton, umgebung, farbe } = c; let waffen = null, aktion = null, puls = 0; document.body.dataset.zone = 'atlas';
  const hud = new Hud({ touch: c.TOUCH, kamera: () => persCam, nachladen: () => waffen && waffen.nachladen(), nummer: (n) => waffen && waffen.nummer(n), hinweisKlick: () => { if (aktion) aktion.tun(); } });
  const zonen = new Zonen({ renderer, kamera: persCam, mobil: c.MOBIL, umzug: (zone, einstieg) => {
    zone.scene.add(ich.wurzel); zone.scene.add(ich.schatten); zone.scene.add(persCam); waffen.szene(zone.scene);
    ich.pos.set(...einstieg.pos); ich.pfad = null; ich.vel.set(0, 0); ich.tempo = 0; ich.sprungH = 0; ich.vy = 0; const g = Math.atan2(-einstieg.blick[0], einstieg.blick[1]); ich.gier = g + Math.PI; ich.zielGier = ich.gier;
    c.kopfReset(); c.setzeModus(zone.name !== 'atlas' && c.modus() === 'iso' ? 'fp' : c.modus()); blick.gier = g; blick.neig = 0; } });
  waffen = new Waffen({ renderer, kam: persCam, ton, ich, blick, umgebung, hud, zone: () => zonen.aktiv, mobil: c.MOBIL });
  await waffen.lade();
  const klangZiel = (punkte) => { if (!waffen.tonAn()) return; const t = ton.ctx.currentTime, f = 520 + punkte * 62; waffen.welle(t, 0.5, 'sine', f, f * 0.995, 0.16, 0.8); waffen.welle(t, 0.32, 'sine', f * 2.76, f * 2.74, 0.07, 0.8); waffen.rausch(t, 0.03, 'highpass', 3500, 2500, 0.2, 1, 0.4); if (punkte >= 9) waffen.welle(t + 0.06, 0.6, 'sine', f * 1.5, f * 1.495, 0.1, 0.9); };
  const tuerHaus = new Tuer(c.scene, B, { ...TUER_HAUS, text: 'ARSENAL', farbe: '#bfe9ff', ton, umgebung });
  const tuerTueren = new Tuer(c.scene, B, { ...TUER_TUEREN, text: 'TÜREN', farbe: '#ffc08a', ton, umgebung });       // Erdgeschoss: Türenraum mit Kategorien und Kunden (src/tueren.js)
  const atlas = zonen.registriere({ name: 'atlas', titel: '', scene: c.scene, nav: null, sperre: null, ziele: [], start: tuerHaus.ankunft(1.5), betreten() { tuerHaus.schliesse(); tuerTueren.schliesse(); },
    strahl(o, d, max) { if (!farbe.raum) farbe.fokus(); const h = farbe.raum ? farbe.raum.weit(o, d, max) : null; return h ? { t: h.t, n: h.n, mat: 'putz' } : null; } });
  let modell = null, halle = null; try { modell = await ladeHalle(); } catch (e) { console.warn('Arsenal: Hallenmodell nicht geladen, Rohbau als Ersatz:', e && e.message || e); }
  if (modell) try { halle = baueArsenal({ B, umgebung, ton, mobil: c.MOBIL }, waffen, klangZiel, modell); } catch (e) { console.warn('Arsenal: Hallenmodell nicht nutzbar, Rohbau als Ersatz:', e); for (const w of waffen.liste) if (w.modell.parent && !w.besitz) w.modell.parent.remove(w.modell); }
  if (!halle) halle = baueArsenal({ B, umgebung, ton, mobil: c.MOBIL }, waffen, klangZiel); zonen.registriere(halle); const wueste = zonen.registriere(baueWueste({ B, umgebung, ton, ich, blick, hud, waffen, renderer, kam: persCam, mobil: c.MOBIL, touch: c.TOUCH }));
  const tuerenraum = zonen.registriere(baueTuerenraum({ B, umgebung, ton })), kunden = zonen.registriere(baueKundenraum({ B, umgebung, ton })), tuerKunden = tuerenraum.tuer('Kunden');
  waffen.szene(c.scene); waffen.aufAblage = (w) => halle.ablegen(w);
  const TASTE = c.TOUCH ? 'Tippen: ' : 'E: ';
  // was E gerade tut: Tuer vor dem Spieler, sonst der naechste Waffenplatz
  const finde = () => {
    if (zonen.wechselt) return null; const z = zonen.aktiv, p = ich.pos; const tuer = (t, nach, an) => t.nah(p) ? { text: TASTE + 'Tür öffnen', tun: () => t.oeffne(() => zonen.wechsel(nach, an())) } : null;
    const zu = (t) => t.nah(p) ? { text: TASTE + t.titel + ': Raum kommt bald', tun: () => t.ruettle() } : null;       // verschlossene Tuer
    if (z === atlas) return c.modus() === 'flug' ? null : tuer(tuerHaus, 'arsenal', () => halle.tuerZurueck.ankunft(1.6)) || tuer(tuerTueren, 'tueren', () => tuerenraum.tuerZurueck.ankunft(1.6));
    if (z === tuerenraum) { const a = tuer(tuerenraum.tuerZurueck, 'atlas', () => tuerTueren.ankunft(1.5)) || tuer(tuerKunden, 'kunden', () => kunden.tuerZurueck.ankunft(1.6)); if (a) return a; for (const t of tuerenraum.tueren) if (t !== tuerKunden) { const b = zu(t); if (b) return b; } return null; }
    if (z === kunden) { const a = tuer(kunden.tuerZurueck, 'tueren', () => tuerKunden.ankunft(1.6)); if (a) return a; for (const t of kunden.tueren) { const b = zu(t); if (b) return b; } return null; }
    if (z === wueste) return tuer(wueste.tuer, 'arsenal', () => halle.tuerWueste.ankunft(1.6));
    const a = tuer(halle.tuerZurueck, 'atlas', () => tuerHaus.ankunft(1.5)) || tuer(halle.tuerWueste, 'wueste', () => wueste.tuer.ankunft(1.8)); if (a) return a;
    const pl = halle.platzBei(p), w = pl && waffen.liste.find(x => x.def.platz === pl.nr); if (!w) return null;
    return w.besitz ? { text: TASTE + w.def.name + ' zurücklegen', tun: () => waffen.lege(w) } : { text: TASTE + w.def.name + ' nehmen', tun: () => waffen.nimm(w) };
  };
  let hilfeHaus = null;       // Text, den main.js fuer das Haus gesetzt hat
  // Hilfetext unten je Zone, Ansicht und Bewaffnung. Im Haus ohne Waffe gilt der Text von main.js.
  const hilfe = (m, neu = false) => { const el = document.getElementById('hilfe'); if (!el) return; if (neu) hilfeHaus = el.textContent; const z = zonen.aktiv, bew = !!waffen.aktiv; m = m || c.modus();
    document.body.dataset.bew = bew ? '1' : '0'; const tf = document.getElementById('t_farbe'); if (tf) tf.textContent = bew ? 'Feuer' : 'Farbe';       // Handy: mit Waffe heisst der grosse Knopf Feuer, dazu erscheinen Laden und Waffe (index.html)
    if (z === atlas && !bew) { if (hilfeHaus !== null) el.textContent = hilfeHaus; return; }
    const ort = z === wueste ? 'wueste' : z === atlas ? 'atlas' : z === halle ? 'arsenal' : 'raum';
    if (ort === 'raum' && !bew) { el.textContent = c.TOUCH ? 'Joystick: laufen. Ziehen: umsehen. An einer Tür tippen: öffnen' : (m === 'tp' ? 'WASD: laufen. Maus ziehen: umsehen' : 'WASD: laufen. Klick: Maus fangen') + '. E an einer Tür: öffnen. Leertaste: springen. V: Ansicht'; return; }
    if (c.TOUCH) { el.textContent = bew ? (ort === 'wueste' ? 'Feuer: schießen. Laden: nachladen. Waffe: wechseln. Kisten im Sand: Munition' : ort === 'atlas' ? 'Feuer: schießen. Laden: nachladen. Waffe: wechseln. Zurücklegen im Arsenal' : 'Feuer: schießen. Laden: nachladen. Waffe: wechseln. Am Waffenplatz tippen: nehmen, zurücklegen')
      : ort === 'wueste' ? 'Joystick: laufen. Ziehen: umsehen. Ohne Waffe: an der Tür tippen, zurück ins Arsenal' : 'Joystick: laufen. Ziehen: umsehen. Am Waffenplatz tippen: nehmen. An einer Tür tippen: öffnen'; return; }
    const sicht = m === 'tp' ? 'Maus ziehen: zielen. Linke Maustaste halten: schießen' : 'Klick: Maus fangen. Linke Maustaste: schießen', lauf = m === 'tp' ? 'WASD: laufen. Maus ziehen: umsehen' : 'WASD: laufen. Klick: Maus fangen';
    el.textContent = bew ? sicht + '. R: nachladen. 1 bis 5 und Mausrad: Waffe wechseln. ' + (ort === 'wueste' ? 'Kisten im Sand: Munition. E an der Tür: zurück. V: Ansicht' : ort === 'atlas' ? 'Zurücklegen im Arsenal. V: Ansicht' : 'E: nehmen, zurücklegen, Tür. V: Ansicht')
      : lauf + (ort === 'wueste' ? '. Ohne Waffe zurück ins Arsenal: E an der Tür. Leertaste: springen. V: Ansicht' : '. E am Waffenplatz: nehmen. E an einer Tür: öffnen. Leertaste: springen. V: Ansicht'); };
  const spiel = {
    zonen, waffen, hud, halle, wueste, tuerHaus, tuerTueren, tuerenraum, kunden, fehler: null,
    get inAtlas() { return zonen.aktiv === atlas; }, get bewaffnet() { return !!waffen.aktiv; }, get titel() { return zonen.aktiv.titel; },
    nav() { return zonen.aktiv.nav; }, sperre() { return zonen.aktiv.sperre; }, boden() { return zonen.aktiv.boden || 'fliese'; },
    // Tasten: true = verbraucht. E Tuer oder Waffenplatz, R nachladen, 1 bis 5 waehlen
    taste(e) {
      if (spiel.fehler || e.repeat) return false; const k = e.code;
      if (k === 'KeyE' && aktion) { aktion.tun(); return true; }
      if (k === 'KeyR' && waffen.akt) { waffen.nachladen(); return true; }
      if (/^Digit[1-9]$/.test(k)) return waffen.nummer(+k.slice(5));
      return false;
    },
    rad(e, m) { if (spiel.fehler || !waffen.aktiv || (m !== 'fp' && m !== 'tp')) return false; const t = performance.now(); if (t - (spiel.radT || 0) > 140) { spiel.radT = t; waffen.weiter(e.deltaY > 0 ? 1 : -1); } return true; },
    tipp() { puls = 0.09; },
    modus(m) { hilfe(m, true); },
    groesse() { zonen.groesse(); },
    // s: { modus, feuer, zeit, gesperrt }
    update(dt, s) {
      if (spiel.fehler) return;
      try {
        if (waffen.bildHalt > 0) { waffen.bildHalt -= dt; dt *= 0.05; }       // kurzer Halt des Bildes bei einem Kopftreffer (src/gegner.js setzt hoechstens 0,05 s): Zonen, Gegner und Waffen stehen fast still, der Spieler lenkt weiter
        zonen.update(dt); const z = zonen.aktiv; if (z === atlas) { tuerHaus.update(dt); tuerTueren.update(dt); } else if (z.update) z.update(dt, { kamera: persCam });
        const a = finde(); if ((a && a.text) !== (aktion && aktion.text)) hilfe(s.modus); aktion = a; hud.hinweis(a ? a.text : null);
        const bew = !!waffen.aktiv; if (bew !== spiel.warBew) { spiel.warBew = bew; hilfe(s.modus); }
        if (bew && s.modus === 'tp' && !spiel.tpFrei) { ich.gier = blick.gier + Math.PI; ich.zielGier = ich.gier; ich.wurzel.rotation.y = ich.gier; }       // Third Person mit Waffe: der Koerper folgt dem Blick
        puls = Math.max(0, puls - dt);
        waffen.update(dt, { modus: s.modus, feuer: s.feuer || puls > 0 || !!spiel.testFeuer, tempo: ich.tempo, gier: blick.gier, neig: blick.neig, phase: ich.koerper ? ich.koerper.phase : 0, sprungH: ich.sprungH, vy: ich.vy, kamera: persCam, frei: !zonen.wechselt && !s.gesperrt });
        zonen.flimmer(waffen.flimmer.staerke, waffen.flimmer.x, waffen.flimmer.y, s.zeit);
      } catch (err) { spiel.fehler = err; console.warn('Arsenal abgeschaltet nach Fehler:', err); hud.hinweis(null); }
    },
    render(dt) { zonen.render(dt); },
  };
  return spiel;
}
