/* Original illustration and animation for the Ritty short. Coordinates use a 720 x 1280 stage. */
const canvas = document.querySelector('canvas');
let g = canvas.getContext('2d', { alpha: false });
const W = 720;
const H = 1280;
const TAU = Math.PI * 2;
const ink = '#1c1818';
const gold = '#f2b85f';
const ivory = '#fff3d8';
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, u) => a + (b - a) * u;
const ease = u => (u = clamp(u), u * u * (3 - 2 * u));
const frac = v => v - Math.floor(v);
const noise = n => frac(Math.sin(n * 143.2147 + 32.192) * 43758.5453);
const font = (n, face = 'Georgia', weight = 700) => weight + ' ' + n + 'px ' + face;

function linear(x, y, x2, y2, colors) {
  const grad = g.createLinearGradient(x, y, x2, y2);
  colors.forEach((color, i) => grad.addColorStop(i / (colors.length - 1), color));
  return grad;
}
function glow(x, y, radius, color, end = 'transparent') {
  const grad = g.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, end);
  return grad;
}
function finish(fill, stroke, width = 2) {
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function box(x, y, w, h, fill, r = 0, stroke, width = 2) {
  g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
  finish(fill, stroke, width);
}
function disc(x, y, rx, ry, fill, stroke, width = 2, angle = 0) {
  g.beginPath(); g.ellipse(x, y, rx, ry, angle, 0, TAU);
  finish(fill, stroke, width);
}
function path(points, fill, stroke, width = 2) {
  g.beginPath(); g.moveTo(...points[0]);
  for (const p of points.slice(1)) g.lineTo(...p);
  if (fill) g.closePath();
  finish(fill, stroke, width);
}
function line(x, y, x2, y2, color, width = 2) {
  path([[x, y], [x2, y2]], null, color, width);
}
function type(str, x, y, size, color = ivory, options = {}) {
  const { align = 'center', face = 'Georgia', weight = 700, outline = 0, max = W } = options;
  g.font = font(size, face, weight);
  g.textAlign = align; g.textBaseline = 'middle';
  if (outline) { g.strokeStyle = '#160f13'; g.lineWidth = outline; g.strokeText(str, x, y, max); }
  g.fillStyle = color; g.fillText(str, x, y, max);
}
function transform(x, y, sx, angle, draw, sy = sx) {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(sx, sy); draw(); g.restore();
}
function center(stageX, stageY, zoom, draw) {
  transform(W / 2, H / 2, zoom, 0, () => {
    g.translate(-stageX, -stageY);
    draw();
  });
}
function wood(x, y, w, h, light = false) {
  box(x, y, w, h, linear(x, y, x, y + h, light
    ? ['#a75a37', '#663425', '#452620'] : ['#693b2b', '#3d2420', '#201718']));
  for (let i = 0; i < Math.ceil(w / 70); i++) {
    const bx = x + i * 70;
    line(bx, y, bx, y + h, '#2b191a', 3);
    line(bx + 3, y, bx + 3, y + h, '#ec987629', 2);
    for (let j = 0; j < 6; j++) {
      const p = i * 28 + j;
      const xx = bx + 7 + 57 * noise(p + 3);
      const yy = y + h * noise(p + 5);
      const len = 8 + h * .22 * noise(p + 1);
      if (yy + len >= y + h || xx > x + w) continue;
      g.beginPath(); g.moveTo(xx, yy);
      g.bezierCurveTo(xx - 7, yy + len * .4, xx + 7, yy + len * .75, xx + 1, yy + len);
      finish(null, j % 2 ? '#0c080837' : '#ffe1a228', 1.4);
    }
  }
}
function rim(x, y, w, h, label, size = 23) {
  box(x, y + 5, w, h, '#110e12', 7);
  box(x, y, w, h, linear(x, y, x, y + h, ['#643c29', '#372320', '#23191a']), 7, '#a66c3b', 4);
  box(x + 7, y + 7, w - 14, h - 14, null, 4, '#f4be7466');
  type(label, x + w / 2, y + h / 2 + 1, size, '#f3d08c', { max: w - 24 });
}
function lamp(x, y, s = 1) {
  transform(x, y, s, 0, () => {
    line(0, -105, 0, -24, '#342523', 8);
    disc(0, 12, 15, 14, '#ffedba');
    g.fillStyle = glow(0, 22, 190, '#ffb64e50'); g.fillRect(-195, -28, 390, 260);
    path([[-56, 6], [-26, -25], [26, -25], [56, 6]], linear(0, -25, 0, 10, ['#8c6945', '#423126']), '#241919', 3);
    disc(0, 7, 54, 7, '#e1a762', '#5c3d2c', 2);
    disc(0, 8, 28, 4, '#ffe8a9');
  });
}
function bottle(x, y, s, color) {
  transform(x, y, s, 0, () => {
    box(-10, -57, 20, 58, color, 6, '#19181b', 2);
    box(-5, -72, 10, 20, color, 2, '#19181b', 1);
    box(-6, -75, 12, 7, '#9d7351', 2);
    box(-8, -31, 16, 17, '#c3a16d', 2);
    line(-6, -52, -6, -33, '#ffe4ad55', 2);
  });
}
function pub(t, variant = 0) {
  box(-180, -180, 1080, 1500, linear(0, 30, 0, 1100, ['#2b2324', '#793b33', '#412222', '#23191b']));
  for (let y = 30; y < 700; y += 48) {
    for (let x = -70; x < 830; x += 49) {
      const xx = x + (Math.floor(y / 48) % 2) * 24;
      path([[xx, y - 13], [xx + 8, y], [xx, y + 13], [xx - 8, y]], '#e1a46313');
      disc(xx, y, 1.6, 2.2, '#f4c58339');
    }
  }
  wood(-150, 565, 1030, 425);
  box(-150, 558, 1030, 14, '#351d1c');
  box(-150, 572, 1030, 4, '#b7734e');
  box(160, 179, 400, 367, '#281d21', 18, '#bc8654', 7);
  box(177, 197, 366, 330, linear(177, 197, 529, 527, ['#214047', '#315258', '#132729']), 8, '#6d503a', 4);
  path([[192, 202], [253, 202], [490, 454], [430, 454]], '#b5dcce0c');
  path([[280, 202], [293, 202], [525, 450], [512, 450]], '#b5dcce14');
  for (const sx of [-57, 545]) {
    for (let row = 0; row < 2; row++) {
      const sy = 398 + row * 99;
      box(sx, sy, 241, 11, '#301f21', 3);
      line(sx, sy, sx + 240, sy, '#a96843', 3);
      for (let i = 0; i < 7; i++) {
        const colors = ['#43665c', '#7b4436', '#77845d', '#775e44'];
        bottle(sx + 18 + i * 33, sy, .57 + noise(i + row * 20) * .38, colors[(i + row) % 4]);
      }
    }
  }
  rim(184, 184, 352, 58, variant ? 'THE RITTY SALOON' : 'RITTY’S SALOON', 30);
  lamp(100, 150, 1.02); lamp(614, 158, .95);
  for (let i = 0; i < 17; i++) {
    const x = frac(noise(i + 1000) + t * (.009 + noise(i) * .016)) * 790 - 35;
    const y = frac(noise(i + 64) - t * .009) * 700 + 60;
    disc(x, y, 1.1 + noise(i + 9) * 2, 1.1 + noise(i + 9) * 2, '#ffd29433');
  }
}
function bar(y = 714, front = true) {
  if (front) {
    wood(-135, y + 58, 980, 590, true);
    for (let x = -30; x < 840; x += 199) {
      box(x, y + 105, 178, 164, '#391f1e', 4, '#8e4b33', 3);
      box(x + 12, y + 117, 154, 139, '#723e2d', 3, '#301d1c', 3);
      line(x + 16, y + 120, x + 162, y + 120, '#efad6744');
    }
  }
  path([[-160, y], [880, y], [941, y + 53], [-221, y + 53]],
    linear(0, y, 0, y + 54, ['#b47445', '#79452e', '#683828']));
  for (let j = 1; j < 5; j++) line(-90, y + j * 10, 810, y + j * 10, '#2f1b1e38', 2);
  box(-200, y + 52, 1120, 25, linear(0, y + 52, 0, y + 78, ['#c68853', '#78442d', '#442922']));
  line(-80, y + 57, 790, y + 57, '#ffce8066', 2);
}
function metal(x, y, h) {
  return linear(x, y, x, y + h, ['#ffe1a0', '#a76a3b', '#f5c074', '#744527']);
}
function coin(x, y, size, tilt = .82, spin = 0) {
  transform(x, y, size / 31, spin, () => {
    const th = Math.max(.16, Math.abs(tilt));
    disc(4, 3, 29 * th, 29, '#8d4c28', '#382225', 2);
    disc(0, 0, 29 * th, 29, metal(0, -28, 58), '#4c2d24', 2);
    disc(0, 0, 23 * th, 23, '#ffc83566', '#ffe7a467', 2);
    if (th > .45) type('¢', -1, 2, 33, '#9c6029', { weight: 700 });
    line(-13 * th, -19, 1, -23, '#fff0b9', 2);
  });
}
function ringPart(x, y, r, angle, teeth, color, broken = -1) {
  transform(x, y, 1, angle, () => {
    const pts = [];
    for (let i = 0; i < teeth; i++) {
      for (const [fraction, raised] of [[0, false], [.25, true], [.7, true], [.88, false]]) {
        const u = (i + fraction) / teeth * TAU;
        const rr = r * (raised && i !== broken ? 1.13 : .91);
        pts.push([Math.cos(u) * rr, Math.sin(u) * rr]);
      }
    }
    path(pts, color || metal(0, -r, 2 * r), '#342520', 4);
    disc(0, 0, r * .71, r * .71, '#b8794938', '#f6d09579', 3);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      disc(Math.cos(a) * r * .49, Math.sin(a) * r * .49, r * .13, r * .13, '#432b25', '#d7a365', 2);
    }
    disc(0, 0, r * .22, r * .22, metal(0, -r * .22, r * .44), '#533221', 3);
    disc(0, 0, r * .085, r * .085, '#3e2a26');
  });
}
function panel(x, y, w, h, color = '#293c3e') {
  box(x, y + 8, w, h, '#15191b', 16);
  box(x, y, w, h, linear(x, y, x + w, y + h, [color, '#202a2c', color]), 16, '#9a8261', 3);
  box(x + 11, y + 11, w - 22, h - 22, null, 10, '#c1a97f55', 1.5);
  for (const xx of [x + 18, x + w - 18]) {
    for (const yy of [y + 18, y + h - 18]) {
      disc(xx, yy, 5, 5, '#a18a67', '#101619', 1);
      line(xx - 2, yy + 2, xx + 2, yy - 2, '#342d2c', 1);
    }
  }
}

