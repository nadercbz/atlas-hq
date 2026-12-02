// Türenraum und Kundenraum (02.12.2026, Naders Wunsch). Tür im Erdgeschoss (TUER_TUEREN) führt in einen kleinen Raum mit einer Tür
// je Kategorie der neuen Ordnung. Die Tür KUNDEN führt in eine Galerie mit einer Tür je Kunde. Die Räume der einzelnen Kunden
// und die übrigen Kategorien gibt es noch nicht: diese Türen sind verschlossen (die Klinke klappert, Hinweis "kommt bald").
// Zwei Zonen nach dem Vertrag in src/zonen.js: 'tueren' (Blender x ab 3000) und 'kunden' (x ab 4000). Alles im Browser gebaut, nichts gebacken.
// Daten: daten/tueren.js aus tools/tueren_daten.py (Kategorien und Kundennamen mit Anzahl, keine Pfade).
import * as THREE from 'three';
import { KastenNav, Tuer } from './zonen.js';
import { KATEGORIEN, KUNDEN } from '../daten/tueren.js';

// Tür im Haus: Erdgeschoss, Rückwand x = 40, Feld zwischen den Pilastern bei y 30,2 und 35,8 (per Strahl gemessen am 02.12.2026).
// Darüber auf Ebene 1 liegt die Tür zum Arsenal (y 38,04).
export const TUER_TUEREN = { ort: [39.99, 32.95, 0], normal: [-1, 0] };

const H = 4.2;       // Raumhöhe

