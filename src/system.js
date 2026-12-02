// Atlas HQ: das Agentensystem als Bereiche in der Welt (seit 30.11.2026)
//  - Skill Bibliothek: Leuchtschilder an den vier großen Regalen, je Regalfach eine Skill Gruppe
//  - Werkstatt: leuchtende Werkzeugwand mit allen Tools nach Gruppen
//  - Übersicht: ein Fenster mit drei Reitern (Agenten, Skills, Tools), Suche und Kopieren
// Die Daten kommen aus daten/system.js (am eigenen Rechner, voll) oder daten/system_public.js (online, reduziert).
// Beide erzeugt Agent Dashboard/sync_registry_auto.py aus den AGENT.md und dem Register. Nichts hier von Hand pflegen.
// Alles hier ist Licht im Browser: nichts ist gebacken, nichts sperrt den Weg.
import * as THREE from 'three';

const B = (x, y, z) => new THREE.Vector3(x, z, -y);            // Blender (x, y, z hoch) -> Three
const FIGUR_NAME = { brain: 'Brain', coder: 'CodeMaster', maler: 'VisionForge', film: 'MotionStudio', funk: 'WatchTower', scout: 'DeepScout', feld: 'TrendPulse', tutimon: 'Tutimon', archiv: 'VaultKeeper' };
const WO_TEXT = { global: 'überall ladbar', projekt: 'nur in seinem Projekt', datei: 'als Datei lesen' };
const TEAL = '#5ef2e0', GOLD = '#ffc978', TINTE = '#f4ead9';

export async function ladeSystem(lokal) {
  const lade = (src) => new Promise((ok) => { const s = document.createElement('script'); s.src = src + '?v=' + Date.now(); s.onload = () => ok(true); s.onerror = () => ok(false); document.head.appendChild(s); });
  if (!(lokal && await lade('./daten/system.js'))) await lade('./daten/system_public.js');
  return window.ATLAS_SYSTEM || null;
}

function rundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function sperr(x, text, px, py, abstand) { let c = px; for (const z of text) { x.fillText(z, c, py); c += x.measureText(z).width + abstand; } return c; }
function sperrBreite(x, text, abstand) { let w = 0; for (const z of text) w += x.measureText(z).width + abstand; return w; }

// Eine leuchtende Tafel: Canvas als Textur. Schreibt Tiefe (wie die Regie Tafeln), sonst malt die Nachbearbeitung darüber.
function tafel(breite, hoehe, px, zeichne) {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * hoehe / breite); const x = c.getContext('2d');
  zeichne(x, c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(breite, hoehe), mat); m.renderOrder = 5; m.userData.nichtSpiegeln = true;
  return m;
}
function glas(x, w, h, farbe, staerke = 0.8) {
  const r = Math.min(h * 0.22, 26); rundRect(x, 4, 4, w - 8, h - 8, r); x.fillStyle = `rgba(6,22,26,${staerke})`; x.fill();
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(0.5, 'rgba(255,255,255,.02)'); g.addColorStop(1, 'rgba(255,255,255,.07)'); x.fillStyle = g; rundRect(x, 4, 4, w - 8, h - 8, r); x.fill();
  x.lineWidth = 3; x.strokeStyle = farbe; x.shadowColor = farbe; x.shadowBlur = 16; rundRect(x, 4, 4, w - 8, h - 8, r); x.stroke(); x.shadowBlur = 0;
}

export class System {
  constructor(scene, nav, daten, opt = {}) {
    this.d = daten; this.opt = opt; this.ziele = []; this.schweben = []; this.offen = false; this.tab = 'agenten'; this.gruppe = ''; this.suche = '';
    this.g = new THREE.Group(); this.g.userData.nichtSpiegeln = true; scene.add(this.g);
    // Wer nutzt welchen Skill (aus den Rollen)
    this.nutzer = {}; for (const a of daten.agenten) for (const s of a.skills) (this.nutzer[s] = this.nutzer[s] || []).push(a.name.replace(/^\d+ /, ''));
    this.gruppen = {}; for (const s of daten.skills) (this.gruppen[s.g] = this.gruppen[s.g] || []).push(s);
    this.gruppenNamen = Object.keys(this.gruppen).sort((a, b) => this.gruppen[b].length - this.gruppen[a].length);
    this.toolGruppen = {}; for (const t of daten.tools) (this.toolGruppen[t.g] = this.toolGruppen[t.g] || []).push(t);
    this.toolNamen = Object.keys(this.toolGruppen).sort((a, b) => this.toolGruppen[b].length - this.toolGruppen[a].length);
    this.baueBibliothek(nav); this.baueWerkstatt(); this.baueFenster();
  }

