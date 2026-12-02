// Controller Steuerung fuer Atlas HQ (seit 30.11.2026), abgestimmt auf das Lenovo Legion Go: 8,8 Zoll, 2560 x 1600, Controller melden sich im
// Browser als Xbox Controller mit Standard Belegung (Gamepad API: buttons 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Ansicht, 9 Menue,
// 10 L3, 11 R3, 12 bis 15 Steuerkreuz hoch, runter, links, rechts. axes 0, 1 linker Stick, 2, 3 rechter Stick).
//
// Grundsatz: keine zweite Spiellogik. Der Controller speist dieselben Wege wie Tastatur, Maus und Touch:
//   Laufen        schreibt in denselben analogen Stick wie der Touch Joystick (stick.x, stick.y in main.js)
//   Umsehen       schreibt in blick.gier und blick.neig wie die Maus, in der Uebersicht in iso.az, iso.el, iso.ziel, iso.hoehe
//   Tasten        gehen als Tastendruck (KeyboardEvent) durch den Tastatur Weg von main.js: Space, ShiftLeft, KeyV, KeyR, Digit1 bis 4, Escape, KeyL, KeyQ, KeyE
//   Aktion        tippt auf denselben Hinweis wie der Finger am Handy (#zhinweis, #rede, #schiffhinweis)
//   Schuss        pad.feuer, main.js liest es neben feuer und feuerKnopf
// Dazu: Zielhilfe (nur Controller, nur Wueste), Vibration, Controller Zeichen in Hilfe und Hinweisen, Belegungsfenster mit Einstellungen,
// grosse Anzeige fuer den kleinen Bildschirm und die Sparstufe Handheld fuer integrierte Grafik.
// Pruefstand: node tools/gamepad_test.mjs (ersetzt navigator.getGamepads durch eine Attrappe).

const TOT = 0.15, KURVE = 1.7, RT_AN = 0.3, RT_AUS = 0.2;
const K = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, ANSICHT: 8, MENUE: 9, L3: 10, R3: 11, HOCH: 12, RUNTER: 13, LINKS: 14, RECHTS: 15 };
const SPEICHER = 'atlas_pad', QUAL = 'atlas_qualitaet';
const STD = { h: 5, v: 5, umY: false, umX: false, vib: true, hilfe: true, gross: true };
const lies = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const schreib = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } };
const klemm = (v, a, b) => Math.max(a, Math.min(b, v));
const winkel = (d) => Math.atan2(Math.sin(d), Math.cos(d));

// ---------------------------------------------------------------- Sparstufe Handheld
// ?qualitaet=handheld erzwingt sie, ?qualitaet=voll schaltet sie und die Automatik ab, ?qualitaet=auto vergisst die gespeicherte Wahl.
// Ohne Zusatz gilt die gespeicherte Wahl (Belegungsfenster) oder die Automatik: haelt die Bildzeit trotz kleinster Aufloesung nicht, stellt sie sich selbst ein.
export function handheldVorwahl(Q) {
  const q = Q.get('qualitaet'); if (q === 'auto') schreib(QUAL, null);
  if (q === 'handheld') return true; if (q === 'voll') return false; return lies(QUAL) === 'handheld';
}

// Radiale Totzone mit Neuskalierung und Kurve: unter TOT ist Ruhe, danach waechst der Ausschlag von 0 an. Die Kurve macht kleine Ausschlaege feiner.
export function totzone(x, y, tot = TOT, kurve = 1) {
  const m = Math.hypot(x, y); if (m < tot) return [0, 0, 0];
  const s = Math.pow(Math.min(1, (m - tot) / (1 - tot)), kurve); return [x / m * s, y / m * s, s];
}

