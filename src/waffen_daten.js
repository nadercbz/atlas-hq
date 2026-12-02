// Vorlaeufige Waffendaten (Phase 1, PLAN_ARSENAL.md). Die echte Liste gehoert dem Waffen Agenten: assets/waffen/waffen.json.
// Sobald sie existiert, ueberschreibt sie je id die Felder name, glb, schussart, teile, masse, nachladen (und alles weitere, was dort steht).
// Was hier zusaetzlich steht, sind Spielwerte (werte, rueck, halt, kreuz, ton) und der Platzhalter aus Grundformen (form, punkte, achsen).
// Raum der Waffe wie im Vertrag: Meter, Y oben, Lauf zeigt nach -Z, Ursprung am Griff der rechten Hand.
//
// schussart: einzel | dauer | rotation | flamme | strahl
// werte:   magazin, kadenz (Schuss je Minute), schaden (je Schuss, bei flamme und strahl je Sekunde), reichweite (m), streu [Grad Ruhe, Grad Zuwachs je Schuss, Grad max],
//          verbrauch (je Sekunde, flamme und strahl), anlauf (s, rotation), kegel (Grad, flamme), hitze [auf je s, ab je s], durchdringt (strahl), ladeZeit (s)
// rueck:   Feder der Waffe im Bild. z = Stoss nach hinten (m), y = nach oben (m), kipp = Muendung hoch (rad), seite = zufaellig seitlich (rad), roll (rad),
//          kamera = Blick wandert hoch (rad je Schuss), bleibt = Anteil, der nicht zurueckkommt, sicht = Sichtfeld Impuls (Grad), hart = Federhaerte, daempf
// halt:    Lage im Bild der Ich Ansicht [x, y, z] und Drehung [x, y, z], zwei = Langwaffe (linke Hand am Vorderschaft), lade = { ort, dreh } Zusatz beim Nachladen
// haende:  je Hand ort (Mitte der Handflaeche, rechts ab Ursprung, links ab griff_l), finger und palme (Richtungen im Waffenraum), arm (Richtung des Unterarms), pose (Fingerglieder in Bogenmass).
//          lade = linke Hand, waehrend sie das Magazin fuehrt. Standard und Erklaerung: HAENDE in waffen.js
// tp:      Third Person, Standard und Erklaerung: TP in waffen.js
// form:    Platzhalter. Je Eintrag [teil, art, masse, ort, optionen]. art q = Quader [x, y, z], z = Zylinder [radius, laenge] entlang Z.
//          optionen: r = Drehung [x, y, z], f = Farbe, m = Metall 0..1, g = Rauheit, e = Leuchtfarbe
// achsen:  Drehpunkt je beweglichem Teil (Objekt Ursprung, wie ihn das echte Modell mitbringt)
const S = '#2b2d31', G = '#8d9096', W = '#e9eaec', M = '#c9a24a';

