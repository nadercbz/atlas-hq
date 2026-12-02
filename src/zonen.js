// Zonen: mehrere Welten nebeneinander (PLAN_ARSENAL.md). atlas ist das Haus, arsenal die weisse Halle, wueste die Wuestenwelt.
// Jede Zone hat eine eigene THREE.Scene, eigenes Licht, eigene Kollision. Das Haus behaelt seine Nachbearbeitung (Wolken, Lichtstrahlen, Tiefe),
// alle anderen Zonen laufen ueber die schlanke Kette hier: Bild, etwas Bloom, Ausgabe, Kantenglaettung.
// Gewechselt wird mit einer kurzen Blende ins Weiss. Spieler, Kamera und Eingabe bleiben dieselben, sie ziehen nur in die andere Szene um.
//
// Vertrag einer Zone (einfaches Objekt):
//   name, titel            Kennung und Anzeige oben links
//   scene                  THREE.Scene
//   nav                    Kollision mit bewege(p, dx, dy), hoehe(x, y, z), flaecheBei(p) wie src/nav.js (Blender Koordinaten). null = Wegenetz des Hauses
//   sperre                 Netze, an denen die Third Person Kamera stoppt
//   boden                  Art fuer den Schritt Ton (fliese, holz, metall, teppich)
//   belichtung, bloom      Werte fuer die schlanke Nachbearbeitung: Zahl, [Staerke, Radius, Schwelle]
//   tonung                 optional: eigenes Tone Mapping der Zone (THREE Konstante), sonst das des Hauses
//   strahl(o, d, max)      Treffer fuer Waffen in Three Koordinaten: { t, n, ziel? } oder null. ziel hat treffer(info)
//   ziele                  Liste fuer Flaechenwaffen: { ort: Vector3, radius, treffer(info) }
//   update(dt, s)          jedes Bild, solange die Zone aktiv ist
//   betreten(von), verlassen(nach)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// Kollision aus Rechtecken: eine ebene Flaeche, darin gesperrte Kaesten. Gleiche Schnittstelle wie Nav, Blender Koordinaten.
export class KastenNav {
  constructor({ x0, y0, x1, y1, z = 0, sperren = [], id = 'boden', rand = 0.34 }) { Object.assign(this, { x0, y0, x1, y1, z, sperren, id, rand }); }
  frei(x, y) {
    const r = this.rand; if (x < this.x0 + r || x > this.x1 - r || y < this.y0 + r || y > this.y1 - r) return false;
    for (const s of this.sperren) if (x > s[0] - r && x < s[2] + r && y > s[1] - r && y < s[3] + r) return false; return true;
  }
  hoehe(x, y) { return this.frei(x, y) ? this.z : null; }
  flaecheBei(p) { return this.frei(p.x, p.y) ? this.id : null; }
  bewege(p, dx, dy) { for (const [a, b] of [[dx, dy], [dx, 0], [0, dy]]) { if (!a && !b) continue; if (this.frei(p.x + a, p.y + b)) return new THREE.Vector3(p.x + a, p.y + b, this.z); } return p.clone(); }
  weg() { return null; }
}

