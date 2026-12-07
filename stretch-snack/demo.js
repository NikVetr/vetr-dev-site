import {drawBottle} from './movements/fixtures-props.js';
import {fixtureBallCenter} from './movements/fixtures.js';
import {isFloor} from './core/library/constraints.js';
import {movementAtLocation} from './core/plan.js';
import {drawHandNeckProps} from './movements/hand-neck-props.js';
import {upperBackBallCenter} from './movements/upper-props.js';
import {drawToeDetail,lowerBackBallCenter,showsToeDetail} from './movements/lower-props.js';
// The editor, player and directory supply their camera and share a posed mesh.
import { movementCamera, cameraProjection, workingRegion } from './camera.js';
import { movementPose, movementActivation, movementCycleSeconds, mixPoint } from './pose.js';
import { drawTrainer, drawHandDetail, handDetailPoints } from './trainer.js';
import { backBallCenter, drawEquipment, drawTowel } from './equipment.js';
import { drawSurface } from './surface.js';
import { motionArrows, drawArrow, targetArrows } from './motion-arrows.js';

/** @typedef {{cx:number,cy:number,radius:number}} HandLens */
const handEnvelopes = new Map();
const lastLens = new WeakMap();
const bothHands = new Set(['prayer-stretch','wrist-extensor-stretch','finger-block','wrist-press']);

// Pick the largest clear circle in the upper right. Sample both sides together
// so the inset stays in place as the hands travel through the repetition.
function handLens(canvas, move, camera, project, scale, width, height) {
  const motion = [move.pose, move.family, move.animation ?? move.motion, move.raisedSupport].join('/');
  const key = [motion,width,height,camera.yaw,camera.pitch,camera.centerY,camera.centerZ,
    camera.overviewY,camera.width,camera.height,camera.offsetX].join('/');
  const previous = lastLens.get(canvas);
  if (previous?.key === key) return previous.lens;
  if (!handEnvelopes.has(motion)) {
    const parts = [], period = movementCycleSeconds(move);
    for (let i = 0; i < 12; i++) {
      const pose = movementPose(move, i * period / 6);
      parts.push(...figureSegments(pose), [pose.arms[0].shoulder,pose.arms[1].shoulder,.066]);
      for (const arm of pose.arms) {
        const tip = mixPoint(arm.fingers[1][1],arm.fingers[2][1],.5);
        parts.push([arm.wrist, tip, .043]);
      }
    }
    handEnvelopes.set(motion,parts);
  }
  const segments = handEnvelopes.get(motion).map(([a,b,r]) => ({
    a:project(a), b:project(b), radius:r*scale + 4,
  }));
  const fits = ({cx,cy,radius}) => segments.every(({a,b,radius:thickness}) => {
    const dx = b[0]-a[0], dy = b[1]-a[1];
    const along = Math.max(0,Math.min(1,((cx-a[0])*dx+(cy-a[1])*dy)/(dx*dx+dy*dy || 1)));
    return (cx-a[0]-along*dx)**2+(cy-a[1]-along*dy)**2 >= (radius+thickness)**2;
  });
  const margin = Math.max(5,Math.min(12,.023*Math.min(width,height)));
  const desired = Math.min(.25*width,.39*height);
  const corner = (r,right,top) => ({
    cx:right ? width-margin-r : margin+r, cy:top ? margin+r : height-margin-r, radius:r,
  });
  let lens;
  const corners = isFloor(move.pose) ? [[true,true],[false,true]] :
    [[true,true],[true,false],[false,true],[false,false]];
  for (const [right,top] of corners) {
    let r = desired;
    while (r > 8 && !fits(corner(r,right,top))) r *= .96;
    if (!lens || r > lens.radius*1.22) lens = corner(r,right,top);
    if (lens.radius >= .80*desired) break;
  }
  lastLens.set(canvas,{key,lens});
  return lens;
}

