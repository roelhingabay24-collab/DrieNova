import * as THREE from 'three';
import { ball, box, contact, cylinder, mount, noise, plane, plaque, practical, printTexture, rigLighting, rod, standard, textured, torus, v } from './art.mjs';

const wood = textured('warm_cafe_wood', '#68412e', '#b47b52', 2, 1, .024, .69);
const walnut = textured('warm_cafe_wood', '#392a28', '#795040', 2, 1, .018, .53);
const honey = textured('warm_cafe_wood', '#a46943', '#ca9358', 2, 1, .014, .64);
const floor = textured('warm_cafe_wood', '#644434', '#a17a57', 5, 4, .023, .83);
const brick = textured('stone_brick', '#8e533d', '#69534e', 3, 2, .047, .92);
const mortar = textured('stone_brick', '#554e47', '#8e8171', 4, 4, .044);
const stone = textured('granite_floor_tiles', '#5d5550', '#75675e', 4, 4, .036);
const brass = standard('#aa7542', .39, .67);
const iron = standard('#35464b', .66, .37);
const painted = standard('#2d4645', .59, .17);
const linen = standard('#d7b488', .85);
const frame = standard('#532f27', .65);
const copper = standard('#82563f', .38, .67);

const wallpaper = new THREE.MeshStandardMaterial({
  map: printTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#663132'; ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 1;
    for (let i = 0; i < 1350; i++) {
      const x = noise(i + 312) * w;
      const y = noise(i * 11.3) * h;
      ctx.strokeStyle = i % 2 === 0 ? '#eabe7922' : '#27162b30';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 2 + noise(i) * 13); ctx.stroke();
    }
    function ornament(x, y) {
      ctx.save(); ctx.translate(x, y); ctx.scale(.8, 1);
      ctx.strokeStyle = '#cf946963'; ctx.lineWidth = 2;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(0, 37);
        ctx.bezierCurveTo(39 * s, 20, 44 * s, -8, 24 * s, -17);
        ctx.bezierCurveTo(9 * s, -25, 6 * s, 1, 17 * s, 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(24 * s, 20, 7, 12, .55 * s, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#be8b5a7e';
      ctx.beginPath(); ctx.moveTo(0, -36); ctx.quadraticCurveTo(14, -18, 0, -1);
      ctx.quadraticCurveTo(-14, -18, 0, -36); ctx.fill(); ctx.restore();
    }
    for (let y = 0; y <= h; y += 128) for (let x = -64; x <= w; x += 128) ornament(x + ((y / 128) % 2) * 64, y);
  }), roughness: .94
});
wallpaper.map.wrapS = wallpaper.map.wrapT = THREE.RepeatWrapping;
wallpaper.map.repeat.set(4, 1.6);