function tafel(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const SCHRIFT = '-apple-system, "Helvetica Neue", Arial, sans-serif';

// Messingtafel neben einer Tür: Name, Anzahl der Projekte, Zustand
function schildchen(titel, zeile, offen, farbe) {
  return tafel(512, 256, (x, w, h) => {
    const v = x.createLinearGradient(0, 0, w, h); v.addColorStop(0, '#2a2622'); v.addColorStop(1, '#17151a'); x.fillStyle = v; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#b8935a'; x.lineWidth = 6; x.strokeRect(10, 10, w - 20, h - 20); x.strokeStyle = 'rgba(184,147,90,.35)'; x.lineWidth = 2; x.strokeRect(22, 22, w - 44, h - 44);
    x.textAlign = 'center'; x.textBaseline = 'middle'; let gr = 54; x.font = '600 ' + gr + 'px ' + SCHRIFT; while (((x.measureText(titel) || {}).width || 0) > w - 70 && gr > 26) { gr -= 2; x.font = '600 ' + gr + 'px ' + SCHRIFT; }
    x.fillStyle = '#f3e6cf'; x.fillText(titel, w / 2, 92); x.font = '500 30px ' + SCHRIFT; x.fillStyle = '#cdb68e'; x.fillText(zeile, w / 2, 152);
    x.font = '600 24px ' + SCHRIFT; x.fillStyle = offen ? farbe : '#8f857a'; x.fillText(offen ? 'OFFEN' : 'RAUM KOMMT BALD', w / 2, 200);
  });
}

// Grundraum: Boden, Wände, Decke, Licht, Kollision, Strahl. Maße in Blender (x0..x1, y0..y1), Boden z = 0.
function baueRaum({ B, umgebung, X, breite, laenge, lampen }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#1a1512');
  const lader = new THREE.TextureLoader(), tex = (n, rx, ry) => { const t = lader.load('./assets/tex/' + n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
  const std = (o) => new THREE.MeshStandardMaterial({ envMap: umgebung, envMapIntensity: 0.35, ...o });
  const x0 = X, x1 = X + breite, y0 = 0, y1 = laenge, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(breite, laenge), std({ map: tex('kalkstein.webp', breite / 2.2, laenge / 2.2), roughness: 0.42, color: '#d8c4ad' }));
  boden.rotation.x = -Math.PI / 2; boden.position.copy(B(mx, my, 0)); scene.add(boden);
  const decke = new THREE.Mesh(new THREE.PlaneGeometry(breite, laenge), std({ map: tex('decke.webp', breite / 3, laenge / 3), roughness: 0.8, color: '#a08068' }));
  decke.rotation.x = Math.PI / 2; decke.position.copy(B(mx, my, H)); scene.add(decke);
  const putz = std({ map: tex('putz_sand.webp', 1, 1), roughness: 0.9, color: '#e9d9c3' }), sockel = std({ map: tex('zellige_b.webp', 1, 1), roughness: 0.25, color: '#ffffff', envMapIntensity: 0.8 });
  const holz = std({ map: tex('nussbaum.webp', 2, 1), roughness: 0.5, color: '#8a6a52' }), messing = std({ color: '#b8935a', metalness: 1, roughness: 0.3, envMapIntensity: 1 });
  const waende = [];
  // Wand von a nach b (Blender, waagerecht), Gesicht zeigt in den Raum
  const wand = (ax, ay, bx, by) => {
    const L = Math.hypot(bx - ax, by - ay), mitte = B((ax + bx) / 2, (ay + by) / 2, 0), dreh = Math.atan2(by - ay, bx - ax);
    const g = new THREE.Group(); g.position.copy(mitte); g.rotation.y = dreh; scene.add(g);
    const p = putz.clone(); p.map = putz.map.clone(); p.map.repeat.set(L / 2.5, H / 2.5); p.map.needsUpdate = true;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(L, H), p); w.position.y = H / 2; w.rotation.y = Math.PI; g.add(w); waende.push(w);       // Plane schaut in -z der Gruppe = in den Raum
    const s = sockel.clone(); s.map = sockel.map.clone(); s.map.repeat.set(L / 0.9, 1); s.map.needsUpdate = true;
    const so = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.9), s); so.position.set(0, 0.45, -0.006); so.rotation.y = Math.PI; g.add(so);
    const leiste = new THREE.Mesh(new THREE.BoxGeometry(L, 0.05, 0.03), messing); leiste.position.set(0, 0.92, -0.015); g.add(leiste);
    const gesims = new THREE.Mesh(new THREE.BoxGeometry(L, 0.18, 0.12), holz); gesims.position.set(0, H - 0.09, -0.06); g.add(gesims);
  };
  wand(x0, y0, x1, y0); wand(x1, y0, x1, y1); wand(x1, y1, x0, y1); wand(x0, y1, x0, y0);
  // Licht: warmes Grundlicht, Laternen an der Decke als Punktlichter ohne Schatten
  scene.add(new THREE.HemisphereLight('#fff1dc', '#5a4232', 1.0));
  const sonne = new THREE.DirectionalLight('#ffe2bf', 0.6); sonne.position.copy(B(mx - 3, my - 4, 8)); sonne.target.position.copy(B(mx, my, 0)); scene.add(sonne, sonne.target);
  const lampeTex = lader.load('./assets/tex/lampe.webp'); lampeTex.colorSpace = THREE.SRGBColorSpace;
  const glas = new THREE.MeshStandardMaterial({ map: lampeTex, emissiveMap: lampeTex, emissive: new THREE.Color('#ffb46a'), emissiveIntensity: 2.4, color: '#ffffff', roughness: 0.5, side: THREE.DoubleSide });
  const kette = new THREE.MeshStandardMaterial({ color: '#3a2f25', metalness: 0.8, roughness: 0.4 });
  for (const [lx, ly] of lampen) {
    const l = new THREE.PointLight('#ffc68a', 9, 9, 1.6); l.position.copy(B(lx, ly, H - 1.15)); scene.add(l);
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.75, 6), kette); k.position.copy(B(lx, ly, H - 0.38)); scene.add(k);
    const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.03 + Math.sin(t * Math.PI) * 0.17, -t * 0.55)); }
    const lat = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), glas); lat.position.copy(B(lx, ly, H - 0.75)); scene.add(lat);
    const kap = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 12), messing); kap.position.copy(B(lx, ly, H - 0.72)); scene.add(kap);
  }
  const nav = new KastenNav({ x0, y0, x1, y1, z: 0, id: 'raum' });
  // Schuesse (Waffen aus dem Arsenal duerfen mit): Austritt aus dem Raumquader. o, d in Three Koordinaten.
  const lo = B(x0, y1, 0), hi = B(x1, y0, H), farbe = new THREE.Color('#d9c3a5');
  const strahl = (o, d, max) => {
    let t = Infinity, n = null; const ax = ['x', 'y', 'z'], min = [lo.x, lo.y, lo.z], mxv = [hi.x, hi.y, hi.z];
    for (let i = 0; i < 3; i++) { const a = ax[i], v = d[a]; if (Math.abs(v) < 1e-6) continue; const ziel = v > 0 ? mxv[i] : min[i], tt = (ziel - o[a]) / v; if (tt > 0 && tt < t) { t = tt; n = new THREE.Vector3(); n[a] = v > 0 ? -1 : 1; } }
    return t <= max && n ? { t, n, mat: 'putz', farbe } : null;
  };
  return { scene, nav, waende, strahl, messing, holz, std, tex };
}

// Tür mit Messingtafel daneben
function tuerMitSchild(raum, B, umgebung, ton, { ort, normal, text, farbe, titel, zeile, offen }) {
  const t = new Tuer(raum.scene, B, { ort, normal, text, farbe, ton, umgebung }); t.offen = offen; t.titel = titel;
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), new THREE.MeshStandardMaterial({ map: schildchen(titel, zeile, offen, farbe), roughness: 0.45, metalness: 0.2, emissive: '#ffffff', emissiveMap: null, emissiveIntensity: 0 }));
  s.material.emissiveMap = s.material.map; s.material.emissiveIntensity = 0.35; s.position.set(0.98, 1.45, 0.02); t.gruppe.add(s);
  return t;
}

const anzahl = (n) => n === 1 ? '1 Projekt' : n + ' Projekte';

