import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { makeSpace, makeReflections, EARTH_DIR, EARTH_ANGLE } from './space.js';
import { makeSatellite } from './satellite.js';
import { Tracker } from './tracker.js';

const $ = id => document.getElementById(id), RAD = Math.PI / 180;
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fail = text => { $('loadText').textContent = text; $('bar').hidden = true; };

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance' }); }
catch (e) { fail('This page needs WebGL, which is switched off or missing in this browser.'); throw e; }
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const small = Math.min(screen.width, screen.height) < 600;      // phones get lighter textures
const scene = new THREE.Scene();
scene.environment = makeReflections(renderer);
const orbitCam = new THREE.PerspectiveCamera(32, 1, .1, 6000), eyeCam = new THREE.PerspectiveCamera(55, 1, .02, 6000);
const controls = new OrbitControls(orbitCam, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: .06, enablePan: false, minDistance: 3, maxDistance: 40, rotateSpeed: .7 });

const sunLight = new THREE.DirectionalLight(0xffffff, 4.2);
sunLight.castShadow = true;
sunLight.shadow.mapSize.setScalar(small ? 2048 : 4096);
Object.assign(sunLight.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 20 });
sunLight.shadow.bias = -.0004; sunLight.shadow.normalBias = .012;
// Blue light bounced up from Earth, and a whisper of fill so shapes never vanish into black
const earthLight = new THREE.DirectionalLight(0x8fb8ff, 0), fill = new THREE.DirectionalLight(0xbccdea, .2);
earthLight.position.copy(EARTH_DIR);
scene.add(sunLight, sunLight.target, earthLight, fill);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
const pass = new RenderPass(scene, orbitCam), bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .26, .5, 1.5);
composer.addPass(pass); composer.addPass(bloom); composer.addPass(new OutputPass());
// Camera finish: slightly darker corners and fine grain, which also hides banding in the dark
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, seed: { value: 0 } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float seed;varying vec2 v;void main(){vec2 c=v-.5;float r=dot(c,c);
    vec3 a=vec3(texture2D(tDiffuse,v-c*r*.0035).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v+c*r*.0035).b);
    float g=fract(sin(dot(gl_FragCoord.xy+seed,vec2(12.9898,78.233)))*43758.5453)-.5;
    gl_FragColor=vec4(a*(1.-r*.55)+g*.018,1.);}`,
});
composer.addPass(finish);

const manager = new THREE.LoadingManager();
manager.onProgress = (_, n, all) => { $('bar').value = n / all; };
const space = makeSpace(scene, manager, renderer, small);

// Lens flare: ghosts along the line from the sun through the middle of the picture
const flareArt = (stops) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([s, a]) => r.addColorStop(s, `rgba(255,255,255,${a})`)); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
const disc = flareArt([[0, .35], [.8, .45], [.92, .8], [1, 0]]), soft = flareArt([[0, 1], [.3, .35], [1, 0]]);
const ghosts = [[.45, .05, 0x5f8fff, disc], [.7, .025, 0xffb070, soft], [1.3, .07, 0x4fd0b0, disc], [1.55, .035, 0xff9050, disc], [2.05, .16, 0x4060c0, disc]].map(([at, size, color, map]) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  s.renderOrder = 10; scene.add(s); return { s, at, size };
});
const ray = new THREE.Raycaster(), spot = new THREE.Vector3();
let flare = 0, clear = 0, lookAt = 0;
function lensFlare(cam, lit, dt, now) {
  spot.copy(sun).multiplyScalar(2600).add(cam.position).project(cam);
  const seen = spot.z < 1 && Math.abs(spot.x) < 1.15 && Math.abs(spot.y) < 1.15;
  if (seen && now - lookAt > 120) { lookAt = now; ray.set(cam.position, sun); ray.far = 60; clear = eyeView || !ray.intersectObject(sat.body, true).length ? 1 : 0; }
  flare = lerp(flare, seen ? clear * lit : 0, 1 - Math.exp(-dt * 10));
  const sx = spot.x, sy = spot.y, h = Math.tan(cam.fov * RAD / 2);
  for (const { s, at, size } of ghosts) {
    s.visible = flare > .01;
    s.position.set(sx * (1 - at) * h * cam.aspect, sy * (1 - at) * h, -1).applyQuaternion(cam.quaternion).add(cam.position);
    s.scale.setScalar(size * h * 2); s.material.opacity = flare * .09;
  }
}

// ----- State -----
const START = { orbit: 22 * RAD, side: .16, attitude: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, .09)) };
// How fast things move, in degrees per second. Real time uses a typical small satellite's pace.
const PACE = { quick: { turn: 1e3, wing: 120, fold: 60, spin: 60 }, real: { turn: 2, wing: 2, fold: 6, spin: 6 } };
const pace = () => real ? PACE.real : PACE.quick;
const tracker = new Tracker();
let orbit = START.orbit, side = START.side, running = !calm, drag = 'view', eyeView = false;
let fold = calm ? 0 : 180, folded = false, face = null, power = 0, spinning = false, real = false, slew = 0, toGo = 0, wingRate = 0, ratio = Math.min(devicePixelRatio, 2);
// Each wing, right then left, can be taken off sun tracking and moved about one axis at a time.
// The limits keep the CAD parts from touching.
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
const LIMIT = { twist: 180, swing: 90, tilt: 90 };
const hand = ['right', 'left'].map(name => ({ name, on: false, axis: 'twist', angle: 0, rate: {}, glow: 0, now: { twist: 0, swing: 0, tilt: 0 } }));
const spin = new THREE.Vector3(), keys = new Set(), sun = new THREE.Vector3(), local = new THREE.Vector3();
let sat, intro = calm ? 1 : 0;                // opening shot: 0 close on the eye, 1 finished
const from = new THREE.Vector3(), to = new THREE.Vector3();

function home() {
  const a = innerWidth / innerHeight;
  // far enough back for both wing tips, plus margin
  const d = Math.max(3.95 / Math.tan(16 * RAD) / a, 7.3);
  orbitCam.position.set(.42, .2, 1).normalize().multiplyScalar(d);
  controls.target.set(0, a < .8 ? -.2 : -.25, 0); controls.update();
  to.copy(orbitCam.position); from.set(-.75, -.12, 1).normalize().multiplyScalar(3.1);
}

function resize() {
  const w = innerWidth, h = innerHeight;
  document.body.style.setProperty('--footer', document.querySelector('footer').offsetHeight + 'px');
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  composer.setPixelRatio(ratio); composer.setSize(w, h);
  for (const c of [orbitCam, eyeCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
}
let moved = false;                            // once someone has set their own view, leave it alone
addEventListener('resize', () => { resize(); if (!moved && !eyeView && (!face || face === 'start')) home(); });
for (const t of ['pointerdown', 'wheel']) $('view').addEventListener(t, () => { intro = 1; moved = true; });

// ----- Controls -----
const press = (id, on) => $(id).setAttribute('aria-pressed', on);
function setDrag(v) {
  drag = v; controls.enableRotate = v === 'view';
  document.querySelectorAll('[data-drag]').forEach(b => b.setAttribute('aria-pressed', b.dataset.drag === v));
}
// Phones can place the life-size desk model in the room, using the AR viewer built into iPhone or Android.
// It has to be a real link that is really tapped: phones ignore or block AR opened by code.
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const android = /Android/.test(navigator.userAgent), arLink = $('ar').querySelector('a'), note = $('note');
$('ar').hidden = !ios && !android;
{
  const page = location.href.split('#')[0], file = encodeURIComponent(new URL('desk.glb', page));
  const query = `file=${file}&mode=ar_preferred&resizable=false&title=Sun-tracking%20satellite`;
  const [say, other] = note.children;
  if (ios) {
    arLink.rel = 'ar'; arLink.href = 'desk.usdz#allowsContentScaling=0';
    say.textContent = 'AR not opening? Use this page in Safari, not inside another app. Or'; other.textContent = 'open the model file'; other.href = 'desk.usdz';
  } else {
    arLink.href = `intent://arvr.google.com/scene-viewer/1.2?${query}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;`
      + `action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(page + '#no-ar')};end;`;
    say.textContent = 'AR not opening? Use Chrome, and update the Google app and Google Play Services for AR. Or'; other.textContent = 'try the 3D viewer';
    other.href = `https://arvr.google.com/scene-viewer/1.0?${query.replace('ar_preferred', '3d_preferred')}`;
  }
  const help = () => { note.hidden = false; };
  let wait;
  arLink.addEventListener('click', () => { clearTimeout(wait); wait = setTimeout(() => { if (!document.hidden) help(); }, 5000); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(wait); });
  const failed = () => { if (location.hash === '#no-ar') { clearTimeout(wait); help(); history.replaceState(null, '', page); } };
  addEventListener('hashchange', failed); failed();                 // Android comes back here when it has no AR viewer
  note.querySelector('button').addEventListener('click', () => { note.hidden = true; });
}

