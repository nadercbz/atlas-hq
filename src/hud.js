// Anzeige fuer Waffen (PLAN_ARSENAL.md): Fadenkreuz je Waffe, Munition, Waffenname, Nachlade Anzeige, Hitze, Drehzahl, Treffer, Hinweise.
// Baut seine Elemente und Regeln selbst, index.html bleibt unveraendert. Texte Deutsch, ohne Gedankenstriche.
const STIL = `
#wk{position:fixed;left:50%;top:50%;width:0;height:0;z-index:5;pointer-events:none;display:none}
#wk i{position:absolute;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.45);border-radius:1px}
#wk .p{width:3px;height:3px;left:-1.5px;top:-1.5px;border-radius:50%}
#wk .l{width:9px;height:2px;top:-1px}#wk .r{width:9px;height:2px;top:-1px}#wk .o{width:2px;height:9px;left:-1px}#wk .u{width:2px;height:9px;left:-1px}
#wk .k{background:none;border:1.5px solid rgba(255,255,255,.9);border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,.3),inset 0 0 0 1px rgba(0,0,0,.3)}
#wk[data-k=kreis] .l,#wk[data-k=kreis] .r,#wk[data-k=kreis] .o,#wk[data-k=kreis] .u,#wk[data-k=bogen] .l,#wk[data-k=bogen] .r,#wk[data-k=bogen] .o,#wk[data-k=bogen] .u,#wk[data-k=raute] .o,#wk[data-k=raute] .u,#wk[data-k=linien] .k,#wk[data-k=raute] .k{display:none}
#wk[data-k=bogen] .k{border-color:rgba(255,190,120,.95) transparent transparent transparent}#wk[data-k=raute] .p{border-radius:0;transform:rotate(45deg);width:5px;height:5px;left:-2.5px;top:-2.5px;background:#bff2ff}
#wk.heiss i{background:#ff6a4a}#wk.zu{opacity:.35}
#wtr{position:fixed;left:50%;top:50%;z-index:5;pointer-events:none;width:26px;height:26px;margin:-13px;opacity:0;transform:rotate(45deg) scale(.6)}
#wtr::before,#wtr::after{content:"";position:absolute;background:#fff;box-shadow:0 0 6px rgba(0,0,0,.6)}#wtr::before{left:12px;top:0;width:2px;height:26px;clip-path:polygon(0 0,100% 0,100% 30%,0 30%,0 70%,100% 70%,100% 100%,0 100%)}#wtr::after{top:12px;left:0;height:2px;width:26px;clip-path:polygon(0 0,30% 0,30% 100%,0 100%,0 0,70% 0,100% 0,100% 100%,70% 100%,70% 0)}
#wtr.an{animation:wtr .28s ease-out}@keyframes wtr{0%{opacity:1;transform:rotate(45deg) scale(1.25)}100%{opacity:0;transform:rotate(45deg) scale(.8)}}
#wpkt{position:fixed;left:50%;top:calc(50% - 64px);transform:translateX(-50%);z-index:5;pointer-events:none;font-size:20px;font-weight:700;letter-spacing:.04em;color:#fff;text-shadow:0 1px 8px rgba(0,0,0,.7);opacity:0;font-variant-numeric:tabular-nums}
#wpkt.an{animation:wpkt .7s ease-out}@keyframes wpkt{0%{opacity:1;transform:translate(-50%,6px) scale(1.2)}25%{transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-18px)}}
#wmun{position:fixed;right:max(22px,env(safe-area-inset-right));bottom:max(54px,calc(env(safe-area-inset-bottom) + 46px));z-index:6;text-align:right;display:none;color:#fff;text-shadow:0 1px 10px rgba(0,0,0,.65);cursor:pointer;-webkit-tap-highlight-color:transparent}
#wmun b{font-size:46px;font-weight:600;letter-spacing:.01em;line-height:1;font-variant-numeric:tabular-nums}#wmun b.leer{color:#ff6a4a}#wmun span{font-size:17px;opacity:.7;margin-left:6px;font-variant-numeric:tabular-nums}
#wmun em{display:block;font-style:normal;font-size:12px;letter-spacing:.24em;text-transform:uppercase;margin-top:6px}#wmun small{display:block;font-size:10.5px;letter-spacing:.1em;opacity:.65;margin-top:2px}
#wbalken{height:3px;width:150px;margin:8px 0 0 auto;background:rgba(255,255,255,.22);border-radius:2px;overflow:hidden;display:none}#wbalken i{display:block;height:100%;width:0;background:#7fe3ff;border-radius:2px}#wbalken.heiss i{background:#ff6a4a}
#wlade{position:fixed;left:50%;top:calc(50% + 46px);transform:translateX(-50%);z-index:5;pointer-events:none;text-align:center;display:none;color:#fff;font-size:11px;letter-spacing:.2em;text-transform:uppercase;text-shadow:0 1px 8px rgba(0,0,0,.7)}
#wlade div{width:120px;height:3px;background:rgba(255,255,255,.25);border-radius:2px;overflow:hidden;margin:0 auto 6px}#wlade i{display:block;height:100%;width:0;background:#fff}
#wmeld{position:fixed;left:50%;top:calc(50% + 84px);transform:translateX(-50%);z-index:5;pointer-events:none;color:#ff8a6a;font-size:12px;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 8px rgba(0,0,0,.8);opacity:0;transition:opacity .25s;white-space:nowrap}
#winv{position:fixed;left:50%;bottom:max(52px,calc(env(safe-area-inset-bottom) + 44px));transform:translateX(-50%);z-index:6;display:none;gap:6px}
#winv button{background:rgba(24,18,14,.55);color:#f4ead9;border:1px solid rgba(244,234,217,.22);border-radius:999px;padding:6px 12px;font-size:11.5px;letter-spacing:.04em;cursor:pointer;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);white-space:nowrap}
#winv button b{opacity:.55;margin-right:6px;font-weight:600}#winv button.an{background:#f4f4f2;border-color:#f4f4f2;color:#16171a;font-weight:600}
#zhinweis{position:fixed;left:50%;bottom:max(150px,calc(env(safe-area-inset-bottom) + 142px));transform:translateX(-50%);z-index:8;background:#f4f4f2;color:#16171a;font-weight:600;border-radius:999px;padding:9px 18px;font-size:13px;display:none;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.3);white-space:nowrap}
body.bewaffnet #kreuz{display:none!important}body.bewaffnet #tasten #t_weg{display:none!important}
body[data-zone=arsenal] #zeit,body[data-zone=wueste] #zeit,body[data-zone=arsenal] #flugknopf,body[data-zone=wueste] #flugknopf,body[data-zone=arsenal] #modi button[data-m=iso],body[data-zone=wueste] #modi button[data-m=iso],body[data-zone=arsenal] #s_agenten,body[data-zone=wueste] #s_agenten,body[data-zone=arsenal] #s_skills,body[data-zone=wueste] #s_skills,body[data-zone=arsenal] #s_tools,body[data-zone=wueste] #s_tools,body[data-zone=arsenal] #namen,body[data-zone=wueste] #namen,body[data-zone=arsenal] #live,body[data-zone=wueste] #live,body[data-zone=arsenal] #ticker,body[data-zone=wueste] #ticker{display:none!important}
body[data-zone=arsenal] #kopf,body[data-zone=arsenal] #wmun{color:#1b1c1f;text-shadow:0 1px 10px rgba(255,255,255,.7)}body[data-zone=arsenal] #kopf b,body[data-zone=arsenal] #kopf i{text-shadow:none}
body.touch #wmun{bottom:max(190px,calc(env(safe-area-inset-bottom) + 182px))}body.touch #winv{bottom:auto;top:max(56px,calc(env(safe-area-inset-top) + 48px))}body.touch #zhinweis{bottom:max(230px,calc(env(safe-area-inset-bottom) + 222px))}
body.touch[data-bew="1"] #wmun,body.touch[data-bew="1"] #kl{bottom:max(204px,calc(env(safe-area-inset-bottom) + 196px))}body.touch[data-bew="1"] #zhinweis{bottom:max(300px,calc(env(safe-area-inset-bottom) + 292px))}
#wtr.kopf::before,#wtr.kopf::after{background:#ffd866}#wtr.tot::before,#wtr.tot::after{background:#ff5a45}#wtr.tot{width:38px;height:38px;margin:-19px}#wtr.tot::before{left:18px;height:38px}#wtr.tot::after{top:18px;width:38px}
#wz{position:fixed;left:50%;top:50%;width:0;height:0;z-index:5;pointer-events:none}#wz span{position:absolute;white-space:nowrap;font-size:13px;font-weight:600;color:rgba(255,255,255,.86);text-shadow:0 1px 6px rgba(0,0,0,.75);font-variant-numeric:tabular-nums;animation:wz .75s ease-out forwards}#wz span.kopf{color:#ffd866;font-size:15px}#wz span.tot{color:#ff8a72}
@keyframes wz{0%{opacity:0;transform:translate(0,4px)}12%{opacity:1}100%{opacity:0;transform:translate(var(--dx),-34px)}}
#kl{position:fixed;left:max(22px,env(safe-area-inset-left));bottom:max(58px,calc(env(safe-area-inset-bottom) + 50px));z-index:6;display:none;color:#fff;text-shadow:0 1px 10px rgba(0,0,0,.65);pointer-events:none}
#kl b{font-size:34px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}#kl em{font-style:normal;font-size:11px;letter-spacing:.24em;text-transform:uppercase;margin-left:8px;opacity:.75}
#kl div{width:190px;height:5px;margin-top:8px;background:rgba(255,255,255,.22);border-radius:3px;overflow:hidden}#kl i{display:block;height:100%;width:100%;background:#f4f4f2;border-radius:3px;transition:width .18s ease-out,background .3s}#kl.knapp i{background:#ff5a45}#kl.knapp b{color:#ff8a72}#kl.stoss{animation:klstoss .3s ease-out}@keyframes klstoss{0%{transform:translateX(-7px)}40%{transform:translateX(5px)}100%{transform:none}}
#kw{position:fixed;left:50%;top:max(58px,calc(env(safe-area-inset-top) + 50px));transform:translateX(-50%);z-index:6;display:none;gap:18px;color:#fff;text-shadow:0 1px 10px rgba(0,0,0,.7);font-size:11px;letter-spacing:.2em;text-transform:uppercase;white-space:nowrap;pointer-events:none}
#kw span{display:inline-flex;align-items:baseline;gap:7px}#kw b{font-size:20px;font-weight:600;letter-spacing:.02em;font-variant-numeric:tabular-nums}
#kb{position:fixed;left:50%;top:27%;transform:translate(-50%,-50%);z-index:6;text-align:center;color:#fff;text-shadow:0 2px 22px rgba(0,0,0,.75);pointer-events:none;opacity:0}#kb b{display:block;font-size:44px;font-weight:600;letter-spacing:.12em;text-transform:uppercase}#kb span{display:block;margin-top:8px;font-size:13px;letter-spacing:.22em;text-transform:uppercase;opacity:.85}
#kb.an{animation:kb 3.2s ease-out forwards}@keyframes kb{0%{opacity:0;transform:translate(-50%,-50%) scale(1.12)}9%{opacity:1;transform:translate(-50%,-50%) scale(1)}78%{opacity:1}100%{opacity:0}}
#kr{position:fixed;inset:0;z-index:4;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(170,20,10,0) 52%,rgba(190,26,12,.6) 100%)}#kr.an{animation:kr .7s ease-out}@keyframes kr{0%{opacity:1}100%{opacity:0}}
#kr.knapp{opacity:.4;animation:krp 1.4s ease-in-out infinite}@keyframes krp{0%,100%{opacity:.22}50%{opacity:.5}}
#krp{position:fixed;left:50%;top:50%;width:0;height:0;z-index:5;pointer-events:none;opacity:0}#krp i{position:absolute;left:-90px;top:calc(-1 * min(40vh,40vw));width:180px;height:16px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(255,96,70,.95),rgba(255,60,40,0) 70%)}#krp.an{animation:kr 1.1s ease-out}
#kt{position:fixed;inset:0;z-index:14;pointer-events:none;opacity:0;transition:opacity .5s;background:radial-gradient(ellipse at center,rgba(60,6,4,.72),rgba(18,2,2,.94));display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;text-align:center}#kt b{font-size:38px;font-weight:600;letter-spacing:.14em;text-transform:uppercase}#kt span{margin-top:12px;font-size:13px;letter-spacing:.22em;text-transform:uppercase;opacity:.8}
body.touch #kl{bottom:max(190px,calc(env(safe-area-inset-bottom) + 182px))}body.touch #kw{top:max(96px,calc(env(safe-area-inset-top) + 88px))}
@media(max-width:560px){#kb b{font-size:28px}#kl div{width:130px}#kl b{font-size:26px}#kw{gap:12px;font-size:9.5px}#kw b{font-size:16px}#kt b{font-size:24px}}
@media(max-width:560px){#wmun b{font-size:36px}#winv button{padding:5px 9px;font-size:10.5px}}
@media(prefers-reduced-motion:reduce){#wtr.an,#wpkt.an{animation-duration:.01s}#kl.stoss,#kr.knapp{animation:none}#kr.an{animation-duration:.3s}}
`;
const el = (tag, id, html = '') => { const e = document.createElement(tag); if (id) e.id = id; e.innerHTML = html; document.body.appendChild(e); return e; };

