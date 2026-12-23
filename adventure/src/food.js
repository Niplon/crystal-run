// Food: berry bushes on land and fish in the shallows.
import * as THREE from 'three';
import { heightAt, findShore, rng, TREE_POS } from './world.js';
import { toon, ink, puff } from './toon.js';

const M = (color, o = {}) => toon(color, o);

export const BERRY_FOOD = 18, FISH_FOOD = 32;
const BERRY_REGROW = 90, FISH_RESPAWN = 60;

export function buildFood(scene, start, colliders) {
  const rand = rng(4242);
  const free = (x, z, r) => colliders.every(c => Math.hypot(x - c.x, z - c.z) > c.r + r);
  const slope = (x, z) => Math.abs(heightAt(x + 0.6, z) - heightAt(x - 0.6, z)) + Math.abs(heightAt(x, z + 0.6) - heightAt(x, z - 0.6));

  // ---------- berry bushes ----------
  const leafM = M(0x2f9e6a), berryM = M(0xff3d66, { emissive: 0x66101f });
  const shineM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const shineG = new THREE.SphereGeometry(0.028, 6, 4);
  const bushG = puff([[0, 0, 0, 0.66], [0.46, -0.14, 0.12, 0.42], [-0.44, -0.12, -0.1, 0.45], [0.05, 0.3, -0.05, 0.45]]);
  const berryG = new THREE.SphereGeometry(0.11, 12, 9);
  const bushes = [];
  function addBush(x, z) {
    const h = heightAt(x, z), g = new THREE.Group();
    g.position.set(x, h, z);
    const leaves = new THREE.Mesh(bushG, leafM); leaves.position.y = 0.5; leaves.scale.set(1, 0.8, 1);
    leaves.castShadow = leaves.receiveShadow = true; ink(leaves, 0.032); g.add(leaves);
    const berries = new THREE.Group(); g.add(berries);
    for (let i = 0; i < 11; i++) {
      const a = rand() * Math.PI * 2, y = 0.25 + rand() * 0.6, r = 0.62 * Math.sqrt(1 - ((y - 0.5) / 0.65) ** 2) + 0.06;
      const b = new THREE.Mesh(berryG, berryM); b.position.set(Math.cos(a) * r * 1.12, y + 0.05, Math.sin(a) * r * 1.12); ink(b, 0.022);
      const shine = new THREE.Mesh(shineG, shineM); shine.position.set(Math.cos(a) * 0.07, 0.055, Math.sin(a) * 0.07); b.add(shine); berries.add(b);
    }
    scene.add(g);
    colliders.push({ x, z, r: 0.6 });
    bushes.push({ kind: 'berries', pos: new THREE.Vector3(x, h, z), group: g, berries, ready: true, timer: 0 });
  }
  // the first bush is always a short walk up from the beach, so the player finds food quickly
  const tryPlace = (tries, pick) => {
    for (let i = 0; i < tries; i++) {
      const [x, z] = pick(), h = heightAt(x, z);
      if (h > 1.1 && h < 6 && slope(x, z) < 1.3 && free(x, z, 1.2) && Math.hypot(x - TREE_POS.x, z - TREE_POS.z) > 6 && bushes.every(b => b.pos.distanceTo(new THREE.Vector3(x, h, z)) > 6)) { addBush(x, z); return true; }
    }
    return false;
  };
  tryPlace(400, () => [start.x + (rand() - 0.5) * 10, start.z - 7 - rand() * 7]);
  let placed = 1;
  for (let i = 0; i < 2000 && placed < 12; i++) {
    if (tryPlace(1, () => [(rand() - 0.5) * 110, (rand() - 0.5) * 110])) placed++;
  }

  // ---------- fish in the shallows ----------
  const fishBodyG = new THREE.SphereGeometry(0.21, 16, 12); fishBodyG.scale(0.7, 0.5, 1.4);
  const finG = new THREE.ConeGeometry(0.13, 0.22, 3); finG.rotateX(Math.PI / 2); finG.translate(0, 0, 0.36);
  const fishCols = [0xffa62b, 0xfff2c9, 0xff6b57];
  const ringG = new THREE.RingGeometry(0.5, 0.58, 28); ringG.rotateX(-Math.PI / 2);
  const ringM = new THREE.MeshBasicMaterial({ color: 0xe9fbff, transparent: true, opacity: 0.6, depthWrite: false });
  const fish = [], ripples = [];

  // shallow spots along the shore: the first one close to the start, east along the beach
  const spotAngles = [Math.PI / 2 - 0.32, Math.PI / 2 + 0.75, 0.15, Math.PI + 0.4, -Math.PI / 2 + 0.3];
  for (const a of spotAngles) {
    // walk outward from the dry shore until the water is a good wading depth
    const shore = findShore(a, 0.2);
    let spot = null;
    for (let k = 0; k < 40; k++) {
      const r = Math.hypot(shore.x, shore.z) + k * 0.25, x = Math.cos(a) * r, z = Math.sin(a) * r, h = heightAt(x, z);
      if (h < -0.4) { spot = new THREE.Vector3(x, h, z); break; }
    }
    if (!spot) continue;
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group(), mat = M(fishCols[(rand() * 3) | 0], { emissive: 0x222222 });
      g.add(ink(new THREE.Mesh(fishBodyG, mat), 0.025), ink(new THREE.Mesh(finG, mat), 0.02));
      scene.add(g);
      fish.push({ kind: 'fish', home: spot, group: g, angle: rand() * 6.28, radius: 0.9 + i * 0.6, speed: (0.8 + rand() * 0.5) * (i ? -1 : 1),
                  ready: true, timer: 0, pos: new THREE.Vector3() });
    }
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(ringG, ringM.clone()); r.position.set(spot.x, 0.03, spot.z); scene.add(r);
      ripples.push({ mesh: r, phase: i * 1.2 });
    }
  }

  function update(dt, t) {
    for (const b of bushes) {
      if (!b.ready && (b.timer -= dt) <= 0) { b.ready = true; b.berries.visible = true; }
    }
    for (const f of fish) {
      if (!f.ready) { if ((f.timer -= dt) <= 0) { f.ready = true; f.group.visible = true; } continue; }
      f.angle += f.speed * dt;
      const x = f.home.x + Math.cos(f.angle) * f.radius, z = f.home.z + Math.sin(f.angle) * f.radius;
      f.pos.set(x, -0.12 + Math.sin(t * 3 + f.angle) * 0.03, z);
      f.group.position.copy(f.pos);
      // face along the circle
      const dx = -Math.sin(f.angle) * Math.sign(f.speed), dz = Math.cos(f.angle) * Math.sign(f.speed);
      f.group.rotation.y = Math.atan2(-dx, -dz);
      f.group.children[1].rotation.y = Math.sin(t * 12 + f.angle) * 0.4;
    }
    for (const r of ripples) {
      const k = ((t * 0.45 + r.phase) % 1.8) / 1.8;
      r.mesh.scale.setScalar(0.4 + k * 2.4); r.mesh.material.opacity = 0.55 * (1 - k);
    }
  }

  /** The thing the fox can interact with right now, if any. */
  function nearest(foxPos, facing) {
    let best = null, bestD = Infinity;
    for (const b of bushes) {
      if (!b.ready) continue;
      const d = Math.hypot(foxPos.x - b.pos.x, foxPos.z - b.pos.z);
      if (d < 1.9 && d < bestD) { best = b; bestD = d; }
    }
    for (const f of fish) {
      if (!f.ready) continue;
      const d = Math.hypot(foxPos.x - f.pos.x, foxPos.z - f.pos.z);
      if (d < 3.2 && d < bestD) { best = f; bestD = d; }
    }
    return best;
  }

  function eatBush(b) { b.ready = false; b.timer = BERRY_REGROW; b.berries.visible = false; }
  function catchFish(f) { f.ready = false; f.timer = FISH_RESPAWN; f.group.visible = false; }
  /** After a pounce lands: was a fish close enough? */
  function fishAt(p, r = 1.25) {
    return fish.find(f => f.ready && Math.hypot(p.x - f.pos.x, p.z - f.pos.z) < r) || null;
  }

  return { bushes, fish, update, nearest, eatBush, catchFish, fishAt };
}
