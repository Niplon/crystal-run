// The island: terrain, water, sky, plants, rocks and the ancient tree.
// Everything is built in code from Three.js shapes (no asset files).
import * as THREE from 'three';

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

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });

// Many copies of one shape drawn in a single call.
class Batch {
  constructor(geo, mat, { shadow = true, colors = false } = {}) {
    this.geo = geo; this.mat = mat; this.shadow = shadow; this.colors = colors; this.items = [];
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
    scene.add(mesh); return mesh;
  }
}

export function buildWorld(scene) {
  const colliders = []; // {x, z, r} circles the fox can't walk through
  const rand = rng(1337);

  // ---------- sky ----------
  const skyGeo = new THREE.SphereGeometry(400, 24, 16);
  const skyCols = [], top = new THREE.Color(0x2c4f72), mid = new THREE.Color(0x8fb6c9), low = new THREE.Color(0xf3c99a);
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

  // ---------- terrain ----------
  const SIZE = 170, SEG = 150;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, cols = [];
  const cWet = new THREE.Color(0x8a7656), cSand = new THREE.Color(0xd8c08c), cGrass = new THREE.Color(0x6aa35c),
        cGrass2 = new THREE.Color(0x4f8f55), cHigh = new THREE.Color(0x3d7350), cMud = new THREE.Color(0x9b8a5e);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const c = new THREE.Color(), n = vnoise(x * 0.3, z * 0.3);
    if (h < -0.2) c.copy(cWet);
    else if (h < 0.5) c.lerpColors(cWet, cSand, smooth(-0.2, 0.3, h));
    else if (h < 1.3) c.lerpColors(cSand, cMud, smooth(0.5, 1.0, h)).lerp(cGrass, smooth(0.9, 1.3, h));
    else c.lerpColors(cGrass, cGrass2, n).lerp(cHigh, smooth(4.5, 7.5, h));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  ground.receiveShadow = true; scene.add(ground);

  // ---------- water ----------
  const water = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({
    color: 0x3e8c99, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.82 }));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y; water.receiveShadow = true; scene.add(water);

  // ---------- plants & rocks ----------
  const trunkG = new THREE.CylinderGeometry(0.16, 0.24, 1.4, 6); trunkG.translate(0, 0.7, 0);
  const pineG = new THREE.ConeGeometry(1, 2.4, 7); pineG.translate(0, 2.4, 0);
  const pine2G = new THREE.ConeGeometry(0.75, 1.8, 7); pine2G.translate(0, 3.4, 0);
  const crownG = new THREE.IcosahedronGeometry(1.25, 0); crownG.translate(0, 2.3, 0);
  const bushG = new THREE.IcosahedronGeometry(0.6, 0); bushG.translate(0, 0.35, 0);
  const rockG = new THREE.DodecahedronGeometry(0.8, 0);
  const reedG = new THREE.CylinderGeometry(0.025, 0.04, 1.3, 4); reedG.translate(0, 0.65, 0);
  const tuftG = new THREE.ConeGeometry(0.12, 0.45, 4); tuftG.translate(0, 0.22, 0);
  const flowerG = new THREE.OctahedronGeometry(0.09, 0); flowerG.translate(0, 0.35, 0);
  const logG = new THREE.CylinderGeometry(0.22, 0.26, 2.6, 7); logG.rotateZ(Math.PI / 2);
  const branchG = new THREE.CylinderGeometry(0.06, 0.09, 1.6, 5); branchG.rotateZ(Math.PI / 2);

  const white = (o = {}) => M(0xffffff, o);
  const trunks = new Batch(trunkG, M(0x6e4a35));
  const pines = new Batch(pineG, white(), { colors: true });
  const pines2 = new Batch(pine2G, white(), { colors: true });
  const crowns = new Batch(crownG, white(), { colors: true });
  const bushes = new Batch(bushG, white(), { colors: true });
  const rocks = new Batch(rockG, white(), { colors: true });
  const reeds = new Batch(reedG, M(0x8fae5a), { shadow: false });
  const tufts = new Batch(tuftG, white(), { shadow: false, colors: true });
  const flowers = new Batch(flowerG, white({ emissive: 0x222222 }), { shadow: false, colors: true });
  const logs = new Batch(logG, M(0x7d5a40));
  const branches = new Batch(branchG, M(0x6b5040), { shadow: false });

  const leafCols = [0x2f7a5c, 0x3d8b5a, 0x2a6b55, 0x4f9a5a];
  const crownCols = [0x5aa05a, 0x77b35c, 0x8cbf5a, 0xd39b4a];
  const rockCols = [0x7d746d, 0x8a8178, 0x6c655f];
  const flowerCols = [0xf6d06b, 0xf28c8c, 0xc9a2f2, 0xffffff];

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
      tufts.add(V(x, h, z), rand() * 6, 0.7 + rand() * 0.8, rand() < 0.5 ? 0x7fbf5f : 0x5e9e52);
      if (rand() < 0.25) flowers.add(V(x + 0.3, h, z + 0.2), rand() * 6, 0.8 + rand() * 0.6, flowerCols[(rand() * 4) | 0]);
    }
  }

  // flood debris along the shore near the start
  for (let i = 0; i < 26; i++) {
    const a = Math.PI / 2 + (rand() - 0.5) * 1.3, sh = findShore(a, 0.1), x = sh.x + (rand() - 0.5) * 3, z = sh.z + (rand() - 0.5) * 2;
    const h = heightAt(x, z);
    if (Math.hypot(x - start.x, z - start.z) < 2.5) continue;
    rand() < 0.4 ? logs.add(V(x, h + 0.15, z), rand() * 6, V(0.6 + rand() * 0.6, 1, 1)) : branches.add(V(x, h + 0.06, z), rand() * 6, 0.8 + rand() * 0.8);
  }

  [trunks, pines, pines2, crowns, bushes, rocks, reeds, tufts, flowers, logs, branches].forEach(b => b.build(scene));

  // ---------- the ancient tree ----------
  const ancient = new THREE.Group(), th = heightAt(TREE_POS.x, TREE_POS.z);
  ancient.position.set(TREE_POS.x, th - 0.3, TREE_POS.z);
  const bark = M(0x5b4032);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 7, 9), bark); trunk.position.y = 3.5; ancient.add(trunk);
  for (let i = 0; i < 6; i++) { // roots
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.45, 2.6, 5), bark), a = (i / 6) * Math.PI * 2;
    r.position.set(Math.cos(a) * 1.4, 0.35, Math.sin(a) * 1.4); r.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1); ancient.add(r);
  }
  const canopyM = [M(0x3f8a6a), M(0x4f9d72), M(0x2f7660)];
  [[0, 8.2, 0, 3.4], [2.6, 7.2, 0.6, 2.4], [-2.4, 7.4, -0.8, 2.6], [0.4, 7, 2.5, 2.2], [-0.6, 7.4, -2.6, 2.3], [0.2, 10, 0, 2.2]]
    .forEach(([x, y, z, r], i) => { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), canopyM[i % 3]); c.position.set(x, y, z); ancient.add(c); });
  ancient.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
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

  return { start, colliders, update, sky, sunDisc };
}