const people = {
  james: { skin: ['#f8c79d', '#cb875f', '#945138'], vest: ['#536c79', '#30444f', '#222c38'], hair: '#553025', shirt: '#f4dfc4', tie: '#a84e3e', mustache: true },
  clerk: { skin: ['#f4c59a', '#d0926a', '#95573d'], vest: ['#a46c45', '#764433', '#50332c'], hair: '#28242b', shirt: '#e6caa2', tie: '#72594c', hat: 'cap' },
  john: { skin: ['#eab88e', '#bc7858', '#854833'], vest: ['#7b643f', '#514b34', '#323327'], hair: '#382c26', shirt: '#dcc6aa', tie: '#77413a', glasses: true },
  sailor: { skin: ['#ddaf86', '#ad755d', '#78483e'], vest: ['#54717d', '#374e62', '#243040'], hair: '#342a28', shirt: '#e2d3ba', tie: '#d0a362', hat: 'cap', mustache: true },
  buyer: { skin: ['#f4ce9c', '#c38b60', '#90543c'], vest: ['#62806a', '#405f50', '#2c4036'], hair: '#3c2b28', shirt: '#f5d9b5', tie: '#723d3d', hat: 'bowler', mustache: true }
};
function hand(x, y, r, skin, angle = 0, pinch = false) {
  transform(x, y, r / 20, angle, () => {
    const fill = linear(-13, -13, 14, 16, skin);
    disc(0, 0, 18, 17, fill, '#4e342c', 2.8);
    disc(9, -11, 6, pinch ? 13 : 10, fill, '#604235', 2, .34);
    if (pinch) disc(13, 5, 5.7, 14, fill, '#604235', 2, 1.12);
    for (let j = 0; j < 3; j++) line(-3 + j * 5, -12, -1 + j * 5, -5, '#9b654e81', 1.2);
  });
}
function sleeve(x, y, xx, yy, arm, tint, skin, angle = 0, pinch = false) {
  const bx = mix(x, xx, .52) + arm;
  const by = mix(y, yy, .52) + 21;
  path([[x, y], [bx, by], [xx, yy]], null, '#32242a', 35);
  path([[x, y], [bx, by], [xx, yy]], null, tint, 28);
  path([[x - 3, y - 4], [bx - 3, by - 4], [xx - 3, yy - 4]], null, '#fff5db3b', 4);
  hand(xx, yy, 22, skin, angle, pinch);
}
function actor(name, x, y, s, t, opts = {}) {
  const p = people[name];
  const { look = 0, bend = 0, mood = 'calm', left = [-69, 186], right = [68, 177],
    dir = 1, walk = 0, eyes = true, legs = true } = opts;
  const bob = 2.7 * Math.sin(t * 3.1) - Math.abs(walk) * 3;
  transform(x, y + bob, s * dir, 0, () => {
    if (legs) {
      disc(0, 309, 84, 19, '#100e1977');
      for (const side of [-1, 1]) {
        const foot = side * 35 + side * walk * 32;
        path([[side * 31, 168], [side * 36 + side * walk * 17, 233], [foot, 294]], null, '#252830', 30);
        path([[side * 31 - 3, 173], [side * 35 + side * walk * 17 - 3, 233], [foot - 3, 286]], null, '#55616e66', 8);
        disc(foot + 8, 298, 25, 12, '#241d22', '#151418', 3);
        line(foot - 10, 297, foot + 23, 297, '#91654c5c', 3);
      }
    }
    sleeve(-60, 56, ...left, -13, p.shirt, p.skin, -.45, opts.pinch);
    g.beginPath();
    g.moveTo(-56, 30); g.bezierCurveTo(-93, 53, -87, 151, -53, 177);
    g.quadraticCurveTo(0, 198, 56, 175); g.bezierCurveTo(87, 145, 92, 64, 56, 30);
    g.closePath(); finish(linear(-75, 23, 87, 163, p.vest), '#232025', 6);
    line(-55, 109, -60, 148, '#c6d4bb33', 3);
    line(4, 67, 4, 175, '#161b24', 3);
    path([[-33, 30], [37, 30], [5, 87]], p.shirt, '#56443c', 2);
    path([[-29, 47], [3, 53], [31, 46], [29, 67], [2, 60], [-27, 69]], p.tie, '#422628', 2);
    for (let yy = 94; yy <= 167; yy += 22) disc(5, yy, 5, 5, '#deb371', '#644a3d', 1.5);
    for (const px of [-53, 31]) {
      box(px, 111, 31, 17, '#1d242b7f', 3);
      line(px, 113, px + 31, 113, '#d5a76e7a', 2);
    }
    if (opts.pockets) {
      for (const px of [-54, 32]) {
        for (let i = 0; i < 3; i++) coin(px + i * 11, 110 - (i % 2) * 7, 12, .7, i * .3);
        path([[px - 3, 116], [px + 32, 121], [px + 28, 138], [px, 134]], p.vest[1], '#2b2224', 2);
      }
    }
    sleeve(61, 56, ...right, 13, p.shirt, p.skin, opts.handAngle || .23, opts.pinch);
    transform(2, 3, 1, bend, () => {
      const hx = look * 9;
      const hy = -38;
      const faceColor = linear(-65, -95, 55, 29, p.skin);
      disc(-65, -26, 15, 20, p.skin[1], '#4e342e', 3);
      disc(64, -27, 14, 19, p.skin[1], '#4e342e', 3);
      disc(0, hy, 68, 68, faceColor, '#422b29', 5);
      disc(hx + 36, -13, 18, 9, '#bc625b45');
      disc(hx - 40, -12, 15, 8, '#bc625b52');
      g.beginPath(); g.moveTo(-66, -32);
      g.bezierCurveTo(-84, -98, -26, -113, 0, -106);
      g.bezierCurveTo(-55, -88, -50, -66, -50, -31);
      g.quadraticCurveTo(-55, -17, -66, -32); finish(p.hair, '#402b28', 3);
      g.beginPath(); g.moveTo(63, -82); g.quadraticCurveTo(78, -57, 66, -25);
      g.quadraticCurveTo(47, -19, 50, -45); g.quadraticCurveTo(52, -63, 63, -82); finish(p.hair);
      if (p.hat) {
        const brim = p.hat === 'bowler' ? 81 : 69;
        g.beginPath(); g.moveTo(-60, -70); g.bezierCurveTo(-68, -133, 47, -149, 62, -77);
        g.lineTo(60, -69); g.closePath();
        finish(linear(-56, -130, 44, -67, ['#606461', '#383945', '#242330']), '#221f28', 4);
        box(-55, -90, 111, 15, p.tie, 4);
        disc(0, -71, brim, 10, '#2c2d37', '#23212b', 3, .035);
        line(-34, -115, 14, -123, '#eee1c54b', 2.5);
      } else {
        g.beginPath(); g.moveTo(-58, -72); g.quadraticCurveTo(-27, -107, 14, -93);
        finish(null, '#fff0bb6c', 4);
      }
      const blink = frac(t / 3.17 + (name === 'james' ? .77 : .38)) > .965;
      const eb = mood === 'shock' ? 8 : mood === 'stern' ? -3 : 0;
      for (const side of [-1, 1]) {
        const ex = hx + side * 24;
        line(ex - 11, -56 - eb - side * (mood === 'stern' ? 3 : 1), ex + 10, -58 - eb, p.hair, 5);
        if (eyes && !blink) {
          disc(ex, -38, 11.5, mood === 'shock' ? 13 : 9, '#fff4db', '#533a34', 2);
          disc(ex + look * 4 + 1, -37, 4.8, 6, '#29242a');
          disc(ex + look * 4 + 2, -39.5, 1.6, 1.6, '#fff2dd');
        } else {
          line(ex - 8, -36, ex + 8, -36, p.hair, 3);
        }
        if (p.glasses) disc(ex, -40, 17, 16, '#aec2a019', '#6d583b', 3);
      }
      if (p.glasses) line(hx - 8, -40, hx + 8, -40, '#6d583b', 3);
      disc(hx + 3, -22, 8, 6, p.skin[0], '#8b5943', 2, -.22);
      if (p.mustache) {
        g.beginPath(); g.moveTo(hx + 3, -13);
        g.bezierCurveTo(hx - 8, -24, hx - 19, -1, hx - 30, -12);
        g.bezierCurveTo(hx - 23, 10, hx - 5, -4, hx + 3, -5);
        g.bezierCurveTo(hx + 13, 1, hx + 25, 5, hx + 33, -12);
        g.bezierCurveTo(hx + 20, -3, hx + 16, -22, hx + 3, -13);
        finish(p.hair);
      }
      if (mood === 'shock') disc(hx + 3, 7, 10, 9, '#512b26');
      else {
        g.beginPath(); g.moveTo(hx - 13, 3);
        g.quadraticCurveTo(hx + 4, mood === 'stern' ? -2 : 16, hx + 18, 1);
        finish(null, '#64382f', 3.5);
      }
    });
  }, s);
}
function cup(x, y, scale = 1) {
  transform(x, y, scale, 0, () => {
    disc(4, 8, 38, 12, '#140d1475');
    path([[-26, -53], [-19, 0], [20, 0], [28, -53]], linear(-25, 0, 28, 0, ['#e5b46c', '#a15636', '#985136']), '#573629', 3);
    disc(1, -51, 27, 8, '#d69d66', '#efc587', 3);
    disc(0, -52, 19, 4, '#683e30');
    line(-17, -40, -12, -9, '#ffebba77', 3);
    g.beginPath(); g.arc(25, -27, 16, -Math.PI / 2, Math.PI / 2); finish(null, '#cb8b54', 6);
  });
}
function till(x, y, s, open, count = 2) {
  transform(x, y, s, 0, () => {
    disc(0, 55, 225, 29, '#160d1677');
    const rear = -77;
    const rise = open * 141;
    const lip = rear - rise + (1 - open) * 107;
    path([[-171, rear], [171, rear], [194, lip], [-194, lip]], linear(0, lip, 0, rear, ['#9c5835', '#4c2a23']), '#281c1e', 5);
    path([[-157, mix(rear, lip, .13)], [157, mix(rear, lip, .13)], [177, mix(rear, lip, .88)], [-177, mix(rear, lip, .88)]], '#3a2a2a', '#b2784a', 3);
    line(-148, rear - 2, 148, rear - 2, '#bd8d5b', 7);
    path([[-170, rear], [170, rear], [211, 47], [-211, 47]], '#8d5639', '#2c211f', 5);
    path([[-154, -65], [154, -65], [188, 33], [-188, 33]], linear(0, -65, 0, 33, ['#34423c', '#233430', '#182827']), '#d19556', 4);
    for (const d of [-62, 62]) line(d, -59, d * 1.17, 25, '#6c78604b', 2);
    if (open > .4) {
      for (let i = 0; i < count; i++) coin(-99 + i * 34, i % 2 ? 8 : -14, 22, .54, Math.PI / 2);
    }
    box(-210, 37, 420, 58, linear(0, 38, 0, 95, ['#a0643d', '#693b29', '#432c26']), 8, '#2d2021', 5);
    box(-38, 53, 76, 29, metal(0, 53, 29), 4, '#51342b', 2);
    disc(0, 67, 5, 6, '#342724');
    for (const xx of [-187, 187]) disc(xx, 65, 4, 4, '#d99f61');
    if (open < .4) path([[-175, rear], [175, rear], [199, 40], [-199, 40]], '#79503b', '#241b1b', 4);
  });
}

