import * as THREE from 'three';

// Procedural explanatory models: dimensions in metres; +Z faces the audience.
// All animation is absolute state, so frame order and seeking never affect pose.
const TAU = Math.PI * 2;
const clamp = v => THREE.MathUtils.clamp(Number.isFinite(v) ? v : 0, 0, 1);
const smooth = v => { const t = clamp(v); return t * t * (3 - 2 * t); };
const mod = (n, d) => ((n % d) + d) % d;
const glyphs = new Map();

function palette() {
  const pbr = (color, metalness = 0, roughness = .45) => new THREE.MeshStandardMaterial({color, metalness, roughness});
  return {
    brass: pbr('#c69a4c', .78, .3), gold: pbr('#efc66b', .68, .27),
    iron: pbr('#283b41', .72, .38), steel: pbr('#99acb0', .85, .25),
    wood: pbr('#522d22', .05, .43), dark: pbr('#15232a', .25, .55),
    cream: pbr('#f4e6c4', .1, .45), red: pbr('#bc4837', .35, .35),
    glass: new THREE.MeshPhysicalMaterial({color: '#bedde0', transparent: true, opacity: .13, roughness: .12, metalness: .1, depthWrite: false}),
  };
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}

function block(parent, w, h, d, material, x = 0, y = 0, z = 0, bevel = .018) {
  const b = Math.min(bevel, w / 6, h / 6, d / 6);
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + b, -h / 2); s.lineTo(w / 2 - b, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + b);
  s.lineTo(w / 2, h / 2 - b); s.quadraticCurveTo(w / 2, h / 2, w / 2 - b, h / 2);
  s.lineTo(-w / 2 + b, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - b);
  s.lineTo(-w / 2, -h / 2 + b); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + b, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, {depth: d - 2 * b, steps: 1, bevelEnabled: true, bevelThickness: b, bevelSize: b * .5, bevelSegments: 2, curveSegments: 3});
  g.translate(0, 0, -d / 2 + b);
  return mesh(parent, g, material, x, y, z);
}

function cylinder(parent, radius, length, material, x, y, z, axis = 'z', segments = 32) {
  const m = mesh(parent, new THREE.CylinderGeometry(radius, radius, length, segments), material, x, y, z);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  return m;
}

function anchor(parent, name, x = 0, y = 0, z = 0) {
  const a = new THREE.Object3D(); a.name = name; a.position.set(x, y, z); parent.add(a); return a;
}

function lineRod(parent, from, to, radius, material) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const m = mesh(parent, new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 10), material);
  m.position.copy(a).lerp(b, .5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  return m;
}

function gear(parent, radius, teeth, material, x, y, z, depth = .07) {
  const shape = new THREE.Shape();
  // Constant pitch and half-width teeth make opposing wheels visually mesh.
  for (let n = 0; n < teeth * 4; n++) {
    const a = n / (teeth * 4) * TAU;
    const r = radius * ((n % 4 === 1 || n % 4 === 2) ? 1.045 : .91);
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    if (!n) shape.moveTo(px, py); else shape.lineTo(px, py);
  }
  shape.closePath();
  const group = new THREE.Group(); group.position.set(x, y, z); parent.add(group);
  const g = new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 1, curveSegments: 1});
  g.translate(0, 0, -depth / 2);
  mesh(group, g, material);
  cylinder(group, radius * .31, depth + .04, material, 0, 0, 0);
  // Dark insets and contrasting spokes retain a readable rotation cue.
  for (let n = 0; n < 4; n++) {
    const a = n * TAU / 4;
    cylinder(group, radius * .13, .007, new THREE.MeshStandardMaterial({color: '#344248', metalness: .5, roughness: .5}), Math.cos(a) * radius * .62, Math.sin(a) * radius * .62, depth / 2 + .005, 'z', 12);
  }
  return group;
}

function textTexture(text, color = '#26343a', background = '#f2e5c9') {
  const key = `${text}|${color}|${background}`;
  if (glyphs.has(key)) return glyphs.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = background; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = color; ctx.font = 'bold 90px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 69, 236);
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  glyphs.set(key, texture); return texture;
}

