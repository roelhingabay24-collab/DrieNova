/* Versioned browser evidence and deterministic exports. No platform writes. */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {spawn, spawnSync} = require('node:child_process');
const {once} = require('node:events');
const {createHash} = require('node:crypto');

const root = __dirname;
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const project = path.resolve(process.env.RITTY_PROJECT || path.join(root, '..', '..', '..', 'AI Automation'));
const version = option('--version') || 'v01';
if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(version)) throw new Error('Use a simple version label such as v01.');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destination = path.join(root, 'qa', version, 'run-' + stamp);
const fps = 30;
const segments = {coin:[11.4,13.7], ship:[18.3,21.6], carry:[23.6,26.6], prototypes:[31.8,34.3], register:[34.3,39.1], bell:[52.8,55.5]};
const segmentNames = option('--segments') ? option('--segments').split(',') : Object.keys(segments);
if(segmentNames.some(name=>!segments[name]))throw new Error('Unknown --segments entry; choose coin,ship,carry,prototypes,register,bell.');
const intervals = segmentNames.map(name=>segments[name]);
const report = {version, created: new Date().toISOString(), project, checks: [], images: [], clips: [], browserErrors: [], reviewFlags: [], limitations: ['Human inspection of screenshots and continuous motion is a separate approval gate.', 'Landmark bounds test anchor centers, not complete object silhouettes.']};

function load(name) {
  try { return require(require.resolve(name, {paths: [project, root]})); }
  catch { throw new Error(`Missing ${name}; set RITTY_PROJECT to the installed AI Automation workspace.`); }
}

function firstFile(candidates) { return candidates.find(file => file && fs.existsSync(file)); }

function findFFmpeg() {
  if (process.env.RITTY_FFMPEG) return process.env.RITTY_FFMPEG;
  const local = firstFile(['D:\\GoogleFlow\\node_modules\\ffmpeg-static\\ffmpeg.exe', 'D:\\My projects\\Mobcomp\\.tools\\ffmpeg\\ffmpeg-9.0.2-essentials_build\\bin\\ffmpeg.exe', path.join(project, 'tools', 'ffmpeg', 'bin', 'ffmpeg.exe'), path.join(project, 'tools', 'ffmpeg.exe'), 'C:\\ffmpeg\\bin\\ffmpeg.exe']);
  if (local) return local;
  const lookup = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', ['ffmpeg'], {encoding: 'utf8', windowsHide: true});
  if (lookup.status === 0) return lookup.stdout.trim().split(/\r?\n/)[0];
  const winget = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(winget)) {
    for (const pkg of fs.readdirSync(winget).filter(n => /ffmpeg/i.test(n))) {
      const dir = path.join(winget, pkg);
      for (const child of fs.readdirSync(dir)) {
        const file = path.join(dir, child, 'bin', 'ffmpeg.exe'); if (fs.existsSync(file)) return file;
      }
    }
  }
  throw new Error('FFmpeg not found. Set RITTY_FFMPEG to its executable path.');
}

function findReference() {
  const ref = firstFile([process.env.RITTY_REFERENCE, path.join(process.env.USERPROFILE || '', 'Downloads', 'Ritty_Incorruptible_Cashier_v3.mp4'), path.join(project, 'Ritty V3.mp4'), path.join(project, 'Ritty-V3.mp4'), path.join(root, '..', 'ritty-short', 'Ritty-Incorruptible-Cashier.mp4')]);
  if (!ref) throw new Error('Set RITTY_REFERENCE to the supplied V3 narration video.');
  return ref;
}

