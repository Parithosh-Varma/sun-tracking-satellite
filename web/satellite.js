// Loads the CAD parts, dresses them in space-grade materials and rigs the moving wings.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const AXLE = 40, FOLD_X = 214.5, FOLD_Z = 43, JOINT_X = 115;      // mm, from cad/satellite.fs

function canvasTexture(w, h, draw, srgb) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Crinkled foil: facets that each lean a random way, large ones broken up by small ones
function foilNormals(size = 256) {
  const layer = n => Array.from({ length: n }, () => [Math.random() * size, Math.random() * size, Math.random() - .5, Math.random() - .5]);
  const layers = [[layer(26), .9], [layer(110), .55]];
  return canvasTexture(size, size, (g) => {
    const im = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let nx = 0, ny = 0;
      for (const [pts, k] of layers) {
        let best = 1e9, b;
        for (const p of pts) {
          let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]);
          dx = Math.min(dx, size - dx); dy = Math.min(dy, size - dy);
          const d = dx * dx + dy * dy; if (d < best) { best = d; b = p; }
        }
        nx += b[2] * k; ny += b[3] * k;
      }
      const l = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
      im.data[i] = 127.5 + 127.5 * nx / l; im.data[i + 1] = 127.5 + 127.5 * ny / l; im.data[i + 2] = 127.5 + 127.5 / l; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  });
}

// Uneven sheen, handling marks and hairline scratches
const worn = (low, high, marks) => canvasTexture(512, 512, (g, w, h) => {
  const v = a => `rgb(${a},${a},${a})`;
  g.fillStyle = v((low + high) / 2 | 0); g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 60, a = low + Math.random() * (high - low) | 0;
    const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${a},${a},${a},.22)`); q.addColorStop(1, `rgba(${a},${a},${a},0)`);
    g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g.lineWidth = .7;
  for (let i = 0; i < marks; i++) {
    const x = Math.random() * w, y = Math.random() * h, t = Math.random() * 6.3, l = 8 + Math.random() * 50;
    g.strokeStyle = `rgba(${low},${low},${low},${.15 + Math.random() * .4})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke();
  }
});

// Turns a drawn height picture into surface bumps
function normalsFrom(height, strength) {
  const c = height.image, w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data;
  const t = canvasTexture(w, h, g => {
    const im = g.createImageData(w, h), H = (x, y) => src[(((y + h) % h) * w + (x + w) % w) * 4] / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = (H(x - 1, y) - H(x + 1, y)) * strength, ny = (H(x, y + 1) - H(x, y - 1)) * strength, l = Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
      im.data[i] = 127.5 + 127.5 * nx / l; im.data[i + 1] = 127.5 + 127.5 * ny / l; im.data[i + 2] = 127.5 + 127.5 / l; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  });
  return t;
}

// Draws one panel twice: once in colour, once as height. Units are mm.
function panel(wmm, hmm, k, base, draw) {
  const make = high => canvasTexture(wmm * k, hmm * k, (g, w, h) => {
    g.fillStyle = high ? '#808080' : base; g.fillRect(0, 0, w, h);
    g.scale(k, k); g.lineJoin = 'round';
    const T = {
      g, high,
      seam(...p) { g.strokeStyle = high ? '#303030' : 'rgba(0,0,0,.6)'; g.lineWidth = .45; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); },
      rivet(x, y, r = .75) {
        const q = g.createRadialGradient(x - r * .2, y - r * .2, 0, x, y, r);
        q.addColorStop(0, high ? '#f0f0f0' : '#d6d9dc'); q.addColorStop(.75, high ? '#c0c0c0' : '#8f959b'); q.addColorStop(1, high ? '#505050' : '#2a2c30');
        g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      },
      rivets(x0, y0, x1, y1, step = 7, r) { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)); for (let i = 0; i <= n; i++) T.rivet(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r); },
      plate(x, y, w2, h2, color) { g.fillStyle = high ? '#a8a8a8' : color; g.fillRect(x, y, w2, h2); g.strokeStyle = high ? '#404040' : 'rgba(0,0,0,.45)'; g.lineWidth = .3; g.strokeRect(x, y, w2, h2); },
      wire(color, ...p) { g.strokeStyle = high ? '#d8d8d8' : color; g.lineWidth = .8; g.lineCap = 'round'; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); },
      text(s, x, y, size, color, turn = 0) { if (high) return; g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = color; g.font = `600 ${size}px Barlow,Arial,sans-serif`; g.fillText(s, 0, 0); g.restore(); },
      grime(n, a) { if (high) return; for (let i = 0; i < n; i++) { const x = Math.random() * wmm, y = Math.random() * hmm, r = 3 + Math.random() * 16, q = g.createRadialGradient(x, y, 0, x, y, r), v = Math.random() < .5 ? 0 : 255; q.addColorStop(0, `rgba(${v},${v},${v},${a})`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } },
    };
    draw(T);
  }, !high);
  const map = make(false), high = make(true), normalMap = normalsFrom(high, 2.2);
  map.wrapS = map.wrapT = normalMap.wrapS = normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, normalMap };
}