function label(parent, text, w, h, x, y, z, color, background) {
  const material = new THREE.MeshStandardMaterial({map: textTexture(text, color, background), roughness: .65, metalness: 0});
  const m = mesh(parent, new THREE.PlaneGeometry(w, h), material, x, y, z);
  m.castShadow = false; return m;
}

function odometer(parent, p, {digits = 5, x = 0, y = 0, z = 0, scale = 1} = {}) {
  const group = new THREE.Group(); group.position.set(x, y, z); group.scale.setScalar(scale); parent.add(group);
  const pitch = .17, width = digits * pitch + .08, radius = .14;
  block(group, width + .09, .38, .31, p.iron, 0, 0, -.065);
  const drums = [];
  for (let i = 0; i < digits; i++) {
    const drum = new THREE.Group(); drum.position.x = (i - (digits - 1) / 2) * pitch; group.add(drum);
    cylinder(drum, radius, pitch - .012, p.cream, 0, 0, 0, 'x', 40);
    for (let number = 0; number < 10; number++) {
      const angle = number * TAU / 10;
      const numeral = label(drum, String(number), .13, .087, 0, Math.sin(angle) * (radius + .0015), Math.cos(angle) * (radius + .0015));
      numeral.rotation.x = -angle;
    }
    drums.push(drum);
  }
  // Window lips expose a single line of figures while allowing rollover motion.
  block(group, width, .094, .055, p.brass, 0, .126, .137, .008);
  block(group, width, .094, .055, p.brass, 0, -.126, .137, .008);
  block(group, .05, .28, .055, p.brass, -width / 2, 0, .137, .007);
  block(group, .05, .28, .055, p.brass, width / 2, 0, .137, .007);
  const glass = mesh(group, new THREE.PlaneGeometry(width - .055, .155), p.glass, 0, 0, .168);
  glass.castShadow = false; glass.receiveShadow = false;
  return {group, set(value) {
    const v = Math.max(0, Number.isFinite(value) ? value : 0);
    for (let i = 0; i < digits; i++) {
      const divisor = 10 ** (digits - 1 - i);
      let displayed = Math.floor(v / divisor);
      // Higher orders turn only during the final part of the incoming carry.
      const remainder = mod(v, divisor);
      if (divisor === 1) displayed = v;
      else displayed += smooth((remainder - divisor + .28) / .28);
      drums[i].rotation.x = mod(displayed, 10) * TAU / 10;
    }
  }};
}

function helix(radius, length, turns, axis = 'x') {
  const points = [];
  for (let i = 0; i <= 128; i++) {
    const u = i / 128, a = u * turns * TAU;
    points.push(axis === 'x'
      ? new THREE.Vector3((u - .5) * length, Math.cos(a) * radius, Math.sin(a) * radius)
      : new THREE.Vector3(Math.cos(a) * radius, (u - .5) * length, Math.sin(a) * radius));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 128, .012, 6, false);
}

