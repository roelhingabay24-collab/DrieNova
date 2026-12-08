import * as THREE from 'three';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { makeActor } from './characters.mjs';
import { makeBell, makeRegister, makeShipCounter } from './mechanisms.mjs';
import { deckSet, machinerySet, mug, saloonSet, streetSet, workshopSet } from './sets.mjs';
import { actorHandTarget, keyPress, phaseTrack, turnWalkingBody, walkTrack } from './motion.mjs';
import { ball, box, clamp, coin, contact, cylinder, lerp, mount, noise, plane, plaque, printTexture, ramp, rod, smooth, standard, textured, torus, v } from './art.mjs';

const RATIO = 9 / 16;
const camera = new THREE.PerspectiveCamera(39, RATIO, .04, 110);
const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance'
});
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const output = document.querySelector('canvas');
const ctx = output.getContext('2d', { alpha: false });
const brass = standard('#ab7442', .40, .64);
const iron = standard('#49382e', .47, .60);
const wood = textured('warm_cafe_wood', '#603625', '#b87c46', 2, 1, .024, .58);
const leather = standard('#29524b', .93);
const ink = standard('#35272a', .86);
const bedrooms = new Map();
const actors = new Map();
const propSets = new Map();
const temp = v(0, 0, 0);
const landmarks = [];
const targetPoint = v();
let lens;

const timeline = [
  [0,1.2,'crowd','A FULL SALOON.','DAYTON, OHIO'],
  [1.2,2.1,'coin','MISSING MONEY.'],
  [2.1,4.4,'till','AN ALMOST EMPTY TILL.'],
  [4.4,5.3,'dayton','DAYTON, OHIO'],
  [5.3,8.7,'boss','JAMES RITTY'],
  [8.7,11.4,'ledger','THE CASH CAME UP SHORT.'],
  [11.4,13.7,'palm','STRAIGHT INTO HIS POCKET.'],
  [13.7,15.3,'fired','RITTY FIRED THEM.'],
  [15.3,18.3,'pocket','THE MONEY KEPT VANISHING.'],
  [18.3,21.6,'deck','AN ATLANTIC VOYAGE','1878'],
  [21.6,24.7,'shaft','IT COUNTED EVERY TURN.'],
  [24.7,26.6,'carry','NINE ROLLS OVER TO ZERO.'],
  [26.6,28.3,'idea','WHAT IF IT COUNTED SALES?'],
  [28.3,29.6,'match','ONE SALE AT A TIME.'],
  [29.6,31.8,'work','JAMES AND JOHN BUILT IT.'],
  [31.8,33.1,'jam','THE FIRST ONE JAMMED.'],
  [33.1,34.3,'smoke','SO DID THE SECOND.'],
  [34.3,35.4,'cut','THE THIRD ONE WORKED.'],
  [35.4,37.3,'press','PRESS A KEY.'],
  [37.3,39.1,'cut','THE DIAL KEEPS THE TOTAL.'],
  [39.1,42.2,'compare','CHECK THE DIAL AGAINST THE CASH.'],
  [42.2,44.8,'short','THE NUMBERS WOULDN’T MATCH.'],
  [44.8,47,'hero','THE INCORRUPTIBLE CASHIER'],
  [47,49,'workload','RUNNING BOTH WAS TOO MUCH.'],
  [49,49.6,'paper','HE SOLD THE BUSINESS.','1881'],
  [49.6,52.8,'deal','HE SOLD THE BUSINESS.'],
  [52.8,55.5,'bell','A BELL MADE IT AUDIBLE.'],
  [55.5,58.6,'factory','NATIONAL CASH REGISTER','1884'],
  [58.6,60.5,'echo','THAT FAMILIAR DING.'],
  [60.5,63.2667,'finale','IT STARTED IN A SALOON.']
];

