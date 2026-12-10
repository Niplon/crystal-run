// The fox: model built from shapes, plus movement, gravity, collisions and animation.
import * as THREE from 'three';
import { heightAt, DEEP } from './world.js';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o });

function buildModel() {
  const root = new THREE.Group();          // turns to face the movement direction (model faces -z)
  const body = new THREE.Group();          // bobs while running
  root.add(body);
  const fur = M(0xe8843c), cream = M(0xfff1dc), dark = M(0x2a1f1c);

  const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), fur);
  torso.scale.set(0.9, 0.82, 1.35); torso.position.y = 0.62; body.add(torso);
  const chest = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), cream);
  chest.position.set(0, 0.55, -0.38); chest.scale.set(0.9, 0.9, 0.7); body.add(chest);

  const head = new THREE.Group(); head.position.set(0, 0.95, -0.55); body.add(head);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), fur); head.add(skull);
  const cheeks = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), cream);
  cheeks.position.set(0, -0.1, -0.12); cheeks.scale.set(1.2, 0.7, 1); head.add(cheeks);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 6), cream);
  snout.rotation.x = -Math.PI / 2; snout.position.set(0, -0.06, -0.36); head.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), dark); nose.position.set(0, -0.04, -0.53); head.add(nose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 4), fur);
    ear.position.set(s * 0.16, 0.3, 0.02); ear.rotation.z = -s * 0.25; head.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 4), dark);
    inner.position.set(s * 0.16, 0.28, -0.04); inner.rotation.z = -s * 0.25; head.add(inner);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), dark);
    eye.position.set(s * 0.12, 0.06, -0.25); head.add(eye);
  }

  const legs = [];
  for (const [x, z] of [[-0.17, -0.32], [0.17, -0.32], [-0.17, 0.34], [0.17, 0.34]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.48, z);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.46, 5), dark); leg.position.y = -0.23;
    pivot.add(leg); body.add(pivot); legs.push(pivot);
  }

  const tail = new THREE.Group(); tail.position.set(0, 0.7, 0.5); body.add(tail);
  const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.85, 6), fur); tailMesh.position.y = 0.4; tailMesh.rotation.x = Math.PI; tail.add(tailMesh);
  const tip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), cream); tip.position.y = 0.82; tail.add(tip);
  tail.rotation.x = 1.15;

  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, head, legs, tail };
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
    const g = heightAt(this.pos.x, this.pos.z);
    this.blob.position.set(this.pos.x, Math.max(g, 0.02) + 0.03, this.pos.z);
    this.blob.scale.setScalar(Math.max(0.4, 1 - (this.pos.y - g) * 0.2));
    this.blob.visible = g > -0.1;
  }
}
