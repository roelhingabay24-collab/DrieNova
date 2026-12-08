import * as THREE from 'three';

const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);
const sphere = new THREE.SphereGeometry(1, 20, 14);
const sleeveGeometry = new THREE.CylinderGeometry(.91, 1, 1, 12);
const torsoGeometry = new THREE.LatheGeometry([
  [.015, -.065], [.21, -.045], [.282, .014], [.296, .10], [.285, .22],
  [.295, .35], [.327, .45], [.325, .52], [.286, .575], [.18, .607], [.01, .61],
].map(([x, y]) => new THREE.Vector2(x, y)), 26);

function makeHeadGeometry() {
  const geometry = new THREE.SphereGeometry(1, 36, 24);
  const positions = geometry.getAttribute('position');
  const color = [];
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const jaw = 1 - THREE.MathUtils.smoothstep(y, -.68, .05);
    const front = THREE.MathUtils.smoothstep(z, .05, .55);
    positions.setXYZ(index, x * (1 - .072 * jaw), y, z + .111 * jaw * front);
    const dx = (Math.abs(x) - .56) / .19;
    const dy = (y + .31) / .14;
    const warmth = Math.exp(-.5 * (dx * dx + dy * dy)) * front;
    color.push(1, 1 - .31 * warmth, 1 - .23 * warmth);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const headGeometry = makeHeadGeometry();

const palettes = {
  james: { skin: 0xdfaa79, hair: 0x683428, vest: 0x28495c, hem: 0x193341, shirt: 0xf3d7ac, sleeve: 0xe3ccaa, accent: 0x8a2b31, pants: 0x28323b, hat: false, mustache: true },
  clerk: { skin: 0xd49369, hair: 0x3f2926, vest: 0x762c39, hem: 0x481e2d, shirt: 0xffd9b0, sleeve: 0xd1ae95, accent: 0xc88769, pants: 0x40303a, hat: 'flat' },
  john: { skin: 0xbc865f, hair: 0x3d2c22, vest: 0x626347, hem: 0x494831, shirt: 0xd3bb9b, sleeve: 0xc0a385, accent: 0xaa7351, pants: 0x38352b, apron: true, glasses: true },
  buyer: { skin: 0xe4b58b, hair: 0x432a24, vest: 0x31574d, hem: 0x223732, shirt: 0xe7cba0, sleeve: 0x3c6658, accent: 0x84493f, pants: 0x252f32, hat: 'bowler', mustache: true },
  sailor: { skin: 0xc8936d, hair: 0x534035, vest: 0x28495e, hem: 0x203442, shirt: 0xe4cdaa, sleeve: 0x386274, accent: 0xab8044, pants: 0x253241, hat: 'sailor', mustache: true },
  patron: { skin: 0xa86e54, hair: 0x30221c, vest: 0x755039, hem: 0x493229, shirt: 0xd2b69e, sleeve: 0x9a7558, accent: 0x7e533e, pants: 0x392f37, hat: 'flat' },
};

const moods = {
  neutral: { brows: .03, mouth: 'smile', smile: .65 },
  smile: { brows: .07, mouth: 'smile', smile: 1 },
  stern: { brows: .32, mouth: 'frown', eye: .80 },
  shock: { brows: .10, raise: .067, mouth: 'open', eye: 1.24 },
  worry: { brows: -.23, raise: .027, mouth: 'frown', eye: 1.12 },
  effort: { brows: .38, mouth: 'effort', eye: .64 },
  tired: { brows: -.10, mouth: 'frown', eye: .44 },
  sneaky: { brows: .14, mouth: 'smile', smile: .76, eye: .64 },
};

const aliases = {
  happy: 'smile', calm: 'neutral', proud: 'smile', idea: 'shock', eureka: 'shock', surprised: 'shock',
  angry: 'stern', sad: 'worry', nervous: 'worry', slump: 'tired', skeptical: 'stern', working: 'effort',
};

function material(color, roughness = .68, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const iris = material(0x392922, .40);
const pupil = material(0x171519);
const eyeWhite = material(0xffe9cc, .45);
const spark = new THREE.MeshBasicMaterial({ color: 0xfff5de });
const buttons = material(0xce974b, .36, .40);
const shoeLeather = material(0x2a2426, .58);
const shoeSole = material(0x513629, .82);
const mouthDark = material(0x532a25, .71);
const tooth = material(0xffdfad, .6);

function object(parent, geometry, surface, x, y, z, shadow = true) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function oval(parent, surface, x, y, z, width, height, depth, shadow = true) {
  const mesh = object(parent, sphere, surface, x, y, z, shadow);
  mesh.scale.set(width, height, depth);
  return mesh;
}

function patch(parent, surface, vertices, x, y, z, depth = .012) {
  const outline = new THREE.Shape();
  outline.moveTo(...vertices[0]);
  vertices.slice(1).forEach(vertex => outline.lineTo(...vertex));
  outline.closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth, bevelEnabled: true, bevelThickness: .005, bevelSize: .004, bevelSegments: 2, steps: 1,
  });
  return object(parent, geometry, surface, x, y, z, false);
}