function room(name) {
  if (!bedrooms.has(name)) {
    const get = {
      saloon: saloonSet, workshop: workshopSet, engine: machinerySet, deck: deckSet,
      dayton: r => streetSet(r), factory: r => streetSet(r, true)
    }[name];
    bedrooms.set(name, get(renderer));
  }
  const stage = bedrooms.get(name);
  if (stage.particles) {
    stage.particles.position.set(.050 * Math.sin(window.__time * .55), .04 * Math.cos(window.__time * .57), 0);
  }
  return stage;
}
function actor(stage, id, kind, pose) {
  if (!actors.has(id)) actors.set(id, { ...makeActor(kind), shadow: null, stage: null });
  const a = actors.get(id);
  if (a.stage !== stage) {
    stage.scene.add(a.root);
    if (a.shadow) a.shadow.removeFromParent();
    a.shadow = contact(stage.scene, 0, 0, 0, .86, .78, .63);
    a.stage = stage;
  }
  a.root.visible = true;
  a.shadow.visible = true;
  a.shadow.position.set(pose.x || 0, .009, pose.z || 0);
  a.pose(pose);
  return a;
}
function prop(stage, id, build) {
  if (!propSets.has(id)) propSets.set(id, build());
  const p = propSets.get(id);
  const item = p.root || p;
  if (item.parent !== stage.scene) stage.scene.add(item);
  item.visible = true;
  return p;
}
function location(object, x, y, z, yaw = 0, size = 1) {
  const root = object.root || object;
  root.position.set(x, y, z);
  root.rotation.set(0, yaw, 0);
  root.scale.setScalar(size);
  root.updateMatrixWorld(true);
  return object;
}
function aim(eye, target, fov = 41) {
  camera.position.set(...eye);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  targetPoint.set(...target);
  camera.lookAt(...target);
  camera.updateMatrixWorld(true);
}
function labelFor(kind) {
  const fill = kind === 'ledger' ? '#ebd9b3' : '#e4d1a3';
  return printTexture(608, 800, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#fff3d4'); grad.addColorStop(1, fill);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let j = 0; j < 1300; j++) {
      g.fillStyle = j % 2 ? '#6e50330d' : '#ffffff58';
      g.fillRect(noise(j * 2) * w, noise(j) * h, 2 + noise(j + 7) * 9, 1.4);
    }
    g.fillStyle = '#694334'; g.textAlign = 'center'; g.font = 'bold 61px Georgia';
    g.fillText(kind === 'ledger' ? 'DAILY TAKINGS' : 'BILL OF SALE', w / 2, 119, w - 63);
    g.textAlign = 'left'; g.font = '42px Georgia';
    if (kind === 'ledger') {
      for (let row = 0; row < 11; row++) {
        g.strokeStyle = '#82634850'; g.lineWidth = 2; g.beginPath(); g.moveTo(60, 168 + row * 46); g.lineTo(549, 168 + row * 46); g.stroke();
      }
      for (const [item, value, y] of [['Drinks', '$38.40', 274], ['Food', '$17.80', 354], ['Sales', '$56.20', 472], ['In till', '$31.15', 599]]) {
        g.fillStyle = y > 550 ? '#ae4637' : '#644738'; g.fillText(item, 80, y); g.fillText(value, 362, y);
      }
      g.strokeStyle = '#a34132'; g.lineWidth = 6; g.beginPath(); g.ellipse(429, 583, 102, 37, -.12, 0, Math.PI * 2); g.stroke();
    } else {
      g.textAlign = 'center'; g.fillText('James & John Ritty', w / 2, 275);
      g.font = 'bold 106px Georgia'; g.fillText('1881', w / 2, 457);
      g.font = '40px Georgia'; g.fillText('Dayton, Ohio', w / 2, 572);
      g.fillStyle = '#a34235'; g.beginPath(); g.arc(474, 667, 49, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#daaa77'; g.fillText('R', 473, 681);
    }
  });
}
function paper(kind) {
  const root = new THREE.Group();
  const backing = box(root, .48, .017, .615, 0, 0, 0, standard('#b09470'), .007, true);
  backing.receiveShadow = true;
  const mat = new THREE.MeshStandardMaterial({ map: labelFor(kind), roughness: .89 });
  const sheet = plane(root, .473, .607, 0, .009, 0, mat);
  sheet.rotation.x = -Math.PI / 2;
  return root;
}
function cashbox() {
  const root = new THREE.Group();
  const w = 1.05, d = .65;
  box(root, w, .125, d, 0, .078, 0, wood, .022, true);
  box(root, w - .072, .022, d - .075, 0, .157, -.006, leather, .014);
  for (const x of [-w * .475, w * .475]) box(root, .055, .117, d, x, .173, 0, wood, .012, true);
  for (const z of [-d * .461, d * .461]) box(root, w - .064, .104, .060, 0, .168, z, wood, .012, true);
  for (const x of [-.171, .177]) box(root, .012, .013, .540, x, .169, -.008, standard('#477266', .85));
  const lid = mount(root, 0, .228, -d * .485);
  box(lid, w, .059, d, 0, 0, d / 2, wood, .022, true);
  box(lid, w - .115, .010, d - .106, 0, -.029, d / 2, standard('#563c31', .69), .006);
  box(root, .149, .083, .027, 0, .145, .345, brass, .015);
  cylinder(root, .013, .013, .007, 0, .144, .363, iron).rotation.x = Math.PI / 2;
  for (const x of [-.31, .31]) {
    const hinge = cylinder(root, .022, .022, .098, x, .225, -.318, brass);
    hinge.rotation.z = Math.PI / 2;
  }
  for (const [x, z] of [[-.31, -.04], [-.21, .095]]) {
    const c = coin(root, .088); c.position.set(x, .170, z); c.rotation.x = -Math.PI / 2;
  }
  return { root, lid };
}
function money(stage, id, position, radius = .118, rotation = -Math.PI / 2) {
  const c = prop(stage, id, () => {
    const dummy = new THREE.Group();
    const value = coin(dummy, radius); value.removeFromParent(); return value;
  });
  c.position.copy(position);
  c.rotation.set(rotation, 0, 0);
  return c;
}
function groupCoins(stage, y, count, cx = 0, cz = .08, size = .065) {
  for (let i = 0; i < count; i++) money(stage, 'loose' + i, v(cx + .13 * (i % 4), y + .017 + .017 * Math.floor(i / 4), cz + .07 * (noise(i) - .5)), size);
}
function placeRegister(stage, id, options, pose, state) {
  const r = prop(stage, id, () => makeRegister(options));
  location(r, ...pose);
  r.animate(state);
  r.root.updateMatrixWorld(true);
  return r;
}
function handPair(a, side, p, pose) {
  a.pose({ ...pose, [side]: actorHandTarget(a, p) });
}
function saloonShot(name, u, t) {
  const stage = room('saloon');
  const { h } = stage.bar;
  if (name === 'crowd') {
    const base = { t, x: .12, z: -.57, look: -.2, yaw: -.29, face: 'smile', right: [.47, 1.25, .39] };
    actor(stage, 'james', 'james', base);
    actor(stage, 'buyer', 'buyer', { ...walkTrack(u, t, [-.95,0,1.26], [-.50,0,1.06]), face: 'smile', look: .15 });
    actor(stage, 'clerk', 'clerk', { x: .90, z: -.75, t, yaw: -.51, look: -.2, nod: -.04 });
    actor(stage, 'patron1', 'patron', { x: -1.37, z: -.82, t, size: .94, yaw: .90 });
    actor(stage, 'patron2', 'sailor', { x: 1.82, z: .89, t, size: .94, yaw: -1.29, look: .18 });
    aim([1.27 - .21 * u, 2.33, 4.71 - .34 * u], [.17,1.22,-.10], 41);
  } else if (name === 'coin') {
    const p = v(lerp(-.26, .02, ramp(u, .06, .72)), h + .055, .27);
    money(stage, 'saleCoin', p, .122, lerp(-.72, -Math.PI / 2, u));
    const pose = { x: -.28, z: -.52, t, yaw: .16, look: .34, nod: -.18, grip: .4 };
    const a = actor(stage, 'clerk', 'clerk', pose);
    handPair(a, 'right', p.clone().add(v(.07,.055,-.041)), pose);
    aim([.68 - .20 * u, 1.83, 1.76], [-.075,1.11,.22], 37);
  } else if (name === 'till') {
    const c = prop(stage, 'cashbox', cashbox);
    location(c, .045, h, .23, -.09, 1.15);
    c.lid.rotation.x = -1.68 * ramp(u, .04, .61);
    c.root.updateMatrixWorld(true);
    const pose = { x: .63, z: -.55, t, yaw: -.36, look: -.37, nod: -.14, lean: -.14, face: 'worry', grip: .66 };
    const a = actor(stage, 'james', 'james', pose);
    const lip = c.lid.localToWorld(v(.31,-.022,.57));
    handPair(a, 'left', lip.add(v(.045,.054,.035)), pose);
    aim([.88 - .17 * u, 2.88, 2.70 - .18 * u], [.10,1.29,.23], 44);
  } else if (name === 'boss') {
    const wash = .14 * Math.sin(t * 5.6);
    const pose = { x: -.13, z: -.59, t, yaw: .21, look: .27, nod: -.16, lean: .13, face: 'neutral', grip: .58 };
    const a = actor(stage, 'james', 'james', pose);
    const cup = prop(stage, 'polish', () => {
      const dummy = new THREE.Group(); const m = mug(dummy, 0, 0, 0, '#9b775a'); m.removeFromParent(); return m;
    });
    cup.position.set(.14, 1.21 + wash * .2, -.17);
    cup.rotation.set(.32 + wash * .3, 0, -.22);
    const l = actorHandTarget(a, v(.055, 1.241, -.16));
    const r = actorHandTarget(a, v(.24 + wash, 1.36, -.13 + .035 * Math.cos(t * 5.6)));
    a.pose({ ...pose, left: l, right: r });
    aim([1.06 - .31 * u, 1.91, 3.22 - .26 * u], [.10,1.43,-.27], 35);
  } else if (name === 'ledger') {
    location(prop(stage, 'ledger', () => paper('ledger')), -.06, h + .008, .205, -.15, 1.3);
    groupCoins(stage, h, 3, .25, .22);
    const pose = { x: -.38, z: -.57, t, yaw: .35, look: .35, nod: -.22, lean: .10, face: 'worry' };
    const a = actor(stage, 'james', 'james', pose);
    handPair(a, 'right', v(lerp(-.06, .33, ramp(u, .22, .81)), h + .080, .16), pose);
    aim([.74 - u * .12, 2.36, 1.61], [.03,h + .005,.17], 30);
  } else if (name === 'palm') {
    const table = v(-.28, h + .023, .19);
    const reach = ramp(u, .15, .46);
    const grip = ramp(u, .41, .53);
    const lift = ramp(u, .47, .64);
    const conceals = ramp(u, .64, .92);
    const pose = {
      t, x: .244 - .115 * reach + .105 * conceals, y: .075, z: -.52, yaw: .11 - reach * .30 + .31 * conceals,
      look: phaseTrack(u, [[0,-.64],[.12,.52],[.25,-.44],[.49,-.26],[.88,-.37],[1,.09]]),
      nod: -.28 * ramp(u, .13, .41) + .21 * conceals,
      lean: -.22 * reach + .22 * conceals, face: 'sneaky', grip
    };
    const a = actor(stage, 'clerk', 'clerk', pose);
    const pocket = a.pocket('left');
    const settle = a.hand('left');
    const pinches = table.clone().add(v(.036,.068,-.014));
    const liftPoint = table.clone().add(v(.082,.235,-.20));
    const pocketIn = pocket.clone().add(v(.028,.035,.027));
    const target = settle.clone().lerp(pinches, reach).lerp(liftPoint, lift).lerp(pocketIn, conceals);
    handPair(a, 'left', target, pose);
    const attached = a.hand('left').add(v(-.036,-.069,.014));
    const placement = table.clone().lerp(attached, clamp(grip * 1.35));
    const c = money(stage, 'pocketCoin', placement, .119, lerp(-Math.PI / 2, -.06, lift));
    c.rotation.y = .22 + .6 * conceals;
    c.visible = u < .92;
    landmarks.push(['head', a.root.localToWorld(v(0, 1.88, .22))], ['hand', a.hand('left')], ['pocket', pocket]);
    if (c.visible) landmarks.push(['coin', placement]);
    aim([.89 - .17 * u, 2.11 - .03 * u, 2.78 - .14 * u], [-.015,1.36,-.16], 37);
  } else if (name === 'fired') {
    const pose = { x: -.35, z: .72, t, yaw: .71, look: .52, face: 'stern', lean: .15, right: [.77,1.34,.32] };
    actor(stage, 'james', 'james', pose);
    const walk = walkTrack(u, t, [.45,0,.82], [1.49,0,-.02]);
    actor(stage, 'clerk', 'clerk', { ...turnWalkingBody(walk,lerp(-.77,walk.yaw,ramp(u,.08,.34))), look: -.6, face: 'worry' });
    aim([.14 + .46 * u, 2.02, 5.40], [.21 + .49 * u,1.25,.38], 44);
  } else if (name === 'pocket') {
    const a = actor(stage, 'clerk', 'clerk', { x: .13, z: .71, t, yaw: .29, look: -.38, nod: -.10, face: 'sneaky' });
    for (let j = 0; j < 4; j++) {
      const side = j < 2 ? 'left' : 'right';
      const p = a.pocket(side).add(v(j % 2 ? .041 : -.038, .005 + noise(j) * .035, .019));
      money(stage, 'bulge' + j, p, .074, -.16 + .14 * j).rotation.y = .19 + j * .11;
    }
    aim([.67 - .14 * u, 1.72, 2.72 - .21 * u], [.11,1.36 - .24 * ramp(u,.2,.90),.73], 31);
  } else if (name === 'workload') {
    const a = actor(stage, 'james', 'james', {
      x: .02, z: -.52, t, yaw: .05, nod: -.12 - .18 * ramp(u,.17,.68), face: 'tired',
      lean: -.13 - .20 * ramp(u,.19,.80), left: [-.37,1.10,.46], right: [.34,1.11,.47]
    });
    for (const [i, x, text] of [[0,-.64,'SALOON'],[1,.54,'REGISTERS']]) {
      const pile = prop(stage, 'pile'+i, () => {
        const root = new THREE.Group();
        for (let j = 0; j < 6; j++) {
          const p = box(root, .36, .024, .27, 0, .015 + j * .028, 0, standard(j % 2 ? '#c0a87a' : '#d0b98c'), .003, true);
          p.rotation.y = .15 * (noise(j * 19) - .5);
        }
        const tag = plaque(root, text, .34, .083, 0, .24, .088);
        tag.rotation.x = -.13; return root;
      });
      location(pile,x,h,.25);
    }
    aim([.73 - .25 * u,1.78,2.85 -.22 * u], [.03,1.42,-.16],34);
  } else if (name === 'press' || name === 'compare' || name === 'short' || name === 'bell' || name === 'finale') {
    const hasBell = name === 'bell' || name === 'finale';
    const presses = name === 'press' ? [35.78,36.68] : name === 'bell' ? [53.10,54.44] : [61.32];
    const press = keyPress(t, presses);
    const drawer = name === 'short' ? ramp(u,.15,.61) : hasBell ? ramp(u,.40,.84) : 0;
    const reg = placeRegister(stage, hasBell ? 'registerBell' : 'register', { bell: hasBell },
      [.39,h,-.06,-.30,.81], { ...press, drawer });
    if (name === 'finale') actor(stage, 'clerk', 'clerk', { x: 1.11,z: -.61,t,yaw:-.52,look:-.49,face:'worry',size:.93 });
    const pose = { x:-.53, z:-.51, t, yaw:.49, look:.42, nod:-.18, lean:.15,
      face: name === 'short' ? 'worry' : 'neutral', grip: .45 };
    const a = actor(stage,'james','james',pose);
    const key = reg.anchors.key.getWorldPosition(v());
    const dial = reg.anchors.dial.getWorldPosition(v());
    const nearMoney = v(-.15,h+.078,.27);
    const target = name === 'compare' || name === 'short' ? dial.clone().lerp(nearMoney, ramp(u,.1,.83))
      : key.clone().add(v(-.02,.043 + (1 - press.down) * .11,.032));
    handPair(a, 'right', target, pose);
    if (name === 'compare' || name === 'short') groupCoins(stage,h,4,-.29,.35,.073);
    if (name === 'finale') {
      const drop = ramp(u, .35, .70);
      const tray = reg.anchors.drawer.getWorldPosition(v());
      const p = tray.clone().add(v(.01, .31 * (1-drop), .050));
      money(stage,'finaleCoin',p,.103,lerp(-.25,-1.56,drop));
    }
    aim([.97 - .24 * u,2.10,3.52 -.34 * u],[.03,1.49,-.11],40);
  }
  return stage;
}