export function makeShipCounter() {
  const root = new THREE.Group(); root.name = 'ship-counter'; const p = palette();
  block(root, 2.25, .13, .73, p.wood, 0, .065, -.02);
  block(root, 2.08, 1.24, .08, p.iron, 0, .81, -.19);
  for (const x of [-.93, .93]) {
    block(root, .12, .43, .2, p.brass, x, .3, .2);
    cylinder(root, .12, .12, p.brass, x, .45, .2, 'x');
    cylinder(root, .072, .128, p.dark, x, .45, .2, 'x');
  }
  const shaft = new THREE.Group(); shaft.position.set(0, .45, .2); root.add(shaft);
  cylinder(shaft, .046, 2.2, p.steel, 0, 0, 0, 'x');
  mesh(shaft, helix(.067, .54, 5), p.gold, -.35, 0, 0);
  cylinder(shaft, .055, .54, p.brass, -.35, 0, 0, 'x');
  cylinder(shaft, .12, .06, p.red, -1.04, 0, 0, 'x');
  lineRod(shaft, [-1.08, 0, 0], [-1.08, .19, 0], .024, p.brass);
  cylinder(shaft, .035, .13, p.wood, -1.08, .19, 0, 'x');
  const wheel = gear(root, .24, 20, p.gold, -.35, .75, .2);
  const pinion = gear(root, .12, 10, p.steel, -.35, 1.11, .2, .055);
  cylinder(root, .039, .25, p.steel, -.35, .75, .18);
  cylinder(root, .025, .44, p.steel, -.13, 1.11, .12, 'x');
  const counter = odometer(root, p, {digits: 5, x: .48, y: 1.17, z: .33, scale: .95});
  // The elevated mounted counter leaves the worm and wheel contact unobstructed.
  for (const x of [.10, .86]) block(root, .045, .26, .09, p.brass, x, 1.04, -.015, .006);
  label(root, 'REVOLUTIONS', 1.03, .12, -.12, 1.48, -.14);
  const anchors = {
    shaft: anchor(shaft, 'shaft', -.59, 0, 0),
    gear: anchor(wheel, 'gear'),
    counter: anchor(counter.group, 'counter'),
  };
  function animate({turns = 0, base = 48217} = {}) {
    const t = Number.isFinite(turns) ? turns : 0;
    shaft.rotation.x = t * TAU;
    wheel.rotation.z = -t * TAU / 20;
    pinion.rotation.z = t * TAU / 10 + Math.PI / 10;
    counter.set(Math.max(0, Math.floor(Number.isFinite(base) ? base : 48217)) + t);
  }
  animate(); return {root, animate, anchors};
}

export function makeBell() {
  const root = new THREE.Group(); root.name = 'counter-bell'; const p = palette();
  cylinder(root, .235, .07, p.iron, 0, .035, 0, 'y');
  cylinder(root, .18, .035, p.brass, 0, .085, 0, 'y');
  const body = new THREE.Group(); body.position.y = .31; root.add(body);
  const profile = [[0, .18], [.045, .17], [.07, .13], [.09, .075], [.125, -.03], [.20, -.13], [.22, -.14], [.215, -.165], [.19, -.155], [.1, -.065], [.068, .06], [.045, .12], [0, .135]].map(([x, y]) => new THREE.Vector2(x, y));
  mesh(body, new THREE.LatheGeometry(profile, 40), p.gold);
  cylinder(body, .028, .07, p.steel, 0, .21, 0, 'y');
  cylinder(body, .065, .026, p.cream, 0, .25, 0, 'y');
  const hammer = new THREE.Group(); hammer.position.set(.24, .12, 0); root.add(hammer);
  lineRod(hammer, [0, 0, 0], [-.055, .12, 0], .012, p.steel);
  mesh(hammer, new THREE.SphereGeometry(.036, 16, 10), p.iron, -.055, .12, 0);
  const anchors = {bell: anchor(body, 'bell', 0, .12, 0)};
  function animate({ring = 0} = {}) {
    const r = clamp(ring);
    body.rotation.z = Math.sin(r * TAU * 7) * .07 * Math.exp(-r * 4) * Math.min(1, r * 20);
    hammer.rotation.z = -.6 * Math.sin(Math.min(1, r * 4) * Math.PI) * (r < .25 ? 1 : 0);
  }
  animate(); return {root, animate, anchors};
}