function curve(parent, surface, points, radius, segments = 12) {
  const path = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return object(parent, new THREE.TubeGeometry(path, segments, radius, 6, false), surface, 0, 0, 0, false);
}

function limb(parent, surface) {
  return object(parent, sleeveGeometry, surface, 0, 0, 0);
}

function positionSegment(mesh, from, to, radius) {
  const dir = to.clone().sub(from);
  const length = dir.length();
  mesh.position.copy(from).lerp(to, .5);
  mesh.scale.set(radius, Math.max(.001, length + .035), radius);
  mesh.quaternion.setFromUnitVectors(up, dir.normalize());
}

function articulatedMidpoint(start, end, bias, upper, lower) {
  const axis = end.clone().sub(start);
  const span = Math.max(.001, axis.length());
  axis.multiplyScalar(1 / span);
  const along = (upper * upper - lower * lower + span * span) / (2 * span);
  const offset = Math.sqrt(Math.max(.0016, upper * upper - along * along));
  const away = bias.clone().addScaledVector(axis, -bias.dot(axis)).normalize();
  return start.clone().addScaledVector(axis, THREE.MathUtils.clamp(along, 0, span)).addScaledVector(away, offset);
}

function makeFace(head, colors) {
  const skin = material(colors.skin, .72);
  const faceSkin = skin.clone();
  faceSkin.vertexColors = true;
  const innerEar = material(new THREE.Color(colors.skin).lerp(new THREE.Color(0x9c5c46), .55));
  const ink = material(colors.hair, .80);
  const skull = object(head, headGeometry, faceSkin, 0, .225, 0);
  skull.scale.set(.287, .302, .250);
  skull.receiveShadow = true;
  for (const side of [-1, 1]) {
    oval(head, skin, side * .265, .170, -.007, .049, .081, .035).rotation.z = -side * .13;
    oval(head, innerEar, side * .282, .167, .018, .022, .043, .012, false);
  }
  oval(head, skin, 0, .174, .248, .060, .046, .069);
  oval(head, skin, .006, .190, .269, .025, .030, .031, false);
  const eyes = [-1, 1].map(side => {
    const eye = new THREE.Group();
    eye.position.set(side * .094, .245, .225);
    eye.rotation.y = side * .105;
    head.add(eye);
    oval(eye, ink, 0, 0, 0, .061, .063, .024, false);
    oval(eye, eyeWhite, 0, .001, .015, .053, .052, .019, false);
    const center = new THREE.Group();
    eye.add(center);
    oval(center, iris, 0, 0, .033, .026, .033, .012, false);
    oval(center, pupil, .002, 0, .040, .013, .020, .009, false);
    oval(center, spark, -.010, .012, .045, .008, .008, .003, false);
    const brow = oval(head, ink, side * .095, .338, .222, .064, .015, .017, false);
    return { eye, center, brow, side };
  });
  if (colors.glasses) {
    const frame = material(0x9a6943, .39, .47);
    const ring = new THREE.TorusGeometry(.073, .007, 8, 26);
    for (const side of [-1, 1]) {
      object(head, ring, frame, side * .095, .239, .268, false).scale.y = 1.03;
      curve(head, frame, [[side * .162, .256, .265], [side * .221, .260, .203], [side * .263, .233, .105]], .006, 7);
    }
    curve(head, frame, [[-.026, .244, .269], [0, .255, .280], [.026, .244, .269]], .006, 8);
  }
  const smile = curve(head, mouthDark, [[-.056, .102, .241], [-.029, .087, .254], [0, .084, .256], [.027, .092, .251], [.053, .108, .238]], .009);
  const frown = curve(head, mouthDark, [[-.045, .087, .246], [-.018, .103, .257], [.016, .107, .258], [.044, .096, .247]], .009);
  const open = oval(head, mouthDark, 0, .093, .251, .042, .047, .008, false);
  const effort = oval(head, mouthDark, 0, .096, .252, .051, .022, .008, false);
  const teeth = oval(head, tooth, 0, .098, .259, .044, .012, .006, false);
  if (colors.mustache) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(.041, .040, .058, .021, .081, .009);
    shape.quadraticCurveTo(.114, -.013, .133, .008);
    shape.bezierCurveTo(.113, -.037, .067, -.032, .036, -.020);
    shape.quadraticCurveTo(.016, -.011, 0, -.006);
    const mustache = new THREE.ExtrudeGeometry(shape, { depth: .012, bevelThickness: .006, bevelSize: .005, bevelSegments: 3, steps: 1 });
    for (const side of [-1, 1]) {
      const curl = object(head, mustache, ink, side * .006, .137, .253, false);
      curl.scale.x = side;
      curl.rotation.y = side * .28;
    }
  }
  const hairBack = oval(head, ink, 0, .299, -.128, .263, .238, .133);
  hairBack.rotation.x = -.20;
  for (const side of [-1, 1]) {
    oval(head, ink, side * .237, .303, .024, .050, .148, .122).rotation.z = side * .22;
    oval(head, ink, side * .232, .197, .117, .036, .067, .027).rotation.z = side * .24;
  }
  if (!colors.hat && !colors.mustache) {
    oval(head, ink, -.085, .474, .011, .153, .063, .194).rotation.z = .17;
    oval(head, ink, -.184, .444, .087, .090, .065, .145).rotation.z = .37;
  }
  return function animateFace(t, look, name) {
    const mood = moods[name] ?? moods[aliases[name]] ?? moods.neutral;
    const period = (t + (colors.mustache ? .63 : 1.47)) % 3.51;
    const blink = Math.abs(period - 2.21) < .075 ? .12 + Math.abs(period - 2.21) * 11.7 : 1;
    for (const { eye, center, brow, side } of eyes) {
      eye.scale.y = blink * (mood.eye ?? 1);
      center.position.x = THREE.MathUtils.clamp(look, -1, 1) * .022;
      brow.position.y = .338 + (mood.raise ?? 0);
      brow.rotation.z = side * mood.brows;
    }
    smile.visible = mood.mouth === 'smile';
    smile.scale.x = mood.smile ?? 1;
    frown.visible = mood.mouth === 'frown';
    open.visible = mood.mouth === 'open';
    effort.visible = teeth.visible = mood.mouth === 'effort';
  };
}

