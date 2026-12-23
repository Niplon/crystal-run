// Spirit sparks: little lights the fox can gather. Hidden until the guide teaches it to see them.
import * as THREE from 'three';
import { heightAt, rng, TREE_POS } from './world.js';
import { ink } from './toon.js';

const RESPAWN = 120;   // seconds until a gathered spark lights up again

export function buildSparks(scene, colliders) {
  const rand = rng(808);
  const core = new THREE.OctahedronGeometry(0.17, 0), coreM = new THREE.MeshBasicMaterial({ color: 0x8ff4ff });
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d'), grd = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, '#ffffffee'); grd.addColorStop(0.35, '#8ff4ff88'); grd.addColorStop(1, '#8ff4ff00');
  cx.fillStyle = grd; cx.fillRect(0, 0, 64, 64);
  const haloM = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthWrite: false });

  const list = [];
  let shown = false;
  function make(x, z, once = false) {
    const g = ink(new THREE.Mesh(core, coreM), 0.03, 0x1f7d99);
    const halo = new THREE.Sprite(haloM); halo.scale.setScalar(0.95); g.add(halo);
    g.visible = shown; scene.add(g);
    const s = { g, x, z, once, ready: true, timer: 0, phase: rand() * 6, fly: 0 };
    list.push(s); return s;
  }
  const free = (x, z) => heightAt(x, z) > 0.6 && colliders.every(c => Math.hypot(x - c.x, z - c.z) > c.r + 0.8);
  // a ring around the ancient tree for the first lesson, then more across the island
  for (let i = 0, n = 0; i < 400 && n < 8; i++) {
    const a = (n / 8) * Math.PI * 2 + rand() * 0.6, r = 6 + rand() * 6;
    const x = TREE_POS.x + Math.cos(a) * r, z = TREE_POS.z + Math.sin(a) * r;
    if (free(x, z)) { make(x, z); n++; }
  }
  for (let i = 0, n = 0; i < 3000 && n < 26; i++) {
    const x = (rand() - 0.5) * 100, z = (rand() - 0.5) * 100;
    if (free(x, z) && list.every(s => Math.hypot(x - s.x, z - s.z) > 7)) { make(x, z); n++; }
  }

  function reveal() { shown = true; for (const s of list) s.g.visible = s.ready; }

  /** Returns how many sparks the fox picked up this frame. */
  function update(dt, t, foxPos) {
    let got = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      if (!s.ready) {
        if ((s.timer -= dt) <= 0) { s.ready = true; s.g.visible = shown; }
        continue;
      }
      s.fly = Math.max(0, s.fly - dt);                     // just dropped: can't be picked up yet
      const d = Math.hypot(foxPos.x - s.x, foxPos.z - s.z);
      if (shown && s.fly <= 0 && d < 2.2) {                // drift toward the fox
        const k = Math.min(1, dt * 7); s.x += (foxPos.x - s.x) * k; s.z += (foxPos.z - s.z) * k;
      }
      s.g.position.set(s.x, Math.max(heightAt(s.x, s.z), 0) + 0.75 + Math.sin(t * 2.4 + s.phase) * 0.12, s.z);
      s.g.rotation.y = t * 1.8 + s.phase;
      if (shown && s.fly <= 0 && d < 0.85) {
        got++; s.ready = false; s.g.visible = false; s.timer = RESPAWN;
        if (s.once) { scene.remove(s.g); list.splice(i, 1); }
      }
    }
    return got;
  }

  /** A shadow spirit knocked sparks loose: they land around the fox and can be gathered again. */
  function scatter(pos, n) {
    for (let i = 0; i < n; i++) {
      let x = pos.x, z = pos.z;
      for (let k = 0; k < 12; k++) {
        const a = rand() * Math.PI * 2, r = 2.5 + rand() * 2;
        x = pos.x + Math.cos(a) * r; z = pos.z + Math.sin(a) * r;
        if (heightAt(x, z) > 0.3) break;
      }
      make(x, z, true).fly = 1.2;
    }
  }

  return { list, reveal, update, scatter };
}