// Armour lids, seen face on. Centre of the hexagon is (62, 72).
const armourPanel = () => panel(124, 144, 8, '#25282d', t => {
  t.grime(70, .05);
  const at = (a, r) => [62 + r * Math.cos(a * Math.PI / 180), 72 - r * Math.sin(a * Math.PI / 180)];
  for (let k = 0; k < 6; k++) {
    const a = 30 + 60 * k;
    t.seam(at(a, 44), at(a, 56)); t.rivets(...at(a - 4, 47), ...at(a - 4, 57), 5, .6); t.rivets(...at(a + 4, 47), ...at(a + 4, 57), 5, .6);
    const p = at(a + 9, 60), q = at(a + 51, 60); t.rivets(...p, ...q, 6.5, .7);
    t.seam(at(a + 7, 57.5), at(a + 30, 50.2), at(a + 53, 57.5));
  }
  t.plate(67.6, 19, 8.6, 3.4, '#b9bdc1'); t.text('SAT-01', 68.1, 21.7, 2.4, '#16181b');
});

// One side of the body: 64 wide, 80 tall, windows and fin slot already cut by the CAD
const sidePanel = () => panel(64, 80, 10, '#c9cdd0', t => {
  t.grime(50, .045);
  t.seam([8.5, 0], [8.5, 80]); t.seam([55.5, 0], [55.5, 80]); t.seam([8.5, 8], [55.5, 8]); t.seam([8.5, 71], [55.5, 71]);
  for (const x of [11, 53]) t.rivets(x, 11, x, 69, 6, .65);
  for (const y of [5.2, 74]) t.rivets(12, y, 52, y, 6, .65);
  for (const x of [4.5, 59.5]) t.rivets(x, 5, x, 75, 10, .85);
  t.seam([29.5, 8], [29.5, 71]); t.seam([34.5, 8], [34.5, 71]);
  t.text('LIFT HERE', 13.5, 77.8, 2, '#7c2f12'); t.text('REMOVE BEFORE FLIGHT', 32, 77.8, 1.7, '#9a2414');
});

// A wing from hub to tip: 230 long, 82 wide, starting 100 mm from the centre
const wingPanel = () => panel(230, 82, 8, '#2b2e34', t => {
  const g = t.g;
  if (!t.high) for (let y = 0; y < 82; y += 1) for (let x = (y % 2) * 1; x < 230; x += 2) { g.fillStyle = `rgba(255,255,255,${.025 + .02 * ((x + y) % 4 < 2)})`; g.fillRect(x, y, 1, 1); }
  t.grime(80, .04);
  for (const y of [3.2, 78.8]) { t.rivets(30, y, 109, y, 8, .7); t.rivets(121, y, 201, y, 8, .7); }
  for (const [x0, x1] of [[29.4, 108], [120.4, 199]]) {
    t.wire('#c27b32', [x0, 5.4], [x1, 5.4]); t.wire('#c27b32', [x0, 76.6], [x1, 76.6]);
    for (let x = x0 + 9; x < x1; x += 20) { t.plate(x, 4.6, 3.4, 1.7, '#cdd1d5'); t.plate(x, 75.8, 3.4, 1.7, '#cdd1d5'); }
  }
  t.wire('#c27b32', [2, 36], [12, 30], [22, 12], [29.4, 5.4]); t.wire('#b43a24', [2, 38.5], [13, 31], [23.5, 13], [31, 6.6]);
  for (const y of [15, 67]) { t.rivets(206, y, 224, y, 6, .8); t.plate(214, y + (y < 40 ? 2.5 : -5.5), 7, 3, '#8d949b'); }
  t.rivets(203, 24, 203, 58, 6, .7);
});