function makeHat(head, style, accent) {
  if (!style) return;
  const felt = material(style === 'bowler' ? 0x302b32 : style === 'sailor' ? 0x254253 : 0x52403e, .90);
  const ribbon = material(accent, .64);
  if (style === 'bowler') {
    oval(head, felt, 0, .465, -.014, .361, .033, .293).rotation.z = -.048;
    oval(head, felt, 0, .548, -.029, .254, .150, .219);
    oval(head, ribbon, 0, .492, -.024, .261, .037, .224);
  } else {
    const crown = oval(head, felt, -.007, .463, -.016, .294, .117, .257);
    crown.rotation.z = -.065;
    const bill = oval(head, felt, .014, .403, .185, .277, .036, .175);
    bill.rotation.x = -.19;
    bill.rotation.z = -.056;
    if (style === 'sailor') {
      oval(head, ribbon, .0, .435, .198, .065, .025, .030);
      oval(head, buttons, .0, .438, .223, .021, .024, .011, false);
    } else curve(head, ribbon, [[-.187, .493, .125], [-.092, .540, .196], [.003, .553, .204], [.132, .515, .175]], .006, 12);
  }
}

function makeWardrobe(body, colors) {
  const clothes = material(colors.vest, .83);
  const seam = material(colors.hem, .82);
  const top = material(colors.shirt, .85);
  const trim = material(colors.accent, .79);
  const vest = object(body, torsoGeometry, clothes, 0, 0, 0);
  vest.scale.z = .70;
  vest.receiveShadow = true;
  oval(body, clothes, -.210, .439, -.006, .129, .121, .155);
  oval(body, clothes, .210, .439, -.006, .129, .121, .155);
  oval(body, top, 0, .563, .025, .137, .079, .127);
  patch(body, top, [[-.158, .539], [.140, .539], [.015, .288]], 0, 0, .225);
  patch(body, top, [[-.157, .539], [-.104, .557], [-.019, .455], [-.116, .439]], 0, 0, .232);
  patch(body, top, [[.148, .539], [.097, .555], [.011, .457], [.100, .437]], 0, 0, .232);
  curve(body, seam, [[.013, .296, .213], [.017, .209, .219], [.016, .079, .221], [.01, -.015, .199]], .009);
  curve(body, seam, [[-.240, .039, .126], [-.140, .020, .197], [0, .017, .223], [.145, .021, .193], [.239, .039, .123]], .008);
  if (colors.apron) {
    const apron = material(0x927145, .92);
    patch(body, apron, [[-.104, .296], [.104, .296], [.226, .015], [.203, -.046], [-.203, -.046], [-.226, .015]], 0, 0, .218);
    oval(body, apron, -.102, .368, .216, .017, .117, .010, false).rotation.z = .19;
    oval(body, apron, .102, .368, .216, .017, .117, .010, false).rotation.z = -.19;
  } else {
    patch(body, trim, [[-.104, .496], [-.013, .469], [.107, .494], [.101, .419], [.001, .447], [-.104, .426]], 0, 0, .252);
    oval(body, trim, 0, .457, .272, .032, .031, .018, false);
    for (const y of [.113, .172, .232, .291]) oval(body, buttons, .040, y, .220, .018, .019, .010, false);
  }
  for (const side of [-1, 1]) {
    const x = side * .189;
    patch(body, seam, [[-.069, .023], [.066, .023], [.057, -.047], [-.055, -.047]], x, .185, .175);
    const lip = oval(body, clothes, x, .209, .203, .081, .012, .017, false);
    lip.rotation.y = side * .30;
  }
}

