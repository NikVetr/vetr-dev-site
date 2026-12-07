// Motion arrows trace each moving phase of a demonstration in the trainer's 3-D
// scene. A phase is a stretch of one repetition in which the working joint
// travels without stopping or reversing. Its arrow is that joint's own sampled
// path, set just clear of the body, so it points and curves the way the limb
// moves. The arrow travels along that path in demonstration time, fading
// at the phase boundaries. A circling joint carries an open arc around its loop.
import { movementPose, movementCycleSeconds, mixPoint } from './pose.js';
import { movementCamera, workingRegion } from './camera.js';
import { cross, scaledTo } from './movements/geometry.js';

/** @typedef {import('./pose.js').Movement} Movement */
/** @typedef {ReturnType<typeof movementPose>} Pose */
/** @typedef {import('./surface.js').SurfaceMesh} SurfaceMesh */
/** @typedef {{start:number, end:number, paths:number[][][]}} Phase */
/** @typedef {{points:number[][], strength:number, progress:number, still:boolean}} Arrow */
/** @typedef {{key:string, seconds:number, reverse:boolean}} ArrowClock */

const sub = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.map((v, i) => v - b[i]);
const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (/** @type {number[]} */ a) => Math.hypot(a[0], a[1], a[2]);
const smooth = (/** @type {number} */ t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const fingertip = (/** @type {Pose['arms'][number]} */ arm) => mixPoint(arm.fingers[1][1], arm.fingers[2][1], 0.5);
const pelvis = (/** @type {Pose} */ p) => mixPoint(p.legs[0].hip, p.legs[1].hip, 0.5);

// The joints that can carry an arrow for each working region: [point, sided].
// The one that travels farthest in a repetition is traced.
/** @type {Record<string, [(p:Pose, i:number) => number[], boolean][]>} */
const candidates = {
  head: [[p => p.face, false], [p => p.crown, false]],
  shoulders: [[(p, i) => p.arms[i].shoulder, true], [(p, i) => p.arms[i].elbow, true]],
  arms: [[(p, i) => p.arms[i].palm, true], [(p, i) => p.arms[i].elbow, true]],
  wrists: [[(p, i) => p.arms[i].palm, true], [(p, i) => fingertip(p.arms[i]), true], [(p, i) => p.arms[i].thumb, true]],
  hands: [[(p, i) => fingertip(p.arms[i]), true], [(p, i) => p.arms[i].thumb, true]],
  body: [[p => p.crown, false], [p => p.neck, false], [p => p.centre, false],
    [(p, i) => p.arms[i].shoulder, true], [(p, i) => p.arms[i].palm, true],
    [(p, i) => p.legs[i].knee, true], [(p, i) => p.legs[i].toe, true]],
  pelvis: [[p => p.centre, false], [pelvis, false]],
  thighs: [[(p, i) => p.legs[i].knee, true]],
  shins: [[(p, i) => p.legs[i].ankle, true]],
  feet: [[(p, i) => p.legs[i].toe, true], [(p, i) => p.legs[i].ankle, true]],
};

const stillSpan = 0.012; // metres; less travel than this is a hold, not a movement
const minimumSpan = 0.145; // smaller paths are magnified about their centre to stay legible
// Each phase fades in, and out again, over 18% of its length, or 0.2 s if longer.
const fade = 0.18, shortestFade = 0.2;

/** @param {Movement} move */
const moveKey = (move) => [move.family, move.pose, move.motion, move.animation, move.raisedSupport, move.equipment?.join('+')].join('/');

// Sides alternate each repetition (ankle circles every two). Identify the
// repeating pattern so each distinct repetition is analysed once.
const repeats = new Map();
/** @param {Movement} move @param {number} cycle */
function repeatCycles(move, cycle) {
  const key = moveKey(move);
  if (repeats.has(key)) return repeats.get(key);
  /** @param {Pose} p */
  const joints = (p) => [p.crown, p.centre, ...p.arms.map(fingertip), ...p.legs.map((l) => l.toe)].flat();
  /** @param {number} n */
  const repeatsAfter = (n) => [0.29, 0.71].every((f) => {
    const a = joints(movementPose(move, f * cycle)), b = joints(movementPose(move, (f + n) * cycle));
    return a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  });
  const period = repeatsAfter(2) ? 2 : repeatsAfter(4) ? 4 : 0;
  repeats.set(key, period);
  return period;
}

/** @param {number[][]} path */
function span(path) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of path) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  return length(sub(hi, lo));
}
/** @param {number[][]} path */
function pathLength(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += length(sub(path[i], path[i - 1]));
  return total;
}