  // ---------------------------------------------------------------- Skill Bibliothek an den Regalen
  baueBibliothek(nav) {
    const gross = nav.regale.filter(r => r.a1 - r.a0 > 8).slice(0, 4);          // die vier langen Regale: Erdgeschoss und Hof Ebene
    let gi = 0;
    for (const r of gross) {
      const P = (a, tiefe, z) => r.achse === 'x' ? B(r.fest - tiefe, a, z) : B(a, r.fest - tiefe, z);
      const dreh = r.achse === 'x' ? -Math.PI / 2 : 0;                             // Schild schaut weg von der Wand
      const oben = r.reihen[r.reihen.length - 1] + r.hoehe;
      const kanten = [r.a0, ...r.teile, r.a1];
      for (let i = 0; i < kanten.length - 1 && gi < this.gruppenNamen.length; i++, gi++) {
        const name = this.gruppenNamen[gi], zahl = this.gruppen[name].length, br = Math.min(1.5, kanten[i + 1] - kanten[i] - 0.12);
        const m = tafel(br, 0.3, 512, (x, w, h) => {
          glas(x, w, h, TEAL, 0.86);
          x.textBaseline = 'middle'; x.fillStyle = TINTE; let gr = 40; x.font = `600 ${gr}px "Helvetica Neue", Arial, sans-serif`;
          const text = name.toUpperCase(); while (sperrBreite(x, text, 3) > w - 150 && gr > 20) { gr -= 2; x.font = `600 ${gr}px "Helvetica Neue", Arial, sans-serif`; }
          sperr(x, text, 30, h / 2 + 2, 3);
          x.fillStyle = GOLD; x.font = '700 44px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'right'; x.fillText(String(zahl), w - 30, h / 2 + 2);
        });
        m.position.copy(P((kanten[i] + kanten[i + 1]) / 2, 0.36, oben + 0.2)); m.rotation.y = dreh; this.g.add(m);
        this.ziele.push({ mesh: m, tab: 'skills', gruppe: name });
      }
    }
    // Hauptschilder über den beiden Regalen im Erdgeschoss
    for (const r of gross.slice(0, 2)) {
      const P = (a, tiefe, z) => r.achse === 'x' ? B(r.fest - tiefe, a, z) : B(a, r.fest - tiefe, z);
      const oben = r.reihen[r.reihen.length - 1] + r.hoehe;
      // schmales Band direkt über den Fachschildern: höher würde es hinter den Deckenbalken verschwinden
      const m = tafel(4.4, 0.42, 1500, (x, w, h) => {
        glas(x, w, h, GOLD, 0.84);
        x.textBaseline = 'middle'; x.fillStyle = GOLD; x.font = '700 66px "Helvetica Neue", Arial, sans-serif'; const ende = sperr(x, 'SKILL BIBLIOTHEK', 44, h / 2 + 3, 7);
        x.fillStyle = TINTE; x.font = '400 42px "Helvetica Neue", Arial, sans-serif';
        x.fillText(this.d.skills.length + ' Skills · ' + this.gruppenNamen.length + ' Gruppen', ende + 40, h / 2 + 5);
      });
      m.position.copy(P((r.a0 + r.a1) / 2, 0.5, oben + 0.64)); m.rotation.y = r.achse === 'x' ? -Math.PI / 2 : 0; this.g.add(m);
      this.ziele.push({ mesh: m, tab: 'skills', gruppe: '' }); this.schweben.push({ m, y: m.position.y, ph: this.schweben.length * 1.7 });
    }
    // Blick: die Halle liegt unter dem Hof, von oben sieht man sie nicht. Die Kamera fliegt deshalb flach in die Halle und schaut auf die Regalwand.
    const r0 = gross[0]; this.ortSkills = r0 ? { x: (r0.a0 + r0.a1) / 2, y: r0.fest - 1.2, z: 2.5, hoehe: 9.5, az: Math.PI * 1.5, el: 0.07 } : { x: 19, y: 38.8, z: 2.5, hoehe: 9.5, az: Math.PI * 1.5, el: 0.07 };
  }