function shipShot(name, u, t) {
  if (name === 'deck') {
    const stage = room('deck');
    const position = stage.waterGeom.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i);
      position.setZ(i, .055 * Math.sin(y * 3.8 + x * 1.03 - t * 2.7) + .046 * Math.sin(x * 1.96 - y * 2.1 + t * 1.9));
    }
    position.needsUpdate = true;
    stage.waterGeom.computeVertexNormals();
    const walk = walkTrack(u, t, [-.96,0,.92], [.51,0,-.76]);
    const yaw = lerp(walk.yaw, 2.85, ramp(u,.65,.97));
    const pose = { ...turnWalkingBody(walk,yaw), look: -.26, lean: -.11 * ramp(u,.61,.95), face: 'neutral' };
    const a = actor(stage,'james','james',pose);
    if (u > .64) {
      const w = ramp(u,.64,.94);
      const start = a.hand('left');
      handPair(a,'left',start.lerp(v(.67,1.10,-1.31),w),pose);
    }
    aim([.17 + u * 1.07,1.94 + .11 * u,3.21 -.29 * u],
      [lerp(-.45,.48,u),1.22,-.43], 39);
    return stage;
  }
  const stage = room('engine');
  const counter = prop(stage, 'shaft', makeShipCounter);
  location(counter, name === 'idea' ? .38 : 0, stage.mountY, -.18, -.065, .99);
  const turns = 1.08 + .26 * (t - 21.6) + 2.14 * ramp(t,24.35,26.55);
  counter.animate({ turns: name === 'idea' ? 4.42 : turns });
  counter.root.updateMatrixWorld(true);
  for (const [key, anchor] of Object.entries(counter.anchors)) landmarks.push([key, anchor.getWorldPosition(v())]);
  if (name === 'shaft' || name === 'carry') {
    const macro = name === 'carry';
    aim(macro ? [.30 - .11 * u, 2.17, 4.18 - .22 * u] : [.89 - .33 * u, 2.17, 4.68 - .30 * u],
      macro ? [.02,1.48,-.06] : [.01,1.45,-.06], macro ? 42 : 42);
  } else {
    actor(stage,'james','james',{ x:-.48, z:.48,t,yaw:.37,look:.7,nod:.13 * ramp(u,.11,.72),lean:.10,face: 'shock',
      right:[.53,1.31 + .52 * ramp(u,.13,.68),.32] });
    money(stage,'ideaPenny',v(.04,1.56 + .45 * ramp(u,.12,.69),.85),.10,-.22);
    aim([.70 - .18 * u,1.96,2.93 -.14 * u],[-.22,1.57,.29],35);
  }
  return stage;
}