// Frame the fitted skin and props in the main camera's orientation. A fixed
// minimum span preserves the change of size between an open hand and a fist.
function handZoom(project,scale,lens,pointGroups) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for (const points of pointGroups) for (const point of points) {
    const [x,y]=project(point);
    left=Math.min(left,x); right=Math.max(right,x); top=Math.min(top,y); bottom=Math.max(bottom,y);
  }
  const x=(left+right)/2, y=(top+bottom)/2;
  const reach = Math.max(.102*scale, .535*Math.hypot(right-left,bottom-top));
  const zoom=lens.radius/reach;
  return point => {
    const [u,v,z]=project(point);
    return [lens.cx+(u-x)*zoom,lens.cy+(v-y)*zoom,z];
  };
}

const isometric = new Set(['glute-squeeze', 'knee-squeeze', 'quad-set']);
/** @type {WeakMap<HTMLCanvasElement, import('./motion-arrows.js').ArrowClock>} */
const arrowClocks = new WeakMap();

// A squeeze or resisted press identifies a muscle or contact point. Aim a cue
// at that spot while the model holds its pose.
function cueTargets(move, pose, camera) {
  const effort = movementActivation(pose, move);
  if (effort) return effort.points;
  if (move.motion === 'ball-back') {
    const center = move.family === 'fixtures' ? fixtureBallCenter(pose, move.animation)
      : move.family === 'upper' ? upperBackBallCenter(pose)
      : move.family === 'lower' ? lowerBackBallCenter(pose, move) : backBallCenter(pose);
    return [center];
  }
  if (showsToeDetail(move)) return [pose.legs.find(l => l.s === pose.side).toe];
  if (move.family || !isometric.has(move.motion)) return [];
  if (move.motion === 'glute-squeeze') {
    const leg = pose.legs.find(l => l.s === (Math.sin(camera.yaw) > 0 ? -1 : 1));
    return [[leg.hip[0] + leg.s * .065, leg.hip[1] + .024, leg.hip[2] - .065]];
  }
  const quad = move.motion === 'quad-set';
  const legs = quad ? pose.legs.filter(l => l.s === pose.side) : pose.legs;
  return legs.map(l => {
    const point = mixPoint(l.hip, l.knee, quad ? .64 : .55);
    return [point[0] - (quad ? 0 : l.s * .045), point[1] + .033, point[2] + .014];
  });
}

/** `still` shows the arrows whole and unanimated, for motion-off views.
 * @param {HTMLCanvasElement} canvas
 * @param {import('./pose.js').Movement} move
 * @param {number} seconds @param {{location?:string,bed?:boolean,dark?:boolean,preview?:boolean,still?:boolean,camera?:import('./camera.js').Camera,cueOpacity?:number}} [options] */
