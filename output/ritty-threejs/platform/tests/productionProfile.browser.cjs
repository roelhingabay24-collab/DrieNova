const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { createRequire, Module } = require('node:module');

const stage = path.resolve(__dirname, '..');
const source = path.resolve(process.env.LEOR_SOURCE || stage);
const requireLeor = createRequire(path.join(source, 'package.json'));
const esbuild = requireLeor('esbuild');
const { chromium } = requireLeor('playwright-core');
const outputs = path.join(stage, 'verification', 'production-profile');
const baseline = process.argv.includes('--baseline');
const chromePath = process.env.LEOR_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const nodePaths = [path.join(source, 'node_modules')];
const sourceSiblings = {
  name: 'source-siblings',
  setup(build) {
    build.onResolve({ filter: /^\.\// }, args => {
      if (!args.resolveDir.startsWith(stage)) return;
      const filename = args.path.replace(/\.js$/, '.ts');
      if (fs.existsSync(path.resolve(args.resolveDir, filename))) return;
      const sibling = path.resolve(source, path.relative(stage, args.resolveDir), filename);
      if (fs.existsSync(sibling)) return { path: sibling };
    });
  },
};

async function bundle(contents, platform) {
  const result = await esbuild.build({
    stdin: { resolveDir: stage, contents },
    platform, bundle: true, write: false, nodePaths, plugins: [sourceSiblings],
  });
  return result.outputFiles[0].text;
}

async function main() {
  fs.mkdirSync(outputs, { recursive: true });
  const fixture = new Module('leor-production-profile-fixture', module);
  fixture._compile(await bundle("export { generateProductionPlan } from './server/engine/scriptGenerator.ts'; export { SceneSpecSchema } from './shared/sceneContract.ts';", 'node'), __filename);
  const { generateProductionPlan, SceneSpecSchema } = fixture.exports;
  const options = {
    topic: 'Why Circular Roller Coaster Loops Were Deadly',
    brief: 'Show why a clothoid spreads the acceleration across the entry.',
    targetDurationSec: 40,
  };
  const plan = generateProductionPlan(options);
  const scene = plan.scenes.find(item => item.storyBeat === 'mechanism' && item.visualStyle === 'technical_cutaway');
  assert.ok(scene, 'The normal non-Ritty generator must produce a mechanical cutaway');
  const legacyScene = { ...scene };
  delete legacyScene.productionProfile;
  const prefix = baseline ? 'baseline' : 'profile';
  if (!baseline) {
    assert.equal(SceneSpecSchema.parse(scene).productionProfile, 'cinematic-v1');
    assert.equal(SceneSpecSchema.parse(legacyScene).productionProfile, undefined);
    assert.equal(SceneSpecSchema.safeParse({ ...scene, productionProfile: 'unknown' }).success, false);
    assert.ok(generateProductionPlan({ ...options, renderBackend: 'native-python-cpu' }).scenes.every(item => item.productionProfile === undefined));
  }

  const playerBundle = await bundle("import { LeorScenePlayer } from './renderer-page/scenePlayer.ts'; window.LeorScenePlayer = LeorScenePlayer;", 'browser');
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.setContent('<main id="stage" style="width:390px;height:694px"></main>');
    await page.addScriptTag({ content: playerBundle });
    const checks = await page.evaluate(({ scene, legacyScene, baseline }) => {
      const stage = document.querySelector('#stage');
      const samples = [0.48, 0.92, 0.999];
      const capture = (input, mode) => {
        const player = new window.LeorScenePlayer(stage, 390, 694, mode);
        try {
          player.loadScene(input);
          const frames = samples.map(progress => {
            player.renderAtTime(input.durationSec * progress);
            return {
              progress,
              camera: player.camera?.position.toArray() ?? null,
              image: player.getCanvas().toDataURL('image/png'),
            };
          });
          return { backend: player.getActiveBackend(), frames };
        } finally {
          player.dispose();
        }
      };
      return {
        legacy: capture(legacyScene, 'three-swiftshader-cpu'),
        ...(baseline ? {} : {
          profile: capture(scene, 'three-swiftshader-cpu'),
          fallback: capture(scene, 'canvas2d-cpu'),
          fallbackLegacy: capture(legacyScene, 'canvas2d-cpu'),
        }),
      };
    }, { scene, legacyScene, baseline });
    assert.equal(checks.legacy.backend, 'three-swiftshader-cpu');
    assert.notDeepEqual(checks.legacy.frames[1].camera, checks.legacy.frames[2].camera);
    if (!baseline) {
      assert.equal(checks.profile.backend, 'three-swiftshader-cpu');
      assert.equal(checks.fallback.backend, 'canvas2d-cpu');
      assert.notDeepEqual(checks.profile.frames[0].camera, checks.legacy.frames[0].camera);
      assert.deepEqual(checks.profile.frames[1].camera, checks.profile.frames[2].camera);
      assert.notEqual(checks.fallback.frames[0].image, checks.fallbackLegacy.frames[0].image);
    }
    assert.deepEqual(pageErrors, []);
    for (const [caseName, check] of Object.entries(checks)) {
      for (const frame of check.frames) {
        const file = path.join(outputs, prefix + '-' + caseName + '-' + frame.progress + '.png');
        fs.writeFileSync(file, Buffer.from(frame.image.split(',')[1], 'base64'));
      }
    }
    console.log('PASS ' + prefix + ' on "' + scene.title + '" (390x694): ' + Object.keys(checks).join(', '));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
