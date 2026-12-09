// Spirit Land – the island, the fox, the camera, the controls and food.
import * as THREE from 'three';
import { buildWorld, heightAt, TREE_POS } from './world.js';
import { Fox } from './fox.js';
import { Input } from './input.js';
import { buildFood, BERRY_FOOD, FISH_FOOD } from './food.js';

const $ = id => document.getElementById(id);
const screen = $('screen');

// ---------- renderer, scene, light ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
screen.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe7c7a1, 35, 150);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);

scene.add(new THREE.HemisphereLight(0xfff0dc, 0x3c6b5a, 1.6));
const sun = new THREE.DirectionalLight(0xffd9ad, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(-0.55, 0.7, -0.45).normalize();

const world = buildWorld(scene);
const fox = new Fox(scene, world.start, world.colliders);
const food = buildFood(scene, world.start, world.colliders);
const input = new Input(screen, { joyBase: $('joyBase'), joyKnob: $('joyKnob'), jumpBtn: $('jump'), actBtn: $('act') });

// ---------- hunger ----------
// 0..100. Starts low: the fox hasn't eaten since the flood. Empty never kills, it only slows the fox down.
const DRAIN = 100 / 600;             // a full belly lasts about 10 minutes
const hunger = { value: 40 };
function feed(n) {
  hunger.value = Math.min(100, hunger.value + n);
  const el = $('meter'); el.classList.remove('fed'); void el.offsetWidth; el.classList.add('fed');
}
function updateHunger(dt) {
  hunger.value = Math.max(0, hunger.value - DRAIN * dt);
  const v = hunger.value;
  fox.mods.speed = v <= 0 ? 0.6 : v < 25 ? 0.8 : 1;
  fox.mods.jump = v <= 0 ? 0.7 : v < 25 ? 0.85 : 1;
  $('food').style.width = v + '%';
  $('meter').classList.toggle('low', v < 25);
  $('hungry').style.opacity = v < 25 ? String(Math.min(0.9, (25 - v) / 25 + 0.25)) : '0';
  if (v < 25) once('hungry', 'הבטן מקרקרת. השועל נחלש – צריך לאכול משהו.');
  if (v <= 0) once('starving', 'השועל רעב מאוד וכמעט לא מסוגל לרוץ. פירות או דג – עכשיו.');
}

// ---------- quests ----------
const quest = { berries: false, fish: false };
function renderQuest() {
  const done = quest.berries && quest.fish;
  $('quest').innerHTML = done
    ? '<b>אוכל ✓</b><span class="next">הבא: מסתור לפני הלילה (בקרוב)</span>'
    : `<b>למצוא אוכל</b><span class="${quest.berries ? 'ok' : ''}">${quest.berries ? '✓' : '○'} לאכול פירות יער</span>` +
      `<span class="${quest.fish ? 'ok' : ''}">${quest.fish ? '✓' : '○'} לתפוס דג במים הרדודים</span>`;
}
renderQuest();

// ---------- interaction: eat berries, leap at fish ----------
const ICON = { berries: '🍓', fish: '🐟' }, VERB = { berries: 'לאכול פירות', fish: 'לזנק על הדג' };
let target = null, leaping = false;
function updateInteraction(act) {
  target = fox.eatT > 0 || leaping ? null : food.nearest(fox.pos);
  const pr = $('prompt'), btn = $('act');
  if (target) { pr.querySelector('span').textContent = VERB[target.kind]; btn.textContent = ICON[target.kind]; btn.setAttribute('aria-label', VERB[target.kind]); }
  pr.hidden = btn.hidden = !target;
  if (target?.kind === 'fish') once('fishnear', 'דגים! הם מהירים. התקרבו וזנקו עליהם ברגע הנכון.');

  if (act && target?.kind === 'berries') {
    food.eatBush(target); fox.eat(); feed(BERRY_FOOD);
    if (!quest.berries) {
      quest.berries = true; renderQuest();
      sayNow('פירות חמוצים־מתוקים. זה עוזר, אבל לא יחזיק לאורך זמן.',
          'במים הרדודים ליד החוף משהו נוצץ… אולי דגים?');
    }
  } else if (act && target?.kind === 'fish') {
    const dir = target.pos.clone().sub(fox.pos).setY(0).normalize();
    if (fox.pounce(dir)) leaping = true;
  }
  // while leaping, any fish close to the fox is caught
  if (leaping) {
    const f = food.fishAt(fox.pos, 1.0);
    if (f) {
      food.catchFish(f); feed(FISH_FOOD); leaping = false; fox.eat(1.8);
      if (!quest.fish) { quest.fish = true; renderQuest(); sayNow('תפסת דג! סוף סוף ארוחה אמיתית.'); }
    } else if (fox.grounded && fox.pounceT <= 0) {
      leaping = false; once('miss', 'פספוס. הדגים חוזרים במעגל – נסו שוב כשהם מתקרבים.');
    }
  }
  if (quest.berries && quest.fish) once('fed', 'הבטן מלאה. אבל השמש כבר נמוכה… צריך למצוא מסתור לפני הלילה.');
}

// ---------- camera: orbits behind the fox ----------
const cam = { yaw: 0, pitch: 0.38, dist: 8, target: fox.pos.clone().add(new THREE.Vector3(0, 1.1, 0)) };
function updateCamera(dt, look, zoom, moving) {
  cam.yaw -= look.dx * 0.006;
  cam.pitch = Math.min(1.2, Math.max(0.08, cam.pitch + look.dy * 0.004));
  cam.dist = Math.min(14, Math.max(4, cam.dist + zoom * 0.8));
  // swing gently behind the fox while it runs forward, unless the player turned the camera recently
  if (moving && fox.speed > 1 && performance.now() - input.lastLook > 1500) {
    let d = fox.facing - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 2.4) cam.yaw += d * Math.min(1, dt * 0.9);
  }
  const want = fox.pos.clone().add(new THREE.Vector3(0, 1.1, 0));
  cam.target.lerp(want, Math.min(1, dt * 10));
  const off = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)).multiplyScalar(cam.dist);
  const p = cam.target.clone().add(off);
  p.y = Math.max(p.y, heightAt(p.x, p.z) + 0.7, 0.5);   // never under the ground or the water
  camera.position.copy(p);
  camera.lookAt(cam.target);
}