  // ---------------------------------------------------------------- Werkstatt: Werkzeugwand
  baueWerkstatt() {
    // Rechter Flügel, Erdgeschoss: freie Rückwand (Blender x = 40) zwischen Regal und Ecke. Per Strahl gemessen am 30.11.2026:
    // die Wand y = 11,7 hat einen Bogen von x 29,5 bis 34, dort geht keine Tafel hin.
    const ort = this.opt.werkstatt || { x: 39.55, y: 8.6, z: 2.3, dreh: -Math.PI / 2, breite: 5.6, hoehe: 2.9 }       // 45 cm vor der Wand: davor hängt eine Wandlampe;
    const m = tafel(ort.breite, ort.hoehe, 2048, (x, w, h) => {
      glas(x, w, h, TEAL, 0.84);
      x.textBaseline = 'middle'; x.fillStyle = TEAL; x.font = '700 78px "Helvetica Neue", Arial, sans-serif'; const ende = sperr(x, 'WERKSTATT', 60, 82, 10);
      x.fillStyle = TINTE; x.font = '400 36px "Helvetica Neue", Arial, sans-serif'; x.fillText(this.d.tools.length + ' Tools   ·   anklicken zum Öffnen', ende + 36, 86);
      x.fillStyle = 'rgba(94,242,224,.35)'; x.fillRect(60, 134, w - 120, 2);
      const n = this.toolNamen.length, sp = (w - 120) / n;
      this.toolNamen.forEach((name, i) => {
        const px = 60 + i * sp, liste = this.toolGruppen[name];
        x.fillStyle = GOLD; x.font = '700 34px "Helvetica Neue", Arial, sans-serif'; x.fillText(name.toUpperCase(), px, 182);
        x.fillStyle = 'rgba(244,234,217,.6)'; x.font = '400 28px "Helvetica Neue", Arial, sans-serif'; x.fillText(liste.length + (liste.length === 1 ? ' Tool' : ' Tools'), px, 222);
        x.font = '400 27px ui-monospace, Menlo, monospace'; const platz = Math.floor((h - 300) / 38);
        liste.slice(0, platz).forEach((t, k) => {
          x.fillStyle = TEAL; x.fillRect(px, 268 + k * 38 - 4, 8, 8);
          x.fillStyle = TINTE; let txt = t.n; while (x.measureText(txt).width > sp - 46 && txt.length > 4) txt = txt.slice(0, -2); x.fillText(txt === t.n ? txt : txt + '…', px + 20, 268 + k * 38);
        });
        if (liste.length > platz) { x.fillStyle = 'rgba(244,234,217,.55)'; x.fillText('und ' + (liste.length - platz) + ' weitere', px + 20, 268 + platz * 38); }
      });
    });
    m.position.copy(B(ort.x, ort.y, ort.z)); m.rotation.y = ort.dreh; this.g.add(m);
    this.ziele.push({ mesh: m, tab: 'tools', gruppe: '' }); this.wand = m;
    this.ortTools = { x: ort.x, y: ort.y, z: ort.z, hoehe: 6.4, az: Math.PI, el: 0.05 };
  }

  // Treffer eines Strahls auf ein Schild (für Klicks in der Welt)
  treffer(strahl) {
    const t = strahl.intersectObjects(this.ziele.map(z => z.mesh), false)[0]; if (!t) return null;
    return { distance: t.distance, ziel: this.ziele.find(z => z.mesh === t.object) };
  }
  update(zeit) {
    for (const s of this.schweben) s.m.position.y = s.y + Math.sin(zeit * 0.8 + s.ph) * 0.035;
    if (this.wand) this.wand.material.opacity = 0.94 + Math.sin(zeit * 2.1) * 0.04;
  }

