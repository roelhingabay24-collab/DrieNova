import { clamp, lerp, ramp, smooth } from './art.mjs';

export function keyPress(t, times, width = .58) {
  let committed = 0;
  let down = 0;
  let ring = 0;
  for (const at of times) {
    const u = (t - at) / width;
    if (u < 0) continue;
    const active = ramp(u, 0, .32) * (1 - ramp(u, .56, .98));
    down = Math.max(down, active);
    committed += ramp(u, .19, .48);
    ring = Math.max(ring, ramp(u, .33, .55) * (1 - ramp(u, .57, 1.32)));
  }
  return { down, total: (committed + 9) / 100, ring };
}

export function phaseTrack(u, keys) {
  for (let i = 1; i < keys.length; i++) {
    const [end, value] = keys[i];
    if (u > end) continue;
    const [start, before] = keys[i - 1];
    return lerp(before, value, smooth((u - start) / (end - start)));
  }
  return keys[keys.length - 1][1];
}

export function walkTrack(u, t, from, to) {
  const travel = phaseTrack(u, [[0, 0], [.1, .035], [.79, .935], [1, 1]]);
  const dx = to[0] - from[0], dz = to[2] - from[2];
  const distance = Math.hypot(dx, dz);
  const travelled = distance * travel;
  const cycleLength = .63;
  const stance = .60;
  const feet = {};
  for (const [side, offset, separation] of [['left',0,-.17],['right',.5,.17]]) {
    const progress = travelled / cycleLength + offset;
    const cycle = Math.floor(progress);
    const phase = progress - cycle;
    const swing = clamp((phase - stance) / (1 - stance));
    const heel = (cycle - offset + stance * .5) * cycleLength;
    const fromFoot = clamp(heel, 0, distance), toFoot = clamp(heel + cycleLength, 0, distance);
    const foot = lerp(fromFoot, toFoot, smooth(swing));
    const lift = .11 * Math.sin(Math.PI * swing) * clamp((toFoot - fromFoot) / .37);
    feet[side] = [separation, lift, foot - travelled];
  }
  return {
    x: lerp(from[0], to[0], travel),
    y: lerp(from[1], to[1], travel),
    z: lerp(from[2], to[2], travel),
    yaw: Math.atan2(dx, dz),
    walk: clamp(ramp(u, 0, .11) * (1 - ramp(u, .80, 1))),
    feet,
    t
  };
}

export function turnWalkingBody(track, yaw) {
  const turn = track.yaw - yaw;
  const cv = Math.cos(turn), sv = Math.sin(turn);
  const feet = {};
  for (const [side, [x,y,z]] of Object.entries(track.feet)) feet[side] = [x*cv + z*sv, y, -x*sv + z*cv];
  return { ...track, yaw, feet };
}

export function actorHandTarget(actor, world) {
  return actor.root.worldToLocal(world.clone()).toArray();
}