// The wing panel
function showHand(h) {
  const box = $(h.name), max = LIMIT[h.axis];
  box.querySelectorAll('[data-axis]').forEach(b => b.setAttribute('aria-pressed', h.on && b.dataset.axis === h.axis));
  box.querySelector('.auto').setAttribute('aria-pressed', !h.on);
  const r = box.querySelector('input'); r.min = -max; r.max = max; r.value = h.angle;
  r.setAttribute('aria-valuetext', h.angle + ' degrees');
  box.querySelector('output').textContent = h.on ? Math.round(h.angle) + '\u00b0' : 'Tracking';
  press('track', tracker.tracking && !spinning && !hand.some(x => x.on));
}
function release() { for (const h of hand) { h.on = false; h.angle = 0; showHand(h); } }
function take(h) {
  if (spinning) act.spin();
  if (!h.on) { h.on = true; h.now.twist = wrap(h.now.twist); h.angle = h.axis === 'twist' ? Math.round(h.now.twist) : 0; }
  h.glow = 2.5;
}
for (const h of hand) {
  const box = $(h.name);
  box.querySelectorAll('[data-axis]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.axis !== h.axis) { h.axis = b.dataset.axis; h.angle = h.axis === 'twist' && !h.on ? Math.round(h.now.twist) : 0; h.on = h.on || h.axis !== 'twist'; }
    take(h); showHand(h);
  }));
  box.querySelector('input').addEventListener('input', e => { const v = +e.target.value; take(h); h.angle = v; showHand(h); });
  box.querySelector('.auto').addEventListener('click', () => { h.on = false; h.angle = 0; showHand(h); });
}