function bottle(parent, x, y, z, height, index) {
  const colors = ['#33624e', '#864525', '#40545a', '#42492e', '#846537'];
  const body = standard(colors[index % colors.length], .19, .18);
  const root = mount(parent, x, y, z);
  const radius = height * (index % 3 === 0 ? .28 : .20);
  cylinder(root, radius, radius, height * .56, 0, height * .28, 0, body, false, 16);
  cylinder(root, radius * .36, radius, height * .18, 0, height * .65, 0, body, false, 16);
  cylinder(root, radius * .36, radius * .36, height * .16, 0, height * .82, 0, body, false, 16);
  cylinder(root, radius * .47, radius * .47, height * .05, 0, height * .91, 0, standard('#7d563d'), false, 16);
  if (index % 3 !== 1) cylinder(root, radius * 1.01, radius * 1.01, height * .19, 0, height * .29, 0, linen, false, 16);
  return root;
}
function shelf(parent, x, z, width, count, startY = 1.19, rows = 3) {
  box(parent, width + .13, (rows - 1) * .41 + .51, .14, x, startY + .215 + (rows - 1) * .205, z - .08, walnut, .023);
  for (let row = 0; row < rows; row++) {
    const y = startY + row * .41;
    box(parent, width + .29, .067, .29, x, y, z + .041, honey, .016, true);
    for (let i = 0; i < count; i++) {
      if (noise(i + row * 19 + 120) < .15) continue;
      const u = (i + .5) / count;
      const size = .16 + noise(row * 23 + i * 2) * .16;
      bottle(parent, x + width * (u - .5) + .025 * (noise(i + 11) - .5), y + .04, z + .07, size, i + 2 * row);
    }
  }
}
function barrel(parent, x, y, z, size) {
  const root = mount(parent, x, y, z);
  root.scale.setScalar(size);
  const pts = [[0, 0], [.29, 0], [.335, .16], [.349, .35], [.331, .55], [.287, .68], [0, .68]].map(p => new THREE.Vector2(...p));
  const shell = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), wood);
  shell.castShadow = true; shell.receiveShadow = true; root.add(shell);
  for (const yy of [.10, .55]) {
    const hoop = torus(root, yy < .2 ? .313 : .327, .022, 0, yy, 0, iron);
    hoop.rotation.x = Math.PI / 2;
  }
  cylinder(root, .247, .247, .019, 0, .686, 0, walnut);
  return root;
}
function stool(parent, x, z, color) {
  const root = mount(parent, x, 0, z);
  cylinder(root, .204, .213, .08, 0, .61, 0, walnut, true);
  cylinder(root, .199, .201, .039, 0, .658, 0, standard(color, .68), true);
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) rod(root, v(sign * .113, .60, side * .113), v(sign * .164, .024, side * .164), .029, wood, true);
  }
  torus(root, .16, .016, 0, .24, 0, brass).rotation.x = Math.PI / 2;
  contact(parent, x, 0, z, .62, .62);
}
function window(parent, x, y, z, w, h, evening) {
  const win = mount(parent, x, y, z);
  box(win, w + .15, h + .15, .05, 0, 0, -.02, walnut, .018);
  const map = printTexture(360, 480, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 280, 480);
    grad.addColorStop(0, evening ? '#91bdc6' : '#d6e9e4');
    grad.addColorStop(.5, evening ? '#416c83' : '#9dbcb3');
    grad.addColorStop(1, evening ? '#efba88' : '#66948f');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 360, 480);
    for (let i = 0; i < 12; i++) {
      const bw = 31 + 44 * noise(i + 6), bh = 59 + 115 * noise(i + 10);
      ctx.fillStyle = i % 2 ? '#34495a' : '#4e6269';
      ctx.fillRect(i * 42 - 38, 480 - bh, bw, bh);
    }
    ctx.fillStyle = '#f4f8de32';
    ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(105, 0); ctx.lineTo(350, 344); ctx.lineTo(350, 391); ctx.fill();
  });
  plane(win, w, h, 0, 0, .017, new THREE.MeshBasicMaterial({ map, color: evening ? '#a6c7c9' : '#dce8d9' }));
  for (const x of [-w / 2, 0, w / 2]) box(win, .044, h + .073, .058, x, 0, .034, honey, .008);
  for (const y of [-h / 2, -.035, h / 2]) box(win, w + .09, .048, .06, 0, y, .035, honey, .009);
  return win;
}
function picture(parent, x, y, z, w, h, index) {
  const art = printTexture(160, 200, ctx => {
    ctx.fillStyle = index % 2 ? '#656860' : '#a57d5a'; ctx.fillRect(0, 0, 160, 200);
    for (let layer = 0; layer < 4; layer++) {
      ctx.beginPath(); ctx.moveTo(0, 200); ctx.lineTo(0, 60 + layer * 25);
      for (let j = 0; j <= 8; j++) ctx.lineTo(j * 20, 80 + layer * 28 + noise(j * 19 + layer * 37 + index) * 49);
      ctx.lineTo(160, 200); ctx.fillStyle = ['#b1a184', '#827d5c', '#626348', '#3e5247'][layer]; ctx.fill();
    }
  });
  box(parent, w + .061, h + .061, .035, x, y, z, frame, .009);
  box(parent, w + .023, h + .023, .018, x, y, z + .017, brass, .004);
  plane(parent, w, h, x, y, z + .031, new THREE.MeshStandardMaterial({ map: art, roughness: .88 }));
}
function dust(parent, n, xSize, zSize, height, color = '#d5a770') {
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    positions[i * 3] = (noise(i + 30) - .5) * xSize;
    positions[i * 3 + 1] = .21 + noise(i * 2 + 90) * height;
    positions[i * 3 + 2] = (noise(i * 3 + 71) - .5) * zSize;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const cloud = new THREE.Points(geom, new THREE.PointsMaterial({ color, size: .017, transparent: true, opacity: .30, depthWrite: false }));
  parent.add(cloud); return cloud;
}
function shell(parent, shop = false) {
  box(parent, 15, .18, 15, 0, -.10, -.9, floor, 0, false);
  box(parent, 11, 4.6, .20, 0, 2.25, -3.10, shop ? wood : wallpaper);
  for (const side of [-1, 1]) {
    const wall = box(parent, 9, 4.6, .18, side * 5.5, 2.25, .5, shop ? wood : wallpaper);
    wall.rotation.y = Math.PI / 2;
  }
  box(parent, 10.9, .91, .11, 0, .46, -2.94, walnut);
  box(parent, 10.9, .075, .18, 0, .94, -2.87, honey, .012, true);
  box(parent, 10.9, .24, .29, 0, 3.56, -2.89, walnut, .014, true);
  for (let x = -4.8; x <= 4.8; x += .6) {
    box(parent, .041, .73, .045, x, .51, -2.87, honey);
  }
}
export function makeBar(parent, x = 0, z = .13, width = 5.74, bench = false) {
  const h = bench ? .88 : 1.05;
  const root = mount(parent, x, 0, z);
  const depth = bench ? .83 : .94;
  box(root, width, .095, depth, 0, h - .0475, 0, bench ? honey : wood, .034, true);
  if (bench) {
    for (const x of [-width * .40, width * .40]) {
      for (const z of [-.31, .31]) box(root, .13, h - .08, .135, x, (h - .08) / 2, z, walnut, .011, true);
      box(root, .15, .08, .70, x, .24, 0, wood, .015, true);
    }
    box(root, width * .93, .15, .08, 0, h - .15, .32, honey, .01, true);
  } else {
    box(root, width - .13, h - .12, depth - .145, 0, (h - .08) * .5, 0, walnut, .031, true);
    for (let x = -width * .44; x <= width * .45; x += .59) {
      box(root, .53, .645, .028, x, .48, .404, honey, .027);
      box(root, .46, .574, .014, x, .48, .422, wood, .018);
    }
    box(root, width - .047, .125, .06, 0, .137, .431, wood, .012);
    rod(root, v(-width * .46, .19, .60), v(width * .46, .19, .60), .031, brass, true);
    for (const x of [-width * .42, 0, width * .42]) rod(root, v(x, .19, .409), v(x, .19, .60), .019, brass);
  }
  contact(parent, x, 0, z, width * 1.11, 1.49, .80);
  return { root, h };
}
export function mug(parent, x, y, z, color = '#967052') {
  const root = mount(parent, x, y, z);
  const glaze = standard(color, .26);
  const body = new THREE.Mesh(new THREE.LatheGeometry([
    [0, .014], [.071, .014], [.077, .035], [.092, .18], [.090, .19], [.081, .19], [.075, .164], [.063, .042], [0, .04]
  ].map(p => new THREE.Vector2(...p)), 30), glaze);
  body.castShadow = true; body.receiveShadow = true; root.add(body);
  torus(root, .063, .012, .084, .111, 0, glaze, true).scale.x = .70;
  cylinder(root, .073, .073, .004, 0, .15, 0, standard('#372825', .29));
  return root;
}
export function saloonSet(renderer) {
  const scene = new THREE.Scene();
  rigLighting(scene, renderer, 'saloon'); shell(scene);
  const bar = makeBar(scene);
  for (let x = -2.7; x <= 2.7; x += 1.45) stool(scene, x, 1.05 + noise(x) * .20, '#644238');
  box(scene, 3.54, 1.78, .079, 0, 1.99, -2.86, walnut, .03);
  const mirror = new THREE.MeshStandardMaterial({ color: '#526967', metalness: .52, roughness: .24, emissive: '#1e3333', emissiveIntensity: .27 });
  box(scene, 3.33, 1.58, .036, 0, 1.99, -2.79, mirror, .022);
  shelf(scene, -1.99, -2.71, 1.07, 6, 1.15);
  shelf(scene, 1.99, -2.71, 1.07, 6, 1.15);
  shelf(scene, 0, -2.65, 2.94, 12, 1.16, 1);
  plaque(scene, 'RITTY’S SALOON', 2.39, .37, 0, 2.81, -2.65, { small: 'DAYTON, OHIO' });
  const door = window(scene, 3.34, 1.63, -2.84, .84, 1.40, true);
  box(door, .92, .67, .06, 0, -1.00, .004, walnut, .022);
  ball(door, .33, -.54, .10, .033, .033, .033, brass);
  window(scene, -3.42, 2.03, -2.85, 1.05, 1.48, true);
  picture(scene, -2.63, 2.76, -2.79, .34, .49, 4);
  picture(scene, 2.68, 2.71, -2.79, .30, .40, 8);
  practical(scene, -1.35, 2.74, -.82, 1.19, 9.5);
  practical(scene, 1.58, 2.86, -.86, 1.06, 7.5);
  barrel(scene, -2.95, 0, -2.36, 1.10);
  barrel(scene, 2.76, 0, -2.29, .92);
  for (const x of [-2.21, 1.74, 2.37]) mug(scene, x, bar.h, .23, x > 0 ? '#875642' : '#bc8c55');
  const particles = dust(scene, 64, 7.5, 2.6, 2.8);
  return { scene, bar, particles };
}
export function workshopSet(renderer) {
  const scene = new THREE.Scene();
  rigLighting(scene, renderer, 'shop'); shell(scene, true);
  const bench = makeBar(scene, 0, .16, 4.22, true);
  window(scene, 1.08, 2.18, -2.82, 1.52, 1.74, false);
  picture(scene, -2.72, 2.24, -2.80, .63, .60, 1);
  box(scene, 1.88, 1.21, .065, -1.39, 2.03, -2.80, walnut, .025, true);
  const holder = standard('#91725b', .78);
  for (let i = 0; i < 8; i++) {
    const x = -2.21 + i * .223, y = 2.11 + noise(i + 200) * .38;
    rod(scene, v(x, y - .44, -2.71), v(x + .092, y, -2.71), .018 + (i % 2) * .009, i % 3 ? iron : holder);
    torus(scene, .045, .008, x + .093, y, -2.71, iron);
  }
  practical(scene, -.54, 2.76, -.34, 1.29, 11);
  barrel(scene, 2.64, 0, -2.19, 1.04);
  shelf(scene, 2.6, -2.72, .90, 5, 1.33, 2);
  const particles = dust(scene, 52, 7, 2.4, 2.5);
  for (const x of [-1.68, 1.57]) {
    box(scene, .39, .061, .25, x, bench.h + .03, -.018, wood, .015);
    for (let j = 0; j < 3; j++) ball(scene, x + j * .10 - .10, bench.h + .07, .02 + j * .026, .041, .021, .041, iron);
  }
  return { scene, bench, particles };
}
export function machinerySet(renderer) {
  const scene = new THREE.Scene();
  rigLighting(scene, renderer, 'engine');
  const wall = textured('brushed_steel_truss', '#34464a', '#7d887a', 3, 2, .039, .71, .25);
  box(scene, 10, .16, 10, 0, -.091, -1.22, stone);
  box(scene, 10.4, 4.4, .20, 0, 2.12, -2.19, wall);
  box(scene, 8.7, .19, .34, 0, .17, -2.00, iron, .023);
  for (let x = -4.8; x <= 4.81; x += 1.2) {
    box(scene, .14, 4.3, .18, x, 2.08, -1.98, iron, .019, true);
    for (let y = .54; y <= 3.7; y += .41) ball(scene, x, y, -1.88, .031, .027, .024, brass);
  }
  for (const x of [-1.99, 1.88, 2.44]) {
    rod(scene, v(x, .16, -1.52), v(x, 2.43, -1.52), x === 1.88 ? .114 : .067, copper, true);
    rod(scene, v(x, 2.43, -1.52), v(x * .66, 2.98, -1.52), x === 1.88 ? .114 : .067, copper);
    for (const y of [.50, 1.37, 2.21]) cylinder(scene, .13, .13, .063, x, y, -1.52, iron);
  }
  practical(scene, -.67, 2.81, -.78, 1.1, 9);
  box(scene, 2.48, .62, .87, 0, .31, -.20, wall, .035, true);
  box(scene, 2.53, .09, .91, 0, .657, -.20, iron, .022, true);
  plaque(scene, 'ENGINE ROOM', 1.16, .26, .95, 2.69, -1.88, { small: 'ATLANTIC STEAMER' });
  const particles = dust(scene, 49, 4.9, 1.9, 2.7, '#a4bfb2');
  return { scene, particles, mountY: .703 };
}
export function deckSet(renderer) {
  const scene = new THREE.Scene();
  rigLighting(scene, renderer, 'deck');
  const skyline = printTexture(950, 570, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3d4766'); grad.addColorStop(.45, '#748899');
    grad.addColorStop(.70, '#eab38a'); grad.addColorStop(.83, '#ac8e8e'); grad.addColorStop(1, '#365364');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(654, 342, 15, 654, 342, 124);
    sun.addColorStop(0, '#ffcc8a'); sun.addColorStop(.24, '#ffc488b4'); sun.addColorStop(1, '#f7b08700');
    ctx.fillStyle = sun; ctx.fillRect(500, 210, 312, 242);
    ctx.fillStyle = '#faddb3'; ctx.beginPath(); ctx.arc(654, 342, 27, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 23; i++) {
      ctx.fillStyle = i % 2 ? '#3e4d6b16' : '#f4c8a32e';
      ctx.beginPath(); ctx.ellipse(noise(i) * w, 75 + noise(i * 2 + 5) * 338, 75 + noise(i + 3) * 160, 3 + noise(i + 16) * 7, .014, 0, Math.PI * 2); ctx.fill();
    }
  });
  plane(scene, 90, 51, 0, 12.3, -35, new THREE.MeshBasicMaterial({ map: skyline, fog: false }));
  const waterGeom = new THREE.PlaneGeometry(45, 35, 90, 45);
  const water = new THREE.Mesh(waterGeom, new THREE.MeshStandardMaterial({ color: '#426c76', metalness: .41, roughness: .33, envMapIntensity: .85 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -.55, -12);
  scene.add(water);
  box(scene, 11.9, .17, 6.1, 0, -.093, 1.64, floor);
  for (const x of [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]) {
    rod(scene, v(x, .032, -1.37), v(x, 1.09, -1.37), .036, iron, true);
    ball(scene, x, 1.088, -1.37, .050, .048, .050, brass);
  }
  for (const [y, r] of [[.29, .019], [.69, .018], [1.079, .038]]) rod(scene, v(-6, y, -1.36), v(6, y, -1.36), r, y > 1 ? honey : iron, true);
  for (const x of [-3.39, 3.16]) rod(scene, v(x, .003, .27), v(x + .21, 5, -.71), .095, honey, true);
  rod(scene, v(-3.38, .14, .28), v(-.69, 5.4, -.79), .017, linen);
  rod(scene, v(3.15, .15, .32), v(1.0, 4.8, -.71), .017, linen);
  barrel(scene, 1.98, 0, -.18, 1.06);
  barrel(scene, -2.29, 0, -.32, .82);
  return { scene, waterGeom };
}
function facade(parent, x, y, z, width, factory) {
  const root = mount(parent, x, y, z);
  const hh = factory ? 3.56 : 2.99;
  box(root, width, hh, 1.50, 0, hh / 2, -.72, brick, .026, true);
  box(root, width + .22, .18, 1.62, 0, hh + .03, -.72, honey, .028, true);
  box(root, width + .11, .065, 1.58, 0, hh + .163, -.72, frame, .022, true);
  const yy = factory ? 2.47 : 2.23;
  for (const x of [-.34, 0, .34]) window(root, x * width, yy, .045, width * .18, factory ? .87 : .72, true);
  for (const x of [-.34, .34]) {
    window(root, x * width, .865, .041, width * .19, 1.11, false);
    box(root, width * .235, .072, .17, x * width, .252, .081, stone, .019);
  }
  box(root, width * .183, 1.47, .061, 0, .752, .052, walnut, .023);
  const entry = window(root, 0, .982, .071, width * .133, .74, true);
  ball(entry, width * .065, -.26, .08, .034, .034, .034, brass);
  box(root, width * .24, .105, .39, 0, .061, .14, stone, .023, true);
  plaque(root, factory ? 'NATIONAL CASH REGISTER CO.' : 'RITTY’S SALOON',
    width * .92, factory ? .49 : .39, 0, hh + .24, .10,
    { small: factory ? 'DAYTON WORKS' : 'JAMES RITTY, PROPRIETOR' });
  if (factory) {
    for (const x of [1.47, 2.03]) {
      box(root, .28, 2.17, .27, x, hh + .94, -1.06, brick, .012, true);
      box(root, .34, .083, .34, x, hh + 2.03, -1.06, frame, .017);
    }
  } else {
    for (const x of [-.52, .52]) practical(root, x, 1.45, .25, .48, 4);
  }
  return root;
}
export function streetSet(renderer, factory = false) {
  const scene = new THREE.Scene();
  rigLighting(scene, renderer, 'street');
  box(scene, 40, .24, 40, 0, -.13, -6.4, mortar);
  box(scene, 17, .11, 2.8, 0, -.002, -.42, stone, .018, true);
  const width = factory ? 6.3 : 4.17;
  facade(scene, 0, .05, -1.02, width, factory);
  for (let i = -4; i <= 4; i++) {
    if (i === 0) continue;
    const ww = 2.78 + noise(i + 41) * .64;
    const height = 2.6 + noise(i + 84) * 2.1;
    const x = i * 3.59 + Math.sign(i) * (factory ? 1.95 : .63);
    box(scene, ww, height, 2.78, x, height / 2, -2.7 - noise(i + 57) * 3.9, i % 2 ? brick : mortar, .034, true);
    box(scene, ww + .14, .19, 2.88, x, height, -2.7 - noise(i + 57) * 3.9, walnut, .018);
  }
  barrel(scene, -2.00, .04, -.52, .85);
  for (const x of [-2.9, 2.82]) {
    cylinder(scene, .033, .054, 1.39, x, .71, .89, iron);
    cylinder(scene, .073, .099, .13, x, 1.43, .89, brass);
    ball(scene, x, 1.50, .89, .067, .079, .067, standard('#edb86f', .29));
  }
  return { scene };
}