// ---------- resize ----------
new ResizeObserver(() => {
  const w = screen.clientWidth, h = screen.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 68 : 55;
  camera.updateProjectionMatrix();
}).observe(screen);

// ---------- story lines ----------
const toastEl = $('toast');
let toastQueue = [], toastTimer = 0;
function say(...lines) { toastQueue.push(...lines); if (toastTimer <= 0) nextToast(); }
/** A reaction to something the player just did: show it now, ahead of queued story lines. */
function sayNow(...lines) { toastQueue = [...lines, ...toastQueue]; nextToast(); }
function nextToast() {
  const line = toastQueue.shift();
  if (!line) { toastEl.classList.remove('show'); toastTimer = 0; return; }
  toastEl.textContent = line; toastEl.classList.add('show');
  toastTimer = 3.2 + line.length * 0.035;
}
const seen = new Set();
function once(key, ...lines) { if (!seen.has(key)) { seen.add(key); say(...lines); } }

// ---------- game state ----------
let state = 'intro'; // intro | play | paused
const ov = $('ov');
function begin() {
  if (state === 'intro') {
    say('המים נסוגו. השועל מתעורר על חוף זר, רטוב ולבד.',
        'הבית נעלם. עכשיו צריך למצוא אוכל, מסתור… ואולי גם להקה.',
        'השועל רעב. אולי יש משהו לאכול בשיחים שמעל החוף.');
    setTimeout(() => once('hint', matchMedia('(pointer:coarse)').matches
      ? 'גררו בצד שמאל כדי לזוז, ובצד ימין כדי להסתכל מסביב.'
      : 'WASD או החצים לזוז, רווח לקפוץ, וגרירה עם העכבר כדי להסתכל מסביב.'), 400);
  }
  state = 'play'; ov.hidden = true; input.enabled = true; $('pz').textContent = '❚❚';
  for (const el of document.querySelectorAll('[data-intro]')) el.hidden = true;
  $('ovT').hidden = false;
}
function pause() {
  if (state === 'play') {
    state = 'paused'; input.enabled = false; input.reset();
    $('ovT').textContent = 'הפסקה'; $('ovP').textContent = 'השועל נח רגע. הוא מחכה לכם.';
    $('go').textContent = 'המשך'; ov.hidden = false; $('pz').textContent = '▶';
  } else if (state === 'paused') begin();
}
$('go').onclick = begin;
$('pz').onclick = pause;
addEventListener('keydown', e => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') pause();
  else if (state === 'intro' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); begin(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });

// ---------- loop ----------
camera.position.set(world.start.x, world.start.y + 6, world.start.z + 10);
cam.yaw = 0; // camera south of the fox, looking north toward the island
let last = performance.now(), t = 0;
function frame(now) {
  const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now; t += dt;
  const live = state === 'play';
  const inp = live ? input.poll() : { move: { x: 0, y: 0 }, jump: false, act: false, look: { dx: 0, dy: 0 }, zoom: 0 };
  if (state === 'intro') cam.yaw = Math.sin(t * 0.15) * 0.5;   // slow sway behind the title slide
  fox.update(live ? dt : 0, inp.move, inp.jump, cam.yaw);
  updateCamera(dt, inp.look, inp.zoom, inp.move.y > 0.2);
  world.update(t);
  food.update(live ? dt : 0, t);

  // the sun's shadow box follows the fox
  sun.target.position.copy(fox.pos);
  sun.position.copy(fox.pos).addScaledVector(SUN_DIR, 60);

  if (live) {
    updateHunger(dt);
    updateInteraction(inp.act);
    if (fox.blockedByWater) once('deep', 'המים עמוקים מדי. השועל לא מעז להיכנס פנימה.');
    if (fox.wading) once('wade', 'המים קרים. כדאי לא להתרחק מהחוף.');
    if (fox.pos.distanceTo(TREE_POS) < 14) once('tree', 'עץ עתיק, גבוה מכל השאר. אורות קטנים מרחפים בין הענפים…', 'משהו כאן ער. אבל עוד לא הזמן.');
    if (toastTimer > 0 && (toastTimer -= Math.min(real, 0.25)) <= 0) nextToast(); // real seconds, so slow devices still read at normal speed
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__gameReady = true;
window.__game = { fox, food, hunger, quest, cam }; // handle for tests and debugging in the console
$('loading').hidden = true;