const cellPicture = () => canvasTexture(512, 940, (g, w, h) => {
  g.fillStyle = '#0a1838'; g.fillRect(0, 0, w, h);
  const cols = 2, rows = 6, cw = w / cols, ch = h / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const q = g.createLinearGradient(c * cw, r * ch, (c + 1) * cw, (r + 1) * ch), k = Math.random() * 10 | 0;
    q.addColorStop(0, `rgb(${10 + k},${26 + k},${66 + k * 2})`); q.addColorStop(1, `rgb(${6 + k},${16 + k},${46 + k})`);
    g.fillStyle = q; g.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
  }
  g.fillStyle = 'rgba(170,190,220,.2)'; for (let y = 4; y < h; y += 7) g.fillRect(0, y, w, 1);
  g.fillStyle = 'rgba(205,212,222,.85)'; for (let i = 0; i < 6; i++) g.fillRect((i + .5) * w / 6 - 1.5, 6, 3, h - 12);
  g.strokeStyle = 'rgba(205,212,222,.7)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
}, true);

// Lays textures flat on each face, 1 repeat every `mm`
function boxUV(geo, mm) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const n = b.cross(c), x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    for (let k = i; k < i + 3; k++) {
      const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k), [s, t] = z >= x && z >= y ? [X, Y] : x >= y ? [Y, Z] : [X, Z];
      uv[k * 2] = s / mm; uv[k * 2 + 1] = t / mm;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Flat pictures for whole parts, placed by position rather than repeated