function toolMesh() {
  const root = new THREE.Group();
  rod(root,v(0,-.11,0),v(0,.03,0),.031,wood,true);
  rod(root,v(0,.03,0),v(0,.23,0),.015,iron,true);
  box(root,.041,.069,.018,0,.219,0,iron,.005,true);
  return root;
}
function workshopShot(name, u, t) {
  const stage = room('workshop');
  const h = stage.bench.h;
  if (name === 'work' || name === 'jam' || name === 'smoke') {
    const jam = name === 'jam' ? phaseTrack(u, [[0,.04],[.39,.38],[.47,.57],[.59,.72],[1,1]]) : 0;
    const smoke = name === 'smoke' ? ramp(u,.18,.78) : 0;
    const machine = placeRegister(stage, name === 'smoke' ? 'proto2' : 'proto1',
      { cutaway:true, prototype:name === 'smoke' ? 2 : 1 },
      [0,h,-.018,-.09,name === 'work' ? .56 : .76], { down: smoke * .91, total:.06 + .027 * Math.min(jam,.58), jam, smoke });
    if (name === 'work') {
      const poseA = { t,x:-.63,z:-.47,yaw:.38,look:.31,nod:-.17,lean:.12,face:'effort',grip:.76 };
      const poseB = { t,x:.57,z:-.44,yaw:-.34,look:-.35,nod:-.24,lean:-.12,face:'neutral',grip:.62 };
      const a = actor(stage,'john','john',poseA), b = actor(stage,'james','james',poseB);
      const action = 1.28 + .042 * Math.sin(t * 12.5);
      const wrenchPoint = v(-.18,action,.25);
      handPair(a,'right',wrenchPoint,poseA);
      handPair(b,'left',v(.32,1.24,.19),poseB);
      const tool = prop(stage, 'driver', toolMesh);
      tool.position.copy(a.hand('right'));
      tool.rotation.set(2.43,-.22,.33 * Math.sin(15.2 * t));
      aim([.49 - .17 * u,2.39,4.22 -.22 * u],[.00,1.46,-.15],42);
    } else {
      const recoil = ramp(u,.43,.59) * (1-ramp(u,.61,.88));
      const aPose = { t,x:-.64,z:-.32,yaw:.62,look:.42,nod:-.12 + .23*recoil,
        lean:.12-.26*recoil,face:recoil>.22?'shock':'effort',grip:.83 };
      const a = actor(stage,'john','john',aPose);
      const p = machine.anchors.key.getWorldPosition(v()).add(v(-.037,.080+.11*recoil,.045));
      handPair(a,'right',p,aPose);
      const order = name === 'jam' ? 1 : -1;
      aim([order * (.59 -.18 * u),2.22,3.52 -.18 * u],[.00,1.46,.02],41);
    }
  } else if (name === 'cut') {
    const press = keyPress(t, [34.42,37.50,38.31], .63);
    const close = t >= 37.3;
    const machine = placeRegister(stage,'cutaway', { cutaway:true }, [0,h,-.045,-.08,.86],press);
    const p = {t,x:close?-.98:-.78,z:close?.15:-.42,yaw:.80,look:.46,nod:-.12,lean:.16,face:'neutral',grip:.45 + press.down * .35};
    const a = actor(stage,'james','james',p);
    const k = machine.anchors.key.getWorldPosition(v());
    handPair(a,'right',k.clone().add(v(-.024,.044+.105*(1-press.down),.013)),p);
    for (const [label, anchor] of Object.entries(machine.anchors)) {
      if (label !== 'bell') landmarks.push([label,anchor.getWorldPosition(v())]);
    }
    landmarks.push(['hand',a.hand('right')]);
    aim(close ? [.16 - .09*u,2.13,3.90 - .13*u] : [.39 - .11*u,2.28,4.18 - .25*u],
      close ? [.02,1.61,.02] : [-.16,1.56,-.04], close ? 41 : 43);
  } else if (name === 'hero') {
    const angle = lerp(-.25,.40,smooth(u));
    placeRegister(stage,'registerHero',{bell:false},[0,h,.04,.02,1.04],{total:.115});
    const rose = prop(stage,'heroPlaque',() => {
      const root = new THREE.Group();
      plaque(root,'THE INCORRUPTIBLE CASHIER',1.62,.20,0,0,0);
      return root;
    });
    location(rose,0,2.54,-.26);
    aim([Math.sin(angle)*4.61,2.23,Math.cos(angle)*4.61],[.01,1.67,.01],40);
  } else if (name === 'paper') {
    location(prop(stage,'billOfSale',()=>paper('sale')),0,h+.008,.16,.12,1.27);
    aim([.56 - .13*u,2.33,1.40],[0,h,.17],33);
  } else if (name === 'deal') {
    const poseA = {t,x:-.49,z:-.38,look:.42,nod:-.06,lean:.10,yaw:.46,face:'smile',grip:.68};
    const poseB = {t,x:.54,z:-.36,look:-.46,nod:-.03,lean:-.10,yaw:-.67,face:'smile',grip:.72};
    const a = actor(stage,'james','james',poseA), b = actor(stage,'buyer','buyer',poseB);
    const contactPhase = ramp(u,.10,.39)*(1-ramp(u,.73,.96));
    const contactPoint = v(.018,1.21 + .107*Math.sin(34*u)*contactPhase,.20);
    handPair(a,'right',a.hand('right').lerp(contactPoint.clone().add(v(-.035,0,0)),contactPhase),poseA);
    handPair(b,'left',b.hand('left').lerp(contactPoint.clone().add(v(.041,0,-.02)),contactPhase),poseB);
    location(prop(stage,'billOfSale',()=>paper('sale')),0,h+.007,.26,-.28,.72);
    groupCoins(stage,h,3,.22,.36,.067);
    aim([.47 - .35*u,2.04,3.32 - .17*u],[.03,1.35,-.07],42);
  }
  return stage;
}