const backgrounds = new Map();
function background(name, draw) {
  if (!backgrounds.has(name)) {
    const layer = document.createElement('canvas');
    layer.width = 1120; layer.height = 1680;
    const current = g;
    g = layer.getContext('2d', { alpha: false });
    g.translate(200, 200);
    draw();
    g = current;
    backgrounds.set(name, layer);
  }
  g.drawImage(backgrounds.get(name), -200, -200);
}
function saloon() { background('saloon', () => pub(0)); }
function tabletop(tint = '#824929') {
  background('table ' + tint, () => {
    box(-200, -200, 1120, 1680, linear(0, 0, W, H, ['#a8774c', tint, '#21171c']));
    for (let i = -4; i < 21; i++) {
      const y = i * 78;
      line(-200, y, 920, y + 120, '#25191b99', 5);
      line(-200, y + 5, 920, y + 125, '#e3a96c42', 2);
      for (let j = 0; j < 20; j++) {
        const x = noise(i * 20 + j) * 1100 - 190;
        const yy = y + (x + 200) * .106 + 10 + noise(j * 7 + i) * 58;
        const len = 10 + noise(j + i) * 78;
        g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + len * .6, yy + 2, x + len, yy + 9);
        finish(null, j % 2 ? '#27131938' : '#ffe0a524', 1.4);
      }
    }
  });
}
function deck(t) {
  box(-200, -200, 1120, 1680, linear(0, 100, 0, 1000, ['#263b57', '#718390', '#eaab79', '#233b4c']));
  disc(555, 349, 62, 62, '#f4c58c');
  g.fillStyle = glow(555, 349, 302, '#ffb47547'); g.fillRect(-100, -20, 920, 800);
  for (let i = 0; i < 14; i++) {
    const x = noise(i + 12) * 1010 - 140 + t * 5;
    const y = 170 + noise(i + 29) * 283;
    disc(x, y, 102 + noise(i) * 90, 8 + noise(i) * 13, '#f7d7ad15');
  }
  box(-200, 524, 1120, 390, linear(0, 524, 0, 915, ['#2c5d65', '#193b49', '#172a36']));
  for (let i = 0; i < 40; i++) {
    const x = frac(noise(i + 64) + t * (.009 + i * .0005)) * 980 - 120;
    const y = 530 + noise(i + 21) * 265;
    line(x, y, x + 14 + noise(i + 96) * 90, y + 1, i % 3 ? '#9bc2bd36' : '#f5c38b70', 2);
  }
  path([[-200, 723], [895, 771], [920, 1450], [-200, 1450]], linear(0, 720, 0, 1220, ['#755e52', '#48372e', '#2b252a']));
  for (let i = -2; i < 12; i++) line(360 + i * 58, 744, -450 + i * 230, 1400, '#241e1f88', 5);
  for (let i = -1; i < 6; i++) {
    const x = 43 + i * 160;
    line(x, 604, x, 784, '#282530', 13);
    line(x - 3, 615, x - 3, 764, '#b59c7c5a', 3);
  }
  line(-190, 609, 920, 609, '#373642', 24);
  line(-190, 602, 920, 602, '#b49071', 7);
  line(-190, 673, 920, 673, '#453e43', 7);
  line(133, 602, 208, -185, '#2c2a359d', 6);
  line(638, 602, 612, -181, '#342a2f99', 6);
}
function shop() {
  background('workshop', () => {
    wood(-200, -200, 1120, 1680, true);
    box(-200, -200, 1120, 1680, linear(0, 0, W, H, ['#142225b0', '#78523c55', '#18191dc4']));
    box(435, 184, 233, 391, '#382925', 8, '#a57b51', 7);
    box(451, 200, 200, 358, linear(451, 200, 651, 560, ['#afcbc0', '#688e88', '#325761']), 4);
    path([[457, 205], [499, 205], [650, 420], [650, 485]], '#f7efb435');
    for (const yy of [320, 440]) line(450, yy, 654, yy, '#695042', 11);
    line(551, 199, 551, 558, '#745640', 12);
    box(49, 241, 247, 298, '#61422f', 7, '#332629', 6);
    for (let yi = 0; yi < 8; yi++) for (let xi = 0; xi < 7; xi++) disc(68 + xi * 33, 263 + yi * 34, 1.9, 1.9, '#291d1e');
    for (let i = 0; i < 4; i++) {
      const x = 95 + i * 52;
      const y = 340 + (i % 2) * 60;
      line(x, y, x - 10, y + 80, '#2d2429', 11);
      line(x - 1, y, x - 10, y + 79, '#b5ad8a', 5);
      disc(x, y, 13, 14, '#847d65', '#34292b', 3);
      disc(x + 2, y - 1, 6, 7, '#4d3a2d');
    }
    lamp(328, 160, 1.22);
  });
}
function city(t, factory = false, noon = false) {
  const sky = noon ? ['#476370', '#829691', '#dcab78'] : ['#272c47', '#626273', '#e2a477'];
  box(-200, -200, 1120, 1680, linear(0, 100, 0, 891, sky));
  const sunX = factory ? 577 : 157;
  disc(sunX, 295, 54, 54, '#e7b480');
  g.fillStyle = glow(sunX, 295, 280, '#ffc08c3c'); g.fillRect(-90, -60, 900, 700);
  for (let i = 0; i < 16; i++) {
    const x = -142 + i * 72 + 14 * noise(i);
    const top = 412 + noise(i + 31) * 171;
    box(x, top, 77, 530,  i % 2 ? '#514752' : '#685359');
    path([[x - 8, top], [x + 42, top - 23], [x + 77, top]], '#524653');
  }
  const y = factory ? 449 : 395;
  const wall = factory ? '#713f31' : '#784a38';
  box(76, y, 568, 422, linear(76, y, 644, y + 429, ['#a66c4d', wall, '#4e3031']), 2, '#32262b', 5);
  for (let yy = y + 17, row = 0; yy < y + 409; yy += 17, row++) {
    line(78, yy, 641, yy, '#35262c60', 1.4);
    for (let xx = 80 + (row % 2) * 18; xx < 641; xx += 39) line(xx, yy - 17, xx, yy, '#38262f55', 1.5);
  }
  box(63, y - 14, 593, 21, '#563830', 3, '#3d292a', 3);
  box(58, y - 17, 603, 7, '#c89167', 2);
  for (let i = 0; i < 5; i++) {
    const xx = 107 + i * 106;
    for (const yy of [y + 45, y + 183]) {
      if (i === 2 && yy > y + 100) continue;
      box(xx, yy, 81, 109, '#4b2e2b', 4, '#b28060', 2);
      box(xx + 7, yy + 6, 67, 90, linear(xx, yy, xx + 74, yy + 95, ['#eeac62', '#814839', '#e18c55']), 2);
      line(xx + 40, yy + 7, xx + 40, yy + 97, '#6e4b3d', 5);
      line(xx + 6, yy + 52, xx + 74, yy + 52, '#6e4b3d', 5);
      line(xx + 5, yy + 102, xx + 77, yy + 102, '#c49564', 3);
    }
  }
  box(309, y + 173, 102, 250, '#211c23', 5, '#a76f4e', 5);
  if (factory) {
    box(488, 220, 54, y - 213, '#874f3d', 3, '#553738', 3);
    box(483, 217, 64, 10, '#563736', 2);
    for (let i = 0; i < 6; i++) {
      const u = frac(t * .18 + i / 6);
      const x = 513 + 153 * u;
      const yy = 213 - 114 * u;
      disc(x, yy, 13 + 29 * u, 9 + 15 * u, 'rgba(205,191,158,' + (.17 * (1 - u)) + ')');
    }
    rim(97, y - 66, 525, 61, 'NATIONAL CASH REGISTER CO.', 26);
  } else {
    rim(167, y - 64, 387, 63, 'RITTY’S SALOON', 33);
    lamp(285, y + 222, .38); lamp(434, y + 222, .38);
  }
  box(-200, y + 413, 1120, 591, linear(0, y + 413, 0, 1240, ['#866858', '#5e4b48', '#2e2a34']));
  for (let i = 0; i < 11; i++) {
    const yy = y + 423 + i * (10 + i * 2);
    for (let j = -3; j < 15; j++) {
      const x = j * (55 + i * 2) + (i % 2) * 27;
      path([[x, yy], [x + 48 + i * 2, yy + 3], [x + 42 + i * 2, yy + 14 + i], [x - 5, yy + 13 + i]],
        i % 2 ? '#d0966b1c' : '#362c3542', '#261f2933', 1);
    }
  }
}
function engine() {
  background('engine room', () => {
    box(-200, -200, 1120, 1680, linear(0, -40, W, 1100, ['#273d46', '#14282d', '#171c25']));
    for (let i = -3; i < 14; i++) {
      const x = i * 88;
      line(x, -150, x, 1460, '#101f27', 4);
      line(x + 4, -150, x + 4, 1460, '#788b7370', 2);
      for (let y = -70; y < 1420; y += 111) disc(x + 12, y, 4, 4, '#6c7462', '#172027', 1.5);
    }
    for (const x of [38, 681]) {
      path([[x, 1260], [x, 186], [x + (x < 100 ? 64 : -64), 121]], null, '#122026', 51);
      path([[x, 1260], [x, 186], [x + (x < 100 ? 64 : -64), 121]], null, '#654a39', 39);
      line(x - 6, 211, x - 6, 1210, '#cb986e7e', 4);
      for (const y of [220, 474, 735, 968]) box(x - 29, y, 58, 21, '#68634e', 5, '#262727', 2);
    }
    lamp(362, 154, .87);
  });
}
function numberDrums(x, y, value, count, width = 258) {
  const totalWidth = width - 16;
  const dw = totalWidth / count;
  const big = dw * .72;
  box(x, y, width, 85, '#191d23', 9, '#d6a774', 4);
  for (let index = 0; index < count; index++) {
    const unit = 10 ** (count - index - 1);
    const step = Math.floor(value / unit);
    const remainder = value - step * unit;
    const lift = clamp(remainder - (unit - 1));
    const px = x + 8 + index * dw;
    g.save(); g.beginPath(); g.rect(px, y + 6, dw - 3, 73); g.clip();
    box(px, y + 6, dw - 3, 73, linear(px, y + 6, px, y + 79, ['#171e26', '#454b4f', '#262d32', '#151a20']), 3);
    type(String(step % 10), px + (dw - 3) / 2, y + 45 - 74 * lift, big, ivory, { face: 'Consolas' });
    type(String((step + 1) % 10), px + (dw - 3) / 2, y + 119 - 74 * lift, big, ivory, { face: 'Consolas' });
    box(px, y + 13, dw - 5, 10, '#fff5d510');
    g.restore();
  }
}
function shaftAssembly(turns) {
  panel(84, 206, 554, 625);
  rim(216, 241, 279, 55, 'REVOLUTIONS', 25);
  numberDrums(217, 310, 48218 + turns, 5, 277);
  box(403, 390, 31, 133, metal(405, 392, 115), 6, '#392a27', 4);
  line(411, 405, 411, 489, '#ffe1a175', 3);
  for (const cy of [426, 478]) box(394, cy, 48, 12, '#aa8d67', 2, '#29272b', 3);
  const wheelAngle = turns * TAU / 16;
  ringPart(418, 548, 88, wheelAngle, 16);
  box(116, 648, 484, 37, linear(0, 648, 0, 685, ['#bd9b73', '#d5b38f', '#614a42']), 14, '#2c2828', 4);
  for (const x of [121, 543]) box(x, 628, 44, 78, '#927d62', 8, '#312b2d', 4);
  box(187, 633, 319, 66, '#865d3e', 13, '#3c2c2a', 4);
  g.save(); g.beginPath(); g.roundRect(187, 633, 319, 66, 13); g.clip();
  for (let i = -2; i < 15; i++) {
    const x = 184 + (i + frac(turns)) * 29;
    path([[x, 631], [x + 12, 631], [x - 15, 702], [x - 27, 702]], metal(0, 633, 66), '#644632', 1.2);
  }
  g.restore();
  for (const x of [193, 503]) disc(x, 667, 7, 31, '#c29058', '#55392b', 3);
  type('PROPELLER SHAFT', 277, 751, 24, '#c6b695', { face: 'Arial', weight: 700 });
  type('↓', 505, 751, 26, gold);
  path([[187, 774], [400, 774], [400, 750]], null, '#a59372', 2);
}
function dial(x, y, r, number, needle = true) {
  disc(x + 2, y + 9, r + 16, r + 16, '#2a1e22', '#4a2e26', 5);
  disc(x, y, r + 14, r + 14, metal(0, y - r, r * 2), '#6e412b', 3.5);
  disc(x, y, r, r, linear(x - r, y - r, x + r, y + r, ['#fff0c6', '#dcc298', '#f2d7aa']), '#624d38', 3);
  disc(x, y, r - 8, r - 8, null, '#aa76515f', 1.4);
  for (let i = 0; i < 40; i++) {
    const a = -Math.PI / 2 + (i / 40) * TAU;
    const len = i % 4 === 0 ? 14 : 7;
    line(x + Math.cos(a) * (r - 8 - len), y + Math.sin(a) * (r - 8 - len),
      x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8), '#604836', i % 4 === 0 ? 2.5 : 1.3);
    if (i % 8 === 0) type(String(i * 2.5), x + Math.cos(a) * (r - 32), y + Math.sin(a) * (r - 32), r * .16, '#604836');
  }
  if (r > 65) type('CENTS', x, y + r * .43, r * .18, '#7d5437', { weight: 400 });
  if (needle) {
    const a = -Math.PI / 2 + number * .63;
    path([[x - 5, y], [x + Math.cos(a) * r * .77, y + Math.sin(a) * r * .77], [x + 4, y + 6]], '#933e38', '#763a32', 1.5);
    disc(x, y, 7, 7, '#b58851', '#66462f', 2);
  }
  disc(x - r * .32, y - r * .54, r * .35, r * .09, '#fffcda64', null, 1, -.35);
}
function bell(x, y, size, swing = 0) {
  transform(x, y, size / 58, swing, () => {
    line(0, -73, 0, -39, '#6d452c', 12);
    box(-39, 41, 78, 13, '#5d382b', 4);
    g.beginPath(); g.moveTo(-47, 25); g.bezierCurveTo(-19, 13, -49, -48, 0, -52);
    g.bezierCurveTo(46, -44, 22, 17, 47, 25); g.closePath();
    finish(metal(-33, -35, 81), '#5e3d30', 3);
    disc(0, 26, 47, 10, '#d6a46b', '#62432d', 2.4);
    disc(0, 28, 32, 6, '#543728');
    disc(4, 36, 9, 11, '#bf9057', '#53352b', 2);
  });
}
function pressAt(time, start, interval = 1.03) {
  const elapsed = Math.max(0, time - start) / interval;
  const complete = Math.floor(elapsed);
  const u = frac(elapsed);
  const down = ease(u / .24) * (1 - ease((u - .42) / .38));
  const total = complete + ease((u - .08) / .27);
  return { down, total };
}
function register(x, y, s, power, drawer = 0, withBell = false, orbit = 0) {
  transform(x, y, s, 0, () => {
    const { down = 0, total = 0 } = power;
    const side = 58 + 25 * orbit;
    disc(28, 15, 248, 20, '#170e186f');
    path([[160, -303], [160 + side, -337], [193 + side, -53], [193, -22]], linear(149, -294, 244, -49, ['#754633', '#49302b', '#281f25']), '#33252a', 5);
    path([[-161, -303], [-161 + side, -337], [160 + side, -337], [160, -303]], linear(-150, -337, -145, -303, ['#a06a3d', '#6c3e2c']), '#3d2829', 4);
    if (withBell) bell(46, -374, 51, down * .15 * Math.sin(total * 14));
    box(-169, -307, 338, 246, linear(-156, -298, 171, -66, ['#9c5e39', '#633428', '#432a27']), 24, '#382426', 6);
    box(-156, -293, 312, 220, null, 18, '#c18a50', 3);
    dial(-7, -202, 70, total);
    box(-48, -178, 82, 23, '#35302d', 4, '#ad8254', 2);
    type(String(1001 + Math.floor(total)), -7, -166, 18, ivory, { face: 'Consolas' });
    path([[-167, -119], [168, -119], [206, -32], [-207, -32]], linear(0, -120, 0, -33, ['#95572f', '#b27643', '#74412c']), '#513029', 4);
    for (let i = 0; i < 7; i++) {
      const xx = -144 + 48 * i;
      const yy = -75 + (i === 2 ? 17 * down : 0);
      line(xx, -62, xx, yy - 2, '#45312c', 9);
      disc(xx + 2, yy + 7, 17, 9, '#865335', '#51332b', 2);
      disc(xx, yy, 17, 9, '#e6c89c', '#8b6a4a', 2);
      type(String((i + 1) * 5), xx, yy, 11, '#644937', { face: 'Arial' });
    }
    const drop = 60 * drawer;
    box(-206, -36, 412, 55, linear(0, -36, 0, 20, ['#b38257', '#80492e', '#542d26']), 8, '#372326', 4);
    if (drop > .7) {
      path([[-183, -21], [183, -21], [195, drop + 4], [-195, drop + 4]], '#2b3531', '#a97747', 4);
      for (let i = 0; i < 4; i++) coin(-113 + i * 37, drop * .56 - 2 + i % 2 * 8, 15, .45, Math.PI / 2);
    }
    box(-205, drop - 18, 410, 38, linear(0, drop - 18, 0, drop + 22, ['#a06842', '#75422e', '#552c28']), 6, '#442b29', 4);
    box(-42, drop - 9, 84, 19, metal(0, drop - 9, 23), 6, '#56372e', 2);
    disc(0, drop + 1, 5, 5, '#54332b');
  });
}
function hinge(x, y, r = 14) {
  disc(x, y + 2, r, r, '#594537', '#241e22', 3);
  disc(x, y, r - 3, r - 3, metal(x, y - r, r * 2), '#cda368', 1);
  line(x - 4, y + 4, x + 4, y - 4, '#6a4a37', 2);
}
function registerCutaway(power, t) {
  const { down, total } = power;
  panel(74, 182, 572, 666, '#394342');
  const selected = '#ffbb59';
  const leverY = 703;
  const keyY = 641 + down * 44;
  const pawlY = 625 - down * 44;
  disc(465, 529, 138, 138, glow(465, 529, 138, '#efb05f28'));
  const wheelAngle = (total - 1.45) * TAU / 16;
  box(452, 372, 26, 145, metal(453, 373, 130), 5, '#514131', 4);
  for (const py of [410, 448]) box(439, py, 50, 12, '#a58b61', 3, '#3f3d36', 2);
  ringPart(465, 525, 86, wheelAngle, 16);
  dial(465, 310, 71, total);
  numberDrums(113, 272, 1001 + total, 4, 200);
  line(317, 320, 375, 320, '#867b62', 9);
  line(320, 317, 375, 317, '#d0b581', 2);
  path([[99, 739], [586, 739]], null, '#212d30', 17);
  path([[113, leverY + 22 + down * 30], [290, leverY], [406, pawlY + 49]], null, '#2a2528', 25);
  path([[113, leverY + 22 + down * 30], [290, leverY], [406, pawlY + 49]], null, metal(0, 649, 106), 17);
  hinge(290, leverY, 16);
  line(148, keyY, 148, leverY + 18 + down * 24, '#372d2b', 18);
  line(148, keyY, 148, leverY + 18 + down * 24, '#c58e54', 11);
  disc(147, keyY + 8, 40, 16, '#8b603d', '#503829', 3);
  disc(146, keyY, 40, 15, '#edd09a', '#a26f44', 4);
  type('5¢', 147, keyY, 23, '#6d4b34');
  path([[406, pawlY + 49], [394, pawlY + 11], [418, pawlY - 2], [447, pawlY - 19]],
    null, '#332b2c', 19);
  path([[406, pawlY + 49], [394, pawlY + 11], [418, pawlY - 2], [447, pawlY - 19]],
    null, down > .5 ? selected : '#d6a96c', 11);
  hinge(406, pawlY + 49, 10);
  box(87, 195, 546, 641, null, 12, '#bef4e346', 3);
  path([[91, 206], [128, 206], [629, 670], [629, 703]], '#c2f6e010');
  path([[215, 195], [229, 195], [632, 598], [632, 614]], '#d4ffea13');
  if (down > .44) {
    const fade = down * .65;
    g.globalAlpha = fade;
    path([[92, keyY], [75, keyY], [75, keyY + 38]], null, gold, 3);
    path([[68, keyY + 29], [75, keyY + 38], [82, keyY + 29]], null, gold, 3);
    for (let j = 0; j < 4; j++) {
      const a = -1.6 + j * .6;
      line(465 + Math.cos(a) * 109, 525 + Math.sin(a) * 109, 465 + Math.cos(a) * 126, 525 + Math.sin(a) * 126, gold, 3);
    }
    g.globalAlpha = 1;
  }
  if (t >= 37.3) {
    type('KEY', 140, 790, 22, '#c3b094', { face: 'Arial' });
    type('LEVER', 294, 790, 22, '#c3b094', { face: 'Arial' });
    type('RATCHET', 501, 790, 22, '#c3b094', { face: 'Arial' });
    type('→', 221, 789, 24, gold);
    type('→', 397, 789, 24, gold);
  }
  hand(137, keyY - 26 - (1 - down) * 32, 38, people.james.skin, .7, true);
}

