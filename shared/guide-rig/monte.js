/* Monte: selected M06 oval head, larger single eye and discreet shoulder roots. */
(function (global) {
  'use strict';
  const C = { ivory: '#f9e6d3', charcoal: '#2d2e35', pink: '#f28c88', red: '#bd3849', gold: '#e2ab28', iris: '#b9bf48', toe: '#c6a38b', mouth: '#654a3c' };
  const paths = new Map();
  const path = d => { if (!paths.has(d)) paths.set(d, new global.Path2D(d)); return paths.get(d); };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const mix = (a, b, t) => a + (b - a) * t;
  // One continuous crown-to-eye marking: a shallow cream indentation softens
  // the brow edge while the pale missing-eye cheek stays open.
  const PATCH='M73.822889 69C79.071386 63 99 63 109 66C112 67 114 64 117 64C121 64 123 69 124 75C126 85 124 91 128 98C134 108 148 112 160 111C169 111 178.419775 107 179.282322 102L240 102L240 79L175 79C170.541782 66.555556 158.652893 58.259259 144.287114 54.111111C129.921335 49.962963 113.078665 49.962963 98.712886 54.111111C88.618404 57.025914 79.746893 61.988877 73.822889 69Z';
  // The M1 side view opens a cream brow/bridge ahead of the natural eye.
  // Matching commands keep this one material boundary continuous through yaw.
  const PROFILE_PATCH='M73.822889 69C79.071386 63 99 63 109 66C112 67 114 64 117 64C129 64 140 68 142 75C143 85 142 92 144 98C148 108 156 112 166 109C171 108 178.764794 105 179.282322 102L240 102L240 79L175 79C170.541782 66.555556 158.652893 58.259259 144.287114 54.111111C129.921335 49.962963 113.078665 49.962963 98.712886 54.111111C88.618404 57.025914 79.746893 61.988877 73.822889 69Z';
  const EAR_LEFT=[68,79,64,65,64,47,69,32,72,22,76,21,82,26,92,33,101,46,108,53];
  const EAR_RIGHT=[131,52,142,39,155,25,164,23,171,21,176,39,177,55,178,64,177,72,175,79];
  const EAR_PINK_LEFT=[73,74,71,59,72,43,76,34,76.6,32.5,77.8,32,79,33,88,39,96,50,101,58];
  const EAR_PINK_RIGHT=[143,57,150,45,158,36,164,33,165.5,32,166.8,32.3,167.5,34.2,172,45,173,60,171,75];
  const EAR_ROOTS={Left:{x:88,y:66},Right:{x:153,y:65.5}};
  // One smooth crown arc, subdivided only to keep the surface sampling dense.
  const FACE='M68 79C72.458218 66.555556 84.347107 58.259259 98.712886 54.111111C113.078665 49.962963 129.921335 49.962963 144.287114 54.111111C158.652893 58.259259 170.541782 66.555556 175 79C181 90 182 103 174 115C164 130 141 135 120 135C100 135 78 130 68 117C61 108 61 93 68 79Z';
  const HEAD_DEPTH=37.8;
  let model,coatModel;
  const createSurface=rimSnap=>global.GuideCatHead.create({face:FACE,cx:120,top:51,bottom:135,depth:HEAD_DEPTH,minimumRadius:.875,rimSnap});
  const headSurface=()=>model||(model=createSurface());
  // The coat keeps continuous side-rim coordinates; facial features and ear
  // attachments retain their existing projection on the same head geometry.
  const coatSurface=()=>coatModel||(coatModel=createSurface(1));
  // The front curve meets the true side rim with its tangent aligned to the
  // returning cap, so neither side acquires a flat ledge during a turn.
  const CAP_PATTERN={left:18/84,right:51/84,back:.50,round:1,leftBow:.0752,rightBow:.0085};
  const MUZZLE={x:120,y:116,rx:16.5,ry:16,z:25*HEAD_DEPTH/35,rz:31*HEAD_DEPTH/35};
  // Keep the turned muzzle behind the smooth cheek boundary instead of
  // intersecting that boundary with the top of the pale muzzle ellipse.
  const muzzleShape=yaw=>{const turn=Math.sin(yaw*Math.PI/2);return{...MUZZLE,y:MUZZLE.y+5*turn**2+6*turn**4};};
  const OPEN_EYE = [-14.5,3,-10.5,-7.5,-3.3,-12.5,4.4,-10.5,9.5,-10,13.6,-6.5,14.5,-2,11.5,5.9,4.9,10.6,-2.5,10.1,-7.7,9.6,-12,6.9,-14.5,3];
  // Fixed source samples; changing eye openings and gaze are projected directly
  // instead of accumulating a new cached path string on every animation frame.
  const PSYCHIC_APERTURE=Array.from({length:98},(_,i)=>{
    const half=i>=49,t=(i%49)/48,u=1-t,x=-20*u*u*u-42*u*u*t+42*u*t*t+20*t*t*t;
    return{x:half?-x:x,y:(half?1:-1)*42*u*t};
  });
  const PSYCHIC_RING=Array.from({length:96},(_,i)=>({x:Math.cos(i*Math.PI/48),y:Math.sin(i*Math.PI/48)}));
  const BOLT = 'M1 1L19 12L10 18L23 28L21 31L26 36L17 32L20 28L0 19L9 12Z';
  const SMALL_BOLT = 'M0 8L15.4 0L12.4 10.4H24.4L11.6 25L15 14.8L6.8 15L9 8.2Z';

  const base = {
    lift: 0, compact: 0, chestRound: 0, headTilt: 0, yaw: 0, earFlat: 0,
    shoulderLeftX: 94, shoulderLeftY: 146, shoulderRightX: 146, shoulderRightY: 146,
    elbowLeftX: 101, elbowLeftY: 180, wristLeftX: 106, wristLeftY: 218,
    elbowRightX: 139, elbowRightY: 180, wristRightX: 134, wristRightY: 218,
    pawLeftAngle: 7.5, pawRightAngle: -7.5, pawLeftWidth: 11, pawRightWidth: 11,
    pawLeftHeight: 10, pawRightHeight: 10,
    padLeft: 0, padRight: 0,
    footLeftX: 85, footLeftY: 220, footRightX: 155, footRightY: 220,
    footLeftAngle: 0, footRightAngle: 0,
    tailC1X: 175, tailC1Y: 203, tailC2X: 185, tailC2Y: 184, tailMidX: 182, tailMidY: 170,
    tailC3X: 181, tailC3Y: 158, tailC4X: 177, tailC4Y: 150, tailTipX: 175, tailTipY: 145,
    eyeOpen: 1, eyeSmile: 1, gazeX: 0, gazeY: 0, pupilScale: 1,
    psychic: 0, psychicGazeX: 0, psychicGazeY: 0
  };
  const make = overrides => Object.assign({}, base, overrides);
  const states = {
    idle: make(),
    airplane: make({earFlat:1}),
    point: make({ elbowRightX: 176, elbowRightY: 158, wristRightX: 207, wristRightY: 146, pawRightAngle: 0, pawRightWidth: 10, pawRightHeight: 10 }),
    happy: make({ eyeOpen: 0, eyeSmile: 1 }),
    leap: make({ lift: -10, compact: 1, chestRound: 1,
      elbowLeftX: 77, elbowLeftY: 174, wristLeftX: 86, wristLeftY: 148,
      elbowRightX: 163, elbowRightY: 174, wristRightX: 154, wristRightY: 148,
      pawLeftAngle: 0, pawRightAngle: 0,
      footLeftX: 108, footLeftY: 206, footRightX: 133, footRightY: 206,
      tailC1X: 172, tailC1Y: 190, tailC2X: 184, tailC2Y: 178, tailMidX: 183, tailMidY: 167,
      tailC3X: 183, tailC3Y: 160, tailC4X: 180, tailC4Y: 156, tailTipX: 179, tailTipY: 156 }),
    wave: make({ elbowRightX: 178, elbowRightY: 156, wristRightX: 191, wristRightY: 118, pawRightAngle: 0, pawRightWidth: 10.5, pawRightHeight: 11.5, padRight: 1 }),
    curious: make({ elbowRightX: 172, elbowRightY: 165, wristRightX: 159, wristRightY: 141, pawRightAngle: 8, gazeX: .75, gazeY: -.25, headTilt: -3 }),
    think: make({ elbowRightX: 175, elbowRightY: 168, wristRightX: 143, wristRightY: 137, pawRightAngle: 8, pawRightWidth: 9, pawRightHeight: 10, gazeX: -.5, gazeY: -.4 }),
    rest: make({ eyeOpen: .42, eyeSmile: .35,
      tailC1X: 172, tailC1Y: 218, tailC2X: 191, tailC2Y: 215, tailMidX: 185, tailMidY: 202,
      tailC3X: 181, tailC3Y: 194, tailC4X: 175, tailC4Y: 198, tailTipX: 180, tailTipY: 204 }),
    celebrate: make({ chestRound: 1, eyeOpen: 0, eyeSmile: 1,
      elbowLeftX: 62, elbowLeftY: 156, wristLeftX: 49, wristLeftY: 118,
      elbowRightX: 178, elbowRightY: 156, wristRightX: 191, wristRightY: 118,
      pawLeftAngle: 0, pawRightAngle: 0, pawLeftWidth: 10.5, pawRightWidth: 10.5, pawLeftHeight: 11.5, pawRightHeight: 11.5, padLeft: 1, padRight: 1 }),
    psychic: make({ eyeOpen: 0, eyeSmile: -0.4, psychic: 1 })
  };
  const directions = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], 'up-left': [-1, -1], 'up-right': [1, -1], 'down-left': [-1, 1], 'down-right': [1, 1] };
  for (const [name, gaze] of Object.entries(directions)) states['look-' + name] = make({ gazeX: gaze[0], gazeY: gaze[1] });
  states.blink = make({ eyeOpen: 0, eyeSmile: 0 });
  states.sleepy = make({ eyeOpen: .42, eyeSmile: .35 });
  states.surprised = make({ pupilScale: .72 });
  states['head-three-quarter-left']=make({yaw:-.6});
  states['head-three-quarter-right']=make({yaw:.6});
  states['head-profile-left']=make({yaw:-1});
  states['head-profile-right']=make({yaw:1});
  for (const [name, gaze] of Object.entries(directions)) states['psychic-look-' + name] = Object.assign({}, states.psychic, { psychicGazeX: gaze[0], psychicGazeY: gaze[1] });
  const order = ['idle', 'point', 'happy', 'leap', 'wave', 'airplane', 'curious', 'think', 'rest', 'celebrate', 'psychic', ...Object.keys(directions).map(n => 'look-' + n), 'blink', 'sleepy', 'surprised', 'head-three-quarter-left', 'head-three-quarter-right', 'head-profile-left', 'head-profile-right', ...Object.keys(directions).map(n => 'psychic-look-' + n)];
  const labels = Object.fromEntries(order.map(id => [id, id.replace(/^psychic-look-/, 'Psychic gaze ').replace(/^look-/, 'Look ').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())]));
  labels.airplane='Airplane ears';

  function fill(ctx, d, color) { ctx.fillStyle = color; ctx.fill(path(d)); }
  function gradient(ctx,x0,y0,x1,y1,colors){
    const paint=ctx.createLinearGradient(x0,y0,x1,y1);
    colors.forEach((color,i)=>paint.addColorStop(i/(colors.length-1),color));
    return paint;
  }
  function bodyPaints(ctx){
    return {
      dark:gradient(ctx,70,132,173,225,['#414149','#34353d',C.charcoal]),
      light:gradient(ctx,87,138,153,228,['#fff0df',C.ivory,'#ecd5bf']),
      collar:gradient(ctx,94,127,147,144,['#cf4d59',C.red,'#a42e3f']),
      gold:gradient(ctx,114,140,127,157,['#f9cd60',C.gold,'#bf871c'])
    };
  }
  function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(.001, rx), Math.max(.001, ry), angle, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  }
  function line(ctx, ax, ay, bx, by, width, color) {
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.strokeStyle = color; ctx.stroke();
  }
  // Match Carlo's shoulder, elbow and wrist thickness on the shared 240-unit
  // canvas. The rounded wrist end sits inside Monte's unchanged paw shape.
  const FORELEG = { shoulder:27.2, elbow:24.4, wrist:19.6, wristInset:4.5 };
  function taperedLimbPath(ax,ay,bx,by,widthA,widthB,bend){
    const p=new global.Path2D(),dx=bx-ax,dy=by-ay,length=Math.hypot(dx,dy);
    if(length<.001){p.arc(ax,ay,widthA/2,0,Math.PI*2);p.closePath();return p;}
    const ux=dx/length,uy=dy/length,nx=-uy,ny=ux;
    const ra=widthA/2,rb=widthB/2,rm=(ra+rb)/2;
    const cx=(ax+bx)/2+nx*bend,cy=(ay+by)/2+ny*bend,k=.55228475;
    p.moveTo(ax+nx*ra,ay+ny*ra);
    p.quadraticCurveTo(cx+nx*rm,cy+ny*rm,bx+nx*rb,by+ny*rb);
    p.bezierCurveTo(bx+nx*rb+ux*rb*k,by+ny*rb+uy*rb*k,bx+ux*rb+nx*rb*k,by+uy*rb+ny*rb*k,bx+ux*rb,by+uy*rb);
    p.bezierCurveTo(bx+ux*rb-nx*rb*k,by+uy*rb-ny*rb*k,bx-nx*rb+ux*rb*k,by-ny*rb+uy*rb*k,bx-nx*rb,by-ny*rb);
    p.quadraticCurveTo(cx-nx*rm,cy-ny*rm,ax-nx*ra,ay-ny*ra);
    p.bezierCurveTo(ax-nx*ra-ux*ra*k,ay-ny*ra-uy*ra*k,ax-ux*ra-nx*ra*k,ay-uy*ra-ny*ra*k,ax-ux*ra,ay-uy*ra);
    p.bezierCurveTo(ax-ux*ra+nx*ra*k,ay-uy*ra+ny*ra*k,ax+nx*ra-ux*ra*k,ay+ny*ra-uy*ra*k,ax+nx*ra,ay+ny*ra);
    p.closePath();return p;
  }
  function forelegPath(s,side,part){
    const sx=s['shoulder'+side+'X'],sy=s['shoulder'+side+'Y'],ex=s['elbow'+side+'X'],ey=s['elbow'+side+'Y'];
    if(part==='upper')return taperedLimbPath(sx,sy,ex,ey,FORELEG.shoulder,FORELEG.elbow,side==='Left'?-.6:.6);
    const wx=s['wrist'+side+'X'],wy=s['wrist'+side+'Y'],length=Math.max(.001,Math.hypot(wx-ex,wy-ey));
    return taperedLimbPath(ex,ey,wx-(wx-ex)/length*FORELEG.wristInset,wy-(wy-ey)/length*FORELEG.wristInset,FORELEG.elbow,FORELEG.wrist,0);
  }
  function upperArm(ctx, s, side, paints) {
    const sx = s['shoulder' + side + 'X'], sy = s['shoulder' + side + 'Y'];
    const ex = s['elbow' + side + 'X'], ey = s['elbow' + side + 'Y'];
    // The complete upper foreleg remains visible in front of the bib.
    const contour=forelegPath(s,side,'upper');ctx.fillStyle=paints.light;ctx.fill(contour);
    // The narrow crescent follows the exact rounded root and tapered outer edge.
    // Its inset varies smoothly to zero at both ends in the moving arm frame.
    const dx=ex-sx,dy=ey-sy,length=Math.max(.001,Math.hypot(dx,dy)),ux=dx/length,uy=dy/length;
    const sideSign=side==='Left'?1:-1,ra=FORELEG.shoulder/2,rb=FORELEG.elbow/2,k=.55228475,edge=[];
    for(let i=0;i<=16;i++){
      const t=.28+.72*i/16,v=1-t;
      edge.push({a:-ra*(v*v*v+3*v*v*t+3*k*v*t*t),r:ra*(3*k*v*v*t+3*v*t*t+t*t*t)});
    }
    for(let i=1;i<=16;i++){
      const t=.32*i/16;
      edge.push({a:length*t,r:ra+(rb-ra)*t-1.2*t*(1-t)});
    }
    let distance=0;
    for(let i=0;i<edge.length;i++){
      const p=edge[i],before=edge[Math.max(0,i-1)],after=edge[Math.min(edge.length-1,i+1)];
      if(i)distance+=Math.hypot(p.a-before.a,p.r-before.r);
      const da=after.a-before.a,dr=after.r-before.r,n=Math.max(.001,Math.hypot(da,dr));
      p.distance=distance;p.na=-dr/n;p.nr=da/n;
    }
    const point=(p,inset)=>{
      const a=p.a+p.na*inset,r=(p.r+p.nr*inset)*sideSign;
      return [sx+ux*a-uy*r,sy+uy*a+ux*r];
    };
    ctx.save();ctx.clip(contour);ctx.beginPath();
    edge.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...point(p,.3)));
    for(let i=edge.length-1;i>=0;i--){const p=edge[i];ctx.lineTo(...point(p,-4*Math.sin(Math.PI*p.distance/distance)**2));}
    ctx.closePath();ctx.fillStyle=paints.dark;ctx.fill();ctx.restore();
  }
  function forearm(ctx, s, side, paints) {
    const ex = s['elbow' + side + 'X'], ey = s['elbow' + side + 'Y'];
    const wx = s['wrist' + side + 'X'], wy = s['wrist' + side + 'Y'];
    // Ivory fur belongs to the whole lower foreleg in every pose. The elbow
    // and wrist carry that fixed material; only their position and bend move.
    // Draw in front of the bib so a raised foreleg cannot be cut by the torso.
    ctx.fillStyle=paints.light;ctx.fill(forelegPath(s,side,'fore'));
  }
  function pawRotation(s,side){
    return Math.atan2(s['wrist'+side+'Y']-s['elbow'+side+'Y'],s['wrist'+side+'X']-s['elbow'+side+'X'])-Math.PI/2+s['paw'+side+'Angle']*Math.PI/180;
  }
  function paw(ctx, s, side) {
    ctx.save(); ctx.translate(s['wrist' + side + 'X'], s['wrist' + side + 'Y']);
    const angle=pawRotation(s,side);
    ctx.rotate(angle);
    const w = s['paw' + side + 'Width'], h = s['paw' + side + 'Height'];
    const lx=Math.cos(angle)+Math.sin(angle),ly=Math.cos(angle)-Math.sin(angle);
    const paint=gradient(ctx,-lx*w,-ly*h,lx*w,ly*h,['#fff1dd',C.ivory,'#e8d1b6']);
    ctx.beginPath();ctx.moveTo(-w*.9,-h*.35);
    ctx.bezierCurveTo(-w*.9,-h*.92,-w*.25,-h*1.08,w*.45,-h*.86);
    ctx.bezierCurveTo(w*1.05,-h*.7,w*1.08,h*.2,w*.8,h*.65);
    ctx.bezierCurveTo(w*.45,h*1.05,-w*.55,h*1.04,-w*.88,h*.55);
    ctx.bezierCurveTo(-w*1.08,h*.25,-w*1.03,-h*.05,-w*.9,-h*.35);
    ctx.closePath();ctx.fillStyle=paint;ctx.fill();
    const pad = clamp(s['pad' + side], 0, 1);
    const alpha=ctx.globalAlpha;ctx.globalAlpha=alpha*(1-pad)*.82;
    ctx.beginPath();ctx.moveTo(-3.7,3);ctx.quadraticCurveTo(-4.8,5.3,-3.5,h-1.1);ctx.moveTo(3,3.2);ctx.quadraticCurveTo(2,5.5,3.1,h-1.1);
    ctx.lineWidth=1.4;ctx.lineCap='round';ctx.strokeStyle='#b5967e';ctx.stroke();
    ctx.globalAlpha=alpha*pad;
    fill(ctx,'M-4.6 1C-5.2-2.2-2.7-5.1 .2-4.5C3.8-5.1 6-1.8 4.6 1.4C3.6 4.6-3.2 5-4.6 1Z',gradient(ctx,-4,-5,4,5,['#f5aba3',C.pink,'#d8787a']));
    ctx.restore();
  }
  function torso(ctx, s, paints) {
    const t = clamp(s.compact, 0, 1);
    const a = [96,134, 88,149,84,164,77,177, 68,193,65,207,75,218, 84,228,101,228,120,228, 141,228,157,226,165,217, 174,204,170,191,162,176, 156,163,153,148,147,134];
    const b = [96,134, 87,148,82,164,79,177, 78,194,82,204,96,207, 103,208,111,208,120,208, 132,208,151,206,158,198, 164,188,159,169,154,157, 151,147,149,140,146,134];
    const p=new global.Path2D();p.moveTo(mix(a[0],b[0],t),mix(a[1],b[1],t));
    for(let i=2;i<a.length;i+=6)p.bezierCurveTo(...a.slice(i,i+6).map((n,j)=>mix(n,b[i+j],t)));
    p.closePath();ctx.fillStyle=paints.dark;ctx.fill(p);return p;
  }
  function armContact(ctx,s,body,paints){
    const transform=ctx.getTransform(),scale=Math.hypot(transform.a,transform.b);
    ctx.save();ctx.clip(body);ctx.shadowColor='rgba(82,58,39,.42)';ctx.shadowBlur=3*scale;
    // Cast one shadow from the complete, actual limb silhouette. Matching the
    // source to the wider foreleg preserves chest separation without an elbow ring.
    ctx.fillStyle=paints.light;
    for(const side of ['Left','Right']){
      const inward=side==='Left'?2.5:-2.5;
      ctx.shadowOffsetX=transform.a*inward+transform.c*1.4;ctx.shadowOffsetY=transform.b*inward+transform.d*1.4;
      ctx.globalAlpha=.58+.20*clamp((216-s['wrist'+side+'Y'])/65,0,1);
      const arm=forelegPath(s,side,'upper');arm.addPath(forelegPath(s,side,'fore'));ctx.fillStyle=paints.light;ctx.fill(arm);
      ellipse(ctx,s['wrist'+side+'X'],s['wrist'+side+'Y'],s['paw'+side+'Width']*.94,s['paw'+side+'Height']*.94,'rgba(92,65,47,.14)',pawRotation(s,side));
    }
    ctx.restore();
  }
  function chest(ctx, s, paints, body) {
    // This fixed fur pattern belongs to the torso. Arm height and gesture
    // channels never reshape it; a compact body compresses the whole pattern
    // with the torso's top-to-bottom span instead of retracting its lower edge.
    const compact=clamp(s.compact,0,1),scale=(94-20*compact)/94;
    const y=value=>134+(value-134)*scale;
    const p=[99,135,111,141,133,141,143,135,152,148,152,165,147,183,144,202,135,220,120,220,105,220,96,202,93,183,89,165,91,147,99,135];
    ctx.save();ctx.clip(body);ctx.beginPath();ctx.moveTo(p[0],y(p[1]));
    for(let i=2;i<p.length;i+=6)ctx.bezierCurveTo(p[i],y(p[i+1]),p[i+2],y(p[i+3]),p[i+4],y(p[i+5]));
    ctx.closePath();ctx.fillStyle=paints.light;ctx.fill();ctx.restore();
  }
  function eyeAperture(ctx,strength,smile,psychic){
    ctx.beginPath();
    if(psychic){
      ctx.moveTo(-20,0);ctx.bezierCurveTo(-14,-14*strength,14,-14*strength,20,0);
      ctx.bezierCurveTo(14,14*strength,-14,14*strength,-20,0);
    }else{
      // The two halves meet on the same curved eyelid when closed. Interpolating
      // matching cubic controls preserves a soft outline through every blink.
      const low=2-5*smile,side=2-(10/3)*smile;
      const closed=[-13,2,-8.666666667,side,-4.3,low,0,low,4.3,low,8.666666667,side,13,2,8.666666667,side,4.3,low,0,low,-4.3,low,-8.666666667,side,-13,2];
      const shape=closed.map((n,i)=>mix(n,OPEN_EYE[i],strength));
      ctx.moveTo(shape[0],shape[1]);for(let i=2;i<shape.length;i+=6)ctx.bezierCurveTo(...shape.slice(i,i+6));
    }
    ctx.closePath();
  }
  function eye(ctx, s, psychic) {
    const strength=psychic?clamp(s.psychic,0,1):clamp(s.eyeOpen,0,1);
    ctx.save();ctx.translate(psychic?120:145,psychic?76.5:90);
    if(strength>.0001){
      ctx.save();eyeAperture(ctx,strength,s.eyeSmile,psychic);ctx.clip();
      ctx.fillStyle=psychic?gradient(ctx,-18,-9,18,10,['#e0bdff','#cda4f4','#b58be5']):gradient(ctx,-10,-12,12,12,['#d4d765',C.iris,'#a4ab3d']);
      ctx.fillRect(-24,-18,48,36);
      ctx.translate((psychic?s.psychicGazeX:s.gazeX)*(psychic?2.5:3),(psychic?s.psychicGazeY:s.gazeY)*(psychic?2:2.5));
      ctx.scale(s.pupilScale,s.pupilScale);
      if(psychic){ellipse(ctx,0,0,10.4,10.4,gradient(ctx,-7,-9,8,9,['#a83bf0','#7d00d5','#6508a5']));ellipse(ctx,0,.2,5.1,5.1,'#3d096c');ellipse(ctx,3.2,-4.9,2.35,2.35,'#fff');}
      else{ellipse(ctx,-2.5,-.2,6.6,8.6,'#25271d');ellipse(ctx,-.4,-5.1,2.3,2.3,'#fff');}
      ctx.restore();
    }
    if(!psychic){
      ctx.globalAlpha*=clamp(1-strength/.12,0,1);ctx.beginPath();ctx.moveTo(-13,2);ctx.quadraticCurveTo(0,2-10*s.eyeSmile,13,2);
      ctx.strokeStyle='#17191f';ctx.lineWidth=2.8;ctx.lineCap='round';ctx.stroke();
    }
    ctx.restore();
  }
  function psychicAperture(yaw,strength=1){
    return headSurface().projectPolygon(PSYCHIC_APERTURE.map(p=>({x:120+p.x,y:76.5+p.y*strength})),yaw);
  }
  function polygonPath(points){
    const p=new global.Path2D();points.forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();return p;
  }
  function surfacePsychicEye(ctx,s,yaw){
    const strength=clamp(s.psychic,0,1);if(strength<=.0001)return;
    const m=headSurface(),aperture=polygonPath(psychicAperture(yaw,strength));
    const gx=s.psychicGazeX*2.5,gy=s.psychicGazeY*2,scale=s.pupilScale;
    const surfacePaint=(x0,y0,x1,y1,colors)=>{
      const a=m.project(x0,y0,yaw),b=m.project(x1,y1,yaw);return gradient(ctx,a.x,a.y,b.x,b.y,colors);
    };
    const circle=(x,y,r,color)=>{
      const center={x:120+gx+x*scale,y:76.5+gy+y*scale},radius=r*scale;
      const points=PSYCHIC_RING.map(p=>({x:center.x+p.x*radius,y:center.y+p.y*radius}));
      ctx.fillStyle=color;ctx.fill(polygonPath(m.projectPolygon(points,yaw)));
    };
    ctx.save();ctx.clip(aperture);
    ctx.fillStyle=surfacePaint(102,67.5,138,86.5,['#e0bdff','#cda4f4','#b58be5']);ctx.fillRect(0,0,240,240);
    circle(0,0,10.4,surfacePaint(120+gx-7*scale,76.5+gy-9*scale,120+gx+8*scale,76.5+gy+9*scale,['#a83bf0','#7d00d5','#6508a5']));
    circle(0,.2,5.1,'#3d096c');circle(3.2,-4.9,2.35,'#fff');ctx.restore();
  }
  function earPoint(x,y,side,flat,attached=false){
    const left=side==='Left',root=EAR_ROOTS[side];
    // The attachment line and its tangent remain on the same connected head.
    // Above that short flexible root, the existing pinna rotates as one piece.
    const distance=left?(-26*(x-68)-40*(y-79))/Math.hypot(26,40):(27*(x-131)-44*(y-52))/Math.hypot(27,44);
    const t=clamp(distance/20,0,1),weight=t*t*(3-2*t);
    const angle=82*Math.PI/180*flat*(attached?0:weight),c=Math.cos(angle),n=Math.sin(angle),dy=y-root.y;
    // Orthographic projection of a backward rotation about the rooted X axis.
    // Negative Z is behind the skull; the projected height foreshortens while
    // the material pinna keeps its length. The short root remains flexible.
    return{x,y:root.y+dy*c,z:dy*n};
  }
  function earCurves(p,coords,side,flat,outer){
    for(let i=2;i<coords.length;i+=6){
      const points=[];for(let j=0;j<6;j+=2){const fixed=outer&&((i===2&&j===0)||(i===coords.length-6&&j===2));const q=earPoint(coords[i+j],coords[i+j+1],side,flat,fixed);points.push(q.x,q.y);}
      p.bezierCurveTo(...points);
    }
  }
  function headOutline(flat){
    const p=new global.Path2D();p.moveTo(68,79);earCurves(p,EAR_LEFT,'Left',flat,true);
    p.bezierCurveTo(116,51,124,51,131,52);earCurves(p,EAR_RIGHT,'Right',flat,true);
    p.bezierCurveTo(181,90,182,103,174,115);p.bezierCurveTo(164,130,141,135,120,135);
    p.bezierCurveTo(100,135,78,130,68,117);p.bezierCurveTo(61,108,61,93,68,79);p.closePath();return p;
  }
  function innerEar(side,flat){
    const coords=side==='Left'?EAR_PINK_LEFT:EAR_PINK_RIGHT,p=new global.Path2D(),first=earPoint(coords[0],coords[1],side,flat);
    p.moveTo(first.x,first.y);earCurves(p,coords,side,flat,false);p.closePath();return p;
  }
  function earGeometry(s,side){
    side=side===-1?'Left':side===1?'Right':side;
    if(side!=='Left'&&side!=='Right')throw new TypeError('Ear side must be Left, Right, -1 or 1.');
    // The tracked tip is the original crest's material point on its cubic.
    const coords=side==='Left'?[69,32,72,22,76,21,82,26]:[164,23,171,21,176,39,177,55];
    const t=side==='Left'?(18-Math.sqrt(204))/6:(120-Math.sqrt(12816))/132,u=1-t;
    const localTip={x:u*u*u*coords[0]+3*u*u*t*coords[2]+3*u*t*t*coords[4]+t*t*t*coords[6],y:u*u*u*coords[1]+3*u*u*t*coords[3]+3*u*t*t*coords[5]+t*t*t*coords[7]};
    const flat=clamp(s.earFlat,0,1),tip=earPoint(localTip.x,localTip.y,side,flat),root=EAR_ROOTS[side],angle=s.headTilt*Math.PI/180,c=Math.cos(angle),n=Math.sin(angle);
    const world=p=>({x:120+(p.x-120)*c-(p.y-126)*n,y:126+(p.x-120)*n+(p.y-126)*c+s.lift});
    const coordinates=turnedEarCoordinates(side,flat,s.yaw||0),base={x:(coordinates[0]+coordinates[coordinates.length-2])/2,y:(coordinates[1]+coordinates[coordinates.length-1])/2};
    let crest={x:coordinates[0],y:coordinates[1]};
    for(let i=2;i<coordinates.length;i+=6)for(let n=0;n<=48;n++){
      const t=n/48,u=1-t,x=u*u*u*coordinates[i-2]+3*u*u*t*coordinates[i]+3*u*t*t*coordinates[i+2]+t*t*t*coordinates[i+4],y=u*u*u*coordinates[i-1]+3*u*u*t*coordinates[i+1]+3*u*t*t*coordinates[i+3]+t*t*t*coordinates[i+5];
      if(y<crest.y)crest={x,y};
    }
    return{frame:'canvas coordinates after head tilt and lift',depthFrame:'head-local 240-unit coordinates; negative Z is behind the skull',projection:'authored pinna profiles blended with the turning crown, then head tilt and lift',side,
      yaw:clamp(s.yaw||0,-1,1),root:world(base),tip:world(crest),root3D:{...root,z:0},tip3D:tip,angle:82*Math.PI/180*flat};
  }
  function earProjectedPoint(x,y,side,flat,yaw,attached=false){
    const original={x,y},p=earPoint(x,y,side,flat,attached),root=EAR_ROOTS[side];
    // The retracted pinna curls around the rear crown instead of projecting
    // as a long straight spear in profile. Its visible frontal hinge is fixed.
    p.y+=Math.max(0,root.y-y)*.28*flat*Math.sin(yaw*Math.PI/2)**2;
    p.z*=1-.78*flat;
    return headSurface().ear(p,original,side,root,yaw,0,attached);
  }
  function turnedEarCoordinates(side,flat,yaw,pink=false){
    const coords=pink?(side==='Left'?EAR_PINK_LEFT:EAR_PINK_RIGHT):(side==='Left'?EAR_LEFT:EAR_RIGHT),sn=Math.sin(yaw*Math.PI/2),sign=sn<0?-1:1,blend=sn*sn;
    // A side-on pinna is a broad triangle rooted across the crown, with its
    // point swept toward the back. Matching cubic topology keeps the whole
    // outline coherent as the authored front turns into this profile.
    let profile=pink?[[-.44,.39],[-.44,.03],[-.35,-.35],[-.25,-.56],[-.22,-.61],[-.18,-.59],[-.14,-.52],[.02,-.25],[.25,.12],[.36,.30]]:
      [[-.64,.75],[-.66,.28],[-.49,-.42],[-.31,-.78],[-.28,-.85],[-.21,-.83],[-.16,-.74],[.08,-.37],[.38,.14],[.60,.39]];
    if(sign<0)profile=profile.slice().reverse();
    const near=(side==='Left'?-1:1)*sign<0,scale=near?1:.76,out=[];
    for(let i=0;i<coords.length;i+=2){
      const attached=!pink&&(i===0||i===coords.length-2),q=earProjectedPoint(coords[i],coords[i+1],side,flat,yaw,attached);
      let [u,v]=profile[i/2];const fold=Math.max(0,.47-v);u-=fold*.52*flat;v+=fold*.80*flat;
      u*=scale;v=.60+(v-.60)*scale;
      out.push(mix(q.x,120+sign*HEAD_DEPTH*u,blend),mix(q.y,51+35*v,blend));
    }
    return out;
  }
  function turnedEar(side,flat,yaw,pink=false){
    const coords=turnedEarCoordinates(side,flat,yaw,pink),p=new global.Path2D();p.moveTo(coords[0],coords[1]);
    for(let i=2;i<coords.length;i+=6)p.bezierCurveTo(...coords.slice(i,i+6));
    p.closePath();return p;
  }
  function earInnerBase(flat,yaw){
    const a=turnedEarCoordinates('Left',flat,yaw),point=i=>({x:a[i*2],y:a[i*2+1]}),lerp=(p,q,t)=>({x:mix(p.x,q.x,t),y:mix(p.y,q.y,t)});
    // A curved inner-root marking follows the same pinna controls as the ear.
    // The outer pale rim remains open, and the marking rises toward midline.
    const t=.35,p0=point(6),p1=point(7),p2=point(8),p3=point(9),a1=lerp(p0,p1,t),b1=lerp(p1,p2,t),c1=lerp(p2,p3,t),a2=lerp(a1,b1,t),b2=lerp(b1,c1,t),start=lerp(a2,b2,t);
    const base=lerp(point(0),p3,.45),lower=lerp(base,p3,.65),upper=lerp(start,p3,.40),p=new global.Path2D();
    p.moveTo(start.x,start.y);p.bezierCurveTo(b2.x,b2.y,c1.x,c1.y,p3.x,p3.y);
    p.lineTo(base.x,base.y);p.bezierCurveTo(lower.x,lower.y,upper.x,upper.y,start.x,start.y);p.closePath();return p;
  }
  function headMaterial(yaw){
    const m=coatSurface(),material=m.morphMaterial(PATCH,PROFILE_PATCH,Math.sin(yaw*Math.PI/2)**4,yaw,CAP_PATTERN);
    if(yaw===0)return material;
    const p=new global.Path2D(material);
    // Close the crown on its actual outline, and overlap the two material
    // panels just inside their shared rim to cover subpixel tessellation gaps.
    const source=m.outlinePoints(yaw),crown=[],level=63;
    let a=source[source.length-1],insideA=a.y<=level;
    for(const b of source){
      const insideB=b.y<=level;
      if(insideA!==insideB){const t=(level-a.y)/(b.y-a.y);crown.push({x:mix(a.x,b.x,t),y:level});}
      if(insideB)crown.push(b);a=b;insideA=insideB;
    }
    const area=crown.reduce((sum,q,i)=>{const r=crown[(i+1)%crown.length];return sum+q.x*r.y-r.x*q.y;},0);
    if(area<0)crown.reverse();
    crown.forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();
    const sign=yaw<0?-1:1,seamY=51+84*(sign<0?CAP_PATTERN.right:CAP_PATTERN.left),rim=[],inset=[];
    for(let i=0;i<=48;i++){
      const t=i/48,y=mix(51,seamY,t),r=m.row(y),q=m.project(r.xc-sign*r.rx,y,yaw,r.zc);
      rim.push(q);inset.push({x:q.x+1.8*Math.sin(yaw*Math.PI/2)*Math.sin(Math.PI*t),y});
    }
    const seam=rim.concat(inset.reverse());
    if(sign>0)seam.reverse();
    seam.forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();return p;
  }
  function headWorld(s,p){
    const a=s.headTilt*Math.PI/180,c=Math.cos(a),n=Math.sin(a);
    return{x:120+(p.x-120)*c-(p.y-126)*n,y:126+(p.x-120)*n+(p.y-126)*c+s.lift};
  }
  function psychicFrame(yaw){
    const m=headSurface(),anchor=m.project(120,76.5,yaw);
    if(yaw===0)return{...anchor,width:1,height:1,visible:true,depth:m.surface(120,76.5),bounds:{left:100,right:140,top:66,bottom:87}};
    // The anchor belongs to the forehead surface. The finite near-side part of
    // the eye can remain visible even when its center is edge-on or occluded.
    const points=psychicAperture(yaw),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const bounds=points.length?{left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)}:{left:anchor.x,right:anchor.x,top:anchor.y,bottom:anchor.y};
    const area=Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p.x*q.y-q.x*p.y;},0))/2;
    return{...anchor,width:(bounds.right-bounds.left)/40,height:(bounds.bottom-bounds.top)/21,visible:area>1e-8,depth:m.surface(120,76.5),bounds};
  }
  function headGeometry(s){
    const m=headSurface(),yaw=clamp(s.yaw||0,-1,1),natural=m.frame(145,90,yaw,true),psychic=psychicFrame(yaw);
    return{model:'shared-cat-surface',yaw,nose:headWorld(s,m.project(120,104,yaw)),chin:headWorld(s,m.project(120,135,yaw)),center:headWorld(s,m.project(120,89,yaw)),neck:headWorld(s,{x:120,y:135}),
      eyes:{natural:{...headWorld(s,natural),present:true,visible:natural.visible,width:natural.width,materialSide:'viewer-right'},missing:{present:false,visible:false},psychic:{...headWorld(s,psychic),present:s.psychic>0,visible:s.psychic>0&&psychic.visible,width:psychic.width}},
      surface:{top:51,bottom:135,depth:HEAD_DEPTH}};
  }
  function inspectHead(s){
    const m=headSurface(),coat=coatSurface(),yaw=clamp(s.yaw||0,-1,1),flat=clamp(s.earFlat,0,1);
    const ears=['Left','Right'].map(side=>{
      const a=turnedEarCoordinates(side,flat,yaw),first={x:a[0],y:a[1]},last={x:a[a.length-2],y:a[a.length-1]};
      const base=[.2,.5,.8].map(t=>({x:mix(first.x,last.x,t),y:mix(first.y,last.y,t)}));
      return{side,outer:turnedEar(side,flat,yaw),inner:turnedEar(side,flat,yaw,true),dock:base[1],base};
    });
    return{space:'head-local',transform:{scale:1,originX:0,originY:0,pivotX:120,pivotY:126,headTilt:s.headTilt,headX:0,headY:0,lift:s.lift},
      skull:m.outline(yaw),skullPoints:m.outlinePoints(yaw),materialOrder:['pale','muzzle','dark'],materials:{frontDark:coat.morphPath(PATCH,PROFILE_PATCH,Math.sin(yaw*Math.PI/2)**4,yaw),rearDark:coat.cap(yaw,CAP_PATTERN),dark:headMaterial(yaw),pale:m.outline(yaw),muzzle:m.muzzle(yaw,muzzleShape(yaw))},ears,
      landmarks:{nose:m.project(120,104,yaw),bridge:m.project(120,92,yaw),chin:m.project(120,135,yaw),throat:{x:120,y:135},naturalEye:m.frame(145,90,yaw,true),psychicEye:psychicFrame(yaw)}};
  }
  function head(ctx,s){
    ctx.save();ctx.translate(120,126);ctx.rotate(s.headTilt*Math.PI/180);ctx.translate(-120,-126);
    const m=headSurface(),yaw=clamp(s.yaw||0,-1,1),flat=clamp(s.earFlat,0,1),outline=m.outline(yaw);
    const pale=gradient(ctx,79,37,160,135,['#fff0de',C.ivory,'#ecd5bf']);
    const dark=gradient(ctx,119,41,174,124,['#414149','#35363f',C.charcoal]);
    const earPink=gradient(ctx,80,36,169,76,['#f9a19b',C.pink,'#de7e80']);
    fur(ctx,clamp(s.psychic,0,1),yaw);
    // Ears have their own rooted depth plane. The near pinna covers its mate,
    // and both are occluded naturally by the same rotating cranial surface.
    // The pale left rim stays continuous while its dark inner-root marking
    // curves into the crown and travels with the turning pinna.
    for(const side of(yaw<0?['Left','Right']:['Right','Left'])){
      ctx.fillStyle=side==='Left'?pale:dark;ctx.fill(turnedEar(side,flat,yaw));
      ctx.save();ctx.clip(turnedEar(side,flat,yaw));ctx.globalAlpha*=clamp((Math.cos(yaw*Math.PI/2)-(side==='Left'?-1:1)*.55*Math.sin(yaw*Math.PI/2))*2.5,0,1);ctx.fillStyle=earPink;ctx.fill(turnedEar(side,flat,yaw,true));ctx.restore();
      if(side==='Left'){ctx.save();ctx.clip(turnedEar(side,flat,yaw));ctx.fillStyle=dark;ctx.fill(earInnerBase(flat,yaw));ctx.restore();}
    }
    ctx.fillStyle=pale;ctx.fill(outline);
    // The pale base pass retains the approved antialias coverage at the chin.
    // Paint the surface coat last so the independently projected muzzle
    // cannot cut a second moving edge into the dark cheek.
    ctx.save();ctx.clip(outline);
    ctx.fill(m.muzzle(yaw,muzzleShape(yaw)));ctx.restore();
    ctx.fillStyle=dark;ctx.fill(headMaterial(yaw));
    ctx.save();ctx.clip(outline);
    const drawEye=(psychic)=>{
      if(psychic&&yaw!==0){surfacePsychicEye(ctx,s,yaw);return;}
      const x=psychic?120:145,y=psychic?76.5:90,f=psychic?psychicFrame(yaw):m.frame(x,y,yaw,true);if(!f.visible)return;
      ctx.save();ctx.globalAlpha*=clamp(f.width/.08,0,1);ctx.translate(f.x,f.y);ctx.scale(f.width,f.height??1);ctx.translate(-x,-y);eye(ctx,s,psychic);ctx.restore();
    };
    drawEye(false);
    ctx.restore();
    const nose=m.project(120,104,yaw),width=Math.hypot(Math.cos(yaw*Math.PI/2),.42*Math.sin(yaw*Math.PI/2));
    const sn=Math.sin(yaw*Math.PI/2);
    ctx.save();ctx.translate(nose.x,nose.y);ctx.transform(width,0,.28*sn**3,1-.30*sn**4,0,0);ctx.translate(-120,-104);
    fill(ctx,'M114 100C112 100 111 102 113 104L118 109C119 110 121 110 122 109L127 104C129 102 128 100 126 100Z',gradient(ctx,114,100,125,110,['#f4a29c',C.pink,'#d77b7d']));ctx.restore();
    ctx.strokeStyle=C.mouth;ctx.lineWidth=1.8-.6*sn**4;ctx.lineCap='round';ctx.stroke(m.morphPath('M120 109V111C118 117 109 117 106 112M120 111C122 117 131 117 134 112','M120 107V110C115 114.5 108 115 101 111.5M120 110C125 114.5 132 115 139 111.5',sn**4,yaw));
    ctx.save();ctx.clip(outline);drawEye(true);ctx.restore();ctx.restore();
  }
  function aura(ctx,amount,lift){
    if(amount<=.0001)return;
    // The aura stays within the original safe inset during lifted-pose blends.
    ctx.save();ctx.globalAlpha*=amount;ctx.translate(120,96-Math.min(0,lift));ctx.scale(1,.82);
    const gradient=ctx.createRadialGradient(0,0,20,0,0,102);
    gradient.addColorStop(0,'rgba(121,38,216,.9)');gradient.addColorStop(.58,'rgba(141,57,228,.83)');gradient.addColorStop(.78,'rgba(164,85,237,.58)');gradient.addColorStop(1,'rgba(177,118,239,0)');
    ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(0,0,102,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function fur(ctx,amount,yaw){
    if(amount<=.0001)return;
    const m=headSurface();
    const draw=(d,pivot,axis,paint,depthY)=>{
      const p=new global.Path2D();
      for(const contour of global.GuideCatHead.contours(d)){
        contour.points.forEach((q,i)=>{
          const x=axis==='x'?pivot.x+(q.x-pivot.x)*amount:q.x,y=axis==='y'?pivot.y+(q.y-pivot.y)*amount:q.y;
          const z=m.surface(x,depthY===undefined?y:depthY),r=m.project(x,y,yaw,z);
          if(depthY!==undefined){const sn=Math.sin(yaw*Math.PI/2),cs=Math.cos(yaw*Math.PI/2);r.x=120+(x-120)*Math.hypot(cs,.5*sn)+m.surface(120,54)*sn;}
          i?p.lineTo(r.x,r.y):p.moveTo(r.x,r.y);
        });p.closePath();
      }
      ctx.fillStyle=paint;ctx.fill(p);
    };
    draw('M101 55C104 48 102 41 98 36C108 40 112 46 114 50C111 37 115 25 120 14C127 28 133 40 132 50C134 43 137 38 141 34C140 43 140 51 140 57Z',{x:120,y:55},'y',gradient(ctx,103,20,137,57,['#fff1dc',C.ivory,'#ecd9bf']),59);
    draw('M73 111C67 108 64 102 63 96L73 101Z',{x:73,y:106},'x',gradient(ctx,63,96,75,114,['#fff1dc',C.ivory,'#ead5bc']));
    draw('M170 113C176 107 180 101 181 96L172 101Z',{x:172,y:106},'x',gradient(ctx,168,95,181,113,['#32343a',C.charcoal]));
  }
  function bolt(ctx,d){
    ctx.strokeStyle='rgba(181,130,244,.32)';ctx.lineWidth=3;ctx.lineJoin='round';ctx.stroke(path(d));
    fill(ctx,d,gradient(ctx,1,1,24,35,['#fff3ff','#e4cfff','#bc97ee']));
  }
  function draw(ctx,s){
    if(s.powerTime && s.psychic){
      const breath=Math.sin(s.powerTime*1.6)*s.psychic;
      s={...s,headTilt:s.headTilt+.8*breath,tailTipX:s.tailTipX+3*breath};
    }
    ctx.save();ctx.translate(0,s.lift);ctx.lineJoin='round';
    const paints=bodyPaints(ctx);
    aura(ctx,s.psychic,s.lift);
    ctx.beginPath();ctx.moveTo(151,207-20*s.compact);ctx.bezierCurveTo(s.tailC1X,s.tailC1Y,s.tailC2X,s.tailC2Y,s.tailMidX,s.tailMidY);ctx.bezierCurveTo(s.tailC3X,s.tailC3Y,s.tailC4X,s.tailC4Y,s.tailTipX,s.tailTipY);ctx.strokeStyle=paints.dark;ctx.lineWidth=24.5;ctx.lineCap='round';ctx.stroke();
    for(const side of ['Left','Right']){
      // Rear paws are ivory too; the torso reveals or hides them as it moves.
      ellipse(ctx,s['foot'+side+'X'],s['foot'+side+'Y'],13,8,paints.light,s['foot'+side+'Angle']*Math.PI/180);
    }
    const body=torso(ctx,s,paints);chest(ctx,s,paints,body);armContact(ctx,s,body,paints);
    upperArm(ctx,s,'Left',paints);upperArm(ctx,s,'Right',paints);
    fill(ctx,'M94 129C108 136 133 137 146 129L149 139C136 146 107 145 91 138Z',paints.collar);
    fill(ctx,'M118 136Q120 134 122 136V145H118Z',paints.gold);ellipse(ctx,120,150,8,8,paints.gold);
    head(ctx,s);
    forearm(ctx,s,'Left',paints);forearm(ctx,s,'Right',paints);
    paw(ctx,s,'Left');paw(ctx,s,'Right');
    if(s.psychic>.0001){
      const time=s.powerTime || 0;
      const spark=(x,y,mirror,shape,delay)=>{
        ctx.save();ctx.translate(x,y);ctx.scale(mirror,1);
        const pulse=time ? Math.max(0,Math.sin(time*3.4+delay))**7 : 0;
        ctx.globalAlpha*=clamp(s.psychic,0,1)*(1-.56*pulse);
        ctx.transform(1,.09*pulse,-.19*pulse,1-.2*pulse,0,0);
        bolt(ctx,shape);ctx.restore();
      };
      spark(43,43,1,BOLT,0);spark(205,43,-1,BOLT,2.2);spark(188,141,1,SMALL_BOLT,4.6);
    }
    ctx.restore();
  }
  function drawPaws(ctx,s,sides=['Left','Right']){
    ctx.save();ctx.translate(0,s.lift);
    for(const side of sides)paw(ctx,s,side);
    ctx.restore();
  }
  function drawFeet(ctx,s,sides=['Left','Right']){
    ctx.save();ctx.translate(0,s.lift);const paints=bodyPaints(ctx);
    for(const side of sides)ellipse(ctx,s['foot'+side+'X'],s['foot'+side+'Y'],13,8,paints.light,s['foot'+side+'Angle']*Math.PI/180);
    ctx.restore();
  }
  function landmarks(s){
    const point=(x,y)=>({x,y:y+s.lift});
    const angle=s.headTilt*Math.PI/180;
    return {head:point(120+47*Math.sin(angle),126-47*Math.cos(angle)),shoulderLeft:point(s.shoulderLeftX,s.shoulderLeftY),shoulderRight:point(s.shoulderRightX,s.shoulderRightY),elbowLeft:point(s.elbowLeftX,s.elbowLeftY),elbowRight:point(s.elbowRightX,s.elbowRightY),wristLeft:point(s.wristLeftX,s.wristLeftY),wristRight:point(s.wristRightX,s.wristRightY),footLeft:point(s.footLeftX,s.footLeftY),footRight:point(s.footRightX,s.footRightY),tailBase:point(151,207-20*s.compact)};
  }
  const chains=['Left','Right'].map(side=>({root:'shoulder'+side,joint:'elbow'+side,end:'wrist'+side,side:side==='Left'?-1:1}));
  (global.GuideRigDefinitions||(global.GuideRigDefinitions={})).monte={id:'monte',name:'Monte',size:72,order,labels,states,chains,assets:{},draw,drawPaws,drawFeet,landmarks,earGeometry,headGeometry,inspectHead};
})(typeof window!=='undefined'?window:globalThis);
