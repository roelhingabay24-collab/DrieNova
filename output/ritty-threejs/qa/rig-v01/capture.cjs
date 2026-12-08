const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { writeFile } = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');
const { chromium } = require(process.env.RITTY_PLAYWRIGHT || 'playwright');
const dependencies = createRequire(path.join(process.env.RITTY_AI_AUTOMATION || 'D:/My projects/AI Automation', 'package.json'));
const esbuild = dependencies('esbuild');
const version = process.argv[2] || 'v01';
assert.match(version, /^v\d\d$/);

function stage() {
  const kinds = ['james', 'clerk', 'john', 'buyer', 'sailor', 'patron'];
  const labels = ['James Ritty', 'Clerk', 'John Ritty', 'Buyer', 'Sailor', 'Patron'];
  const moods = ['shock', 'sneaky', 'effort', 'smile', 'stern', 'tired'];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x344956);
  const camera = new THREE.OrthographicCamera();
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.replaceChildren(renderer.domElement);
  document.body.style.margin = 0;
  scene.add(new THREE.HemisphereLight(0xffeddf, 0x718094, 1.7));
  const key = new THREE.DirectionalLight(0xffe3c3, 2.55);
  key.position.set(-3.4, 4.5, 5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6.2, right: 6.2, top: 3.5, bottom: -3.5 });
  key.shadow.normalBias = .014; scene.add(key);
  const rim = new THREE.DirectionalLight(0xb7d9fa, 2.0);
  rim.position.set(4, 3.5, -5); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x5f493e, roughness: .92 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const actors = kinds.map(makeActor);
  actors.forEach(actor => scene.add(actor.root));
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(.085, .085, .023, 28),
    new THREE.MeshStandardMaterial({ color: 0xffc665, metalness: .45, roughness: .35 }));
  coin.rotation.x = Math.PI / 2; coin.castShadow = true; scene.add(coin);

  function fit(width, height, halfWidth, lookHeight) {
    const halfHeight = halfWidth * height / width;
    Object.assign(camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight, near: .1, far: 35 });
    camera.position.set(0, lookHeight + .31, 8.8); camera.lookAt(0, lookHeight, 0);
    camera.updateProjectionMatrix();
    if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height);
  }
  function toData(canvas, mime) { return canvas.toDataURL(mime, .93).split(',')[1]; }

  window.rigViews = function rigViews() {
    const banks = [['Front', 0], ['Left three-quarter', .70], ['Right three-quarter', -.70], ['Rear', Math.PI], ['Expression close-up', .12]];
    const width = 1188, height = 268, row = height + 27;
    const sheet = document.createElement('canvas');
    sheet.width = width; sheet.height = row * banks.length;
    const ctx = sheet.getContext('2d');
    coin.visible = false;
    for (const [index, [label, yaw]] of banks.entries()) {
      const close = index === 4;
      fit(width, height, close ? 2.14 : 5.60, close ? 1.87 : 1.23);
      for (const [j, actor] of actors.entries()) {
        actor.pose({ x: (j - 2.5) * (close ? .706 : 1.80), yaw, t: .42, face: close ? moods[j] : 'neutral', look: close ? .30 : 0 });
        actor.root.visible = true;
      }
      renderer.render(scene, camera);
      const y = index * row;
      ctx.fillStyle = '#242c35'; ctx.fillRect(0, y, width, row);
      ctx.fillStyle = '#ffe6c1'; ctx.font = '600 14px Arial'; ctx.fillText(label, 12, y + 18);
      if (index === 0) {
        ctx.textAlign = 'center';
        actors.forEach((actor, j) => {
          const projected = new THREE.Vector3(actor.root.position.x, close ? 1.87 : 1.23, 0).project(camera);
          ctx.fillText(labels[j], (projected.x + 1) * width / 2, y + 18);
        });
        ctx.textAlign = 'left';
      }
      ctx.drawImage(renderer.domElement, 0, y + 27);
    }
    return toData(sheet, 'image/png');
  };

  const ease = x => { const u = THREE.MathUtils.clamp(x, 0, 1); return u * u * (3 - 2 * u); };
  const rest = new THREE.Vector3(-.365, .832, .12);
  const grab = new THREE.Vector3(-.55, 1.23, .38);
  const offset = new THREE.Vector3(0, -.015, .060);
  window.rigMotion = function rigMotion(t, width = 720, height = 440, jpeg = true) {
    fit(width, height, 1.98, 1.15);
    for (const [index, actor] of actors.entries()) actor.root.visible = index === 1;
    const actor = actors[1];
    coin.visible = false;
    if (t < 2.30) {
      actor.pose({ t, yaw: 2 * Math.PI * ease(t / 2.30), look: .2 * Math.sin(t * 2.1) });
    } else if (t < 4.27) {
      const reach = ease((t - 2.32) / .64);
      const tuck = ease((t - 3.15) / .85);
      const opts = { t, yaw: .09, face: 'sneaky', look: -.47, nod: .12, lean: -.14 * reach * (1 - .56 * tuck) };
      actor.pose(opts);
      const target = rest.clone().lerp(grab, reach).lerp(actor.root.worldToLocal(actor.pocket('left')), tuck);
      actor.pose({ ...opts, left: target.toArray(), grip: ease((t - 2.80) / .24) });
      coin.position.copy(actor.root.localToWorld((t < 2.98 ? grab.clone() : target.clone()).add(offset)));
      coin.visible = tuck < .94;
      const handError = actor.hand('left').distanceTo(actor.root.localToWorld(target.clone()));
      if (handError > 1e-7) throw new Error('Rig wrist target drifted during contact');
    } else {
      const travel = THREE.MathUtils.clamp((t - 4.27) / 1.34, 0, 1);
      const walk = ease(travel * 4) * (1 - ease((travel - .83) / .17));
      const options = { t, yaw: .98 * ease(travel * 2), x: .45 * travel, z: .23 * travel, walk, face: 'smile', look: .27 };
      actor.pose(options);
      const feet = {};
      for (const [index, side] of ['left','right'].entries()) {
        const phase = THREE.MathUtils.clamp(travel * 2 - index, 0, 1);
        const stride = ease(phase);
        const lift = Math.sin(Math.PI * phase) * .10;
        const world = new THREE.Vector3((index === 0 ? -.175 : .175) + .45 * stride, lift, .23 * stride);
        feet[side] = actor.root.worldToLocal(world).toArray();
      }
      actor.pose({ ...options, feet });
    }
    renderer.render(scene, camera);
    return jpeg ? toData(renderer.domElement, 'image/jpeg') : null;
  };

  window.rigPhases = function rigPhases() {
    const w = 280, h = 172;
    const sheet = document.createElement('canvas');
    sheet.width = w * 3; sheet.height = (h + 26) * 2;
    const ctx = sheet.getContext('2d'); ctx.fillStyle = '#242c35'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    [2.42, 2.84, 3.0, 3.34, 3.70, 4.07].forEach((t, index) => {
      window.rigMotion(t, w, h, false);
      const x = index % 3 * w, y = Math.floor(index / 3) * (h + 26);
      ctx.drawImage(renderer.domElement, x, y);
      ctx.fillStyle = '#ffe6c1'; ctx.font = '600 14px Arial'; ctx.fillText(t.toFixed(2) + ' s', x + 10, y + h + 17);
    });
    return toData(sheet, 'image/png');
  };
}

