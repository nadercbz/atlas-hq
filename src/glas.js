// Glasscheiben an den offenen Schnittkanten des Dioramas (vorne links x = 0, vorne rechts y = 0), damit niemand hinausfällt.
// Raumhohe Scheiben in schlanken Stahlrahmen, auf Terrassen eine Glasbrüstung. Zwei Räume bekommen rotes Glas (links2, rechts1).
// Alles in Blender Koordinaten angegeben (x, y waagerecht, z hoch), umgerechnet mit B.
import * as THREE from 'three';

export function baueGlas(scene, umgebung, B) {
  const g = new THREE.Group(); g.name = 'glas'; g.userData.nichtSpiegeln = true;
  const klar = new THREE.MeshStandardMaterial({ color: '#e4f1f2', transparent: true, opacity: 0.06, roughness: 0.02, metalness: 0.1, envMap: umgebung, envMapIntensity: 1.1, depthWrite: false, side: THREE.DoubleSide });
  const rot = new THREE.MeshStandardMaterial({ color: '#d42a30', transparent: true, opacity: 0.3, roughness: 0.03, metalness: 0.1, envMap: umgebung, envMapIntensity: 1.3, depthWrite: false, side: THREE.DoubleSide, emissive: new THREE.Color('#3a0507'), emissiveIntensity: 0.6 });
  const rahmen = new THREE.MeshStandardMaterial({ color: '#2b2a2e', metalness: 0.85, roughness: 0.38, envMap: umgebung, envMapIntensity: 0.8 });
  const D = 0.05, R = 0.045;                                       // Abstand zur Schnittkante, Rahmenstärke
  const stab = (a, b) => {                                          // Stahlprofil zwischen zwei Blender Punkten
    const p = B(...a), q = B(...b), d = q.clone().sub(p), L = d.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(R, R, L), rahmen); m.position.copy(p).add(q).multiplyScalar(0.5); m.lookAt(q); g.add(m);
  };
  // achse 'x': Scheibe in der Ebene x = D, läuft entlang y von a0 bis a1. achse 'y': Ebene y = D, entlang x.
  const wand = (achse, a0, a1, z0, z1, mat = klar, feld = 1.6) => {
    const P = (a, z) => achse === 'x' ? [D, a, z] : [a, D, z];
    const n = Math.max(1, Math.round((a1 - a0) / feld)), w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const c0 = a0 + i * w + 0.03, c1 = a0 + (i + 1) * w - 0.03;
      const geo = new THREE.PlaneGeometry(c1 - c0, z1 - z0 - 0.08); const s = new THREE.Mesh(geo, mat);
      const mitte = B(...P((c0 + c1) / 2, (z0 + z1) / 2)); s.position.copy(mitte); if (achse === 'x') s.rotation.y = Math.PI / 2; g.add(s);
    }
    for (let i = 0; i <= n; i++) stab(P(a0 + i * w, z0), P(a0 + i * w, z1));
    stab(P(a0, z0 + 0.03), P(a1, z0 + 0.03)); stab(P(a0, z1 - 0.03), P(a1, z1 - 0.03));
    if (z1 - z0 > 2.5) stab(P(a0, z0 + 1.05), P(a1, z0 + 1.05));   // Riegel in Brüstungshöhe
  };
  // Erdgeschoss rundherum, Flügel je Geschoss, oben die Brüstungen
  wand('x', 0, 40, 0, 4.5); wand('y', 0.0, 40, 0, 4.5);
  wand('x', 26, 40, 5, 9.5); wand('x', 26, 40, 10, 14.5, rot); wand('x', 26, 40, 15, 19.5);
  wand('y', 26, 40, 5, 9.5, rot); wand('y', 26, 40, 10, 11.1);                 // rechts1 rot, rechts2 ist Terrasse: Glasbrüstung
  wand('x', 26.4, 40, 20, 21.1);                                                // Dachterrasse
  scene.add(g); return g;
}