function planarUV(geo, place) {
  const p = geo.attributes.position, nr = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const [a, b] = place(p.getX(i), p.getY(i), p.getZ(i), nr.getX(i), nr.getY(i), i); uv[i * 2] = a; uv[i * 2 + 1] = b; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const SIDE = Math.PI / 3;
const onArmour = (x, y) => [(x + 62) / 124, (y + 72) / 144];
const onWing = (x, y) => x > 0 ? [(x - 100) / 230, (y + 41) / 82] : [(-x - 100) / 230, (-y + 41) / 82];
const onBody = (x, y, z, nx, ny) => { const a = Math.round(Math.atan2(ny, nx) / SIDE) * SIDE; return [(-x * Math.sin(a) + y * Math.cos(a) + 32) / 64, z / 80]; };

// Does a ray from p (mm from the wing axle) along d meet the body?
function hitsBody(p, d) {
  let near = 0, far = 1e9;
  for (let k = 0; k < 8; k++) {
    const a = k * SIDE, side = k < 6;
    const s = side ? d.x * Math.cos(a) + d.y * Math.sin(a) : k === 6 ? d.z : -d.z;
    const gap = side ? 59 - p.x * Math.cos(a) - p.y * Math.sin(a) : k === 6 ? 92 - AXLE - p.z : 12 + AXLE + p.z;
    if (Math.abs(s) < 1e-9) { if (gap < 0) return false; } else if (s > 0) far = Math.min(far, gap / s); else near = Math.max(near, gap / s);
  }
  return near < far;
}

export async function makeSatellite(manager) {
  await document.fonts?.load('600 16px Barlow').catch(() => {});
  const gltf = await new GLTFLoader(manager).loadAsync('satellite.glb');
  const foilN = foilNormals(), cellMap = cellPicture();
  const M = (o) => new THREE.MeshPhysicalMaterial(o);
  const white = M({ color: 0xc6cacd, metalness: .1, roughness: .8, roughnessMap: worn(120, 235, 60) });
  const bump = new THREE.Vector2(.9, .9);
  const hull = M({ ...sidePanel(), metalness: .25, roughness: .5, normalScale: bump });
  const alloy = M({ color: 0xc4c8cc, metalness: .85, roughness: .62, roughnessMap: worn(110, 230, 130) });
  const dark = M({ ...armourPanel(), metalness: .55, roughness: .42, normalScale: bump });
  const carbon = M({ ...wingPanel(), metalness: .4, roughness: .45, clearcoat: .3, clearcoatRoughness: .3, normalScale: bump });
  const foil = M({ color: 0xf09a3c, metalness: .88, roughness: .34, normalMap: foilN, normalScale: new THREE.Vector2(.9, .9) });
  const cell = M({ map: cellMap, metalness: .25, roughness: .38, clearcoat: 1, clearcoatRoughness: .06, iridescence: .25, iridescenceIOR: 1.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, metalness: 1, roughness: .32 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x182024, roughness: .4, emissive: 0xffffff });
  const pick = n => n.startsWith('cell') ? cell : n.startsWith('wing-hub') || n === 'fin-b' ? foil : n.startsWith('wing-arm') ? alloy : /wing/.test(n) ? carbon
    : /armour/.test(n) ? dark : n === 'eye-glow-ring' ? glow : n.startsWith('fin') || n === 'sensor-pod' ? alloy : n === 'body' ? hull : white;

  const body = new THREE.Group(), model = new THREE.Group();
  model.scale.setScalar(.01); model.position.z = -AXLE * .01;       // 1 unit = 100 mm, centred on the wing axle
  body.add(model);

  const wings = [1, -1].map(side => {
    // turn: the real servo axle. joint: swing and tilt, which only exist on this page. fold: the hinge.
    const turn = new THREE.Group(), joint = new THREE.Group(), panel = new THREE.Group(), fold = new THREE.Group();
    joint.position.x = JOINT_X * side; panel.position.x = -JOINT_X * side; joint.add(panel); turn.add(joint);
    turn.position.set(0, 0, AXLE);
    fold.position.set(FOLD_X * side, 0, FOLD_Z - AXLE);
    panel.add(fold); model.add(turn);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(.95, .95, 72, 12), steel);
    pin.position.copy(fold.position); panel.add(pin);
    // glowing line along the axis being used
    const line = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 1, 8), new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0, depthTest: false }));
    line.position.x = JOINT_X * side; line.renderOrder = 5; line.visible = false; model.add(line); line.position.z = AXLE;
    return { side, turn, joint, panel, fold, line, facing: new THREE.Quaternion() };
  });

  const parts = [];
  gltf.scene.traverse(o => o.isMesh && parts.push(o));
  for (const o of parts) {
    const low = o.name.toLowerCase(), mat = pick(low);
    const geo = toCreasedNormals(o.geometry, .5);
    if (mat === cell) {
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox, p = geo.attributes.position, uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - min.x) / (max.x - min.x); uv[i * 2 + 1] = (p.getY(i) - min.y) / (max.y - min.y); }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    } else if (mat === dark) planarUV(geo, onArmour);
    else if (mat === carbon) planarUV(geo, onWing);
    else if (mat === hull) planarUV(geo, onBody);
    else boxUV(geo, mat === foil ? 42 : 90);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    const w = wings[/-r(-|$)/.test(low) ? 0 : 1];
    if (/outer/.test(low)) { m.position.set(-FOLD_X * w.side, 0, -FOLD_Z); w.fold.add(m); }
    else if (/wing|inner/.test(low)) { m.position.z = -AXLE; (/wing-(hub|arm)/.test(low) ? w.turn : w.panel).add(m); }
    else model.add(m);
  }

  // Bought parts that fill the CAD's holes: lid screws, camera lens, and a wrapped box seen through the windows
  const head = new THREE.CylinderGeometry(2.9, 2.9, 2.6, 24).rotateX(Math.PI / 2), socket = new THREE.CylinderGeometry(1.5, 1.5, .4, 6).rotateX(Math.PI / 2);
  const black = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: .6 });
  for (let k = 0; k < 6; k++) for (const [z, out] of [[85.3, 1], [-5.3, -1]]) {
    const a = (30 + 60 * k) * Math.PI / 180, x = 60 * Math.cos(a), y = 60 * Math.sin(a);
    const s = new THREE.Mesh(head, steel), t = new THREE.Mesh(socket, black);
    s.position.set(x, y, z); t.position.set(x, y, z + out * 1.2); s.receiveShadow = true; model.add(s, t);
  }
  const lens = new THREE.Mesh(new THREE.SphereGeometry(5.4, 32, 16, 0, 6.3, 0, .95).rotateX(Math.PI / 2),
    M({ color: 0x06080d, metalness: 0, roughness: .03, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.9, specularIntensity: 1 }));
  lens.position.z = 90.2; model.add(lens);
  const box = new THREE.Mesh(new THREE.BoxGeometry(46, 40, 62, 1, 1, 1).toNonIndexed(), foil);
  boxUV(box.geometry, 42); box.position.z = 40; box.castShadow = box.receiveShadow = true; model.add(box);

  // Cables from the body to each wing hub, and hinge clamps
  const cable = (pts, r, color, to) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 40, r, 8), new THREE.MeshStandardMaterial({ color, roughness: .45, metalness: .1 }));
    m.castShadow = m.receiveShadow = true; to.add(m);
  };
  for (const s of [1, -1]) {
    cable([[52 * s, 13 * s, 68], [60 * s, 16 * s, 66], [62 * s, 21 * s, 56], [57 * s, 24 * s, 44], [53 * s, 24 * s, 34]], .9, 0xb0532a, model);
    cable([[52 * s, 15.5 * s, 69], [61 * s, 18.5 * s, 66], [63.5 * s, 23 * s, 55], [58 * s, 26 * s, 42], [53 * s, 26 * s, 33]], .7, 0xd8dadd, model);
  }
  // and on along each arm to the wing
  for (const w of wings) for (const [y, r, color] of [[-1.4, .8, 0xb0532a], [1.4, .8, 0xd8dadd]])
    cable([[60, y, 7.5], [70, y, 8.9], [79, y * 1.3, 8.2], [88, y * 1.6, 6.6], [97, y * 1.3, 8.2], [106, y, 8.9], [114, y, 8.8], [121, y * 2, 3.4], [127, y * 3, 2.9]].map(([a, b, c]) => [a * w.side, b * w.side, c]), r, color, w.turn);
  for (const w of wings) for (const y of [-34, -21.3, -7.1, 7.1, 21.3, 34]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 1.1, 24), steel);
    m.position.set(w.fold.position.x, y, w.fold.position.z); m.castShadow = true; w.panel.add(m);
  }

  const lamp = new THREE.PointLight(0xffffff, 0, 3, 2);
  lamp.position.z = 104; model.add(lamp);

  const Y = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), RAD = Math.PI / 180;
  return {
    body, parts: parts.length,
    // One entry per wing, right then left, in degrees. twist: 0 faces forward, + turns the cells up.
    // swing: + moves the tip forward. tilt: + moves the tip up. fold: 0 open, 180 shut.
    pose(angles, fold) {
      wings.forEach((w, i) => {
        const { twist, swing, tilt } = angles[i];
        w.turn.rotation.x = -twist * RAD;
        w.joint.rotation.set(0, -w.side * swing * RAD, w.side * tilt * RAD);
        w.fold.quaternion.setFromAxisAngle(Y, -w.side * fold * RAD);
      });
    },
    // Share of one wing's sunlight that gets past the body, 0 to 1, for a direction in the body's frame.
    // The body counts as a plain hexagonal block; fins and arms are left out.
    clear(dir, i, still) {
      const w = wings[i]; let open = 0;
      for (let k = 0; k < 48; k++) {
        const outer = k > 23, x = outer ? (k % 6 + .5) * 77.6 / 6 + 6.8 : (k % 6 + .5) * 77.6 / 6 - 84.2, y = ((k / 6 | 0) % 4 - 1.5) * 17;
        N.set(x * w.side, y, .2 + (AXLE - FOLD_Z) + 2);                         // from the fold hinge
        if (outer && !still) N.applyQuaternion(w.fold.quaternion);
        N.x += (FOLD_X - JOINT_X) * w.side; N.z += FOLD_Z - AXLE;              // from the joint
        if (!still) N.applyQuaternion(w.joint.quaternion);
        N.x += JOINT_X * w.side;
        if (!still) N.applyQuaternion(w.turn.quaternion);
        open += !hitsBody(N, dir);
      }
      return open / 48;
    },
    // How squarely each wing's inner and outer cells face a direction given in the body's frame, 0 to 1
    facing(dir, i) {
      const w = wings[i], q = w.facing.copy(w.turn.quaternion).multiply(w.joint.quaternion);
      const inner = Math.max(0, N.set(0, 0, 1).applyQuaternion(q).dot(dir));
      return [inner, Math.max(0, N.set(0, 0, 1).applyQuaternion(w.fold.quaternion).applyQuaternion(q).dot(dir))];
    },
    showAxis(i, axis, strength) {
      const l = wings[i].line; l.visible = strength > .01; l.material.opacity = strength * .85;
      l.scale.y = axis === 'twist' ? 500 : 150;
      l.position.x = (axis === 'twist' ? 200 : JOINT_X) * wings[i].side;
      l.quaternion.setFromUnitVectors(Y, N.set(axis === 'twist' ? 1 : 0, axis === 'swing' ? 1 : 0, axis === 'tilt' ? 1 : 0));
      if (axis !== 'twist') l.quaternion.premultiply(wings[i].turn.quaternion);
    },
    light(color, power) { glow.emissive.copy(color); glow.emissiveIntensity = power * 1.15; lamp.color.copy(color); lamp.intensity = power * .05; },
  };
}