function makeArm(parent, colors, side, skin) {
  const fabric = material(colors.sleeve, .87);
  const cuff = material(colors.shirt, .78);
  const upper = limb(parent, fabric);
  const lower = limb(parent, fabric);
  const elbowJoint = oval(parent, fabric, 0, 0, 0, .057, .057, .058, false);
  const wrist = limb(parent, cuff);
  wrist.castShadow = false;
  const palm = new THREE.Group();
  parent.add(palm);
  oval(palm, skin, 0, 0, 0, .067, .080, .048);
  const knuckles = oval(palm, skin, .005 * side, -.030, .017, .059, .046, .038, false);
  const thumb = oval(palm, skin, -.049 * side, .000, .023, .029, .053, .025, false);
  const crease = material(new THREE.Color(colors.skin).lerp(new THREE.Color(0x754633), .45), .86);
  for (const x of [-.025, 0, .025]) oval(palm, crease, x, -.052, .041, .0026, .013, .002, false);
  function animate(shoulder, target, grip) {
    const elbow = articulatedMidpoint(shoulder, target, new THREE.Vector3(side * .64, -.55, -.21), .315, .305);
    positionSegment(upper, shoulder, elbow, .067);
    const cuffTop = elbow.clone().lerp(target, .86);
    positionSegment(lower, elbow, cuffTop, .057);
    positionSegment(wrist, cuffTop, target, .057);
    elbowJoint.position.copy(elbow);
    palm.position.copy(target);
    palm.rotation.set(.16 + grip * .5, -side * grip * .36, side * (.2 + grip * .22));
    knuckles.position.z = .017 + grip * .013;
    thumb.rotation.z = side * (.40 + grip * .65);
    thumb.position.y = .01 - grip * .024;
  }
  return { palm, animate };
}

