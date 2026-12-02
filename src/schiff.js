// Der Atlas Frachter: ein eigenes Raumschiff fuer Atlas HQ (eigener Entwurf, bewusst kein Nachbau eines Filmschiffs).
// Flacher, tropfenfoermiger Rumpf aus grauen, verwitterten Platten mit roten Markierungen, Technikgraeben, Rueckgrat mit Lueftungsgittern,
// Glaskanzel mittig vorn, Gitterantenne, rundum ein Randgraben, am Heck ein tuerkisblau leuchtendes Triebwerksband.
// Steht auf der Dachterrasse, hebt ab, fliegt frei ueber und durch das Wolkenmeer, landet per Autopilot wieder.
// Alles in Three Koordinaten. Modellraum: Nase +z, oben +y, links +x. Die alte Messingfassung liegt in ../Sicherung/schiff_laternenfrachter_2026-11-21.js
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TUERKIS = new THREE.Color(0.4, 0.8, 1.0);

export class Schiff {
  constructor(scene, { umgebung, hoehe, ton, pad }) {
    this.scene = scene; this.hoehe = hoehe; this.ton = ton; this.pad = pad.clone();
    const lader = new THREE.TextureLoader();
    const tex = (n, r = 1) => { const t = lader.load('./assets/tex/' + n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(r, r); t.anisotropy = 8; return t; };
    const kratzer = tex('stahl.webp', 2); kratzer.colorSpace = THREE.NoColorSpace;
    this.mat = {
      messing: new THREE.MeshStandardMaterial({ color: '#d9a54e', metalness: 0.92, roughness: 0.34, roughnessMap: kratzer, envMap: umgebung, envMapIntensity: 1.25 }),
      kupfer: new THREE.MeshStandardMaterial({ color: '#c06a3e', metalness: 0.9, roughness: 0.42, roughnessMap: kratzer, envMap: umgebung, envMapIntensity: 1.1 }),
      dunkel: new THREE.MeshStandardMaterial({ color: '#25211e', metalness: 0.7, roughness: 0.5, envMap: umgebung, envMapIntensity: 0.6 }),
      zellige: new THREE.MeshStandardMaterial({ map: tex('zellige_b.webp', 1), metalness: 0.05, roughness: 0.28, envMap: umgebung, envMapIntensity: 0.9 }),
      glas: new THREE.MeshStandardMaterial({ color: '#a8dcff', metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.3, envMap: umgebung, envMapIntensity: 1.8, depthWrite: false }),
      leucht: new THREE.MeshBasicMaterial({ color: TUERKIS.clone().multiplyScalar(1.6) }),
      cockpit: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.9, 0.4) }),
      rot: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.2, 0.15) }), gruen: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 4, 0.5) }), weiss: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5) }),
    };
    this.S = 0.72;                                        // Massstab: passt zwischen Turm und Bruestung auf die Dachterrasse
    this.g = new THREE.Group(); this.g.name = 'schiff'; this.g.userData.nichtSpiegeln = true; this.modell = new THREE.Group(); this.g.add(this.modell);
    this.baueRumpf(); this.baueCockpit(); this.baueGondeln(); this.baueFluegel(); this.baueBeine(); this.baueEffekte();
    this.modell.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    scene.add(this.g);
    this.zustand = 'geparkt'; this.pos = this.pad.clone(); this.quat = new THREE.Quaternion(); this.vel = V(); this.dreh = V(); this.schub = 0; this.boost = 0; this.bein = 1; this.t = 0;
    this.kamPos = V(); this.kamZiel = V(); this.kamNeu = true; this.fov = 62;
    this.g.position.copy(this.pos); this.g.scale.setScalar(this.S);
  }

  // ---------------------------------------------------------------- Modell
  // Umriss von oben: hinten ein Halbkreis, nach vorn zu einem stumpfen Bug gezogen (Tropfenform). w = 0 zeigt zur Nase.
  umriss(w) { const c = Math.cos(w); return 2.6 * (1 + 0.42 * Math.pow(Math.max(c, 0), 2.6)) * (1 - 0.05 * Math.pow(Math.abs(Math.sin(w * 2)), 6)); }
  oben(k) { return 0.86 + 0.5 * Math.pow(Math.max(0, 1 - k * k), 0.7); }
  unten(k) { return 0.66 - 0.3 * Math.pow(Math.max(0, 1 - k * k), 0.7); }
  punkt(k, w, y) { const r = this.umriss(w) * k; return V(Math.sin(w) * r, y, this.ZC + Math.cos(w) * r); }
  aufRumpf(x, z) { const w = Math.atan2(x, z - this.ZC), k = Math.min(1, Math.hypot(x, z - this.ZC) / this.umriss(w)); return this.oben(k); }
  plattenTextur() {            // gemalte Rumpfplatten: Ringe und Sektoren in Grautoenen, einzelne rote und dunkle Platten, Fugen, Schlieren, Russ
    const W = 2048, cv = document.createElement('canvas'); cv.width = cv.height = W; const c = cv.getContext('2d'); let saat = 7; const rnd = () => { saat = (saat * 16807) % 2147483647; return saat / 2147483647; };
    const U = (x, z) => [(x / 7.4 + 0.5) * W, (1 - ((z - 0.4) / 7.4 + 0.5)) * W], m = W / 7.4;
    c.fillStyle = '#84847f'; c.fillRect(0, 0, W, W); const [cx, cy] = U(0, this.ZC);
    const ringe = [0, 0.45, 0.8, 1.2, 1.6, 2.0, 2.35, 2.7, 3.1, 3.5, 4.0];
    for (let i = 0; i < ringe.length - 1; i++) { const n = i === 0 ? 1 : Math.round(6 + i * 5 + rnd() * 4); let w = rnd() * 6.28;
      for (let j = 0; j < n; j++) { const dw = 6.2832 / n * (0.6 + rnd() * 0.8), r0 = ringe[i] * m, r1 = ringe[i + 1] * m; const t = rnd();
        const g = Math.round(104 + rnd() * 50); c.fillStyle = t < 0.055 ? `rgb(${96 + rnd() * 22 | 0},${40 + rnd() * 10 | 0},${34 + rnd() * 8 | 0})` : t < 0.15 ? `rgb(${78 + rnd() * 14 | 0},${80 + rnd() * 14 | 0},${84 + rnd() * 14 | 0})` : `rgb(${g},${g},${g - 6})`;
        c.beginPath(); c.arc(cx, cy, r1, w, w + dw); c.arc(cx, cy, r0, w + dw, w, true); c.closePath(); c.fill(); c.strokeStyle = 'rgba(28,28,30,0.85)'; c.lineWidth = 2.2; c.stroke();
        if (rnd() < 0.35) { c.strokeStyle = 'rgba(30,30,32,0.5)'; c.lineWidth = 1; const rm = (r0 + r1) / 2; c.beginPath(); c.arc(cx, cy, rm, w, w + dw); c.stroke(); }
        w += dw; } }
    for (let i = 0; i < 260; i++) { const w = rnd() * 6.28, r = (0.4 + rnd() * 3.4) * m, L = (0.15 + rnd() * 0.7) * m; const g = c.createLinearGradient(cx + Math.sin(w) * r, cy - Math.cos(w) * r, cx + Math.sin(w) * (r + L), cy - Math.cos(w) * (r + L));
      const dunkel = rnd() < 0.7; g.addColorStop(0, dunkel ? 'rgba(20,18,16,0.38)' : 'rgba(120,70,40,0.3)'); g.addColorStop(1, 'rgba(20,18,16,0)'); c.strokeStyle = g; c.lineWidth = 3 + rnd() * 16; c.beginPath(); c.moveTo(cx + Math.sin(w) * r, cy - Math.cos(w) * r); c.lineTo(cx + Math.sin(w) * (r + L), cy - Math.cos(w) * (r + L)); c.stroke(); }
    for (let i = 0; i < 9; i++) { const x = rnd() * W, y = rnd() * W, r = 30 + rnd() * 70; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(12,12,12,0.55)'); g.addColorStop(1, 'rgba(12,12,12,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
    const d = c.getImageData(0, 0, W, W); for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - 0.5) * 16; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } c.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  baueRumpf() {
    this.ZC = -0.5; const M = this.mat, tx = this.plattenTextur(); const bump = tx.clone(); bump.colorSpace = THREE.NoColorSpace;
    M.rumpf = new THREE.MeshStandardMaterial({ map: tx, bumpMap: bump, bumpScale: 1.4, metalness: 0.55, roughness: 0.62, envMap: M.dunkel.envMap, envMapIntensity: 0.75 });
    M.grau = new THREE.MeshStandardMaterial({ color: '#77787a', metalness: 0.6, roughness: 0.55, envMap: M.dunkel.envMap, envMapIntensity: 0.7 });
    M.hell = new THREE.MeshStandardMaterial({ color: '#a9a9a3', metalness: 0.5, roughness: 0.6, envMap: M.dunkel.envMap, envMapIntensity: 0.7 });
    M.rotLack = new THREE.MeshStandardMaterial({ color: '#5a1f1a', metalness: 0.4, roughness: 0.6, envMap: M.dunkel.envMap, envMapIntensity: 0.6 });
    const NK = 22, NA = 120; const uvVon = (p) => [p.x / 7.4 + 0.5, (p.z - 0.4) / 7.4 + 0.5];
    for (const seite of [1, -1]) {                      // Ober und Unterschale
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= NK; i++) for (let j = 0; j <= NA; j++) { const k = i / NK, w = j / NA * Math.PI * 2; const p = this.punkt(k, w, seite > 0 ? this.oben(k) : this.unten(k)); pos.push(p.x, p.y, p.z); uv.push(...uvVon(p)); }
      for (let i = 0; i < NK; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; if (seite > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); this.modell.add(new THREE.Mesh(g, M.rumpf));
    }
    // Randband: zurueckgesetzter dunkler Graben rund um das Schiff, hinten das leuchtende Triebwerksband
    const band = (w0, w1, mat, k, y0, y1, n = 80) => { const pos = [], idx = []; for (let j = 0; j <= n; j++) { const w = w0 + (w1 - w0) * j / n; const a = this.punkt(k, w, y0), b = this.punkt(k, w, y1); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      for (let j = 0; j < n; j++) { const q = j * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const me = new THREE.Mesh(g, mat); mat.side = THREE.DoubleSide; this.modell.add(me); return me; };
    const TW = 1.15;                                       // halber Winkel des Triebwerksbands am Heck
    band(-Math.PI + TW, Math.PI - TW, M.dunkel, 0.985, 0.66, 0.86, 140); band(Math.PI - TW, Math.PI + TW, M.leucht, 0.99, 0.69, 0.83, 60);
    for (const y of [0.66, 0.86]) { const pts = []; for (let j = 0; j <= 160; j++) pts.push(this.punkt(1.0, j / 160 * Math.PI * 2, y)); this.modell.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 240, 0.022, 5, true), M.grau)); }
    // Technik im Randgraben und Stege im Triebwerksband
    const kiste = new THREE.BoxGeometry(1, 1, 1); let saat = 3; const rnd = () => { saat = (saat * 16807) % 2147483647; return saat / 2147483647; };
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V(), e = new THREE.Euler();
    const rand = new THREE.InstancedMesh(kiste, M.grau, 330); let n = 0;
    for (let i = 0; i < 300; i++) { const w = -Math.PI + TW + rnd() * (2 * Math.PI - 2 * TW); const p = this.punkt(0.985, w, 0.68 + rnd() * 0.16); e.set(0, w, 0); q.setFromEuler(e); sc.set(0.04 + rnd() * 0.16, 0.02 + rnd() * 0.08, 0.03 + rnd() * 0.05); m4.compose(p, q, sc); rand.setMatrixAt(n++, m4); }
    for (let i = 0; i <= 26; i++) { const w = Math.PI - TW + 2 * TW * i / 26; const p = this.punkt(0.995, w, 0.76); e.set(0, w, 0); q.setFromEuler(e); sc.set(0.025, 0.17, 0.05); m4.compose(p, q, sc); rand.setMatrixAt(n++, m4); }
    rand.count = n; this.modell.add(rand);
    // Technikgraeben auf der Oberseite: vier Keile voller Kaesten, Leitungen und Klappen
    const graeben = [[0.75, 1.3], [-1.3, -0.75], [2.05, 2.55], [-2.55, -2.05]]; const tech = new THREE.InstancedMesh(kiste, M.grau, 900), tech2 = new THREE.InstancedMesh(kiste, M.hell, 500); let a1 = 0, a2 = 0;
    for (let i = 0; i < 1300; i++) { const gr = graeben[i % 4], w = gr[0] + rnd() * (gr[1] - gr[0]), k = 0.3 + rnd() * 0.66; const h = 0.02 + rnd() * rnd() * 0.11; const p = this.punkt(k, w, this.oben(k) + h / 2 - 0.01);
      e.set(0, w + (rnd() < 0.5 ? 0 : Math.PI / 2), 0); q.setFromEuler(e); sc.set(0.04 + rnd() * 0.2, h, 0.03 + rnd() * 0.1); m4.compose(p, q, sc);
      if (i % 3 === 0 && a2 < 500) tech2.setMatrixAt(a2++, m4); else if (a1 < 900) tech.setMatrixAt(a1++, m4); }
    tech.count = a1; tech2.count = a2; this.modell.add(tech, tech2);
    for (const gr of graeben) for (let i = 0; i < 4; i++) { const w = gr[0] + (i + 0.5) / 4 * (gr[1] - gr[0]); const pts = []; for (let j = 0; j <= 10; j++) { const k = 0.3 + 0.66 * j / 10; pts.push(this.punkt(k, w + Math.sin(j * 1.3 + i) * 0.03, this.oben(k) + 0.03)); }
      this.modell.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.016 + (i % 2) * 0.01, 6), i % 2 ? M.hell : M.grau)); }
    // Rueckgrat: erhabener Steg von der Kanzel bis zum Heck, links und rechts je drei Lueftungsgitter
    for (let i = 0; i < 9; i++) { const z0 = 0.3 - i * 0.32, y = this.aufRumpf(0, z0 - 0.15); const b = new THREE.Mesh(kiste, i % 3 === 1 ? M.hell : M.grau); b.scale.set(0.62 - (i % 2) * 0.08, 0.2, 0.3); b.position.set(0, y + 0.04, z0 - 0.15); this.modell.add(b);
      if (i % 2) { const r = new THREE.Mesh(kiste, M.rotLack); r.scale.set(0.2, 0.03, 0.22); r.position.set(0, y + 0.15, z0 - 0.15); this.modell.add(r); } }
    for (const sx of [1, -1]) for (let i = 0; i < 3; i++) { const x = sx * 0.78, z = -0.9 - i * 0.62, y = this.aufRumpf(x, z);
      const rahmen = new THREE.Mesh(kiste, M.hell); rahmen.scale.set(0.62, 0.07, 0.5); rahmen.position.set(x, y + 0.01, z); rahmen.rotation.z = -sx * 0.12; this.modell.add(rahmen);
      const loch = new THREE.Mesh(kiste, M.dunkel); loch.scale.set(0.52, 0.075, 0.4); loch.position.set(x, y + 0.012, z); loch.rotation.z = -sx * 0.12; this.modell.add(loch);
      for (let l = 0; l < 7; l++) { const la = new THREE.Mesh(kiste, M.grau); la.scale.set(0.5, 0.012, 0.03); la.position.set(x, y + 0.055, z - 0.17 + l * 0.057); la.rotation.set(0.5, 0, -sx * 0.12); this.modell.add(la); } }
    // Sensormast mit Gitterantenne (eckig), Positionslichter am Rand, Blitz auf dem Rueckgrat
    { const x = -1.55, z = -0.2, y = this.aufRumpf(x, z); const fuss = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.12, 12), M.grau); fuss.position.set(x, y + 0.05, z); this.modell.add(fuss);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.6, 8), M.hell); mast.position.set(x, y + 0.4, z); this.modell.add(mast);
      const ant = new THREE.Group(); ant.position.set(x, y + 0.72, z); ant.rotation.set(-0.35, 0.5, 0); this.modell.add(ant);
      for (let i = 0; i < 6; i++) { const st = new THREE.Mesh(kiste, M.hell); st.scale.set(0.8, 0.014, 0.014); st.position.y = -0.2 + i * 0.08; ant.add(st); }
      for (let i = 0; i < 9; i++) { const st = new THREE.Mesh(kiste, M.grau); st.scale.set(0.014, 0.44, 0.014); st.position.x = -0.4 + i * 0.1; ant.add(st); } }
    for (const sx of [1, -1]) { const p = this.punkt(1.0, sx * Math.PI / 2, 0.9); const l = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), sx > 0 ? M.rot : M.gruen); l.position.copy(p); this.modell.add(l); }
    this.blitz = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.weiss); this.blitz.position.set(0, this.aufRumpf(0, -2.5) + 0.28, -2.5); this.modell.add(this.blitz);
    // rote Kennstreifen am Bug
    for (const sx of [1, -1]) { const pos = [], idx = []; for (let j = 0; j <= 12; j++) { const k = 0.55 + 0.4 * j / 12; for (const dw of [0.34, 0.4]) { const p = this.punkt(k, sx * dw, this.oben(k) + 0.012); pos.push(p.x, p.y, p.z); } }
      for (let j = 0; j < 12; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const me = new THREE.Mesh(g, M.rotLack); M.rotLack.side = THREE.DoubleSide; this.modell.add(me); }
  }
  baueCockpit() {               // Kanzel mittig vorn auf dem Ruecken: langgestreckte Glashaube mit Spanten, innen warmes Licht
    const M = this.mat, z = 1.25, y = this.aufRumpf(0, z) - 0.06;
    const sockel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.14, 28), M.hell); sockel.scale.set(1, 1, 1.9); sockel.position.set(0, y + 0.05, z); this.modell.add(sockel);
    const haube = new THREE.Mesh(new THREE.SphereGeometry(0.46, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), M.glas); haube.scale.set(1, 0.78, 1.9); haube.position.set(0, y + 0.1, z); haube.renderOrder = 3; this.modell.add(haube);
    for (let i = -3; i <= 3; i++) { const t = i / 3.6, r = 0.465 * Math.sqrt(1 - t * t); const sp = new THREE.Mesh(new THREE.TorusGeometry(r, 0.014, 6, 28, Math.PI), M.grau); sp.scale.y = 0.78; sp.position.set(0, y + 0.1, z + t * 0.46 * 1.9); this.modell.add(sp); }
    const first = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.7), M.grau); first.position.set(0, y + 0.1 + 0.36, z); this.modell.add(first);
    const sitz = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.3), M.dunkel); sitz.position.set(0, y + 0.2, z - 0.1); this.modell.add(sitz);
    const brett = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.22), M.cockpit); brett.position.set(0, y + 0.2, z + 0.5); brett.rotation.x = -0.4; this.modell.add(brett);
  }
  baueGondeln() {               // keine Gondeln: zwei unsichtbare Traeger am Heck halten Flammen und Lichthoefe des Triebwerksbands
    this.duesen = []; for (const s of [1, -1]) { const g = new THREE.Group(); g.position.set(s * 1.05, 0.76, -1.25); this.modell.add(g); this.duesen.push({ g, s }); }
  }
  baueFluegel() { this.spitzen = [V(2.55, 0.8, -0.6), V(-2.55, 0.8, -0.6)]; }
  baueBeine() {
    this.beine = [];
    for (const [x, z] of [[0, 1.7], [1.2, -1.6], [-1.2, -1.6]]) {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.42, z); this.modell.add(pivot);
      const strebe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.62, 10), this.mat.dunkel); strebe.position.y = -0.31; pivot.add(strebe);
      const kolben = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 8), this.mat.hell); kolben.position.set(0, -0.25, 0.08); kolben.rotation.x = 0.25; pivot.add(kolben);
      const fuss = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.07, 20), this.mat.grau); fuss.position.y = -0.62; pivot.add(fuss);
      this.beine.push(pivot);
    }
  }
  baueEffekte() {
    // Flammen: offene Kegel mit additivem Shader, flackern und strecken sich mit dem Schub
    this.flammMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uZeit: { value: 0 }, uSchub: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uZeit, uSchub; varying vec2 vUv; varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){ float l = 1.0 - vUv.y; float flimmer = n(vec2(vUv.x * 8.0, vUv.y * 6.0 - uZeit * 22.0)) * 0.6 + n(vec2(vUv.x * 19.0, vUv.y * 13.0 - uZeit * 37.0)) * 0.4;
          float a = pow(vUv.y, 1.6) * (0.45 + 0.55 * flimmer) * (0.25 + uSchub);
          vec3 c = mix(vec3(0.2, 0.75, 1.0), vec3(0.75, 1.0, 0.95), pow(vUv.y, 3.0)); gl_FragColor = vec4(c * a * 1.1, a); }` });
    this.flammen = [];
    for (const d of this.duesen) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.02, 1, 24, 6, true), this.flammMat); f.geometry.translate(0, -0.5, 0); f.rotation.x = -Math.PI / 2; f.position.z = -1.72; d.g.add(f); this.flammen.push(f); }
    // Lichthof hinter jeder Duese
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'); const gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(120,255,235,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const halo = new THREE.CanvasTexture(cv); this.halos = [];
    for (const d of this.duesen) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: TUERKIS, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); sp.position.z = -1.9; sp.scale.setScalar(1.4); d.g.add(sp); this.halos.push(sp); }
    // Teilchenstrom aus den Duesen (Weltkoordinaten)
    this.NP = 700; const pg = new THREE.BufferGeometry(); this.pPos = new Float32Array(this.NP * 3); this.pAlt = new Float32Array(this.NP); this.pVel = new Float32Array(this.NP * 3); for (let i = 0; i < this.NP; i++) this.pAlt[i] = 9;
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3)); pg.setAttribute('alt', new THREE.BufferAttribute(this.pAlt, 1));
    this.pMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPix: { value: 1 } },
      vertexShader: `attribute float alt; varying float vA; uniform float uPix; void main(){ vA = clamp(1.0 - alt / 0.7, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPix * (40.0 * (0.4 + (1.0 - vA))) / max(-mv.z, 0.5); }`,
      fragmentShader: `varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = 1.0 - smoothstep(0.1, 0.5, length(d)); gl_FragColor = vec4(mix(vec3(0.3, 0.9, 1.0), vec3(1.0), vA * vA) * r * vA * 0.35, r * vA); }` });
    this.teilchen = new THREE.Points(pg, this.pMat); this.teilchen.frustumCulled = false; this.teilchen.userData.nichtSpiegeln = true; this.scene.add(this.teilchen); this.pNext = 0;
    // Kondensstreifen an den Flaechenspitzen
    this.NS = 70; this.streifen = [];
    for (let k = 0; k < 2; k++) { const geo = new THREE.BufferGeometry(); const p = new Float32Array(this.NS * 2 * 3), a = new Float32Array(this.NS * 2); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('a', new THREE.BufferAttribute(a, 1));
      const idx = []; for (let i = 0; i < this.NS - 1; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uStark: { value: 0 } }, vertexShader: `attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `uniform float uStark; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.95), vA * uStark * 0.45); }` }));
      m.frustumCulled = false; m.userData.nichtSpiegeln = true; this.scene.add(m); this.streifen.push({ m, pts: [], a }); }
  }

  // ---------------------------------------------------------------- Ablauf
  starte() { if (this.zustand !== 'geparkt') return; this.zustand = 'start'; this.t = 0; this.schub = 0; this.vel.set(0, 0, 0); this.kamNeu = true; this.tonAn(); }
  landen() { if (this.zustand === 'flug' || this.zustand === 'start') { this.zustand = 'anflug'; this.t = 0; } }
  get fliegt() { return this.zustand !== 'geparkt'; }
  vorne() { return V(0, 0, 1).applyQuaternion(this.quat); }

  update(dt, ein, zeit) {
    this.t += dt; const vor = this.vorne(), oben = V(0, 1, 0).applyQuaternion(this.quat);
    if (this.zustand === 'start') {                       // senkrecht hoch, Beine einziehen
      const k = Math.min(1, this.t / 2.6); this.pos.y = this.pad.y + 7 * (k * k * (3 - 2 * k)); this.bein = Math.max(0, 1 - this.t / 1.6); this.schub = 0.35 * k;
      if (k >= 1) { this.zustand = 'flug'; this.schub = 0.3; this.vel.copy(vor).multiplyScalar(4); }
    } else if (this.zustand === 'flug') this.fliegen(dt, ein, vor, oben);
    else if (this.zustand === 'anflug') this.anfliegen(dt, vor);
    else if (this.zustand === 'geparkt') { this.schub = 0; this.bein = 1; }
    this.g.position.copy(this.pos); this.g.quaternion.copy(this.quat);
    // Beine, Lichter, Effekte
    for (const b of this.beine) b.rotation.x = (1 - this.bein) * (b.position.z > 0 ? -1.45 : 1.45);
    this.blitz.visible = this.fliegt && (zeit % 1.2) < 0.08;
    const s = this.fliegt ? this.schub + this.boost * 0.8 : 0.0; this.flammMat.uniforms.uZeit.value = zeit; this.flammMat.uniforms.uSchub.value = s;
    for (const f of this.flammen) { f.scale.set(3.0, 0.15 + s * 1.5 + Math.sin(zeit * 40) * 0.04, 0.28); f.visible = this.fliegt; }
    for (const h of this.halos) { h.scale.setScalar((this.fliegt ? 0.55 + s * 0.8 : 0.4) * (1 + Math.sin(zeit * 31) * 0.04)); h.material.opacity = this.fliegt ? 0.28 + s * 0.2 : 0.12; }
    this.mat.leucht.color.copy(TUERKIS).multiplyScalar(this.fliegt ? 1.6 + s * 1.4 : 0.9);
    
    this.teilchenUpdate(dt, s); this.streifenUpdate(dt); this.tonUpdate(s);
  }
  fliegen(dt, ein, vor, oben) {
    const rechts = V(-1, 0, 0).applyQuaternion(this.quat);
    // Drehraten: Maus steuert Nicken und Gieren, Q und E rollen, ohne Rollen legt sich das Schiff von selbst in die Kurve
    const sx = ein.sx || 0, sy = ein.sy || 0;
    let nick = -sy * 0.9, gier = -sx * 0.85, roll = (ein.E ? 1.9 : 0) - (ein.Q ? 1.9 : 0);
    if (!ein.Q && !ein.E) { const ziel = -0.6 * sx; roll = -(ziel - rechts.y) * 2.6; }
    const k = 1 - Math.exp(-dt * 5); this.dreh.x += (nick - this.dreh.x) * k; this.dreh.y += (gier - this.dreh.y) * k; this.dreh.z += (roll - this.dreh.z) * k;
    const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.dreh.x * dt, this.dreh.y * dt, this.dreh.z * dt, 'YXZ')); this.quat.multiply(dq).normalize();
    // Schub: W mehr, S weniger (bis leicht rueckwaerts), Shift Nachbrenner, Leertaste steigt, C sinkt
    this.schub = THREE.MathUtils.clamp(this.schub + ((ein.W && !ein.S ? 0.55 : 0) - (ein.S ? 0.75 : 0)) * dt, 0.08, 1);
    this.boost += ((ein.shift ? 1 : 0) - this.boost) * (1 - Math.exp(-dt * 3));
    const tempo = this.schub * 62 * (1 + this.boost * 1.4); const ziel = V().copy(this.vorne()).multiplyScalar(tempo).addScaledVector(V(0, 1, 0), (ein.hoch || 0) * 14);
    this.vel.lerp(ziel, 1 - Math.exp(-dt * 1.5));
    this.pos.addScaledVector(this.vel, dt); this.stoss();
  }
  anfliegen(dt, vor) {                                   // Autopilot: ueber den Landeplatz, ausrichten, senkrecht absetzen
    const ueber = this.pad.clone().add(V(0, 12, 0)); const d = ueber.clone().sub(this.pos); const L = d.length();
    if (this.t < 999 && L > 1.2 && !this.absetzen) {
      const v = Math.min(45, Math.max(5, L * 0.7)); this.vel.lerp(d.normalize().multiplyScalar(v), 1 - Math.exp(-dt * 1.8)); this.pos.addScaledVector(this.vel, dt); this.stoss();
      const flach = this.vel.clone().setY(0); if (flach.lengthSq() > 1) { const zq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), flach.clone().negate(), V(0, 1, 0))); this.quat.slerp(zq, 1 - Math.exp(-dt * 2)); }
      this.schub = Math.min(0.6, v / 60);
    } else {
      this.absetzen = true; this.quat.slerp(new THREE.Quaternion(), 1 - Math.exp(-dt * 2.5)); this.vel.set(0, 0, 0); this.pos.x += (this.pad.x - this.pos.x) * (1 - Math.exp(-dt * 3)); this.pos.z += (this.pad.z - this.pos.z) * (1 - Math.exp(-dt * 3));
      this.pos.y = Math.max(this.pad.y, this.pos.y - dt * (2 + (this.pos.y - this.pad.y) * 0.45)); this.schub = 0.25; this.bein = Math.min(1, Math.max(this.bein, 1 - (this.pos.y - this.pad.y) / 5));
      if (this.pos.y - this.pad.y < 0.01 && this.quat.angleTo(new THREE.Quaternion()) < 0.02) { this.pos.copy(this.pad); this.quat.identity(); this.zustand = 'geparkt'; this.absetzen = false; this.bein = 1; this.tonAus(); if (this.gelandet) this.gelandet(); }
    }
  }
  stoss() {                                              // Gelaende, Haus, Turm und Weltgrenzen
    const h = this.hoehe(this.pos.x, this.pos.z); if (this.pos.y < h + 2.2) { this.pos.y = h + 2.2; if (this.vel.y < 0) this.vel.y = 0; }
    const boxen = [[-0.6, -1, -41.3, 41.3, 21.3, 0.6], [-0.6, -1, -41.3, 8.4, 30.6, -31.6]];
    for (const [x0, y0, z0, x1, y1, z1] of boxen) {
      const p = this.pos; if (p.x > x0 - 1.2 && p.x < x1 + 1.2 && p.y > y0 && p.y < y1 + 1.0 && p.z > z0 - 1.2 && p.z < z1 + 1.2) {
        const d = [[p.x - (x0 - 1.2), 'x', -1], [(x1 + 1.2) - p.x, 'x', 1], [(y1 + 1.0) - p.y, 'y', 1], [p.z - (z0 - 1.2), 'z', -1], [(z1 + 1.2) - p.z, 'z', 1]].sort((a, b) => a[0] - b[0])[0];
        p[d[1]] += d[0] * d[2]; if (Math.sign(this.vel[d[1]]) !== d[2]) this.vel[d[1]] = 0;
      }
    }
    const r = Math.hypot(this.pos.x - 20, this.pos.z + 20); if (r > 950) { const f = 950 / r; this.pos.x = 20 + (this.pos.x - 20) * f; this.pos.z = -20 + (this.pos.z + 20) * f; }
    if (this.pos.y > 320) { this.pos.y = 320; if (this.vel.y > 0) this.vel.y = 0; }
  }
  kamera(cam, dt) {
    const vor = this.vorne(), oben = V(0, 1, 0).applyQuaternion(this.quat); const speed = this.vel.length();
    const ab = 12 + speed * 0.05; let ziel = this.pos.clone().addScaledVector(vor, -ab).addScaledVector(oben, 3.4).add(V(0, 1.2, 0));
    let blick = this.pos.clone().addScaledVector(vor, 8).addScaledVector(oben, 1.0);
    const nahDach = this.pos.distanceTo(this.pad) < 26;                      // am Haus: von vorne oben zusehen, sonst steckt die Kamera in Turm und Rueckwand
    if (this.zustand === 'start' || this.absetzen || (this.zustand === 'anflug' && nahDach) || (this.zustand === 'flug' && this.t < 1.5 && nahDach)) { ziel = this.pos.clone().add(V(5.5, 4.5, 10.5)); blick = this.pos.clone().add(V(0, 0.4, 0)); }
    if (this.kamNeu) { this.kamPos.copy(ziel); this.kamZiel.copy(blick); this.kamNeu = false; }
    this.kamPos.lerp(ziel, 1 - Math.exp(-dt * 4.5)); this.kamZiel.lerp(blick, 1 - Math.exp(-dt * 8));
    const h = this.hoehe(this.kamPos.x, this.kamPos.z); if (this.kamPos.y < h + 1.2) this.kamPos.y = h + 1.2;
    cam.position.copy(this.kamPos); if (this.boost > 0.3) cam.position.add(V((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.06, 0).multiplyScalar(this.boost));
    cam.up.set(0, 1, 0).lerp(oben, 0.35).normalize(); cam.lookAt(this.kamZiel);
    const fov = THREE.MathUtils.clamp(62 + speed * 0.13, 62, 84); this.fov += (fov - this.fov) * (1 - Math.exp(-dt * 3)); if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
  teilchenUpdate(dt, s) {
    const n = this.fliegt ? Math.floor(260 * dt * (0.4 + s * 2)) : 0, vor = this.vorne(); const m = new THREE.Matrix4().compose(this.pos, this.quat, V(this.S, this.S, this.S));
    for (let i = 0; i < n; i++) { const d = this.duesen[i % 2]; const p = V(d.s * 1.05 + (Math.random() - 0.5) * 1.8, 0.76 + (Math.random() - 0.5) * 0.12, -3.0).applyMatrix4(m); const j = this.pNext; this.pNext = (this.pNext + 1) % this.NP;
      this.pPos.set([p.x, p.y, p.z], j * 3); this.pAlt[j] = 0; const v = vor.clone().multiplyScalar(-(8 + s * 26)).add(this.vel.clone().multiplyScalar(0.85)).add(V((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)); this.pVel.set([v.x, v.y, v.z], j * 3); }
    for (let i = 0; i < this.NP; i++) { if (this.pAlt[i] > 1) continue; this.pAlt[i] += dt; for (let k = 0; k < 3; k++) { this.pPos[i * 3 + k] += this.pVel[i * 3 + k] * dt; this.pVel[i * 3 + k] *= 1 - dt * 1.5; } }
    this.teilchen.geometry.attributes.position.needsUpdate = true; this.teilchen.geometry.attributes.alt.needsUpdate = true;
  }
  streifenUpdate(dt) {
    const speed = this.vel.length(), stark = THREE.MathUtils.clamp((speed - 30) / 50, 0, 1) * (this.fliegt ? 1 : 0); const m = new THREE.Matrix4().compose(this.pos, this.quat, V(this.S, this.S, this.S)); const oben = V(0, 1, 0).applyQuaternion(this.quat);
    this.streifen.forEach((st, k) => { st.m.material.uniforms.uStark.value += (stark - st.m.material.uniforms.uStark.value) * Math.min(1, dt * 3);
      st.pts.unshift(this.spitzen[k].clone().applyMatrix4(m)); if (st.pts.length > this.NS) st.pts.pop();
      const P = st.m.geometry.attributes.position.array, A = st.m.geometry.attributes.a.array;
      for (let i = 0; i < this.NS; i++) { const p = st.pts[Math.min(i, st.pts.length - 1)]; const w = 0.05 + i * 0.012; P.set([p.x - oben.x * w, p.y - oben.y * w, p.z - oben.z * w, p.x + oben.x * w, p.y + oben.y * w, p.z + oben.z * w], i * 6); A[i * 2] = A[i * 2 + 1] = i < st.pts.length ? (1 - i / this.NS) : 0; }
      st.m.geometry.attributes.position.needsUpdate = true; st.m.geometry.attributes.a.needsUpdate = true; });
  }
  // Triebwerkston: tiefes Brummen plus gefiltertes Rauschen, folgt dem Schub
  tonAn() {
    const ctx = this.ton && this.ton.ctx; if (!ctx || this.klang) return; const aus = ctx.createGain(); aus.gain.value = 0; aus.connect(this.ton.aus || ctx.destination);
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 48; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; o.connect(lp); lp.connect(aus); o.start();
    const len = ctx.sampleRate * 2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const r = ctx.createBufferSource(); r.buffer = b; r.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.7; const rg = ctx.createGain(); rg.gain.value = 0.5; r.connect(bp); bp.connect(rg); rg.connect(aus); r.start();
    this.klang = { aus, o, lp, bp, r };
  }
  tonUpdate(s) { if (!this.klang) return; const c = this.ton.ctx.currentTime; this.klang.aus.gain.setTargetAtTime(this.fliegt ? 0.05 + s * 0.12 : 0, c, 0.2); this.klang.o.frequency.setTargetAtTime(42 + s * 40, c, 0.3); this.klang.bp.frequency.setTargetAtTime(350 + s * 1400, c, 0.3); this.klang.lp.frequency.setTargetAtTime(180 + s * 500, c, 0.3); }
  tonAus() { if (!this.klang) return; const k = this.klang; this.klang = null; const c = this.ton.ctx.currentTime; k.aus.gain.setTargetAtTime(0, c, 0.3); setTimeout(() => { try { k.o.stop(); k.r.stop(); k.aus.disconnect(); } catch (e) { } }, 1500); }
}