function probeMedia(file, ffmpeg) {
  const probe = firstFile([process.env.RITTY_FFPROBE, path.join(path.dirname(ffmpeg),'ffprobe.exe'), 'D:\\My projects\\Mobcomp\\.tools\\ffmpeg\\ffmpeg-9.0.2-essentials_build\\bin\\ffprobe.exe']);
  if (!probe) return null;
  const result = spawnSync(probe,['-v','error','-show_streams','-show_format','-of','json',file],{encoding:'utf8',windowsHide:true,maxBuffer:2*1024*1024});
  if (result.status !== 0) throw new Error(`ffprobe failed: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

function check(name, condition, detail) {
  report.checks.push({name, result: condition ? 'passed' : 'failed', detail});
  if (!condition) throw new Error(`${name}: ${detail}`);
}

function normalizedShots(meta) {
  const raw = Array.isArray(meta) ? meta : meta.shots || meta.timeline || [];
  return raw.map((s, i) => Array.isArray(s) ? {start:s[0], end:s[1], name:s[2] || `shot-${i}`} : {start:s.start ?? s.from, end:s.end ?? s.to, name:s.name || s.id || `shot-${i}`});
}

async function frame(page, time, {width = 390, height = 694, angle = 0, captions = true, png = true} = {}) {
  return page.evaluate(async state => {
    const {time, width, height, angle, captions, png} = state;
    await window.ritty.resize(width, height);
    const diagnostics = await window.ritty.renderAt(time, {angle, captions});
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    let metrics = null;
    if (ctx) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let sum = 0, sq = 0, count = 0, hash = 2166136261;
      const step = Math.max(4, Math.floor(pixels.length / 4096 / 4) * 4);
      for (let i = 0; i < pixels.length; i += step) {
        const luma = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
        sum += luma; sq += luma * luma; count++;
        hash = Math.imul(hash ^ pixels[i], 16777619); hash = Math.imul(hash ^ pixels[i + 1], 16777619); hash = Math.imul(hash ^ pixels[i + 2], 16777619);
      }
      metrics = {mean: sum / count, variance: sq / count - (sum / count) ** 2, hash: hash >>> 0};
    }
    const finite = !diagnostics?.landmarks || Object.values(diagnostics.landmarks).every(point=>point.every(Number.isFinite));
    return {image: canvas.toDataURL(png ? 'image/png' : 'image/jpeg', .95).split(',')[1], width:canvas.width, height:canvas.height, overflow:document.documentElement.scrollWidth > window.innerWidth, metrics, diagnostics, finite};
  }, {time, width, height, angle, captions, png});
}

async function saveStill(page, time, variant, width, height, angle, captions) {
  const rendered = await frame(page, time, {width,height,angle,captions});
  const name = `${time.toFixed(3).replace('.', 'p')}-${variant}.png`;
  check(name + ': size', rendered.width === width && rendered.height === height, `${rendered.width}x${rendered.height}`);
  check(name + ': viewport', !rendered.overflow, 'No horizontal overflow');
  check(name + ': projected landmarks', rendered.finite, JSON.stringify(rendered.diagnostics || {}));
  if (rendered.metrics) check(name + ': nonblank', Number.isFinite(rendered.metrics.variance) && rendered.metrics.variance > 3, JSON.stringify(rendered.metrics));
  else report.limitations.push('Pixel blank-frame check unavailable for a WebGL output canvas.');
  const safeFrame = Object.fromEntries(Object.entries(rendered.diagnostics?.landmarks || {}).map(([key,[x,y,z]])=>[key,x>=.035&&x<=.965&&y>=.035&&y<=.965&&z>=-1&&z<=1]));
  for(const [key,safe] of Object.entries(safeFrame))if(!safe)report.reviewFlags.push({name,time,landmark:key,issue:'Anchor center outside 3.5% safe frame; inspect silhouette and intended camera composition.'});
  await fsp.writeFile(path.join(destination, name), Buffer.from(rendered.image, 'base64'));
  report.images.push({name, time, variant, width, height, angle, captions, metrics:rendered.metrics, diagnostics:rendered.diagnostics, safeFrame});
  return {name, data:rendered.image, time, variant};
}

async function contactSheets(page, images) {
  for (let offset = 0; offset < images.length; offset += 18) {
    const batch = images.slice(offset, offset + 18);
    const png = await page.evaluate(async items => {
      const w = 180, h = 320, footer = 28, cols = 6;
      const canvas = document.createElement('canvas'); canvas.width = cols * w; canvas.height = Math.ceil(items.length / cols) * (h + footer);
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#202329'; ctx.fillRect(0,0,canvas.width,canvas.height);
      for (const [i,item] of items.entries()) {
        const img = new Image(); img.src = 'data:image/png;base64,' + item.data; await img.decode();
        const x = i % cols * w, y = Math.floor(i / cols) * (h + footer);
        ctx.drawImage(img,x,y,w,h); ctx.fillStyle = '#f6e5c8'; ctx.font = '12px sans-serif'; ctx.fillText(`${item.time.toFixed(2)}s / ${item.variant}`,x+5,y+h+18);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, batch);
    await fsp.writeFile(path.join(destination, `contact-${String(offset / 18 + 1).padStart(2,'0')}.png`), Buffer.from(png,'base64'));
  }
}

async function stills(page, shots) {
  const selected = option('--time');
  const times = selected ? selected.split(',').map(Number) : [...shots.map(s => (s.start+s.end)/2), 11.55,12.25,12.8,13.5,24.62,24.9,25.18,25.7,31.95,32.4,32.95,35.74,35.92,36.18,37.5,38.5,53.1,53.3];
  check('Finite still timestamps', times.length > 0 && times.every(t=>Number.isFinite(t)&&t>=0&&t<63.2667), JSON.stringify(times));
  const images = [];
  for (const time of [...new Set(times)].sort((a,b)=>a-b)) {
    await page.setViewportSize({width:390,height:844});
    images.push(await saveStill(page,time,'phone',390,694,0,true));
    await page.setViewportSize({width:1366,height:900});
    images.push(await saveStill(page,time,'angle-left',540,960,-.35,false));
    images.push(await saveStill(page,time,'angle-right',540,960,.35,false));
    console.log(`QA ${time.toFixed(3)}s: phone + two angles`);
  }
  // Replay the first time after unrelated seeks to catch state accumulation.
  const first = images[0], expected = report.images[0].metrics;
  const replay = await frame(page,first.time);
  if (expected && replay.metrics) check('Deterministic seek', expected.hash === replay.metrics.hash, `${expected.hash} versus ${replay.metrics.hash}`);
  await contactSheets(page,images);
}

async function encode(page, {preview}) {
  const ffmpeg = findFFmpeg(), reference = findReference();
  report.ffmpeg = ffmpeg; report.reference = reference;
  check('Browser before encoding',report.browserErrors.length===0,report.browserErrors.join('\n')||'None');
  const sourceProbe = probeMedia(reference,ffmpeg);
  const sourceAudio = sourceProbe?.streams.find(s=>s.codec_type==='audio');
  if(sourceProbe)check('Reference audio stream',!!sourceAudio,sourceAudio?.codec_name||'Missing audio');
  const cuts = preview ? intervals : [[0,1898/fps]];
  const width = preview ? 540 : 1080, height = preview ? 960 : 1920;
  const name = preview ? 'Ritty-motion-benchmark.mp4' : 'Ritty-Incorruptible-Cashier.mp4';
  const pending = path.join(destination,name.replace('.mp4','.rendering.mp4'));
  const final = path.join(destination,name);
  const audio = preview ? cuts.map(([a,b],i)=>`[1:a:0]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS[a${i}]`).join(';')+';'+cuts.map((_,i)=>`[a${i}]`).join('')+`concat=n=${cuts.length}:v=0:a=1[audio]` : null;
  const cmd = ['-hide_banner','-loglevel','warning','-nostdin','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-i',reference];
  if (audio) cmd.push('-filter_complex',audio);
  const copyAudio = !preview && (!sourceAudio || sourceAudio.codec_name === 'aac');
  cmd.push('-map','0:v:0','-map',audio?'[audio]':'1:a:0','-c:v','libx264','-preset','veryfast','-crf','17','-threads','6','-pix_fmt','yuv420p','-c:a',copyAudio?'copy':'aac');
  if (!copyAudio) cmd.push('-b:a','192k');
  cmd.push('-movflags','+faststart',pending);
  const encoder=spawn(ffmpeg,cmd,{stdio:['pipe','ignore','pipe'],windowsHide:true});
  let errors='', pipeError; encoder.stderr.on('data',d=>{errors=(errors+d.toString()).slice(-12000)}); encoder.stdin.on('error',e=>{pipeError=e});
  const done=once(encoder,'close'); done.catch(()=>{});
  let completed=0;const started=Date.now();
  try {
    await page.setViewportSize({width:1366,height:900});
    await page.evaluate(({width,height})=>window.ritty.resize(width,height),{width,height});
    for(const [start,end] of cuts){
      const count=Math.round((end-start)*fps);
      for(let f=0;f<count;f+=6){
        const batch=await page.evaluate(async({start,offset,count,fps})=>{
          const frames=[];const canvas=document.querySelector('canvas');
          for(let i=0;i<count;i++){await window.ritty.renderAt(start+(offset+i)/fps,{angle:0,captions:true});frames.push(canvas.toDataURL('image/jpeg',.95).split(',')[1]);}
          return frames;
        },{start,offset:f,count:Math.min(6,count-f),fps});
        for(const jpeg of batch){if(pipeError)throw pipeError;await new Promise((resolve,reject)=>encoder.stdin.write(Buffer.from(jpeg,'base64'),e=>e?reject(e):resolve()));completed++;}
        if(completed%120===0)console.log(`Encoded ${completed} frames (${((Date.now()-started)/1000).toFixed(1)}s elapsed)`);
      }
    }
    encoder.stdin.end();const [code]=await done;
    check('FFmpeg encode',code===0,errors||`Exit ${code}`);
    const decode=spawnSync(ffmpeg,['-v','error','-i',pending,'-f','null','-'],{encoding:'utf8',windowsHide:true,maxBuffer:2*1024*1024});
    check('Full video/audio decode',decode.status===0&&!decode.stderr.trim(),decode.stderr||`Exit ${decode.status}`);
    const probe=probeMedia(pending,ffmpeg);
    if(probe){
      const video=probe.streams.find(s=>s.codec_type==='video'),audioStream=probe.streams.find(s=>s.codec_type==='audio');
      check('Encoded picture contract',video?.width===width&&video?.height===height&&video?.codec_name==='h264'&&video?.pix_fmt==='yuv420p',JSON.stringify({width:video?.width,height:video?.height,codec:video?.codec_name,pixelFormat:video?.pix_fmt}));
      check('Encoded audio contract',audioStream?.codec_name==='aac',audioStream?.codec_name||'Missing audio');
      check('Encoded frame count',Number(video?.nb_frames)===completed,`${video?.nb_frames} versus ${completed}`);
      check('Encoded duration',Math.abs(Number(probe.format.duration)-completed/fps)<.12,`${probe.format.duration} versus ${completed/fps}`);
    }else report.limitations.push('ffprobe unavailable: stream metadata verification skipped; full decode passed.');
    await fsp.rename(pending,final);
    report.clips.push({name,width,height,fps,frames:completed,seconds:completed/fps,cuts,copyAudio,probe,renderSeconds:(Date.now()-started)/1000});
    console.log(final);
  }catch(error){encoder.stdin.destroy();encoder.kill();await done.catch(()=>{});throw error;}
}

async function main() {
  await fsp.mkdir(destination,{recursive:true});
  console.log('Evidence directory: '+destination);
  report.sources = Object.fromEntries(fs.readdirSync(root).filter(name=>/\.(mjs|cjs)$/.test(name)).map(name=>[name,createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex')]));
  const esbuild=load('esbuild');let playwright;try{playwright=load('playwright')}catch{playwright=load('playwright-core')}
  const built=await esbuild.build({entryPoints:[path.join(root,'film.mjs')],bundle:true,write:false,format:'iife',nodePaths:[path.join(project,'node_modules')],alias:{'studio-textures':path.join(project,'renderer-page','proceduralTextures.ts')}});
  const browser=await playwright.chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox','--disable-gpu-sandbox','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.on('pageerror',e=>report.browserErrors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')report.browserErrors.push(m.text())});
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;min-height:100%;background:#1c2026}body{display:grid;place-items:center}canvas{display:block;max-width:100vw;max-height:100vh;width:auto;height:auto}</style></head><body><canvas width="390" height="694"></canvas></body></html>');
    await page.addScriptTag({content:built.outputFiles[0].text});
    await page.waitForFunction(()=>window.ritty&&typeof window.ritty.renderAt==='function',{},{timeout:15000});
    await page.evaluate(async()=>{if(window.ritty.ready)await window.ritty.ready;if(document.fonts)await document.fonts.ready});
    const meta=await page.evaluate(()=>window.ritty.meta());report.meta=meta;
    const shots=normalizedShots(meta);
    check('Timeline available',shots.length>0&&shots.every(s=>Number.isFinite(s.start)&&Number.isFinite(s.end)),`${shots.length} shots`);
    if(args.includes('--stills')||!args.some(a=>['--preview','--full'].includes(a)))await stills(page,shots);
    if(args.includes('--preview')){
      // Contact sheets remain useful evidence if encoding prerequisites fail.
      if(!report.images.length){const images=[];for(const [a,b] of intervals)for(const u of [.08,.5,.9])images.push(await saveStill(page,a+(b-a)*u,'preview-check',390,694,0,true));await contactSheets(page,images);}
      await encode(page,{preview:true});
    }
    if(args.includes('--full'))await encode(page,{preview:false});
    check('Browser errors',report.browserErrors.length===0,report.browserErrors.join('\n')||'None');
  }finally{await browser.close();}
}

function watch() {
  if(args.includes('--full'))throw new Error('--watch does not run full exports. Use selected benchmark segments.');
  const names = new Set((option('--watch-files') || 'film.mjs,characters.mjs,mechanisms.mjs,sets.mjs,art.mjs,motion.mjs,render.cjs').split(','));
  for(const name of names)if(path.basename(name)!==name)throw new Error('--watch-files accepts local module filenames only.');
  const childArgs=args.filter(a=>a!=='--watch');
  if(!childArgs.includes('--stills'))childArgs.push('--stills');
  if(!childArgs.includes('--time'))childArgs.push('--time','12.5,25.1,37.8');
  let active=null, timer=null, dirty=false, stopping=false;
  const run=()=>{
    if(stopping)return;
    if(active){dirty=true;return;}
    dirty=false;
    console.log('WATCH: starting versioned QA run');
    active=spawn(process.execPath,[__filename,...childArgs],{stdio:'inherit',windowsHide:true,env:process.env});
    active.on('error',e=>console.error('WATCH child error:',e.message));
    active.on('close',code=>{active=null;console.log(`WATCH: run exited ${code}; waiting for edits`);if(dirty&&!stopping)schedule();});
  };
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(run,750);};
  const watcher=fs.watch(root,(_,file)=>{if(file&&names.has(String(file))){dirty=true;schedule();}});
  const stop=()=>{stopping=true;clearTimeout(timer);watcher.close();if(active)active.kill();};
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  console.log(`WATCH: ${[...names].join(', ')}; 750ms debounce; one sequential run; each run records source SHA-256 hashes.`);
  run();
}

if(args.includes('--watch'))watch();
else main().then(()=>{report.status='passed';console.log(`RESULT ${report.checks.filter(c=>c.result==='passed').length} browser/export checks passed`)}).catch(e=>{report.status='failed';report.error=e.stack||String(e);console.error(e);process.exitCode=1}).finally(async()=>{await fsp.mkdir(destination,{recursive:true});await fsp.writeFile(path.join(destination,'report.json'),JSON.stringify(report,null,2)+'\n');console.log('Review report: '+path.join(destination,'report.json'));});