function paper(x, y, scale, angle, sale = false) {
  transform(x, y, scale, angle, () => {
    box(-143, -163, 292, 341, '#25161e8a', 5);
    box(-149, -171, 292, 334, linear(-141, -168, 150, 160, ['#fff0c8', '#dfbc89', '#cfab78']), 5, '#a27a54', 3);
    line(-105, -122, -105, 137, '#b9706177', 2);
    for (let i = 0; i < 11; i++) line(-137, -104 + i * 23, 126, -104 + i * 23, '#6a675635', 1.2);
    type(sale ? 'BILL OF SALE' : 'DAILY TAKINGS', 0, -130, 23, '#593a31');
    if (sale) {
      type('J. RITTY', 12, -57, 24, '#70473a');
      type('1881', 8, 2, 54, '#683c30');
      type('Dayton, Ohio', 13, 62, 19, '#6b4537');
      disc(67, 119, 25, 24, '#8f4339', '#713630', 2);
      type('R', 67, 120, 20, '#d3a372');
      return;
    }
    for (const [label, amount, y] of [['Drinks', '$38.40', -54], ['Food', '$17.80', -16], ['Sales', '$56.20', 30], ['In till', '$31.15', 93]]) {
      type(label, -90, y, 21, '#603e34', { align: 'left' });
      type(amount, 128, y, 23, y > 80 ? '#a33f36' : '#664a3a', { align: 'right' });
    }
    disc(83, 93, 53, 19, null, '#a94336', 3, -.12);
  });
}
function coinsOnBar(t) {
  tabletop();
  paper(497, 532, 1.05, .17);
  const u = ease((t - .10) / .55);
  const cx = mix(157, 254, u);
  const cy = 640 + 28 * Math.sin(u * Math.PI);
  disc(cx + 10, cy + 23, 43, 18, '#160d157e');
  coin(cx, cy, 53, mix(.88, .62, u), u * .97);
  sleeve(-135, 557, cx - 36, cy - 27, -35, '#af795f', people.clerk.skin, .56, true);
}
function palmCoin(u, t) {
  saloon();
  const p = people.clerk;
  actor('clerk', mix(453, 428, Math.sin(u * Math.PI)), 469, 1.54, t, {
    look: -1, bend: -.16 * Math.sin(u * Math.PI), left: [-64, 148], right: [88, 126], legs: false
  });
  bar(756);
  const reach = ease(u / .28);
  const pull = ease((u - .34) / .44);
  const handX = mix(mix(341, 278, reach), 379, pull);
  const handY = mix(mix(678, 733, reach), 635, pull);
  const takeX = mix(268, 372, pull);
  const takeY = mix(735, 632, pull);
  if (u < .78) coin(takeX, takeY, 30, mix(.48, .98, pull), pull * .9);
  sleeve(mix(368, 345, Math.sin(u * Math.PI)), 558, handX, handY, -27, p.shirt, p.skin, mix(.6, -.2, pull), true);
  if (u > .36 && u < .76) coin(takeX - 11, takeY + 5, 17, .42, -.2);
  if (u >= .76) {
    const pocket = ease((u - .76) / .12);
    coin(382, 628 + pocket * 11, 23, .68, -.38);
    path([[356, 638], [404, 642], [400, 676], [356, 672]], '#6b4234', '#352628', 3);
    line(357, 639, 403, 643, '#d097615e', 2);
  }
}
function failure(u, t, second = false) {
  tabletop('#554133');
  const crank = ease(u / .4);
  const stuck = ease((u - .38) / .14);
  panel(72, 231, 578, 600, '#48463a');
  if (second) {
    const keyY = 565 + stuck * 37;
    path([[146, 652], [315, 673], [514, 631]], null, '#31282a', 38);
    path([[146, 652], [315, 673], [514, 631]], null, '#976e50', 22);
    hinge(315, 674, 19);
    for (let i = 0; i < 4; i++) {
      const x = 166 + i * 125;
      const travel = i % 2 === 0 ? keyY : 565;
      line(x, travel, x, 647, '#685141', 20);
      disc(x, travel, 44, 17, '#caaa7d', '#765a47', 4);
    }
    hand(163, keyY - 27, 34, people.james.skin, .15, true);
    for (let j = 0; j < 8; j++) {
      const v = frac(t * .5 + j / 8);
      if (u * 2 < v) continue;
      const x = 419 + 37 * Math.sin(j * 2 + v * 4);
      const y = 578 - v * 259;
      disc(x, y, 23 + 63 * v, 18 + 44 * v, 'rgba(187,181,158,' + ((1 - v) * .27) + ')');
    }
  } else {
    const gearAngle = crank * .99;
    ringPart(254, 541, 121, gearAngle, 15, null, 11);
    ringPart(462, 480, 80, -.4 - gearAngle * 1.5, 10);
    const ox = 254 + Math.cos(gearAngle + 2) * 141;
    const oy = 541 + Math.sin(gearAngle + 2) * 141;
    path([[254, 541], [ox, oy]], null, '#3e2c2b', 21);
    path([[254, 541], [ox, oy]], null, '#b77e50', 13);
    hand(ox, oy, 35, people.john.skin, .55 + gearAngle);
    const snap = ease((u - .47) / .36);
    const sx = 398 + snap * 110;
    const sy = 566 + snap * 22 - 145 * Math.sin(snap * Math.PI * .8);
    if (snap > 0) transform(sx, sy, 1, snap * 3 - .44, () => {
      const pts = [];
      for (let i = 0; i < 15; i++) pts.push([i * 5 - 35, i % 2 ? -10 : 10]);
      path(pts, null, '#efbc7a', 5);
    });
    if (u >= .37 && u < .60) {
      const opacity = Math.sin(clamp((u - .37) / .23) * Math.PI);
      g.globalAlpha = opacity;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const radius = 13 + stuck * 26;
        line(377 + Math.cos(a) * radius, 488 + Math.sin(a) * radius,
          377 + Math.cos(a) * (radius + 22), 488 + Math.sin(a) * (radius + 22), '#ffce7e', 4);
      }
      g.globalAlpha = 1;
    }
  }
}
function insideShop(t, u) {
  shop();
  const tap = Math.sin(u * TAU * 2) * 24;
  actor('john', 201, 463, 1.08, t, { look: 1, bend: .19, right: [125, 158 + tap * .4], legs: false });
  actor('james', 511, 447, 1.08, t, { look: -1, bend: -.19, left: [-126, 175], legs: false });
  bar(698);
  ringPart(359, 632, 80, .28 + tap * .006, 13);
  ringPart(443, 679, 37, -.41 - tap * .011, 10);
  sleeve(275, 534, 338, 574 + tap, 16, people.john.shirt, people.john.skin, -.5, true);
  line(334, 575 + tap, 363, 633 + tap * .25, '#554d48', 12);
  line(333, 573 + tap, 362, 630 + tap * .25, '#dec197', 4);
  sleeve(450, 544, 430, 624, 19, people.james.shirt, people.james.skin, .31, true);
}
function windowedRegister(t, u, mode) {
  saloon();
  actor('james', 176, 453, mode === 'press' ? 1.16 : 1.08, t, {
    look: 1, bend: .13, right: [101, 111], legs: false, mood: mode === 'short' ? 'stern' : 'calm'
  });
  bar(730);
  const p = pressAt(t, 34.35);
  const drawer = mode === 'short' ? ease(u * 2.1) : mode === 'bell' ? ease((u - .3) * 2.7) : 0;
  register(459, 743, .79, p, drawer, mode === 'bell');
  if (mode === 'press' || mode === 'bell') {
    sleeve(248, 536, 393, 664 + p.down * 13, 14, people.james.shirt, people.james.skin, .71, true);
  } else {
    const handX = mix(452, 273, ease(u));
    const handY = mix(595, 720, ease(u));
    sleeve(258, 530, handX, handY, -22, people.james.shirt, people.james.skin, 1, true);
    coin(164, 742, 29, .49, 1.5);
    coin(211, 746, 32, .56, 1.4);
    coin(253, 739, 29, .53, 1.3);
  }
}
const shots = [
  [0, 1.2, 'crowd', 'A FULL SALOON.', 'DAYTON, OHIO'],
  [1.2, 2.1, 'coin', 'MISSING MONEY.'],
  [2.1, 4.4, 'till', 'AN ALMOST EMPTY TILL.'],
  [4.4, 5.3, 'dayton', 'DAYTON, OHIO'],
  [5.3, 8.7, 'boss', 'JAMES RITTY'],
  [8.7, 11.4, 'ledger', 'THE CASH CAME UP SHORT.'],
  [11.4, 13.7, 'palm', 'STRAIGHT INTO HIS POCKET.'],
  [13.7, 15.3, 'fired', 'RITTY FIRED THEM.'],
  [15.3, 18.3, 'pocket', 'THE MONEY KEPT VANISHING.'],
  [18.3, 21.6, 'deck', 'AN ATLANTIC VOYAGE', '1878'],
  [21.6, 24.7, 'shaft', 'IT COUNTED EVERY TURN.'],
  [24.7, 26.6, 'carry', 'NINE ROLLS OVER TO ZERO.'],
  [26.6, 28.3, 'idea', 'WHAT IF IT COUNTED SALES?'],
  [28.3, 29.6, 'match', 'ONE SALE AT A TIME.'],
  [29.6, 31.8, 'work', 'JAMES AND JOHN BUILT IT.'],
  [31.8, 33.1, 'jam', 'THE FIRST ONE JAMMED.'],
  [33.1, 34.3, 'smoke', 'SO DID THE SECOND.'],
  [34.3, 35.4, 'cut', 'THE THIRD ONE WORKED.'],
  [35.4, 37.3, 'press', 'PRESS A KEY.'],
  [37.3, 39.1, 'cut', 'THE DIAL KEEPS THE TOTAL.'],
  [39.1, 42.2, 'compare', 'CHECK THE DIAL AGAINST THE CASH.'],
  [42.2, 44.8, 'short', 'THE NUMBERS WOULDN’T MATCH.'],
  [44.8, 47, 'hero', 'THE INCORRUPTIBLE CASHIER'],
  [47, 49, 'workload', 'RUNNING BOTH WAS TOO MUCH.'],
  [49, 49.6, 'paper', 'HE SOLD THE BUSINESS.', '1881'],
  [49.6, 52.8, 'deal', 'HE SOLD THE BUSINESS.'],
  [52.8, 55.5, 'bell', 'A BELL MADE IT AUDIBLE.'],
  [55.5, 58.6, 'factory', 'NATIONAL CASH REGISTER', '1884'],
  [58.6, 60.5, 'echo', 'THAT FAMILIAR DING.'],
  [60.5, 63.2667, 'finale', 'IT STARTED IN A SALOON.']
];