const code = "import * as THREE from 'three'; import { makeActor } from '../../characters.mjs'; (" + stage.toString() + ")();";
async function encode(page) {
  const ffmpeg = process.env.RITTY_FFMPEG || 'D:/GoogleFlow/node_modules/ffmpeg-static/ffmpeg.exe';
  const ff = spawn(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
    '-f', 'image2pipe', '-framerate', '24', '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    path.join(__dirname, 'rig-' + version + '-motion.mp4'),
  ], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const done = once(ff, 'close');
  done.catch(() => {});
  try {
    for (let start = 0; start < 135; start += 9) {
      const frames = await page.evaluate(start => Array.from({ length: 9 }, (_, index) => window.rigMotion((start + index) / 24)), start);
      for (const frame of frames) {
        await new Promise((resolve, reject) => ff.stdin.write(Buffer.from(frame, 'base64'), error => error ? reject(error) : resolve()));
      }
    }
    ff.stdin.end();
    const [exit] = await done; assert.equal(exit, 0, 'FFmpeg encode');
  } catch (error) {
    ff.stdin.destroy(); ff.kill(); await done.catch(() => {}); throw error;
  }
}

async function main() {
  const nodePath = path.dirname(dependencies.resolve('three'));
  const bundle = esbuild.buildSync({ stdin: { contents: code, resolveDir: __dirname }, bundle: true, write: false, format: 'iife',
    nodePaths: [path.resolve(nodePath, '../..')] }).outputFiles[0].text;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1188, height: 796 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addScriptTag({ content: bundle });
    await page.waitForFunction(() => typeof window.rigViews === 'function');
    for (const [name, fn] of [['views', 'rigViews'], ['contact-phases', 'rigPhases']]) {
      const png = await page.evaluate(fn => window[fn](), fn);
      await writeFile(path.join(__dirname, 'rig-' + version + '-' + name + '.png'), Buffer.from(png, 'base64'));
    }
    if (process.argv.includes('--motion')) await encode(page);
    assert.deepEqual(errors, [], 'Browser runtime errors');
    console.log('Rig ' + version + ' browser capture passed.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
