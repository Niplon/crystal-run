// Day and night: the clock, the sun and moon, sky colour, fog, stars and light.
import * as THREE from 'three';

// time of day: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset
export const CYCLE = 480;              // seconds for a full day at normal speed
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = h => new THREE.Color(h);

export function createDayNight(scene, { sun, hemi, sky, sunDisc }) {
  const clock = { tod: 0.62, hold: 0.68 };   // hold: the clock waits here until the story lets evening come

  const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xeef3ff, fog: false, transparent: true }));
  scene.add(moon);

  // stars on the upper half of the sky
  const N = 700, sp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * Math.PI * 2, v = Math.acos(1 - Math.random() * 0.95), r = 360;
    sp.set([Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r, Math.sin(v) * Math.sin(u) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);

  const state = { sunDir: new THREE.Vector3(), lightDir: new THREE.Vector3(), night: 0, elev: 0 };
  const col = {
    skyDay: C(0xffffff), skyDusk: C(0xffb98f), skyNight: C(0x1c2550),
    fogDay: C(0xe7c7a1), fogDusk: C(0xd9906d), fogNight: C(0x172038),
    sunLow: C(0xff9b5e), sunHigh: C(0xfff1dc), moon: C(0x9fb4ff),
    hemiSkyDay: C(0xfff0dc), hemiSkyNight: C(0x5d74b8), hemiGroundDay: C(0x3c6b5a), hemiGroundNight: C(0x1b2a3a),
  };
  const tmp = new THREE.Color();

  /** Advance the clock and set every light for the current time. */
  function update(dt, running) {
    if (running) {
      const next = clock.tod + dt / CYCLE;
      clock.tod = clock.hold != null && clock.tod <= clock.hold && next > clock.hold ? clock.hold : next % 1;
    }
    const a = (clock.tod - 0.25) * Math.PI * 2;      // sun angle: rises in the east (+x), sets in the west
    state.sunDir.set(Math.cos(a) * 0.85, Math.sin(a), -0.45).normalize();
    const elev = state.sunDir.y; state.elev = elev;
    const day = smooth(-0.12, 0.25, elev);            // 1 in daylight, 0 at night
    const dusk = (1 - Math.abs(smooth(-0.15, 0.45, elev) * 2 - 1)); // peaks around sunrise and sunset
    state.night = 1 - day;

    // one directional light plays both sun and moon, so there is always one shadow
    if (elev > -0.06) {
      state.lightDir.copy(state.sunDir);
      sun.intensity = 2.7 * smooth(-0.06, 0.3, elev);
      sun.color.lerpColors(col.sunLow, col.sunHigh, smooth(0.05, 0.5, elev));
    } else {
      state.lightDir.copy(state.sunDir).negate();
      sun.intensity = 0.75 * smooth(0.06, 0.3, -elev);
      sun.color.copy(col.moon);
    }
    hemi.intensity = 0.55 + 1.05 * day;
    hemi.color.lerpColors(col.hemiSkyNight, col.hemiSkyDay, day);
    hemi.groundColor.lerpColors(col.hemiGroundNight, col.hemiGroundDay, day);

    tmp.lerpColors(col.skyNight, col.skyDay, day).lerp(col.skyDusk, dusk * 0.55);
    sky.material.color.copy(tmp);
    scene.fog.color.lerpColors(col.fogNight, col.fogDay, day).lerp(col.fogDusk, dusk * 0.4);
    scene.fog.near = 25 + 10 * day; scene.fog.far = 95 + 55 * day;

    sunDisc.position.copy(state.sunDir).multiplyScalar(300); sunDisc.lookAt(0, 0, 0);
    sunDisc.visible = elev > -0.08;
    moon.position.copy(state.sunDir).multiplyScalar(-300); moon.lookAt(0, 0, 0);
    moon.material.opacity = smooth(0, 0.25, -elev); moon.visible = elev < 0.05;
    stars.material.opacity = smooth(0.0, 0.3, -elev);
    return state;
  }

  const isNight = () => state.elev < -0.05;
  return { clock, update, state, isNight };
}