function scene(name, u, t, elapsed) {
  if (name === 'crowd') {
    center(360 + u * 16, 618, 1.02 + u * .035, () => {
      saloon();
      g.globalAlpha = .45;
      actor('buyer', 68, 535, .73, t, { look: 1, legs: false });
      actor('john', 503, 506, .71, t, { look: -1, legs: false });
      actor('sailor', 651, 565, .74, t, { look: -1, legs: false });
      g.globalAlpha = 1;
      actor('james', 352, 482, 1.06, t, { look: .6, right: [103, 90], legs: false });
      bar(691);
      cup(457, 714, 1.1);
      actor('clerk', 151 + 40 * u, 682, .77, t, { look: 1, walk: Math.sin(u * TAU), right: [80, 108] });
      actor('buyer', 562 - 19 * u, 662, .91, t, { look: -1, walk: Math.sin(u * TAU + 2), left: [-70, 97] });
    });
  } else if (name === 'coin') {
    center(359 - 31 * u, 612, 1.02 + u * .1, () => coinsOnBar(elapsed));
  } else if (name === 'till') {
    center(360, 595 - 14 * u, 1.02 + .10 * ease(u), () => {
      tabletop();
      const open = ease((u + .14) * 2.35);
      till(364, 675, 1.18, open);
      const handY = mix(681, 457, open);
      sleeve(788, 569, 534, handY, 32, people.james.shirt, people.james.skin, -.57, true);
    });
  } else if (name === 'dayton') {
    center(360 - u * 12, 633, 1.02, () => city(t));
  } else if (name === 'boss') {
    center(354, 612, 1.02 + u * .08, () => {
      saloon(); actor('james', 353, 491, 1.53, t,
        { look: .3, bend: .11, right: [90, 110 + 14 * Math.sin(u * TAU * 2)], legs: false });
      bar(772); cup(546, 787, 1.15);
      const angle = .5 + .15 * Math.sin(u * TAU * 2);
      sleeve(439, 582, 514, 742, -9, people.james.shirt, people.james.skin, angle, true);
      path([[513, 724], [551, 711], [574, 746], [520, 759]], '#d9b78e', '#6a4e3c', 2);
    });
  } else if (name === 'ledger') {
    center(352, 576, .96 + .12 * u, () => {
      tabletop(); paper(335, 568, 1.35, mix(-.15, -.08, u));
      coin(537, 698, 37, .64, 1.72); coin(576, 733, 33, .53, 1.61);
      sleeve(0, 799, 338, 685, 17, people.james.shirt, people.james.skin, .4, true);
    });
  } else if (name === 'palm') {
    center(mix(341, 368, ease(u)), 628, 1.0 + .10 * u, () => palmCoin(u, t));
  } else if (name === 'fired') {
    center(355 + u * 15, 646, .90, () => {
      saloon();
      box(538, 290, 160, 558, '#2e2428', 12, '#8e6144', 6);
      box(549, 306, 138, 532, '#5a3630', 12);
      box(567, 329, 101, 198, '#42606a', 6, '#49352c', 8);
      actor('james', 218, 529, 1.08, t, { look: 1, mood: 'stern', right: [171, 56] });
      actor('clerk', 447 + 119 * ease(u), 552 - u * 26, .95, t,
        { look: -.8, walk: Math.sin(u * TAU * 2.1), mood: 'shock' });
      bar(869);
    });
  } else if (name === 'pocket') {
    center(357, mix(520, 630, ease(u)), mix(1.15, 1.36, u), () => {
      saloon();
      actor('clerk', 350, 484, 1.86, t, { look: -.7 + u * .9, bend: .12, pockets: true, right: [77, 145], legs: false });
      bar(868);
    });
  } else if (name === 'deck') {
    center(353 + 14 * u, 602, .98, () => {
      deck(t);
      actor('james', mix(237, 437, ease(u)), 556, 1.07, t,
        { look: 1, bend: .05 + u * .15, walk: Math.sin(u * TAU * 1.6) * (1 - u), right: [100, 65 - u * 12] });
    });
  } else if (name === 'shaft' || name === 'carry') {
    const macro = name === 'carry';
    const turn = (t - 21.6) * .29 + .55 + 2.05 * ease((t - 24.65) / 1.55);
    if (macro) {
      center(354, 516, 1.28 + .065 * u, () => { engine(); shaftAssembly(turn); });
    } else {
      center(356, 533, .95 + .08 * u, () => { engine(); shaftAssembly(turn); });
    }
  } else if (name === 'idea') {
    center(363, 585, 1.04 + .12 * u, () => {
      engine(); shaftAssembly(3.36);
      g.fillStyle = '#12202792'; g.fillRect(-130, -160, 980, 1500);
      actor('james', 361, 542, 1.54, t, { look: 1, mood: 'shock', bend: -.14, right: [120, -29 - 68 * ease(u)], legs: false });
      coin(534, 373 - 14 * ease(u), 43, .75, .13);
    });
  } else if (name === 'match') {
    tabletop('#59352f');
    const lift = ease(u);
    for (let i = 0; i < 5; i++) coin(363 - i * 3, 746 - i * 31 * lift, 96, .34 + i * .02, 1.57);
    coin(362, 393 + 208 * lift, 92, .72 - .38 * lift, .20 + lift * 1.37);
  } else if (name === 'work') {
    center(354, 608, 1 + .035 * u, () => insideShop(t, u));
  } else if (name === 'jam' || name === 'smoke') {
    center(360, 596, 1.015 + .076 * u, () => failure(u, t, name === 'smoke'));
  } else if (name === 'cut') {
    const zoom = t < 37.3 ? 1.02 : 1.1 + .055 * u;
    center(355 + 21 * u, 583, zoom, () => {
      engine(); registerCutaway(pressAt(t, 34.35, 1.11), t);
    });
  } else if (name === 'press' || name === 'compare' || name === 'short' || name === 'bell') {
    center(mix(341, 367, u), 608, name === 'bell' ? 1.035 : 1.0 + u * .04, () => windowedRegister(t, u, name));
  } else if (name === 'hero') {
    center(360, 581, 1.01 + .08 * u, () => {
      shop(); bar(803);
      g.fillStyle = glow(371, 483, 409, '#f3ad512d'); g.fillRect(-100, 40, 920, 1000);
      register(335, 797, 1.20, { total: 1.4 + u * .36 }, 0, false, u);
      rim(128, 290, 462, 70, 'RITTY’S INCORRUPTIBLE CASHIER', 26);
    });
  } else if (name === 'workload') {
    center(357, 588, 1.04, () => {
      saloon(); actor('james', 358, 494 + 37 * ease(u), 1.23, t,
        { look: 0, bend: -.24 * u, right: [71, 164], left: [-83, 136], eyes: u < .4, legs: false });
      bar(730);
      for (const [x, word] of [[184, 'SALOON'], [539, 'REGISTERS']]) {
        for (let i = 0; i < 9; i++) box(x - 76 + noise(i) * 10, 749 - i * 8, 151, 11, i % 2 ? '#c19c72' : '#e2c294', 2, '#77523c', 1);
        rim(x - 70, 664, 140, 37, word, 15);
      }
    });
  } else if (name === 'paper') {
    tabletop(); paper(360, 584, 1.5, -.09 + u * .02, true);
  } else if (name === 'deal') {
    center(355, 608, 1.018 + .04 * u, () => {
      shop();
      const shake = Math.sin(u * TAU * 3) * (1 - ease((u - .6) * 2));
      actor('buyer', 197, 472, 1.13, t, { look: 1, right: [133, 151 + shake * 12], legs: false });
      actor('james', 520, 476, 1.13, t, { look: -.7, left: [-159, 147 + shake * 12], legs: false });
      bar(738);
      paper(356, 746, .31, -.11, true);
      coin(300, 753, 22, .35, 1.51); coin(405, 749, 27, .45, 1.48);
    });
  } else if (name === 'factory') {
    center(360 + 16 * u, 625, .91 + .07 * u, () => {
      city(t, true, true);
      actor('john', 210 + u * 76, 795, .47, t, { look: 1, walk: Math.sin(u * TAU * 2) });
      actor('buyer', 527 - u * 73, 795, .49, t, { look: -.8, walk: Math.sin(u * TAU * 2 + 2) });
    });
  } else if (name === 'echo') {
    const sway = Math.sin(u * TAU * 4) * ease(u * 6) * (1 - u);
    center(357, 561, .99 + .10 * u, () => {
      engine(); panel(118, 298, 482, 478, '#4f4940');
      bell(358, 530, 152, sway * .17);
      for (const s of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const r = 142 + j * 24 + u * 34;
          const a = s > 0 ? 0 : Math.PI;
          g.beginPath(); g.arc(358, 531, r, a - .33, a + .33);
          finish(null, 'rgba(245,191,101,' + ((1 - u) * (.5 - j * .12)) + ')', 3);
        }
      }
    });
  } else if (name === 'finale') {
    center(354, 620, .97 + .08 * u, () => {
      saloon(); actor('james', 186, 478, 1.15, t, { look: 1, right: [103, 129], legs: false });
      bar(756);
      const p = pressAt(t, 60.76, 1.87);
      register(465, 770, .87, p, ease((u - .34) * 2.6), true, -.18);
      sleeve(261, 545, 404, 681 + p.down * 14, 18, people.james.shirt, people.james.skin, .58, true);
      const v = ease((u - .43) * 3.5);
      if (v > 0 && v < 1) coin(467 - v * 42, 730 + 57 * v, 24, .55, v * 3.4);
    });
  }
}