function cityShot(name,u,t) {
  const stage = room(name);
  const factory = name === 'factory';
  if (factory) {
    actor(stage,'patron1','john',{...walkTrack(u,t,[-1.85,.05,1.8],[-.55,.05,.74]),size:.87,look:.21,face:'effort'});
    actor(stage,'buyer','buyer',{...walkTrack(u,t,[1.38,.05,.86],[2.46,.05,1.31]),size:.89,look:-.24});
  }
  aim(factory ? [3.00-.60*u,3.23+.18*u,11.82-.52*u] : [-1.39+.49*u,2.38,8.11-.25*u],
    [factory ? .16 : -.04,factory ? 2.25 : 1.78,-.90], factory ? 45 : 44);
  return stage;
}
function insertShot(name,u,t) {
  const stage = room('workshop');
  if (name === 'match') {
    groupCoins(stage,stage.bench.h,9,-.20,.24,.081);
    money(stage,'matchCoin',v(.06,stage.bench.h + .48*(1-ramp(u, .08,.76)) + .05,.31),
      .139,lerp(-.13,-1.54,ramp(u,.13,.90)));
    aim([.55 - .25*u,1.82,1.55],[0,.98,.29],33);
  } else {
    const kit = prop(stage,'echoBell',makeBell);
    location(kit,.04,stage.bench.h,.10,-.15,1.20);
    kit.animate({ring:phaseTrack(u,[[0,0],[.15,1],[.70,.25],[1,0]])});
    aim([.95-.47*u,1.91,2.24-.18*u],[.02,1.27,.09],39);
  }
  return stage;
}