// Body volumes the arrow keeps clear of: [from, to, radius] in metres. The
// fitted skin extends beyond these joints, by up to 7 cm around the head, so
// the radii enclose nearly all sampled vertices of the three trainer bodies.
/** @param {Pose} p @returns {[number[], number[], number][]} */
function capsules(p) {
  const up = scaledTo(sub(p.crown, p.skull), 1);
  const head = p.skull.map((v, k) => v + 0.03 * up[k]);
  // The trunk is wider than it is deep: two capsules side by side.
  const across = scaledTo(sub(p.arms[1].shoulder, p.arms[0].shoulder), 0.065), hip = pelvis(p);
  /** @type {[number[], number[], number][]} */
  const list = [[head, head, 0.135], [p.arms[0].shoulder, p.arms[1].shoulder, 0.10], [p.legs[0].hip, p.legs[1].hip, 0.13]];
  for (const s of [-1, 1]) {
    const side = across.map((v) => s * v);
    list.push([p.neck.map((v, k) => v + side[k]), hip.map((v, k) => v + side[k]), 0.15]);
  }
  for (const a of p.arms) list.push([a.shoulder, a.elbow, 0.08], [a.elbow, a.wrist, 0.055],
    [a.wrist, fingertip(a), 0.07], [a.palm, a.thumb, 0.05]);
  for (const l of p.legs) list.push([l.hip, l.knee, 0.12], [l.knee, l.ankle, 0.09], [l.ankle, l.toe, 0.065]);
  return list;
}
/** Distance from a point to a capsule's surface. @param {number[]} q @param {[number[], number[], number]} capsule */
function clearance(q, [a, b, radius]) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const aqx = q[0] - a[0], aqy = q[1] - a[1], aqz = q[2] - a[2];
  const t = Math.max(0, Math.min(1, (aqx * abx + aqy * aby + aqz * abz) / (abx * abx + aby * aby + abz * abz || 1)));
  return Math.hypot(aqx - abx * t, aqy - aby * t, aqz - abz * t) - radius;
}

/** @type {number[][]} */
const directions = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1])
  if (x || y || z) directions.push(scaledTo([x, y, z], 1));
const offsets = [0.035, 0.05, 0.065, 0.08, 0.1, 0.12, 0.15, 0.18, 0.22, 0.24];
const clear = 0.055; // metres of air between the arrow's centreline and the body volumes

