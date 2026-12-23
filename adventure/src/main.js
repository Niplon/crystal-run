// Spirit Land – the island, the fox, food, day and night, the den and the shadow spirits.
import * as THREE from 'three';
import { buildWorld, heightAt, TREE_POS } from './world.js';
import { Fox } from './fox.js';
import { Input } from './input.js';
import { buildFood, BERRY_FOOD, FISH_FOOD } from './food.js';
import { createDayNight } from './daynight.js';
import { buildDen } from './den.js';
import { buildSpirits, TREE_SAFE } from './spirits.js';
import { buildEffects } from './effects.js';
import { buildGuide } from './guide.js';
import { buildSparks } from './sparks.js';

const $ = id => document.getElementById(id);
const screen = $('screen');

// ---------- renderer, scene, light ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// no filmic tone mapping: cartoon colours should come out exactly as painted
screen.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe9ee, 50, 180);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);

const hemi = new THREE.HemisphereLight(0xfff0dc, 0x3c6b5a, 1.6);
const sun = new THREE.DirectionalLight(0xffd9ad, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
sun.shadow.intensity = 0.7;          // light, coloured shadows instead of black ones
scene.add(hemi, sun, sun.target);

const world = buildWorld(scene);
const fox = new Fox(scene, world.start, world.colliders);
const food = buildFood(scene, world.start, world.colliders);
const den = buildDen(scene, world.start, world.colliders);
const spirits = buildSpirits(scene);
const guide = buildGuide(scene, world.start, world.colliders);
const sparks = buildSparks(scene, world.colliders);
const effects = buildEffects(scene, world.start);
const sky = createDayNight(scene, { sun, hemi, sky: world.sky, sunDisc: world.sunDisc });
const input = new Input(screen, { joyBase: $('joyBase'), joyKnob: $('joyKnob'), jumpBtn: $('jump'), actBtn: $('act') });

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

// ---------- hunger ----------
// 0..100. Starts low: the fox hasn't eaten since the flood. Empty never kills, it only slows the fox down.
const DRAIN = 100 / 600;             // a full belly lasts about 10 minutes
const hunger = { value: 40 };
function feed(n) {
  hunger.value = Math.max(0, Math.min(100, hunger.value + n));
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
// stages: food -> spirit -> shelter -> morning (end of what is built so far)
const quest = { stage: 'food', berries: false, fish: false, met: false, foundDen: false, slept: false };
const SPARKS_NEEDED = 5;
let sparkCount = 0;
const line = (done, text) => `<span class="${done ? 'ok' : ''}">${done ? '✓' : '○'} ${text}</span>`;
function renderQuest() {
  const q = quest, el = $('quest');
  if (q.stage === 'food') el.innerHTML = '<b>למצוא אוכל</b>' + line(q.berries, 'לאכול פירות יער') + line(q.fish, 'לתפוס דג במים הרדודים');
  else if (q.stage === 'spirit') el.innerHTML = '<b>האורות בעץ העתיק</b>' + line(q.met, 'לדבר עם מי שמחכה ליד העץ') +
    (q.met ? line(sparkCount >= SPARKS_NEEDED, `לאסוף ניצוצות רוח (${Math.min(sparkCount, SPARKS_NEEDED)}/${SPARKS_NEEDED})`) + line(false, 'לחזור אל הרוח המדריכה') : '');
  else if (q.stage === 'shelter') el.innerHTML = '<b>מסתור לפני הלילה</b>' + line(q.foundDen, 'למצוא מחסה – עקבו אחרי האור') +
    line(den.open, `לפנות את הענפים (${den.clearedCount()}/3)`) + line(q.slept, 'לישון במאורה כשמחשיך');
  else el.innerHTML = '<b>אוכל ✓ · מסתור ✓</b><span class="next">הבא: להקה (בקרוב)</span>';
}
function setStage(stage) {
  quest.stage = stage;
  if (stage === 'shelter') { sky.clock.hold = null; den.beam.visible = !quest.foundDen; }  // evening may come now
  renderQuest();
}
renderQuest();

// ---------- talking with the guide ----------
const FOX = 'השועל', GUIDE = 'הרוח המדריכה';
const dlg = $('dialog');
let talk = null;   // { lines, i, done, opened }
function converse(lines, done) {
  talk = { lines, i: 0, done, opened: performance.now() };
  input.enabled = false; input.reset(); toastQueue = []; nextToast();
  // stand the fox in front of her, on the side it came from
  const away = new THREE.Vector3(fox.pos.x - guide.pos.x, 0, fox.pos.z - guide.pos.z);
  if (away.lengthSq() < 0.01) away.set(0, 0, 1);
  away.normalize().multiplyScalar(2.6).add(guide.pos);
  fox.pos.set(away.x, heightAt(away.x, away.z), away.z); fox.vel.set(0, 0, 0); fox.vy = 0; fox.grounded = true; fox.speed = 0;
  fox.facing = Math.atan2(-(guide.pos.x - away.x), -(guide.pos.z - away.z));
  $('prompt').hidden = $('act').hidden = true;
  showLine(); dlg.hidden = false; $('dlgNext').focus({ preventScroll: true });
}
function showLine() {
  const [who, text, then] = talk.lines[talk.i];
  $('dlgWho').textContent = who; $('dlgText').textContent = text;
  dlg.classList.toggle('me', who === FOX);
  then?.();
}
function advance() {
  if (!talk || state !== 'play' || performance.now() - talk.opened < 300) return;
  if (++talk.i < talk.lines.length) return showLine();
  const { done } = talk; talk = null; dlg.hidden = true; input.enabled = true; input.reset();
  done?.();
}
dlg.addEventListener('pointerup', advance);
$('dlgNext').addEventListener('click', e => { if (e.detail === 0) advance(); });   // keyboard activation only; taps arrive as pointerup
addEventListener('keydown', e => {
  if (!talk || e.repeat || !['Enter', 'Space', 'KeyE'].includes(e.code)) return;
  e.preventDefault(); advance();
});

/** The camera steps to the side so both the fox and the guide are in view. */
function dialogCamera(dt) {
  const mid = fox.pos.clone().add(guide.pos).multiplyScalar(0.5);
  const along = guide.pos.clone().sub(fox.pos).setY(0).normalize();
  const side = new THREE.Vector3(-along.z, 0, along.x);
  const narrow = camera.aspect < 0.8;
  const p = mid.clone().addScaledVector(side, narrow ? 8 : 5.6).addScaledVector(along, -2.2);
  p.y = Math.max(mid.y + 2.6, heightAt(p.x, p.z) + 1);
  camera.position.lerp(p, Math.min(1, dt * 4));
  const look = mid.clone(); look.y += narrow ? 0.3 : 0.9;       // leave room for the text box below
  cam.target.lerp(look, Math.min(1, dt * 4));
  camera.lookAt(cam.target);
  cam.yaw = Math.atan2(camera.position.x - fox.pos.x, camera.position.z - fox.pos.z);
  camDist = camera.position.distanceTo(cam.target);
}

function addSparks(n) {
  sparkCount = Math.max(0, sparkCount + n);
  $('sparkN').textContent = sparkCount;
  const el = $('sparks'); el.hidden = false; el.classList.remove('fed'); void el.offsetWidth; el.classList.add('fed');
  if (quest.stage === 'spirit') {
    renderQuest();
    if (sparkCount >= SPARKS_NEEDED) once('enough', 'חמישה ניצוצות. הם רוטטים קלות. צריך לחזור אל העץ.');
  }
}

function talkToGuide() {
  if (quest.stage === 'food') {
    converse([[GUIDE, 'אז התעוררת, קטן. אבל בטן ריקה לא שומעת טוב.'], [GUIDE, 'אכול קודם – פירות ודג. אחר כך נדבר.']]);
  } else if (quest.stage === 'spirit' && !quest.met) {
    converse([
      [GUIDE, 'אז התעוררת, קטן. המים הביאו אותך רחוק.'],
      [FOX, 'איפה אני? ואיפה הבית שלי?'],
      [GUIDE, 'זו ארץ הרוחות. כאן חיות ורוחות חולקות את אותה האדמה.'],
      [GUIDE, 'את הבית הישן לקחו המים. בית חדש אפשר לבנות.'],
      [GUIDE, 'צריך שלושה דברים: אוכל, מסתור ולהקה. את הראשון כבר מצאת.'],
      [GUIDE, 'ויש עוד משהו. תסתכל סביבך…', () => sparks.reveal()],
      [GUIDE, 'אלה ניצוצות רוח. בעזרתם רוחות שומעות אותך.'],
      [GUIDE, 'אסוף חמישה וחזור אליי. פשוט לך אליהם – הם יבואו.'],
    ], () => { quest.met = true; $('sparks').hidden = false; renderQuest(); });
  } else if (quest.stage === 'spirit' && sparkCount < SPARKS_NEEDED) {
    converse([[GUIDE, `עוד לא. חסרים לך ${SPARKS_NEEDED - sparkCount}. הם זוהרים סביב העץ.`]]);
  } else if (quest.stage === 'spirit') {
    converse([
      [GUIDE, 'יפה. הם נמשכים אליך. זה לא קורה לכל אחד.'],
      [GUIDE, 'שמור עליהם. בלילה יוצאות צלליות, והן רעבות לאור.'],
      [GUIDE, 'הן לא רעות. משהו בהן נשבר. אל תילחם בהן – תתחבא.'],
      [GUIDE, 'השמש יורדת. בין הגבעות יש מאורה. לך אחרי האור.'],
    ], () => { setStage('shelter'); say('השמש כבר נמוכה. רחוק בין הגבעות עולה אור חיוור.'); });
  } else if (quest.stage === 'shelter') {
    converse([[GUIDE, 'המאורה, קטן. לפני החושך. האור מראה את הדרך.']]);
  } else {
    converse([[GUIDE, 'ישנת. טוב.'], [GUIDE, 'אבל להקה לא מוצאים בשינה. בלילה הבא – הקשב לנהר.']]);
  }
}

// ---------- sleeping in the den ----------
let sleeping = false;
const canSleep = () => sky.clock.tod >= 0.72 || sky.clock.tod < 0.2;
// The fox curls up in the mouth of the den and the night passes in a few seconds:
// the camera watches from outside while the stars turn and the sky brightens.
const SLEEP_LEN = 7;                 // seconds of real time
const sleepScene = { t: 0, from: 0, to: 0 };
const denGlow = new THREE.PointLight(0xffc68a, 0, 5, 1.5);   // a warm, safe glow in the den's mouth while the fox sleeps
denGlow.position.copy(den.bedSpot()).add(new THREE.Vector3(0, 1.2, 0)); scene.add(denGlow);
function sleep() {
  sleeping = true; input.enabled = false; input.reset(); leaping = false;
  fox.pos.copy(den.bedSpot()); fox.vel.set(0, 0, 0); fox.vy = 0; fox.facing = den.facing - 1.25; fox.sleepTarget = 1;   // lies across the mouth, so all of it shows
  sleepScene.t = 0;
  sleepScene.from = sky.clock.tod;
  sleepScene.to = sky.clock.tod >= 0.5 ? 1.27 : 0.27;                 // on to the next sunrise
  $('fade').classList.add('dim');
  toastQueue = [];                                                     // drop old story lines, this moment is quiet
  sayNow('השועל מתכרבל בפתח המאורה. סוף סוף שקט.');
}
function updateSleep(real) {
  const s = sleepScene;
  s.t = Math.min(SLEEP_LEN, s.t + Math.min(real, 0.25));
  const k = s.t / SLEEP_LEN, e = k * k * (3 - 2 * k);
  sky.clock.tod = (s.from + (s.to - s.from) * e) % 1;
  denGlow.intensity = 3 * fox.sleepAmt * sky.state.night;
  if (k > 0.82) fox.sleepTarget = 0;                                   // stretch and get up as the sun rises
  if (k > 0.75) $('fade').classList.remove('dim');
  if (k >= 1) wake();
}
/** During sleep the camera is placed by hand: in front of the den and a little to the side, drifting slowly. */
function sleepCamera() {
  const f = den.facing, out = new THREE.Vector3(-Math.sin(f), 0, -Math.cos(f)), side = new THREE.Vector3(Math.cos(f), 0, -Math.sin(f));
  const k = sleepScene.t / SLEEP_LEN, bed = den.bedSpot();
  const p = bed.clone().addScaledVector(out, 4.2 - k * 0.6).addScaledVector(side, 1.6 - k * 1.2).add(new THREE.Vector3(0, 1.9, 0));
  p.y = Math.max(p.y, heightAt(p.x, p.z) + 0.8);
  camera.position.copy(p);
  camera.lookAt(bed.x, bed.y + 0.45, bed.z);
  cam.target.copy(fox.pos).add(new THREE.Vector3(0, 1.1, 0));            // so the normal camera picks up smoothly after waking
  cam.yaw = Math.atan2(p.x - bed.x, p.z - bed.z);
}
function wake() {
  sleeping = false; fox.sleepTarget = 0; cam.dist = 8; cam.pitch = 0.38; denGlow.intensity = 0;
  if (state === 'play') input.enabled = true;
  feed(-12);                                                           // you wake up hungry
  const first = !quest.slept;
  quest.slept = true;
  if (quest.stage === 'shelter') setStage('morning');
  if (first) sayNow('בוקר. לראשונה מאז השיטפון, השועל ישן בלי לפחד.',
                    'יש לו אוכל, ויש לו מסתור. אבל משהו עדיין חסר…',
                    'אבל להקה עוד אין. אולי הרוח המדריכה תדע איפה להתחיל.');
  else sayNow('בוקר חדש על גדת הנהר.');
}
// "z z z" floating over the sleeping fox, placed on screen from the fox's 3D position
const zzz = $('zzz'), headPos = new THREE.Vector3();
function updateZzz() {
  const show = fox.sleepAmt > 0.6 && state === 'play';
  zzz.hidden = !show;
  if (!show) return;
  headPos.copy(fox.pos).add(new THREE.Vector3(0, 1.4, 0)).project(camera);
  const r = screen.getBoundingClientRect();
  zzz.style.transform = `translate(${(headPos.x * 0.5 + 0.5) * r.width}px,${(-headPos.y * 0.5 + 0.5) * r.height}px)`;
}

// ---------- interaction: eat, fish, clear branches, sleep ----------
const ICON = { guide: '💬', berries: '🍓', fish: '🐟', branches: '🪵', den: '🌙' };
const VERB = { guide: 'לדבר', berries: 'לאכול פירות', fish: 'לזנק על הדג', branches: 'לפנות ענפים', den: 'להיכנס ולישון' };
let target = null, leaping = false;
function updateInteraction(act) {
  const near = den.nearest(fox.pos);
  const atGuide = Math.hypot(fox.pos.x - guide.pos.x, fox.pos.z - guide.pos.z) < 3.2 ? guide : null;
  target = fox.eatT > 0 || leaping || sleeping ? null : atGuide ?? near?.item ?? food.nearest(fox.pos);
  const pr = $('prompt'), btn = $('act');
  if (target) {
    const verb = target.kind === 'den' && !canSleep() ? 'להציץ למאורה' : VERB[target.kind];
    pr.querySelector('span').textContent = verb; btn.textContent = ICON[target.kind]; btn.setAttribute('aria-label', verb);
  }
  pr.hidden = btn.hidden = !target;
  if (target?.kind === 'fish') once('fishnear', 'דגים! הם מהירים. התקרבו וזנקו עליהם ברגע הנכון.');

  if (act && target?.kind === 'guide') {
    talkToGuide();
  } else if (act && target?.kind === 'berries') {
    food.eatBush(target); fox.eat(); feed(BERRY_FOOD);
    if (!quest.berries) {
      quest.berries = true; renderQuest();
      sayNow('פירות חמוצים־מתוקים. זה עוזר, אבל לא יחזיק לאורך זמן.', 'במים הרדודים ליד החוף משהו נוצץ… אולי דגים?');
    }
  } else if (act && target?.kind === 'fish') {
    const dir = target.pos.clone().sub(fox.pos).setY(0).normalize();
    if (fox.pounce(dir)) leaping = true;
  } else if (act && target?.kind === 'branches') {
    fox.eat(0.9);                                  // the same head-down tug as eating
    const open = den.clear(target); renderQuest();
    if (open) sayNow('המאורה פנויה. יבשה, חמימה ומוסתרת. מקום לישון בו.');
    else if (den.clearedCount() === 1) sayNow('השועל גורר את הענפים הצידה. עוד קצת…');
  } else if (act && target?.kind === 'den') {
    if (canSleep()) sleep();
    else sayNow('עוד מוקדם לישון. כשיחשיך – זה המקום לחזור אליו.');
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
  if (quest.stage === 'food' && quest.berries && quest.fish) {
    setStage('spirit');
    say('הבטן מלאה. ופתאום האורות בעץ העתיק מהבהבים, כאילו קוראים.');
  }
  if (quest.stage === 'shelter' && !quest.foundDen && fox.pos.distanceTo(den.pos) < 7) {
    quest.foundDen = true; den.beam.visible = false; renderQuest();
    sayNow('מאורה נטושה מתחת לסלעים! השיטפון סתם את הכניסה בענפים.');
  }
}

// ---------- night ----------
function updateNight(dt, t, night) {
  const r = spirits.update(dt, t, fox, night, sleeping);
  if (night > 0.6) once('night', 'החושך ירד. צלליות כהות זזות בין העצים…');
  if (r.closest < 13 && night > 0.6) once('spiritnear', 'עיניים חיוורות בחושך. משהו מתקרב…', 'האור של העץ העתיק מרחיק אותן. וגם מאורה היא מקום בטוח.');
  if (r.touched) {
    const away = new THREE.Vector3(fox.pos.x - r.touched.pos.x, 0, fox.pos.z - r.touched.pos.z).normalize();
    fox.vel.copy(away.multiplyScalar(7)); fox.vy = 5; fox.grounded = false; fox.pounceT = 0.35;
    feed(-10);
    const lost = Math.min(3, sparkCount);
    if (lost) { addSparks(-lost); sparks.scatter(fox.pos, lost); once('lost', 'ניצוצות נפלו! אפשר לאסוף אותם שוב.'); }
    $('chill').classList.remove('on'); void $('chill').offsetWidth; $('chill').classList.add('on');
    if (!seen.has('touched')) { seen.add('touched'); sayNow('רוח צל חלפה דרך השועל. קור עובר בכל הגוף…'); }
    else sayNow('ברר… קר.');
  }
  const tod = sky.clock.tod;
  $('tod').textContent = night > 0.6 ? '🌙' : (tod > 0.68 && tod < 0.8) || (tod > 0.2 && tod < 0.3) ? '🌇' : '☀️';
  if (quest.stage === 'shelter' && tod > 0.72 && tod < 0.78) once('dusk', 'השמש שוקעת. כדאי להגיע למאורה לפני שיחשיך לגמרי.');
}

// ---------- camera: orbits behind the fox ----------
const cam = { yaw: 0, pitch: 0.38, dist: 8, target: fox.pos.clone().add(new THREE.Vector3(0, 1.1, 0)) };
let camDist = cam.dist;
const bigColliders = world.colliders.filter(c => c.r >= 0.75);   // rocks, the den, the ancient tree (not thin trunks)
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
  // don't let rocks, the den or the ancient tree come between the camera and the fox: pull in closer instead
  let dist = cam.dist;
  const dir = off.clone().normalize();
  for (let s = 1.2; s < cam.dist; s += 0.4) {
    const px = cam.target.x + dir.x * s, py = cam.target.y + dir.y * s, pz = cam.target.z + dir.z * s;
    const rock = py - heightAt(px, pz) <= 3.2 &&      // higher than that clears every rock
      bigColliders.some(c => (px - c.x) ** 2 + (pz - c.z) ** 2 < (c.r + 0.3) ** 2);
    const leaves = world.canopies.some(c => (px - c.x) ** 2 + (py - c.y) ** 2 + (pz - c.z) ** 2 < (c.r + 0.2) ** 2);
    if (rock || leaves) { dist = Math.max(1.6, s - 0.5); break; }
  }
  camDist += (dist - camDist) * Math.min(1, dt * (dist < camDist ? 20 : 3));   // snap in fast, ease back out
  const p = cam.target.clone().addScaledVector(dir, camDist);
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

// ---------- game state ----------
let state = 'intro'; // intro | film | play | paused
const ov = $('ov');
function begin() {
  if (state === 'intro' || state === 'film') {
    say('המים נסוגו. השועל מתעורר על חוף זר, רטוב ולבד.',
        'הבית נעלם. עכשיו צריך למצוא אוכל, מסתור… ואולי גם להקה.',
        'השועל רעב. אולי יש משהו לאכול בשיחים שמעל החוף.');
    setTimeout(() => once('hint', matchMedia('(pointer:coarse)').matches
      ? 'גררו בצד שמאל כדי לזוז, ובצד ימין כדי להסתכל מסביב.'
      : 'WASD או החצים לזוז, רווח לקפוץ, וגרירה עם העכבר כדי להסתכל מסביב.'), 400);
  }
  state = 'play'; ov.hidden = true; input.enabled = !sleeping && !talk; $('pz').textContent = '❚❚';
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

// ---------- the story film ----------
// Plays once, on the first start. After that the start button goes straight to the game,
// and the film stays available from its own button on the title slide.
const film = $('film'), filmV = $('filmV'), SEEN = 'spiritland.introSeen';
const filmSeen = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return false; } };
function playFilm() {
  if (state !== 'intro') return;
  state = 'film'; film.hidden = false; $('filmWait').hidden = false; $('skip').focus({ preventScroll: true });
  filmV.play().catch(e => { if (e.name !== 'AbortError') endFilm(); });   // can't play here: just start the game
}
/** The film ended, was skipped or failed to load: on to the game. */
function endFilm() {
  if (state !== 'film') return;
  try { localStorage.setItem(SEEN, '1'); } catch { /* private mode: it will simply play again next time */ }
  begin();
  filmV.pause(); film.hidden = true;
}
filmV.onended = filmV.onerror = endFilm;
filmV.onplaying = () => { $('filmWait').hidden = true; };
filmV.onwaiting = () => { $('filmWait').hidden = false; };
$('skip').onclick = endFilm;
$('watch').onclick = playFilm;

function start() {
  if (state === 'intro' && !filmSeen() && !matchMedia('(prefers-reduced-motion:reduce)').matches) playFilm();
  else begin();
}
$('go').onclick = start;
$('pz').onclick = pause;
addEventListener('keydown', e => {
  if (state === 'film') {
    if (!e.repeat && ['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); endFilm(); }
  } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') pause();
  else if (state === 'intro' && !e.repeat && (e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('button,a')) { e.preventDefault(); start(); }
});
document.addEventListener('visibilitychange', () => {
  if (state === 'film') document.hidden ? filmV.pause() : filmV.play().catch(() => {});
  else if (document.hidden && state === 'play') pause();
});

// ---------- loop ----------
camera.position.set(world.start.x, world.start.y + 6, world.start.z + 10);
cam.yaw = 0; // camera south of the fox, looking north toward the island
let last = performance.now(), t = 0;
function frame(now) {
  const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now; t += dt;
  const live = state === 'play';
  const inp = live && !sleeping && !talk ? input.poll() : { move: { x: 0, y: 0 }, jump: false, act: false, look: { dx: 0, dy: 0 }, zoom: 0 };
  if (state === 'intro') cam.yaw = Math.sin(t * 0.15) * 0.5;   // slow sway behind the title slide
  if (sleeping) { if (live) updateSleep(real); fox.sync(live ? dt : 0); }
  else fox.update(live ? dt : 0, inp.move, inp.jump, cam.yaw);
  if (sleeping && live) sleepCamera(); else if (talk) dialogCamera(dt); else updateCamera(dt, inp.look, inp.zoom, inp.move.y > 0.2);
  const env = sky.update(live && !sleeping && !talk ? dt : 0, live && !talk);
  world.update(t, env.night);
  food.update(live ? dt : 0, t);
  den.update(dt, t);
  guide.update(dt, t, fox.pos, !!talk);
  { const got = sparks.update(live && !talk ? dt : 0, t, fox.pos); if (got) addSparks(got); }
  effects.update(live ? dt : 0, t, fox, env.night, sleeping);

  // the light's shadow box follows the fox
  sun.target.position.copy(fox.pos);
  sun.position.copy(fox.pos).addScaledVector(env.lightDir, 60);

  if (live && !talk) {
    if (!sleeping) updateHunger(dt);
    updateInteraction(inp.act);
    updateNight(dt, t, env.night);   // spirits keep moving while the fox sleeps (it is safe in the den) and fade at dawn
    if (fox.blockedByWater) once('deep', 'המים עמוקים מדי. השועל לא מעז להיכנס פנימה.');
    if (fox.wading) once('wade', 'המים קרים. כדאי לא להתרחק מהחוף.');
    if (fox.pos.distanceTo(TREE_POS) < 14) once('tree', 'עץ עתיק, גבוה מכל השאר. מישהו זוהר עומד לידו…');
    if (env.night > 0.6 && Math.hypot(fox.pos.x - TREE_POS.x, fox.pos.z - TREE_POS.z) < TREE_SAFE) once('treesafe', 'באור של העץ העתיק השועל מרגיש מוגן.');
    if (toastTimer > 0 && (toastTimer -= Math.min(real, 0.25)) <= 0) nextToast(); // real seconds, so slow devices still read at normal speed
  }
  updateZzz();
  if (state !== 'film') renderer.render(scene, camera);   // the film covers the world
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__gameReady = true;
window.__game = { guide, sparks, get sparkCount() { return sparkCount; }, get talking() { return !!talk; }, fox, food, den, spirits, sky, hunger, quest, cam, renderer }; // handle for tests and debugging in the console
$('loading').hidden = true;