export class Hud {
  // o: touch, kamera() fuer das Sichtfeld, nachladen(), nummer(n), hinweisKlick()
  constructor(o) {
    this.o = o; const s = document.createElement('style'); s.id = 'hud-stil'; s.textContent = STIL; document.head.appendChild(s);
    this.kreuz = el('div', 'wk', '<i class="p"></i><i class="l"></i><i class="r"></i><i class="o"></i><i class="u"></i><i class="k"></i>'); this.K = {}; for (const n of ['p', 'l', 'r', 'o', 'u', 'k']) this.K[n] = this.kreuz.querySelector('.' + n);
    this.tr = el('div', 'wtr'); this.pkt = el('div', 'wpkt'); this.mun = el('div', 'wmun', '<b>0</b><span></span><em></em><small></small><div id="wbalken"><i></i></div>'); this.zahl = this.mun.querySelector('b'); this.mag = this.mun.querySelector('span'); this.name = this.mun.querySelector('em'); this.art = this.mun.querySelector('small'); this.balken = this.mun.querySelector('#wbalken'); this.balkenI = this.balken.firstElementChild;
    this.lade = el('div', 'wlade', '<div><i></i></div>Nachladen'); this.ladeI = this.lade.querySelector('i'); this.meld = el('div', 'wmeld'); this.inv = el('div', 'winv'); this.hin = el('div', 'zhinweis');
    this.mun.addEventListener('pointerdown', (e) => { e.preventDefault(); o.nachladen && o.nachladen(); }); this.hin.addEventListener('pointerdown', (e) => { e.preventDefault(); o.hinweisKlick && o.hinweisKlick(); });
    this.alt = {}; this.w = null; this.hinText = null;
    // Kampf in der Wueste (src/gegner.js): Leben, Welle, Zaehler, Bildrand Signal, Schadenszahlen, Ende
    this.zahlen = el('div', 'wz'); this.kl = el('div', 'kl', '<b>100</b><em>Leben</em><div><i></i></div>'); this.klB = this.kl.querySelector('b'); this.klI = this.kl.querySelector('i');
    this.kw = el('div', 'kw', '<span>Welle <b class="a">0</b></span><span><b class="b">0</b> übrig</span><span>Besiegt <b class="c">0</b></span>'); this.kwB = ['.a', '.b', '.c'].map(k => this.kw.querySelector(k)); this.kb = el('div', 'kb', '<b></b><span></span>'); this.kbB = this.kb.querySelector('b'); this.kbS = this.kb.querySelector('span'); this.kr = el('div', 'kr'); this.krp = el('div', 'krp', '<i></i>'); this.kt = el('div', 'kt', '<b>Überrannt</b><span></span>'); this.ktS = this.kt.querySelector('span');
    this.sum = 0; this.sumT = 0; this.K2 = {};
  }
  // ---- Kampf
  kampf(an) { this.kl.style.display = an ? 'block' : 'none'; this.kw.style.display = an ? 'flex' : 'none'; if (!an) { this.kr.className = ''; this.kt.style.opacity = 0; this.kb.classList.remove('an'); } this.K2 = {}; }
  leben(wert, max = 100) { const w = Math.max(0, Math.ceil(wert)), A = this.K2; if (A.leben === w) return; if (A.leben !== undefined && w < A.leben) this.blink(this.kl, 'stoss'); A.leben = w; this.klB.textContent = w; this.klI.style.width = Math.round(w / max * 100) + '%'; const knapp = w <= max * 0.3; this.kl.classList.toggle('knapp', knapp); this.kr.classList.toggle('knapp', knapp && w > 0); }
  welle(nr, uebrig, zaehler) { const A = this.K2, B = this.kwB; if (A.nr !== nr) { A.nr = nr; B[0].textContent = nr || 1; this.kw.style.opacity = nr ? 1 : 0.55; } if (A.ueb !== uebrig) { A.ueb = uebrig; B[1].textContent = uebrig; } if (A.za !== zaehler) { A.za = zaehler; B[2].textContent = zaehler; } }
  banner(text, klein = '') { this.kbB.textContent = text; this.kbS.textContent = klein; this.blink(this.kb); }
  // Treffer durch einen Gegner: roter Bildrand und ein Bogen in der Richtung, aus der er kam (winkel 0 = vorn, positiv = rechts)
  schaden(winkel) { this.blink(this.kr); this.krp.style.transform = 'rotate(' + (winkel * 180 / Math.PI).toFixed(1) + 'deg)'; this.blink(this.krp); }
  tod(an, welle) { this.kt.style.opacity = an ? 1 : 0; if (an) this.ktS.textContent = 'Welle ' + (welle || 1) + ' beginnt neu'; }
  schadenZahl(wert, art) { const z = this.zahlen; if (!z.style.setProperty) return; if (z.children.length > 10) z.firstElementChild.remove(); const e = document.createElement('span'); e.textContent = Math.max(1, Math.round(wert)); if (art) e.className = art; const w = Math.random() * 2 - 1; e.style.left = (26 + Math.random() * 16) * (w < 0 ? -1.6 : 1) + 'px'; e.style.top = (-22 + Math.random() * 20) + 'px'; e.style.setProperty('--dx', (w * 16).toFixed(0) + 'px'); z.appendChild(e); setTimeout(() => e.remove(), 800); }
  zeige(w) {
    this.w = w; document.body.classList.toggle('bewaffnet', !!w); const f = document.getElementById('t_farbe'); if (f) f.textContent = w ? 'Feuer' : 'Farbe';
    if (!w) { this.kreuz.style.display = this.mun.style.display = this.lade.style.display = 'none'; return; }
    this.kreuz.dataset.k = w.def.kreuz || 'linien'; this.name.textContent = w.def.name; this.art.textContent = w.def.art + (w.echt ? '' : ', Platzhalter'); this.alt = {};
  }
  // o: { w, mun, mag, streu (Grad), laden 0..1 oder null, hitze, heiss, drall, sichtbar }
  stand(o) {
    if (!o || !o.sichtbar) { if (this.alt.sicht !== false) { this.alt.sicht = false; this.kreuz.style.display = this.mun.style.display = this.lade.style.display = 'none'; } return; }
    const A = this.alt; if (A.sicht !== true) { A.sicht = true; this.kreuz.style.display = 'block'; this.mun.style.display = 'block'; }
    if (A.mun !== o.mun) { A.mun = o.mun; this.zahl.textContent = o.mun; this.zahl.classList.toggle('leer', o.mun <= 0); } const vor = o.w && o.w.reserve !== undefined ? (o.w.reserve === Infinity ? '∞' : Math.ceil(o.w.reserve)) : o.mag; if (A.mag !== vor) { A.mag = vor; this.mag.textContent = '/ ' + vor; }
    // Fadenkreuz: der Abstand zeigt die Streuung in echten Bildpunkten
    const kam = this.o.kamera(), px = Math.tan(Math.max(o.streu, 0.05) * Math.PI / 180) / Math.tan(kam.fov * Math.PI / 360) * innerHeight / 2, art = this.kreuz.dataset.k, g = Math.round(Math.max(art === 'linien' ? 5 : 3, px + 3));
    if (A.g !== g || A.drall !== o.drall) { A.g = g; A.drall = o.drall; const K = this.K;
      if (art === 'linien' || art === 'raute') { K.l.style.left = (-g - 9) + 'px'; K.r.style.left = g + 'px'; K.o.style.top = (-g - 9) + 'px'; K.u.style.top = g + 'px'; }
      else { const r = art === 'bogen' ? 26 : Math.max(12, g + 6); K.k.style.width = K.k.style.height = (r * 2) + 'px'; K.k.style.left = K.k.style.top = (-r) + 'px'; K.k.style.opacity = o.drall === null || o.drall === undefined ? 1 : 0.35 + 0.65 * o.drall; } }
    const laedt = o.laden !== null; if (A.laedt !== laedt) { A.laedt = laedt; this.lade.style.display = laedt ? 'block' : 'none'; this.kreuz.classList.toggle('zu', laedt); } if (laedt) this.ladeI.style.width = Math.round(o.laden * 100) + '%';
    const wert = o.hitze ?? o.drall, hat = wert !== null && wert !== undefined; if (A.hat !== hat) { A.hat = hat; this.balken.style.display = hat ? 'block' : 'none'; } if (hat) { const p = Math.round(wert * 100); if (A.p !== p) { A.p = p; this.balkenI.style.width = p + '%'; } }
    if (A.heiss !== !!o.heiss) { A.heiss = !!o.heiss; this.balken.classList.toggle('heiss', A.heiss); this.kreuz.classList.toggle('heiss', A.heiss); if (A.heiss) this.melde('Überhitzt'); }
  }
  blink(e, k = 'an') { e.classList.remove(k); void e.offsetWidth; e.classList.add(k); }
  // r: Rueckgabe eines Ziels, z. B. { punkte: 9 }. leise = Dauertreffer von Flamme oder Strahl
  treffer(r, leise = false) { if (!r) return; const t = performance.now();
    if (r.schaden !== undefined) {       // Gegner: Zahl am Fadenkreuz, Kopf gelb, besiegt rot. Dauerschaden von Flamme und Strahl wird gesammelt.
      if (leise || r.leise) { this.sum += r.schaden; if (!r.tot && t - this.sumT < 280) return; this.sumT = t; if (this.sum >= 0.5) this.schadenZahl(this.sum, r.tot ? 'tot' : ''); this.sum = 0; } else this.schadenZahl(r.schaden, r.tot ? 'tot' : r.kopf ? 'kopf' : '');
      this.tr.className = r.tot ? 'tot' : r.kopf ? 'kopf' : ''; this.trT = t; this.blink(this.tr); return; }
    if (leise && t - (this.trT || 0) < 160) return; this.trT = t; this.tr.className = ''; this.blink(this.tr); if (r.punkte !== undefined && !leise) { this.pkt.textContent = r.punkte >= 10 ? '10 Volltreffer' : String(r.punkte); this.blink(this.pkt); } }
  melde(text, ms = 1300) { this.meld.textContent = text; this.meld.style.opacity = 1; clearTimeout(this.meldT); this.meldT = setTimeout(() => { this.meld.style.opacity = 0; }, ms); }
  leer() { this.melde(this.o.touch ? 'Leer. Auf die Munition tippen' : 'Leer. R: Nachladen'); }
  inventar(liste, akt) {
    const b = liste.filter(x => x.besitz); this.inv.style.display = b.length ? 'flex' : 'none'; this.inv.innerHTML = '';
    for (const w of b) { const k = document.createElement('button'), n = document.createElement('b'); n.textContent = w.def.platz; k.append(n, String(w.def.name)); if (w === akt) k.className = 'an'; k.addEventListener('pointerdown', (e) => { e.preventDefault(); this.o.nummer && this.o.nummer(w.def.platz); }); this.inv.appendChild(k); }
  }
  hinweis(text) { if (text === this.hinText) return; this.hinText = text; this.hin.style.display = text ? 'block' : 'none'; if (text) this.hin.textContent = text; }
}