export const WAFFEN = [
  {
    id: 'falke', name: 'Falke', art: 'Pistole', glb: 'falke.glb', schussart: 'einzel', nachladen: 'magazin', masse: 0.2, platz: 1,
    teile: ['koerper', 'magazin', 'verschluss', 'abzug'],
    werte: { magazin: 12, kadenz: 400, schaden: 34, reichweite: 90, streu: [0.15, 0.9, 3.2], ladeZeit: 1.55 },
    rueck: { z: 0.05, y: 0.012, kipp: 0.2, seite: 0.035, roll: 0.05, kamera: 0.022, bleibt: 0.12, sicht: 0.9, hart: 210, daempf: 17 },
    halt: { ort: [0.14, -0.16, -0.42], dreh: [0.03, 0.05, 0.0], zwei: false, renn: [0.06, -0.09, 0.02], lade: { ort: [-0.04, 0.06, 0.0], dreh: [0.32, 0.22, -0.42] } },
    haende: { r: { ort: [0.016, -0.01, -0.005], finger: [0, -0.2, -1], palme: [-1, 0, 0], arm: [0.3, -0.45, 0.8], pose: { index: [0.2, 0.95, 0.5] } },
      l: { ort: [-0.019, -0.004, -0.004], finger: [0, -0.45, -0.9], palme: [1, 0, 0], arm: [-0.4, -0.5, 0.75], pose: { index: [1.2, 1.3, 0.7], middle: [1.25, 1.35, 0.7], ring: [1.3, 1.4, 0.75], pinky: [1.35, 1.45, 0.8] } } },
    kreuz: 'linien', huelse: [0.008, 0.019], blitz: 0.16, verschlussWeg: 0.042, verschlussOffen: true,
    ton: { hoch: 1500, tief: 150, lang: 0.11, laut: 0.75 },
    achsen: { magazin: [0, -0.03, 0.012], verschluss: [0, 0.088, -0.03], abzug: [0, 0.03, -0.034] },
    punkte: { muendung: [0, 0.088, -0.142], huelse: [0.018, 0.097, -0.02], visier: [0, 0.112, 0.05], griff_l: [-0.012, -0.03, -0.012] },
    form: [
      ['koerper', 'q', [0.03, 0.105, 0.046], [0, -0.012, 0.012], { r: [0.19, 0, 0], f: S, g: 0.7 }], ['koerper', 'q', [0.029, 0.03, 0.172], [0, 0.056, -0.05], { f: S, g: 0.55, m: 0.3 }],
      ['koerper', 'q', [0.006, 0.006, 0.05], [0, 0.018, -0.045], { f: S }], ['koerper', 'q', [0.006, 0.028, 0.006], [0, 0.03, -0.07], { f: S }], ['koerper', 'z', [0.0065, 0.02], [0, 0.088, -0.135], { f: '#111', m: 0.9 }],
      ['verschluss', 'q', [0.031, 0.034, 0.19], [0, 0, -0.012], { f: W, g: 0.32, m: 0.55 }], ['verschluss', 'q', [0.008, 0.008, 0.012], [0, 0.021, 0.07], { f: S }], ['verschluss', 'q', [0.005, 0.008, 0.006], [0, 0.021, -0.1], { f: '#ff6a3a', e: '#ff4a1a' }],
      ['magazin', 'q', [0.022, 0.1, 0.034], [0, 0.0, -0.002], { r: [0.19, 0, 0], f: G, m: 0.8, g: 0.35 }], ['magazin', 'q', [0.027, 0.012, 0.042], [0, -0.05, 0.008], { r: [0.19, 0, 0], f: S }],
      ['abzug', 'q', [0.007, 0.024, 0.008], [0, -0.01, 0], { r: [-0.25, 0, 0], f: M, m: 1, g: 0.3 }],
    ],
  },
  {
    id: 'atlas7', name: 'Atlas 7', art: 'Sturmgewehr', glb: 'atlas7.glb', schussart: 'dauer', nachladen: 'magazin', masse: 0.86, platz: 2,
    teile: ['koerper', 'magazin', 'verschluss', 'abzug'],
    werte: { magazin: 30, kadenz: 660, schaden: 22, reichweite: 120, streu: [0.3, 0.42, 3.4], ladeZeit: 2.3 },
    rueck: { z: 0.034, y: 0.006, kipp: 0.075, seite: 0.028, roll: 0.03, kamera: 0.0105, bleibt: 0.55, sicht: 0.55, hart: 260, daempf: 20 },
    halt: { ort: [0.15, -0.2, -0.52], dreh: [0.0, 0.03, 0.0], zwei: true, renn: [0.05, -0.1, 0.04] },
    haende: { r: { ort: [0.016, -0.01, -0.005], finger: [0, -0.2, -1], palme: [-1, 0, 0], arm: [0.4, -0.5, 0.75], pose: { index: [0.2, 0.95, 0.5] } },
      l: { ort: [0, 0, 0], finger: [0.6, 0.1, -0.8], palme: [0.1, 1, 0], arm: [-0.5, -0.55, 0.65] } },
    kreuz: 'linien', huelse: [0.006, 0.03], blitz: 0.22, verschlussWeg: 0.06, verschlussOffen: false,
    ton: { hoch: 1150, tief: 110, lang: 0.13, laut: 0.8 },
    achsen: { magazin: [0, 0.03, -0.115], verschluss: [0.027, 0.09, -0.06], abzug: [0, 0.03, -0.036] },
    punkte: { muendung: [0, 0.086, -0.62], huelse: [0.028, 0.092, -0.085], visier: [0, 0.135, -0.1], griff_l: [0, 0.045, -0.36] },
    form: [
      ['koerper', 'q', [0.044, 0.07, 0.36], [0, 0.075, -0.1], { f: S, g: 0.6, m: 0.3 }], ['koerper', 'q', [0.032, 0.1, 0.044], [0, -0.012, 0.012], { r: [0.24, 0, 0], f: S, g: 0.75 }],
      ['koerper', 'q', [0.05, 0.056, 0.25], [0, 0.082, -0.4], { f: W, g: 0.45 }], ['koerper', 'z', [0.011, 0.12], [0, 0.086, -0.57], { f: '#15161a', m: 0.9, g: 0.3 }], ['koerper', 'z', [0.016, 0.05], [0, 0.086, -0.6], { f: '#15161a', m: 0.9 }],
      ['koerper', 'q', [0.038, 0.07, 0.24], [0, 0.062, 0.2], { f: W, g: 0.5 }], ['koerper', 'q', [0.04, 0.1, 0.03], [0, 0.05, 0.325], { f: S }], ['koerper', 'q', [0.02, 0.018, 0.3], [0, 0.119, -0.14], { f: '#15161a', m: 0.6 }],
      ['koerper', 'q', [0.012, 0.03, 0.03], [0, 0.14, -0.26], { f: S }], ['koerper', 'q', [0.012, 0.028, 0.02], [0, 0.14, 0.0], { f: S }], ['koerper', 'q', [0.006, 0.006, 0.055], [0, 0.016, -0.05], { f: S }],
      ['verschluss', 'q', [0.016, 0.016, 0.03], [0, 0, 0], { f: M, m: 1, g: 0.3 }], ['verschluss', 'q', [0.004, 0.012, 0.075], [-0.006, 0, 0.02], { f: '#15161a', m: 0.8 }],
      ['magazin', 'q', [0.028, 0.17, 0.056], [0, -0.09, -0.012], { r: [-0.16, 0, 0], f: G, m: 0.7, g: 0.4 }], ['magazin', 'q', [0.032, 0.012, 0.062], [0, -0.176, -0.026], { r: [-0.16, 0, 0], f: '#ff6a3a' }],
      ['abzug', 'q', [0.007, 0.024, 0.008], [0, -0.01, 0], { r: [-0.25, 0, 0], f: M, m: 1, g: 0.3 }],
    ],
  },
  {
    id: 'sturm', name: 'Sturm', art: 'Minigun', glb: 'sturm.glb', schussart: 'rotation', nachladen: 'trommel', masse: 0.98, platz: 3,
    teile: ['koerper', 'magazin', 'laeufe', 'abzug'],
    werte: { magazin: 200, kadenz: 2400, schaden: 9, reichweite: 100, streu: [1.1, 0.05, 2.2], anlauf: 0.85, ladeZeit: 3.4 },
    rueck: { z: 0.012, y: 0.002, kipp: 0.012, seite: 0.02, roll: 0.02, kamera: 0.0018, bleibt: 0.3, sicht: 0.12, hart: 300, daempf: 16 },
    halt: { ort: [0.22, -0.32, -0.5], dreh: [0.02, 0.04, 0.0], zwei: true, renn: [0.03, -0.08, 0.03], lade: { ort: [-0.08, 0.12, 0.0], dreh: [0.3, 0.22, -0.6] } },       // beim Laden weit gedreht: der Kasten haengt unten und soll zu sehen sein
    haende: { r: { ort: [0.016, -0.01, -0.005], finger: [0, -0.2, -1], palme: [-1, 0, 0], arm: [0.4, -0.5, 0.75], pose: { index: [0.2, 0.95, 0.5] } },
      l: { ort: [0, 0.012, 0], finger: [0.7, -0.1, -0.7], palme: [0, -1, 0], arm: [-0.15, -0.85, 0.5],       // der Arm kommt steil von unten, damit Laeufe und Muendungsfeuer links von ihm frei bleiben
        pose: { index: [1.15, 1.25, 0.7], middle: [1.2, 1.3, 0.7], ring: [1.25, 1.35, 0.75], pinky: [1.3, 1.4, 0.8], thumb: [[0.4, 0, 0], [0.3, 0, 0], [0.3, 0, 0]] } } },
    tp: { ort: [0.25, -0.12, 0.16], griffL: [0, 0.216, -0.06], handL: [0, 0.03, 0] },
    kreuz: 'kreis', huelse: [0.006, 0.026], blitz: 0.26, ton: { hoch: 900, tief: 95, lang: 0.07, laut: 0.5 },
    achsen: { magazin: [-0.12, -0.02, -0.12], laeufe: [0, 0.0, -0.3], abzug: [0, 0.03, -0.034] },
    punkte: { muendung: [0, 0.0, -0.84], huelse: [0.085, -0.06, -0.12], visier: [0, 0.14, -0.1], griff_l: [0, 0.16, -0.2] },
    form: [
      ['koerper', 'q', [0.15, 0.15, 0.34], [0, 0.0, -0.13], { f: W, g: 0.5 }], ['koerper', 'q', [0.034, 0.1, 0.044], [0, -0.012, 0.012], { r: [0.2, 0, 0], f: S }], ['koerper', 'q', [0.03, 0.03, 0.16], [0, 0.16, -0.2], { f: S }],
      ['koerper', 'q', [0.02, 0.08, 0.02], [0, 0.115, -0.27], { f: S }], ['koerper', 'q', [0.02, 0.08, 0.02], [0, 0.115, -0.13], { f: S }], ['koerper', 'z', [0.075, 0.05], [0, 0, -0.32], { f: S, m: 0.6 }],
      ...[0, 1, 2, 3, 4, 5].map(i => ['laeufe', 'z', [0.0125, 0.52], [Math.cos(i * 1.0472) * 0.04, Math.sin(i * 1.0472) * 0.04, -0.27], { f: '#1b1c20', m: 0.9, g: 0.32 }]),
      ['laeufe', 'z', [0.06, 0.018], [0, 0, -0.2], { f: G, m: 0.8 }], ['laeufe', 'z', [0.06, 0.018], [0, 0, -0.5], { f: G, m: 0.8 }], ['laeufe', 'z', [0.014, 0.5], [0, 0, -0.26], { f: G, m: 0.8 }],
      ['magazin', 'q', [0.12, 0.17, 0.2], [0, 0, 0], { f: '#3a3d43', g: 0.6 }], ['magazin', 'q', [0.125, 0.02, 0.205], [0, 0.06, 0], { f: '#ff6a3a' }], ['magazin', 'q', [0.06, 0.03, 0.06], [0.07, 0.03, 0], { f: G, m: 0.7 }],
      ['abzug', 'q', [0.007, 0.024, 0.008], [0, -0.01, 0], { r: [-0.25, 0, 0], f: M, m: 1 }],
    ],
  },
  {
    id: 'glut', name: 'Glut', art: 'Flammenwerfer', glb: 'glut.glb', schussart: 'flamme', nachladen: 'tank', masse: 0.82, platz: 4,
    teile: ['koerper', 'tank', 'abzug'],
    werte: { magazin: 100, verbrauch: 13, schaden: 30, reichweite: 9, kegel: 12, streu: [0, 0, 0], brennt: 3, ladeZeit: 2.8 },
    rueck: { z: 0.004, y: 0, kipp: 0.004, seite: 0.01, roll: 0.012, kamera: 0, bleibt: 0, sicht: 0, hart: 160, daempf: 14 },
    halt: { ort: [0.16, -0.2, -0.5], dreh: [0.0, 0.03, 0.0], zwei: true, renn: [0.05, -0.1, 0.04] },
    haende: { r: { ort: [0.016, -0.01, -0.005], finger: [0, -0.2, -1], palme: [-1, 0, 0], arm: [0.4, -0.5, 0.75], pose: { index: [0.2, 0.95, 0.5] } },
      l: { ort: [-0.018, -0.02, 0], finger: [0.05, -0.15, -1], palme: [1, 0, 0], arm: [-0.45, -0.55, 0.7], pose: { index: [1.2, 1.3, 0.7], middle: [1.25, 1.35, 0.7], ring: [1.3, 1.4, 0.75], pinky: [1.35, 1.45, 0.8], thumb: [[0.3, 0, 0], [0.25, 0, 0], [0.3, 0, 0]] } } },
    tp: { griffL: [0, -0.06, -0.17] },
    kreuz: 'bogen', ton: { hoch: 700, tief: 90, lang: 0.2, laut: 0.5 },
    achsen: { tank: [0, -0.05, -0.2], abzug: [0, 0.03, -0.034] },
    punkte: { muendung: [0, 0.055, -0.7], zuendung: [0, 0.028, -0.685], visier: [0, 0.11, -0.1], griff_l: [0, 0.02, -0.42] },
    form: [
      ['koerper', 'z', [0.028, 0.56], [0, 0.055, -0.3], { f: W, g: 0.45 }], ['koerper', 'q', [0.032, 0.1, 0.044], [0, -0.012, 0.012], { r: [0.22, 0, 0], f: S }], ['koerper', 'z', [0.04, 0.09], [0, 0.055, -0.62], { f: S, m: 0.7, g: 0.4 }],
      ['koerper', 'z', [0.02, 0.06], [0, 0.055, -0.68], { f: '#15161a', m: 0.9 }], ['koerper', 'z', [0.006, 0.12], [0, 0.028, -0.63], { f: M, m: 1 }], ['koerper', 'q', [0.03, 0.06, 0.04], [0, 0.02, -0.42], { f: S }],
      ['koerper', 'q', [0.05, 0.05, 0.14], [0, 0.06, 0.05], { f: S }], ['koerper', 'z', [0.008, 0.2], [0.02, 0.0, -0.3], { f: M, m: 1, g: 0.3 }],
      ['tank', 'z', [0.056, 0.26], [0, -0.03, 0], { f: '#e8552d', g: 0.4, m: 0.2 }], ['tank', 'z', [0.058, 0.02], [0, -0.03, 0.09], { f: S }], ['tank', 'z', [0.058, 0.02], [0, -0.03, -0.09], { f: S }], ['tank', 'z', [0.016, 0.05], [0, 0.03, -0.1], { r: [1.5708, 0, 0], f: G, m: 0.8 }],
      ['abzug', 'q', [0.007, 0.024, 0.008], [0, -0.01, 0], { r: [-0.25, 0, 0], f: M, m: 1 }],
    ],
  },
  {
    id: 'polar', name: 'Polar', art: 'Lasergewehr', glb: 'polar.glb', schussart: 'strahl', nachladen: 'zelle', masse: 0.78, platz: 5,
    teile: ['koerper', 'zelle', 'abzug'],
    werte: { magazin: 100, verbrauch: 11, schaden: 55, reichweite: 140, streu: [0, 0, 0], hitze: [0.3, 0.42], durchdringt: 4, aufladen: 0.32, ladeZeit: 2.4 },
    rueck: { z: 0.003, y: 0, kipp: 0.002, seite: 0.004, roll: 0.004, kamera: 0, bleibt: 0, sicht: 0, hart: 200, daempf: 16 },
    halt: { ort: [0.15, -0.2, -0.52], dreh: [0.0, 0.025, 0.0], zwei: true, renn: [0.05, -0.1, 0.04] },
    haende: { r: { ort: [0.016, -0.01, -0.005], finger: [0, -0.2, -1], palme: [-1, 0, 0], arm: [0.4, -0.5, 0.75], pose: { index: [0.2, 0.95, 0.5] } },
      l: { ort: [0, 0, 0], finger: [0.6, 0.1, -0.8], palme: [0.1, 1, 0], arm: [-0.5, -0.55, 0.65] } },
    tp: { griffL: [0, 0.0, -0.18] },
    kreuz: 'raute', farbe: '#7fe3ff', ton: { hoch: 1800, tief: 220, lang: 0.2, laut: 0.4 },
    achsen: { zelle: [0, 0.035, -0.09], abzug: [0, 0.03, -0.034] },
    punkte: { muendung: [0, 0.075, -0.6], visier: [0, 0.13, -0.1], griff_l: [0, 0.03, -0.36] },
    form: [
      ['koerper', 'q', [0.046, 0.078, 0.46], [0, 0.075, -0.17], { f: W, g: 0.35 }], ['koerper', 'q', [0.032, 0.1, 0.044], [0, -0.012, 0.012], { r: [0.22, 0, 0], f: S }], ['koerper', 'q', [0.012, 0.02, 0.2], [0.018, 0.092, -0.49], { f: S, m: 0.7 }],
      ['koerper', 'q', [0.012, 0.02, 0.2], [-0.018, 0.092, -0.49], { f: S, m: 0.7 }], ['koerper', 'q', [0.012, 0.02, 0.2], [0, 0.056, -0.49], { f: S, m: 0.7 }], ['koerper', 'z', [0.008, 0.2], [0, 0.075, -0.49], { f: '#7fe3ff', e: '#7fe3ff' }],
      ['koerper', 'q', [0.036, 0.06, 0.2], [0, 0.065, 0.16], { f: W, g: 0.4 }], ['koerper', 'q', [0.048, 0.004, 0.3], [0, 0.116, -0.15], { f: '#7fe3ff', e: '#3aa8d0' }], ['koerper', 'q', [0.03, 0.05, 0.04], [0, 0.02, -0.36], { f: S }],
      ['zelle', 'q', [0.034, 0.1, 0.07], [0, -0.035, 0], { f: '#bff2ff', e: '#7fe3ff', g: 0.2 }], ['zelle', 'q', [0.04, 0.014, 0.076], [0, -0.09, 0], { f: S }],
      ['abzug', 'q', [0.007, 0.024, 0.008], [0, -0.01, 0], { r: [-0.25, 0, 0], f: M, m: 1 }],
    ],
  },
];

