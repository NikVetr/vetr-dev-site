/* Shared edge scenes. The native character remains the only character artwork. */
(function(global){
  'use strict';
  const RAD=Math.PI/180,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
  const PIVOT={x:120,y:130},SIDES=['Left','Right'];
  const EDGES=[
    {id:'left',label:'Around the left edge'},
    {id:'right',label:'Around the right edge'},
    {id:'top',label:'Over the top edge'},
    {id:'bottom',label:'Beneath the bottom edge'}
  ];
  const PHASES=['Hidden','Reaching for the edge','Peeking','Getting ready','Coming around','Holding on','Letting go','Landing','Settling','Neutral'];
  const cache=new WeakMap();
  function actorOf(s){return{x:s.sceneX,y:s.sceneY,scale:s.sceneScale,angle:s.sceneAngle,pivot:{...PIVOT}};}
  function world(p,a){const c=Math.cos(a.angle*RAD),n=Math.sin(a.angle*RAD),x=(p.x-PIVOT.x)*a.scale,y=(p.y-PIVOT.y)*a.scale;return{x:a.x+x*c-y*n,y:a.y+x*n+y*c};}
  function local(p,a,lift=0){const c=Math.cos(a.angle*RAD),n=Math.sin(a.angle*RAD),x=p.x-a.x,y=p.y-a.y;return{x:PIVOT.x+(x*c+y*n)/a.scale,y:PIVOT.y+(-x*n+y*c)/a.scale-lift};}
  function applyActor(ctx,a){ctx.translate(a.x,a.y);ctx.rotate(a.angle*RAD);ctx.scale(a.scale,a.scale);ctx.translate(-PIVOT.x,-PIVOT.y);}
  function angleMix(a,b,t){return a+(((b-a+180)%360+360)%360-180)*t;}
  function createDefinition(character,edge='left'){
    const native=typeof character==='string'?global.GuideRigDefinitions?.[character]:character;
    if(!native?.states?.idle||typeof native.draw!=='function'||typeof native.drawPaws!=='function')throw new TypeError('A native rig with drawPaws is required.');
    if(!EDGES.some(e=>e.id===edge))throw new TypeError('Unknown barrier edge: '+edge);
    if(!global.GuideRig?.sampleAction)throw new Error('Load barrier-scenes.js after guide-rig.js.');
    let family=cache.get(native);if(!family){family=new Map();cache.set(native,family);}if(family.has(edge))return family.get(edge);
    const base=native.states.idle,isSide=edge==='left'||edge==='right',isBottom=edge==='bottom';
    const presentation=Number.isFinite(native.presentationScale)&&native.presentationScale>0?native.presentationScale:1,scale=(isSide?.62:isBottom?.46:.55)*presentation;
    const panel=isSide?{x:edge==='left'?126:6,y:22,width:108,height:198}:isBottom?{x:16,y:0,width:208,height:98}:{x:16,y:151,width:208,height:89};
    const ground=isSide?220:isBottom&&native.id==='carlo'?198:224,standY=(edge==='top'?panel.y:ground)-(228-PIVOT.y)*scale;
    const lengths={};
    for(const side of SIDES)lengths[side]=[Math.hypot(base['elbow'+side+'X']-base['shoulder'+side+'X'],base['elbow'+side+'Y']-base['shoulder'+side+'Y']),Math.hypot(base['wrist'+side+'X']-base['elbow'+side+'X'],base['wrist'+side+'Y']-base['elbow'+side+'Y'])];
    const extras={sceneX:120,sceneY:standY,sceneScale:scale,sceneAngle:0,sceneFront:0,scenePhase:9,
      gripLeft:0,gripRight:0,gripLeftX:102,gripLeftY:panel.y,gripRightX:138,gripRightY:panel.y,
      footFrontLeft:0,footFrontRight:0,plantLeft:0,plantRight:0,
      plantLeftX:64,plantLeftY:ground-base.pawLeftHeight*scale,plantRightX:112,plantRightY:ground-base.pawRightHeight*scale,
      pawWorldLeft:0,pawWorldRight:0,sceneAnchor:0,swingX:70,swingY:106,
      armSpace:0,armAimLeft:0,armAimRight:0,armReachLeft:1,armReachRight:1,cornerFold:0,supportBend:0,sceneLowering:0};
    const states={},labels={};
    const pose=(id,label,changes={})=>{states[id]={...base,...extras,...changes};labels[id]=label;return id;};
    const ready={elbowLeftX:72,elbowLeftY:168,elbowRightX:168,elbowRightY:168,wristLeftX:65,wristLeftY:195,wristRightX:175,wristRightY:195};
    const crouch=t=>({compact:t,crouch:t,chestRound:t,headY:('crouch'in base?12:2)*t});
    // Keep each definition's native schema: species-specific optional channels
    // are never introduced into another native drawing.
    const nativeChanges=values=>Object.fromEntries(Object.entries(values).filter(([k])=>k in base));
    const make=(id,label,scene={},body={})=>pose(id,label,{...nativeChanges(body),...scene});
    let fullKeys,emergeKeys,returnKeys,retreatKeys,reviewPoses;
    // The drop keeps quadratic vertical travel through the hand-lowering and
    // airborne poses. A separate touchdown pose starts the supported recovery.
    const descentKeys=(start,end)=>{
      const points=[[0,null],[.35,'release-left'],[.6,'release'],[.73,'fall-ready'],[.85,'fall'],[1,'touchdown']];
      return points.slice(1).map(([t,pose],i)=>{const before=points[i][0],sum=before+t;return[mix(start,end,t),pose,[2*before/sum,2*t/sum]];});
    };
    if(isSide){
      // Lean the head around the corner while shoulder roots and elbow folds
      // stay behind the panel. Each hand arrives from, and peels toward, the
      // exposed side before its arm is withdrawn and returned to neutral.
      const lean=-58,headLean=10,shoulderOffset=world({x:base.shoulderLeftX,y:base.shoulderLeftY},{x:0,y:0,angle:lean,scale});
      const peekX=126+6*presentation-shoulderOffset.x;
      const contact={gripLeftX:124,gripLeftY:188,gripRightX:124,gripRightY:164};
      Object.assign(extras,contact);
      const tucked={tailC3Y:170,tailC4Y:173,tailTipY:175};
      const restingArms={wristLeftX:base.wristLeftX,wristLeftY:base.wristLeftY,wristRightX:base.wristRightX,wristRightY:base.wristRightY};
      const wristAt=(x,angle,side,px,py,y=standY-2)=>{const p=local({x:px,y:py},{x,y,angle,scale},base.lift);return{['wrist'+side+'X']:p.x,['wrist'+side+'Y']:p.y};};
      // During the two side steps, each foreleg swings in torso-local space.
      // Rotating its native hanging shape keeps the arms beside one another
      // instead of pulling them across the chest toward fixed floor targets.
      const swing=(side,angle)=>{
        const c=Math.cos(angle*RAD),n=Math.sin(angle*RAD),sx=base['shoulder'+side+'X'],sy=base['shoulder'+side+'Y'];
        return Object.fromEntries(['elbow','wrist'].flatMap(j=>{const x=base[j+side+'X']-sx,y=base[j+side+'Y']-sy;return[[j+side+'X',sx+x*c-y*n],[j+side+'Y',sy+x*n+y*c]];}));
      };
      make('idle','Standing beside the panel',{sceneX:57,sceneY:standY});
      make('hidden','Behind the panel',{sceneX:181,sceneY:standY-2,scenePhase:0},{...ready,...restingArms,...tucked});
      make('reach-outside','Reaching around the corner',{sceneX:162,sceneY:standY-7,sceneAngle:-18,cornerFold:1,scenePhase:1},{...restingArms,...wristAt(162,-18,'Left',115,194,standY-7),...tucked});
      make('reach','One paw on the edge',{sceneX:156,sceneY:standY-7,sceneAngle:-26,gripLeft:1,cornerFold:1,scenePhase:1},{...ready,...restingArms,...tucked});
      make('reach-upper','Reaching around with the second paw',{sceneX:peekX+4,sceneY:standY-2,sceneAngle:lean+8,gripLeft:1,cornerFold:1,scenePhase:1},{...restingArms,...wristAt(peekX+4,lean+8,'Right',115,174),...tucked,headTilt:headLean-8});
      make('peek','Peeking around the edge',{sceneX:peekX,sceneY:standY-2,sceneAngle:lean,gripLeft:1,gripRight:1,cornerFold:1,scenePhase:2},{...ready,...tucked,headTilt:headLean,gazeX:-.15});
      make('prepare','Leaning into the first step',{sceneX:peekX,sceneY:standY-2,sceneAngle:lean,gripLeft:1,gripRight:1,cornerFold:1,scenePhase:3},{...ready,...tucked,headTilt:headLean,...crouch(.12)});
      make('release-one','Releasing the lower paw',{sceneX:peekX-5,sceneY:standY-2,sceneAngle:lean+8,gripRight:1,cornerFold:1,scenePhase:4},{...restingArms,...wristAt(peekX-5,lean+8,'Left',115,194),...tucked,headTilt:headLean-8});
      make('release-upper','Releasing the upper paw',{sceneX:peekX-9,sceneY:standY-2,sceneAngle:lean+15,cornerFold:1,scenePhase:4},{...restingArms,...wristAt(peekX-9,lean+15,'Right',115,174),...tucked,headTilt:headLean-15});
      make('withdraw-arms','Bringing the released paws behind the edge',{sceneX:peekX-9,sceneY:standY-2,sceneAngle:lean+15,cornerFold:1,scenePhase:4},{...restingArms,...tucked,headTilt:headLean-15});
      make('relax-arms','Ready to step around the edge',{sceneX:peekX-9,sceneY:standY-2,sceneAngle:lean+15,cornerFold:0,scenePhase:4},{...restingArms,...tucked,headTilt:headLean-15});
      make('step-left','Lifting the first foot',{sceneX:87,sceneY:standY-1,sceneAngle:0,scenePhase:4},{...crouch(.06),...swing('Left',6),footLeftX:base.footLeftX-12,footLeftY:base.footLeftY-16,footLeftAngle:-20,footRightX:base.footRightX,footRightY:base.footRightY+1/scale});
      make('weight-left','Taking weight on the first foot',{sceneX:77,sceneY:standY+1,sceneAngle:0,scenePhase:4},{...crouch(.16),...swing('Left',3),...swing('Right',-3),footLeftX:base.footLeftX-5,footLeftY:base.footLeftY-1/scale,footRightX:base.footRightX+5,footRightY:base.footRightY-1/scale});
      make('step-right','Bringing the other foot through',{sceneX:67,sceneY:standY-1,sceneAngle:0,scenePhase:4},{...crouch(.06),...swing('Right',-6),footRightX:base.footRightX+12,footRightY:base.footRightY-16,footRightAngle:20,footLeftX:base.footLeftX,footLeftY:base.footLeftY+1/scale});
      make('land','Both feet down',{sceneX:57,sceneY:standY,sceneAngle:0,scenePhase:7},crouch(.18));
      make('settle','Settling beside the panel',{sceneX:57,sceneY:standY,scenePhase:8});
      if(edge==='right'){
        for(const s of Object.values(states)){
          const original={...s};s.sceneX=240-original.sceneX;s.sceneAngle=-original.sceneAngle;
          for(const side of SIDES){const other=side==='Left'?'Right':'Left';
            for(const joint of ['shoulder','elbow','wrist','hip','knee','foot']){
              if(joint+side+'X'in original)s[joint+side+'X']=240-original[joint+other+'X'];
              if(joint+side+'Y'in original)s[joint+side+'Y']=original[joint+other+'Y'];
            }
            for(const suffix of ['Width','Height'])s['paw'+side+suffix]=original['paw'+other+suffix];
            s['paw'+side+'Angle']=-original['paw'+other+'Angle'];s['foot'+side+'Angle']=-original['foot'+other+'Angle'];s['pad'+side]=original['pad'+other];
            s['grip'+side]=original['grip'+other];s['grip'+side+'X']=240-original['grip'+other+'X'];s['grip'+side+'Y']=original['grip'+other+'Y'];
            s['plant'+side]=original['plant'+other];s['plant'+side+'X']=240-original['plant'+other+'X'];s['plant'+side+'Y']=original['plant'+other+'Y'];
          }
          if('gazeX'in s)s.gazeX=-original.gazeX;if('headTilt'in s)s.headTilt=-original.headTilt;
        }
      }
      emergeKeys=[[0,'peek'],[.10,'prepare'],[.23,'release-one'],[.36,'release-upper'],[.44,'withdraw-arms'],[.50,'relax-arms'],[.70,'step-left'],[.79,'weight-left'],[.87,'step-right'],[.95,'land'],[1,'idle']];
      fullKeys=[[0,'hidden'],[.05,'reach-outside'],[.10,'reach'],[.17,'reach-upper'],[.24,'peek'],[.36,'peek'],[.42,'prepare'],[.49,'release-one'],[.56,'release-upper'],[.61,'withdraw-arms'],[.65,'relax-arms'],[.75,'step-left'],[.81,'weight-left'],[.87,'step-right'],[.94,'land'],[1,'idle']];
      reviewPoses=['peek','prepare','release-one','step-left','step-right','idle'];
    }else if(edge==='top'){
      Object.assign(extras,{gripLeftX:93,gripLeftY:152,gripRightX:147,gripRightY:152});
      make('idle','Standing on the top edge',{sceneY:standY});
      make('hidden','Behind the panel',{sceneY:panel.y+(216-panel.y)*presentation,scenePhase:0},ready);
      make('reach','One paw over the top',{sceneY:174,gripLeft:1,scenePhase:1},ready);
      make('peek','Peeking over the top',{sceneY:145,gripLeft:1,gripRight:1,scenePhase:2},{...ready,gazeY:.12});
      make('prepare','Gathering for the climb',{sceneY:150,gripLeft:1,gripRight:1,scenePhase:3},{...ready,...crouch(.32)});
      make('pull','Pulling up over the edge',{sceneX:117,sceneY:129,sceneAngle:-8,gripLeft:1,gripRight:1,scenePhase:4},{...ready,...crouch(.4),footLeftX:78,footLeftY:205,footLeftAngle:-18,footRightX:153,footRightY:212,footRightAngle:10});
      make('climb','Bringing one foot onto the edge',{sceneX:116,sceneY:113,sceneAngle:-12,gripLeft:1,gripRight:1,footFrontLeft:1,scenePhase:4},{...ready,...crouch(.3),footLeftX:72,footLeftY:194,footLeftAngle:-15,footRightX:155,footRightY:213,footRightAngle:15});
      make('step-over','Releasing one paw and stepping up',{sceneX:122,sceneY:103,sceneAngle:4,gripRight:1,footFrontLeft:1,scenePhase:4},{...ready,wristLeftX:65,wristLeftY:200,footLeftX:80,footLeftY:219,footRightX:153,footRightY:205,footRightAngle:18});
      make('plant-both','Taking weight on both feet',{sceneX:120,sceneY:104.8,gripRight:1,footFrontLeft:1,footFrontRight:1,scenePhase:5},{wristLeftX:83,wristLeftY:211,...crouch(.12)});
      make('land','Both feet on the edge',{sceneY:standY,footFrontLeft:1,footFrontRight:1,scenePhase:7},crouch(.22));
      make('settle','Settling on top',{sceneY:standY,scenePhase:8});
      emergeKeys=[[0,'peek'],[.12,'prepare'],[.34,'pull',[0,1.34]],[.55,'climb',[1.68,0]],[.73,'step-over'],[.83,'plant-both'],[.92,'land'],[1,'idle']];
      fullKeys=[[0,'hidden'],[.12,'reach'],[.25,'peek'],[.36,'peek'],[.42,'prepare'],[.55,'pull',[0,1.39]],[.67,'climb',[1.68,0]],[.79,'step-over'],[.86,'plant-both'],[.94,'land'],[1,'idle']];
      reviewPoses=['peek','prepare','pull','climb','step-over','idle'];
      if(native.id==='monte'){
        const wristAbove=(side,x,y)=>{const p=local({x:side==='Left'?88:152,y:142},{x,y,angle:0,scale},base.lift);return{['wrist'+side+'X']:p.x,['wrist'+side+'Y']:p.y};};
        const freeLeft={wristLeftX:base.wristLeftX,wristLeftY:base.wristLeftY};
        // Take both holds near full reach before turning the support elbows
        // outward. One paw then withdraws while the other supports the descent.
        make('lower-support','Taking hold of the ledge',{sceneY:104.8,gripLeft:1,gripRight:1,footFrontLeft:1,footFrontRight:1,scenePhase:1},crouch(.14));
        make('lower-outward','Turning the support elbows outward',{sceneY:104.8,gripLeft:1,gripRight:1,footFrontLeft:1,footFrontRight:1,supportBend:1,scenePhase:3},crouch(.14));
        make('lower-body','Lowering with both paws supporting',{sceneY:124,gripLeft:1,gripRight:1,supportBend:1,scenePhase:4},{...crouch(.18),footLeftX:95,footLeftY:205,footRightX:145,footRightY:205});
        make('return-peel-left','Lifting the first paw clear',{sceneY:124,gripRight:1,supportBend:1,scenePhase:6},{...wristAbove('Left',120,124),footLeftX:95,footLeftY:205,footRightX:145,footRightY:205});
        make('lower-shift','Lowering beside the supporting paw',{sceneX:97,sceneY:136,gripRight:1,supportBend:1,scenePhase:4},{...freeLeft,footLeftX:95,footLeftY:205,footRightX:145,footRightY:205});
        make('lower-clear','Straightening the support behind the edge',{sceneX:92,sceneY:149,gripRight:1,supportBend:1,scenePhase:4},freeLeft);
        make('lower-native','Returning the hidden elbow to rest',{sceneX:92,sceneY:149,gripRight:1,scenePhase:4},freeLeft);
        make('withdraw-body','Withdrawing beneath the last hold',{sceneY:161,gripRight:1,scenePhase:6},freeLeft);
        make('return-peel-right','Lifting the last paw clear',{sceneY:161,scenePhase:6},{...freeLeft,...wristAbove('Right',120,161)});
        // Short retreat uses the same physical peel above the real edge.
        make('peel-right','Lifting the first paw clear',{sceneY:145,gripLeft:1,scenePhase:6},{...ready,...wristAbove('Right',120,145),gazeY:.12});
        make('withdraw-right','Withdrawing the first paw',{sceneY:161,gripLeft:1,scenePhase:6},ready);
        make('peel-left','Lifting the last paw clear',{sceneY:161,scenePhase:6},{...ready,...wristAbove('Left',120,161)});
        returnKeys=[[0,'idle'],[.11,'lower-support'],[.15,'lower-outward'],[.28,'lower-body'],[.36,'return-peel-left'],[.47,'lower-shift'],[.54,'lower-clear'],[.59,'lower-native'],[.70,'withdraw-body'],[.80,'return-peel-right'],[1,'hidden']];
        retreatKeys=[[0,'peek'],[.24,'peel-right'],[.50,'withdraw-right'],[.74,'peel-left'],[1,'hidden']];
        for(const[,id]of returnKeys)if(id!=='idle'&&id!=='hidden')states[id].sceneLowering=1;
      }
    }else{
      Object.assign(extras,{gripLeftX:142,gripLeftY:99,gripRightX:96,gripRightY:99,pawWorldLeft:180,pawWorldRight:180});
      // The held left wrist is the actual rotation centre. The body travels
      // below the real edge before it comes in front of the panel.
      const anchored=(angle,x,y,changes={})=>{
        const a={x:0,y:0,scale,angle},v=world({x,y},a);
        return{sceneX:142-v.x,sceneY:99-v.y,sceneAngle:angle,sceneAnchor:1,swingX:x,swingY:y,...changes};
      };
      // A released paw clears its own shoulder on a long outward reach,
      // then lowers into the native hanging foreleg instead of folding inward.
      const loweringArm=side=>{const length=lengths[side][0]+lengths[side][1],direction=side==='Left'?-1:1;return{['wrist'+side+'X']:base['shoulder'+side+'X']+direction*.80*length,['wrist'+side+'Y']:base['shoulder'+side+'Y']+.50*length};};
      const restingArm=side=>({['wrist'+side+'X']:base['wrist'+side+'X'],['wrist'+side+'Y']:base['wrist'+side+'Y']});
      const tucked={...crouch(.4),footLeftX:99,footLeftY:207,footRightX:141,footRightY:207,footLeftAngle:-18,footRightAngle:18};
      const hangY=99+(PIVOT.y-83)*scale,dropHeight=standY-hangY,dropY=t=>hangY+dropHeight*t*t;
      // Forelegs brace the landing as complete shapes; the torso and hind
      // legs absorb the dip without folding the elbows across the chest.
      const supportedArms=dy=>Object.fromEntries(SIDES.flatMap(side=>['shoulder','elbow','wrist'].map(joint=>[joint+side+'Y',base[joint+side+'Y']-dy/scale])));
      make('idle','Standing below the panel',{sceneX:165,sceneY:standY,sceneFront:1,pawWorldLeft:0,pawWorldRight:0});
      make('hidden','Behind the panel',{sceneX:119,sceneY:panel.y+panel.height+(40-panel.y-panel.height)*presentation,sceneAngle:180,scenePhase:0},ready);
      make('reach','One paw beneath the edge',anchored(180,70,94,{gripLeft:1,scenePhase:1}),ready);
      make('peek','Peeking upside down',anchored(180,70,106,{gripLeft:1,gripRight:1,scenePhase:2}),{...ready,gazeY:-.15});
      make('prepare','Tucking before the flip',anchored(170,66,102,{gripLeft:1,gripRight:1,scenePhase:3}),tucked);
      make('release-turn','Releasing the turning paw',anchored(160,60,100,{gripLeft:1,scenePhase:4,pawWorldRight:90}),{...tucked,wristRightX:181,wristRightY:190});
      make('flip-back','Swinging beneath the edge',anchored(96,42,110,{gripLeft:1,gripRightX:188,scenePhase:4,pawWorldRight:60}),{...tucked,wristRightX:175,wristRightY:190});
      make('flip','Turning clear of the edge',anchored(84,42,110,{gripLeft:1,gripRightX:188,sceneFront:1,scenePhase:4,pawWorldRight:60}),{...tucked,wristRightX:175,wristRightY:190});
      make('catch','Reaching for the second hold',anchored(12,68,85,{gripLeft:1,gripRightX:188,sceneFront:1,scenePhase:4,pawWorldRight:150}),{wristRightX:170,wristRightY:83,footLeftX:99,footLeftY:216,footRightX:143,footRightY:213,footLeftAngle:-12,footRightAngle:15});
      make('hang','Hanging from both paws',anchored(0,70,83,{gripLeft:1,gripRight:1,gripRightX:188,sceneFront:1,scenePhase:5}),{footLeftX:101,footLeftY:220,footRightX:139,footRightY:220,footLeftAngle:-10,footRightAngle:10});
      make('release-right','Lowering the first paw beside the chest',anchored(0,70,83,{gripLeft:1,gripRightX:188,sceneAnchor:0,sceneFront:1,scenePhase:6,pawWorldRight:90}),{...loweringArm('Right'),footLeftX:100,footLeftY:218,footRightX:141,footRightY:218});
      make('release-one','Letting go with one paw',anchored(0,70,83,{gripLeft:1,gripRightX:188,sceneAnchor:0,sceneFront:1,scenePhase:6,pawWorldRight:90}),{...restingArm('Right'),footLeftX:100,footLeftY:218,footRightX:141,footRightY:218});
      make('release-left','Lowering the second paw beside the chest',{sceneX:165,sceneY:dropY(.35),gripRightX:188,sceneFront:1,scenePhase:6,pawWorldLeft:90,pawWorldRight:45},{...loweringArm('Left'),...restingArm('Right'),footLeftX:99,footLeftY:216,footRightX:141,footRightY:216});
      make('release','Letting go of the edge',{sceneX:165,sceneY:dropY(.6),gripRightX:188,sceneFront:1,scenePhase:6,pawWorldLeft:90,pawWorldRight:45},{...restingArm('Left'),...restingArm('Right'),footLeftX:99,footLeftY:214,footRightX:141,footRightY:214});
      // Once both hands are free, keep the native hanging forelegs separated
      // through the fall; the torso and hind feet absorb the landing.
      make('fall-ready','Settling the forelegs for landing',{sceneX:165,sceneY:dropY(.73),sceneAngle:-1,gripRightX:188,sceneFront:1,scenePhase:6,pawWorldLeft:30,pawWorldRight:-20},{...restingArm('Left'),...restingArm('Right'),footLeftX:95,footLeftY:218,footRightX:145,footRightY:218,footLeftAngle:-12,footRightAngle:12});
      make('fall','Dropping toward the floor',{sceneX:165,sceneY:dropY(.85),sceneAngle:-2,gripRightX:188,sceneFront:1,scenePhase:6,pawWorldLeft:20,pawWorldRight:-20},{footLeftX:95,footLeftY:218,footRightX:145,footRightY:218,footLeftAngle:-12,footRightAngle:12});
      make('touchdown','Touching down on the floor',{sceneX:165,sceneY:standY,sceneFront:1,scenePhase:7,pawWorldLeft:0,pawWorldRight:0},{...crouch(.08),footLeftX:95,footRightX:145});
      make('land','Absorbing the landing',{sceneX:165,sceneY:standY+3,sceneFront:1,scenePhase:7,pawWorldLeft:0,pawWorldRight:0},{...crouch(.62),...supportedArms(3),footLeftX:95,footRightX:145,footLeftY:base.footLeftY-3/scale,footRightY:base.footRightY-3/scale});
      make('settle','Settling after the landing',{sceneX:165,sceneY:standY-.7,sceneFront:1,scenePhase:8,pawWorldLeft:0,pawWorldRight:0},{...crouch(.08),...supportedArms(-.7),footLeftY:base.footLeftY+.7/scale,footRightY:base.footRightY+.7/scale});
      emergeKeys=[[0,'peek'],[.08,'prepare'],[.16,'release-turn'],[.29,'flip-back',[0,.874]],[.33,'flip',[1.433,1.433]],[.47,'catch',[.836,.2]],[.55,'hang',[.688,0]],[.605,'hang'],[.665,'release-right'],[.71,'release-one'],...descentKeys(.71,.71+900/4300),[.95,'land',[1.5,0]],[.985,'settle'],[1,'idle']];
      fullKeys=[[0,'hidden'],[.08,'reach'],[.17,'peek'],[.27,'peek'],[.32,'prepare'],[.38,'release-turn'],[.48,'flip-back',[0,.9375]],[.51,'flip',[1.5,1.5]],[.61,'catch',[.833333,.2]],[.68,'hang',[.84,0]],[.71,'hang'],[.76,'release-right'],[.79,'release-one'],...descentKeys(.79,.94),[.96,'land',[1.5,0]],[.985,'settle'],[1,'idle']];
      for(const id of ['hang','release-right','release-one','release-left','release','fall-ready','fall','touchdown','land','settle','idle'])states[id].armSpace=1;
      reviewPoses=['peek','prepare','flip','hang','land','idle'];
    }
    // World-space paw angles are authored as continuous numeric channels.
    // Recomputing a shortest arc from atan2 during a release can reverse its
    // chosen arc halfway through a frame sequence.
    if(!isBottom)for(const s of Object.values(states))for(const side of SIDES)s['pawWorld'+side]=(edge==='left'?-90:edge==='right'?90:0)*s['grip'+side];
    const action=(label,duration,keys)=>({label,duration,keyframes:keys.map(([at,pose,easing])=>({at,pose,...(easing?{easing}:{})}))});
    const reverseKeys=keys=>keys.slice().reverse().map(([at,pose],i)=>{const curve=i?keys[keys.length-i][2]:null;return[1-at,pose,curve&&[curve[1],curve[0]]];});
    const actions={
      peek:action('Peek and hold',1400,isSide?[[0,'hidden'],[.23,'reach-outside'],[.44,'reach'],[.68,'reach-upper'],[.90,'peek'],[1,'peek']]:[[0,'hidden'],[.42,'reach'],[.85,'peek'],[1,'peek']]),
      emerge:action(isBottom?'Flip, hang and drop':edge==='top'?'Climb onto the top':'Walk out from the edge',isBottom?4300:3200,emergeKeys),
      retract:action('Hide behind the edge',1250,retreatKeys||(isSide?[[0,'peek'],[.25,'reach-upper'],[.48,'reach'],[.72,'reach-outside'],[1,'hidden']]:[[0,'peek'],[.56,'reach'],[1,'hidden']])),
      return:action(returnKeys?'Lower behind the panel':'Return behind the panel',isBottom?6000:5600,returnKeys||reverseKeys(fullKeys)),
      full:action(isBottom?'Peek, flip, hang and land':edge==='top'?'Peek and climb onto the top':'Peek and walk out',isBottom?6000:5600,fullKeys)
    };
    if(isBottom){
      actions.hang=action('Flip into a hanging hold',2800,[[0,'peek'],[.13,'prepare'],[.24,'release-turn'],[.45,'flip-back',[0,.91875]],[.51,'flip',[1.4,1.4]],[.76,'catch',[.972222,.2]],[.92,'hang',[.768,0]],[1,'hang']]);
      actions.drop=action('Drop, land and settle',1700,[[0,'hang'],[.17,'release-right'],[.29,'release-one'],...descentKeys(.29,.29+900/1700),[.88,'land',[1.5,0]],[.96,'settle'],[1,'idle']]);
    }
    const nativeKeys=Object.keys(base);
    function solveArm(s,side,wx,wy,fold=0,support=0){
      const sx=s['shoulder'+side+'X'],sy=s['shoulder'+side+'Y'],dx=wx-sx,dy=wy-sy,d=Math.max(.001,Math.hypot(dx,dy)),[u0,l0]=lengths[side];
      const margin=isSide?1e-7:.04,stretch=clamp((d+margin)/(u0+l0),1,1.04),u=u0*stretch,l=l0*stretch,reach=clamp(d,Math.abs(u-l)+margin,u+l-margin),ux=dx/d,uy=dy/d;
      const along=(u*u-l*l+reach*reach)/(2*reach),height=Math.sqrt(Math.max(0,u*u-along*along)),normal=side==='Left'?-1:1,bend=isSide?mix(normal,edge==='left'?-1:1,fold):mix(normal,-normal,clamp(support));
      s['elbow'+side+'X']=sx+ux*along-bend*uy*height;s['elbow'+side+'Y']=sy+uy*along+bend*ux*height;
      s['wrist'+side+'X']=sx+ux*reach;s['wrist'+side+'Y']=sy+uy*reach;
      return stretch;
    }
    // Resolve free and held poses from the native bone lengths. Side grips
    // use an inside elbow fold, then return to the native bend through a
    // nearly straight pose while the arms are hidden. The bend is authored
    // by cornerFold. Monte’s lowering route uses an outward support bend,
    // recovering the native bend at a near-straight, occluded handoff. Neither
    // route chooses a branch from per-frame nearest-elbow comparisons.
    let prepared=false;
    for(const s of Object.values(states)){
      const held=resolve(s).nativePose;
      for(const side of SIDES){
        if(s['grip'+side]===1||s['plant'+side]===1)for(const joint of ['elbow','wrist'])for(const axis of ['X','Y'])s[joint+side+axis]=held[joint+side+axis];
        else solveArm(s,side,s['wrist'+side+'X'],s['wrist'+side+'Y'],s.cornerFold,s.supportBend);
        const dx=s['wrist'+side+'X']-s['shoulder'+side+'X'],dy=s['wrist'+side+'Y']-s['shoulder'+side+'Y'];
        let aim=Math.atan2(dy,dx)/RAD;if(side==='Left'&&aim<0)aim+=360;
        s['armAim'+side]=aim;s['armReach'+side]=Math.hypot(dx,dy);
        // A free paw follows its forearm. Only an actual contact needs a
        // world-facing curl; seed that local wrist angle into release poses.
        const curl=s['grip'+side]===1||s['plant'+side]===1?held['paw'+side+'Angle']:base['paw'+side+'Angle'];
        s['paw'+side+'Angle']=((curl+180)%360+360)%360-180;
      }
      if(edge==='top')s.armSpace=1;
    }
    prepared=true;
    function resolve(state){
      const actor=actorOf(state),s=Object.fromEntries(nativeKeys.map(k=>[k,state[k]])),gripWeights={},gripTargets={},extensions={},contactErrors={};
      if(state.sceneAnchor>0){const v=world({x:state.swingX,y:state.swingY+s.lift},{...actor,x:0,y:0});actor.x=mix(actor.x,state.gripLeftX-v.x,clamp(state.sceneAnchor));actor.y=mix(actor.y,state.gripLeftY-v.y,clamp(state.sceneAnchor));}
      for(const side of SIDES){
        const grip=clamp(state['grip'+side]),plant=clamp(state['plant'+side]),w=clamp(grip+plant),target={x:state['grip'+side+'X'],y:state['grip'+side+'Y']};gripWeights[side]=grip;gripTargets[side]=target;
        const planted=local({x:state['plant'+side+'X'],y:state['plant'+side+'Y']},actor,s.lift),end=local(target,actor,s.lift);
        // Outward shoulder-centred arcs keep releases away from the inner
        // reach singularity. These unwrapped angles are ordinary interpolated
        // pose channels, so scrubbing and reversing follow the same arc.
        const aim=state['armAim'+side]*RAD,reach=state['armReach'+side],space=clamp(state.armSpace);
        const polarX=s['shoulder'+side+'X']+Math.cos(aim)*reach,polarY=s['shoulder'+side+'Y']+Math.sin(aim)*reach;
        const freeX=space===0?s['wrist'+side+'X']:space===1?polarX:mix(s['wrist'+side+'X'],polarX,space);
        const freeY=space===0?s['wrist'+side+'Y']:space===1?polarY:mix(s['wrist'+side+'Y'],polarY,space);
        const wx=freeX*(1-w)+end.x*grip+planted.x*plant,wy=freeY*(1-w)+end.y*grip+planted.y*plant;
        extensions[side]=solveArm(s,side,wx,wy,state.cornerFold,state.supportBend);
        contactErrors[side]=Math.hypot(s['wrist'+side+'X']-wx,s['wrist'+side+'Y']-wy)*actor.scale;
        const forearm=Math.atan2(s['wrist'+side+'Y']-s['elbow'+side+'Y'],s['wrist'+side+'X']-s['elbow'+side+'X'])/RAD-90;
        if(!prepared||grip===1||plant===1)s['paw'+side+'Angle']=state['pawWorld'+side]-actor.angle-forearm;
        s['paw'+side+'Width']=mix(s['paw'+side+'Width'],base['paw'+side+'Width']*1.22,grip);
        s['paw'+side+'Height']=mix(s['paw'+side+'Height'],Math.max(base['paw'+side+'Height'],base['paw'+side+'Width']*1.05),grip);
        s['pad'+side]=mix(s['pad'+side],.12,grip);
      }
      if(edge==='top')for(const side of SIDES){
        const w=clamp(state['footFront'+side]);if(!w)continue;
        // A planted foot keeps the same scene footprint all the way to neutral.
        const target=local({x:120+(base['foot'+side+'X']-PIVOT.x)*scale,y:standY+(base['foot'+side+'Y']+base.lift-PIVOT.y)*scale},actor,s.lift);
        s['foot'+side+'X']=mix(s['foot'+side+'X'],target.x,w);s['foot'+side+'Y']=mix(s['foot'+side+'Y'],target.y,w);
        s['foot'+side+'Angle']=angleMix(s['foot'+side+'Angle'],-actor.angle,w);
        if('knee'+side+'X'in s){s['knee'+side+'X']=mix(s['knee'+side+'X'],(s['hip'+side+'X']+target.x)/2+(side==='Left'?-8:8),w);s['knee'+side+'Y']=mix(s['knee'+side+'Y'],(s['hip'+side+'Y']+target.y)/2,w);}
      }
      const joints=Object.fromEntries(Object.entries(native.landmarks(s)).map(([k,p])=>[k,world(p,actor)]));
      const phases=PHASES.slice();phases[4]=isBottom?'Flipping below':edge==='top'?'Climbing up':'Stepping out';phases[5]=isBottom?'Hanging':edge==='top'?'Stepping onto the edge':'Taking a step';
      return{actor,panel:{...panel},nativePose:s,joints,gripTargets,gripWeights,extensions,contactErrors,frontReveal:clamp(state.sceneFront),phase:state.sceneLowering>.001?'Lowering behind the edge':phases[Math.round(clamp(state.scenePhase,0,9))]};
    }
    function panelPaint(ctx,shadow=false){
      ctx.save();if(shadow){ctx.shadowColor='rgba(32,55,43,.10)';ctx.shadowBlur=5;ctx.shadowOffsetY=2;}
      const g=ctx.createLinearGradient(panel.x,panel.y,panel.x+panel.width,panel.y+panel.height);g.addColorStop(0,'#dde9e1');g.addColorStop(1,'#b4cbbb');
      ctx.fillStyle=g;ctx.beginPath();ctx.roundRect(panel.x,panel.y,panel.width,panel.height,3);ctx.fill();ctx.restore();
      ctx.strokeStyle='#89a293';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(panel.x+.5,panel.y+.5,panel.width-1,panel.height-1,2.5);ctx.stroke();
      ctx.strokeStyle='rgba(255,255,255,.68)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(panel.x+3,panel.y+2);ctx.lineTo(panel.x+panel.width-3,panel.y+2);ctx.stroke();
    }
    function renderNative(ctx,r,images,cornerPaws=false){ctx.save();applyActor(ctx,r.actor);native.draw(ctx,r.nativePose,images);if(cornerPaws)native.drawPaws(ctx,r.nativePose,SIDES);ctx.restore();}
    function draw(ctx,state,images){
      const r=resolve(state);ctx.save();ctx.beginPath();ctx.rect(0,0,240,240);ctx.clip();
      ctx.strokeStyle='#d7e1d8';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(10,ground+.5);ctx.lineTo(230,ground+.5);ctx.stroke();
      // The panel casts its backdrop shadow before the character. Painting it
      // over an emerged face would leave a thin line across the bottom flip.
      panelPaint(ctx,true);
      // There are only two real depth layers. The bottom swing changes layers
      // while the body is wholly clear of the lower edge; no moving rectangle
      // is allowed to cut through the character inside the panel.
      const inFront=isBottom&&r.frontReveal>.5;
      // Keep the panel edge's antialias coverage identical on either depth
      // layer; its second pass moves before an actor that is fully in front.
      if(inFront)panelPaint(ctx);
      renderNative(ctx,r,images,isSide&&state.cornerFold>0);
      if(!inFront)panelPaint(ctx);
      if(edge==='top')for(const side of SIDES)if(state['footFront'+side]>.001){
        const p=r.joints['foot'+side],radius=12*r.actor.scale,contact=clamp(1-Math.max(0,p.y-panel.y)/radius)*clamp(state['footFront'+side]);
        if(contact>0&&native.drawFeet){
          // The native layer owns the foot above the edge. Only its opaque toe
          // wraps onto the panel face; it never fades over the torso/haunch.
          ctx.save();ctx.beginPath();ctx.rect(panel.x,panel.y,panel.width,panel.height);ctx.clip();
          ctx.translate(0,panel.y);ctx.scale(1,contact);ctx.translate(0,-panel.y);
          applyActor(ctx,r.actor);native.drawFeet(ctx,r.nativePose,[side]);ctx.restore();
        }
      }
      const gripped=SIDES.filter(side=>r.gripWeights[side]>.001);
      for(const side of gripped){
        const p=r.joints['wrist'+side],band=1.3*Math.hypot(r.nativePose['paw'+side+'Width'],r.nativePose['paw'+side+'Height'])*r.actor.scale;
        const inside=edge==='left'?p.x-panel.x:edge==='right'?panel.x+panel.width-p.x:isBottom?panel.y+panel.height-p.y:p.y-panel.y;
        const contact=clamp(1-Math.max(0,inside-1)/(band*.8));if(!contact)continue;
        if(isSide){
          // Paw material stays opaque. The same paw-over-cuff order is already
          // used in the native layer, before the panel hides its back portion.
          // Authored outside waypoints provide the geometric release/arrival.
          ctx.save();ctx.globalAlpha*=contact*r.gripWeights[side];ctx.beginPath();ctx.rect(panel.x,panel.y,panel.width,panel.height);ctx.clip();
          ctx.fillStyle='rgba(40,62,48,.14)';ctx.beginPath();ctx.ellipse(p.x+1,p.y+1,6*r.actor.scale,4*r.actor.scale,Math.PI/2,0,Math.PI*2);ctx.fill();ctx.restore();
          ctx.save();ctx.beginPath();ctx.rect(panel.x,panel.y,panel.width,panel.height);ctx.clip();
          applyActor(ctx,r.actor);native.drawPaws(ctx,r.nativePose,[side]);ctx.restore();continue;
        }
        ctx.save();ctx.globalAlpha*=contact;
        // Only the portion wrapping onto the panel's front face is drawn a
        // second time. The rest already appears in the native drawing outside
        // the panel. A released paw cannot float across the panel interior.
        ctx.beginPath();
        if(edge==='top')ctx.rect(panel.x,panel.y,panel.width,band);
        else ctx.rect(panel.x,Math.max(panel.y,panel.y+panel.height-band),panel.width,band);
        ctx.clip();ctx.fillStyle='rgba(40,62,48,.14)';ctx.beginPath();ctx.ellipse(p.x+1,p.y+1,6*r.actor.scale,4*r.actor.scale,0,0,Math.PI*2);ctx.fill();
        applyActor(ctx,r.actor);native.drawPaws(ctx,r.nativePose,[side]);ctx.restore();
      }
      ctx.restore();
    }
    const result={id:native.id+'-barrier-'+edge,name:native.name,size:240,sourceId:native.id,edge,assets:native.assets||{},states,labels,order:Object.keys(states),actions,chains:[],draw,
      inspect:resolve,phase:s=>resolve(s).phase,landmarks:s=>resolve(s).joints,
      barrier:{edge,panel:{...panel},ground,pivot:{...PIVOT}},reviewPoses:reviewPoses.map(pose=>({pose,label:labels[pose]}))};
    family.set(edge,result);return result;
  }
  global.GuideBarrier=Object.freeze({version:'1.5.0',edges:EDGES.map(e=>Object.freeze({...e})),createDefinition,
    sample:(character,edge,action,progress,options={eased:true})=>global.GuideRig.sampleAction(createDefinition(character,edge),action,progress,options)});
})(typeof window!=='undefined'?window:globalThis);