  // ---------------------------------------------------------------- Fenster mit drei Reitern
  baueFenster() {
    const st = document.createElement('style'); st.textContent = `
#sys{position:fixed;z-index:30;right:16px;top:64px;bottom:58px;width:min(520px,calc(100vw - 32px));display:none;flex-direction:column;background:rgba(24,18,14,.82);color:#f4ead9;border:1px solid rgba(244,234,217,.2);border-radius:18px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);font:14px/1.45 -apple-system,"Helvetica Neue",Arial,sans-serif;box-shadow:0 18px 60px rgba(0,0,0,.45)}
#sys header{display:flex;align-items:center;gap:6px;padding:14px 14px 8px}
#sys header button{background:none;border:1px solid rgba(244,234,217,.22);color:#f4ead9;border-radius:999px;padding:7px 13px;font-size:12.5px;cursor:pointer}
#sys header button.an{background:#e8703a;border-color:#e8703a;color:#1b120c;font-weight:600}
#sys header .zu{margin-left:auto}
#sys .stand{padding:0 16px 8px;font-size:11.5px;color:rgba(244,234,217,.55)}
#sys input{margin:0 14px 8px;background:rgba(0,0,0,.28);border:1px solid rgba(244,234,217,.2);border-radius:999px;color:#f4ead9;padding:9px 14px;font-size:13.5px;outline:none}
#sys input:focus{border-color:#3fd6b4}
#sys .chips{display:flex;gap:6px;overflow-x:auto;padding:0 14px 10px;scrollbar-width:none}#sys .chips::-webkit-scrollbar{display:none}
#sys .chips button{flex:none;background:rgba(0,0,0,.25);border:1px solid rgba(244,234,217,.16);color:rgba(244,234,217,.8);border-radius:999px;padding:5px 11px;font-size:12px;cursor:pointer;white-space:nowrap}
#sys .chips button.an{background:#1d4744;border-color:#3fd6b4;color:#d8fff6}
#sys .liste{flex:1;overflow-y:auto;padding:0 14px 14px;overscroll-behavior:contain}
#sys .eintrag{padding:11px 2px;border-top:1px solid rgba(244,234,217,.1)}
#sys .eintrag b{font:600 13.5px ui-monospace,Menlo,monospace;color:#fff;word-break:break-word}
#sys .eintrag p{margin:4px 0 0;color:rgba(244,234,217,.74);font-size:13px}
#sys .eintrag small{display:block;margin-top:5px;color:rgba(244,234,217,.5);font-size:11.5px}
#sys .eintrag .kopf{display:flex;align-items:baseline;gap:8px}
#sys .eintrag .kopf button{margin-left:auto;flex:none;background:none;border:1px solid rgba(244,234,217,.22);color:rgba(244,234,217,.8);border-radius:999px;padding:3px 10px;font-size:11.5px;cursor:pointer}
#sys .eintrag .kopf button:hover{border-color:#3fd6b4;color:#d8fff6}
#sys .figur{padding:14px 2px;border-top:1px solid rgba(244,234,217,.12)}
#sys .figur h4{margin:0;font-size:16px;font-weight:600;display:flex;align-items:baseline;gap:8px}
#sys .figur h4 button{margin-left:auto;background:none;border:1px solid rgba(244,234,217,.22);color:#f4ead9;border-radius:999px;padding:3px 10px;font-size:11.5px;cursor:pointer}
#sys code{font:12px ui-monospace,Menlo,monospace;background:rgba(63,214,180,.14);color:#bff7ea;border-radius:6px;padding:1px 6px}
#sys .auch{margin:8px 0 0;padding:0;list-style:none}#sys .auch li{margin-top:7px;font-size:13px;color:rgba(244,234,217,.78)}
#sys .leer{padding:26px 4px;color:rgba(244,234,217,.55)}
#sys .fuss{padding:8px 14px 12px;border-top:1px solid rgba(244,234,217,.1);display:flex;gap:8px}
#sys .fuss button{background:none;border:1px solid rgba(244,234,217,.22);color:#f4ead9;border-radius:999px;padding:6px 12px;font-size:12px;cursor:pointer}
#k_mehr{margin-top:10px;font-size:12.5px;color:rgba(244,234,217,.8)}#k_mehr code{font:11.5px ui-monospace,Menlo,monospace;background:rgba(63,214,180,.14);color:#bff7ea;border-radius:6px;padding:1px 6px}
#k_mehr .sk{display:flex;flex-wrap:wrap;gap:5px;margin:7px 0}#k_mehr .sk span{font:11px ui-monospace,Menlo,monospace;border:1px solid rgba(244,234,217,.2);border-radius:999px;padding:2px 8px}
@media(max-width:560px){#sys{left:8px;right:8px;width:auto;top:auto;bottom:8px;height:66vh}#s_skills,#s_tools{display:none}}`;       // am Handy nur ein Knopf, die Reiter sind im Fenster
    document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'sys';
    el.innerHTML = '<header><button data-t="agenten">Agenten</button><button data-t="skills">Skills</button><button data-t="tools">Tools</button><button class="zu">Schließen</button></header>'
      + '<div class="stand"></div><input type="search" placeholder="Suchen" autocomplete="off" spellcheck="false"><div class="chips"></div><div class="liste"></div><div class="fuss"></div>';
    document.body.appendChild(el);
    this.eSuche = el.querySelector('input'); this.eChips = el.querySelector('.chips'); this.eListe = el.querySelector('.liste'); this.eFuss = el.querySelector('.fuss'); this.eStand = el.querySelector('.stand');
    el.querySelector('header').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('zu')) this.schliesse(); else this.oeffne(b.dataset.t, '', true); });
    this.eSuche.addEventListener('input', () => { this.suche = this.eSuche.value.trim().toLowerCase(); this.zeichne(); });
    this.eSuche.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { if (this.eSuche.value) { this.eSuche.value = ''; this.suche = ''; this.zeichne(); } else this.schliesse(); } });
    this.eChips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; this.gruppe = b.dataset.g; this.zeichne(); });
    this.eListe.addEventListener('click', (e) => {
      const k = e.target.closest('[data-kopie]'); if (k) { this.kopiere(k.dataset.kopie, k); return; }
      const f = e.target.closest('[data-figur]'); if (f && this.opt.zuFigur) { this.schliesse(); this.opt.zuFigur(f.dataset.figur); }
    });
    this.eFuss.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'buecher' && this.opt.buecher) { this.schliesse(); this.opt.buecher(); } if (b.dataset.a === 'hin') this.fliege(); });
    for (const ev of ['pointerdown', 'pointerup', 'wheel', 'touchstart']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  }
  kopiere(text, knopf) {
    const fertig = () => { const alt = knopf.textContent; knopf.textContent = 'Kopiert'; setTimeout(() => { knopf.textContent = alt; }, 1300); };
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(fertig).catch(() => { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); fertig(); } catch (e) { } t.remove(); });
  }
  fliege() { const o = this.tab === 'tools' ? this.ortTools : this.ortSkills; if (this.opt.flieg && this.tab !== 'agenten') this.opt.flieg(o.x, o.y, o.z, o.hoehe, o.az, o.el); }
  oeffne(tab, gruppe = '', ohneFlug = false) {
    this.tab = tab || this.tab; this.gruppe = gruppe; this.suche = ''; this.eSuche.value = ''; this.offen = true; this.el.style.display = 'flex'; this.zeichne();
    if (!ohneFlug) this.fliege();
  }
  schliesse() { this.offen = false; this.el.style.display = 'none'; this.eSuche.blur(); }

  zeichne() {
    const d = this.d, q = this.suche, pass = (...t) => !q || t.join(' ').toLowerCase().includes(q), h = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    for (const b of this.el.querySelectorAll('header button[data-t]')) b.classList.toggle('an', b.dataset.t === this.tab);
    this.eStand.textContent = 'Stand ' + d.stand + (d.voll ? '' : ' · Online Ansicht: allgemeine Skills und Tools, Projekt Skills nur am eigenen Rechner');
    let chips = '', html = '', fuss = '';
    if (this.tab === 'agenten') {
      this.eSuche.placeholder = 'Agent oder Sub Agent suchen';
      const echte = d.agenten.filter(a => a.sub).length;
      html += '<div class="eintrag" style="border-top:0"><p>' + d.agenten.length + ' Agenten, davon ' + echte + ' echte Sub Agents in Claude Code. In der Welt stehen ' + Object.keys(d.figuren).length + ' Figuren, jede vertritt ihren Hauptagenten und weitere Rollen.</p></div>';
      for (const [id, f] of Object.entries(d.figuren)) {
        const alle = [f.haupt, ...f.auch]; if (!alle.some(a => pass(a.name, a.sub, a.kurz))) continue;
        html += '<div class="figur"><h4>' + h(f.haupt.name) + (f.haupt.sub ? ' <code>' + h(f.haupt.sub) + '</code>' : '') + '<button data-figur="' + id + '">Zur Figur</button></h4><p style="margin:5px 0 0;color:rgba(244,234,217,.76);font-size:13px">' + h(f.haupt.kurz) + '</p>'
          + (f.haupt.skills.length ? '<small style="display:block;margin-top:6px;color:rgba(244,234,217,.5);font-size:11.5px">' + f.haupt.skills.length + ' Skills: ' + h(f.haupt.skills.slice(0, 6).join(', ')) + (f.haupt.skills.length > 6 ? ' …' : '') + '</small>' : '')
          + (f.auch.length ? '<ul class="auch">' + f.auch.map(a => '<li><b style="color:#fff">' + h(a.name) + '</b> ' + (a.sub ? '<code>' + h(a.sub) + '</code>' : '<span style="opacity:.6">kein Sub Agent</span>') + '<br>' + h(a.kurz) + '</li>').join('') + '</ul>' : '') + '</div>';
      }
    } else if (this.tab === 'skills') {
      this.eSuche.placeholder = 'Skill suchen, z. B. blender oder seo';
      chips = '<button data-g="" class="' + (this.gruppe ? '' : 'an') + '">Alle ' + d.skills.length + '</button>' + this.gruppenNamen.map(g => '<button data-g="' + h(g) + '" class="' + (g === this.gruppe ? 'an' : '') + '">' + h(g) + ' ' + this.gruppen[g].length + '</button>').join('');
      const liste = d.skills.filter(s => (!this.gruppe || s.g === this.gruppe) && pass(s.n, s.d, s.g));
      html = liste.slice(0, 140).map(s => '<div class="eintrag"><div class="kopf"><b>' + h(s.n) + '</b><button data-kopie="' + h(s.n) + '">Kopieren</button></div>' + (s.d ? '<p>' + h(s.d) + '</p>' : '')
        + '<small>' + h(s.g) + ' · ' + (WO_TEXT[s.wo] || s.wo) + (this.nutzer[s.n] ? ' · Rolle: ' + h(this.nutzer[s.n].join(', ')) : '') + '</small></div>').join('')
        + (liste.length > 140 ? '<div class="leer">' + (liste.length - 140) + ' weitere. Gruppe wählen oder suchen.</div>' : '') || '<div class="leer">Nichts gefunden.</div>';
      fuss = '<button data-a="hin">Zur Bibliothek fliegen</button><button data-a="buecher">Lesetipps aus dem Regal</button>';
    } else {
      this.eSuche.placeholder = 'Tool suchen, z. B. blender oder notion';
      chips = '<button data-g="" class="' + (this.gruppe ? '' : 'an') + '">Alle ' + d.tools.length + '</button>' + this.toolNamen.map(g => '<button data-g="' + h(g) + '" class="' + (g === this.gruppe ? 'an' : '') + '">' + h(g) + ' ' + this.toolGruppen[g].length + '</button>').join('');
      const liste = d.tools.filter(t => (!this.gruppe || t.g === this.gruppe) && pass(t.n, t.d, t.g));
      html = liste.map(t => '<div class="eintrag"><div class="kopf"><b>' + h(t.n) + '</b></div>' + (t.d ? '<p>' + h(t.d) + '</p>' : '') + '<small>' + h(t.g) + ' · in der Welt bei ' + h(FIGUR_NAME[t.f] || t.f) + '</small></div>').join('') || '<div class="leer">Nichts gefunden.</div>';
      fuss = '<button data-a="hin">Zur Werkstatt fliegen</button>';
    }
    this.eChips.innerHTML = chips; this.eChips.style.display = chips ? 'flex' : 'none'; this.eListe.innerHTML = html; this.eListe.scrollTop = 0; this.eFuss.innerHTML = fuss; this.eFuss.style.display = fuss ? 'flex' : 'none';
  }

  // Zusatz für die Karte einer Figur: Sub Agent, Skills der Rolle, wen sie noch vertritt
  karte(id, el) {
    el.textContent = ''; const f = this.d.figuren[id]; if (!f) return;
    const zeile = (text) => { const p = document.createElement('div'); p.textContent = text; return p; };
    const a = f.haupt, kopf = document.createElement('div'); kopf.append('Sub Agent in Claude Code: ');
    if (a.sub) { const c = document.createElement('code'); c.textContent = a.sub; kopf.append(c); } else kopf.append('keiner, Rolle im Hauptgespräch');
    el.append(kopf);
    if (a.skills.length) { const sk = document.createElement('div'); sk.className = 'sk'; for (const s of a.skills.slice(0, 8)) { const sp = document.createElement('span'); sp.textContent = s; sk.append(sp); } if (a.skills.length > 8) { const sp = document.createElement('span'); sp.textContent = '+' + (a.skills.length - 8); sk.append(sp); } el.append(sk); }
    if (f.auch.length) el.append(zeile('Steht hier auch für: ' + f.auch.map(x => x.name.replace(/^\d+ /, '') + (x.sub ? ' (' + x.sub + ')' : '')).join(', ')));
  }
}
