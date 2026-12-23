// The fox: model built from shapes, plus movement, gravity, collisions and animation.
import * as THREE from 'three';
import { heightAt, DEEP } from './world.js';
import { toon, inked } from './toon.js';

function buildModel() {
  const root = new THREE.Group();          // turns to face the movement direction (model faces -z)
  const body = new THREE.Group();          // bobs while running
  root.add(body);
  const fur = toon(0xff8a2a, { emissive: 0x2a0e00 }), cream = toon(0xfff6e6, { emissive: 0x221a12 });
  const dark = toon(0x4a2c2a), pink = toon(0xff9d9d, { emissive: 0x331111 });
  const black = new THREE.MeshBasicMaterial({ color: 0x21141c }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const ball = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1, line = 0.028) => {
    const geo = new THREE.SphereGeometry(r, 24, 16);
    const m = line ? inked(geo, mat, line / Math.min(sx, sy, sz)) : new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m;
  };

  body.add(ball(0.4, fur, 0, 0.62, 0.05, 0.95, 0.9, 1.28));
  body.add(ball(0.29, cream, 0, 0.58, -0.3, 0.92, 0.95, 0.85, 0));

  // a big round head with big shiny eyes
  const head = new THREE.Group(); head.position.set(0, 1.04, -0.5); body.add(head);
  head.add(ball(0.38, fur, 0, 0.02, 0, 1.08, 0.95, 0.95));
  for (const s of [-1, 1]) head.add(ball(0.17, cream, s * 0.17, -0.12, -0.2, 1.15, 0.85, 0.85, 0));
  head.add(ball(0.13, cream, 0, -0.1, -0.35, 1, 0.8, 1.1, 0.02));
  head.add(ball(0.055, black, 0, -0.05, -0.5, 1.25, 0.9, 0.9, 0));
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(s * 0.165, 0.07, -0.335); head.add(eye); eyes.push(eye);
    eye.add(ball(0.082, black, 0, 0, 0, 0.9, 1.2, 0.55, 0));
    eye.add(ball(0.03, white, -0.018, 0.038, -0.045, 1, 1, 0.5, 0));
    eye.add(ball(0.014, white, 0.022, -0.03, -0.048, 1, 1, 0.5, 0));
    head.add(ball(0.055, pink, s * 0.29, -0.07, -0.27, 1.3, 0.7, 0.4, 0));          // rosy cheek

    const ear = new THREE.Group(); ear.position.set(s * 0.22, 0.27, 0.02); ear.rotation.z = -s * 0.32; head.add(ear);
    const outer = inked(new THREE.ConeGeometry(0.17, 0.42, 16), fur, 0.026); outer.position.y = 0.14; outer.scale.z = 0.6; ear.add(outer);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.26, 12), pink); inner.position.set(0, 0.1, -0.075); inner.scale.z = 0.4; ear.add(inner);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 12), dark); tip.position.y = 0.28; tip.scale.z = 0.72; ear.add(tip);
  }

  const legs = [];
  for (const [x, z] of [[-0.19, -0.27], [0.19, -0.27], [-0.19, 0.38], [0.19, 0.38]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.48, z);
    const leg = inked(new THREE.CapsuleGeometry(0.095, 0.24, 6, 12), fur, 0.025); leg.position.y = -0.2; pivot.add(leg);
    pivot.add(ball(0.105, dark, 0, -0.39, -0.03, 1, 0.75, 1.2, 0.022));
    body.add(pivot); legs.push(pivot);
  }

  // a fluffy brush of a tail with a white tip
  const tail = new THREE.Group(); tail.position.set(0, 0.7, 0.48); body.add(tail);
  const lathe = pts => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20);
  tail.add(inked(lathe([[0.02, 0], [0.13, 0.1], [0.24, 0.34], [0.27, 0.52], [0.22, 0.68]]), fur, 0.028));
  tail.add(inked(lathe([[0.22, 0.68], [0.16, 0.82], [0.08, 0.92], [0.004, 0.99]]), cream, 0.028));
  tail.rotation.x = 1.15;

  root.traverse(o => { if (o.isMesh) { o.castShadow = !o.userData.ink; o.receiveShadow = false; } });
  return { root, body, head, legs, tail, eyes };
}

export class Fox {
  constructor(scene, start, colliders) {
    this.m = buildModel();
    scene.add(this.m.root);
    this.colliders = colliders;
    this.pos = start.clone();
    this.vel = new THREE.Vector3();
    this.vy = 0; this.grounded = true; this.facing = 0; // face north (-z), toward the island
    this.phase = 0; this.speed = 0; this.wading = false; this.blockedByWater = false;
    this.mods = { speed: 1, jump: 1 };  // hunger slows the fox down
    this.eatT = 0;                      // > 0 while eating (can't move)
    this.pounceT = 0;                   // > 0 while leaping at a fish
    this.sleepTarget = 0; this.sleepAmt = 0; // 1 = curled up asleep; the pose blends toward the target
    // round contact shadow so the fox stays readable in shade and mid-jump
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.22, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; scene.add(this.blob);
    this.sync(0);
  }