function schildTextur(text, farbe) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#0c0d0f'; x.fillRect(0, 0, 512, 128); x.textAlign = 'center'; x.textBaseline = 'middle';
  // lange Namen (Kundentueren) werden kleiner gesetzt und enger gesperrt, bis sie ins Schild passen
  let gr = 62, sp = 14; const setze = () => { x.font = '600 ' + gr + 'px -apple-system, "Helvetica Neue", Arial, sans-serif'; try { x.letterSpacing = sp + 'px'; } catch (e) { } };
  setze(); while (((x.measureText(text) || {}).width || 0) > 470 && gr > 24) { gr -= 2; sp = Math.max(3, Math.round(gr * 0.2)); setze(); }
  x.shadowColor = farbe; x.shadowBlur = 22; x.fillStyle = farbe; x.fillText(text, 256 + sp / 2, 68); x.shadowBlur = 0; x.fillStyle = '#ffffff'; x.globalAlpha = 0.85; x.fillText(text, 256 + sp / 2, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Tuer als Portal: Rahmen, Blatt am Band, Klinke, leuchtendes Schild. Steht vor der Wand, ohne Loch: hinter dem Blatt liegt eine helle Flaeche,
// beim Oeffnen faellt weisses Licht heraus, dann blendet die Zone um.
// ort: Blender [x, y, z] am Boden in der Tuermitte. normal: Blender [nx, ny], zeigt in den Raum.
export class Tuer {
  constructor(scene, B, { ort, normal, text = '', farbe = '#bfe9ff', ton = null, umgebung = null, hell = false, breite = 1.12, hoehe = 2.22 }) {
    this.ort = new THREE.Vector3(...ort); this.normal = new THREE.Vector2(...normal).normalize(); this.ton = ton; this.winkel = 0; this.ziel = 0; this.fertig = null; this.gemeldet = true; this.farbe = farbe;
    const g = this.gruppe = new THREE.Group(); g.position.copy(B(...ort)); g.rotation.y = Math.atan2(this.normal.x, -this.normal.y); g.userData.nichtSpiegeln = true;
    const W = breite, H = hoehe, std = (c, r, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMap: umgebung, envMapIntensity: 0.7 });
    const rahmen = std(hell ? '#d9dcdf' : '#26272b', 0.45, hell ? 0.1 : 0.7), blatt = std(hell ? '#f3f4f5' : '#ecebe6', 0.38), griff = std('#c9ccd1', 0.22, 1);
    const kasten = (w, h, t, x, y, z, m, eltern = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), m); o.position.set(x, y, z); eltern.add(o); return o; };
    const R = 0.085;       // Rahmen: zwei Pfosten, Sturz, Schwelle
    kasten(R, H + R, 0.13, -W / 2 - R / 2, (H + R) / 2, 0.065, rahmen); kasten(R, H + R, 0.13, W / 2 + R / 2, (H + R) / 2, 0.065, rahmen); kasten(W + 2 * R, R, 0.13, 0, H + R / 2, 0.065, rahmen); kasten(W + 2 * R, 0.018, 0.2, 0, 0.009, 0.1, griff);
    // helle Flaeche hinter dem Blatt und Lichtkeil auf dem Boden
    this.licht = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0x000000 })); this.licht.position.set(0, H / 2, 0.012); g.add(this.licht);
    const c = document.createElement('canvas'); c.width = c.height = 128; { const x = c.getContext('2d'), v = x.createLinearGradient(0, 0, 0, 128); v.addColorStop(0, 'rgba(255,255,255,.9)'); v.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = v; x.fillRect(0, 0, 128, 128); }
    this.keil = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.5, 3.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); this.keil.rotation.x = -Math.PI / 2; this.keil.position.set(0, 0.03, 1.72); this.keil.renderOrder = 3; g.add(this.keil);
    // Blatt am Band links, schwingt in den Raum
    this.band = new THREE.Group(); this.band.position.set(-W / 2, 0, 0.075); g.add(this.band);
    kasten(W - 0.012, H - 0.012, 0.044, W / 2, H / 2, 0, blatt, this.band); kasten(W - 0.3, 0.012, 0.05, W / 2, H * 0.62, 0, rahmen, this.band);
    for (const z of [0.04, -0.04]) { const ro = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 20), griff); ro.rotation.x = Math.PI / 2; ro.position.set(W - 0.1, 1.04, z * 0.7); this.band.add(ro);
      const kl = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.11, 4, 10), griff); kl.rotation.z = Math.PI / 2; kl.position.set(W - 0.165, 1.04, z * 1.5); this.band.add(kl); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 10), griff); st.rotation.x = Math.PI / 2; st.position.set(W - 0.1, 1.04, z * 1.2); this.band.add(st); }
    for (const y of [0.25, H / 2, H - 0.25]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 10), griff); b.position.set(-W / 2 - 0.004, y, 0.105); g.add(b); }
    // Schild ueber der Tuer
    if (text) { kasten(W * 0.92, 0.27, 0.05, 0, H + R + 0.2, 0.03, rahmen); this.schild = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.86, W * 0.86 / 4), new THREE.MeshBasicMaterial({ map: schildTextur(text, farbe), color: new THREE.Color(1.5, 1.5, 1.5) })); this.schild.position.set(0, H + R + 0.2, 0.057); g.add(this.schild); }
    this.lampe = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(farbe).multiplyScalar(2.2) })); this.lampe.position.set(W / 2 + R / 2, 1.2, 0.134); g.add(this.lampe);
    g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } }); scene.add(g);
  }
  // steht der Spieler (Blender Position) davor
  nah(p, weit = 2.3) { const dx = p.x - this.ort.x, dy = p.y - this.ort.y; const vor = dx * this.normal.x + dy * this.normal.y, quer = Math.abs(-dx * this.normal.y + dy * this.normal.x); return Math.abs(p.z - this.ort.z) < 1.2 && vor > 0.1 && vor < weit && quer < 1.5; }
  // Platz vor der Tuer und Blick in den Raum, fuer die Ankunft
  ankunft(abstand = 1.5) { return { pos: [this.ort.x + this.normal.x * abstand, this.ort.y + this.normal.y * abstand, this.ort.z], blick: [this.normal.x, this.normal.y] }; }
  oeffne(fertig) { if (this.ziel > 0) return false; this.ziel = 1; this.fertig = fertig; this.gemeldet = false; this.klang('auf'); return true; }
  schliesse() { this.ziel = 0; this.winkel = 0; this.gemeldet = true; this.stelle(); }
  // verschlossene Tuer: die Klinke klappert, das Blatt ruckt kurz im Rahmen
  ruettle() { this.wackel = 0.4; this.klang('zu'); }
  stelle() { const k = this.winkel, w = k * k * (3 - 2 * k); this.band.rotation.y = -w * 1.72; this.licht.material.color.setScalar(Math.min(1, k * 3) * 2.6); this.keil.material.opacity = w * 0.5; }
  update(dt) {
    if (this.wackel > 0) { this.wackel = Math.max(0, this.wackel - dt); this.band.rotation.y = this.wackel > 0 ? -Math.sin(this.wackel * 60) * 0.012 * (this.wackel / 0.4) : 0; }
    if (this.ziel > this.winkel) { this.winkel = Math.min(1, this.winkel + dt / 0.85); this.stelle(); if (!this.gemeldet && this.winkel > 0.62) { this.gemeldet = true; if (this.fertig) this.fertig(); } }
  }
  klang(art) {
    const T = this.ton; if (!T || !T.ctx || !T.an || T.ctx.state !== 'running') return; const c = T.ctx, t = c.currentTime;
    if (art === 'zu') { for (const dt of [0, 0.09, 0.17]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.setValueAtTime(240 - dt * 300, t + dt); g.gain.setValueAtTime(0.12, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.05); o.connect(g); g.connect(T.aus); g.connect(T.hall); o.start(t + dt); o.stop(t + dt + 0.06); } return; }       // Klinke klappert, Tuer bleibt zu
    const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.07); g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(g); g.connect(T.aus); g.connect(T.hall); o.start(t); o.stop(t + 0.12);       // Falle schnappt
    const n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * 0.9, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; n.buffer = b;
    const f = c.createBiquadFilter(), ng = c.createGain(); f.type = 'bandpass'; f.Q.value = 0.7; f.frequency.setValueAtTime(300, t + 0.08); f.frequency.exponentialRampToValueAtTime(2400, t + 0.8); ng.gain.setValueAtTime(0.0001, t + 0.08); ng.gain.exponentialRampToValueAtTime(0.16, t + 0.45); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.9); n.connect(f); f.connect(ng); ng.connect(T.aus); ng.connect(T.hall); n.start(t + 0.08);       // Luftzug
  }
}

