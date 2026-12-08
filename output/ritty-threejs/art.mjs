import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRadialContactShadowTexture, createStudioEnvMap, getProceduralPBR } from 'studio-textures';

export const v = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const lerp = (a, b, u) => a + (b - a) * u;
export const smooth = x => (x = clamp(x), x * x * (3 - 2 * x));
export const ramp = (t, start, end) => smooth((t - start) / (end - start));
export const noise = n => {
  const a = Math.sin(n * 182.762 + 14.35) * 43758.5453;
  return a - Math.floor(a);
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitBall = new THREE.SphereGeometry(1, 24, 16);
const unitPlane = new THREE.PlaneGeometry(1, 1);
const roundCache = new Map();
const tubeCache = new Map();
const materials = new Map();
export function standard(color, roughness = .67, metalness = 0) {
  const key = [color, roughness, metalness].join('/');
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  return materials.get(key);
}
export function textured(kind, color, accent, rx = 1, ry = 1, scale = .018, roughness = .78, metalness = 0) {
  const key = [kind, color, accent, rx, ry, scale, roughness, metalness].join('/');
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({
      ...getProceduralPBR(kind, color, accent, rx, ry), bumpScale: scale, roughness, metalness
    }));
  }
  return materials.get(key);
}
export function mount(parent, x = 0, y = 0, z = 0) {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  parent.add(root);
  return root;
}
function part(parent, geometry, material, x, y, z, cast = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
export function box(parent, w, h, d, x, y, z, material, bevel = 0, cast = false) {
  if (!bevel) {
    const item = part(parent, unitBox, material, x, y, z, cast);
    item.scale.set(w, h, d);
    return item;
  }
  const key = [w, h, d, bevel].join('/');
  if (!roundCache.has(key)) roundCache.set(key, new RoundedBoxGeometry(w, h, d, 2, bevel));
  return part(parent, roundCache.get(key), material, x, y, z, cast);
}
export function ball(parent, x, y, z, rx, ry, rz, material, cast = false) {
  const mesh = part(parent, unitBall, material, x, y, z, cast);
  mesh.scale.set(rx, ry, rz);
  return mesh;
}
export function cylinder(parent, r1, r2, length, x, y, z, material, cast = false, segments = 24) {
  const key = [r1, r2, length, segments].join('/');
  if (!tubeCache.has(key)) tubeCache.set(key, new THREE.CylinderGeometry(r1, r2, length, segments));
  return part(parent, tubeCache.get(key), material, x, y, z, cast);
}
export function rod(parent, start, end, radius, material, cast = false) {
  const center = start.clone().lerp(end, .5);
  const delta = end.clone().sub(start);
  const mesh = cylinder(parent, radius, radius, delta.length(), ...center.toArray(), material, cast, 12);
  mesh.quaternion.setFromUnitVectors(v(0, 1, 0), delta.normalize());
  return mesh;
}
export function torus(parent, radius, tube, x, y, z, material, cast = false) {
  const key = ['torus', radius, tube].join('/');
  if (!tubeCache.has(key)) tubeCache.set(key, new THREE.TorusGeometry(radius, tube, 10, 40));
  return part(parent, tubeCache.get(key), material, x, y, z, cast);
}
export function plane(parent, w, h, x, y, z, material) {
  const mesh = part(parent, unitPlane, material, x, y, z);
  mesh.scale.set(w, h, 1);
  return mesh;
}
export function printTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const out = new THREE.CanvasTexture(c);
  out.colorSpace = THREE.SRGBColorSpace;
  out.anisotropy = 4;
  return out;
}
export function plaque(parent, label, w, h, x, y, z, opts = {}) {
  const { foreground = '#f6ce87', background = '#202b2b', small, border = true } = opts;
  const map = printTexture(960, Math.max(96, Math.round(960 * h / w)), (ctx, width, height) => {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, background);
    grad.addColorStop(1, '#161d1e');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, width, height);
    if (border) {
      ctx.strokeStyle = '#af8552'; ctx.lineWidth = 5;
      ctx.strokeRect(12, 12, width - 24, height - 24);
      ctx.strokeStyle = '#dcb57a85'; ctx.lineWidth = 2;
      ctx.strokeRect(23, 22, width - 46, height - 44);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = foreground;
    ctx.font = '700 ' + Math.floor(height * (small ? .36 : .56)) + 'px Georgia';
    ctx.fillText(label, width / 2, height * (small ? .40 : .52), width * .86);
    if (small) {
      ctx.font = '600 ' + Math.floor(height * .18) + 'px Georgia';
      ctx.fillText(small, width / 2, height * .73, width * .83);
    }
  });
  const root = mount(parent, x, y, z);
  box(root, w + .04, h + .04, .042, 0, 0, -.007, standard('#5e3d2c', .52), .018);
  plane(root, w, h, 0, 0, .016, new THREE.MeshStandardMaterial({
    map, roughness: .72, emissive: '#b56e32', emissiveMap: map, emissiveIntensity: .13
  }));
  return root;
}
export function contact(parent, x, y, z, w, d, alpha = .7) {
  const mat = new THREE.MeshBasicMaterial({ map: createRadialContactShadowTexture(), transparent: true, opacity: alpha, depthWrite: false });
  const decal = plane(parent, w, d, x, y + .003, z, mat);
  decal.rotation.x = -Math.PI / 2;
  decal.receiveShadow = false;
  return decal;
}
export function rigLighting(scene, renderer, style) {
  const profiles = {
    saloon: { bg: '#291920', sky: '#b2c3c3', ground: '#60381e', hemi: 1.05, key: '#ffc983', intensity: 3.05, at: [-3.7, 5.4, 3.7], rim: '#8bbccd', fog: 18, env: .47 },
    shop: { bg: '#3b3128', sky: '#d1ded3', ground: '#795336', hemi: 1.13, key: '#ffd9a0', intensity: 2.85, at: [-2.7, 5, 2.6], rim: '#a0c7ce', fog: 17, env: .57 },
    engine: { bg: '#132831', sky: '#acc9cd', ground: '#6c422b', hemi: .93, key: '#ffe0af', intensity: 3.23, at: [-2.2, 3.8, 3.2], rim: '#94d1df', fog: 13, env: .68 },
    street: { bg: '#172b43', sky: '#b6cad5', ground: '#80695e', hemi: 1.66, key: '#ffd6a4', intensity: 2.65, at: [-5.5, 6, 3.9], rim: '#97c5df', fog: 36, env: .56 },
    deck: { bg: '#333a58', sky: '#c6cddc', ground: '#574045', hemi: 1.4, key: '#ffc083', intensity: 2.6, at: [-4.4, 3.8, -3.5], rim: '#adceeb', fog: 40, env: .48 }
  };
  const p = profiles[style];
  scene.background = new THREE.Color(p.bg);
  scene.fog = new THREE.Fog(p.bg, style === 'deck' ? 15 : 8, p.fog);
  scene.environment = createStudioEnvMap(renderer);
  scene.environmentIntensity = p.env;
  scene.add(new THREE.HemisphereLight(p.sky, p.ground, p.hemi));
  const key = new THREE.DirectionalLight(p.key, p.intensity);
  key.position.set(...p.at);
  key.target.position.set(0, 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const area = style === 'street' || style === 'deck' ? 6 : 4.3;
  Object.assign(key.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: .15, far: 18 });
  key.shadow.normalBias = .024;
  key.shadow.bias = -.00022;
  key.shadow.radius = 3;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(p.rim, style === 'engine' ? 1.9 : 1.65);
  rim.position.set(4, 3.6, style === 'deck' ? 4 : -3);
  scene.add(rim);
}
export function practical(parent, x, y, z, s = 1, lightPower = 7) {
  const root = mount(parent, x, y, z);
  root.scale.setScalar(s);
  const metal = standard('#574132', .38, .67);
  const bulb = new THREE.MeshStandardMaterial({ color: '#ffe2ad', emissive: '#ffae50', emissiveIntensity: 2.2, roughness: .46 });
  cylinder(root, .017, .017, .56, 0, .33, 0, metal);
  cylinder(root, .065, .205, .11, 0, .04, 0, standard('#283e3c', .38, .48), false);
  cylinder(root, .207, .207, .018, 0, -.019, 0, standard('#b2814f', .43, .55));
  ball(root, 0, -.034, 0, .075, .046, .075, bulb);
  const light = new THREE.PointLight('#ffa653', lightPower, 4.5, 2);
  light.position.y = -.14;
  root.add(light);
  return root;
}