// Smooth and, if small, enlarge the sampled path, then move it the least
// distance that clears the body at the start, middle and end of the phase,
// preferring offsets across the line of sight of the movement's own view.
/** @param {number[][]} samples @param {Pose[]} poses @param {ReturnType<typeof shot>} camera */
function placePath(samples, poses, {view, inFrame}) {
  let path = samples.map((p) => [...p]);
  // Subdivide equal time intervals so a rendered tip stays in step with the joint.
  for (let pass = 0; pass < 2; pass++) {
    const cut = [path[0]];
    for (let i = 1; i < path.length; i++) {
      cut.push(mixPoint(path[i - 1], path[i], 0.5));
      cut.push(i === path.length - 1 ? path[i]
        : mixPoint(path[i], mixPoint(path[i - 1], path[i + 1], 0.5), 0.25));
    }
    path = cut;
  }
  const size = span(path);
  if (size < minimumSpan) {
    const centre = [0, 1, 2].map((k) => path.reduce((sum, p) => sum + p[k], 0) / path.length);
    const factor = Math.min(6, minimumSpan / size);
    path = path.map((p) => p.map((v, k) => centre[k] + (v - centre[k]) * factor));
  }
  const chord = scaledTo(sub(path[path.length - 1], path[0]), 1);
  const along = length(sub(path[path.length - 1], path[0])) > 0.3 * span(path) ? chord : [0, 0, 0];
  const bodies = poses.flatMap(capsules);
  const flatten = p => p.map((v,k) => v - dot(p, view) * view[k]);
  const silhouettes = bodies.map(([a,b,r]) => /** @type {[number[], number[], number]} */ ([flatten(a), flatten(b), r]));
  const probe = Array.from({length: 16}, (_, i) => path[Math.round((i * (path.length - 1)) / 15)]);
  // The smallest clearance of the shifted path, or the first one found below `need`.
  /** @param {number[]} shift @param {number} need */
  const worst = (shift, need) => {
    let least = Infinity;
    for (const p of probe) {
      const q = [p[0] + shift[0], p[1] + shift[1], p[2] + shift[2]];
      if (q[1] < 0.012 || !inFrame(q)) return -Infinity; // under the floor or out of the shot
      for (const capsule of bodies) {
        least = Math.min(least, clearance(q, capsule));
        if (least < need) return least;
      }
    }
    return least;
  };
  let best = null, bestScore = Infinity;
  for (const d of directions) {
    for (const distance of offsets) {
      // Behind the body from the camera is worst; in front of it hides the limb a little.
      const facing = dot(d, view);
      const score = distance + (facing < 0 ? -0.12 : 0.04) * facing + 0.08 * Math.abs(dot(d, along));
      if (score >= bestScore) break;
      const shift = d.map(v => v * distance);
      if (worst(shift, clear) < clear) continue;
      // Prefer a visible strip of air beside the body. Depth separation alone
      // can still leave the cue painted directly over the limb in this view.
      let air = clear;
      for (const p of probe) {
        const q = flatten(p.map((v,k) => v + shift[k]));
        for (const body of silhouettes) air = Math.min(air, clearance(q, body));
        if (air < -.025) break;
      }
      const cost = score + 1.7 * Math.max(0, clear - air);
      if (cost < bestScore) { best = shift; bestScore = cost; }
    }
  }
  if (!best) {
    // Nothing is fully clear: take the roomiest of the far offsets, or else the path itself.
    let roomiest = -Infinity;
    best = [0, 0, 0];
    for (const d of directions) {
      const shift = d.map((v) => v * 0.20), room = worst(shift, -Infinity) + 0.05 * dot(d, view);
      if (room > roomiest) { roomiest = room; best = shift; }
    }
  }
  const shift = /** @type {number[]} */ (best);
  return path.map((p) => p.map((v, k) => v + shift[k]));
}

// The movement's own camera: the direction toward the viewer, and whether a point
// falls inside the frame it fits to the working joints. Wider views show more.
/** @param {Movement} move */
function shot(move) {
  const {yaw, pitch, centerY, centerZ, width, height} = movementCamera(move);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return {
    view: [-sy * cp, sp, cy * cp],
    inFrame: (/** @type {number[]} */ [x, y, z]) =>
      Math.abs(x * cy + z * sy - sy * centerZ) < 0.45 * width
      && Math.abs(centerY * cp - centerZ * cy * sp - y * cp + (z * cy - x * sy) * sp) < 0.45 * height,
  };
}

const analyses = new Map();
/** The moving phases of repetition `k`, in seconds from its start.
 * @param {Movement} move @param {number} k @returns {Phase[]} */