const saloonNames = new Set(['crowd','coin','till','boss','ledger','palm','fired','pocket','workload','press','compare','short','bell','finale']);
const shipNames = new Set(['deck','shaft','carry','idea']);
const shopNames = new Set(['work','jam','smoke','cut','hero','paper','deal']);
const keyWords = new Set(['MONEY.','TILL.','RITTY','TURN.','ZERO.','SALES?','JAMMED.','WORKED.','CASHIER','BELL.','DING.','SALOON.']);
const shallowFocus = new Set(['coin','till','boss','ledger','pocket','match','hero','paper','echo']);

function renderScene(stage, name, angle) {
  if (!shallowFocus.has(name) || angle) {
    renderer.render(stage.scene,camera);
    return;
  }
  if (!lens) {
    const composer = new EffectComposer(renderer);
    const color = new RenderPass(stage.scene,camera);
    const dof = new BokehPass(stage.scene,camera,{aperture:.0037,maxblur:.011});
    composer.addPass(color);
    composer.addPass(dof);
    composer.addPass(new OutputPass());
    lens={composer,color,dof};
  }
  lens.color.scene=stage.scene;
  lens.dof.scene=stage.scene;
  lens.dof.uniforms.focus.value=camera.position.distanceTo(targetPoint);
  lens.composer.render();
}