const coinFace = printTexture(256, 256, (ctx, w, h) => {
  const gradient = ctx.createLinearGradient(41, 22, 229, 207);
  gradient.addColorStop(0, '#ffeb9b'); gradient.addColorStop(.48, '#e7ac42'); gradient.addColorStop(1, '#b06c2b');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#a06530'; ctx.lineWidth = 5;
  for (const radius of [115, 107, 87]) {
    ctx.beginPath(); ctx.arc(128, 128, radius, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#9b5f2d'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 126px Georgia'; ctx.fillText('¢', 128, 129);
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * Math.PI * 2;
    ctx.beginPath(); ctx.arc(128 + 98 * Math.cos(a), 128 + 98 * Math.sin(a), 2.2, 0, Math.PI * 2); ctx.fill();
  }
});
const rimGold = standard('#bd812e', .31, .72);
const faceGold = new THREE.MeshStandardMaterial({ map: coinFace, metalness: .47, roughness: .36 });
export function coin(parent, radius = .13) {
  const root = mount(parent);
  const core = cylinder(root, radius, radius, radius * .19, 0, 0, 0, [rimGold, faceGold, faceGold], true, 36);
  core.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) torus(root, radius * .958, radius * .037, 0, 0, side * radius * .1, rimGold);
  return root;
}