export function motionPhases(move, k) {
  const cycle = movementCycleSeconds(move), period = repeatCycles(move, cycle);
  const slot = period ? k % period : k;
  const key = moveKey(move) + '|' + slot;
  if (analyses.has(key)) return analyses.get(key);
  const n = Math.max(36, Math.min(108, Math.round(cycle * 9))), step = cycle / n;
  const poses = Array.from({length: n + 1}, (_, j) => movementPose(move, (slot + j / n) * cycle));
  /** @type {{path:number[][], size:number, point:(p:Pose, i:number) => number[]}[]} */
  const tracks = [];
  /** @param {[(p:Pose, i:number) => number[], boolean][]} options */
  const follow = (options) => {
    for (const [point, sided] of options)
      for (const i of sided ? [0, 1] : [0]) {
        const path = poses.map((p) => point(p, i));
        tracks.push({path, size: span(path), point});
      }
    return tracks.reduce((a, b) => b.size > a.size ? b : a);
  };
  // A hip hinge rotates the trunk. Trace its near shoulder so the cue sits
  // beside the torso throughout the bend and return.
  const camera = shot(move);
  const nearShoulder = dot(sub(poses[0].arms[0].shoulder, poses[0].arms[1].shoulder), camera.view) > 0 ? 0 : 1;
  let lead = move.animation === 'hip-hinge' ? follow([[p => p.arms[nearShoulder].shoulder, false]])
    : follow(candidates[workingRegion(move)] ?? candidates.body);
  // When the named region holds still, trace whatever part of the body moves.
  if (lead.size < stillSpan) lead = follow(Object.values(candidates).flat());
  /** @type {Phase[]} */
  const phases = [];
  if (lead.size >= stillSpan) {
    // A sided joint moving with its partner, like both arms in a reach, gets an arrow each.
    const traced = tracks.filter((t) => t === lead || (t.point === lead.point && t.size >= 0.6 * lead.size));
    const velocity = Array.from({length: n}, (_, j) => traced.map((t) => sub(t.path[j + 1], t.path[j]).map((v) => v / step)));
    const speed = velocity.map((v) => Math.max(...v.map(length)));
    const peak = Math.max(...speed);
    /** @param {number} a @param {number} b */
    const turning = (a, b) => velocity[a].reduce((sum, v, t) => sum + dot(v, velocity[b][t]), 0);
    const cuts = [];
    let run = -1;
    for (let j = 0; j <= n; j++) {
      const moving = j < n && speed[j] > 0.12 * peak;
      if (moving && run < 0) run = j;
      // Split a run where the joint slows to reverse its direction.
      if (moving && run >= 0 && j - run >= 2 && j + 2 < n && speed[j] <= speed[j - 1] && speed[j] <= speed[j + 1]
        && turning(j - 2, j + 2) < 0) {
        cuts.push([run, j]);
        run = j;
      }
      if (!moving && run >= 0) { cuts.push([run, j]); run = -1; }
    }
    for (const [from, to] of cuts) {
      if ((to - from) * step < 0.12) continue;
      const samples = traced.map((t) => t.path.slice(from, to + 1));
      const sizes = samples.map(span), largest = Math.max(...sizes);
      if (largest < stillSpan) continue;
      const scene = [poses[from], poses[Math.round((from + to) / 2)], poses[to]];
      const paths = samples.filter((_, t) => sizes[t] >= 0.4 * largest).map((path) => placePath(path, scene, camera));
      phases.push({start: from * step, end: to * step, paths});
    }
  }
  analyses.set(key, phases);
  if (analyses.size > 24) analyses.delete(analyses.keys().next().value);
  return phases;
}

/** The arrows to draw at `seconds`. Under Still, the phase at or just before that
 * moment is shown unanimated, keeping the open gap on a loop. `previous` is the last result's clock for
 * this view; demonstration time that runs backwards (a program easing out of a hold)
 * reverses the arrow, but only while it is faint at the end of a phase.
 * @param {Movement} move @param {number} seconds
 * @param {{still?:boolean, previous?:ArrowClock}} [options]
 * @returns {{arrows:Arrow[], clock:ArrowClock}} */