const grain = document.createElement('canvas');
grain.width = 256; grain.height = 256;
const gc = grain.getContext('2d');
const pixels = gc.createImageData(256, 256);
for (let i = 0; i < 65536; i++) {
  const v = noise(i + 892);
  pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = v > .50 ? 231 : 20;
  pixels.data[i * 4 + 3] = Math.floor(Math.abs(v - .5) * 30);
}
gc.putImageData(pixels, 0, 0);
const grainPattern = g.createPattern(grain, 'repeat');
const accents = new Set(['MONEY.', 'TILL.', 'RITTY', 'TURN.', 'ZERO.', 'SALES?', 'JAMMED.', 'WORKED.', 'CASHIER', 'BELL.', 'DING.', 'SALOON.']);
function caption(str, context, time) {
  const words = str.split(' ');
  const size = str.length > 31 ? 47 : 52;
  const options = { face: 'Bahnschrift, Arial', weight: 750, outline: 6 };
  const lines = [];
  let current = [];
  g.font = font(size, options.face, options.weight);
  for (const word of words) {
    if (current.length && g.measureText([...current, word].join(' ')).width > 562) {
      lines.push(current); current = [];
    }
    current.push(word);
  }
  lines.push(current);
  box(0, 852, W, H - 852, linear(0, 852, 0, 1260, ['#100e1500', '#140f1bdc', '#140f1bf2']));
  if (context) {
    type(context, 360, 932, 23, '#e8b677', { face: 'Bahnschrift, Arial', weight: 600 });
  }
  const base = lines.length > 1 ? 979 : 1008;
  for (let row = 0; row < lines.length; row++) {
    const lineWords = lines[row];
    g.font = font(size, options.face, options.weight);
    const space = g.measureText(' ').width;
    const widths = lineWords.map(word => g.measureText(word).width);
    const total = widths.reduce((sum, width) => sum + width, 0) + space * (widths.length - 1);
    let x = (W - total) / 2;
    for (let i = 0; i < lineWords.length; i++) {
      const word = lineWords[i];
      type(word, x, base + row * 54 + 4 * (1 - ease(time * 7)), size, accents.has(word) ? '#f8bd67' : ivory,
        { ...options, align: 'left' });
      x += widths[i] + space;
    }
  }
}
window.drawFrame = function drawFrame(time) {
  const t = clamp(time, 0, 63.2666);
  const [start, end, name, text, context] = shots.find(shot => t < shot[1]);
  g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  g.lineCap = 'round'; g.lineJoin = 'round';
  box(0, 0, W, H, '#241a22');
  const u = clamp((t - start) / (end - start));
  g.save();
  scene(name, u, t, t - start);
  g.restore();
  g.fillStyle = grainPattern; g.fillRect(0, 0, W, H);
  const shade = g.createRadialGradient(360, 568, 228, 360, 644, 751);
  shade.addColorStop(0, '#140e1700');
  shade.addColorStop(1, '#140e1795');
  g.fillStyle = shade; g.fillRect(0, 0, W, H);
  caption(text, context, t - start);
  if (t > 62.90) box(0, 0, W, H, 'rgba(20,15,26,' + (ease((t - 62.90) / .367) * .73) + ')');
};
window.shotTimes = shots.map(s => (s[0] + s[1]) / 2);