// Ablauf des Nachladens je Art, Zeiten als Anteil der ladeZeit. Schritte: [von, bis, name]. Toene: [bei, art].
// Die Bewegung der Teile dazu steht in waffen.js (ladeBewegung), dort wird jeder Schritt weich gefahren.
export const NACHLADEN = {
  magazin: { teil: 'magazin', raus: 0.16, holen: [0.2, 0.56], drin: 0.58, verschluss: [0.7, 0.86], toene: [[0.02, 'griff'], [0.16, 'loesen'], [0.58, 'einsetzen'], [0.72, 'zurueck'], [0.82, 'vor']] },
  trommel: { teil: 'magazin', raus: 0.2, holen: [0.3, 0.66], drin: 0.68, verschluss: [0.78, 0.9], toene: [[0.03, 'griff'], [0.2, 'loesen'], [0.68, 'einsetzen'], [0.8, 'zurueck'], [0.88, 'vor']] },
  tank: { teil: 'tank', raus: 0.24, holen: [0.32, 0.64], drin: 0.66, verschluss: [0.74, 0.88], drehen: true, toene: [[0.03, 'griff'], [0.1, 'zisch'], [0.24, 'loesen'], [0.66, 'einsetzen'], [0.78, 'zisch']] },
  zelle: { teil: 'zelle', raus: 0.18, holen: [0.26, 0.6], drin: 0.62, verschluss: [0.7, 0.86], toene: [[0.03, 'griff'], [0.18, 'loesen'], [0.62, 'einsetzen'], [0.72, 'summen']] },
};
