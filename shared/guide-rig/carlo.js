/* Carlo — the selected C07 design, rebuilt as continuous Canvas2D geometry.
 * One live head, body and articulated coat pattern serve every pose. No textures.
 * Forelegs share one shoulder-to-wrist surface, with soft shoulder creases.
 */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2, RAD = Math.PI / 180;
  const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const cache = new Map();
  const path = d => { if (!cache.has(d)) cache.set(d, new global.Path2D(d)); return cache.get(d); };
  const C = { ivory: '#f6e9df', light: '#fff5ed', shade: '#e5d3c7', charcoal: '#39373c', toe: '#b99a84', red: '#bd454c' };
  const base = {
    lift: 0, compact: 0, bodyWidth: 1, headX: 0, headY: 0, headTilt: 0, yaw: 0, earFlat: 0,
    shoulderLeftX: 96, shoulderLeftY: 148, shoulderRightX: 144, shoulderRightY: 148,
    elbowLeftX: 101, elbowLeftY: 174, wristLeftX: 105, wristLeftY: 219,
    elbowRightX: 139, elbowRightY: 174, wristRightX: 135, wristRightY: 219,
    // Front paw angles are small wrist offsets relative to the forearm. These
    // idle offsets keep the toes level without disconnecting a moving wrist.
    pawLeftAngle: Math.atan2(4,45)/RAD, pawRightAngle: -Math.atan2(4,45)/RAD,
    pawLeftWidth: 13.6, pawRightWidth: 13.6,
    pawLeftHeight: 9, pawRightHeight: 9, padLeft: 0, padRight: 0,
    hipLeftX: 81, hipLeftY: 194, hipRightX: 159, hipRightY: 194,
    kneeLeftX: 79, kneeLeftY: 208, kneeRightX: 161, kneeRightY: 208,
    footLeftX: 79, footLeftY: 219, footRightX: 161, footRightY: 219,
    footLeftAngle: 0, footRightAngle: 0,
    tailC1X: 181, tailC1Y: 208, tailC2X: 190, tailC2Y: 181,
    tailMidX: 185, tailMidY: 160, tailC3X: 182, tailC3Y: 150,
    tailC4X: 181, tailC4Y: 143, tailTipX: 177, tailTipY: 141,
    eyeLeftOpen: 1, eyeRightOpen: 1, eyeSmile: 0,
    gazeX: 0, gazeY: 0, pupilScale: 1, eyeScale: 1,
    avatar: 0, orbit: 0
  };
  const make = changes => Object.assign({}, base, changes);
  const states = {
    idle: make(),
    point: make({ elbowRightX: 170, elbowRightY: 155, wristRightX: 212, wristRightY: 144, pawRightAngle: 10, pawRightWidth: 11, pawRightHeight: 10 }),
    happy: make({ eyeLeftOpen: 0, eyeRightOpen: 0, eyeSmile: 1, headY: -.8 }),
    leap: make({ lift: -9, compact: 1,
      elbowLeftX: 72, elbowLeftY: 166, wristLeftX: 99, wristLeftY: 143,
      elbowRightX: 168, elbowRightY: 166, wristRightX: 141, wristRightY: 143,
      pawLeftAngle: 6, pawRightAngle: -6,
      hipLeftX: 96, hipLeftY: 187, hipRightX: 144, hipRightY: 187, kneeLeftX: 96, kneeLeftY: 204, kneeRightX: 144, kneeRightY: 204,
      footLeftX: 103, footLeftY: 208, footRightX: 137, footRightY: 208,
      footLeftAngle: -13, footRightAngle: 13,
      tailC1X: 177, tailC1Y: 191, tailC2X: 187, tailC2Y: 168, tailMidX: 180, tailMidY: 153,
      tailC3X: 178, tailC3Y: 146, tailC4X: 173, tailC4Y: 141, tailTipX: 172, tailTipY: 141 }),
    wave: make({ elbowRightX: 170, elbowRightY: 158, wristRightX: 182, wristRightY: 116,
      pawRightAngle: -8, pawRightWidth: 11, pawRightHeight: 12, padRight: .65 }),
    curious: make({ headTilt: -4, gazeX: .55, gazeY: -.35,
      elbowRightX: 166, elbowRightY: 164, wristRightX: 170, wristRightY: 124, pawRightAngle: -12 }),
    think: make({ headTilt: 2, gazeX: -.5, gazeY: -.45,
      elbowRightX: 169, elbowRightY: 161, wristRightX: 142, wristRightY: 129, pawRightAngle: 10, pawRightWidth: 9.5, pawRightHeight: 10.5 }),
    rest: make({ headY: 1.7, eyeLeftOpen: .36, eyeRightOpen: .36,
      tailC1X: 177, tailC1Y: 221, tailC2X: 189, tailC2Y: 212, tailMidX: 183, tailMidY: 201,
      tailC3X: 180, tailC3Y: 195, tailC4X: 175, tailC4Y: 195, tailTipX: 174, tailTipY: 196 }),
    celebrate: make({ eyeLeftOpen: 0, eyeRightOpen: 0, eyeSmile: 1,
      elbowLeftX: 70, elbowLeftY: 155, wristLeftX: 54, wristLeftY: 115,
      elbowRightX: 170, elbowRightY: 155, wristRightX: 186, wristRightY: 115,
      pawLeftAngle: 10, pawRightAngle: -10, pawLeftWidth: 11, pawRightWidth: 11,
      pawLeftHeight: 12, pawRightHeight: 12, padLeft: .35, padRight: .35 }),
    airplane: make({ earFlat: 1 }),
    avatar: make({ lift: -13, avatar: 1, orbit: 1,
      elbowLeftX: 110, elbowLeftY: 172, wristLeftX: 68, wristLeftY: 178,
      elbowRightX: 130, elbowRightY: 172, wristRightX: 172, wristRightY: 178,
      pawLeftAngle: 8, pawRightAngle: -8, pawLeftWidth: 10, pawRightWidth: 10, padLeft: .3, padRight: .3,
      tailC1X: 179, tailC1Y: 207, tailC2X: 186, tailC2Y: 177, tailMidX: 179, tailMidY: 158 })
  };
  const directions = { left: [-1,0], right: [1,0], up: [0,-1], down: [0,1], 'up-left': [-1,-1], 'up-right': [1,-1], 'down-left': [-1,1], 'down-right': [1,1] };
  Object.keys(directions).forEach(id => { states['look-' + id] = make({ gazeX: directions[id][0], gazeY: directions[id][1] }); });
  states.blink = make({ eyeLeftOpen: 0, eyeRightOpen: 0 });
  states.sleepy = make({ eyeLeftOpen: .38, eyeRightOpen: .38 });
  states.surprised = make({ pupilScale: .66, eyeScale: 1.06 });
  states['wink-left'] = make({ eyeLeftOpen: 0, eyeSmile: .4 });
  states['wink-right'] = make({ eyeRightOpen: 0, eyeSmile: .4 });
  states['head-three-quarter-left']=make({yaw:-.6});
  states['head-three-quarter-right']=make({yaw:.6});
  states['head-profile-left']=make({yaw:-1});
  states['head-profile-right']=make({yaw:1});
  const order = ['idle','point','happy','leap','wave','curious','think','rest','celebrate','airplane','avatar', ...Object.keys(directions).map(id => 'look-' + id), 'blink','sleepy','surprised','wink-left','wink-right','head-three-quarter-left','head-three-quarter-right','head-profile-left','head-profile-right'];
  const labels = Object.fromEntries(order.map(id => [id, id === 'avatar' ? 'Avatar State' : id === 'airplane' ? 'Airplane ears' : id.replace(/^look-/,'Look ').replace(/-/g,' ').replace(/^./, c => c.toUpperCase())]));

  function ellipse(ctx,x,y,rx,ry,color,angle=0) {
    ctx.beginPath(); ctx.ellipse(x,y,Math.max(.001,rx),Math.max(.001,ry),angle,0,TAU);ctx.fillStyle=color;ctx.fill();
  }
  function fill(ctx,d,color) { ctx.fillStyle=color;ctx.fill(path(d)); }
  function gradient(ctx,x1,y1,x2,y2,stops) {
    const g=ctx.createLinearGradient(x1,y1,x2,y2);stops.forEach(([at,color])=>g.addColorStop(at,color));return g;
  }
  function ivory(ctx,x,y,r,angle=0) {
    const a=angle*RAD, lx=-r*.35, ly=-r*.4;
    const g=ctx.createRadialGradient(x+lx*Math.cos(a)+ly*Math.sin(a),y-lx*Math.sin(a)+ly*Math.cos(a),1,x,y,r);
    g.addColorStop(0,C.light);g.addColorStop(.56,C.ivory);g.addColorStop(1,C.shade);return g;
  }
  function bodyMaterial(ctx) {
    const g=ctx.createRadialGradient(107,155,4,124,178,76);
    g.addColorStop(0,'#fff7f0');g.addColorStop(.45,'#faeee5');g.addColorStop(.72,C.ivory);g.addColorStop(1,'#dfc6b5');return g;
  }
  function bone(p,a,b,ra,rb) {
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    if(length<.001){p.moveTo(a.x+ra,a.y);p.arc(a.x,a.y,Math.max(ra,rb),0,TAU);p.closePath();return;}
    const nx=-dy/length,ny=dx/length,angle=Math.atan2(ny,nx);
    p.moveTo(a.x+nx*ra,a.y+ny*ra);p.lineTo(b.x+nx*rb,b.y+ny*rb);
    p.arc(b.x,b.y,rb,angle,angle-Math.PI,true);
    p.lineTo(a.x-nx*ra,a.y-ny*ra);p.arc(a.x,a.y,ra,angle+Math.PI,angle,true);p.closePath();
  }
  function armShape(s,side) {
    const sx=s['shoulder'+side+'X'],sy=s['shoulder'+side+'Y'],ex=s['elbow'+side+'X'],ey=s['elbow'+side+'Y'],wx=s['wrist'+side+'X'],wy=s['wrist'+side+'Y'];
    const unit=(x,y)=>{const n=Math.max(.001,Math.hypot(x,y));return {x:x/n,y:y/n};};
    const ts=unit(ex-sx,ey-sy),tw=unit(wx-ex,wy-ey),length=Math.hypot(wx-ex,wy-ey);
    const upper=new global.Path2D(),fore=new global.Path2D();
    bone(upper,{x:sx,y:sy},{x:ex,y:ey},13.6,12.2);
    // The wrist cap stops inside the paw, rather than extending through its
    // toes. Round elbow caps overlap the upper arm at every bend angle.
    bone(fore,{x:ex,y:ey},{x:wx-tw.x*4.5,y:wy-tw.y*4.5},12.2,9.8);
    // Shade the joined silhouette once, without an independent elbow cap.
    const whole=new global.Path2D();whole.addPath(upper);whole.addPath(fore);
    return {upper,fore,whole,sx,sy,ex,ey,wx,wy,ts,tw,length,side};
  }
  function coatPatch(ctx,a) {
    // C07's patch belongs to the inner forearm. One affine transform preserves
    // its bean-shaped silhouette even at a tightly folded elbow; it never
    // crosses two independently bending bones or changes its normal direction.
    const outline=[[.83,0],[1.06,.14,.95,.29,.8,.44],[.64,.65,.72,.82,.55,.94],[.39,1.08,.1,1.02,.04,.76],[-.07,.49,.09,.31,.39,.22],[.63,.14,.79,.13,.83,0]];
    const length=Math.min(36,Math.max(24,a.length*.79));
    const point=(u,v)=>{const along=-8+v*length,offset=(.5-u)*18.5+1.8;return {x:a.ex+a.tw.x*along-a.tw.y*offset,y:a.ey+a.tw.y*along+a.tw.x*offset};};
    ctx.save();ctx.clip(a.fore);ctx.beginPath();const p=point(...outline[0]);ctx.moveTo(p.x,p.y);
    for(const curve of outline.slice(1)){
      const c1=point(curve[0],curve[1]),c2=point(curve[2],curve[3]),end=point(curve[4],curve[5]);
      ctx.bezierCurveTo(c1.x,c1.y,c2.x,c2.y,end.x,end.y);
    }
    const mx=(a.ex+a.wx)*.5,my=(a.ey+a.wy)*.5;
    ctx.closePath();ctx.fillStyle=gradient(ctx,mx-15,my-15,mx+15,my+15,[[0,'#4b484d'],[.55,'#403c43'],[1,'#34323a']]);ctx.fill();ctx.restore();
  }
  function shoulderSeam(ctx,a,p,body) {
    // A fading medial crease starts beneath the collar and follows the
    // upper foreleg. Raised arms already expose their shoulder silhouette.
    const visible=clamp((a.ts.y-.25)/.6)*clamp((a.tw.y+.15)/.75);
    if(visible<.001)return;
    const sign=a.side==='Left'?-1:1,nx=-a.ts.y*sign,ny=a.ts.x*sign,fx=-a.tw.y*sign,fy=a.tw.x*sign;
    const x=a.sx+nx*13.2,y=a.sy+ny*13.2,ex=a.ex+fx*11.6+a.tw.x*10,ey=a.ey+fy*11.6+a.tw.y*10;
    ctx.save();ctx.clip(p);ctx.clip(body);ctx.beginPath();ctx.moveTo(x,y);
    ctx.quadraticCurveTo(a.ex+nx*11.8,a.ey+ny*11.8,ex,ey);
    ctx.strokeStyle=gradient(ctx,x,y,ex,ey,[[0,'rgba(133,94,67,0)'],[.15,`rgba(133,94,67,${.16*visible})`],[.65,`rgba(133,94,67,${.09*visible})`],[1,'rgba(133,94,67,0)']]);
    ctx.lineWidth=.85;ctx.lineCap='round';ctx.stroke();ctx.restore();
  }
  function limb(ctx,a,part,body,patch=false) {
    const p=part==='upper'?a.whole:a.fore,t=a.ts;
    // The under-head pass shades the whole joined limb. Its foreground
    // forearm reuses that material without adding another elbow-cap shadow.
    if(part==='upper'){
      const transform=ctx.getTransform(),scale=Math.hypot(transform.a,transform.b);
      ctx.save();ctx.clip(body);ctx.shadowColor='rgba(125,88,62,0.36)';ctx.shadowBlur=3.2*scale;
      // Bias contact shade onto the chest, following the actor's rotation.
      const inward=a.side==='Left'?3.2:-3.2;
      ctx.shadowOffsetX=transform.a*inward+transform.c*1.6;ctx.shadowOffsetY=transform.b*inward+transform.d*1.6;
      ctx.fillStyle=bodyMaterial(ctx);ctx.fill(p);ctx.restore();
    }
    ctx.fillStyle=bodyMaterial(ctx);ctx.fill(p);
    const nx=-t.y,ny=t.x,mx=(a.sx+a.wx)*.5,my=(a.sy+a.wy)*.5;
    // Fixed world lighting with a continuous cosine response. The old sign
    // comparison abruptly exchanged the light and dark sides during rotation.
    const light=nx*-.6+ny*-.8;
    ctx.fillStyle=gradient(ctx,mx-nx*12,my-ny*12,mx+nx*12,my+ny*12,[[0,`rgba(173,124,88,${.035*(1+light)})`],[.5,'rgba(255,248,240,0)'],[1,`rgba(173,124,88,${.035*(1-light)})`]]);ctx.fill(p);
    shoulderSeam(ctx,a,p,body);
    if(patch)coatPatch(ctx,a);
  }
  function pawShape(w,h) {
    const p=new global.Path2D();p.moveTo(-w*.85,-h*.55);
    p.bezierCurveTo(-w*.5,-h*1.14,w*.58,-h*1.05,w*.91,-h*.45);
    p.bezierCurveTo(w*1.18,h*.16,w*.91,h*.95,w*.37,h);
    p.bezierCurveTo(-w*.37,h*1.05,-w*.95,h*.92,-w,-h*.02);
    p.bezierCurveTo(-w,-h*.25,-w*.94,-h*.45,-w*.85,-h*.55);p.closePath();return p;
  }
  function paw(ctx,x,y,w,h,angle,pad,body=null) {
    const p=pawShape(w,h),contact=body?clamp((210-y)/30):0;
    if(contact>.001){
      const transform=ctx.getTransform(),scale=Math.hypot(transform.a,transform.b);
      ctx.save();ctx.clip(body);ctx.translate(x,y);ctx.rotate(angle*RAD);
      ctx.shadowColor=`rgba(112,78,55,${.14*contact})`;ctx.shadowBlur=2.5*scale;
      ctx.shadowOffsetX=.6*scale;ctx.shadowOffsetY=1.6*scale;ctx.fillStyle=C.ivory;ctx.fill(p);ctx.restore();
    }
    ctx.save();ctx.translate(x,y);ctx.rotate(angle*RAD);
    ctx.fillStyle=ivory(ctx,-1,-1,w*1.5,angle);ctx.fill(p);
    ctx.save();ctx.globalAlpha*=1-pad*.8;
    ctx.strokeStyle=C.toe;ctx.lineWidth=1.05;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-w*.35,-h*.1);ctx.quadraticCurveTo(-w*.5,h*.3,-w*.36,h*.76);
    ctx.moveTo(w*.22,-h*.05);ctx.quadraticCurveTo(w*.39,h*.32,w*.24,h*.83);ctx.stroke();
    ctx.restore();
    if(pad>.001){ctx.globalAlpha*=pad;ellipse(ctx,0,0,w*.38,h*.4,'#e2a897');}
    ctx.restore();
  }
  function rearLegs(ctx,s) {
    for(const side of ['Left','Right']){
      const hx=s['hip'+side+'X'],hy=s['hip'+side+'Y'],kx=s['knee'+side+'X'],ky=s['knee'+side+'Y'],fx=s['foot'+side+'X'],fy=s['foot'+side+'Y'];
      ctx.beginPath();ctx.moveTo(hx,hy);ctx.quadraticCurveTo(kx,ky,fx,fy-3);ctx.lineWidth=25;ctx.lineCap='round';ctx.strokeStyle=bodyMaterial(ctx);ctx.stroke();
      const haunch=ctx.createRadialGradient(hx-5,hy-9,4,hx+2,hy,31);
      haunch.addColorStop(0,'#fff4eb');haunch.addColorStop(.52,'#f4e5d9');haunch.addColorStop(1,'#ddc5b4');
      ellipse(ctx,hx,hy,18.5-3*s.compact,29-7*s.compact,haunch,side==='Left'?.11:-.11);
      paw(ctx,fx,fy,13.5,8.5,s['foot'+side+'Angle'],0);
    }
  }
  function torso(ctx,s) {
    const bottom=222-16*s.compact,mid=191-10*s.compact,w=s.bodyWidth;
    const p=new global.Path2D(),x=n=>120+(n-120)*w;
    p.moveTo(x(93),134);
    p.bezierCurveTo(x(84),146,x(81),157,x(83),173-8*s.compact);
    p.bezierCurveTo(x(83),mid,x(88),bottom-12,x(103),bottom-1);
    p.bezierCurveTo(x(111),bottom+3,x(116),bottom+2,x(120),bottom+2);
    p.bezierCurveTo(x(124),bottom+2,x(129),bottom+3,x(137),bottom-1);
    p.bezierCurveTo(x(152),bottom-12,x(157),mid,x(157),173-8*s.compact);
    p.bezierCurveTo(x(159),157,x(156),146,x(147),134);p.closePath();
    ctx.fillStyle=bodyMaterial(ctx);ctx.fill(p);
    ctx.save();ctx.clip(p);
    const shade=ctx.createRadialGradient(121,134,2,121,134,28);
    shade.addColorStop(0,'rgba(139,89,57,.12)');shade.addColorStop(.65,'rgba(139,89,57,.035)');shade.addColorStop(1,'rgba(139,89,57,0)');
    ctx.fillStyle=shade;ctx.fillRect(79,132,83,50);ctx.restore();return p;
  }
  function tail(ctx,s) {
    ctx.beginPath();ctx.moveTo(153,212-17*s.compact);
    ctx.bezierCurveTo(s.tailC1X,s.tailC1Y,s.tailC2X,s.tailC2Y,s.tailMidX,s.tailMidY);
    ctx.bezierCurveTo(s.tailC3X,s.tailC3Y,s.tailC4X,s.tailC4Y,s.tailTipX,s.tailTipY);
    ctx.lineWidth=27;ctx.lineCap='round';ctx.strokeStyle=gradient(ctx,157,142,194,211,[[0,'#514d53'],[.4,'#423e45'],[1,'#302e35']]);ctx.stroke();
  }
  function collar(ctx) {
    fill(ctx,'M92 128C109 135 132 135 148 128L152 139C136 147 105 147 88 139Z',gradient(ctx,90,129,151,143,[[0,'#bc4049'],[.45,'#d25960'],[1,'#b73843']]));
    ctx.strokeStyle='#efb41e';ctx.lineWidth=3.9;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(120,138);ctx.lineTo(120,145);ctx.stroke();
    ellipse(ctx,120,147,8.1,8.1,gradient(ctx,114,140,126,155,[[0,'#ffd044'],[.62,'#f4b919'],[1,'#d99a06']]));
    ctx.beginPath();ctx.arc(120,147,8.1,.1,Math.PI*.85);ctx.strokeStyle='rgba(145,89,9,.16)';ctx.lineWidth=.6;ctx.stroke();
  }
  // The head curves use the selected C07 illustration's coordinate space. One
  // transform fits them to the common 240-unit rig, retaining C07's proportions.
  const HEAD_SCALE=.1815,HEAD_DEPTH=216,HEAD_ORIGIN_X=120-625*HEAD_SCALE,HEAD_ORIGIN_Y=25-90*HEAD_SCALE;
  // Corresponding curved contours roll the pinna back along the crown. The
  // furred back broadens as the pink opening becomes a curved crescent; the
  // unchanged face covers the lower attachment throughout the fold.
  // C5-sized pinnae: lengthen the exposed crest while preserving every dock
  // and lower attachment. The matching pink opening uses the same transform.
  const EAR_HEIGHT_GAIN=1.40;
  const EAR_PARTS={
    Left:{dock:{x:559,y:234},sign:-1,
      outer:[['M',335,403],['C',312,332,313,252,336,180],['C',351,130,375,91,407,90],['C',450,88,516,169,559,234],['C',580,267,559,333,504,379]],
      inner:[['M',375,349],['C',365,281,371,198,403,150],['Q',409,142,417,149],['C',450,178,486,226,504,258]]},
    Right:{dock:{x:690,y:234},sign:1,
      outer:[['L',746,379],['C',691,333,669,267,690,234],['C',733,175,802,88,849,90],['C',882,89,907,128,920,181],['C',943,261,927,348,910,404]],
      inner:[['M',746,259],['C',767,218,804,171,836,148],['Q',843,142,848,151],['C',879,210,886,280,873,350]]}
  };
  const EAR_FOLDED={
    Left:{dock:{x:559,y:281},
      outer:[['M',335,403],['C',316,355,307,287,326,238],['C',333,220,345,214,365,217],['C',429,226,507,253,559,281],['C',580,305,559,348,504,379]],
      inner:[['M',352,325],['C',348,308,365,284,387,277],['Q',402,271,416,274],['C',391,286,373,302,370,324]]},
    Right:{dock:{x:690,y:281},
      outer:[['L',746,379],['C',691,348,669,305,690,281],['C',741,253,819,226,885,217],['C',905,214,917,220,924,238],['C',943,287,934,355,910,404]],
      inner:[['M',880,324],['C',877,302,859,286,834,274],['Q',848,271,863,277],['C',885,284,902,308,898,325]]}
  };
  function earCommands(s,side,section){
    const part=EAR_PARTS[side],folded=EAR_FOLDED[side],f=clamp(s.earFlat),t=clamp(f*4),attach=t*t*(3-2*t);
    const dock={x:mix(part.dock.x,folded.dock.x,f),y:mix(part.dock.y,folded.dock.y,f)};
    return part[section].map((command,index)=>{
      const rootCurve=section==='outer'&&(part.sign<0?index===4:index<2);
      return command.map((value,i)=>{
        if(i===0)return value;
        const coordinate=rootCurve?mix(i%2?dock.x:dock.y,mix(value,folded[section][index][i],f),attach):mix(value,folded[section][index][i],f);
        return i%2?coordinate:coordinate+Math.min(0,coordinate-dock.y)*(EAR_HEIGHT_GAIN-1);
      });
    });
  }
  function earContour(ctx,commands){
    for(const command of commands){
      const coordinates=command.slice(1);
      if(command[0]==='M')ctx.moveTo(...coordinates);
      else if(command[0]==='L')ctx.lineTo(...coordinates);
      else if(command[0]==='Q')ctx.quadraticCurveTo(...coordinates);
      else ctx.bezierCurveTo(...coordinates);
    }
  }
  function turnedEarCommands(s,side,section){
    const commands=earCommands(s,side,section),m=headSurface(),yaw=clamp(s.yaw||0,-1,1),flat=clamp(s.earFlat);
    const root={x:side==='Left'?448:802,y:320},sn=Math.sin(yaw*Math.PI/2),sign=sn<0?-1:1,blend=sn*sn;
    // These corresponding contours describe the pinna's broad side face;
    // squeezing the frontal crest cannot supply that different silhouette.
    let profile=section==='outer'?[[ -.62,.75],[-.64,.30],[-.47,-.25],[-.34,-.55],[-.31,-.64],[-.28,-.72],[-.24,-.72],[-.20,-.72],[.23,-.06],[.60,.34],[.54,.50],[.44,.68],[.32,.80]]:
      [[-.43,.38],[-.43,.02],[-.34,-.34],[-.25,-.53],[-.22,-.58],[-.18,-.51],[-.07,-.30],[.15,.03],[.34,.27]];
    if(sign<0)profile=profile.slice().reverse();
    const near=(side==='Left'?-1:1)*sign<0,scale=near?1:.76;let pointIndex=0;
    return commands.map((command,index)=>{
      const result=[command[0]];
      for(let i=1;i<command.length;i+=2){
        const source={x:command[i],y:command[i+1]};
        const attached=section==='outer'&&(side==='Left'?(index===0||index===4||index===3&&i===5):(index<2||index===4&&i===5));
        const q=m.ear(source,source,side,root,yaw,Math.min(0,source.y-root.y)*.15*flat,attached);
        let [u,v]=profile[pointIndex++];
        // Give the side crest the same height gain before rolling the larger
        // pinna back. Profile bases stay fixed; the pink opening follows it.
        if(v<0)v*=.9*EAR_HEIGHT_GAIN;
        const fold=Math.max(0,.47-v);u-=fold*.52*flat;v+=fold*.80*flat;
        u*=scale;v=.60+(v-.60)*scale;
        result.push(mix(q.x,625+sign*HEAD_DEPTH*u,blend),mix(q.y,222+200*v,blend));
      }
      return result;
    });
  }
  function ears(ctx,s,pink) {
    const t=clamp(s.earFlat),color=(a,b)=>`rgb(${a.map((n,i)=>mix(n,b[i],t)).join(',')})`;
    const back=gradient(ctx,380,90,849,680,[[0,color([86,81,89],[117,107,120])],[.5,color([71,67,75],[91,83,95])],[1,color([51,50,58],[64,60,70])]]);
    for(const side of((s.yaw||0)<0?['Left','Right']:['Right','Left'])){
      ctx.beginPath();earContour(ctx,turnedEarCommands(s,side,'outer'));ctx.closePath();ctx.fillStyle=back;ctx.fill();
      ctx.save();ctx.beginPath();earContour(ctx,turnedEarCommands(s,side,'outer'));ctx.closePath();ctx.clip();ctx.globalAlpha*=clamp((Math.cos((s.yaw||0)*Math.PI/2)-(side==='Left'?-1:1)*.55*Math.sin((s.yaw||0)*Math.PI/2))*2.5);ctx.beginPath();earContour(ctx,turnedEarCommands(s,side,'inner'));ctx.closePath();ctx.fillStyle=pink;ctx.fill();ctx.restore();
    }
  }
  function earGeometry(s,side) {
    const name=side==='Left'||side===-1?'Left':'Right',a=s.headTilt*RAD;
    const project=p=>{
      const x=HEAD_ORIGIN_X+p.x*HEAD_SCALE,y=HEAD_ORIGIN_Y+p.y*HEAD_SCALE;
      return{x:120+s.headX+(x-120)*Math.cos(a)-(y-131)*Math.sin(a),y:131+s.headY+(x-120)*Math.sin(a)+(y-131)*Math.cos(a)+s.lift};
    };
    const outer=earCommands(s,name,'outer'),inner=earCommands(s,name,'inner'),crest=outer[2].slice(-2),base=outer[name==='Left'?0:4].slice(-2),rollIndex=name==='Left'?3:2;
    const projectedOuter=turnedEarCommands(s,name,'outer'),projectedCrest=projectedOuter[2].slice(-2),projectedBase=projectedOuter[name==='Left'?0:4].slice(-2);
    const root=project({x:projectedBase[0],y:projectedBase[1]}),tip=project({x:projectedCrest[0],y:projectedCrest[1]});
    // The root is the fixed lower outer attachment used by the actual path.
    // The roll records the four controls of its long curved fur-back edge.
    const roll=[outer[rollIndex-1].slice(-2),outer[rollIndex].slice(1,3),outer[rollIndex].slice(3,5),outer[rollIndex].slice(5,7)];
    return{model:'curved-contours',yaw:clamp(s.yaw||0,-1,1),projectedPaths:{outer:projectedOuter,inner:turnedEarCommands(s,name,'inner')},frame:'root/tip in final world 240-unit canvas; paths/roll in selected illustration coordinates',side:name,root,tip,roll,
      paths:{outer,inner,occluder:FACE},transform:{scale:HEAD_SCALE,originX:HEAD_ORIGIN_X,originY:HEAD_ORIGIN_Y,pivotX:120,pivotY:131,headTilt:s.headTilt,headX:s.headX,headY:s.headY,lift:s.lift}};
  }
  const FACE='M625 222C530 220 451 270 385 345C346 392 310 442 310 481C309 571 388 640 489 672C552 691 697 691 761 670C866 636 941 569 941 491C942 444 912 397 871 349C803 274 717 223 625 222Z';
  // A clean, straight arrowhead at the approved lower forehead placement.
  // Its curved stem still meets the eye-intersecting fur boundary smoothly;
  // normal fur and Avatar light share this identical material edge.
  const BLAZE_EDGE='C592 411 596 397 593 383C592 368 598 359 594 350L535 350L627 251L716 350L658 350C652 361 657 367 654 379C654 395 657 411 660.985 425';
  const PALE_FACE='M310 481C334 496 357 452 389 447C455 437 555 472 587.869 425'+BLAZE_EDGE+'C693 468 792 442 861 449C893 453 917 497 941 488C941 569 866 636 761 670C697 691 552 691 489 672C388 640 309 571 310 481Z';
  const ARROW='M587.869 425'+BLAZE_EDGE+'L625 382Z';
  const DARK_FACE='M310 481C334 496 357 452 389 447C455 437 555 472 587.869 425'+BLAZE_EDGE+'C693 468 792 442 861 449C893 453 917 497 941 488C942 444 912 397 871 349C803 274 717 223 625 222C530 220 451 270 385 345C346 392 310 442 310 481Z';
  let model;
  const headSurface=()=>model||(model=global.GuideCatHead.create({face:FACE,cx:625,top:222,bottom:685,depth:HEAD_DEPTH,minimumRadius:5}));
  const CAP_PATTERN={left:.56,right:.575,back:.49,round:1,leftBow:.14,rightBow:.14};
  const OPEN_EYE=[-85,-29,-62,-77,-19,-83,17,-63,53,-44,78,-4,85,34,38,68,-12,70,-46,43,-70,24,-81,-8,-85,-29];
  function eyeContour(ctx,open,smile,mirror,topOnly=false) {
    const bend=30*smile;
    const closed=[-73,5,-49,5-bend*.66,-25,5-bend,0,5-bend,25,5-bend,49,5-bend*.66,73,5,49,5-bend*.66,25,5-bend,0,5-bend,-25,5-bend,-49,5-bend*.66,-73,5];
    const coordinates=closed.map((n,i)=>mix(n,OPEN_EYE[i],open)*(i%2?1:mirror));
    ctx.beginPath();ctx.moveTo(coordinates[0],coordinates[1]);
    for(let i=2;i<(topOnly?14:coordinates.length);i+=6)ctx.bezierCurveTo(...coordinates.slice(i,i+6));
    if(!topOnly)ctx.closePath();
  }
  function eye(ctx,s,side) {
    const open=clamp(s['eye'+side+'Open']),av=clamp(s.avatar),mirror=side==='Left'?1:-1;
    ctx.save();ctx.translate(side==='Left'?475:775,443);ctx.scale(s.eyeScale,s.eyeScale);
    // Matching lid curves converge continuously onto one closed curve.
    ctx.save();eyeContour(ctx,open,s.eyeSmile,mirror);ctx.clip();
    const iris=ctx.createRadialGradient(-23,-30,5,0,2,101);iris.addColorStop(0,'#e0d477');iris.addColorStop(.65,'#cfc25d');iris.addColorStop(1,'#a29942');
    ctx.fillStyle=iris;ctx.fillRect(-100,-100,200,200);
    const px=clamp(s.gazeX,-1,1)*16,py=clamp(s.gazeY,-1,1)*13;
    ellipse(ctx,px+4,py-1,44*s.pupilScale,51*s.pupilScale,gradient(ctx,px-20,py-40,px+25,py+45,[[0,'#352e1e'],[1,'#29251c']]));
    ellipse(ctx,px+25,py-27,12,12,'#fffdfa');
    if(av>0){ctx.globalAlpha*=av;ctx.fillStyle='#f5ffff';ctx.fillRect(-100,-100,200,200);}
    ctx.restore();
    ctx.save();ctx.globalAlpha*=mix(1,.22,av);eyeContour(ctx,open,s.eyeSmile,mirror,true);ctx.lineWidth=mix(9,7,open);ctx.lineCap='round';ctx.strokeStyle='#242322';ctx.stroke();ctx.restore();
    if(av>0){
      ctx.save();ctx.globalAlpha*=av;ctx.shadowBlur=9;ctx.shadowColor=`rgba(21,237,241,${av})`;
      eyeContour(ctx,open,s.eyeSmile,mirror);ctx.fillStyle='rgba(239,255,255,.92)';ctx.fill();ctx.restore();
    }
    ctx.restore();
  }
  function headWorld(s,p){
    const a=s.headTilt*RAD,x=HEAD_ORIGIN_X+p.x*HEAD_SCALE,y=HEAD_ORIGIN_Y+p.y*HEAD_SCALE;
    return{x:120+s.headX+(x-120)*Math.cos(a)-(y-131)*Math.sin(a),y:131+s.headY+(x-120)*Math.sin(a)+(y-131)*Math.cos(a)+s.lift};
  }
  function headGeometry(s){
    const m=headSurface(),yaw=clamp(s.yaw||0,-1,1),eyes={};
    for(const [side,x] of [['Left',475],['Right',775]]){const f=m.frame(x,443,yaw,true);eyes[side]={...headWorld(s,f),present:true,visible:f.visible,width:f.width};}
    return{model:'shared-cat-surface',yaw,nose:headWorld(s,m.project(625,528,yaw)),chin:headWorld(s,m.project(625,685,yaw)),center:headWorld(s,m.project(625,443,yaw)),neck:headWorld(s,{x:625,y:685}),eyes,
      arrowTip:headWorld(s,m.project(627,251,yaw)),surface:{top:222,bottom:685,depth:HEAD_DEPTH,scale:HEAD_SCALE}};
  }
  function inspectHead(s){
    const m=headSurface(),yaw=clamp(s.yaw||0,-1,1);
    const ears=['Left','Right'].map(side=>{
      const outer=turnedEarCommands(s,side,'outer'),inner=turnedEarCommands(s,side,'inner');
      const make=commands=>{const p=new global.Path2D();earContour(p,commands);p.closePath();return p;};
      const first=outer[0].slice(-2),last=outer[outer.length-1].slice(-2),base=[.2,.5,.8].map(t=>({x:mix(first[0],last[0],t),y:mix(first[1],last[1],t)}));
      return{side,outer:make(outer),inner:make(inner),dock:base[1],base};
    });
    return{space:'head-local',transform:{scale:HEAD_SCALE,originX:HEAD_ORIGIN_X,originY:HEAD_ORIGIN_Y,pivotX:120,pivotY:131,headTilt:s.headTilt,headX:s.headX,headY:s.headY,lift:s.lift},
      skull:m.outline(yaw),skullPoints:m.outlinePoints(yaw),materials:{frontDark:m.path(DARK_FACE,yaw),rearDark:m.cap(yaw,CAP_PATTERN),dark:m.material(DARK_FACE,yaw,CAP_PATTERN),pale:m.material(PALE_FACE,yaw,CAP_PATTERN,true)},ears,
      landmarks:{nose:m.project(625,528,yaw),bridge:m.project(625,455,yaw),chin:m.project(625,685,yaw),throat:{x:625,y:685},eyeLeft:m.frame(475,443,yaw,true),eyeRight:m.frame(775,443,yaw,true),arrowTip:m.project(627,251,yaw)}};
  }
  function head(ctx,s) {
    ctx.save();ctx.translate(120+s.headX,131+s.headY);ctx.rotate(s.headTilt*RAD);ctx.translate(-120,-131);
    ctx.translate(HEAD_ORIGIN_X,HEAD_ORIGIN_Y);ctx.scale(HEAD_SCALE,HEAD_SCALE);
    const m=headSurface(),yaw=clamp(s.yaw||0,-1,1),outline=m.outline(yaw);
    const dark=gradient(ctx,380,90,849,680,[[0,'#565159'],[.5,'#47434b'],[1,'#33323a']]);
    const light=ctx.createRadialGradient(532,420,50,625,470,420);light.addColorStop(0,'#fff6ee');light.addColorStop(.64,C.ivory);light.addColorStop(1,'#e6d1c3');
    const pink=gradient(ctx,407,147,841,350,[[0,'#ffaaa1'],[.52,'#f69390'],[1,'#ea8183']]);
    ears(ctx,s,pink);
    ctx.fillStyle=light;ctx.fill(m.material(PALE_FACE,yaw,CAP_PATTERN,true));
    ctx.fillStyle=dark;ctx.fill(m.material(DARK_FACE,yaw,CAP_PATTERN));
    ctx.save();ctx.clip(outline);
    // The head is pale below the cheek, with a single black cap on top. A
    // matching continuation wraps around the revealed back of the cranium.
    for(const [x,side]of [[475,'Left'],[775,'Right']]){
      const f=m.frame(x,443,yaw,true);if(!f.visible)continue;
      ctx.save();ctx.globalAlpha*=clamp(f.width/.08);ctx.translate(f.x,f.y);ctx.scale(f.width,f.height??1);ctx.translate(-x,-443);
      const relief=ctx.createRadialGradient(x,408,20,x,423,119);
      relief.addColorStop(0,'rgba(147,140,148,.17)');relief.addColorStop(.55,'rgba(147,140,148,.07)');relief.addColorStop(1,'rgba(147,140,148,0)');
      ctx.fillStyle=relief;ctx.fillRect(x-125,300,250,240);
      eye(ctx,s,side);ctx.restore();
    }
    // The frontal muzzle marking gathers beneath the nose as the side
    // face turns into view; its fixed target has no detached profile lobe.
    const profile=Math.sin(yaw*Math.PI/2)**4;
    ctx.fillStyle=dark;ctx.fill(m.morphPath('M625 424C617 425 602 449 585 486C579 500 572 519 556 532C548 535 536 531 531 535C521 545 534 564 552 568C580 574 605 563 619 549C623 546 628 547 633 550C647 565 678 574 700 567C718 562 729 551 723 539C720 534 712 538 704 536C685 533 674 517 664 494C644 452 634 425 625 424Z','M 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 C 625 528 625 528 625 528 Z',profile,yaw));
    ctx.lineWidth=6;ctx.lineCap='round';ctx.strokeStyle='#493b2c';ctx.stroke(m.morphPath('M625 548C616 581 581 595 550 575M625 548C638 583 672 594 701 574','M625 548C612 572 575 577 535 565M625 548C638 572 675 577 715 565',Math.sin(yaw*Math.PI/2)**4,yaw));
    // A compact patch wraps onto the visible chin surface. The two fixed
    // material targets retain area without stretching along the lower jaw.
    const goatee=m.morphPath('M576 606C595 595 652 595 676 606C692 615 671 649 633 678Q626 683 619 677C593 659 568 626 574 612Z',yaw<0?'M 642.931 586.000 C 664.709 578.564 709.793 578.564 725.396 586.000 C 734.568 592.084 707.983 615.068 651.460 634.672 Q 631.357 638.052 631.571 633.996 C 632.288 621.828 633.536 599.520 634.018 590.056 Z':'M 526.984 586.000 C 538.900 578.564 583.867 578.564 610.242 586.000 C 616.753 592.084 616.447 615.068 615.961 634.672 Q 615.930 638.052 602.257 633.996 C 558.363 621.828 526.162 599.520 526.865 590.056 Z',profile,yaw);
    ctx.fillStyle=gradient(ctx,589,599,656,674,[[0,'#46444b'],[1,'#33323a']]);ctx.fill(goatee);
    if(s.avatar>0){
      const intensity=clamp(s.avatar);
      ctx.save();ctx.globalAlpha*=intensity;ctx.shadowColor=`rgba(37,246,246,${intensity})`;ctx.shadowBlur=9;ctx.fillStyle='#f5ffff';ctx.fill(m.path(ARROW,yaw));ctx.restore();
    }
    ctx.restore();
    // A nose has finite depth, rather than collapsing to a flat line in profile.
    const nose=m.project(625,528,yaw),width=Math.hypot(Math.cos(yaw*Math.PI/2),.42*Math.sin(yaw*Math.PI/2));
    const sn=Math.sin(yaw*Math.PI/2);
    ctx.save();ctx.translate(nose.x,nose.y);ctx.transform(width,0,.28*sn**3,1-.30*sn**4,0,0);ctx.translate(-625,-528);
    fill(ctx,'M588 509C600 504 650 504 663 509C673 514 656 532 632 548Q625 553 618 548C598 534 580 516 588 509Z','#101110');ctx.restore();
    ctx.restore();
  }

  function aura(ctx,s,front) {
    const amount=clamp(s.avatar);if(amount<=0)return;
    ctx.save();ctx.globalAlpha*=amount;
    const orbit=(s.powerTime || 0)*.72;
    if(!front){
      ctx.save();ctx.translate(120,130);ctx.scale(1,.98);
      const g=ctx.createRadialGradient(0,0,44,0,0,105);g.addColorStop(0,'rgba(119,241,246,0)');g.addColorStop(.5,'rgba(134,250,252,.1)');g.addColorStop(.83,'rgba(130,246,250,.58)');g.addColorStop(.92,'rgba(146,255,255,.76)');g.addColorStop(1,'rgba(52,218,235,0)');
      ellipse(ctx,0,0,105,105,g);ctx.lineWidth=2.8;ctx.strokeStyle='rgba(223,255,255,.95)';ctx.beginPath();ctx.ellipse(0,0,98,98,0,0,TAU);ctx.stroke();ctx.restore();
      // Turn the original elements around the cat, keeping the flame upright.
      ctx.translate(120,130);ctx.rotate(orbit);ctx.translate(-120,-130);
      ctx.save();ctx.translate(49,146);ctx.rotate(orbit*.5);ctx.scale(.8+.2*amount,.8+.2*amount);
      fill(ctx,'M-16 11C-32-5-13-30 3-23C16-18 15-4 6 0C11-13-4-14-10-3C-16 8-2 18 13 11C4 21-10 22-16 11Z',gradient(ctx,-20,-24,15,18,[[0,'#39c6da'],[.7,'#18aeca'],[1,'#6bdeeb']]));
      ctx.strokeStyle='#7deaf1';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-23,-3);ctx.bezierCurveTo(-16,-18,-3,-22,7,-14);ctx.stroke();ctx.restore();
      ctx.save();ctx.translate(182,91);ctx.rotate(-orbit);
      fill(ctx,'M-7 18C-18 10-15 1-10-5C-6-11 1-12 0-22C12-17 14-7 9 0C13-1 15-5 15-9C25 7 14 22 2 22C-2 22-5 20-7 18Z',gradient(ctx,-4,-20,9,23,[[0,'#ffb68a'],[.35,'#ff8156'],[1,'#ffb16b']]));
      fill(ctx,'M0 18C-7 11-5 6 0 0C2-2 2-5 2-8C9 0 6 3 5 6C5 11 11 13 8 18Z','#ffe7a0');ctx.restore();
      rock(ctx,193,137,10,.2);rock(ctx,60,191,7.5,-.25);
    } else {
      ctx.translate(120,130);ctx.rotate(orbit);ctx.translate(-120,-130);
      ctx.strokeStyle='rgba(226,255,255,.95)';ctx.lineWidth=2.3;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(159,183);ctx.bezierCurveTo(182,178,215,161,203,151);ctx.stroke();
      ctx.beginPath();ctx.moveTo(38,169);ctx.bezierCurveTo(18,183,51,210,94,214);ctx.stroke();
      ctx.strokeStyle='rgba(92,237,246,.58)';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(170,132);ctx.bezierCurveTo(186,129,195,134,196,142);ctx.stroke();
    }
    ctx.restore();
  }
  function rock(ctx,x,y,r,angle) {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    fill(ctx,`M${-r} ${-r*.35}L${-r*.2} ${-r}L${r*.83} ${-r*.62}L${r} ${r*.25}L${r*.1} ${r}L${-r*.8} ${r*.5}Z`,'#9c8e7e');
    fill(ctx,`M${-r} ${-r*.35}L${-r*.2} ${-r}L${r*.83} ${-r*.62}L0 ${r*.1}Z`,'#b9a996');
    fill(ctx,`M0 ${r*.1}L${r*.83} ${-r*.62}L${r} ${r*.25}L${r*.1} ${r}Z`,'#8c806f');ctx.restore();
  }
  function draw(ctx,s) {
    if(s.powerTime && s.avatar){
      const rise=Math.sin(s.powerTime*1.7)*s.avatar;
      s={...s,lift:s.lift-1.8*rise,headTilt:s.headTilt+.9*rise};
    }
    ctx.save();ctx.translate(0,s.lift);ctx.lineJoin='round';
    aura(ctx,s,false);tail(ctx,s);rearLegs(ctx,s);const body=torso(ctx,s);
    const arms={Left:armShape(s,'Left'),Right:armShape(s,'Right')};
    for(const side of ['Left','Right'])limb(ctx,arms[side],'upper',body);
    collar(ctx);head(ctx,s);
    // Keep the shared shoulder surface beneath the collar and head, then
    // restore the matching forearm surface and paws in front of the face.
    for(const side of ['Left','Right'])limb(ctx,arms[side],'fore',body,side==='Right');
    for(const side of ['Left','Right']){
      const a=arms[side],angle=(Math.atan2(a.tw.y,a.tw.x)-Math.PI/2)/RAD+s['paw'+side+'Angle'];
      paw(ctx,a.wx,a.wy,s['paw'+side+'Width'],s['paw'+side+'Height'],angle,s['pad'+side],body);
    }
    aura(ctx,s,true);ctx.restore();
  }
  function drawPaws(ctx,s,sides=['Left','Right']) {
    ctx.save();ctx.translate(0,s.lift);
    for(const side of sides){
      const a=armShape(s,side),angle=(Math.atan2(a.tw.y,a.tw.x)-Math.PI/2)/RAD+s['paw'+side+'Angle'];
      paw(ctx,a.wx,a.wy,s['paw'+side+'Width'],s['paw'+side+'Height'],angle,s['pad'+side]);
    }
    ctx.restore();
  }
  function drawFeet(ctx,s,sides=['Left','Right']) {
    ctx.save();ctx.translate(0,s.lift);
    for(const side of sides)paw(ctx,s['foot'+side+'X'],s['foot'+side+'Y'],13.5,8.5,s['foot'+side+'Angle'],0);
    ctx.restore();
  }
  function landmarks(s) {
    const a=s.headTilt*RAD;
    const p={head:{x:120+s.headX+42*Math.sin(a),y:131+s.headY-42*Math.cos(a)+s.lift},neck:{x:120,y:138+s.lift},tailRoot:{x:153,y:212-17*s.compact+s.lift},tailTip:{x:s.tailTipX,y:s.tailTipY+s.lift}};
    for(const side of ['Left','Right'])for(const joint of ['shoulder','elbow','wrist','hip','knee','foot'])p[joint+side]={x:s[joint+side+'X'],y:s[joint+side+'Y']+s.lift};
    return p;
  }
  const chains=['Left','Right'].map(side=>({root:'shoulder'+side,joint:'elbow'+side,end:'wrist'+side,side:side==='Left'?-1:1}));
  global.GuideRigDefinitions=global.GuideRigDefinitions||{};
  global.GuideRigDefinitions.carlo={id:'carlo',name:'Carlo',size:72,special:'avatar',order,labels,states,chains,
    assets:{},draw,drawPaws,drawFeet,landmarks,earGeometry,headGeometry,inspectHead};
})(typeof window!=='undefined'?window:globalThis);
