// The cartoon look: cel-shaded materials, ink outlines, puffy shapes and wind.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// three soft bands of light: shade, mid, lit. The shade band stays high so nothing turns muddy.
const ramp = new THREE.DataTexture(new Uint8Array([135, 195, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;

export const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...o });

export const wind = { value: 0 };    // shared clock for everything that sways

/** Make a material sway: the higher the vertex, the more it moves. */
export function sway(mat, amount = 0.12) {
  mat.onBeforeCompile = s => {
    s.uniforms.uWind = wind; s.uniforms.uSway = { value: amount };
    s.vertexShader = 'uniform float uWind;\nuniform float uSway;\n' + s.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
      #else
        float phase = 0.0;
      #endif
      float bend = max(position.y, 0.0) * uSway;
      transformed.x += sin(uWind * 1.7 + phase) * bend;
      transformed.z += cos(uWind * 1.3 + phase) * bend * 0.6;`);
  };
  mat.customProgramCacheKey = () => 'sway';
  return mat;
}

// ---------- ink outlines: a slightly bigger copy of the shape, showing only its back faces ----------
export const INK = 0x35213a;
const inkCache = new Map();
export function inkMaterial(thickness, color = INK, swayAmount = 0) {
  const key = `${thickness}|${color}|${swayAmount}`;
  if (inkCache.has(key)) return inkCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = s => {
    s.uniforms.uInk = { value: thickness }; s.uniforms.uWind = wind; s.uniforms.uSway = { value: swayAmount };
    s.vertexShader = 'uniform float uInk;\nuniform float uWind;\nuniform float uSway;\n' + s.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position + normalize(normal) * uInk;
      #ifdef USE_INSTANCING
        float phase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
      #else
        float phase = 0.0;
      #endif
      float bend = max(position.y, 0.0) * uSway;
      transformed.x += sin(uWind * 1.7 + phase) * bend;
      transformed.z += cos(uWind * 1.3 + phase) * bend * 0.6;`);
  };
  m.customProgramCacheKey = () => 'ink';
  inkCache.set(key, m);
  return m;
}

const hullCache = new WeakMap();
/** The same shape with seams welded, so the outline has no gaps at hard edges. */
export function hull(geo) {
  if (!hullCache.has(geo)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', geo.getAttribute('position').clone());
    if (geo.index) g.setIndex(geo.index.clone());
    const w = mergeVertices(g, 1e-3); w.computeVertexNormals();
    hullCache.set(geo, w);
  }
  return hullCache.get(geo);
}

/** Add an ink outline to a mesh. */
export function ink(mesh, thickness = 0.03, color = INK) {
  const o = new THREE.Mesh(hull(mesh.geometry), inkMaterial(thickness, color));
  o.userData.ink = true;
  mesh.add(o);
  return mesh;
}

/** A shaded mesh with its outline. */
export function inked(geo, mat, thickness = 0.03) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return ink(m, thickness);
}

// ---------- shapes ----------
/** A round lumpy ball: rocks, moss and leaf clumps. */
export function blob(radius, detail = 2, lump = 0.12, seed = 1) {
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  raw.deleteAttribute('uv'); raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const k = 1 + lump * (Math.sin(n.x * 4.1 + seed) * Math.sin(n.y * 3.7 + seed * 2) + 0.6 * Math.sin(n.z * 5.3 + seed * 3));
    v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Several balls joined into one puffy shape. parts: [x, y, z, radius] */
export function puff(parts, detail = 2) {
  return mergeGeometries(parts.map(([x, y, z, r], i) => blob(r, detail, 0.07, i * 2.3 + 1).translate(x, y, z)));
}
