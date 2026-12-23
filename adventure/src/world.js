// The island: terrain, water, sky, plants, rocks and the ancient tree.
// Everything is built in code from Three.js shapes (no asset files).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon, sway, wind, hull, inkMaterial, ink, blob, puff } from './toon.js';

// ---------- deterministic noise ----------
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z) {
  return vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.15;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function rng(seed) { // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WATER_Y = 0;
export const DEEP = -0.9;           // below this the fox can't go
export const TREE_POS = new THREE.Vector3(0, 0, -8); // the ancient tree

/** Ground height at (x, z). Water surface is at y = 0. */
export function heightAt(x, z) {
  const r = Math.hypot(x * 0.95, z * 1.05) + (vnoise(x * 0.05 + 3, z * 0.05 + 7) - 0.5) * 14;
  let h = 6.5 * (1 - smooth(26, 58, r)) - 3;
  h += (fbm(x * 0.04, z * 0.04) - 0.5) * 5 * (1 - smooth(36, 56, r));
  h += 4 * Math.exp(-((x - TREE_POS.x) ** 2 + (z - TREE_POS.z) ** 2) / 180);
  return h;
}

/** Walking from the south edge inward, the first point that is dry land. */
export function findShore(angle = Math.PI / 2, minH = 0.35) {
  for (let r = 75; r > 0; r -= 0.25) {
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    if (heightAt(x, z) > minH) return new THREE.Vector3(x, heightAt(x, z), z);
  }
  return new THREE.Vector3(0, heightAt(0, 0), 0);
}

const M = (color, o = {}) => toon(color, o);

// Many copies of one shape drawn in a single call, with an optional ink outline around each.
class Batch {
  constructor(geo, mat, { shadow = true, colors = false, outline = 0, swayAmount = 0 } = {}) {
    Object.assign(this, { geo, mat, shadow, colors, outline, swayAmount }); this.items = [];
    if (swayAmount) sway(mat, swayAmount);
  }
  add(pos, rotY = 0, scale = 1, color = null, rotX = 0, rotZ = 0) {
    this.items.push({ pos: pos.clone(), rotY, rotX, rotZ, scale, color });
  }
  build(scene) {
    if (!this.items.length) return null;
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, this.items.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
    this.items.forEach((it, i) => {
      e.set(it.rotX, it.rotY, it.rotZ); q.setFromEuler(e);
      typeof it.scale === 'number' ? s.setScalar(it.scale) : s.copy(it.scale);
      m.compose(it.pos, q, s); mesh.setMatrixAt(i, m);
      if (this.colors) mesh.setColorAt(i, new THREE.Color(it.color ?? 0xffffff));
    });
    mesh.castShadow = this.shadow; mesh.receiveShadow = true;
    scene.add(mesh);
    if (this.outline) {
      const o = new THREE.InstancedMesh(hull(this.geo), inkMaterial(this.outline, undefined, this.swayAmount), this.items.length);
      o.instanceMatrix = mesh.instanceMatrix; scene.add(o);
    }
    return mesh;
  }
}

export function buildWorld(scene) {
  const colliders = []; // {x, z, r} circles the fox can't walk through
  const canopies = [];  // {x, y, z, r} leafy balls the camera must not end up inside
  const rand = rng(1337);

  // ---------- sky ----------
  const skyGeo = new THREE.SphereGeometry(400, 32, 24);
  const skyCols = [], top = new THREE.Color(0x3f8fe0), mid = new THREE.Color(0x8ed4f5), low = new THREE.Color(0xffe2b8);
  const p = skyGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 400, c = new THREE.Color();
    t > 0.15 ? c.lerpColors(mid, top, Math.min(1, (t - 0.15) / 0.6)) : c.lerpColors(low, mid, Math.max(0, (t + 0.05) / 0.2));
    skyCols.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCols, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(14, 32), new THREE.MeshBasicMaterial({ color: 0xffe2b0, fog: false }));
  sunDisc.position.set(-150, 55, -260); sunDisc.lookAt(0, 0, 0); scene.add(sunDisc);

  // ---------- clouds ----------
  const cloudM = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const clouds = new THREE.Group(); scene.add(clouds);
  const cloudRand = rng(55);
  for (let i = 0; i < 11; i++) {
    const g = puff([[0, 0, 0, 9], [9, -1.5, 1, 6.5], [-9, -2, -1, 6], [3, 4, -1, 6], [15, -3, 0, 4], [-15, -3.5, 0, 3.5]], 2);
    // white on top, soft lilac underneath, flat bottom
    const p = g.attributes.position, col = [], c = new THREE.Color(), lo = new THREE.Color(0xc9c4ee), hi = new THREE.Color(0xffffff);
    for (let k = 0; k < p.count; k++) {
      if (p.getY(k) < -4) p.setY(k, -4 + (p.getY(k) + 4) * 0.15);
      c.lerpColors(lo, hi, smooth(-4, 4, p.getY(k))); col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, cloudM);
    const a = (i / 11) * Math.PI * 2 + cloudRand() * 0.4, r = 250 + cloudRand() * 80;
    m.position.set(Math.cos(a) * r, 45 + cloudRand() * 80, Math.sin(a) * r);
    m.scale.setScalar(0.8 + cloudRand() * 0.9); m.lookAt(0, m.position.y, 0);
    clouds.add(m);
  }

  // ---------- terrain ----------
  const SIZE = 170, SEG = 150;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, cols = [];
  const cWet = new THREE.Color(0xc9a56e), cSand = new THREE.Color(0xffe0a0), cGrass = new THREE.Color(0x8fd45a),
        cGrass2 = new THREE.Color(0x6cc456), cHigh = new THREE.Color(0x4fae62), cMud = new THREE.Color(0xd9c56f),
        cSun = new THREE.Color(0xb5e35c);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const c = new THREE.Color(), n = vnoise(x * 0.3, z * 0.3);
    if (h < -0.2) c.copy(cWet);
    else if (h < 0.5) c.lerpColors(cWet, cSand, smooth(-0.2, 0.3, h));
    else if (h < 1.3) c.lerpColors(cSand, cMud, smooth(0.5, 1.0, h)).lerp(cGrass, smooth(0.9, 1.3, h));
    else c.lerpColors(cGrass, cGrass2, smooth(0.35, 0.65, n)).lerp(cSun, smooth(0.55, 0.75, vnoise(x * 0.09 + 11, z * 0.09 + 5))).lerp(cHigh, smooth(4.5, 7.5, h));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const ground = new THREE.Mesh(g, toon(0xffffff, { vertexColors: true }));
  ground.receiveShadow = true; scene.add(ground);

  // ---------- water: cartoon bands, a foam line along the shore and little sparkles ----------
  const RES = 256, depth = new Uint8Array(RES * RES);
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = ((i + 0.5) / RES - 0.5) * SIZE, z = ((j + 0.5) / RES - 0.5) * SIZE;
    depth[j * RES + i] = Math.max(0, Math.min(255, (heightAt(x, z) + 3) / 4 * 255)); // height -3..1
  }
  const depthTex = new THREE.DataTexture(depth, RES, RES, THREE.RedFormat);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter; depthTex.needsUpdate = true;
  const waterM = new THREE.ShaderMaterial({
    transparent: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uLight: { value: new THREE.Color(0xffffff) }, uHeight: { value: null },
      uShallow: { value: new THREE.Color(0x6fe3d8) }, uDeep: { value: new THREE.Color(0x2589c8) } }]),
    vertexShader: `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uLight, uShallow, uDeep; uniform sampler2D uHeight;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vWorld.xz, uv = p / ${SIZE}.0 + 0.5;
        float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        float h = mix(-3.0, texture2D(uHeight, uv).r * 4.0 - 3.0, inside);
        float d = -h + sin(p.x * 0.7 + uTime * 1.1) * 0.03 + cos(p.y * 0.9 - uTime * 0.9) * 0.03;
        vec3 col = mix(uShallow, uDeep, smoothstep(0.1, 1.9, d));
        col = mix(col, uDeep, 0.25 * step(1.1, d));
        // foam: a solid edge at the shore and a second line that rolls in
        float foam = 1.0 - smoothstep(0.07, 0.11, d);
        float roll = fract(uTime * 0.22);
        foam = max(foam, (1.0 - smoothstep(0.025, 0.05, abs(d - 0.62 + roll * 0.5))) * sin(roll * 3.14159));
        // short drifting wave strokes on open water
        vec2 q = p * 0.45 + vec2(uTime * 0.12, uTime * 0.05);
        float w = sin(q.x * 2.1 + sin(q.y * 1.7)) * sin(q.y * 2.6 + sin(q.x * 1.3));
        foam = max(foam, 0.45 * smoothstep(0.93, 0.96, w) * step(0.5, d));
        col = mix(col, vec3(1.0), clamp(foam, 0.0, 1.0));
        gl_FragColor = vec4(col * uLight, mix(0.72, 0.95, smoothstep(0.0, 1.0, d)) + foam * 0.2);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  waterM.uniforms.uHeight.value = depthTex;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), waterM);
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y; scene.add(water);

  // ---------- plants & rocks ----------
  const trunkG = new THREE.CylinderGeometry(0.17, 0.28, 1.6, 8); trunkG.translate(0, 0.8, 0);
  // a pine tier: a soft bell with a rounded skirt
  const tier = (r, h, y) => new THREE.LatheGeometry(
    [[0, 0.12], [r * 0.72, 0], [r, 0.14], [r * 0.82, 0.34], [r * 0.42, h * 0.66], [0.02, h]].map(([a, b]) => new THREE.Vector2(a, b)), 12).translate(0, y, 0);
  const pineG = mergeGeometries([tier(1.15, 1.7, 1.0), tier(0.92, 1.5, 2.0)]);
  const pine2G = tier(0.68, 1.35, 3.0);
  const crownG = puff([[0, 2.3, 0, 1.05], [0.75, 2.05, 0.2, 0.68], [-0.72, 2.1, -0.15, 0.72], [0.1, 3.05, -0.1, 0.7], [-0.1, 2.0, 0.75, 0.62]]);
  const bushG = puff([[0, 0.38, 0, 0.5], [0.38, 0.28, 0.1, 0.34], [-0.36, 0.3, -0.08, 0.38]]);
  const rockG = blob(0.8, 1, 0.14, 2);
  const reedG = mergeGeometries([new THREE.CylinderGeometry(0.02, 0.035, 1.3, 5).translate(0, 0.65, 0),
                                 new THREE.CapsuleGeometry(0.055, 0.2, 2, 6).translate(0, 1.3, 0)]);
  // a tuft of curved grass blades
  const blade = (a, lean, h) => new THREE.ConeGeometry(0.06, h, 3, 1, true).translate(0, h / 2, 0).rotateZ(lean).rotateY(a).translate(Math.cos(a) * 0.07, 0, -Math.sin(a) * 0.07);
  const tuftG = mergeGeometries([blade(0, -0.35, 0.42), blade(1.3, -0.45, 0.3), blade(2.6, -0.3, 0.36), blade(3.9, -0.5, 0.26), blade(5.1, -0.25, 0.48)]);
  // a flower: five round petals (tinted per flower) on a stem
  const petals = [...Array(5)].map((_, i) => { const a = (i / 5) * Math.PI * 2; return new THREE.SphereGeometry(0.065, 6, 4).scale(1, 0.4, 1).translate(Math.cos(a) * 0.075, 0.36, Math.sin(a) * 0.075); });
  const flowerG = mergeGeometries(petals);
  const eyeG = mergeGeometries([new THREE.SphereGeometry(0.04, 8, 6).translate(0, 0.38, 0), new THREE.CylinderGeometry(0.012, 0.016, 0.36, 5).translate(0, 0.18, 0)]);
  const logG = new THREE.CylinderGeometry(0.22, 0.26, 2.6, 10); logG.rotateZ(Math.PI / 2);
  const branchG = new THREE.CylinderGeometry(0.06, 0.09, 1.6, 7); branchG.rotateZ(Math.PI / 2);

  const white = (o = {}) => M(0xffffff, o);
  const trunks = new Batch(trunkG, M(0x9a6440), { outline: 0.045 });
  const pines = new Batch(pineG, white(), { colors: true, outline: 0.045, swayAmount: 0.012 });
  const pines2 = new Batch(pine2G, white(), { colors: true, outline: 0.045, swayAmount: 0.012 });
  const crowns = new Batch(crownG, white(), { colors: true, outline: 0.045, swayAmount: 0.012 });
  const bushes = new Batch(bushG, white(), { colors: true, outline: 0.032, swayAmount: 0.03 });
  const rocks = new Batch(rockG, white(), { colors: true, outline: 0.024 });
  const reeds = new Batch(reedG, M(0xb3cf55), { shadow: false, swayAmount: 0.1 });
  const tufts = new Batch(tuftG, white(), { shadow: false, colors: true, swayAmount: 0.28 });
  const flowers = new Batch(flowerG, white({ emissive: 0x333333 }), { shadow: false, colors: true, swayAmount: 0.18 });
  const stems = new Batch(eyeG, M(0xffc93c, { emissive: 0x332200 }), { shadow: false, swayAmount: 0.18 });
  const logs = new Batch(logG, M(0xb57b4c), { outline: 0.03 });
  const branches = new Batch(branchG, M(0x9a6b4a), { shadow: false, outline: 0.022 });

  const leafCols = [0x35b07a, 0x4cc26a, 0x2ea385, 0x6ccf5e];
  const crownCols = [0x6fcf55, 0x9bdc4f, 0xff9fb8, 0xffb23f];
  const rockCols = [0xb9b3c9, 0xc9bfc4, 0xa7a6bd];
  const flowerCols = [0xffe066, 0xff7f9f, 0xc79bff, 0xffffff];

  const start = findShore();
  const keepClear = (x, z, r) =>
    Math.hypot(x - start.x, z - start.z) < r || Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < r + 3;
  const slope = (x, z) => Math.abs(heightAt(x + 0.6, z) - heightAt(x - 0.6, z)) + Math.abs(heightAt(x, z + 0.6) - heightAt(x, z - 0.6));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  for (let i = 0; i < 2600; i++) {
    const x = (rand() - 0.5) * 150, z = (rand() - 0.5) * 150, h = heightAt(x, z);
    const roll = rand();
    if (h > 1.3 && roll < 0.09 && !keepClear(x, z, 7) && slope(x, z) < 1.6) {
      const s = 0.8 + rand() * 0.8, base = V(x, h - 0.1, z);
      trunks.add(base, 0, V(s, s, s));
      if (rand() < 0.55) { pines.add(base, rand() * 6, s, leafCols[(rand() * 4) | 0]); pines2.add(base, rand() * 6, s, leafCols[(rand() * 4) | 0]); }
      else crowns.add(base, rand() * 6, V(s, s * (0.8 + rand() * 0.3), s), crownCols[(rand() * 4) | 0]);
      colliders.push({ x, z, r: 0.35 * s + 0.25 });
      canopies.push({ x, y: h + 2.4 * s, z, r: 1.35 * s });
    } else if (h > 0.4 && roll < 0.13 && !keepClear(x, z, 4)) {
      const s = 0.5 + rand() * 1.1;
      rocks.add(V(x, h + 0.2 * s, z), rand() * 6, V(s, s * (0.6 + rand() * 0.5), s), rockCols[(rand() * 3) | 0], rand(), rand());
      if (s > 0.8) colliders.push({ x, z, r: 0.7 * s });
    } else if (h > 1.1 && roll < 0.24 && !keepClear(x, z, 3)) {
      const s = 0.7 + rand() * 0.9;
      bushes.add(V(x, h - 0.05, z), rand() * 6, V(s, s * 0.8, s), leafCols[(rand() * 4) | 0]);
    } else if (h > -0.5 && h < 0.45 && roll < 0.5) {
      for (let k = 0; k < 4; k++) reeds.add(V(x + rand() * 0.5, h - 0.05, z + rand() * 0.5), 0, 0.6 + rand() * 0.7, null, (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3);
    } else if (h > 1.1 && roll < 0.85) {
      tufts.add(V(x, h, z), rand() * 6, 0.7 + rand() * 0.8, rand() < 0.5 ? 0x9ade58 : 0x6fc04e);
      if (rand() < 0.25) {
        const at = V(x + 0.3, heightAt(x + 0.3, z + 0.2), z + 0.2), rot = rand() * 6, size = 0.8 + rand() * 0.6;
        flowers.add(at, rot, size, flowerCols[(rand() * 4) | 0]); stems.add(at, rot, size);
      }
    }
  }

  // flood debris along the shore near the start
  for (let i = 0; i < 26; i++) {
    const a = Math.PI / 2 + (rand() - 0.5) * 1.3, sh = findShore(a, 0.1), x = sh.x + (rand() - 0.5) * 3, z = sh.z + (rand() - 0.5) * 2;
    const h = heightAt(x, z);
    if (Math.hypot(x - start.x, z - start.z) < 2.5) continue;
    rand() < 0.4 ? logs.add(V(x, h + 0.15, z), rand() * 6, V(0.6 + rand() * 0.6, 1, 1)) : branches.add(V(x, h + 0.06, z), rand() * 6, 0.8 + rand() * 0.8);
  }

  // keep the meeting place beside the ancient tree open, so nothing blocks the view of a conversation
  const meet = V(TREE_POS.x + 2.4, 0, TREE_POS.z + 4.2);
  const inMeet = p => Math.hypot(p.x - meet.x, p.z - meet.z) < 5.5;
  rocks.items = rocks.items.filter(it => !inMeet(it.pos));
  for (let i = colliders.length - 1; i >= 0; i--) if (inMeet(colliders[i])) colliders.splice(i, 1);

  // extra meadow grass and flower patches (their own random sequence, so the layout above stays put)
  const extra = rng(2024);
  for (let i = 0; i < 3200; i++) {
    const x = (extra() - 0.5) * 120, z = (extra() - 0.5) * 120, h = heightAt(x, z);
    if (h < 1.15) continue;
    if (vnoise(x * 0.18, z * 0.18) > 0.68) {
      const at = V(x, h, z), size = 0.7 + extra() * 0.5;
      flowers.add(at, extra() * 6, size, flowerCols[(vnoise(x * 0.07 + 9, z * 0.07) * 7 | 0) % 4]); stems.add(at, 0, size);
    } else tufts.add(V(x, h - 0.04, z), extra() * 6, 0.5 + extra() * 0.6, extra() < 0.5 ? 0x93da56 : 0x74c450);
  }

  [trunks, pines, pines2, crowns, bushes, rocks, reeds, tufts, flowers, stems, logs, branches].forEach(b => b.build(scene));

  // ---------- the ancient tree ----------
  const ancient = new THREE.Group(), th = heightAt(TREE_POS.x, TREE_POS.z);
  ancient.position.set(TREE_POS.x, th - 0.3, TREE_POS.z);
  const bark = M(0x8b5a45);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 7, 16), bark); trunk.position.y = 3.5; ancient.add(trunk);
  for (let i = 0; i < 6; i++) { // roots
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.45, 2.6, 8), bark), a = (i / 6) * Math.PI * 2;
    r.position.set(Math.cos(a) * 1.4, 0.35, Math.sin(a) * 1.4); r.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1); ancient.add(r);
  }
  const canopyM = [M(0x3fc29a), M(0x6ad6a0), M(0x2fa98f)];
  [[0, 8.2, 0, 3.4], [2.6, 7.2, 0.6, 2.4], [-2.4, 7.4, -0.8, 2.6], [0.4, 7, 2.5, 2.2], [-0.6, 7.4, -2.6, 2.3], [0.2, 10, 0, 2.2]]
    .forEach(([x, y, z, r], i) => { const c = new THREE.Mesh(blob(r, 3, 0.09, i + 1), canopyM[i % 3]); c.position.set(x, y, z); ancient.add(c); });
  const parts = []; ancient.traverse(o => { if (o.isMesh) parts.push(o); });
  for (const o of parts) { o.castShadow = true; o.receiveShadow = true; ink(o, 0.07); }
  // glowing lanterns hanging in the branches
  const glowM = new THREE.MeshBasicMaterial({ color: 0xbff6ff });
  const lanterns = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, l = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowM);
    l.position.set(Math.cos(a) * 2.6, 5.6 + (i % 3) * 0.5, Math.sin(a) * 2.6); ancient.add(l); lanterns.push(l);
  }
  const treeLight = new THREE.PointLight(0x9fe8ff, 6, 14, 1.6); treeLight.position.set(0, 5.5, 0); ancient.add(treeLight);
  scene.add(ancient);
  colliders.push({ x: TREE_POS.x, z: TREE_POS.z, r: 1.9 });

  // ---------- spirit motes (floating lights) ----------
  const N = 160, mp = new Float32Array(N * 3), seeds = [];
  for (let i = 0; i < N; i++) {
    const nearTree = i < 70, a = rand() * Math.PI * 2, r = nearTree ? 2 + rand() * 9 : 6 + rand() * 45;
    const x = (nearTree ? TREE_POS.x : 0) + Math.cos(a) * r, z = (nearTree ? TREE_POS.z : 0) + Math.sin(a) * r;
    const y = Math.max(heightAt(x, z), 0) + 0.6 + rand() * (nearTree ? 7 : 3);
    seeds.push({ x, y, z, p: rand() * 10 }); mp.set([x, y, z], i * 3);
  }
  const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d'), grd = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.25, '#c8f7ffcc'); grd.addColorStop(1, '#c8f7ff00');
  cx.fillStyle = grd; cx.fillRect(0, 0, 64, 64);
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    size: 0.35, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, color: 0xd9fbff }));
  scene.add(motes);

  function update(t, night = 0) {
    wind.value = t;
    waterM.uniforms.uTime.value = t;
    waterM.uniforms.uLight.value.copy(sky.material.color).lerp(new THREE.Color(0x3d5aa8), night * 0.35);
    cloudM.color.copy(sky.material.color);
    clouds.rotation.y = t * 0.004;
    water.position.y = WATER_Y + Math.sin(t * 0.8) * 0.04;
    lanterns.forEach((l, i) => { l.position.y += Math.sin(t * 1.5 + i) * 0.003; l.rotation.y = t + i; });
    treeLight.intensity = (5 + Math.sin(t * 1.3) * 1.2) * (1 + night * 2.2); // the tree shines brighter at night
    treeLight.distance = 14 + night * 8;
    motes.material.size = 0.35 + night * 0.2;
    const a = moteGeo.attributes.position;
    for (let i = 0; i < N; i++) {
      const s = seeds[i];
      a.setXYZ(i, s.x + Math.sin(t * 0.3 + s.p) * 0.8, s.y + Math.sin(t * 0.7 + s.p * 2) * 0.4, s.z + Math.cos(t * 0.25 + s.p) * 0.8);
    }
    a.needsUpdate = true;
  }

  return { start, colliders, canopies, update, sky, sunDisc };
}
