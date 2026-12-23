// Little things that make the world feel alive: dust, splashes and butterflies.
import * as THREE from 'three';
import { heightAt, rng } from './world.js';
import { toon, blob } from './toon.js';

export function buildEffects(scene, start) {
  // ---------- dust and water puffs ----------
  const puffG = blob(0.12, 1, 0.1), pool = [];
  for (let i = 0; i < 36; i++) {
    const m = new THREE.Mesh(puffG, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    m.visible = false; scene.add(m);
    pool.push({ m, life: 0, max: 1, vel: new THREE.Vector3(), size: 1 });
  }
  let next = 0, stepTimer = 0, wasGrounded = true;
  const DUST = 0xf4e2b8, SPLASH = 0xdff8ff;

  function burst(pos, color, n, spread, up, size) {
    for (let i = 0; i < n; i++) {
      const p = pool[next++ % pool.length], a = Math.random() * Math.PI * 2;
      p.m.position.set(pos.x + Math.cos(a) * 0.2, pos.y + 0.08, pos.z + Math.sin(a) * 0.2);
      p.vel.set(Math.cos(a) * spread, up * (0.5 + Math.random()), Math.sin(a) * spread);
      p.m.material.color.set(color); p.m.visible = true;
      p.life = p.max = 0.45 + Math.random() * 0.25; p.size = size * (0.7 + Math.random() * 0.6);
    }
  }

  // ---------- butterflies ----------
  const rand = rng(99), wingG = new THREE.CircleGeometry(0.11, 10);
  wingG.scale(1, 0.75, 1); wingG.translate(0.11, 0, 0); wingG.rotateX(-Math.PI / 2);
  const colors = [0xff9ecb, 0xffd84d, 0x8fd0ff, 0xc9a2ff, 0xffa862];
  const butterflies = [];
  for (let tries = 0; butterflies.length < 14 && tries < 600; tries++) {
    const near = butterflies.length < 5;           // a few greet the player at the beach
    const x = near ? start.x + (rand() - 0.5) * 16 : (rand() - 0.5) * 80;
    const z = near ? start.z - 4 - rand() * 12 : (rand() - 0.5) * 80;
    if (heightAt(x, z) < 1.1) continue;
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: colors[butterflies.length % colors.length], side: THREE.DoubleSide });
    const l = new THREE.Mesh(wingG, mat), r = new THREE.Mesh(wingG, mat); r.scale.x = -1;
    g.add(l, r, new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.11, 3, 6).rotateX(Math.PI / 2), toon(0x3b2a35)));
    scene.add(g);
    butterflies.push({ g, l, r, x, z, p: rand() * 10 });
  }

  function update(dt, t, fox, night, resting) {
    // dust or splashes under the running fox, and a bigger puff on landing
    const g = heightAt(fox.pos.x, fox.pos.z), wet = g < 0.05;
    const at = fox.pos.clone(); if (wet) at.y = 0;
    if (!resting && dt > 0) {
      if (fox.grounded && !wasGrounded) burst(at, wet ? SPLASH : DUST, wet ? 9 : 6, 1.5, wet ? 2.2 : 0.6, 1.1);
      wasGrounded = fox.grounded;
      if (fox.grounded && fox.speed > 2.5 && (stepTimer -= dt) <= 0) {
        burst(at, wet ? SPLASH : DUST, wet ? 3 : 1, 0.5, wet ? 1.6 : 0.5, wet ? 0.8 : 0.7);
        stepTimer = 0.13;
      }
    }
    for (const p of pool) {
      if (!p.m.visible) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      const k = p.life / p.max;
      p.vel.y -= 4 * dt; p.m.position.addScaledVector(p.vel, dt);
      p.m.scale.setScalar(p.size * (1.6 - k)); p.m.material.opacity = 0.75 * k;
    }
    for (const b of butterflies) {
      b.g.visible = night < 0.4;
      if (!b.g.visible) continue;
      const a = t * 0.35 + b.p;
      const x = b.x + Math.sin(a) * 2.2 + Math.sin(a * 2.7) * 0.6, z = b.z + Math.cos(a * 0.8) * 2.2;
      const y = Math.max(heightAt(x, z), 0) + 0.9 + Math.sin(a * 4) * 0.25;
      b.g.rotation.y = Math.atan2(b.g.position.x - x, b.g.position.z - z);
      b.g.position.set(x, y, z);
      const flap = Math.sin(t * 16 + b.p) * 1.1;
      b.l.rotation.z = flap; b.r.rotation.z = -flap;
    }
  }
  return { update };
}
