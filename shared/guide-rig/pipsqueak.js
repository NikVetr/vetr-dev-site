/* Pipsqueak — P22's soft collar, long sleeves and face, drawn as live geometry. */
(function(global){
  'use strict';
  const C={fur:'#d8cbbf',cream:'#f6e8dd',ear:'#d3c2b1',earDark:'#574f49',nose:'#48403d',green:'#4f6b4a',gold:'#f5c448'};
  const cache=new Map();
  const path=d=>{if(!cache.has(d))cache.set(d,new global.Path2D(d));return cache.get(d);};
  const mix=(a,b,t)=>a+(b-a)*t;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const RAD=Math.PI/180;
  const AURA='M120 12L139 45L151 29L161 66L181 48L179 89L201 73L191 116L214 104L198 150L220 143Q211 196 181 217Q149 235 120 231Q91 235 59 217Q29 196 20 143L42 150L26 104L49 116L39 73L61 89L59 48L79 66L89 29L101 45Z';
  const AURA_INNER='M120 36L132 65L147 54L153 92L171 79L166 120L187 108L177 154L201 144Q186 199 155 218Q120 228 85 218Q54 199 39 144L63 154L53 108L74 120L69 79L87 92L93 54L108 65Z';

  // The approved frontal contours are the common material coordinates for
  // the live skin, markings and smoothly authored turned silhouette.
  const FRONT_HEAD=[120,20,105,20,96,29,94,40,91,50,98,58,105,68,109,75,109.7,86,109.7,98,116.5666667,101,123.4333333,101,130.3,98,130.3,86,131,75,135,68,142,58,149,50,146,40,144,29,135,20,120,20];

  function fill(ctx,d,color){ctx.fillStyle=color;ctx.fill(path(d));}
  function ellipse(ctx,x,y,rx,ry,color){ctx.beginPath();ctx.ellipse(x,y,Math.max(.001,rx),Math.max(.001,ry),0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
  function gradient(ctx,x0,y0,x1,y1,stops){const g=ctx.createLinearGradient(x0,y0,x1,y1);for(const[t,c]of stops)g.addColorStop(t,c);return g;}
  function wool(ctx){return gradient(ctx,92,125,150,225,[[0,'#56734e'],[.42,'#4d6a47'],[1,'#3c5939']]);}

  function taperedBone(p,a,b,ra,rb){
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    if(length<.001){p.moveTo(a.x+ra,a.y);p.arc(a.x,a.y,Math.max(ra,rb),0,Math.PI*2);p.closePath();return;}
    const nx=-dy/length,ny=dx/length,angle=Math.atan2(ny,nx);
    p.moveTo(a.x+nx*ra,a.y+ny*ra);p.lineTo(b.x+nx*rb,b.y+ny*rb);p.arc(b.x,b.y,rb,angle,angle-Math.PI,true);
    p.lineTo(a.x-nx*ra,a.y-ny*ra);p.arc(a.x,a.y,ra,angle+Math.PI,angle,true);p.closePath();
  }
  function limb(s,side){
    const S={x:s['shoulder'+side+'X'],y:s['shoulder'+side+'Y']},E={x:s['elbow'+side+'X'],y:s['elbow'+side+'Y']},W={x:s['wrist'+side+'X'],y:s['wrist'+side+'Y']};
    const dx=W.x-E.x,dy=W.y-E.y,length=Math.max(.001,Math.hypot(dx,dy)),ux=dx/length,uy=dy/length;
    const end={x:W.x-ux*6.6,y:W.y-uy*6.6};
    const upper=new global.Path2D(),lower=new global.Path2D();
    taperedBone(upper,S,E,9.1,7.4);taperedBone(lower,E,end,7.4,7.0);
    const p=new global.Path2D();p.addPath(upper);p.addPath(lower);
    return{path:p,upper,lower,S,E,W,end,ux,uy,angle:Math.atan2(dy,dx)-Math.PI/2};
  }

  const base={
    lift:0,crouch:0,headY:0,yaw:0,powerup:0,earFlat:0,
    shoulderLeftX:102,shoulderLeftY:130,shoulderRightX:138,shoulderRightY:130,
    elbowLeftX:104,elbowLeftY:176,wristLeftX:104,wristLeftY:222.6,
    elbowRightX:136,elbowRightY:176,wristRightX:136,wristRightY:222.6,
    pawLeftAngle:0,pawRightAngle:0,pawLeftWidth:8,pawRightWidth:8,pawLeftHeight:5.4,pawRightHeight:5.4,padLeft:0,padRight:0,
    footLeftX:104,footLeftY:222.6,footRightX:136,footRightY:222.6,footLeftAngle:0,footRightAngle:0,
    eyeOpen:1,eyeSmile:1,gazeX:0,gazeY:0,pupilScale:1
  };
  const make=overrides=>Object.assign({},base,overrides);
  const states={
    idle:make(),
    point:make({elbowRightX:173,elbowRightY:146,wristRightX:209,wristRightY:140,pawRightHeight:6.2}),
    happy:make({elbowLeftX:82,elbowLeftY:165,wristLeftX:94,wristLeftY:135,elbowRightX:158,elbowRightY:165,wristRightX:146,wristRightY:135,eyeOpen:0}),
    leap:make({lift:-20,crouch:1,headY:18,shoulderLeftY:143,shoulderRightY:143,elbowLeftX:78,elbowLeftY:178,wristLeftX:100,wristLeftY:199,elbowRightX:162,elbowRightY:178,wristRightX:140,wristRightY:199,footLeftX:99,footLeftY:222.6,footRightX:141,footRightY:222.6,footLeftAngle:-18,footRightAngle:18}),
    wave:make({elbowRightX:168,elbowRightY:151,wristRightX:184,wristRightY:110,pawRightHeight:6.5,padRight:1}),
    curious:make({elbowRightX:164,elbowRightY:163,wristRightX:161,wristRightY:127,pawRightAngle:4,yaw:.6,gazeX:.5,gazeY:-.2}),
    think:make({elbowRightX:162,elbowRightY:160,wristRightX:134,wristRightY:113,pawRightAngle:8,gazeX:-.45,gazeY:-.4}),
    rest:make({elbowLeftX:103,elbowLeftY:174,wristLeftX:105,wristLeftY:215,elbowRightX:137,elbowRightY:174,wristRightX:135,wristRightY:215,eyeOpen:.42}),
    celebrate:make({elbowLeftX:72,elbowLeftY:151,wristLeftX:56,wristLeftY:110,elbowRightX:168,elbowRightY:151,wristRightX:184,wristRightY:110,eyeOpen:0}),
    powerup:make({crouch:1,headY:12,powerup:1,shoulderLeftX:102,shoulderLeftY:137,shoulderRightX:138,shoulderRightY:137,elbowLeftX:85,elbowLeftY:174,wristLeftX:93,wristLeftY:143,pawLeftWidth:8.5,pawLeftHeight:6.4,elbowRightX:155,elbowRightY:174,wristRightX:147,wristRightY:143,pawRightWidth:8.5,pawRightHeight:6.4,footLeftX:88,footLeftY:222.6,footRightX:152,footRightY:222.6})
  };
  states['head-three-quarter-left']=make({yaw:-.6});states['head-three-quarter-right']=make({yaw:.6});states['head-profile-left']=make({yaw:-1});states['head-profile-right']=make({yaw:1});
  const directions={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1],'up-left':[-1,-1],'up-right': [1,-1],'down-left':[-1,1],'down-right':[1,1]};
  for(const[name,gaze]of Object.entries(directions))states['look-'+name]=make({gazeX:gaze[0],gazeY:gaze[1]});
  states.blink=make({eyeOpen:0,eyeSmile:0});states.sleepy=make({eyeOpen:.42});states.surprised=make({pupilScale:.72});states.airplane=make({earFlat:1});
  states['jump-ready']=make({crouch:1,headY:14,shoulderLeftY:140,shoulderRightY:140,elbowLeftX:91,elbowLeftY:178,elbowRightX:149,elbowRightY:178});
  states['jump-land']=make({crouch:1,headY:14,shoulderLeftY:140,shoulderRightY:140,elbowLeftX:87,elbowLeftY:181,wristLeftX:101,wristLeftY:222.6,elbowRightX:153,elbowRightY:181,wristRightX:139,wristRightY:222.6,footLeftX:101,footRightX:139});
  const actions={jump:{label:'Jump',duration:1100,keyframes:[{at:0,pose:'idle'},{at:.18,pose:'jump-ready'},{at:.48,pose:'leap'},{at:.76,pose:'jump-land'},{at:1,pose:'idle'}]}};
  const order=['idle','point','happy','leap','wave','curious','think','rest','celebrate','head-three-quarter-left','head-three-quarter-right','head-profile-left','head-profile-right','powerup',...Object.keys(directions).map(n=>'look-'+n),'blink','sleepy','surprised','airplane','jump-ready','jump-land'];
  const labels=Object.fromEntries(order.map(id=>[id,id==='airplane'?'Airplane ears':id==='powerup'?'Golden power-up':id.replace(/^head-/,'Head ').replace(/^look-/,'Look ').replace(/-/g,' ').replace(/^./,c=>c.toUpperCase())]));

  function pawShape(ctx,w,h,paint){
    ctx.beginPath();ctx.moveTo(-w*.78,-h*.82);ctx.bezierCurveTo(-w*.45,-h*1.04,w*.45,-h*1.04,w*.78,-h*.82);
    ctx.bezierCurveTo(w*1.05,-h*.32,w*1.05,h*.42,w*.78,h*.76);ctx.bezierCurveTo(w*.42,h*1.08,-w*.42,h*1.08,-w*.78,h*.76);
    ctx.bezierCurveTo(-w*1.05,h*.42,-w*1.05,-h*.32,-w*.78,-h*.82);ctx.closePath();ctx.fillStyle=paint;ctx.fill();
  }
  function toes(ctx,w,h,alpha=1){
    ctx.save();ctx.globalAlpha*=alpha;ctx.beginPath();ctx.moveTo(-w*.3,-h*.12);ctx.quadraticCurveTo(-w*.44,h*.4,-w*.3,h*.87);ctx.moveTo(w*.3,-h*.1);ctx.quadraticCurveTo(w*.43,h*.4,w*.3,h*.87);
    ctx.strokeStyle='#b8a292';ctx.lineWidth=1.1;ctx.lineCap='round';ctx.stroke();ctx.restore();
  }
  function paw(ctx,s,side,arm){
    const w=s['paw'+side+'Width'],h=s['paw'+side+'Height'];
    ctx.save();ctx.translate(arm.W.x,arm.W.y);ctx.rotate(arm.angle+s['paw'+side+'Angle']*RAD);
    pawShape(ctx,w,h,gradient(ctx,-w,-h,w,h,[[0,'#fbf0e5'],[.55,C.cream],[1,'#dfcdc0']]));
    const pad=clamp(s['pad'+side],0,1);toes(ctx,w,h,1-pad);
    ctx.globalAlpha*=pad;ellipse(ctx,0,-.2,3.3,2.8,'#baa69b');ellipse(ctx,-3.7,2.7,1.4,1.3,'#baa69b');ellipse(ctx,0,3.4,1.4,1.3,'#baa69b');ellipse(ctx,3.7,2.7,1.4,1.3,'#baa69b');ctx.restore();
  }
  function sleeve(ctx,arm,part){
    const shape=arm[part];
    ctx.fillStyle=wool(ctx);ctx.fill(shape);ctx.save();ctx.clip(shape);
    ctx.fillStyle=gradient(ctx,arm.S.x,arm.S.y,arm.end.x,arm.end.y,[[0,'rgba(135,160,114,0)'],[.25,'rgba(135,160,114,.015)'],[.6,'rgba(135,160,114,.10)'],[1,'rgba(135,160,114,.22)']]);
    ctx.fill(shape);ctx.restore();
  }
  function cuff(ctx,arm){
    ctx.save();ctx.translate(arm.end.x,arm.end.y);ctx.rotate(arm.angle);
    ellipse(ctx,0,0,8.5,3.1,gradient(ctx,0,-3.1,0,3.1,[[0,'#648456'],[.42,'#597a4e'],[1,'#46673e']]));ctx.restore();
  }
  function bodyPath(s){
    const t=clamp(s.crouch,0,1),v=(a,b)=>mix(a,b,t),p=new global.Path2D();
    p.moveTo(v(105,104),v(117,125));p.bezierCurveTo(v(96,94),v(126,135),v(88,83),v(138,152),v(87,82),v(151,168));
    p.bezierCurveTo(v(85,80),v(164,183),v(91,84),v(175,188),v(87,81),v(187,199));
    p.bezierCurveTo(v(82,76),v(200,209),v(80,79),v(214,217),v(89,88),v(219,221));
    p.bezierCurveTo(102,224,138,224,v(151,152),v(219,221));
    p.bezierCurveTo(v(160,161),v(214,217),v(158,164),v(200,209),v(153,159),v(187,199));
    p.bezierCurveTo(v(149,156),v(175,188),v(155,160),v(164,183),v(153,158),v(151,168));
    p.bezierCurveTo(v(152,157),v(138,152),v(144,146),v(126,135),v(135,136),v(117,125));p.closePath();return p;
  }
  function body(ctx,s,shape,arms){
    ctx.fillStyle=wool(ctx);ctx.fill(shape);ctx.save();ctx.clip(shape);
    // Soft contact shading separates a foreleg lying in front of the sweater.
    const transform=ctx.getTransform(),scale=Math.hypot(transform.a,transform.b);
    for(const arm of Object.values(arms)){
      ctx.save();ctx.shadowColor='rgba(21,42,20,.2)';ctx.shadowBlur=2.4*scale;ctx.shadowOffsetX=.7*scale;ctx.shadowOffsetY=1.1*scale;
      ctx.fillStyle='rgba(21,42,20,.16)';ctx.fill(arm.path);ctx.restore();
    }
    const hem=219+2*clamp(s.crouch,0,1);ctx.beginPath();ctx.moveTo(83,hem-2);ctx.quadraticCurveTo(120,hem+3,157,hem-2);ctx.strokeStyle='rgba(27,51,25,.06)';ctx.lineWidth=4;ctx.stroke();ctx.restore();
  }
  function collarContact(ctx,s,shape,arms){
    // The rolled collar shades the same continuous cloth underneath it, even
    // when an upper sleeve is raised. Clip the feathered shade to real cloth.
    const cloth=new global.Path2D(shape);cloth.addPath(arms.Left.upper);cloth.addPath(arms.Right.upper);
    ctx.save();ctx.clip(cloth);ctx.translate(120,121.7+s.headY);ctx.scale(1,.26);
    const shade=ctx.createRadialGradient(0,-5,0,0,-5,29);
    shade.addColorStop(0,'rgba(24,45,20,.23)');shade.addColorStop(.6,'rgba(24,45,20,.18)');shade.addColorStop(1,'rgba(24,45,20,0)');
    ctx.fillStyle=shade;ctx.fillRect(-29,-34,58,58);ctx.restore();
  }
  function rearPaw(ctx,s,side){
    ctx.save();ctx.translate(s['foot'+side+'X'],s['foot'+side+'Y']);ctx.rotate(s['foot'+side+'Angle']*RAD);
    pawShape(ctx,7.2,5.4,gradient(ctx,-6,-5,6,6,[[0,'#f7ede1'],[1,'#e2d1c2']]));toes(ctx,7.2,5.4,.8);ctx.restore();
  }
  function feet(ctx,s){
    // Raising an arm reveals its planted hind paw continuously. The resting
    // hind paws sit directly behind the foreground paws, as in the selected PNG.
    for(const side of ['Left','Right']){
      const x=s['foot'+side+'X'],y=s['foot'+side+'Y'],hip=side==='Left'?101:139;
      ctx.beginPath();ctx.moveTo(hip-5,210);ctx.quadraticCurveTo(x-4,y-6,x-5,y);ctx.quadraticCurveTo(x,y+2,x+5,y);ctx.quadraticCurveTo(x+5,y-7,hip+5,210);ctx.closePath();ctx.fillStyle='#e8d9cb';ctx.fill();
      rearPaw(ctx,s,side);
    }
  }
  function collar(ctx,s,front){
    ctx.save();ctx.translate(0,s.headY);
    if(!front){
      fill(ctx,'M96 94C95 82 143 81 144 94L144 108C145 119 134 123 120 123C104 123 94 118 96 108Z',gradient(ctx,98,85,143,120,[[0,'#5b7b51'],[.6,'#4d6d44'],[1,'#405d37']]));
      ellipse(ctx,120,93,21.5,8.6,gradient(ctx,105,87,136,100,[[0,'#45673c'],[1,'#31522d']]));
    }else{
      fill(ctx,'M96 93C101 103 139 104 144 93C144 100 144 104 145 109C148 119 136 123 120 123C104 123 92 119 95 109C96 103 96 98 96 93Z',gradient(ctx,120,94,120,123,[[0,'#607f52'],[.43,'#56754a'],[.78,'#4b693f'],[1,'#3d5a34']]));
    }
    ctx.restore();
  }
  function eyeAperture(ctx,open,smile,orientation){
    const x=n=>n*orientation,bend=4.5*smile*(1-open);
    const upper1=mix(1.33-bend,-6.5,open),upper2=mix(2.67-bend,-5.3,open);
    const lower1=mix(2.67-bend,3.4,open),lower2=mix(1.33-bend,6.2,open);
    ctx.beginPath();ctx.moveTo(x(-6.6),0);ctx.bezierCurveTo(x(-2.6),upper1,x(3.5),upper2,x(6.6),4);
    ctx.bezierCurveTo(x(3.5),lower1,x(-2.6),lower2,x(-6.6),0);ctx.closePath();
  }
  function eye(ctx,s,x,y,sx,sy,orientation){
    if(sx<.0001)return;
    const open=clamp(s.eyeOpen,0,1);ctx.save();ctx.translate(x,y+s.headY);ctx.scale(sx,sy);
    if(open>0){
      ctx.save();eyeAperture(ctx,open,s.eyeSmile,orientation);ctx.clip();ctx.fillStyle='#fffdf9';ctx.fillRect(-10,-9,20,18);
      // White sclera stays inside the unchanged almond-shaped aperture.
      // A smaller iris leaves visible whites while the bounded gaze keeps its pupil readable.
      const gx=clamp(s.gazeX,-1,1),gy=clamp(s.gazeY,-1,1),distance=Math.max(1,Math.hypot(gx,gy));
      ctx.translate(gx/distance*3.8,gy/distance*2.7);ctx.scale(s.pupilScale,s.pupilScale);
      // The existing activation channel carries the brown iris into blue-green.
      // Keep its original colors exact at rest, with a continuous mode transition.
      const power=clamp(s.powerup,0,1),irisColor=(normal,charged)=>'rgb('+normal.map((v,i)=>mix(v,charged[i],power)).join(',')+')';
      const iris=power===0?[[0,'#8b7d6a'],[.44,'#665f54'],[1,'#4f4c45']]:[
        [0,irisColor([139,125,106],[112,223,208])],[.44,irisColor([102,95,84],[52,181,172])],[1,irisColor([79,76,69],[28,133,134])]
      ];
      ellipse(ctx,0,.1,4.4,4.3,gradient(ctx,-3,-4,4,5,iris));
      ellipse(ctx,.1,.1,2.7,3.0,'#302f2d');ellipse(ctx,.9,-1.7,1.0,1.0,'#ffffff');ctx.restore();
    }
    // One continuous lid settles into the existing closed curve. Two stacked
    // strokes made the last blink frame brighten when the upper one vanished.
    const closing=clamp(1-open/.12,0,1),closed=closing*closing*(3-2*closing);
    const lid1=1.33-4.5*s.eyeSmile,lid2=2.67-4.5*s.eyeSmile;
    ctx.beginPath();ctx.moveTo(mix(-6.9,-6.5,closed)*orientation,mix(-.15,0,closed));
    ctx.bezierCurveTo(-2.6*orientation,mix(mix(lid1,-6.5,open),lid1,closed),3.5*orientation,mix(mix(lid2,-5.3,open),lid2,closed),mix(6.6,6.5,closed)*orientation,4);
    ctx.strokeStyle='rgb('+mix(50,80,closed)+','+mix(47,72,closed)+','+mix(43,63,closed)+')';ctx.lineWidth=mix(.85,1.2,closed);ctx.lineCap='round';ctx.stroke();ctx.restore();
  }
  // The frontal material loft supplies corresponding skin and eye points.
  // A shared deformation below shapes the turn without rolling the neck or
  // moving facial features independently of their surface.
  function cubicPoint(a,b,c,d,t){const u=1-t;return{x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,y:u*u*u*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t*t*t*d.y};}
  function cubicContour(coords,steps=18){const out=[{x:coords[0],y:coords[1]}];let p=out[0];for(let i=2;i<coords.length;i+=6){const b={x:coords[i],y:coords[i+1]},c={x:coords[i+2],y:coords[i+3]},d={x:coords[i+4],y:coords[i+5]};for(let n=1;n<=steps;n++)out.push(cubicPoint(p,b,c,d,n/steps));p=d;}return out;}
  const FRONT_LEFT=cubicContour(FRONT_HEAD.slice(0,20),64).sort((a,b)=>a.y-b.y);
  const HEAD_DEPTH=[[20,0,0],[26,14,-12],[34,18,-18],[44,19,-19],[50,22,-17],[56,26,-8],[62,30,2],[68,33,9],[73,35,14],[77,34,23.5],[81,32,25.5],[82,30.8,27],[85,11,-10],[90,10.3,-10.3],[100,10.3,-10.3]];
  function depthAt(y,column){
    let i=0;while(i<HEAD_DEPTH.length-2&&y>HEAD_DEPTH[i+1][0])i++;
    const p=HEAD_DEPTH[i],q=HEAD_DEPTH[i+1],h=q[0]-p[0],t=clamp((y-p[0])/h,0,1);
    const slope=j=>{if(j===0)return(HEAD_DEPTH[1][column]-HEAD_DEPTH[0][column])/(HEAD_DEPTH[1][0]-HEAD_DEPTH[0][0]);if(j===HEAD_DEPTH.length-1)return(HEAD_DEPTH[j][column]-HEAD_DEPTH[j-1][column])/(HEAD_DEPTH[j][0]-HEAD_DEPTH[j-1][0]);const a=(HEAD_DEPTH[j][column]-HEAD_DEPTH[j-1][column])/(HEAD_DEPTH[j][0]-HEAD_DEPTH[j-1][0]),b=(HEAD_DEPTH[j+1][column]-HEAD_DEPTH[j][column])/(HEAD_DEPTH[j+1][0]-HEAD_DEPTH[j][0]);return a*b<=0?0:2*a*b/(a+b);};
    const t2=t*t,t3=t2*t;return(2*t3-3*t2+1)*p[column]+(t3-2*t2+t)*h*slope(i)+(-2*t3+3*t2)*q[column]+(t3-t2)*h*slope(i+1);
  }
  function loftExact(y){
    let lo=0,hi=FRONT_LEFT.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(FRONT_LEFT[m].y<y)lo=m;else hi=m;}
    const p=FRONT_LEFT[lo],q=FRONT_LEFT[hi],t=clamp((y-p.y)/Math.max(.00001,q.y-p.y),0,1),rx=Math.max(.001,120-mix(p.x,q.x,t));
    const front=depthAt(y,1),back=depthAt(y,2);
    // The crown follows an elliptical dome: finite radial slopes at the pole
    // would create a triangular peak when the frontal view rotates to profile.
    const d=clamp((y-28)/12,0,1),blend=d*d*(3-2*d);
    return{rx,zc:(front+back)/2*blend,rz:mix(rx*.735,(front-back)/2,blend)};
  }
  // Bounded, immutable sampling removes spline solves from animation frames.
  const LOFT_GRID=Array.from({length:641},(_,i)=>loftExact(20+i/8));
  function loft(y){const f=clamp((y-20)*8,0,640),i=Math.min(639,Math.floor(f)),t=f-i,a=LOFT_GRID[i],b=LOFT_GRID[i+1];return{rx:mix(a.rx,b.rx,t),zc:mix(a.zc,b.zc,t),rz:mix(a.rz,b.rz,t)};}
  function surface(x,y){const l=loft(y),n=clamp(x/l.rx,-1,1);return l.zc+l.rz*Math.sqrt(Math.max(0,1-n*n));}
  function projectPoint(x,y,z,angle){return{x:120+x*Math.cos(angle)+z*Math.sin(angle),y,z:z*Math.cos(angle)-x*Math.sin(angle),depth:z};}
  function preparedPoint(p){return{...p,l:loft(p.y),z:surface(p.x-120,p.y)};}
  function surfacePoint(p,sn,cs){const z=p.z===undefined?surface(p.x-120,p.y):p.z;return{x:120+(p.x-120)*cs+z*sn,y:p.y,depth:z};}
  function visibleLine(points,angle){
    const sn=Math.sin(angle),cs=Math.cos(angle),lipLimit=7.29*cs/(8*Math.max(.000001,Math.abs(sn)));
    const inside=p=>{const l=p.l||loft(p.y),w=Math.hypot(l.rx*cs,l.rz*sn),t=Math.min(l.rx*l.rx*cs/Math.max(.00001,w),lipLimit);return Math.min(l.rx-Math.abs(p.x-120),sn>=0?t-(p.x-120):t+(p.x-120));},runs=[];
    let run=[];
    for(let i=1;i<points.length;i++){
      let a=points[i-1],b=points[i],ga=inside(a),gb=inside(b);
      if(ga<0&&gb<0){if(run.length)runs.push(run);run=[];continue;}
      if((ga>=0)!==(gb>=0)){let lo=0,hi=1;for(let n=0;n<20;n++){const t=(lo+hi)/2,p={x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)};if((inside(p)>=0)===(ga>=0))lo=t;else hi=t;}const t=(lo+hi)/2,p=lipPoint({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)});if(ga<0)a=p;else b=p;}
      if(!run.length)run.push(surfacePoint(a,sn,cs));run.push(surfacePoint(b,sn,cs));
      if(gb<0){runs.push(run);run=[];}
    }
    if(run.length)runs.push(run);return runs;
  }
  function polygon(ctx,points,close=true){if(!points.length)return;let p=points;if(close){let area=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];area+=a.x*b.y-a.y*b.x;}if(area<0)p=[...p].reverse();}ctx.moveTo(p[0].x,p[0].y);for(let i=1;i<p.length;i++)ctx.lineTo(p[i].x,p[i].y);if(close)ctx.closePath();}
  // The jaw ends at its own chin. Continuing this surface down to the collar
  // would paint over the neck and erase the underside of the muzzle on turns.
  const HEAD_ROWS=Array.from({length:123},(_,i)=>({y:20+i*.5,...loft(20+i*.5)}));
  const NECK_ROWS=Array.from({length:93},(_,i)=>{const y=54+i*.5,rx=Math.min(loft(y).rx,10.3+1.7*Math.exp(-(((y-64)/12)**2))),front=10.3+4.2*Math.exp(-(((y-66)/11)**2)),back=-10.3-4.5*Math.exp(-(((y-62)/14)**2));return{y,rx,zc:(front+back)/2,rz:(front-back)/2};});
  const EYE_ANCHORS=[-1,1].map(side=>{const x=side*14,y=44,h=.03;return{side,x,y,z:surface(x,y),zx:(surface(x+h,y)-surface(x-h,y))/(2*h),zy:(surface(x,y+h)-surface(x,y-h))/(2*h)};});
  const NOSE_DEPTH=surface(0,72.8);
  // The little frontal smile wraps a few units around the lower muzzle. Its
  // far side turns out of sight; in profile the near half is a short crease.
  function lipPoint(p){const q=preparedPoint(p);q.z-=4*((q.x-120)/2.7)**2;return q;}
  const MOUTH_LINE=Array.from({length:25},(_,i)=>{const t=i/24,u=1-t;return lipPoint({x:u*u*117.3+2*u*t*120+t*t*122.7,y:u*u*79.3+2*u*t*81.1+t*t*79.3});});
  // A folded pinna has a broad root and a softly tapered free tip. Its
  // rearward depth keeps the hanging flap visible when the head turns.
  const EAR_ROOT={x:106,y:35,z:-8},EAR_HINGE={x:98,y:24,z:-11.6},EAR_TIP={x:78,y:43,z:-28};
  const earEase=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  // Only earFlat retracts the pinna into a narrow fold pressed against the
  // nape. Its closed surface turns out of view behind the skull. The two
  // articulated segment lengths and root stay fixed throughout each mode.
  function earPose(power,flat){const p=earEase(power),f=earEase(flat);return{raise:mix(42*p,0,f)*RAD,unfold:80*p*(1-f)*RAD,back:22*p*(1-f)*RAD,retract:-60*f*RAD,tuck:60*f*RAD,flat:f};}
  function earRotate(p,center,axis,angle){
    const v={x:p.x-center.x,y:p.y-center.y,z:p.z-center.z},c=Math.cos(angle),n=Math.sin(angle),d=v.x*axis.x+v.y*axis.y+v.z*axis.z;
    return{x:center.x+v.x*c+(axis.y*v.z-axis.z*v.y)*n+axis.x*d*(1-c),y:center.y+v.y*c+(axis.z*v.x-axis.x*v.z)*n+axis.y*d*(1-c),z:center.z+v.z*c+(axis.x*v.y-axis.y*v.x)*n+axis.z*d*(1-c)};
  }
  function earFrame(s,side,angle,power){
    const pose=earPose(power,clamp(s.earFlat||0,0,1)),sn=Math.sin(angle),facing=angle-side*pose.retract,width=mix(Math.hypot(Math.cos(angle),.75*Math.sin(angle)),0.5*Math.hypot(Math.cos(facing),.35*Math.sin(facing)),pose.flat);
    // A normal yaw rotates the same folded ear; it never triggers retraction.
    function rootPoint(point,back){let p=earRotate(point,EAR_ROOT,{x:0,y:0,z:1},pose.raise);p=earRotate(p,EAR_ROOT,{x:1,y:0,z:0},back);return pose.retract?earRotate(p,EAR_ROOT,{x:0,y:1,z:0},pose.retract):p;}
    function localPoint(point,flap=false,back=pose.back){
      let p=flap?earRotate(point,EAR_HINGE,{x:0,y:0,z:1},pose.unfold):point;
      p=rootPoint(p,back);if(flap&&pose.tuck)p=earRotate(p,rootPoint(EAR_HINGE,back),{x:1,y:0,z:0},pose.tuck);
      return{x:side*(120-p.x),y:p.y,z:p.z};
    }
    const attachment={x:-6*Math.sin(angle),y:6*(1-Math.cos(angle)**4)};
    const project=(p,flap=false,back=pose.back)=>{const q=localPoint(p,flap,back),r=projectPoint(q.x,q.y,q.z,angle);return{x:r.x+attachment.x,y:r.y+attachment.y,z:r.z};};
    function minimum(back){return Math.min(...[[EAR_ROOT,false,7.6],[EAR_HINGE,false,9],[EAR_TIP,true,3.8]].map(([p,flap,r])=>headWorld(project(p,flap,back),s).y-r*width));}
    const clearance=12.3;
    if(minimum(pose.back)<clearance){let lo=pose.back,hi=68*RAD;for(let i=0;i<14;i++){const mid=(lo+hi)/2;if(minimum(mid)<clearance)lo=mid;else hi=mid;}pose.back=hi;}
    return{pose,width,attachment,root:project(EAR_ROOT),hinge:project(EAR_HINGE),tip:project(EAR_TIP,true),root3D:localPoint(EAR_ROOT),hinge3D:localPoint(EAR_HINGE),tip3D:localPoint(EAR_TIP,true)};
  }
  function earGeometry(s,side){
    if(side!=='Left'&&side!=='Right'&&side!==-1&&side!==1)throw new TypeError('Ear side must be Left, Right, -1 or 1.');
    side=side==='Left'?-1:side==='Right'?1:side;
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,rig=earFrame(s,side,angle,clamp(s.powerup,0,1)),length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    return{frame:'head-local 3D before yaw projection and cranial attachment',side,earFlat:clamp(s.earFlat||0,0,1),root:rig.root3D,hinge:rig.hinge3D,tip:rig.tip3D,attachment:rig.attachment,lengths:{rootToHinge:length(rig.root3D,rig.hinge3D),hingeToTip:length(rig.hinge3D,rig.tip3D)},angles:{raise:rig.pose.raise,unfold:rig.pose.unfold,back:rig.pose.back,retract:rig.pose.retract,tuck:rig.pose.tuck}};
  }
  function earLobe(p,a,b,ra,rb,bend=0,taper=false){
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
    if(length<.001){p.moveTo(a.x+ra,a.y);p.arc(a.x,a.y,Math.max(ra,rb),0,Math.PI*2);p.closePath();return;}
    const ux=dx/length,uy=dy/length,nx=-uy,ny=ux,angle=Math.atan2(ny,nx);
    p.moveTo(a.x+nx*ra,a.y+ny*ra);
    p.bezierCurveTo(a.x+dx*.3+nx*(ra+bend),a.y+dy*.3+ny*(ra+bend),b.x-dx*.2+nx*(rb+.7+bend*(taper?.3:1)),b.y-dy*.2+ny*(rb+.7+bend*(taper?.3:1)),b.x+nx*rb,b.y+ny*rb);
    p.arc(b.x,b.y,rb,angle,angle-Math.PI,true);
    p.bezierCurveTo(b.x-dx*.2-nx*(rb+.7-bend*(taper?.3:1)),b.y-dy*.2-ny*(rb+.7-bend*(taper?.3:1)),a.x+dx*.3-nx*(ra-bend),a.y+dy*.3-ny*(ra-bend),a.x-nx*ra,a.y-ny*ra);
    p.arc(a.x,a.y,ra,angle+Math.PI,angle,true);p.closePath();
  }
  function earParts(s,side){
    if(side!=='Left'&&side!=='Right'&&side!==-1&&side!==1)throw new TypeError('Ear side must be Left, Right, -1 or 1.');
    side=side==='Left'?-1:side==='Right'?1:side;
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,power=clamp(s.powerup,0,1),rig=earFrame(s,side,angle,power),w=rig.width,R=rig.root,H=rig.hinge,T=rig.tip,open=Math.max(earEase(power),rig.pose.flat);
    const base=new global.Path2D(),flap=new global.Path2D();earLobe(base,R,H,7.6*w,9*w);earLobe(flap,H,T,8.2*w,1.8*w,-side*3.5*w*(1-open),true);
    const innerBase=new global.Path2D(),innerH={x:mix(H.x,R.x,.16),y:mix(H.y,R.y,.16)};earLobe(innerBase,R,innerH,6.5*w,3.8*w);
    const innerA={x:mix(H.x,T.x,.13),y:mix(H.y,T.y,.13)},innerB={x:mix(H.x,T.x,.84),y:mix(H.y,T.y,.84)},inside=new global.Path2D();earLobe(inside,innerA,innerB,4.9*w,1.35*w);
    return{frame:'character-local 2D before headY and lift',side,base,flap,innerBase,inside,root:R,hinge:H,tip:T,width:w,tipRadius:1.8*w,innerOpacity:(earEase(power)*(1-rig.pose.flat)+.06*rig.pose.flat)*.84,layer:'behind head'};
  }
  function drawEar(ctx,s,side,angle,power,paint){
    const parts=earParts(s,side);
    ctx.fillStyle=paint;ctx.fill(parts.base);ctx.fill(parts.flap);
    ctx.save();ctx.clip(parts.base);ctx.fillStyle=C.earDark;ctx.fill(parts.innerBase);ctx.restore();
    ctx.save();ctx.clip(parts.flap);ctx.globalAlpha*=parts.innerOpacity;ctx.fillStyle=C.earDark;ctx.fill(parts.inside);ctx.restore();
  }

  function headWorld(p,s){return{x:p.x,y:p.y+s.headY+s.lift};}
  // Corresponding material bands keep the selected front intact while the
  // turned silhouette has a compact cranium, a jaw shelf, and a level muzzle.
  // Every skin marking and facial anchor uses this same continuous mapping.
  const PROFILE_BANDS=[
    [20,113,27,113,27],[26,102,29,126,29],[34,98,38,133,36],
    [44,98,52,140,43],[50,100,60,150,47],[56,109,67,158,49],
    [62,125,68,163,50],[68,142,64,166,51],[73,155,60,167,53],
    [77,158,59.5,166,56.5],[81,160,59,163,58.5],[84,161,59,162,59]
  ];
  let cachedTurnAngle=NaN,cachedTurnFrame;
  function turnFrame(angle){if(angle!==cachedTurnAngle){const sn=Math.sin(angle),cs=Math.cos(angle);cachedTurnAngle=angle;cachedTurnFrame={sn,cs,side:sn<0?-1:1,weight:1-cs**4,middle:4*sn*sn*cs*cs};}return cachedTurnFrame;}
  // The lower muzzle comes around a little later than the cranium. This
  // spreads its rise across the turn instead of flattening it at half-yaw.
  function skinWeight(y,angle){const{cs,weight}=turnFrame(angle),t=clamp((y-48)/18,0,1);return mix(weight,1-cs**3,t*t*(3-2*t));}
  function profileBand(y){
    let i=0;while(i<PROFILE_BANDS.length-2&&y>PROFILE_BANDS[i+1][0])i++;
    const a=PROFILE_BANDS[i],b=PROFILE_BANDS[i+1],t=clamp((y-a[0])/(b[0]-a[0]),0,1),out=[];
    for(let k=1;k<5;k++){
      const prev=PROFILE_BANDS[Math.max(0,i-1)],next=PROFILE_BANDS[Math.min(PROFILE_BANDS.length-1,i+2)],span=b[0]-a[0];
      const ma=(b[k]-prev[k])/(b[0]-prev[0]),mb=(next[k]-a[k])/(next[0]-a[0]),t2=t*t,t3=t2*t;
      out.push((2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*span*ma+(-2*t3+3*t2)*b[k]+(t3-t2)*span*mb);
    }
    return out;
  }
  function faceDepthSlope(l,z,y,angle){const weight=skinWeight(y,angle),b=profileBand(y),u=clamp((z-l.zc+l.rz)/(2*Math.max(.00001,l.rz)),0,1);return 1-weight+weight*5*(b[2]-b[0])/(2*Math.max(.00001,l.rz))*u**4;}
  // A fixed rounded jaw cross-section replaces the old 85% mid-turn
  // squeeze. Its width now foreshortens with the head, without shrinking
  // and then expanding as it reaches profile. The neck is independent.
  function jawScale(y){const t=clamp((y-64)/19,0,1);return 1-.58*t*t*(3-2*t);}
  function jawDrop(y,u,angle){const t=clamp((y-59)/18,0,1);return 2.5*turnFrame(angle).middle*Math.sin(Math.PI*t)**2*(1-u);}
  let sectionAngle=NaN;
  const sectionCache=new Array(125);
  function sectionExtrema(y,l,b,angle){
    if(angle!==sectionAngle){sectionAngle=angle;sectionCache.fill(undefined);}
    const row=(y-20)*2,index=Number.isInteger(row)&&row>=0&&row<=122?row:y===82.3?123:y===83?124:-1;
    if(index>=0&&sectionCache[index])return sectionCache[index];
    const{sn:rawSin,cs}=turnFrame(angle),weight=skinWeight(y,angle),sn=Math.abs(rawSin),range=b[2]-b[0],rx=l.rx*jawScale(y);
    const tangent=phi=>{const cp=Math.cos(phi),sp=Math.sin(phi),u=(cp+1)/2,k=1-weight+weight*5*range/(2*Math.max(.00001,l.rz))*u**4;return rx*cp*cs-l.rz*sp*sn*k;};
    function vertex(lo,hi){
      const sign=tangent(lo)>0?1:-1;
      for(let i=0;i<16;i++){const mid=(lo+hi)/2;if(tangent(mid)*sign>0)lo=mid;else hi=mid;}
      const phi=(lo+hi)/2,cp=Math.cos(phi),u=(cp+1)/2,v=u**5,z=l.zc+l.rz*cp,depth=mix(z,mix(b[0],b[2],v)-120,weight);
      return{x:120+rx*Math.sin(phi)*cs+depth*sn,y:mix(y,mix(b[1],b[3],v),weight)+jawDrop(y,u,angle)};
    }
    const result={left:vertex(-Math.PI,-Math.PI/2),right:vertex(0,Math.PI/2)};
    if(index>=0)sectionCache[index]=result;
    return result;
  }
  function skinPoint(p,angle){
    if(angle===0)return{x:120+(p.x-120)*jawScale(p.y),y:p.y};
    const{sn,cs,side}=turnFrame(angle),weight=skinWeight(p.y,angle),l=loft(p.y),cx=120+l.zc*Math.abs(sn),w=Math.hypot(l.rx*cs,l.rz*sn);
    const u=clamp(p.depth===undefined?(120+(p.x-120)*side-cx+w)/(2*Math.max(.00001,w)):(p.depth-l.zc+l.rz)/(2*Math.max(.00001,l.rz)),0,1),v=u**5,b=profileBand(p.y);
    const point={x:mix(p.x,120+side*(mix(b[0],b[2],v)-120),weight),y:mix(p.y,mix(b[1],b[3],v),weight)};
    if(Math.abs(angle)===Math.PI/2)return point;
    // Retain the projected lateral width while the authored depth rotates
    // into view. Blending whole screen positions collapsed the eyes early.
    if(p.depth!==undefined){point.x=120+(p.x-120-p.depth*sn)*jawScale(p.y)+sn*mix(p.depth,mix(b[0],b[2],v)-120,weight);point.y+=jawDrop(p.y,u,angle);}
    else{const edge=sectionExtrema(p.y,l,b,angle),t=mix(u,v,weight);point.x=120+side*(mix(edge.left.x,edge.right.x,t)-120);point.y=mix(edge.left.y,edge.right.y,t);}
    return point;
  }
  function neckGeometry(s){
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,cs=Math.cos(angle),side=angle<0?-1:1,weight=1-cs**4,left=[],right=[];
    const last=NECK_ROWS[NECK_ROWS.length-1],backBase={x:120-last.rx,y:100},frontBase={x:120+last.rx,y:100};
    for(const l of NECK_ROWS){
      const t=(l.y-54)/46,back=cubicPoint({x:100,y:52},{x:99,y:68},{x:107,y:85},backBase,t),front=cubicPoint({x:124,y:66},{x:120,y:76},{x:129,y:88},frontBase,t);
      const a=side>0?back:{x:240-front.x,y:front.y},b=side>0?front:{x:240-back.x,y:back.y};
      left.push({x:mix(120-l.rx,a.x,weight),y:mix(l.y,a.y,weight)+s.headY});right.push({x:mix(120+l.rx,b.x,weight),y:mix(l.y,b.y,weight)+s.headY});
    }
    const rim=i=>({left:left[i],right:right[i],center:{x:(left[i].x+right[i].x)/2,y:(left[i].y+right[i].y)/2}});
    return{frame:'character-local 2D before lift',left,right,upper:rim(0),lower:rim(left.length-1)};
  }
  function headOutline(s){
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,sn=Math.sin(angle),cs=Math.cos(angle),left=[],right=[];
    for(const l of HEAD_ROWS){const cx=120+l.zc*sn,w=Math.hypot(l.rx*cs,l.rz*sn);left.push(skinPoint({x:cx-w,y:l.y},angle));right.push(skinPoint({x:cx+w,y:l.y},angle));}
    const a=HEAD_ROWS[HEAD_ROWS.length-1],cx=120+a.zc*sn,w=Math.hypot(a.rx*cs,a.rz*sn),p1=skinPoint({x:cx-w+2*w*.22,y:82.3},angle),p2=skinPoint({x:cx+w-2*w*.15,y:83},angle),end=right[right.length-1];
    // A little more depth at the chin, below the mouth, keeps the lower lip
    // soft without widening the jaw or changing its attachment to the neck.
    const outline=new global.Path2D();polygon(outline,left,false);outline.bezierCurveTo(p1.x,p1.y+2.4,p2.x,p2.y+2.4,end.x,end.y);for(let i=right.length-2;i>=0;i--)outline.lineTo(right[i].x,right[i].y);outline.closePath();return outline;
  }
  function neckOutline(s){const n=neckGeometry(s),p=new global.Path2D();polygon(p,n.left.concat([...n.right].reverse()).map(q=>({x:q.x,y:q.y-s.headY})));return p;}
  function headParts(s){
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,{sn,cs}=turnFrame(angle),l=loft(68),cx=120+l.zc*sn,w=Math.hypot(l.rx*cs,l.rz*sn),neck=neckGeometry(s),local=p=>({x:p.x,y:p.y-s.headY});
    return{frame:'character-local 2D before headY and lift',head:headOutline(s),neck:neckOutline(s),attachments:{left:local(neck.upper.left),right:local(neck.upper.right)},collar:{left:local(neck.lower.left),right:local(neck.lower.right)},jaw:{left:skinPoint({x:cx-w,y:68},angle),right:skinPoint({x:cx+w,y:68},angle)}};
  }
  function facialPoint(x,y,z,angle){return skinPoint(projectPoint(x,y,z,angle),angle);}
  // One connected cream mask surrounds a single centered forehead point.
  // The nose arc stays in the nose's own frame; only the upper far cheek
  // folds away with yaw, so eye occlusion cannot reshape the nose surround.
  const CREAM_FRONT=[120,60,
    117,54,115,44,110,38,
    107,33,100,34,96,39,
    93,47,99,55,105,61,
    107,63,109.95,67.65,112.8,71.875,
    115.65,76.1,118.4,79.9,120,80.2,
    121.6,79.9,124.35,76.1,127.2,71.875,
    130.05,67.65,133,63,135,61,
    141,55,147,47,144,39,
    140,34,133,33,130,38,
    125,44,123,54,120,60];
  const CREAM_MATERIAL=Array.from({length:CREAM_FRONT.length/2},(_,i)=>{const x=CREAM_FRONT[i*2]-120,y=CREAM_FRONT[i*2+1];return{x,y,z:surface(x,y)};});
  function creamGeometry(s){
    const angle=Math.abs(clamp(s.yaw,-1,1))*Math.PI/2,sn=Math.sin(angle),cs=Math.cos(angle),side=s.yaw<0?-1:1;
    const p=CREAM_MATERIAL.map(q=>facialPoint(q.x,q.y,q.z,angle)),bridge=p[0],cheek=p[9],nose=facialPoint(0,72.8,NOSE_DEPTH,angle);
    // This far cheek control pairs with the explicitly rounded near cubic.
    // Preserve their equal frontal widths before the far cheek folds away.
    const farCorner=CREAM_MATERIAL[19];p[19]=facialPoint(farCorner.x/jawScale(farCorner.y),farCorner.y,farCorner.z,angle);
    const turn=sn*sn,height=1-.35*turn,width=Math.hypot(8.6*cs,4.4*sn),centerX=nose.x-4.4*sn,chin={x:centerX,y:nose.y+7.4*height},rim={x:centerX+mix(7.2/8.6,1,turn)*width,y:nose.y+mix(-.925,-1.8,turn)*height},k=.5522847498;
    function blendCurve(first,count,curve,amount){
      const[A,B,C,D]=curve,at=t=>cubicPoint(A,B,C,D,t),slope=t=>{const u=1-t;return{x:3*u*u*(B.x-A.x)+6*u*t*(C.x-B.x)+3*t*t*(D.x-C.x),y:3*u*u*(B.y-A.y)+6*u*t*(C.y-B.y)+3*t*t*(D.y-C.y)};};
      for(let n=0;n<count;n++){const t0=n/count,t1=(n+1)/count,a=at(t0),b=at(t1),da=slope(t0),db=slope(t1),d=1/(3*count),q=[{x:a.x+da.x*d,y:a.y+da.y*d},{x:b.x-db.x*d,y:b.y-db.y*d},b];for(let j=0;j<3;j++){const i=1+(first+n)*3+j;p[i]={x:mix(p[i].x,q[j].x,amount),y:mix(p[i].y,q[j].y,amount)};}}
    }
    // The connected cream mask stops just beneath the mouth. The exposed
    // coat is the beige chin itself, not a separate animated facial patch.
    const nearA=facialPoint(-11/jawScale(65),65,surface(-11,65),angle),nearB=facialPoint(-3.2/jawScale(79.6),79.6,surface(-3.2,79.6),angle);
    const a={x:mix(nearA.x,mix(cheek.x,chin.x,.36),turn),y:mix(nearA.y,cheek.y+1.4,turn)},b={x:mix(nearB.x,mix(cheek.x,chin.x,.75),turn),y:mix(nearB.y,chin.y+1.4,turn)};
    blendCurve(3,2,[cheek,a,b,chin],1);
    p[16]={x:centerX+mix(1.6/8.6,k,turn)*width,y:nose.y+mix(7.1,7.4,turn)*height};p[17]={x:centerX+mix(4.35/8.6,1,turn)*width,y:nose.y+mix(3.3,-1.8+k*9.2,turn)*height};p[18]=rim;
    const e=EYE_ANCHORS[1],facing=clamp(cs+e.zx*sn*faceDepthSlope(loft(e.y),e.z,e.y,angle),0,1),exposure=facing*facing*(3-2*facing);
    blendCurve(6,4,[rim,{x:rim.x,y:rim.y-3*height},{x:bridge.x+(bridge.x-p[1].x)*.3,y:bridge.y+(bridge.y-p[1].y)*.3},bridge],(1-exposure)**2);
    const mirror=q=>({x:120+side*(q.x-120),y:q.y}),controls=p.map(mirror),path=new global.Path2D();path.moveTo(controls[0].x,controls[0].y);for(let i=1;i<controls.length;i+=3)path.bezierCurveTo(controls[i].x,controls[i].y,controls[i+1].x,controls[i+1].y,controls[i+2].x,controls[i+2].y);path.closePath();
    return{frame:'character-local 2D before headY and lift',controls,path,farExposure:exposure,noseFrame:{nose:mirror(nose),chin:mirror(chin),rim:mirror(rim),width,height}};
  }
  function faceWorld(p,s){return{x:p.x,y:p.y+s.headY+s.lift};}
  function headGeometry(s){
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,power=clamp(s.powerup,0,1),point=(x,y,z)=>faceWorld(facialPoint(x,y,z,angle),s);
    const ear=side=>earFrame(s,side,angle,power),tip=side=>headWorld(ear(side).tip,s),root=side=>headWorld(ear(side).root,s),hinge=side=>headWorld(ear(side).hinge,s);
    return{nose:point(0,72.8,NOSE_DEPTH),eyeLeft:point(-14,44,EYE_ANCHORS[0].z),eyeRight:point(14,44,EYE_ANCHORS[1].z),earRootLeft:root(-1),earRootRight:root(1),earHingeLeft:hinge(-1),earHingeRight:hinge(1),earTipLeft:tip(-1),earTipRight:tip(1)};
  }
  function head(ctx,s){
    const angle=clamp(s.yaw,-1,1)*Math.PI/2,sn=Math.sin(angle),cs=Math.cos(angle),power=clamp(s.powerup,0,1);
    ctx.save();ctx.translate(0,s.headY);
    const coat=gradient(ctx,120,20,120,99,[[0,'#d8cbbf'],[.35,'#d6c9be'],[.76,'#dfd0c0'],[1,'#e9dccd']]);
    const cream=gradient(ctx,120,35,120,98,[[0,'#fff1e6'],[.58,C.cream],[1,'#e9d8cb']]);
    const ear=gradient(ctx,120,15,120,42,[[0,'#d3c2b1'],[.52,'#c9b5a1'],[1,'#b8a18b']]);
    const ears=sn>=0?[1,-1]:[-1,1];
    for(const side of ears)drawEar(ctx,s,side,angle,power,ear);
    ctx.fillStyle=coat;ctx.fill(neckOutline(s));
    const outline=headOutline(s);ctx.fill(outline);
    ctx.save();ctx.clip(outline);ctx.fillStyle=cream;ctx.fill(creamGeometry(s).path);ctx.restore();
    ctx.save();ctx.clip(outline);for(const e of EYE_ANCHORS){
      const{side,x,y,z,zx}=e,p=facialPoint(x,y,z,angle),near=side*sn<0;
      const width=cs+zx*sn*(near||angle===0||Math.abs(angle)===Math.PI/2?1:faceDepthSlope(loft(y),z,y,angle)),cartoonWidth=near?Math.max(width,.84*Math.abs(sn)):width;
      if(width>.00001){ctx.save();ctx.translate(p.x,p.y);eye(ctx,{...s,headY:0},0,0,cartoonWidth,1,-side);ctx.restore();}
    }ctx.restore();
    const nose=facialPoint(0,72.8,NOSE_DEPTH,angle);
    ctx.save();ctx.translate(nose.x,nose.y);ctx.scale(Math.hypot(cs,.70*sn),1);
    fill(ctx,'M-5.3-1.5C-5.5-4.4 5.5-4.4 5.3-1.5C5.2 1.1 2.5 4.3 0 4.3C-2.5 4.3-5.2 1.1-5.3-1.5Z',gradient(ctx,0,-4,0,5,[[0,'#514944'],[1,'#3d3835']]));ctx.restore();
    ctx.beginPath();for(const lip of visibleLine(MOUTH_LINE,angle))polygon(ctx,lip.map(p=>{const q=skinPoint(p,angle);q.x+=(p.x-120-p.depth*sn)*(1-jawScale(p.y));return q;}),false);ctx.strokeStyle='#453d37';ctx.lineWidth=.85;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();ctx.restore();
  }
  function draw(ctx,s){
    ctx.save();ctx.translate(0,s.lift);ctx.lineJoin='round';
    if(s.powerup>.0001){
      const time=s.powerTime || 0;
      const flame=(shape,x,y,endX,endY,stops,frequency)=>{
        const wave=Math.sin(time*frequency)*s.powerup;
        ctx.save();ctx.translate(120,144);ctx.scale(s.powerup,s.powerup);ctx.translate(-120,-144);
        ctx.translate(120,227);ctx.transform(1-.025*wave,0,.018*wave,1+.035*wave,0,0);ctx.translate(-120,-227);
        fill(ctx,shape,gradient(ctx,x,y,endX,endY,stops));ctx.restore();
      };
      flame(AURA,120,12,120,231,[[0,'#ffdc78'],[.55,'#f3c04e'],[1,'#e9b443']],3.1);
      flame(AURA_INNER,100,36,145,225,[[0,'#fff0b5'],[.5,'#ffe8a0'],[1,'#ffd969']],4.2);
      if(time) s={...s,headY:s.headY+1.5*Math.sin(time*2.1)*s.powerup};
    }
    const t=clamp(s.crouch,0,1),shape=bodyPath(s),arms={Left:limb(s,'Left'),Right:limb(s,'Right')};
    ctx.save();ctx.translate(0,-2*t);fill(ctx,'M89 215C71 210 58 198 62 182C64 173 72 166 79 164C82 163 79 167 75 171C63 183 67 198 88 208Z',gradient(ctx,66,167,88,213,[[0,'#f7eadd'],[.6,'#ecdbcd'],[1,'#dfccbd']]));ctx.restore();
    feet(ctx,s);body(ctx,s,shape,arms);sleeve(ctx,arms.Left,'upper');sleeve(ctx,arms.Right,'upper');
    collarContact(ctx,s,shape,arms);
    collar(ctx,s,false);head(ctx,s);collar(ctx,s,true);
    sleeve(ctx,arms.Left,'lower');sleeve(ctx,arms.Right,'lower');
    paw(ctx,s,'Left',arms.Left);paw(ctx,s,'Right',arms.Right);cuff(ctx,arms.Left);cuff(ctx,arms.Right);
    ctx.restore();
  }
  // The barrier scene uses the same paws as the character, painted over the
  // panel edge after the body has been occluded behind it.
  function drawPaws(ctx,s,sides=['Left','Right']){
    ctx.save();ctx.translate(0,s.lift);
    for(const side of sides)paw(ctx,s,side,limb(s,side));
    ctx.restore();
  }
  function drawFeet(ctx,s,sides=['Left','Right']){
    ctx.save();ctx.translate(0,s.lift);
    for(const side of sides)rearPaw(ctx,s,side);
    ctx.restore();
  }
  function landmarks(s){
    const point=(x,y)=>({x,y:y+s.lift}),angle=clamp(s.yaw,-1,1)*Math.PI/2;
    return{head:faceWorld(facialPoint(0,48,0,angle),s),shoulderLeft:point(s.shoulderLeftX,s.shoulderLeftY),shoulderRight:point(s.shoulderRightX,s.shoulderRightY),elbowLeft:point(s.elbowLeftX,s.elbowLeftY),elbowRight:point(s.elbowRightX,s.elbowRightY),wristLeft:point(s.wristLeftX,s.wristLeftY),wristRight:point(s.wristRightX,s.wristRightY),footLeft:point(s.footLeftX,s.footLeftY),footRight:point(s.footRightX,s.footRightY),tailBase:point(88,211-2*s.crouch)};
  }
  const chains=['Left','Right'].map(side=>({root:'shoulder'+side,joint:'elbow'+side,end:'wrist'+side,side:side==='Left'?-1:1}));
  (global.GuideRigDefinitions||(global.GuideRigDefinitions={})).pipsqueak={id:'pipsqueak',name:'Pipsqueak',size:96,presentationScale:1.11,order,labels,states,actions,chains,assets:{},draw,drawPaws,drawFeet,landmarks,headGeometry,earGeometry,earParts,neckGeometry,headParts,creamGeometry};
})(typeof window!=='undefined'?window:globalThis);