  /** move: {x, y} in -1..1 (y = forward), camYaw: camera yaw in radians */
  update(dt, move, jump, camYaw) {
    const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const want = fwd.multiplyScalar(move.y).add(right.multiplyScalar(move.x));
    if (want.lengthSq() > 1) want.normalize();
    if (this.eatT > 0) { this.eatT -= dt; want.set(0, 0, 0); }
    if (this.pounceT > 0) this.pounceT -= dt;

    const groundHere = heightAt(this.pos.x, this.pos.z);
    this.wading = groundHere < -0.15;
    const maxSpeed = (this.wading ? 3.2 : 6.5) * this.mods.speed;
    const accel = this.pounceT > 0 ? 0 : this.grounded ? 14 : 5;
    this.vel.x += (want.x * maxSpeed - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (want.z * maxSpeed - this.vel.z) * Math.min(1, accel * dt);

    // horizontal move, axis by axis so the fox slides along obstacles
    this.blockedByWater = false;
    for (const axis of ['x', 'z']) {
      const old = this.pos[axis];
      this.pos[axis] += this.vel[axis] * dt;
      if (heightAt(this.pos.x, this.pos.z) < DEEP) { this.pos[axis] = old; this.vel[axis] = 0; this.blockedByWater = true; }
    }
    for (const c of this.colliders) {
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + 0.35;
      if (d < min && d > 1e-4) { this.pos.x = c.x + (dx / d) * min; this.pos.z = c.z + (dz / d) * min; }
    }

    // vertical: gravity, jump, stick to slopes
    const ground = heightAt(this.pos.x, this.pos.z);
    if (jump && this.grounded && this.eatT <= 0) { this.vy = (this.wading ? 6 : 8.5) * this.mods.jump; this.grounded = false; }
    this.vy -= 26 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground || (this.grounded && this.vy <= 0 && this.pos.y - ground < 0.5)) {
      this.pos.y = ground; this.vy = 0; this.grounded = true;
    } else this.grounded = false;

    // face movement direction
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (speed > 0.3) {
      const target = Math.atan2(-this.vel.x, -this.vel.z);
      let d = target - this.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 12);
    }
    this.speed = speed;
    this.sync(dt);
  }

  /** Stop and eat for a moment. */
  eat(seconds = 1.4) { this.eatT = seconds; this.vel.set(0, 0, 0); }

  /** Leap forward, e.g. at a fish. Returns false if the fox is in the air. */
  pounce(dir) {
    if (!this.grounded || this.eatT > 0) return false;
    if (dir) this.facing = Math.atan2(-dir.x, -dir.z);
    this.vel.set(-Math.sin(this.facing) * 5.5, 0, -Math.cos(this.facing) * 5.5);
    this.vy = 6.5; this.grounded = false; this.pounceT = 0.5;
    return true;
  }

  sync(dt) {
    const { root, body, legs, tail, head } = this.m;
    root.position.copy(this.pos);
    root.rotation.y = this.facing;
    const run = this.grounded ? Math.min(1, this.speed / 6.5 || 0) : 0;
    this.phase += dt * (4 + this.speed * 2.2);
    const sw = Math.sin(this.phase) * 0.9 * run;
    legs[0].rotation.x = sw; legs[3].rotation.x = sw; legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
    if (!this.grounded) legs.forEach((l, i) => (l.rotation.x = i < 2 ? -0.7 : 0.7));
    body.position.y = Math.abs(Math.sin(this.phase)) * 0.08 * run;
    body.rotation.x = this.grounded ? 0 : Math.max(-0.35, Math.min(0.35, this.vy * 0.04));
    tail.rotation.z = Math.sin(this.phase * 0.5) * (0.15 + 0.25 * (1 - run));
    head.rotation.x = Math.sin(this.phase * 0.25) * 0.04 * (1 - run);
    if (this.eatT > 0) { // head down, nibbling
      head.rotation.x = -0.75 + Math.sin(this.eatT * 22) * 0.12;
      body.rotation.x = -0.18;
    }
    // sleeping: lie down, legs tucked, head on the paws, tail wrapped along the side, slow breathing
    this.sleepAmt += (this.sleepTarget - this.sleepAmt) * Math.min(1, dt * 2.5);
    const k = this.sleepAmt;
    if (k > 0.001) {
      this.sleepPhase = (this.sleepPhase || 0) + dt;
      body.position.y = -0.3 * k;
      legs[0].rotation.x = legs[1].rotation.x = -1.35 * k;
      legs[2].rotation.x = legs[3].rotation.x = 1.35 * k;
      head.rotation.x = -0.5 * k; head.rotation.z = 0.25 * k;
      tail.rotation.x = 1.15 + (0.15 - 1.15) * k; tail.rotation.z = 1.45 * k;
      body.scale.set(1, 1 + Math.sin(this.sleepPhase * 1.8) * 0.035 * k, 1);
    } else { body.scale.set(1, 1, 1); head.rotation.z = 0; tail.rotation.x = 1.15; }
    // blink now and then; eyes stay shut while asleep
    this.blinkT = (this.blinkT ?? 3) - dt;
    if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 3.5;
    const lid = k > 0.4 || this.blinkT < 0 ? 0.12 : 1;
    this.m.eyes.forEach(e => (e.scale.y = lid));
    const g = heightAt(this.pos.x, this.pos.z);
    this.blob.position.set(this.pos.x, Math.max(g, 0.02) + 0.03, this.pos.z);
    this.blob.scale.setScalar(Math.max(0.4, 1 - (this.pos.y - g) * 0.2));
    this.blob.visible = g > -0.1;
  }
}
