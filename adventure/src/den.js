// The den: an abandoned burrow under rocks, blocked by branches the flood washed in.
import * as THREE from 'three';
import { heightAt, rng, TREE_POS } from './world.js';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...o });

/** A dry, gentle hillside a short walk inland, away from trees and the ancient tree. */
function findDenSpot(start, colliders) {
  const rand = rng(777);
  const slope = (x, z) => Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) + Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1));
  let best = null, bestScore = Infinity;
  for (let i = 0; i < 3000; i++) {
    const a = rand() * Math.PI * 2, r = 18 + rand() * 16;
    const x = start.x + Math.cos(a) * r, z = start.z + Math.sin(a) * r, h = heightAt(x, z);
    if (h < 1.6 || h > 6) continue;
    if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < 14) continue;
    if (colliders.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 4)) continue;
    const s = slope(x, z) + Math.abs(r - 24) * 0.05;   // flat ground, about 24 m from the beach
    if (s < bestScore) { bestScore = s; best = new THREE.Vector3(x, h, z); }
  }
  return best ?? new THREE.Vector3(start.x - 20, heightAt(start.x - 20, start.z - 10), start.z - 10);
}

export function buildDen(scene, start, colliders) {
  const pos = findDenSpot(start, colliders);
  // the entrance (local -z) faces the beach, so the player sees it when coming up from the shore
  const toStart = new THREE.Vector3(start.x - pos.x, 0, start.z - pos.z).normalize();
  const facing = Math.atan2(-toStart.x, -toStart.z);
  const g = new THREE.Group(); g.position.copy(pos); g.position.y -= 0.15; g.rotation.y = facing;
  const local = (x, z) => new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), facing).add(pos);

  const rock = M(0x857a70), rock2 = M(0x6f665f), moss = M(0x4f8a55), dark = new THREE.MeshBasicMaterial({ color: 0x0b0c10 });
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };
  const dod = r => new THREE.DodecahedronGeometry(r, 0);
  add(dod(2.1), rock, 0, 1.0, 1.4, 1.45, 1.0, 1.15, 0.4);     // the hill of rock behind
  add(dod(1.0), rock2, -1.35, 0.75, -0.45, 0.8, 1.25, 1, 1);   // left post
  add(dod(1.0), rock2, 1.35, 0.75, -0.45, 0.8, 1.25, 1, 2);    // right post
  add(dod(1.1), rock, 0, 1.85, -0.35, 1.75, 0.6, 1.05, 0.2);   // lintel
  add(new THREE.IcosahedronGeometry(1.2, 0), moss, 0, 2.35, 0.6, 1.6, 0.45, 1.3);
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.5), dark);
  mouth.position.set(0, 0.85, -0.15); mouth.rotation.y = Math.PI; g.add(mouth);
  scene.add(g);
  colliders.push({ x: local(0, 1.4).x, z: local(0, 1.4).z, r: 2.4 });
  for (const sx of [-1.35, 1.35]) { const p = local(sx, -0.45); colliders.push({ x: p.x, z: p.z, r: 0.85 }); }

  // branch piles in front of the entrance
  const stickG = new THREE.CylinderGeometry(0.06, 0.09, 1.5, 5); stickG.rotateZ(Math.PI / 2);
  const stickM = M(0x6b5040);
  const piles = [[-0.55, -1.35], [0.5, -1.55], [0.05, -0.95]].map(([x, z], i) => {
    const p = new THREE.Group(); p.position.set(x, 0.18, z);
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Mesh(stickG, stickM);
      s.rotation.set(0, k * 0.8 + i, (k - 1.5) * 0.25); s.position.y = k * 0.11; s.castShadow = true; p.add(s);
    }
    g.add(p);
    return { kind: 'branches', group: p, pos: local(x, z), cleared: false, t: 0 };
  });
  // while branches block the mouth, the fox can't walk in
  const block = { x: local(0, -1.2).x, z: local(0, -1.2).z, r: 0.9 };
  colliders.push(block);

  // a soft column of light that guides the player here once the shelter quest starts
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 40, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  beam.position.copy(pos).add(new THREE.Vector3(0, 20, 0)); beam.visible = false; scene.add(beam);

  const entrance = { kind: 'den', pos: local(0, -1.6) };
  const den = { pos, facing, piles, entrance, beam, open: false };

  den.update = (dt, t) => {
    for (const p of piles) {
      if (p.cleared && p.t < 1) {                     // branches tumble aside and shrink away
        p.t = Math.min(1, p.t + dt * 1.6);
        p.group.position.x += (p.group.position.x < 0 ? -1 : 1) * dt * 2.2;
        p.group.rotation.z += dt * 3; p.group.scale.setScalar(1 - p.t);
        if (p.t >= 1) p.group.visible = false;
      }
    }
    beam.material.opacity = 0.13 + Math.sin(t * 2) * 0.05;
  };
  den.nearest = foxPos => {
    let best = null, bestD = Infinity;
    const cands = den.open ? [entrance] : piles.filter(p => !p.cleared);
    for (const c of cands) {
      const d = Math.hypot(foxPos.x - c.pos.x, foxPos.z - c.pos.z);
      if (d < (c.kind === 'den' ? 2.2 : 1.9) && d < bestD) { best = c; bestD = d; }
    }
    return best ? { item: best, d: bestD } : null;
  };
  den.clear = p => {
    p.cleared = true;
    if (piles.every(q => q.cleared)) { den.open = true; block.r = 0; }
    return den.open;
  };
  den.clearedCount = () => piles.filter(p => p.cleared).length;
  /** Where the fox curls up to sleep: in the mouth of the den. */
  den.bedSpot = () => local(0, -0.75).setY(heightAt(local(0, -0.75).x, local(0, -0.75).z));
  /** Where the fox stands after waking up: just outside, facing out. */
  den.wakeSpot = () => local(0, -2.3).setY(heightAt(local(0, -2.3).x, local(0, -2.3).z));
  return den;
}