function caption(text, label, time) {
  const width = output.width;
  const height = output.height;
  const size = (text.length > 30 ? .058 : .065) * width;
  ctx.font = '750 ' + size + 'px Bahnschrift, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lines = [[]];
  for (const word of text.split(' ')) {
    const line = lines[lines.length - 1];
    if (line.length && ctx.measureText(line.concat(word).join(' ')).width > width * .82) lines.push([word]);
    else line.push(word);
  }
  const beat = 1 - ramp(time,0,.13);
  const y = height * .827 - (lines.length - 1) * size * .56 + width * .009 * beat;
  const shade = ctx.createLinearGradient(0,y-size*1.20,0,y+size*2.13);
  shade.addColorStop(0,'#140e1800'); shade.addColorStop(.52,'#140e1838'); shade.addColorStop(1,'#140e1800');
  ctx.fillStyle = shade; ctx.fillRect(0,y-size*1.20,width,size*3.33);
  if (label) {
    ctx.save();
    ctx.font = '650 ' + width*.026 + 'px Bahnschrift, Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.strokeStyle='#171118'; ctx.lineWidth=width*.0032; ctx.strokeText(label,width*.5,y-size*1.02);
    ctx.fillStyle='#f4c887'; ctx.fillText(label,width*.5,y-size*1.02); ctx.restore();
  }
  ctx.textAlign = 'left';
  ctx.strokeStyle = '#1a141a'; ctx.lineWidth = width * .0068;
  for (let row = 0; row < lines.length; row++) {
    const words = lines[row];
    const space = ctx.measureText(' ').width;
    const rowY = y + row * size * 1.09;
    let x = width / 2 - ctx.measureText(words.join(' ')).width / 2;
    for (const word of words) {
      ctx.strokeText(word,x,rowY);
      ctx.fillStyle = keyWords.has(word) ? '#ffc86f' : '#fff6e4';
      ctx.fillText(word,x,rowY);
      x += ctx.measureText(word).width + space;
    }
  }
}
function composite(text, label, t, elapsed, captions) {
  const w = output.width, h = output.height;
  ctx.drawImage(glCanvas,0,0,w,h);
  const vignette = ctx.createRadialGradient(w*.50,h*.44,w*.32,w*.50,h*.50,h*.61);
  vignette.addColorStop(0,'#15142300'); vignette.addColorStop(1,'#15142359');
  ctx.fillStyle=vignette; ctx.fillRect(0,0,w,h);
  if(captions) caption(text,label,elapsed);
  if(t > 62.92) {
    ctx.fillStyle='rgba(18,13,21,' + .82*ramp(t,62.92,63.25) + ')';
    ctx.fillRect(0,0,w,h);
  }
}
function resize(width, height) {
  if (output.width===width && output.height===height && glCanvas.width===width && glCanvas.height===height) return;
  output.width=width; output.height=height;
  renderer.setSize(width,height,false);
  if (lens) lens.composer.setSize(width,height);
  camera.aspect=width/height;
  camera.updateProjectionMatrix();
}
function renderAt(time, { angle=0, captions=true } = {}) {
  const t = clamp(time, 0, 63.2666);
  window.__time=t;
  const [start,end,name,text,label] = timeline.find(shot=>t<shot[1]);
  const u = (t-start)/(end-start);
  landmarks.length=0;
  for(const a of actors.values()) {
    a.root.visible=false;
    if(a.shadow) a.shadow.visible=false;
  }
  for(const p of propSets.values()) (p.root||p).visible=false;
  const stage = saloonNames.has(name) ? saloonShot(name,u,t) : shipNames.has(name) ? shipShot(name,u,t)
    : shopNames.has(name) ? workshopShot(name,u,t) : name==='dayton'||name==='factory' ? cityShot(name,u,t) : insertShot(name,u,t);
  if(angle) {
    camera.position.sub(targetPoint).applyAxisAngle(v(0,1,0),angle).add(targetPoint);
    camera.lookAt(targetPoint);
    camera.updateMatrixWorld(true);
  }
  renderScene(stage,name,angle);
  composite(text,label,t,t-start,captions);
  return {
    shot:name,
    landmarks:Object.fromEntries(landmarks.map(([key,point])=>{
      temp.copy(point).project(camera);
      return [key,[.5+.5*temp.x,.5-.5*temp.y,temp.z]];
    })),
    draws:renderer.info.render.calls
  };
}
const gl=renderer.getContext();
const dbg=gl.getExtension('WEBGL_debug_renderer_info');
window.ritty = {
  resize,renderAt,
  meta:()=>({shots:timeline,seconds:63.2667,fps:30,revision:THREE.REVISION,
    renderer:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)})
};
resize(output.width,output.height);