function makeLeg(parent, side, pants) {
  const upper = limb(parent, pants);
  const lower = limb(parent, pants);
  const kneeJoint = oval(parent, pants, 0, 0, 0, .100, .100, .096, false);
  const shoe = new THREE.Group();
  shoe.name = side < 0 ? 'left-foot' : 'right-foot';
  parent.add(shoe);
  oval(shoe, shoeSole, 0, .023, .062, .111, .021, .176);
  oval(shoe, shoeLeather, 0, .066, .069, .107, .063, .165);
  oval(shoe, shoeLeather, 0, .116, -.007, .090, .071, .098);
  oval(shoe, buttons, 0, .117, .082, .028, .010, .027, false);
  function animate(shift, stride, lift, target) {
    const foot = target ? new THREE.Vector3(...target) : new THREE.Vector3(side * .175, lift, stride);
    shoe.position.copy(foot);
    shoe.rotation.set(Math.max(0, foot.y) * -1.2, side * .06, 0);
    const ankle = new THREE.Vector3(0, .156, -.018).applyQuaternion(shoe.quaternion).add(foot);
    const hip = new THREE.Vector3(side * .14 + shift, .829, -.026);
    const knee = articulatedMidpoint(hip, ankle, new THREE.Vector3(side * .095, 0, .9), .346, .346);
    positionSegment(upper, hip, knee, .104);
    positionSegment(lower, knee, ankle, .087);
    kneeJoint.position.copy(knee);
  }
  return { animate };
}

export function makeActor(kind) {
  const colors = palettes[kind] ?? palettes.patron;
  const root = new THREE.Group();
  root.name = 'ritty-actor-' + kind;
  const body = new THREE.Group();
  const head = new THREE.Group();
  body.add(head);
  root.add(body);
  makeWardrobe(body, colors);
  const skin = material(colors.skin, .72);
  oval(body, skin, 0, .596, .009, .104, .120, .096);
  const animateFace = makeFace(head, colors);
  makeHat(head, colors.hat, colors.accent);
  const pants = material(colors.pants, .83);
  oval(root, pants, 0, .823, -.015, .235, .128, .157);
  const sides = { left: -1, right: 1 };
  const arms = { left: makeArm(root, colors, -1, skin), right: makeArm(root, colors, 1, skin) };
  const legs = [makeLeg(root, -1, pants), makeLeg(root, 1, pants)];

  function pose({
    t = 0, x = 0, y = 0, z = 0, yaw = 0, size = 1, look = 0, nod = 0, lean = 0,
    walk = 0, face = 'neutral', left, right, grip = 0, feet,
  } = {}) {
    root.position.set(x, y, z);
    root.rotation.set(0, yaw, 0);
    root.scale.setScalar(size);

    const gait = THREE.MathUtils.clamp(walk, 0, 1);
    const stride = Math.sin(t * TAU * 1.30) * gait;
    const swing = Math.cos(t * TAU * 1.30) * gait;
    const shift = .021 * swing;
    const breath = .003 * Math.sin(t * 3.8);
    body.position.set(shift, .851 + breath + Math.abs(stride) * .025, 0);
    body.rotation.set(lean * .36 + swing * .045, 0, -lean + swing * .048);
    head.position.set(0, .653, .019);
    head.rotation.set(nod + breath * 2, THREE.MathUtils.clamp(look, -1, 1) * .34, lean * .22);
    animateFace(t, look, face);
    legs[0].animate(shift, stride * .225, Math.max(0, swing) * .107, feet?.left);
    legs[1].animate(shift, -stride * .225, Math.max(0, -swing) * .107, feet?.right);

    const targets = { left, right };
    for (const side of Object.keys(sides)) {
      const sign = sides[side];
      const shoulder = new THREE.Vector3(sign * .299, .482, -.019).applyQuaternion(body.quaternion).add(body.position);
      const resting = new THREE.Vector3(sign * .364, -.037, .090 - sign * stride * .197).applyQuaternion(body.quaternion).add(body.position);
      const target = targets[side] ? new THREE.Vector3(...targets[side]) : resting;
      arms[side].animate(shoulder, target, grip);
    }
    root.updateMatrixWorld(true);
  }

  function hand(side) {
    return arms[side].palm.getWorldPosition(new THREE.Vector3());
  }

  function pocket(side) {
    return body.localToWorld(new THREE.Vector3(sides[side] * .189, .215, .224));
  }

  pose();
  return { root, pose, hand, pocket };
}