// Türenraum: 9 x 8 m, zurück ins Haus im Süden, je drei Kategorie Türen an West, Nord und Ost. KUNDEN in der Mitte gegenüber dem Eingang.
export function baueTuerenraum({ B, umgebung, ton }) {
  const X = 3000, BR = 9, LA = 8, raum = baueRaum({ B, umgebung, X, breite: BR, laenge: LA, lampen: [[X + 2.6, 3.0], [X + 6.4, 3.0], [X + 4.5, 5.6]] });
  const zurueck = new Tuer(raum.scene, B, { ort: [X + BR / 2, 0.005, 0], normal: [0, 1], text: 'ATLAS HQ', farbe: '#ffc08a', ton, umgebung });
  const plaetze = [
    ...[2.4, 4.5, 6.6].map(x => ({ ort: [X + x, LA - 0.005, 0], normal: [0, -1] })),      // Nord, Mitte = KUNDEN
    ...[6.0, 3.6].map(y => ({ ort: [X + 0.005, y, 0], normal: [1, 0] })), { ort: [X + 0.005, 1.6, 0], normal: [1, 0] },
    ...[6.0, 3.6].map(y => ({ ort: [X + BR - 0.005, y, 0], normal: [-1, 0] })), { ort: [X + BR - 0.005, 1.6, 0], normal: [-1, 0] }];
  const reihe = [1, 0, 2, 3, 4, 5, 6, 7, 8];       // KATEGORIEN[0] (Kunden) an Platz 1 (Nord Mitte)
  const tueren = KATEGORIEN.map((k, i) => { const p = plaetze[reihe[i]]; const t = tuerMitSchild(raum, B, umgebung, ton, { ...p, text: k.schild, farbe: k.farbe, titel: k.id, zeile: anzahl(k.anzahl), offen: k.offen }); t.kat = k.id; return t; });
  // Mitte: Läufer und ein Messingschild am Boden
  const lauf = new THREE.Mesh(new THREE.PlaneGeometry(2.0, LA - 1.6), raum.std({ map: raum.tex('teppich_rot.webp', 1, 2.5), roughness: 0.95 })); lauf.rotation.x = -Math.PI / 2; lauf.position.copy(B(X + BR / 2, LA / 2, 0.004)); raum.scene.add(lauf);
  const zone = {
    name: 'tueren', titel: 'Türenraum', scene: raum.scene, nav: raum.nav, sperre: raum.waende, boden: 'fliese', belichtung: 1.0, bloom: [0.18, 0.5, 1.6],
    strahl: raum.strahl, ziele: [], tuerZurueck: zurueck, tueren, start: () => zurueck.ankunft(1.6),
    tuer(id) { return tueren.find(t => t.kat === id); },
    update(dt) { zurueck.update(dt); for (const t of tueren) t.update(dt); },
    betreten() { zurueck.schliesse(); for (const t of tueren) t.schliesse(); },
  };
  return zone;
}

// Kundenraum: Galerie 8 m breit. Größter Kunde an der Stirnwand im Norden, die übrigen abwechselnd links und rechts, vorne die mit den meisten Projekten.
export function baueKundenraum({ B, umgebung, ton }) {
  const X = 4000, BR = 8, rest = KUNDEN.slice(1), proSeite = Math.ceil(rest.length / 2), AB = 2.15, LA = 1.6 + proSeite * AB + 1.4;
  const lampen = []; for (let y = 3; y < LA - 1; y += 4.3) lampen.push([X + BR / 2, y]);
  const raum = baueRaum({ B, umgebung, X, breite: BR, laenge: LA, lampen });
  const zurueck = new Tuer(raum.scene, B, { ort: [X + BR / 2, 0.005, 0], normal: [0, 1], text: 'TÜREN', farbe: '#ffc08a', ton, umgebung });
  const tueren = [];
  const setze = (k, p) => { const t = tuerMitSchild(raum, B, umgebung, ton, { ...p, text: k.name.toUpperCase(), farbe: '#ffc08a', titel: k.name, zeile: anzahl(k.anzahl), offen: false }); t.kunde = k.name; tueren.push(t); };
  if (KUNDEN[0]) setze(KUNDEN[0], { ort: [X + BR / 2, LA - 0.005, 0], normal: [0, -1] });
  rest.forEach((k, i) => { const y = 2.2 + Math.floor(i / 2) * AB; setze(k, i % 2 === 0 ? { ort: [X + 0.005, y, 0], normal: [1, 0] } : { ort: [X + BR - 0.005, y, 0], normal: [-1, 0] }); });
  const lauf = new THREE.Mesh(new THREE.PlaneGeometry(2.2, LA - 2.0), raum.std({ map: raum.tex('teppich_gruen.webp', 1, (LA - 2) / 3), roughness: 0.95 })); lauf.rotation.x = -Math.PI / 2; lauf.position.copy(B(X + BR / 2, LA / 2, 0.004)); raum.scene.add(lauf);
  return {
    name: 'kunden', titel: 'Kunden', scene: raum.scene, nav: raum.nav, sperre: raum.waende, boden: 'fliese', belichtung: 1.0, bloom: [0.18, 0.5, 1.6],
    strahl: raum.strahl, ziele: [], tuerZurueck: zurueck, tueren, laenge: LA, start: () => zurueck.ankunft(1.6),
    update(dt) { zurueck.update(dt); for (const t of tueren) t.update(dt); },
    betreten() { zurueck.schliesse(); for (const t of tueren) t.schliesse(); },
  };
}