// ---------------------------------------------------------------- Zeichen: eigene Symbole statt Schriftzeichen
const KREUZ = (arm) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.4 1.5h5.2v5.9h5.9v5.2h-5.9v5.9H7.4v-5.9H1.5V7.4h5.9z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>${arm ? `<rect x="${{ h: 8.2, r: 8.2, l: 2.4, re: 13.2 }[arm]}" y="${{ h: 2.4, r: 13.2, l: 8.2, re: 8.2 }[arm]}" width="${arm === 'h' || arm === 'r' ? 3.6 : 4.4}" height="${arm === 'h' || arm === 'r' ? 4.4 : 3.6}" rx=".8" fill="currentColor"/>` : ''}</svg>`;
const ZEICHEN = {
  A: ['rund a', 'A', 'A'], B: ['rund b', 'B', 'B'], X: ['rund x', 'X', 'X'], Y: ['rund y', 'Y', 'Y'],
  LB: ['pille', 'LB', 'LB'], RB: ['pille', 'RB', 'RB'], LT: ['pille zug', 'LT', 'LT'], RT: ['pille zug', 'RT', 'RT'],
  L: ['stick', 'L', 'Linker Stick'], R: ['stick', 'R', 'Rechter Stick'], L3: ['stick druck', 'L', 'Linken Stick drücken'], R3: ['stick druck', 'R', 'Rechten Stick drücken'],
  KREUZ: ['kreuz', KREUZ(''), 'Steuerkreuz'], KH: ['kreuz', KREUZ('h'), 'Steuerkreuz hoch'], KR: ['kreuz', KREUZ('r'), 'Steuerkreuz runter'], KL: ['kreuz', KREUZ('l'), 'Steuerkreuz links'], KRE: ['kreuz', KREUZ('re'), 'Steuerkreuz rechts'],
  MENUE: ['pille klein', '<svg viewBox="0 0 16 12" aria-hidden="true"><path d="M2 2h12M2 6h12M2 10h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>', 'Menü Taste'],
  ANSICHT: ['pille klein', '<svg viewBox="0 0 16 12" aria-hidden="true"><rect x="1.5" y="1.5" width="8.5" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="6" y="4.5" width="8.5" height="6" rx="1" fill="#1b1512" stroke="currentColor" stroke-width="1.5"/></svg>', 'Ansicht Taste'],
};
export function zeichen(n) { const z = ZEICHEN[n]; return z ? `<i class="pg ${z[0]}" role="img" aria-label="${z[2]}">${z[1]}</i>` : ''; }
const zeile = (...teile) => teile.map(t => Array.isArray(t) ? `<span>${t[0].split(' ').map(zeichen).join('')}${t[1]}</span>` : t).join('');

const STIL = `
.pg{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;font-style:normal;font-weight:700;font-size:.82em;line-height:1;height:1.7em;min-width:1.7em;margin:0 .32em 0 0;vertical-align:-.36em;color:#f4ead9;background:#1b1512;border:.12em solid rgba(244,234,217,.75);letter-spacing:0;text-shadow:none;flex:none}
.pg.rund{border-radius:50%}.pg.a{color:#8fe39a;border-color:#6fd07a}.pg.b{color:#ff9a8c;border-color:#ff6b5b}.pg.x{color:#9ccbff;border-color:#5aa9ff}.pg.y{color:#ffe08a;border-color:#ffd24a}
.pg.pille{border-radius:.5em;padding:0 .42em;font-size:.74em;height:1.85em}.pg.pille.zug{border-radius:.5em .5em .95em .95em}.pg.pille.klein{padding:0 .34em}.pg.pille svg{width:1.25em;height:.95em}
.pg.stick{border-radius:50%;box-shadow:0 0 0 .13em #1b1512,0 0 0 .24em rgba(244,234,217,.55);margin:0 .5em 0 .22em;font-size:.74em;height:1.6em;min-width:1.6em}.pg.stick.druck{background:#f4ead9;color:#1b1512}
.pg.kreuz{border:0;background:none;height:1.75em;min-width:1.75em}.pg.kreuz svg{width:1.75em;height:1.75em;display:block}
#padhilfe{position:fixed;left:0;right:0;margin:0 auto;width:fit-content;bottom:max(14px,env(safe-area-inset-bottom));z-index:5;display:none;gap:4px 16px;flex-wrap:wrap;justify-content:center;align-items:center;background:rgba(24,18,14,.6);border-radius:18px;padding:8px 18px;font-size:13px;letter-spacing:.02em;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);pointer-events:none;max-width:94vw;box-sizing:border-box;color:#f4ead9}
#padhilfe span{white-space:nowrap;display:inline-flex;align-items:center}#padhilfe em{font-style:normal;opacity:.8;font-variant-numeric:tabular-nums;white-space:nowrap}
body.pad #padhilfe{display:flex}body.pad #hilfe{display:none!important}body.pad.padstill #padhilfe{display:none}
body.pad,body.pad *{cursor:none!important}
body.pad #stick,body.pad #tasten{display:none!important}
body[data-zone=arsenal] #padhilfe{background:rgba(24,18,14,.78)}
#padmeld{position:fixed;left:50%;top:max(96px,calc(env(safe-area-inset-top) + 88px));transform:translateX(-50%);z-index:40;background:rgba(24,18,14,.88);color:#f4ead9;border:1px solid rgba(63,214,180,.6);border-radius:14px;padding:10px 18px;font-size:14px;line-height:1.4;max-width:min(560px,88vw);text-align:center;opacity:0;transition:opacity .3s;pointer-events:none;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
#padmeld.an{opacity:1}#padmeld span{display:inline-flex;align-items:center;margin:2px 10px;white-space:nowrap}
.padfokus{outline:3px solid #3fd6b4!important;outline-offset:2px;box-shadow:0 0 0 6px rgba(63,214,180,.22)!important}
#padf{position:fixed;inset:0;z-index:45;display:none;align-items:center;justify-content:center;background:rgba(10,8,6,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
#padf.an{display:flex}
#padf .kasten{width:min(980px,94vw);max-height:92vh;overflow:auto;box-sizing:border-box;background:rgba(24,18,14,.94);border:1px solid rgba(244,234,217,.22);border-radius:18px;padding:18px 22px 16px;color:#f4ead9;font-size:14px;overscroll-behavior:contain}
#padf h2{margin:0;font-size:19px;letter-spacing:.2em;font-weight:600;text-transform:uppercase}#padf .geraet{margin:4px 0 12px;font-size:12.5px;color:rgba(244,234,217,.62)}
#padf .spalten{display:grid;grid-template-columns:1.25fr 1fr;gap:18px 26px}@media(max-width:820px){#padf .spalten{grid-template-columns:1fr}}
#padf h3{margin:0 0 6px;font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;color:#e8a06a;font-weight:600}
#padf table{border-collapse:collapse;width:100%}#padf td{padding:4px 8px 4px 0;vertical-align:middle;border-top:1px solid rgba(244,234,217,.09);line-height:1.35}#padf td:first-child{white-space:nowrap;width:1%}
#padf .block+.block{margin-top:14px}
#padf .ein{display:flex;align-items:center;gap:10px;padding:5px 0;border-top:1px solid rgba(244,234,217,.09);min-height:38px}#padf .ein label{flex:1}
#padf .ein output{min-width:2.2em;text-align:right;font-variant-numeric:tabular-nums;opacity:.85}
#padf input[type=range]{width:42%;accent-color:#e8703a;height:26px}
#padf button{background:rgba(0,0,0,.28);color:#f4ead9;border:1px solid rgba(244,234,217,.3);border-radius:999px;padding:8px 16px;font-size:13.5px;font-family:inherit}
#padf button.an{background:#1d4744;border-color:#3fd6b4;color:#d8fff6;font-weight:600}
#padf .reihe{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}#padf .fuss{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;align-items:center}#padf .fuss em{font-style:normal;margin-left:auto;font-size:12.5px;opacity:.7}
#padf .klein{font-size:12.5px;color:rgba(244,234,217,.62);margin-top:8px;line-height:1.45}
body.padgross #kopf,body.padgross #modi,body.padgross #zeit,body.padgross #karte,body.padgross #buecher,body.padgross #sys,body.padgross #rede,body.padgross #schiffhinweis,body.padgross #zhinweis,body.padgross #wmun,body.padgross #winv,body.padgross #wmeld,body.padgross #wlade,body.padgross #kl,body.padgross #kw,body.padgross #ticker,body.padgross #padhilfe,body.padgross #padmeld,body.padgross #padf .kasten{zoom:var(--pz,1)}
body.padgross #modi{flex-wrap:wrap;justify-content:flex-end;max-width:calc(58vw / var(--pz,1))}
body.pad #zeit{display:none}body.pad[data-modus=iso] #zeit{display:flex;top:auto;bottom:max(62px,calc(env(safe-area-inset-bottom) + 54px))}body.padgross #ticker{top:112px}
body.pad #winv{bottom:max(62px,calc(env(safe-area-inset-bottom) + 54px))}body.pad #rede{bottom:max(108px,calc(env(safe-area-inset-bottom) + 100px))}body.pad #schiffhinweis{bottom:max(154px,calc(env(safe-area-inset-bottom) + 146px))}body.pad #zhinweis{bottom:max(154px,calc(env(safe-area-inset-bottom) + 146px))}
body.padgross #sys{top:12px;bottom:12px;right:12px}body.padgross #padf .kasten{max-height:calc(92vh / var(--pz,1));width:min(980px,calc(94vw / var(--pz,1)))}
body.padgross #padhilfe{max-width:calc(94vw / var(--pz,1))}body.padgross #padmeld{max-width:min(560px,calc(88vw / var(--pz,1)))}
@media(prefers-reduced-motion:reduce){#padmeld{transition:none}}
`;

// Belegung, eine Quelle fuer Fenster und Dokumentation: [Zeichen, zu Fuss, Uebersicht, Raumschiff]
export const BELEGUNG = [
  ['L', 'Laufen, je nach Ausschlag langsam bis zügig', 'Ansicht schieben', 'Steuern: zurückziehen hebt die Nase, links und rechts lenkt'],
  ['L3', 'Rennen an und aus', '', ''],
  ['R', 'Umsehen', 'Ansicht drehen', ''],
  ['R3', 'Ansicht wechseln: Third Person, First Person, im Haus auch Übersicht', 'Ansicht wechseln', ''],
  ['RT', 'Schießen, halten für Dauerfeuer. Ohne Waffe im Haus: Farbe', 'Näher heran', 'Schub'],
  ['LT', 'Zielen: engeres Sichtfeld, ruhiger, weniger Streuung', 'Weiter weg', 'Bremsen'],
  ['A', 'Springen', 'Zum Punkt in der Bildmitte laufen', ''],
  ['X', 'Aktion in der Nähe (Tür, Waffe, Agent, Regal, Raumschiff), sonst nachladen. Lange halten: Waffe zurücklegen', '', ''],
  ['Y', 'Nächste Waffe', '', ''],
  ['B', 'Abbrechen, Fenster schließen', 'Fenster schließen', 'Landen'],
  ['LB RB', 'Waffe zurück und vor', '', 'Rollen'],
  ['KREUZ', 'Waffe direkt: hoch 1, rechts 2, runter 3, links 4', '', ''],
  ['MENUE', 'Dieses Fenster', 'Dieses Fenster', 'Landen'],
  ['ANSICHT', 'Ton an und aus. Lange halten: Vollbild', 'Ton, Vollbild', 'Ton, Vollbild'],
];

// ctx: stick, blick, iso, isoKamera(), isoStopp(), ich, persCam, cv, schiff, farbe, modus(), spiel(), system(), gespraech, regel, qual { handheld, grenzen(max, min), effekt, strahlen, tiefe, unschaerfe, staubGeo }
export function starteGamepad(ctx) {
  const doc = document, body = doc.body;
  const ein = { ...STD }; try { Object.assign(ein, JSON.parse(lies(SPEICHER) || '{}')); } catch (e) { }
  const sichern = () => schreib(SPEICHER, JSON.stringify(ein));
  { const s = doc.createElement('style'); s.id = 'pad-stil'; s.textContent = STIL; doc.head.appendChild(s); }
  const neu = (tag, id, html = '') => { const e = doc.createElement(tag); if (id) e.id = id; e.innerHTML = html; body.appendChild(e); return e; };
  const hilfeEl = neu('div', 'padhilfe'), meldEl = neu('div', 'padmeld'), fenster = neu('div', 'padf'); meldEl.setAttribute('role', 'status');

  const pad = {
    ein, aktiv: false, verbunden: false, feuer: false, zielt: false, id: '', handheld: !!(ctx.qual && ctx.qual.handheld), handheldAuto: false,
    lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, letzteVibration: null, zielhilfe: { an: false, bremse: 1, ziel: null }, stand: {},
  };
  const jetzt = () => performance.now();
  let roh = null, alt = new Array(17).fill(false), druck = new Array(17).fill(false), neuDruck = new Array(17).fill(false), los = new Array(17).fill(false);
  const gehalten = {};       // Tasten, die der Controller gerade als Tastendruck haelt
  let rennt = false, xZeit = -1, xVerbraucht = false, ansichtZeit = -1, ansichtVerbraucht = false, wdhT = 0, wdhRicht = '', fokusEl = null, fokusFenster = null;
  let hilfeSchluessel = '', hilfeT = 0, altMun = null, altWaffe = null, altSprung = 0, altModus = '', altGeschosse = 0, vibBis = 0, vibStark = 0, sichtBasis = null, hudHaken = false, zonenHaken = false;
  let meldT = 0, vollWunsch = false, stickGeschrieben = false;

  // ---- Tastendruck auf dem Weg der Tastatur
  const tastenEreignis = (art, code) => window.dispatchEvent(new KeyboardEvent(art, { code, key: code, bubbles: true, cancelable: true }));
  const tippe = (code) => { tastenEreignis('keydown', code); tastenEreignis('keyup', code); };
  const halte = (code, an) => { if (!!gehalten[code] === !!an) return; gehalten[code] = !!an; tastenEreignis(an ? 'keydown' : 'keyup', code); };
  const lasseAlles = () => { for (const c in gehalten) halte(c, false); rennt = false; pad.feuer = false; if (stickGeschrieben) { ctx.stick.x = ctx.stick.y = 0; stickGeschrieben = false; } };

  // ---- Meldung
  function melde(html, ms = 3200) { meldEl.innerHTML = html; meldEl.classList.add('an'); meldT = jetzt() + ms; }

  // ---- Wer fuehrt: Controller oder Maus, Tastatur, Touch
  function fuehre(an) {
    if (pad.aktiv === an) return; pad.aktiv = an; body.classList.toggle('pad', an); if (!an) { lasseAlles(); setzeFokus(null); zielAus(); pad.zielhilfe.an = false; pad.zielhilfe.bremse = 1; pad.zielhilfe.ziel = null; } hilfeSchluessel = ''; groesse(); dekoriere();
  }
  addEventListener('keydown', (e) => { if (e.isTrusted) fuehre(false); }, true);
  addEventListener('pointerdown', (e) => { if (e.isTrusted) fuehre(false); if (vollWunsch && e.isTrusted) { vollWunsch = false; vollbild(true); } }, true);
  addEventListener('pointermove', (e) => { if (e.isTrusted && e.pointerType !== 'touch' && Math.abs(e.movementX) + Math.abs(e.movementY) > 3) fuehre(false); }, true);
  addEventListener('wheel', (e) => { if (e.isTrusted) fuehre(false); }, { capture: true, passive: true });
  addEventListener('gamepadconnected', (e) => { pad.verbunden = true; melde(zeile([`MENUE`, 'Controller verbunden. Belegung und Einstellungen'])); });
  addEventListener('gamepaddisconnected', () => { const g = lesePad(); if (!g) { pad.verbunden = false; fuehre(false); melde('Controller getrennt. Tastatur, Maus und Touch gehen weiter'); } });
  addEventListener('blur', lasseAlles);
  addEventListener('resize', () => groesse());

  // ---- grosse Anzeige: auf 8,8 Zoll sind 12 Pixel Schrift zu klein. Massstab aus der Breite (1280 breit ergibt 1,25, 2560 ohne Skalierung 2,5)
  function groesse() {
    const an = ein.gross && (pad.aktiv || pad.handheld) && innerWidth >= 900, z = klemm(Math.min(innerWidth / 1024, innerHeight / 640), 1, 2.6);
    body.classList.toggle('padgross', an && z > 1.04); body.style.setProperty('--pz', z.toFixed(3)); pad.massstab = an ? z : 1;
  }

  // ---- Vollbild
  function vollbild(an) {
    try { if (an === false || (an === undefined && doc.fullscreenElement)) { doc.exitFullscreen && doc.exitFullscreen(); return; }
      const p = doc.documentElement.requestFullscreen && doc.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (p && p.then) p.then(() => melde('Vollbild an')).catch(vollFehl); else if (!p) vollFehl(); } catch (e) { vollFehl(); }
  }
  function vollFehl() { vollWunsch = true; melde('Vollbild braucht eine Geste: einmal auf den Bildschirm tippen oder klicken, dann schaltet es ein', 5200); }

  // ---- Vibration: kurz und je Ereignis anders. Ein schwacher Impuls unterbricht keinen starken.
  const RUMMS = { schuss: [45, 0.5, 0.15], schwer: [60, 0.75, 0.4], dauer: [70, 0.22, 0.05], farbe: [35, 0.25, 0], treffer: [35, 0.35, 0], kopf: [80, 0.65, 0.25], schaden: [240, 0.8, 1], landung: [120, 0.2, 0.6], schiff: [380, 0.5, 0.85], tuer: [60, 0.2, 0.2] };
  function vibriere(art) {
    const r = RUMMS[art]; if (!r) return; const t = jetzt(), kraft = r[1] + r[2]; if (t < vibBis && kraft < vibStark * 0.5) return;
    pad.letzteVibration = { art, dauer: r[0], schwach: r[1], stark: r[2], zeit: t }; if (!ein.vib || !pad.aktiv) return; vibBis = t + r[0]; vibStark = kraft;
    const a = roh && roh.vibrationActuator; if (!a || !a.playEffect) return;
    try { const p = a.playEffect('dual-rumble', { startDelay: 0, duration: r[0], weakMagnitude: r[1], strongMagnitude: r[2] }); if (p && p.catch) p.catch(() => { }); } catch (e) { }
  }

  // ---- Zeichen in Hinweisen: aus "E: Tuer oeffnen" wird [X] Tuer oeffnen, bei Maus oder Tastatur wieder zurueck
  const DEKO = [['zhinweis', /^(?:E|F|G|Tippen): ?/, 'X'], ['rede', /^(?:E|F|G|Tippen): ?/, 'X'], ['schiffhinweis', /^(?:E|F|G|Tippen): ?/, 'X'], ['wmeld', /R: (?=Nachladen)/, 'X'], ['k_zu', /\s*\((?:E|Esc)\)$/, 'B'], ['b_zu', /\s*\((?:E|Esc)\)$/, 'B'], ['landen', /\s*\(L\)$/, 'B']];
  const sicher = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function dekoriere() {
    for (const [id, muster, z] of DEKO) {
      const el = doc.getElementById(id); if (!el) continue; const hat = !!el.querySelector('.pg');
      if (pad.aktiv && !hat) { const t = el.textContent; if (!muster.test(t)) continue; el.dataset.padText = t; const m = t.match(muster), vorn = t.slice(0, m.index), hinten = t.slice(m.index + m[0].length); el.innerHTML = /\$$/.test(muster.source) ? sicher(vorn) + ' ' + zeichen(z) : sicher(vorn) + zeichen(z) + sicher(hinten); }
      else if (!pad.aktiv && hat && el.dataset.padText !== undefined) { el.textContent = el.dataset.padText; delete el.dataset.padText; }
    }
  }

  // ---- Hilfezeile unten
  function hilfe(m, sp, imFenster) {
    const zone = body.dataset.zone || 'atlas', bew = !!(sp && sp.bewaffnet), flug = m === 'flug'; let k = m + zone + bew + imFenster;
    if (flug) { const t = jetzt(); if (t - hilfeT > 250) { hilfeT = t; k += Math.round(t / 250); } else return; }
    if (k === hilfeSchluessel) return; hilfeSchluessel = k; let h;
    if (imFenster) h = zeile(['KREUZ', 'wählen'], ['A', 'bestätigen'], ['R', 'blättern'], ['B', 'schließen']);
    else if (flug) { const s = ctx.schiff; h = zeile(['L', 'steuern'], ['RT', 'Schub'], ['LT', 'bremsen'], ['LB RB', 'rollen'], ['B', 'landen']) + `<em>${Math.round(s.vel.length() * 3.6)} km/h, Höhe ${Math.round(s.pos.y + 60)} m</em>`; }
    else if (m === 'iso') h = zeile(['L', 'schieben'], ['R', 'drehen'], ['LT RT', 'zoomen'], ['A', 'hinlaufen'], ['R3', 'Ansicht'], ['MENUE', 'Belegung']);
    else if (bew) h = zeile(['RT', 'schießen'], ['LT', 'zielen'], ['X', 'nachladen'], ['Y', 'Waffe'], ['A', 'springen'], ['R3', 'Ansicht'], ['MENUE', 'Belegung']);
    else h = zeile(['L', 'laufen'], ['L3', 'rennen'], ['R', 'umsehen'], ['A', 'springen'], ['X', 'Aktion'], ...(m === 'fp' && zone === 'atlas' ? [['RT', 'Farbe']] : []), ['R3', 'Ansicht'], ['MENUE', 'Belegung']);
    hilfeEl.innerHTML = h;
  }

  // ---- Belegungsfenster mit Einstellungen
  function baueFenster() {
    const zeilen = BELEGUNG.map(([z, fuss, iso, flug]) => `<tr><td>${z.split(' ').map(zeichen).join('')}</td><td>${fuss}${iso ? `<div class="klein" style="margin:2px 0 0">Übersicht: ${iso}</div>` : ''}${flug ? `<div class="klein" style="margin:2px 0 0">Raumschiff: ${flug}</div>` : ''}</td></tr>`).join('');
    const schalter = (k, text) => `<div class="ein"><label>${text}</label><button data-s="${k}"></button></div>`;
    const regler = (k, text) => `<div class="ein"><label>${text}</label><input type="range" min="1" max="10" step="1" data-r="${k}" aria-label="${text}"><output></output></div>`;
    fenster.innerHTML = `<div class="kasten" role="dialog" aria-label="Controller Belegung und Einstellungen"><h2>Controller</h2><div class="geraet"></div><div class="spalten">
      <div><h3>Belegung</h3><table>${zeilen}</table><div class="klein">In Fenstern (Agenten Karte, Bücher, Systemübersicht): ${zeichen('KREUZ')} wählen, ${zeichen('A')} bestätigen, ${zeichen('R')} blättern, ${zeichen('B')} schließen.</div></div>
      <div><div class="block"><h3>Einstellungen</h3>${regler('h', 'Blick waagerecht')}${regler('v', 'Blick senkrecht')}${schalter('umY', 'Senkrecht umkehren')}${schalter('umX', 'Waagerecht umkehren')}${schalter('vib', 'Vibration')}${schalter('hilfe', 'Zielhilfe (nur Controller, nur Wüste)')}${schalter('gross', 'Große Anzeige')}
        <div class="ein"><label>Qualität</label><button data-q="1"></button></div><div class="klein qtext"></div></div>
      <div class="block"><h3>Öffnen</h3><div class="reihe"><button data-o="s_agenten">Agenten</button><button data-o="s_skills">Skills</button><button data-o="s_tools">Tools</button><button data-o="voll">Vollbild</button><button data-o="std">Standard</button></div></div></div>
      </div><div class="fuss"><button data-o="zu">Schließen ${zeichen('B')}</button><em>Gespeichert in diesem Browser</em></div></div>`;
    fenster.addEventListener('click', (e) => {
      if (e.target === fenster) { schliesse(); return; } const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.s) { ein[b.dataset.s] = !ein[b.dataset.s]; sichern(); groesse(); }
      else if (b.dataset.q) { const w = lies(QUAL), n = w === 'handheld' ? 'voll' : w === 'voll' ? null : 'handheld'; schreib(QUAL, n); if (n === 'handheld') spare(false); }
      else if (b.dataset.o === 'zu') { schliesse(); return; } else if (b.dataset.o === 'voll') vollbild(); else if (b.dataset.o === 'std') { Object.assign(ein, STD); sichern(); groesse(); }
      else if (b.dataset.o) { const k = doc.getElementById(b.dataset.o); schliesse(); if (k) k.click(); return; }
      zeige();
    });
    fenster.addEventListener('input', (e) => { const r = e.target.dataset && e.target.dataset.r; if (r) { ein[r] = +e.target.value; sichern(); zeige(); } });
    for (const ev of ['pointerdown', 'pointerup', 'wheel']) fenster.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  }
  function zeige() {
    for (const b of fenster.querySelectorAll('[data-s]')) { const an = !!ein[b.dataset.s]; b.textContent = an ? 'An' : 'Aus'; b.classList.toggle('an', an); }
    for (const r of fenster.querySelectorAll('[data-r]')) { r.value = ein[r.dataset.r]; r.nextElementSibling.textContent = ein[r.dataset.r]; }
    const w = lies(QUAL), q = fenster.querySelector('[data-q]'); q.textContent = w === 'handheld' ? 'Handheld' : w === 'voll' ? 'Voll' : 'Automatisch'; q.classList.toggle('an', w === 'handheld');
    fenster.querySelector('.qtext').textContent = pad.handheld ? 'Handheld Stufe läuft' + (ctx.qual && ctx.qual.handheld ? '.' : ' mit den Einsparungen, die ohne Neuladen gehen. Alles greift nach dem Neuladen.') : w === 'voll' ? 'Volle Grafik, die Automatik ist aus.' : 'Die Auflösung regelt sich selbst. Reicht das nicht, schaltet sich die Handheld Stufe ein.';
    fenster.querySelector('.geraet').textContent = pad.id ? 'Verbunden: ' + pad.id : 'Kein Controller erkannt. Eine Taste am Controller drücken.';
  }
  function oeffne() { if (!fenster.firstChild) baueFenster(); zeige(); fenster.classList.add('an'); pad.offen = true; lasseAlles(); }
  function schliesse() { fenster.classList.remove('an'); pad.offen = false; setzeFokus(null); }

  // ---- Fenster mit Steuerkreuz bedienen
  function offenesFenster() {
    if (pad.offen) return fenster.firstChild; const sys = doc.getElementById('sys'); if (sys && sys.style.display === 'flex') return sys;
    for (const id of ['buecher', 'karte']) { const e = doc.getElementById(id); if (e && e.style.display === 'block') return e; } return null;
  }
  const waehlbar = (f) => [...f.querySelectorAll('button, input, select, [role=button]')].filter(e => !e.disabled && e.offsetParent !== null && e.getClientRects().length);
  function setzeFokus(e) { if (fokusEl === e) return; if (fokusEl) fokusEl.classList.remove('padfokus'); fokusEl = e; if (e) { e.classList.add('padfokus'); if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  function fokusBewege(f, richt) {
    const liste = waehlbar(f); if (!liste.length) return; if (!fokusEl || !liste.includes(fokusEl)) { setzeFokus(liste[0]); return; }
    if (fokusEl.type === 'range' && (richt === 'l' || richt === 're')) { const r = fokusEl; r.value = klemm(+r.value + (richt === 're' ? 1 : -1) * (+r.step || 1), +r.min, +r.max); r.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const a = fokusEl.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best = null, bw = Infinity;
    for (const e of liste) { if (e === fokusEl) continue; const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
      const vor = richt === 'h' ? -dy : richt === 'r' ? dy : richt === 'l' ? -dx : dx, quer = richt === 'h' || richt === 'r' ? Math.abs(dx) : Math.abs(dy); if (vor < 4) continue;
      const w = vor + quer * 2.2; if (w < bw) { bw = w; best = e; } }
    if (!best && (richt === 'h' || richt === 'r')) { const i = liste.indexOf(fokusEl); best = liste[klemm(i + (richt === 'r' ? 1 : -1), 0, liste.length - 1)]; }       // Liste laenger als das Fenster: in der Reihenfolge weiter
    if (best) setzeFokus(best);
  }
  function fensterEingabe(f, dt) {
    if (f !== fokusFenster) { fokusFenster = f; setzeFokus(null); } const liste = waehlbar(f); if (fokusEl && !liste.includes(fokusEl)) setzeFokus(null); if (!fokusEl && liste.length) setzeFokus(liste.find(e => (e.tagName === 'BUTTON' || e.type === 'range') && !/zu|schlie/i.test(e.className + e.id + e.textContent)) || liste[0]);
    let richt = neuDruck[K.HOCH] ? 'h' : neuDruck[K.RUNTER] ? 'r' : neuDruck[K.LINKS] ? 'l' : neuDruck[K.RECHTS] ? 're' : '';
    const sr = Math.abs(pad.lx) > 0.6 ? (pad.lx > 0 ? 're' : 'l') : Math.abs(pad.ly) > 0.6 ? (pad.ly > 0 ? 'r' : 'h') : druck[K.HOCH] ? 'h' : druck[K.RUNTER] ? 'r' : druck[K.LINKS] ? 'l' : druck[K.RECHTS] ? 're' : '';       // Stick und gehaltenes Kreuz wiederholen
    if (!sr) { wdhRicht = ''; } else if (sr !== wdhRicht) { wdhRicht = sr; wdhT = 0.34; if (!richt) richt = sr; } else { wdhT -= dt; if (wdhT <= 0) { wdhT = 0.11; richt = sr; } }
    if (richt) fokusBewege(f, richt);
    if (Math.abs(pad.ry) > 0.01) { const s = f.querySelector('.liste') || (f.scrollHeight > f.clientHeight + 2 ? f : f.querySelector('.kasten')) || f; s.scrollTop += pad.ry * 900 * dt; }
    if (neuDruck[K.A] && fokusEl) { if (fokusEl.tagName === 'INPUT' && fokusEl.type !== 'range') fokusEl.focus(); else fokusEl.click(); }
    if (neuDruck[K.B] || (neuDruck[K.MENUE] && pad.offen)) { if (pad.offen) schliesse(); else { if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur(); tippe('Escape'); } }
    else if (neuDruck[K.MENUE]) oeffne();
  }

  // ---- Aktion in der Naehe: derselbe Hinweis, den man am Handy antippt
  const sichtbar = (id) => { const e = doc.getElementById(id); return e && e.style.display === 'block' ? e : null; };
  function aktionDa() { return sichtbar('zhinweis') || sichtbar('schiffhinweis') || sichtbar('rede'); }
  function aktion() {
    const e = aktionDa(); if (!e) return false;
    if (e.id === 'zhinweis') e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 990, pointerType: 'touch' })); else e.click();
    vibriere('tuer'); return true;
  }

  // ---- Zielen: engeres Sichtfeld, langsamer Blick, kleinere Streuung, langsamer Schritt (dadurch wiegt die Waffe weniger)
  let zielMass = 0;
  function zielen(an, dt) {
    const sp = ctx.spiel(), W = sp && sp.waffen; zielMass += ((an ? 1 : 0) - zielMass) * (1 - Math.exp(-dt * 14)); if (zielMass < 0.002) zielMass = 0; pad.zielt = an; if (!W) return;
    if (sichtBasis === null && typeof W.sichtBasis === 'number') sichtBasis = W.sichtBasis; if (sichtBasis === null) return;
    W.sichtBasis = sichtBasis - 16 * zielMass;
    if (an && W.akt && W.akt.def && W.akt.def.werte && W.akt.def.werte.streu) { const eng = W.akt.def.werte.streu[0] * 0.45; if (W.streu > eng) W.streu += (eng - W.streu) * (1 - Math.exp(-dt * 10)); }
  }

  function zielAus() { zielMass = 0; pad.zielt = false; const sp = ctx.spiel(), W = sp && sp.waffen; if (W && sichtBasis !== null) W.sichtBasis = sichtBasis; }
  // ---- Zielhilfe: nur Controller, nur gegen Gegner in der Wueste. Ueber einem Ziel wird der Blick langsamer, bei Bewegung zieht er sanft mit.
  function zielhilfe(dt, eingabe) {
    const Z = pad.zielhilfe; Z.bremse = 1; Z.ziel = null; Z.an = false; const sp = ctx.spiel(); if (!ein.hilfe || !pad.aktiv || !sp || !sp.bewaffnet || !sp.zonen || !sp.zonen.aktiv || sp.zonen.aktiv.name !== 'wueste') return;
    const ziele = sp.zonen.aktiv.ziele; if (!ziele || !ziele.length) return; Z.an = true; const kp = ctx.persCam.position, b = ctx.blick; let best = null, bf = Infinity, by = 0, bn = 0, bk = 0;
    for (const z of ziele) { const o = z.ort; if (!o) continue; const dx = o.x - kp.x, dy = o.y - kp.y, dz = o.z - kp.z, ab = Math.hypot(dx, dy, dz); if (ab < 1.2 || ab > 55) continue;
      const fy = winkel(Math.atan2(-dx, -dz) - b.gier), fn = Math.asin(klemm(dy / ab, -1, 1)) - b.neig, f = Math.hypot(fy, fn), kegel = Math.atan((z.radius || 0.5) * 1.5 / ab) + 0.05; if (f < kegel && f / kegel < bf) { bf = f / kegel; best = z; by = fy; bn = fn; bk = kegel; } }
    if (!best) return; Z.ziel = best; const nah = 1 - bf;       // 1 = genau drauf, 0 = am Rand des Kegels
    Z.bremse = 1 - 0.42 * Math.min(1, nah * 1.6);
    if (eingabe > 0.08) { const zug = (1 - Math.exp(-dt * 2.6)) * Math.min(1, eingabe * 1.5) * (0.35 + 0.65 * nah) * (pad.zielt ? 1.25 : 1); b.gier += by * zug; b.neig = klemm(b.neig + bn * zug * 0.7, -1.2, 1.2); }
  }

  // ---- Sparstufe Handheld: was ohne Neuladen geht. Der volle Umfang (weniger Zombies, weniger Teilchen, kein Spiegelboden, kleinere Schatten) haengt am Start, main.js liest dafuer handheldVorwahl().
  function spare(auto) {
    const q = ctx.qual; if (!q || pad.handheld) return; pad.handheld = true; pad.handheldAuto = !!auto; body.dataset.qualitaet = 'handheld';
    try { q.grenzen(Math.min(q.max(), 1.1), 0.55); q.effekt.max = Math.min(q.effekt.max, 0.6); q.effekt.min = Math.min(q.effekt.min, 0.32); q.effekt.pr = Math.min(q.effekt.pr, q.effekt.max);
      q.strahlen.mat.uniforms.uSchritte.value = 14; q.tiefe.mat.uniforms.uTaps.value = 5; q.unschaerfe.mat.uniforms.uTaps.value = 9; q.staubGeo.setDrawRange(0, Math.min(500, q.staubGeo.attributes.position.count)); } catch (e) { console.warn('Handheld Stufe unvollständig:', e); }
    zonenSparen(); if (auto) { if (lies(QUAL) !== 'voll') schreib(QUAL, 'handheld'); melde('Handheld Stufe eingeschaltet: das Bild lief zu langsam. Nach dem Neuladen greift sie ganz', 5200); } groesse();
  }
  function zonenSparen() {       // Halle und Wueste: Bloom in einem Drittel statt der halben Aufloesung, weniger Zombies im Vorrat, solange er noch nicht gefuellt ist
    const sp = ctx.spiel(); if (!sp || !pad.handheld) return; const Z = sp.zonen;
    if (Z && Z.bloom && !zonenHaken) { zonenHaken = true; const g = Z.groesse.bind(Z); Z.groesse = () => { g(); try { Z.bloom.setSize(Math.ceil(innerWidth * 0.3), Math.ceil(innerHeight * 0.3)); } catch (e) { } }; Z.groesse(); }
    const G = sp.wueste && sp.wueste.gegner; if (G && G.N > 22 && G.liste.length <= 22) G.N = 22;
  }
  const lang = { n: 0, ms: 0, voll: 0 };
  function automatik(dtRoh) {       // nur echte Bilder zaehlen: ueber 100 ms ist das Fenster verdeckt oder gedrosselt, kein langsamer Rechner
    if (pad.handheld || !ctx.qual || !ctx.regel || lies(QUAL) === 'voll' || ctx.qual.voll || doc.visibilityState !== 'visible') return; const ms = dtRoh * 1000; if (!(ms > 0 && ms < 100)) return;
    lang.n++; lang.ms += ms; if (lang.n < 120) return; const mittel = lang.ms / lang.n; lang.n = 0; lang.ms = 0;
    const unten = ctx.regel.pr <= ctx.qual.min() + 0.011; lang.voll = unten && mittel > 21 ? lang.voll + 1 : 0; pad.stand.mittel = mittel; if (lang.voll >= 3) spare(true);
  }

  // ---- Haken fuer die Vibration: Treffer und Schaden melden sich ueber die Anzeige, der Schuss ueber die Munition
  function haken(sp) {
    if (hudHaken || !sp || !sp.hud) return; hudHaken = true; const H = sp.hud;
    if (H.treffer) { const t = H.treffer.bind(H); H.treffer = (r, leise) => { if (r) { if (r.tot || r.kopf) vibriere('kopf'); else if (!leise && !r.leise) vibriere('treffer'); } return t(r, leise); }; }
    if (H.schaden) { const s = H.schaden.bind(H); H.schaden = (w) => { vibriere('schaden'); return s(w); }; }
  }

  function lesePad() { let liste = []; try { liste = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { } let erst = null; for (const g of liste) { if (!g || g.connected === false) continue; if (g.mapping === 'standard') return g; if (!erst) erst = g; } return erst; }

  // ------------------------------------------------------------------ jedes Bild
  pad.update = (dtRoh) => {
    const dt = Math.min(Math.max(dtRoh, 0), 0.05), t = jetzt(); automatik(dtRoh); if (meldT && t > meldT) { meldT = 0; meldEl.classList.remove('an'); }
    const sp = ctx.spiel(), m = ctx.modus(); haken(sp); if (pad.handheld) zonenSparen();
    roh = lesePad(); if (!roh) { if (pad.verbunden) { pad.verbunden = false; fuehre(false); } return; }
    if (!pad.verbunden || pad.id !== roh.id) { pad.verbunden = true; pad.id = roh.id || 'Controller'; }
    const ax = roh.axes || [], bt = roh.buttons || []; const wert = (i) => { const b = bt[i]; return b ? (typeof b === 'number' ? b : (b.value || (b.pressed ? 1 : 0))) : 0; };
    for (let i = 0; i < 17; i++) { const an = i === K.RT || i === K.LT ? wert(i) >= (alt[i] ? RT_AUS : RT_AN) : !!(bt[i] && (bt[i].pressed || bt[i].value > 0.5)); neuDruck[i] = an && !alt[i]; los[i] = !an && alt[i]; druck[i] = an; alt[i] = an; }
    const L = totzone(ax[0] || 0, ax[1] || 0), R = totzone(ax[2] || 0, ax[3] || 0, TOT, KURVE); pad.lx = L[0]; pad.ly = L[1]; pad.rx = R[0]; pad.ry = R[1]; pad.lt = wert(K.LT); pad.rt = wert(K.RT);
    // fuehrt der Controller? Jede Taste und jeder deutliche Ausschlag uebernimmt
    if (!pad.aktiv && (druck.some(Boolean) || L[2] > 0.25 || R[2] > 0.1)) { fuehre(true); if (!pad.begruesst) { pad.begruesst = true; melde(zeile(['MENUE', 'Belegung und Einstellungen'], ['ANSICHT', 'lange halten: Vollbild']), 4200); } }
    if (!pad.aktiv) return;
    dekoriere();
    // Ansicht Taste: kurz Ton, lange Vollbild. Gilt ueberall.
    if (neuDruck[K.ANSICHT]) { ansichtZeit = t; ansichtVerbraucht = false; } if (druck[K.ANSICHT] && !ansichtVerbraucht && t - ansichtZeit > 650) { ansichtVerbraucht = true; vollbild(); }
    if (los[K.ANSICHT] && !ansichtVerbraucht) { const k = doc.getElementById('ton'); if (k) k.click(); }

    const f = offenesFenster(); hilfe(m, sp, !!f);
    if (f) { lasseAlles(); zielen(false, dt); fensterEingabe(f, dt); altSprung = ctx.ich.sprungH; altModus = m; return; }
    if (fokusFenster) { fokusFenster = null; setzeFokus(null); }

    if (m === 'flug') {       // Raumschiff: derselbe Stick wie am Handy, Schub, Bremse und Rollen als Tasten
      if (ctx.stick.id === null || ctx.stick.id === undefined) { ctx.stick.x = pad.lx; ctx.stick.y = pad.ly; stickGeschrieben = true; }
      halte('ShiftLeft', pad.rt > 0.25); halte('Space', pad.lt > 0.25); halte('KeyQ', druck[K.LB]); halte('KeyE', druck[K.RB]); pad.feuer = false; zielen(false, dt);
      if (neuDruck[K.B] || neuDruck[K.MENUE]) tippe('KeyL');
    } else if (m === 'iso') {       // Uebersicht: schieben, drehen, zoomen, hinlaufen
      for (const c of ['ShiftLeft', 'Space', 'KeyQ', 'KeyE']) halte(c, false); pad.feuer = false; rennt = false; zielen(false, dt); if (stickGeschrieben) { ctx.stick.x = ctx.stick.y = 0; stickGeschrieben = false; }
      const iso = ctx.iso, zoom = pad.lt - pad.rt;
      if (L[2] > 0 || R[2] > 0 || Math.abs(zoom) > 0.08) {
        ctx.isoStopp(); const fx = -Math.cos(iso.az), fz = Math.sin(iso.az), s = iso.hoehe * 0.75 * dt;
        iso.ziel.x = klemm(iso.ziel.x + (-fz * pad.lx + fx * -pad.ly) * s, -30, 70); iso.ziel.z = klemm(iso.ziel.z + (fx * pad.lx + fz * -pad.ly) * s, -70, 30);
        iso.az -= pad.rx * (ein.umX ? -1 : 1) * 1.7 * dt; iso.el = klemm(iso.el + pad.ry * (ein.umY ? -1 : 1) * 1.0 * dt, 0.04, 1.5);
        if (Math.abs(zoom) > 0.08) iso.hoehe = klemm(iso.hoehe * Math.exp(zoom * 1.3 * dt), iso.min, iso.max); ctx.isoKamera();
      }
      if (neuDruck[K.A]) { const x = innerWidth / 2, y = innerHeight / 2, o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 991, pointerType: 'mouse' }; ctx.cv.dispatchEvent(new PointerEvent('pointerdown', o)); ctx.cv.dispatchEvent(new PointerEvent('pointerup', o)); }
      if (neuDruck[K.R3]) tippe('KeyV'); if (neuDruck[K.MENUE]) oeffne(); if (neuDruck[K.X]) aktion();
    } else {       // zu Fuss, Third und First Person
      for (const c of ['KeyQ', 'KeyE']) halte(c, false);
      const bew = !!(sp && sp.bewaffnet), ziel = bew && pad.lt >= RT_AN; zielen(ziel, dt);
      // Laufen: analog. Voll ausgelenkt ist zuegiges Gehen (0,9, die Schwelle zum Rennen liegt in main.js bei 0,94), rennen nur mit L3
      if (ctx.stick.id === null || ctx.stick.id === undefined) { const g = L[2] > 0 ? (0.15 + 0.75 * L[2]) * (ziel ? 0.6 : 1) / L[2] : 0; ctx.stick.x = pad.lx * g; ctx.stick.y = pad.ly * g; stickGeschrieben = true; }
      if (neuDruck[K.L3]) rennt = !rennt; if (L[2] < 0.2 || ziel) rennt = false; halte('ShiftLeft', rennt);
      // Umsehen
      zielhilfe(dt, Math.max(L[2], R[2]));
      if (R[2] > 0) { const b = ctx.blick, k = (ziel ? 0.55 : 1) * pad.zielhilfe.bremse; b.gier -= pad.rx * (ein.umX ? -1 : 1) * (0.9 + ein.h * 0.42) * k * dt; b.neig = klemm(b.neig - pad.ry * (ein.umY ? -1 : 1) * (0.6 + ein.v * 0.28) * k * dt, -1.2, 1.2); }
      pad.feuer = druck[K.RT];
      halte('Space', druck[K.A]);
      // X: Aktion in der Naehe, sonst nachladen. Lange halten legt die Waffe zurueck.
      if (neuDruck[K.X]) { xZeit = t; xVerbraucht = aktion(); if (!xVerbraucht && bew) tippe('KeyR'); }
      if (druck[K.X] && !xVerbraucht && bew && t - xZeit > 600) { xVerbraucht = true; const W = sp.waffen, w = W.akt || W.wunsch; if (w) { W.lege(w); melde('Waffe zurückgelegt', 1600); } }
      if (bew || (sp && sp.waffen)) { const W = sp.waffen; if (neuDruck[K.Y] || neuDruck[K.RB]) W.weiter(1); if (neuDruck[K.LB]) W.weiter(-1); }
      if (neuDruck[K.HOCH]) tippe('Digit1'); if (neuDruck[K.RECHTS]) tippe('Digit2'); if (neuDruck[K.RUNTER]) tippe('Digit3'); if (neuDruck[K.LINKS]) tippe('Digit4');
      if (neuDruck[K.R3]) tippe('KeyV'); if (neuDruck[K.MENUE]) oeffne();
    }

    // Vibration aus dem Spielgeschehen
    const W = sp && sp.waffen, a = W && W.akt;
    if (a && a === altWaffe && altMun !== null && a.mun < altMun - 1e-6) { const art = a.def.schussart; vibriere(art === 'flamme' || art === 'strahl' ? 'dauer' : art === 'einzel' ? 'schwer' : 'schuss'); }
    altWaffe = a || null; altMun = a ? a.mun : null;
    const gz = ctx.farbe && ctx.farbe.geschosse ? ctx.farbe.geschosse.length : 0; if (gz > altGeschosse) vibriere('farbe'); altGeschosse = gz;
    if (altSprung > 0 && ctx.ich.sprungH === 0) vibriere('landung'); altSprung = ctx.ich.sprungH;
    if (altModus === 'flug' && m !== 'flug') vibriere('schiff'); altModus = m;
  };

  pad.oeffne = oeffne; pad.schliesse = schliesse; pad.vollbild = vollbild; pad.vibriere = vibriere; pad.spare = spare; pad.melde = melde; pad.zeichen = zeichen; pad.fuehre = fuehre;
  groesse(); if (pad.handheld) { body.dataset.qualitaet = 'handheld'; }
  return pad;
}