const act = {
  track() { if (hand.some(h => h.on)) { release(); if (tracker.tracking) return; } if (spinning) { act.spin(); if (tracker.tracking) return; } tracker.tracking = !tracker.tracking; press('track', tracker.tracking); },
  fold() { folded = !folded; $('fold').textContent = folded ? 'Open wings' : 'Fold wings'; },
  // For show only: the real servos stop at 10 and 170 degrees
  spin() {
    release(); spinning = !spinning; press('spin', spinning); press('track', tracker.tracking && !spinning);
    if (!spinning) shown = tracker.sent + ((shown - tracker.sent + 180) % 360 + 360) % 360 - 180;     // go back the short way
  },
  faceSun() { face = 'sun'; }, faceEarth() { face = 'earth'; },
  eye() { eyeView = !eyeView; press('eye', eyeView); pass.camera = eyeView ? eyeCam : orbitCam; controls.enabled = !eyeView; if (eyeView && drag === 'view') setDrag('satellite'); else if (!eyeView) setDrag('view'); },
  // Shows what the real satellite can do: wings stop at 10 and 170 degrees
  limits() {
    tracker.full = !tracker.full; press('limits', !tracker.full);
    const turns = tracker.angle - 90 - wrap(tracker.angle - 90);       // forget whole turns
    tracker.angle -= turns; tracker.sent -= turns; shown -= turns;
  },
  real() { real = !real; press('real', real); spin.set(0, 0, 0); if (real && !running) act.pause(); },
  pause() { running = !running; $('pause').textContent = running ? 'Pause orbit' : 'Run orbit'; },
  reset() {
    orbit = START.orbit; side = START.side; spin.set(0, 0, 0); face = 'start'; release(); eyeCam.fov = 55; eyeCam.updateProjectionMatrix();
    if (eyeView) act.eye(); if (spinning) act.spin(); if (real) act.real(); if (!tracker.full) act.limits(); if (folded) act.fold(); if (!tracker.tracking) act.track(); home(); intro = 1; moved = false;
  },
  help() { const k = $('keys'); k.hidden = !k.hidden; press('help', !k.hidden); if (!k.hidden && !$('wings').hidden) act.move(); },
  move() { const k = $('wings'); k.hidden = !k.hidden; press('move', !k.hidden); if (!k.hidden && !$('keys').hidden) act.help(); },
  photo() {
    composer.render();
    $('view').toBlob(b => {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: 'satellite-photo.png' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
    if (!calm) $('flash').animate([{ opacity: .8 }, { opacity: 0 }], 350);
  },
};
for (const id in act) $(id).addEventListener('click', act[id]);
document.querySelectorAll('[data-drag]').forEach(b => b.addEventListener('click', () => { if (b.dataset.drag === 'view' && eyeView) act.eye(); setDrag(b.dataset.drag); }));
// After a mouse click, give the keyboard back to the satellite, so Space pauses rather than clicking again
document.querySelectorAll('button').forEach(b => b.addEventListener('click', e => { if (e.detail) b.blur(); }));
if (calm) $('pause').textContent = 'Run orbit';

const KEY = { t: 'track', f: 'fold', g: 'spin', m: 'move', l: 'limits', o: 'real', c: 'eye', p: 'photo', r: 'reset', ' ': 'pause' };
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.target.tagName === 'INPUT' && (k.startsWith('arrow') || k === ' ')) return;      // the sliders use these
  if (k === ' ' && e.target.tagName === 'BUTTON') return;      // let a focused button work
  if (k === 'h' && !e.repeat) document.body.classList.toggle('quiet');
  else if (KEY[k]) { if (!e.repeat) act[KEY[k]](); e.preventDefault(); }
  else if ('wasdqe'.includes(k) || k.startsWith('arrow')) { keys.add(k); e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

let last = null;
$('view').addEventListener('pointerdown', e => { if (drag !== 'view' && e.isPrimary) { last = [e.clientX, e.clientY]; $('view').setPointerCapture(e.pointerId); } });
$('view').addEventListener('pointermove', e => {
  if (!last || !e.isPrimary) return;
  const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY];
  if (drag === 'satellite') { face = null; spin.x += dy * .016; spin.y += dx * .016; }
  if (drag === 'sun') { orbit -= dy * .006; side = clamp(side + dx * .003, -1, 1); }
});
for (const t of ['pointerup', 'pointercancel']) $('view').addEventListener(t, () => { last = null; });
$('view').addEventListener('wheel', e => {
  if (!eyeView) return;
  e.preventDefault(); eyeCam.fov = clamp(eyeCam.fov * Math.exp(e.deltaY * .001), 12, 80); eyeCam.updateProjectionMatrix();
}, { passive: false });

// ----- One frame -----
const q = new THREE.Quaternion(), goal = new THREE.Quaternion(), axis = new THREE.Vector3(), fwd = new THREE.Vector3(), n = new THREE.Vector3();
const WARM = new THREE.Color(1, .5, .22), WHITE = new THREE.Color(1, .97, .93), eyeColor = new THREE.Color(.1, .85, 1), want = new THREE.Color();
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

function steer(dt) {
  const k = (a, b) => (keys.has(b) ? 1 : 0) - (keys.has(a) ? 1 : 0), push = new THREE.Vector3(k('w', 's'), k('a', 'd'), k('e', 'q'));
  if (push.lengthSq()) { face = null; spin.addScaledVector(push, (real ? .02 : 2.6) * dt); }
  if (real) spin.clampLength(0, pace().turn * RAD);
  toGo = 0;
  if (face) {
    if (face === 'start') goal.copy(START.attitude);
    else {
      fwd.set(0, 0, 1).applyQuaternion(sat.body.quaternion);
      goal.setFromUnitVectors(fwd, face === 'sun' ? sun : EARTH_DIR).multiply(sat.body.quaternion);
    }
    q.copy(sat.body.quaternion).invert();
    const left = sat.body.quaternion.angleTo(goal);
    slew = Math.min(slew + (real ? 1 : 1e4) * RAD * dt, pace().turn * RAD);         // speeds up gently, as reaction wheels do
    toGo = left / RAD;
    if (left > 1e-5) sat.body.quaternion.slerp(goal, Math.min(left * (1 - Math.exp(-dt * 1.8)), slew * dt) / left);
    if (face !== 'start' && !eyeView && intro >= 1) {           // the camera swings round too, to keep the front in view
      orbitCam.position.sub(controls.target).applyQuaternion(q.premultiply(sat.body.quaternion));
      const e = orbitCam.position, l = e.length(), top = .93 * l;
      if (Math.abs(e.y) > top) { const k = Math.sqrt(l * l - top * top) / Math.max(Math.hypot(e.x, e.z), 1e-3); e.set(e.x * k, Math.sign(e.y) * top, e.z * k); }
      e.add(controls.target);
    }
    spin.set(0, 0, 0);
    if (face === 'start' && sat.body.quaternion.angleTo(goal) < .002) face = null;
  } else {
    slew = 0;
    // turns are relative to the screen, so "left" is always your left
    const cam = eyeView ? eyeCam : orbitCam, s = eyeView ? -1 : 1, a = spin.length() * dt;
    if (a > 1e-6) {
      axis.set(spin.x * s, spin.y * s, spin.z).applyQuaternion(cam.quaternion).normalize();
      sat.body.quaternion.premultiply(q.setFromAxisAngle(axis, a)).normalize();
    }
    spin.multiplyScalar(Math.exp(-dt * (real ? .5 : 2.6)));
  }
  orbit += ((keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0)) * .7 * dt;
  side = clamp(side + ((keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0)) * .7 * dt, -1, 1);
}

const handText = () => hand.every(h => h.on) ? 'You control both wings.' : `You control the ${hand.find(h => h.on).name} wing.`;

let owed = 0, uiAt = 0, shown = 90;       // shown: the servo angle, smoothed as a real servo moves
function tick(dt, now) {
  if (running) orbit += dt * 2 * Math.PI / (real ? 92 * 60 : 120);      // seconds per orbit: true to a low orbit, or sped up
  sun.set(side, Math.sin(orbit), Math.cos(orbit)).normalize();
  steer(dt);

  // sunlight, dimmed and reddened as Earth gets in the way
  const gap = sun.angleTo(EARTH_DIR) - EARTH_ANGLE, lit = smoothstep(gap, -.01, .03);
  sunLight.position.copy(sun).multiplyScalar(9);
  sunLight.intensity = 5 * lit; sunLight.color.copy(WARM).lerp(WHITE, smoothstep(gap, 0, .16));
  const shine = clamp((.35 - sun.dot(EARTH_DIR)) / 1.35, 0, 1);
  scene.environmentIntensity = .22 + .9 * shine; earthLight.intensity = .75 * shine;
  renderer.toneMappingExposure = lerp(renderer.toneMappingExposure, lerp(1.7, .88, lit), 1 - Math.exp(-dt * 1.5));

  // firmware, at its real 50 steps a second
  local.copy(sun).applyQuaternion(q.copy(sat.body.quaternion).invert());
  const flat = Math.hypot(local.y, local.z), where = 90 + Math.atan2(local.y, local.z) / RAD;
  if (spinning) shown += pace().spin * dt;
  else {
    for (owed += dt; owed >= .02; owed -= .02) tracker.step(where, 20000 * lit * flat);
    const gap = tracker.sent - shown;
    wingRate = Math.abs(gap) < .05 ? 0 : Math.min(wingRate + (real ? 1.5 : 1e4) * dt, pace().wing);        // eases in
    shown += clamp(gap * (1 - Math.exp(-dt * (real ? 2.5 : 14))), -wingRate * dt, wingRate * dt);          // and out
  }
  // wings: tracking, or wherever the panel put them. Folded wings only twist: folding while swung forward would hit the eye.
  hand.forEach((h, i) => {
    for (const axis in LIMIT) {
      const free = axis === 'twist' || !folded && fold < 1;
      const goal = h.on ? (h.axis === axis && free ? h.angle : 0) : axis === 'twist' ? shown - 90 : 0;
      const top = spinning ? 3 * pace().spin : pace().wing;
      let gap = goal - h.now[axis];
      if (!h.on && axis === 'twist') { gap = wrap(gap); h.now.twist = goal - gap; }             // the short way round
      if (!h.on && axis === 'twist' && Math.abs(gap) < (spinning ? 8 : 1)) { h.now.twist = goal; h.rate.twist = pace().wing; continue; }
      h.rate[axis] = Math.abs(gap) < .02 ? 0 : Math.min((h.rate[axis] || 0) + (real ? 1.5 : 400) * dt, top);
      h.now[axis] += clamp(gap * (1 - Math.exp(-dt * (real ? 2.5 : 10))), -h.rate[axis] * dt, h.rate[axis] * dt);
    }
    h.glow = Math.max(0, h.glow - dt); sat.showAxis(i, h.axis, h.on ? Math.min(1, h.glow) : 0);
  });
  const straight = hand.every(h => Math.abs(h.now.swing) < 1 && Math.abs(h.now.tilt) < 1);
  const target = folded ? 180 : 0;
  if (straight || !folded) fold = target > fold ? Math.min(target, fold + pace().fold * dt) : Math.max(target, fold - pace().fold * dt);
  const eased = 180 * smoothstep(fold, 0, 180);
  sat.pose(hand.map(h => h.now), eased);

  // sunlight on the eight cells: four on each wing, the outer two swinging with the fold
  power = 0;
  hand.forEach((_, i) => { const [inner, outer] = sat.facing(local, i); power += lit * sat.clear(local, i) * (inner * (1 - smoothstep(eased, 90, 175)) + outer) / 4; });
  const plain = local.z > 0 ? lit * local.z * (sat.clear(local, 0, true) + sat.clear(local, 1, true)) / 2 : 0;

  // the eye shows what the firmware is doing
  const breath = calm ? 1 : .8 + .2 * Math.sin(now / 700), st = spinning || Math.abs(tracker.sent - shown) > 5 ? 'turning' : tracker.state;
  want.set(...(st === 'turning' ? [1, .3, .01] : st === 'dark' ? [.05, .12, 1] : st === 'off' ? [.7, .75, .8] : [.01, .62, 1]));
  eyeColor.lerp(want, 1 - Math.exp(-dt * 8));
  sat.light(eyeColor, st === 'dark' ? .35 * breath : st === 'off' ? .3 : breath);

  if (eyeView) {
    eyeCam.position.set(0, 0, .58).applyQuaternion(sat.body.quaternion);
    eyeCam.quaternion.copy(sat.body.quaternion).multiply(FLIP);
  } else if (intro < 1) {
    intro = Math.min(1, intro + dt / 6);
    const k = smoothstep(intro, 0, 1), far = lerp(from.length(), to.length(), k * k);
    orbitCam.position.copy(from).normalize().lerp(axis.copy(to).normalize(), k).normalize().multiplyScalar(far);
    orbitCam.lookAt(0, controls.target.y * k, 0);
    if (intro === 1) controls.update();
  } else controls.update();
  const cam = eyeView ? eyeCam : orbitCam;
  cam.updateMatrixWorld();
  fill.intensity = .2 + .35 * (1 - lit);
  fill.position.set(.4, .5, 1).applyQuaternion(cam.quaternion);
  lensFlare(cam, lit, dt, now);
  finish.uniforms.seed.value = calm ? 0 : now % 997;
  space.update(orbit, sun, lit, dt, ratio);

  if (now - uiAt > 150) {
    uiAt = now;
    $('mine').textContent = Math.round(power * 100) + '%'; $('mineBar').style.transform = `scaleX(${power})`;
    $('fixed').textContent = Math.round(plain * 100) + '%'; $('fixedBar').style.transform = `scaleX(${plain})`;
    const off = Math.abs(((where - shown + 540) % 360 + 360) % 360 - 180);
    const say = real && toGo > 3 ? `Turning the satellite, about ${Math.ceil(toGo / PACE.real.turn / 5) * 5} seconds to go.` : lit < .05 ? 'In Earth\u2019s shadow. The wings face forward and wait.'
      : folded ? (fold < 179 ? 'Folding the wings.' : hand.some(h => h.on && h.axis !== 'twist') ? 'Open the wings to swing or tilt them.' : 'Wings folded, so the cells are covered.') : fold > 1 ? 'Opening the wings.'
      : spinning ? 'Free spin, just for show. The real wings turn 160\u00b0.'
      : hand.some(h => h.on) ? handText()
      : !tracker.tracking ? 'Tracking is off. The wings stay facing forward.'
      : flat < .35 ? 'The sun is off a wing tip. Turn the satellite.'
      : !tracker.full && (off > 90 || off > 12 && (tracker.sent < 13 || tracker.sent > 167)) ? 'The sun is out of the wings\u2019 reach. Turn the satellite.'
      : st === 'turning' ? 'Turning the wings toward the sun.' : 'Wings locked on the sun.';
    const line = real && running ? say + ' Real time.' : say;
    if ($('status').textContent !== line) $('status').textContent = line;
  }
}

// Lowers the resolution if the computer can't keep up
let slow = 0, frames = 0;
function easeLoad(ms) {
  if (document.hidden || ms > 200) return;
  slow += ms; if (++frames < 90) return;
  if (slow / frames > 26 && ratio > .8) { ratio = Math.max(.75, ratio * .8); resize(); }
  slow = frames = 0;
}

try {
  sat = await makeSatellite(manager);
} catch (e) { fail('The satellite model didn\u2019t load. Open this page through a web server, not as a file.'); throw e; }
sat.body.quaternion.copy(START.attitude);
scene.add(sat.body);
resize(); home();
let prev = performance.now();
renderer.setAnimationLoop(now => {
  const ms = now - prev; prev = now;
  const dt = clamp(ms / 1000, 0, .1);
  tick(dt, now); composer.render(); easeLoad(ms);
});
$('load').classList.add('done');