export class Zonen {
  // umzug(zone, einstieg, alt): main.js setzt Spieler, Kamera und Blick um. einstieg: { pos: [x, y, z] Blender, blick: [dx, dy] }
  constructor({ renderer, kamera, mobil = false, umzug }) {
    this.renderer = renderer; this.kam = kamera; this.umzug = umzug; this.liste = {}; this.aktiv = null; this.blende = null; this.mobil = mobil;
    const el = this.el = document.createElement('div'); el.id = 'blende'; el.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:15'; document.body.appendChild(el);
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: mobil ? 0 : 4 }); this.composer = new EffectComposer(renderer, rt);
    this.bild = new RenderPass(new THREE.Scene(), kamera); this.composer.addPass(this.bild);
    // Hitzeflimmern (Flammenwerfer, Laser): die Luft um einen Punkt im Bild wabert. Laeuft nur, solange es etwas zu sehen gibt.
    this.hitze = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uOrt: { value: new THREE.Vector2(0.5, 0.5) }, uSt: { value: 0 }, uZeit: { value: 0 }, uSeite: { value: 1 } }, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uOrt; uniform float uSt, uZeit, uSeite;
        void main(){ vec2 d = (vUv - uOrt) * vec2(uSeite, 1.0); d.y -= 0.08; float w = exp(-dot(d, d) * 7.0) * uSt;
          vec2 o = vec2(sin(vUv.y * 95.0 + uZeit * 13.0) + sin(vUv.y * 41.0 - uZeit * 8.0), cos(vUv.x * 70.0 + uZeit * 11.0)) * 0.0021 * w; gl_FragColor = texture2D(tDiffuse, vUv + o); }` }); this.hitze.enabled = false; this.composer.addPass(this.hitze);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.25, 0.6, 1.0); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.fxaa = new ShaderPass(FXAAShader); this.composer.addPass(this.fxaa); this.groesse();
  }
  registriere(zone) { this.liste[zone.name] = zone; if (!this.aktiv) this.aktiv = zone; return zone; }
  get name() { return this.aktiv.name; }
  get wechselt() { return !!this.blende; }
  groesse() { const w = innerWidth, h = innerHeight, pr = this.renderer.getPixelRatio(); this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.bloom.setSize(Math.ceil(w * 0.5), Math.ceil(h * 0.5)); this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr)); }
  // Blende ins Weiss, auf dem Hoehepunkt wird umgezogen
  wechsel(name, einstieg, sofort = false) {
    const z = this.liste[name]; if (!z || this.blende) return false; if (!einstieg) einstieg = typeof z.start === 'function' ? z.start() : z.start;
    if (!einstieg || !einstieg.pos) { console.warn('Zonen: ' + name + ' hat keinen Startpunkt, Wechsel abgebrochen'); return false; }       // ohne Einstieg und ohne start der Zone wird nicht gewechselt statt mitten im Umzug zu werfen
    this.blende = { z, einstieg, t: 0, um: false }; if (sofort) { this.blende.t = 0.3; this.zieheUm(); } return true;
  }
  zieheUm() {
    const b = this.blende, alt = this.aktiv; b.um = true; if (alt.verlassen) alt.verlassen(b.z.name); this.aktiv = b.z; document.body.dataset.zone = b.z.name;
    this.umzug(b.z, b.einstieg, alt); if (b.z.betreten) b.z.betreten(alt.name);
    if (b.z.name !== 'atlas') { this.bild.scene = b.z.scene; const bl = b.z.bloom || [0.25, 0.6, 1.0]; this.bloom.strength = bl[0]; this.bloom.radius = bl[1]; this.bloom.threshold = bl[2]; }
  }
  update(dt) {
    const b = this.blende; if (!b) return; b.t += dt; const AUF = 0.3, HALT = 0.14, AB = 0.6;
    if (!b.um && b.t >= AUF) this.zieheUm();
    const k = b.t < AUF ? b.t / AUF : b.t < AUF + HALT ? 1 : 1 - (b.t - AUF - HALT) / AB; this.el.style.opacity = Math.max(0, Math.min(1, k)).toFixed(3);
    if (b.t >= AUF + HALT + AB) { this.blende = null; this.el.style.opacity = 0; }
  }
  flimmer(staerke, x, y, zeit) { const u = this.hitze.uniforms; this.hitze.enabled = staerke > 0.012; u.uSt.value = staerke; u.uOrt.value.set(x, y); u.uZeit.value = zeit; u.uSeite.value = innerWidth / innerHeight; }
  // Bild einer Zone ausserhalb des Hauses
  render(dt) { const r = this.renderer, alt = r.toneMappingExposure, altT = r.toneMapping; r.toneMappingExposure = this.aktiv.belichtung || 1; if (this.aktiv.tonung !== undefined) r.toneMapping = this.aktiv.tonung; this.bild.camera = this.kam; this.composer.render(dt); r.toneMappingExposure = alt; r.toneMapping = altT; }
}