export function motionArrows(move, seconds, {still = false, previous} = {}) {
  const cycle = movementCycleSeconds(move);
  const k = Math.max(0, Math.floor(seconds / cycle));
  const local = seconds - k * cycle;
  const phases = motionPhases(move, k);
  const key = moveKey(move);
  let phase = phases.find((ph) => local >= ph.start && local <= ph.end);
  if (still) {
    phase ??= phases.findLast((ph) => ph.end <= local) ?? phases[0];
    return {
      arrows: phase ? phase.paths.map((points) => ({points, strength: 1, progress: 1, still: true})) : [],
      clock: {key, seconds, reverse: false},
    };
  }
  const duration = phase ? phase.end - phase.start : 1;
  const fading = Math.min(duration / 2, Math.max(fade * duration, shortestFade));
  const strength = phase ? smooth(Math.min(local - phase.start, phase.end - local) / fading) : 0;
  let reverse = false;
  if (previous?.key === key && Math.abs(seconds - previous.seconds) < 1) {
    const change = seconds - previous.seconds;
    const backwards = change < -1e-6 ? true : change > 1e-6 ? false : previous.reverse;
    reverse = strength < 0.2 ? backwards : previous.reverse;
  }
  const clock = {key, seconds, reverse};
  if (!phase || strength <= 0) return {arrows: [], clock};
  const progress = (reverse ? phase.end - local : local - phase.start) / duration;
  return {
    arrows: phase.paths.map((points) => ({points: reverse ? (trackFor(points).backward ??= [...points].reverse()) : points, strength, progress, still: false})),
    clock,
  };
}

// Cache distances in metres. Both the moving head and the tail are interpolated
// on the original 3D trajectory, including across a circular path's seam.
const tracks = new WeakMap();
function trackFor(path) {
  if (tracks.has(path)) return tracks.get(path);
  const gap = length(sub(path.at(-1), path[0]));
  const total = pathLength(path);
  const closed = gap < 0.10 * total && total > 2 * span(path);
  const points = closed && gap > 1e-8 ? [...path, path[0]] : path;
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + length(sub(points[i], points[i - 1])));
  const track = {points, at, total: at.at(-1), closed};
  tracks.set(path, track);
  return track;
}

function pointAt(track, distance) {
  const {points, at} = track;
  let lo = 0, hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (at[mid] < distance) lo = mid;
    else hi = mid;
  }
  return mixPoint(points[lo], points[hi], (distance - at[lo]) / (at[hi] - at[lo] || 1));
}

const sides = 10;
const cosines = Array.from({length: sides}, (_, j) => Math.cos((2 * Math.PI * j) / sides));
const sines = Array.from({length: sides}, (_, j) => Math.sin((2 * Math.PI * j) / sides));

/** Point at effort or contact while preserving the stationary exercise pose.
 * The cue sits on the viewer's side of the target and ends just outside it.
 * @param {number[][]} targets @param {import('./camera.js').Camera} camera @param {(p:number[])=>number[]} project
 * @param {number} width @param {number} height @param {number} effort
 * @returns {Arrow[]} */
export function targetArrows(targets, camera, project, width, height, effort = 0) {
  const {yaw, pitch} = camera;
  const right = [Math.cos(yaw), 0, Math.sin(yaw)];
  const toward = [-Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)];
  return targets.map((target, i) => {
    const side = targets.length === 2
      ? (dot(sub(target, targets[1-i]), right) >= 0 ? 1 : -1)
      : (dot(target, right) >= camera.centerZ * right[2] ? 1 : -1);
    const [px,py] = project(target);
    const across = (px < width*.24 ? 1 : px > width*.76 ? -1 : side);
    const lift = py < height*.22 ? -.7 : .7;
    const outward = scaledTo(right.map((v,k) => across * v + (k === 1 ? lift : 0)), 1);
    const offset = .045 + .035 * (1 - effort);
    const tip = target.map((v,k) => v + .29 * toward[k] + offset * outward[k]);
    const tail = tip.map((v,k) => v + .18 * outward[k]);
    return {points:[tail, tip], strength:.8 + .2 * effort, progress:1, still:true};
  });
}