export function makeRegister({cutaway = false, bell = false, prototype = 0} = {}) {
  const root = new THREE.Group(); root.name = `register-${prototype}${cutaway ? '-cutaway' : ''}`; const p = palette();
  block(root, 1.62, .13, 1.06, p.wood, 0, .065, .05);
  block(root, 1.54, .04, 1.02, p.brass, 0, .15, .05, .006);
  block(root, 1.48, 1.08, .07, p.wood, 0, .73, -.38);
  for (const x of [-.735, .735]) {
    block(root, .075, 1.08, .79, p.wood, x, .73, -.015);
    block(root, .018, 1.04, .035, p.brass, x - Math.sign(x) * .045, .73, .383, .004);
  }
  block(root, 1.55, .075, .81, p.wood, 0, 1.29, -.005);
  const drawerGroup = new THREE.Group(); drawerGroup.position.set(0, .145, .11); root.add(drawerGroup);
  block(drawerGroup, 1.35, .09, .73, p.dark, 0, 0, -.02);
  block(drawerGroup, 1.43, .14, .07, p.wood, 0, 0, .38);
  block(drawerGroup, .31, .035, .08, p.brass, 0, 0, .46, .008);
  for (const x of [-.45, -.15, .15, .45]) block(drawerGroup, .02, .09, .6, p.wood, x, .055, -.02, .003);
  for (let i = 0; i < 5; i++) cylinder(drawerGroup, .065, .012, p.gold, -.3 + (i % 2) * .15, .062 + Math.floor(i / 2) * .012, .02, 'y');

  const keyAssembly = new THREE.Group(); keyAssembly.position.set(0, .36, .76); root.add(keyAssembly);
  cylinder(keyAssembly, .029, .32, p.steel, 0, -.08, -.19, 'y');
  lineRod(keyAssembly, [0, -.08, -.19], [0, -.035, 0], .025, p.brass);
  const keyHead = cylinder(keyAssembly, .105, .045, p.brass, 0, 0, 0, 'y');
  const keyFace = label(keyAssembly, '5', .13, .13, 0, .025, 0); keyFace.rotation.x = -Math.PI / 2;
  const adjacentKeys = [];
  for (const [x, text] of [[-.47, '1'], [-.235, '2'], [.235, '10'], [.47, '25']]) {
    const key = new THREE.Group(); key.position.set(x, .36, .73); root.add(key); adjacentKeys.push(key);
    cylinder(key, .085, .038, p.brass, 0, 0, 0, 'y');
    const face = label(key, text, .115, .1, 0, .022, 0); face.rotation.x = -Math.PI / 2;
    lineRod(key, [0, -.03, 0], [0, -.03, -.43], .018, p.steel);
  }

  const ratchet = gear(root, .235, 20, p.gold, -.39, .75, .14, .065);
  const follower = gear(root, .141, 12, p.steel, -.014, .75, .14, .06);
  const lever = new THREE.Group(); lever.position.set(-.62, .38, .2); root.add(lever);
  lineRod(lever, [0, 0, 0], [.63, 0, .37], .022, p.brass);
  cylinder(lever, .047, .065, p.steel, 0, 0, 0);
  const pushrod = new THREE.Group(); pushrod.position.set(-.18, .41, .46); root.add(pushrod);
  lineRod(pushrod, [0, 0, 0], [.015, .17, -.26], .019, p.red);
  const pawl = block(pushrod, .15, .035, .047, p.red, .015, .17, -.255, .006);
  pawl.rotation.z = -.24;
  cylinder(root, .026, .25, p.steel, -.39, .75, .12);
  cylinder(root, .026, .25, p.steel, -.014, .75, .12);

  const spring = new THREE.Group(); spring.position.set(.36, .59, .1); root.add(spring);
  mesh(spring, helix(.052, .28, 7, 'y'), p.steel);
  for (const y of [.43, .75]) block(root, .12, .035, .09, p.brass, .36, y, .1, .004);
  const stop = block(root, .085, .13, .10, p.red, -.14, .89, .14, .009);
  stop.visible = prototype === 1;
  const drums = odometer(root, p, {digits: 3, x: .25, y: 1.015, z: .17, scale: .85});
  const dialGroup = new THREE.Group(); dialGroup.position.set(0, 1.18, .46); root.add(dialGroup);
  // For the cutaway, raise the external dial to keep the counting drums exposed.
  if (cutaway) dialGroup.position.set(-.50, 1.17, .46);
  const dialRadius = cutaway ? .16 : .31;
  cylinder(dialGroup, dialRadius + .028, .07, p.brass, 0, 0, 0);
  cylinder(dialGroup, dialRadius, .014, p.cream, 0, 0, .045);
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * TAU;
    const tick = block(dialGroup, .009, i % 2 ? .017 : .032, .006, p.dark, Math.sin(a) * dialRadius * .85, Math.cos(a) * dialRadius * .85, .055, .001);
    tick.rotation.z = -a;
  }
  const needle = new THREE.Group(); needle.position.z = .072; dialGroup.add(needle);
  block(needle, .018, dialRadius * .82, .012, p.red, 0, dialRadius * .30, 0, .003);
  cylinder(needle, .026, .02, p.brass, 0, 0, .012);
  if (!cutaway) {
    block(root, 1.36, .73, .06, p.wood, 0, .66, .39);
    label(root, 'RITTY', .66, .12, 0, .77, .428, '#e7c780', '#522d22');
    label(root, 'CASH REGISTER', .88, .085, 0, .62, .428, '#e7c780', '#522d22');
  } else {
    // Edge panes only; no broad transparent foreground hiding the mechanism.
    block(root, .025, .98, .04, p.glass, -.65, .73, .42, .003).castShadow = false;
    block(root, .025, .98, .04, p.glass, .65, .73, .42, .003).castShadow = false;
  }
  let bellKit;
  if (bell) {
    bellKit = makeBell(); bellKit.root.scale.setScalar(.48); bellKit.root.position.set(.58, 1.33, 0); root.add(bellKit.root);
  }
  const smokePuffs = [];
  if (prototype === 2) {
    for (let i = 0; i < 7; i++) {
      const material = new THREE.MeshStandardMaterial({color: '#6b7370', transparent: true, opacity: 0, depthWrite: false, roughness: 1});
      const puff = mesh(root, new THREE.IcosahedronGeometry(.11, 1), material);
      puff.castShadow = false; puff.receiveShadow = false; smokePuffs.push(puff);
    }
  }
  const anchors = {
    key: anchor(keyAssembly, 'key'), ratchet: anchor(ratchet, 'ratchet'),
    dial: anchor(dialGroup, 'dial'), drawer: anchor(drawerGroup, 'drawer', 0, -.015, .34),
    bell: bellKit ? bellKit.anchors.bell : anchor(root, 'bell', .58, 1.26, 0),
  };
  function animate({down = 0, total = 0, drawer = 0, jam = 0, smoke = 0, ring = 0} = {}) {
    const j = clamp(jam), s = clamp(smoke);
    let d = clamp(down);
    if (prototype === 1 && j > 0) d = Math.min(d, .58);
    if (prototype === 2) d = Math.max(d, s * .85);
    const drive = prototype === 1 && j > 0 ? Math.min(clamp(total), .018) : clamp(total);
    keyAssembly.position.y = .36 - .11 * d;
    keyHead.rotation.z = prototype === 2 ? -.11 * s : 0;
    for (let i = 0; i < adjacentKeys.length; i++) {
      adjacentKeys[i].position.y = .36 - (prototype === 2 ? .085 * s * (i % 2 ? 1 : .65) : 0);
      adjacentKeys[i].rotation.z = prototype === 2 ? (i % 2 ? -.06 : .06) * s : 0;
    }
    lever.rotation.z = -.17 * d;
    pushrod.position.y = .41 - .10 * d;
    pushrod.rotation.z = -.10 * d;
    ratchet.rotation.z = -drive * TAU;
    follower.rotation.z = drive * TAU * 20 / 12 + Math.PI / 12;
    needle.rotation.z = -drive * TAU;
    drums.set(drive * 100);
    drawerGroup.position.z = .11 + clamp(drawer) * .58;
    const eject = prototype === 1 ? smooth((j - .42) / .58) : 0;
    spring.position.set(.36 + .34 * eject, .59 + .58 * eject - .30 * eject * eject, .1 + .45 * eject);
    spring.rotation.z = eject * 2.8;
    spring.scale.y = 1 - .32 * d + .5 * eject;
    stop.position.y = .89 - .055 * smooth(j / .35);
    if (bellKit) bellKit.animate({ring});
    for (let i = 0; i < smokePuffs.length; i++) {
      const puff = smokePuffs[i], u = clamp((s - i * .065) / .55);
      puff.visible = s > i * .065 && u < 1;
      puff.position.set(.24 + Math.sin(i * 2.3 + u * 3) * .13 * u, 1.25 + u * .75, .04 + Math.cos(i * 1.7) * .09);
      puff.scale.setScalar(.35 + u * 1.5);
      puff.material.opacity = .32 * Math.sin(u * Math.PI);
    }
  }
  animate(); return {root, animate, anchors};
}
