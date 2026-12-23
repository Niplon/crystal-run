// The guide spirit: a softly glowing deer with owl wings who keeps the ancient tree.
import * as THREE from 'three';
import { heightAt, TREE_POS } from './world.js';
import { toon, ink } from './toon.js';

const RIM = 0x2b7f92;

function buildModel() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);   // model faces -z
  const coat = toon(0xc4eef7, { emissive: 0x17404c }), belly = toon(0xf4fdff, { emissive: 0x3a555c });
  const antler = toon(0xfff0b8, { emissive: 0x7a6420 }), wingA = toon(0x9fe8ff, { emissive: 0x1f5c70 }), wingB = toon(0xc9b8ff, { emissive: 0x3a2c78 });
  const black = new THREE.MeshBasicMaterial({ color: 0x14303a }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const add = (parent, geo, mat, x, y, z, line = 0.028) => {
    const m = new THREE.Mesh(geo, mat);
    if (line) ink(m, line, RIM);
    m.position.set(x, y, z); parent.add(m); return m;
  };
  const sphere = r => new THREE.SphereGeometry(r, 20, 14);

  add(body, new THREE.CapsuleGeometry(0.42, 0.7, 8, 20).rotateX(Math.PI / 2), coat, 0, 1.35, 0.1);
  add(body, sphere(0.3), belly, 0, 1.25, -0.38, 0);
  for (const [x, z] of [[-0.24, -0.4], [0.24, -0.4], [-0.24, 0.55], [0.24, 0.55]]) {
    add(body, new THREE.CylinderGeometry(0.085, 0.05, 1.05, 10), coat, x, 0.6, z, 0.022);
    add(body, sphere(0.085), black, x, 0.07, z - 0.02, 0);
  }
  add(body, sphere(0.16), belly, 0, 1.55, 0.95);                              // tail
  const neck = add(body, new THREE.CapsuleGeometry(0.17, 0.6, 6, 14), coat, 0, 1.9, -0.55);
  neck.rotation.x = -0.35;

  const head = new THREE.Group(); head.position.set(0, 2.4, -0.75); body.add(head);
  add(head, sphere(0.32), coat, 0, 0, 0);
  add(head, sphere(0.19), belly, 0, -0.1, -0.26, 0.022).scale.set(1, 0.85, 1.15);
  add(head, sphere(0.055), black, 0, -0.06, -0.48, 0);
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(s * 0.14, 0.07, -0.27); head.add(eye); eyes.push(eye);
    add(eye, sphere(0.065), black, 0, 0, 0, 0).scale.set(0.9, 1.2, 0.6);
    add(eye, sphere(0.022), white, -0.015, 0.03, -0.038, 0);
    const ear = add(head, new THREE.ConeGeometry(0.1, 0.42, 10), coat, s * 0.36, 0.13, 0.03, 0.022);
    ear.rotation.z = -s * 1.15; ear.scale.z = 0.5;
    // branching antlers
    const horn = new THREE.Group(); horn.position.set(s * 0.14, 0.26, 0.02); horn.rotation.z = -s * 0.35; head.add(horn);
    add(horn, new THREE.CylinderGeometry(0.025, 0.045, 0.7, 7), antler, 0, 0.32, 0, 0.018);
    for (const [y, a, len] of [[0.34, -0.9, 0.34], [0.55, 0.8, 0.28]]) {
      const tine = add(horn, new THREE.CylinderGeometry(0.018, 0.03, len, 6), antler, -s * Math.sin(a) * len / 2, y + Math.cos(a) * len / 2, 0, 0.016);
      tine.rotation.z = s * a;
    }
    add(horn, sphere(0.05), white, 0, 0.72, 0, 0);
  }

  // owl wings: two rows of rounded feathers on each side
  const wings = [-1, 1].map(s => {
    const wing = new THREE.Group(); wing.position.set(s * 0.36, 1.62, -0.05); body.add(wing);
    const feather = (mat, len, x, y, z, a) => {
      const g = new THREE.SphereGeometry(0.5, 12, 8).scale(len, 0.09, 0.3).translate(s * len * 0.5, 0, 0);
      const f = add(wing, g, mat, s * x, y, z, 0.016); f.rotation.y = -s * a; f.rotation.z = s * 0.12;
    };
    for (let i = 0; i < 5; i++) feather(wingA, 1.35 - i * 0.14, i * 0.04, -i * 0.04, i * 0.17, i * 0.17);
    for (let i = 0; i < 3; i++) feather(wingB, 0.75 - i * 0.08, 0, 0.09 - i * 0.02, i * 0.18, i * 0.2);
    return { g: wing, s };
  });

  root.traverse(o => { if (o.isMesh) { o.castShadow = !o.userData.ink; o.receiveShadow = false; } });
  return { root, body, head, wings, eyes };
}

export function buildGuide(scene, start, colliders) {
  // she stands on the side of the tree that faces the beach
  const x = TREE_POS.x + 2.4, z = TREE_POS.z + 4.2;
  const pos = new THREE.Vector3(x, heightAt(x, z), z);
  const m = buildModel(); m.root.position.copy(pos); scene.add(m.root);
  colliders.push({ x, z, r: 0.6 });
  const home = Math.atan2(-(start.x - x), -(start.z - z));
  m.root.rotation.y = home;
  const light = new THREE.PointLight(0x9fe8ff, 3, 7, 1.6); light.position.set(x, pos.y + 2.2, z); scene.add(light);

  let heading = home, spread = 0;
  function update(dt, t, foxPos, talking) {
    const near = Math.hypot(foxPos.x - x, foxPos.z - z) < 9;
    const want = near ? Math.atan2(-(foxPos.x - x), -(foxPos.z - z)) : home;
    heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * Math.min(1, dt * 3);
    m.root.rotation.y = heading;
    spread += ((talking ? 1 : near ? 0.55 : 0) - spread) * Math.min(1, dt * 3);
    for (const w of m.wings) {
      w.g.rotation.y = -w.s * (1 - spread) * 1.15;                                 // folded back when alone
      w.g.rotation.z = w.s * (spread * 0.4 + Math.sin(t * 2.2) * 0.1 * (0.3 + spread));
    }
    m.body.position.y = 0.04 + Math.sin(t * 1.4) * 0.04;
    m.head.rotation.x = talking ? -0.2 + Math.sin(t * 3) * 0.05 : Math.sin(t * 0.7) * 0.05;
    m.eyes.forEach(e => (e.scale.y = t % 4.3 < 0.14 ? 0.12 : 1));
    light.intensity = 2.5 + Math.sin(t * 2) * 0.5 + (talking ? 1.5 : 0);
  }
  return { pos, update, kind: 'guide' };
}