export function renderMovement(canvas, move, seconds, options = {}) {
  move = movementAtLocation(move, options.location);
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixels = Math.round(width * ratio),
    rows = Math.round(height * ratio);
  if (canvas.width !== pixels || canvas.height !== rows) {
    canvas.width = pixels;
    canvas.height = rows;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const seated = move.pose === 'seated',
    floor = isFloor(move.pose);
  const handDetail = !options.preview && workingRegion(move) === 'hands' && width >= 230;
  const camera = options.camera ?? movementCamera(move, {zoom: false});
  const {scale, project} = cameraProjection(camera, width, height, width >= 230 && !options.preview);
  const pose = movementPose(move, seconds);
  const [sx, sy] = project([0, 0, floor ? 0.02 : seated ? 0.12 : 0.1]);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(scale * (floor ? 1.02 : seated ? 0.48 : 0.43), scale * (floor ? 0.12 : 0.075));
  const shade = ctx.createRadialGradient(0, 0, 0.12, 0, 0, 1);
  shade.addColorStop(0, options.dark ? 'rgba(0,0,0,.29)' : 'rgba(51,62,82,.20)');
  shade.addColorStop(1, 'rgba(51,62,82,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  const opacity = options.cueOpacity ?? 1, dark = options.dark ?? false;
  const cues = !options.preview && opacity > 0;
  const lens = cues && handDetail ? handLens(canvas,move,camera,project,scale,width,height) : null;
  let arrows = [];
  const targets = cues ? cueTargets(move, pose, camera) : [];
  if (targets.length) {
    arrows = targetArrows(targets, camera, project, width, height, options.still ? 1 : pose.activation);
  } else if (cues) {
    const shown = motionArrows(move, seconds, {still: options.still, previous: arrowClocks.get(canvas)});
    arrowClocks.set(canvas, shown.clock);
    arrows = shown.arrows;
  }
  drawSurface(ctx, width, height, project, (mesh) => {
    drawEquipment(mesh, pose, move, options.location, seconds, options.bed, camera.yaw);
    drawTrainer(mesh, pose, move);
    for (const arrow of arrows) drawArrow(mesh, arrow, {dark, opacity, camera});
  });
  if (lens) drawHandInset(ctx, move, pose, project, scale, width, height, lens, dark, seconds, opacity);
  if (cues && showsToeDetail(move)) drawToeDetail(ctx,move,pose,project,width,height,dark,opacity);
}

/** @param {CanvasRenderingContext2D} ctx @param {import('./pose.js').Movement} move @param {ReturnType<typeof movementPose>} pose @param {(p:number[])=>number[]} project @param {number} scale @param {number} width @param {number} height @param {HandLens} detail @param {boolean} dark @param {number} seconds @param {number} opacity */
function drawHandInset(ctx, move, pose, project, scale, width, height, detail, dark, seconds, opacity) {
  const arm = pose.arms[pose.side === 1 ? 1 : 0];
  const [x, y] = project(arm.palm);
  const ink = dark ? '#ffcd84' : '#8b4e22';
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineWidth = Math.max(1.25, scale * 0.006);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const {radius,cx,cy} = detail;
  const distance = Math.hypot(x-cx,y-cy) || 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(cx+(x-cx)*radius/distance,cy+(y-cy)*radius/distance);
  ctx.globalAlpha = 0.55 * opacity;
  ctx.stroke();
  ctx.globalAlpha = opacity;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = dark ? '#1d2635' : '#f8fafd';
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.clip();
  const paired = move.motion === 'wrist-stretch' || bothHands.has(move.animation);
  const points = [handDetailPoints(pose.side)];
  if (paired) points.push(handDetailPoints(-pose.side));
  const surfaces = [];
  // The same generated prop geometry sets the framing and is then painted.
  const props = {surface(rings,color) {
    points.push(...rings);
    surfaces.push({rings,color});
  }};
  if (move.motion === 'towel-grip') drawTowel(props,arm.palm);
  if (move.animation === 'wrist-lift-bottle') drawBottle(props,arm);
  if (move.family === 'hand-neck') drawHandNeckProps(props,pose,move,seconds);
  drawSurface(ctx,width,height,handZoom(project,scale,detail,points),mesh => {
    drawHandDetail(mesh,pose.side);
    if (paired) drawHandDetail(mesh,-pose.side);
    for (const {rings,color} of surfaces) mesh.surface(rings,color);
  });
  ctx.restore();
  ctx.restore();
}

// Keep the hand inset clear of the posed limbs.
function figureSegments(pose) {
  const pelvis = mixPoint(pose.legs[0].hip, pose.legs[1].hip, 0.5);
  const parts = [[pose.crown, pose.neck, 0.083], [pose.neck, pelvis, 0.15]];
  for (const arm of pose.arms)
    parts.push([arm.shoulder, arm.elbow, 0.064], [arm.elbow, arm.palm, 0.053]);
  for (const leg of pose.legs)
    parts.push([leg.hip, leg.knee, 0.079], [leg.knee, leg.ankle, 0.056], [leg.ankle, leg.toe, 0.044]);
  return parts;
}
