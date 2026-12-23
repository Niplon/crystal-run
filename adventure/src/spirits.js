// Shadow spirits: dark wolf-like shapes that come out at night.
// They are not evil, something in them is broken. They can't hurt the fox badly:
// a touch chills it (costs hunger) and pushes it back. They avoid the ancient tree's light.
import * as THREE from 'three';
import { heightAt, DEEP, TREE_POS } from './world.js';
import { toon, ink, blob } from './toon.js';

export const TREE_SAFE = 10;        // the ancient tree's light keeps them this far away
const SEE = 13, SPEED_WANDER = 1.6, SPEED_CHASE = 4.6, COUNT = 4;

function buildModel() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const shade = toon(0x2a2450, { emissive: 0x14103a, transparent: true, opacity: 0.85 });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xc9f4ff });
  const torso = new THREE.Mesh(blob(0.55, 2, 0.12, 2), shade); torso.scale.set(0.8, 0.8, 1.6); torso.position.y = 0.85; body.add(torso);
  const head = new THREE.Group(); head.position.set(0, 1.25, -0.85); body.add(head);
  head.add(new THREE.Mesh(blob(0.36, 2, 0.08, 5), shade));
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 4), shade); snout.rotation.x = -Math.PI / 2; snout.position.set(0, -0.08, -0.4); head.add(snout);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 4), shade); ear.position.set(s * 0.18, 0.35, 0.05); head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), eyeM); eye.position.set(s * 0.15, 0.05, -0.3); head.add(eye);
  }
  const legs = [];
  for (const [x, z] of [[-0.25, -0.5], [0.25, -0.5], [-0.25, 0.55], [0.25, 0.55]]) {
    const p = new THREE.Group(); p.position.set(x, 0.75, z);
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.04, 0.75, 4), shade); l.position.y = -0.37; p.add(l); body.add(p); legs.push(p);
  }
  // wisps trailing from the back, like smoke
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4, 5), shade); tail.position.set(0, 1.0, 1.2); tail.rotation.x = Math.PI / 2 + 0.4; body.add(tail);
  const rim = []; g.traverse(o => { if (o.isMesh && o.material === shade) rim.push(o); });
  rim.forEach(o => ink(o, 0.035, 0x8a6bff));
  return { g, body, legs, tail, shade };
}

export function buildSpirits(scene) {
  const list = [];
  for (let i = 0; i < COUNT; i++) {
    const m = buildModel(); m.g.visible = false; scene.add(m.g);
    list.push({ m, pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, fade: 0, active: false, rest: 0, wander: new THREE.Vector3(), phase: Math.random() * 10 });
  }
  const glow = new THREE.PointLight(0x7f8cff, 0, 6, 2); scene.add(glow); // faint cold light near the closest one

  /** Pick a spawn point on dry land, out of sight but not too far. */
  function spawn(s, fox) {
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 14;
      const x = fox.pos.x + Math.cos(a) * r, z = fox.pos.z + Math.sin(a) * r;
      if (heightAt(x, z) > 0.6 && Math.hypot(x - TREE_POS.x, z - TREE_POS.z) > TREE_SAFE + 2) {
        s.pos.set(x, heightAt(x, z), z); s.wander.copy(s.pos); s.active = true; s.fade = 0; s.rest = 0; return;
      }
    }
  }

  /**
   * night: 0..1, hidden: the fox is safe (in the den).
   * Returns the spirit that touched the fox this frame, if any.
   */
  function update(dt, t, fox, night, hidden) {
    let touched = null, closest = Infinity, closestPos = null;
    const out = night < 0.6;                       // dawn: they leave
    for (const s of list) {
      if (!s.active) { if (!out && dt > 0) spawn(s, fox); else continue; }
      s.fade = Math.max(0, Math.min(1, s.fade + (out ? -dt * 0.6 : dt * 0.5)));
      if (out && s.fade <= 0) { s.active = false; s.m.g.visible = false; continue; }

      const toFox = new THREE.Vector3(fox.pos.x - s.pos.x, 0, fox.pos.z - s.pos.z), d = toFox.length();
      const foxSafe = hidden || Math.hypot(fox.pos.x - TREE_POS.x, fox.pos.z - TREE_POS.z) < TREE_SAFE;
      let want;
      if (s.rest > 0) {                            // after touching the fox, drift away for a while
        s.rest -= dt; want = toFox.clone().normalize().multiplyScalar(-SPEED_WANDER);
      } else if (d < SEE && !foxSafe && !out) {
        want = toFox.clone().normalize().multiplyScalar(SPEED_CHASE);
      } else {
        if (s.pos.distanceTo(s.wander) < 1.5 || Math.random() < dt * 0.05) {
          const a = Math.random() * Math.PI * 2;
          s.wander.set(s.pos.x + Math.cos(a) * 8, 0, s.pos.z + Math.sin(a) * 8);
        }
        want = new THREE.Vector3(s.wander.x - s.pos.x, 0, s.wander.z - s.pos.z).normalize().multiplyScalar(SPEED_WANDER);
      }
      s.vel.lerp(want, Math.min(1, dt * 2.5));
      const nx = s.pos.x + s.vel.x * dt, nz = s.pos.z + s.vel.z * dt;
      // stay on land and out of the tree's light
      if (heightAt(nx, nz) > DEEP + 0.4 && Math.hypot(nx - TREE_POS.x, nz - TREE_POS.z) > TREE_SAFE) { s.pos.x = nx; s.pos.z = nz; }
      else { s.vel.multiplyScalar(-0.5); s.wander.copy(s.pos); }
      s.pos.y = Math.max(heightAt(s.pos.x, s.pos.z), -0.3);

      if (s.vel.lengthSq() > 0.05) {
        const target = Math.atan2(-s.vel.x, -s.vel.z);
        let dd = target - s.heading; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); s.heading += dd * Math.min(1, dt * 6);
      }
      const { g, body, legs, tail, shade } = s.m;
      g.visible = s.fade > 0.01; g.position.copy(s.pos); g.rotation.y = s.heading;
      shade.opacity = 0.85 * s.fade;
      s.phase += dt * (2 + s.vel.length() * 2);
      const sw = Math.sin(s.phase) * 0.6 * Math.min(1, s.vel.length() / 3);
      legs[0].rotation.x = legs[3].rotation.x = sw; legs[1].rotation.x = legs[2].rotation.x = -sw;
      body.position.y = 0.15 + Math.sin(t * 2 + s.phase * 0.2) * 0.12;   // they hover a little
      tail.rotation.z = Math.sin(t * 3 + s.phase) * 0.3;

      if (!foxSafe && s.rest <= 0 && s.fade > 0.6 && d < 1.3) { touched = s; s.rest = 8; }
      if (d < closest) { closest = d; closestPos = s.pos; }
    }
    glow.intensity = closestPos && closest < 14 ? 3 * (1 - closest / 14) : 0;
    if (closestPos) glow.position.copy(closestPos).add(new THREE.Vector3(0, 1.2, 0));
    return { touched, closest };
  }

  function clear() { for (const s of list) { s.active = false; s.fade = 0; s.m.g.visible = false; } }
  return { update, clear, list };
}