/** A matte tube and cone in scene coordinates.
 * @param {Pick<SurfaceMesh,'glass'>} mesh @param {Arrow} arrow @param {{dark:boolean, opacity:number}} view */
export function drawArrow(mesh, arrow, {dark, opacity}) {
  const track = trackFor(arrow.points);
  const radius = Math.max(0.011, Math.min(0.020, track.total * 0.065));
  const pigment = dark ? [80, 205, 221] : [34, 158, 184];
  const sample = arrow.progress * (arrow.points.length - 1), i = Math.floor(sample);
  const travelled = track.at[i] + (sample - i) * ((track.at[i + 1] ?? track.at[i]) - track.at[i]);
  const end = arrow.still && !track.closed ? track.total : travelled;
  // The tip tracks the joint in demonstration time. On a hinge or reach the
  // shaft trails the joint along the same arc, growing out of the starting pose.
  const halfLoop = track.total / 2;
  const maxTrail = track.total * 0.68;
  const total = track.closed ? halfLoop + Math.min(4 * radius, halfLoop * 0.32)
    : arrow.still ? track.total : Math.min(maxTrail, end);
  if (total < 1e-6) return;
  const start = end - total;
  const along = s => pointAt(track, track.closed ? (start + s + track.total) % track.total
    : Math.min(track.total, start + s));
  const headLength = Math.min(4 * radius, .32 * total);
  const neck = track.closed ? halfLoop : total - headLength;
  const base = along(neck), tip = along(total);
  const axis = scaledTo(sub(tip, base), 1);
  // Let a cue emerge at its real proportions during the first few frames.
  const shaftRadius = Math.min(radius, total / 6);
  const headRadius = 1.75 * shaftRadius;
  const count = Math.max(4, Math.min(90, Math.ceil(neck / (2 * radius))));
  const points = Array.from({length: count + 1}, (_, j) => {
    const s = neck * j / count, remaining = neck - s;
    // Ease the last two shaft radii onto the cone axis so the wrist or ankle
    // can turn sharply without leaving a kink at the joint.
    if (remaining >= 2 * shaftRadius) return along(s);
    const onAxis = base.map((v, k) => v - remaining * axis[k]);
    return mixPoint(along(s), onAxis, smooth(1 - remaining / (2 * shaftRadius)));
  });
  const tangents = points.map((_, j) => j === count ? axis :
    scaledTo(sub(points[j + 1], points[Math.max(j - 1, 0)]), 1));
  let normal = cross(tangents[0], Math.abs(tangents[0][1]) < .9 ? [0,1,0] : [1,0,0]);
  const rings = points.map((centre, j) => {
    const tangent = tangents[j];
    normal = scaledTo(sub(normal, tangent.map(v => v * dot(normal, tangent))), 1);
    return {centre, frame:[normal, cross(tangent, normal)],
      r:shaftRadius * (.4 + .6 * smooth(neck * j / count / (.3 * total)))};
  });
  // A short flare joins the shaft to one rigid cone. All head rings use the
  // same axis and frame, and the tip stays exactly on the movement path.
  const joint = rings[count], shoulder = mixPoint(base, tip, .12);
  rings.push({...joint, centre:shoulder, r:headRadius},
    {...joint, centre:mixPoint(shoulder, tip, .5), r:headRadius / 2},
    {...joint, centre:tip, r:0});
  const ink = [...pigment, arrow.strength * opacity];
  const tube = [[rings[0].centre]], colors = [[ink]];
  for (const ring of rings) {
    const [n, b] = ring.frame;
    const surface = [], material = [];
    for (let j = 0; j < (ring.r ? sides : 1); j++) {
      const radial = n.map((v, k) => v * cosines[j] + b[k] * sines[j]);
      surface.push(ring.centre.map((v, k) => v + ring.r * radial[k]));
      material.push(ink);
    }
    tube.push(surface);
    colors.push(material);
  }
  mesh.glass(tube, colors);
}
