/* Shared illustrated cat-head surface. Geometry only; no textures or frame cache. */
(function(global){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const sourcePaths=new Map();
  function contours(d){
    if(sourcePaths.has(d))return sourcePaths.get(d);
    const tokens=d.match(/[MLHVQCZmlhvqcz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi)||[],out=[];
    let i=0,command='',x=0,y=0,start=null,poly=null;
    const point=(xx,yy)=>{x=xx;y=yy;poly.points.push({x,y});};
    // Even straight source edges curve on the rotating surface. Subdivide
    // their material coordinates before projection, just as for cubic paths.
    const line=(xx,yy)=>{const ax=x,ay=y;for(let n=1;n<=32;n++)point(mix(ax,xx,n/32),mix(ay,yy,n/32));};
    while(i<tokens.length){
      if(/[a-z]/i.test(tokens[i]))command=tokens[i++].toUpperCase();
      if(command==='Z'){if(poly){line(start.x,start.y);poly.closed=true;}command='';continue;}
      if(command==='M'){x=Number(tokens[i++]);y=Number(tokens[i++]);poly={points:[{x,y}],closed:false};out.push(poly);start={x,y};command='L';continue;}
      if(!poly)throw Error('A head path must start with M.');
      if(command==='L'){line(Number(tokens[i++]),Number(tokens[i++]));continue;}
      if(command==='H'){line(Number(tokens[i++]),y);continue;}
      if(command==='V'){line(x,Number(tokens[i++]));continue;}
      const ax=x,ay=y,steps=24;
      if(command==='Q'){
        const bx=Number(tokens[i++]),by=Number(tokens[i++]),cx=Number(tokens[i++]),cy=Number(tokens[i++]);
        for(let n=1;n<=steps;n++){const t=n/steps,u=1-t;point(u*u*ax+2*u*t*bx+t*t*cx,u*u*ay+2*u*t*by+t*t*cy);}continue;
      }
      if(command==='C'){
        const bx=Number(tokens[i++]),by=Number(tokens[i++]),cx=Number(tokens[i++]),cy=Number(tokens[i++]),dx=Number(tokens[i++]),dy=Number(tokens[i++]);
        for(let n=1;n<=steps;n++){const t=n/steps,u=1-t;point(u*u*u*ax+3*u*u*t*bx+3*u*t*t*cx+t*t*t*dx,u*u*u*ay+3*u*u*t*by+3*u*t*t*cy+t*t*t*dy);}continue;
      }
      throw Error('Unsupported cat head command '+command);
    }
    sourcePaths.set(d,out);return out;
  }
  function create(config){
    const boundary=contours(config.face)[0].points,cx=config.cx,top=config.top,bottom=config.bottom,depth=config.depth;
    // This radius floor is in the authored face coordinates. Profile-depth
    // changes must not alter its frontal material mapping near crown/chin.
    const minimumRadius=config.minimumRadius??depth*.025;
    // Authored markings that meet at the side rim can retain their continuous
    // surface projection; older heads keep their existing pole snap by default.
    const rimSnap=config.rimSnap??.998;
    const rows=[];
    for(let n=0;n<=256;n++){
      const y=mix(top,bottom,n/256),xs=[];
      for(let i=0;i<boundary.length;i++){
        const a=boundary[i],b=boundary[(i+1)%boundary.length];
        if(y>=Math.min(a.y,b.y)&&y<=Math.max(a.y,b.y)&&Math.abs(a.y-b.y)>1e-8)xs.push(mix(a.x,b.x,(y-a.y)/(b.y-a.y)));
      }
      const left=xs.length?Math.min(...xs):cx,right=xs.length?Math.max(...xs):cx;
      rows.push({y,left,right,xc:(left+right)/2,rx:Math.max(minimumRadius,(right-left)/2)});
    }
    // Sagittal profile authored as a rounded crown, shallow brow stop,
    // short bridge, rounded whisker pad and small chin returning to throat.
    // Values are normalized from the shared 84-high, 37.8-deep reference.
    const profileSegments=[
      [[51,0],[51,21],[65,37],[75,42]],
      [[75,42],[79,44],[84,44],[88,45]],
      [[88,45],[92,46],[99,50],[104,52]],
      [[104,52],[106,53],[108.2,52.5],[110,52]],
      [[110,52],[113,51.5],[117,49],[120,46]],
      [[120,46],[125,41.5],[135,21],[135,0]]
    ].map(segment=>segment.map(([y,z])=>[(y-51)/84,z/37.8]));
    const profileRows=[];
    for(let n=0;n<=1024;n++){
      const t=n/1024,s=profileSegments.find(p=>t<=p[3][0])||profileSegments[profileSegments.length-1];
      const bez=(u,j)=>{const v=1-u;return v*v*v*s[0][j]+3*v*v*u*s[1][j]+3*v*u*u*s[2][j]+u*u*u*s[3][j];};
      let lo=0,hi=1;for(let k=0;k<24;k++){const q=(lo+hi)/2;if(bez(q,0)<t)lo=q;else hi=q;}
      profileRows.push(n===0||n===1024?0:bez((lo+hi)/2,1));
    }
    function row(y){
      const t=clamp((y-top)/(bottom-top),0,1),r=t*256,i=Math.min(255,Math.floor(r)),f=r-i,a=rows[i],b=rows[i+1];
      const dome=Math.sqrt(Math.max(0,1-(2*t-1)**2)),k=t*1024,j=Math.min(1023,Math.floor(k));
      const total=depth*mix(profileRows[j],profileRows[j+1],k-j);
      const front=Math.min(total,depth*dome*.86),back=-depth*1.08*dome,muzzle=total-front;
      return{y,xc:mix(a.xc,b.xc,f),rx:mix(a.rx,b.rx,f),front,back,muzzle,zc:(front+back)/2,rz:Math.max(depth*.005,(front-back)/2)};
    }
    let lastYaw=NaN,cache=new Map();
    function turn(yaw){const q=clamp(Number(yaw)||0,-1,1);if(q!==lastYaw){lastYaw=q;cache.clear();}const a=q*Math.PI/2;return{a,sn:Math.sin(a),cs:Math.cos(a)};}
    const muzzleK=1/.56**2,muzzleEdge=Math.exp(-muzzleK);
    function relief(r,u){return r.muzzle*(Math.exp(-muzzleK*u*u)-muzzleEdge)/(1-muzzleEdge);}
    function slope(r,u){u=clamp(u,-.999999,.999999);return(-r.rz*u/Math.sqrt(1-u*u)-2*muzzleK*u*r.muzzle*Math.exp(-muzzleK*u*u)/(1-muzzleEdge))/r.rx;}
    function surface(x,y){const r=row(y),raw=clamp((x-r.xc)/r.rx,-1,1),u=Math.abs(raw)>rimSnap?Math.sign(raw):raw;return r.zc+r.rz*Math.sqrt(Math.max(0,1-u*u))+relief(r,u);}
    function project(x,y,yaw,z){const{sn,cs}=turn(yaw);return{x:cx+(x-cx)*cs+(z===undefined?surface(x,y):z)*sn,y};}
    function facing(x,y,yaw){const r=row(y),u=clamp((x-r.xc)/r.rx,-.999999,.999999),{sn,cs}=turn(yaw);return cs+slope(r,u)*sn;}
    function frame(x,y,yaw,inset=false){
      const p=project(x,y,yaw),{sn}=turn(yaw),near=(x-cx)*sn<0;
      let width=Math.max(0,facing(x,y,yaw));
      const profile=Math.abs(sn)**4,height=inset?mix(1,.80,profile):1;
      if(inset){p.x-=surface(x,y)*.30*sn*sn*sn;if(near)width=mix(width+.14*Math.abs(sn)**3,.56,profile);}
      return{...p,width,height,visible:width>1e-8,depth:surface(x,y)};
    }
    function crossing(a,b,yaw,insideA){
      let lo=0,hi=1;
      for(let n=0;n<32;n++){
        const t=(lo+hi)/2,q={x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)};
        if((facing(q.x,q.y,yaw)>=0)===insideA)lo=t;else hi=t;
      }
      const t=(lo+hi)/2;return{x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)};
    }
    function boundaryAt(y,yaw){
      const r=row(y),{sn,cs}=turn(yaw),sign=sn<0?-1:1;
      if(Math.abs(sn)<1e-10)return{x:r.xc+sign*r.rx,y};
      let lo=0,hi=1;
      for(let n=0;n<24;n++){const u=(lo+hi)/2;if(cs+slope(r,sign*u)*sn>0)lo=u;else hi=u;}
      return{x:r.xc+sign*r.rx*(lo+hi)/2,y};
    }
    function extents(y,yaw){
      const r=row(y),{sn,cs}=turn(yaw),sign=sn<0?-1:1,edge=boundaryAt(y,yaw),front=project(edge.x,y,yaw).x;
      const rear=cx+(r.xc-cx)*cs+r.zc*sn-sign*Math.hypot(r.rx*cs,r.rz*sn);
      return sn<0?{left:front,right:rear}:{left:rear,right:front};
    }
    function outlinePoints(yaw){
      turn(yaw);if(cache.has('outlinePoints'))return cache.get('outlinePoints');
      const points=boundary.map(q=>{const r=row(q.y),e=extents(q.y,yaw),u=clamp((q.x-r.xc)/r.rx,-1,1);return{x:mix(e.left,e.right,(u+1)/2),y:q.y};});
      cache.set('outlinePoints',points);return points;
    }
    function polygon(points){const p=new global.Path2D();points.forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();return p;}
    function outline(yaw){
      turn(yaw);if(cache.has('outline'))return cache.get('outline');
      const p=polygon(outlinePoints(yaw));cache.set('outline',p);return p;
    }
    function clipped(points,yaw){
      const output=[];if(!points.length)return output;
      const joinBoundary=(a,b)=>{
        const count=Math.max(1,Math.ceil(Math.abs(b.y-a.y)/(bottom-top)*220));
        for(let n=1;n<count;n++)output.push(boundaryAt(mix(a.y,b.y,n/count),yaw));
      };
      let lastExit=null,firstEntry=null;
      let a=points[points.length-1],fa=facing(a.x,a.y,yaw),insideA=fa>=0;
      for(const b of points){const fb=facing(b.x,b.y,yaw),insideB=fb>=0;
        if(insideA!==insideB){const edge=crossing(a,b,yaw,insideA);
          if(insideB){if(lastExit)joinBoundary(lastExit,edge);else firstEntry=edge;lastExit=null;}
          else lastExit=edge;
          output.push(edge);
        }
        if(insideB)output.push(b);a=b;fa=fb;insideA=insideB;
      }
      if(lastExit&&firstEntry)joinBoundary(lastExit,firstEntry);
      return output;
    }
    function path(d,yaw,clip=true){
      turn(yaw);const key=(clip?'p:':'u:')+d;if(cache.has(key))return cache.get(key);
      const p=projectedPath(contours(d),yaw,clip);cache.set(key,p);return p;
    }
    function morphPath(from,to,amount,yaw,clip=true){
      if(amount===0)return path(from,yaw,clip);
      turn(yaw);const key='morph:'+clip+':'+amount+':'+from+':'+to;if(cache.has(key))return cache.get(key);
      const target=contours(to),source=contours(from).map((c,i)=>({closed:c.closed,points:c.points.map((q,j)=>({x:mix(q.x,target[i].points[j].x,amount),y:mix(q.y,target[i].points[j].y,amount)}))}));
      const p=projectedPath(source,yaw,clip);cache.set(key,p);return p;
    }
    // Project changing closed shapes without adding per-frame strings to the
    // permanent authored-path cache. The same surface clipping serves both.
    function projectPolygon(points,yaw,clip=true){
      return(clip?clipped(points,yaw):points).map(q=>{
        const r=row(q.y),x=clamp(q.x,r.xc-r.rx,r.xc+r.rx);return project(x,q.y,yaw);
      });
    }
    function projectedPath(source,yaw,clip){
      const p=new global.Path2D();
      for(const c of source){
        if(c.closed){const points=projectPolygon(c.points,yaw,clip);if(!points.length)continue;points.forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();}
        else{
          let pen=false;
          for(let i=1;i<c.points.length;i++){
            const a=c.points[i-1],b=c.points[i],insideA=!clip||facing(a.x,a.y,yaw)>=0,insideB=!clip||facing(b.x,b.y,yaw)>=0;
            if(!insideA&&!insideB){pen=false;continue;}
            const edge=insideA===insideB?null:crossing(a,b,yaw,insideA);
            const start=project((insideA?a:edge).x,(insideA?a:edge).y,yaw),end=project((insideB?b:edge).x,(insideB?b:edge).y,yaw);
            if(!pen)p.moveTo(start.x,start.y);p.lineTo(end.x,end.y);pen=insideB;
          }
        }
      }
      return p;
    }
    function back(yaw){
      const{sn,cs}=turn(yaw),sign=sn<0?-1:1,p=new global.Path2D(),outer=[],seam=[];
      for(const r0 of rows){const r=row(r0.y),radius=Math.hypot(r.rx*cs,r.rz*sn);outer.push({x:cx+(r.xc-cx)*cs+r.zc*sn-sign*radius,y:r.y});seam.push(project(r.xc-sign*r.rx,r.y,yaw,r.zc));}
      outer.concat(seam.reverse()).forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();return p;
    }
    function capPoints(yaw,mark,below=false){
      const {sn,cs}=turn(yaw),sign=sn<0?-1:1;if(Math.abs(sn)<1e-10)return[];
      const seamT=sign>0?mark.left:mark.right;
      const thetaToY=theta=>{const t=clamp((theta-Math.PI/2)/(Math.PI/2),0,1),e=Math.sin(t*Math.PI/2)**(mark.round||1),bow=sign>0?(mark.leftBow||0):(mark.rightBow||0);return mix(top,bottom,mix(seamT,mark.back,e)-bow*Math.sin(t*Math.PI));};
      const visible=theta=>{const r=row(thetaToY(theta));return Math.cos(theta)/r.rz*cs+Math.sin(theta)/r.rx*Math.abs(sn);};
      let lo=Math.PI/2,hi=Math.PI;
      for(let i=0;i<26;i++){const t=(lo+hi)/2;if(visible(t)>=0)lo=t;else hi=t;}
      const end=(lo+hi)/2,points=[];
      for(let n=0;n<=48;n++){const a=mix(Math.PI/2,end,n/48),y=thetaToY(a),r=row(y),x=r.xc-sign*r.rx*Math.sin(a),z=r.zc+r.rz*Math.cos(a);points.push(project(x,y,yaw,z));}
      const endY=thetaToY(end),limit=below?bottom:top;
      for(let n=1;n<=72;n++){const y=mix(endY,limit,n/72),r=row(y),radius=Math.hypot(r.rx*cs,r.rz*sn);points.push({x:cx+(r.xc-cx)*cs+r.zc*sn-sign*radius,y});}
      const seamY=thetaToY(Math.PI/2);
      for(let n=1;n<=72;n++){const y=mix(limit,seamY,n/72),r=row(y),p=project(r.xc-sign*r.rx,y,yaw,r.zc);p.x+=sn*depth*.012;points.push(p);}
      return points;
    }
    function cap(yaw,mark){return polygon(capPoints(yaw,mark));}
    function materialFromContours(source,yaw,mark,below){
      const p=new global.Path2D(),parts=[capPoints(yaw,mark,below)];
      for(const c of source)if(c.closed){parts.push(clipped(c.points,yaw).map(q=>{const y=clamp(q.y,top,bottom),r=row(y);return project(clamp(q.x,r.xc-r.rx,r.xc+r.rx),y,yaw);}));}
      for(let points of parts){
        if(!points.length)continue;
        const area=points.reduce((a,q,i)=>{const r=points[(i+1)%points.length];return a+q.x*r.y-r.x*q.y;},0);
        if(area<0)points=points.slice().reverse();
        points.forEach((q,i)=>i?p.lineTo(q.x,q.y):p.moveTo(q.x,q.y));p.closePath();
      }
      return p;
    }
    function material(d,yaw,mark,below=false){
      turn(yaw);const key='material:'+below+':'+JSON.stringify(mark)+':'+d;if(cache.has(key))return cache.get(key);
      const p=materialFromContours(contours(d),yaw,mark,below);cache.set(key,p);return p;
    }
    function morphMaterial(from,to,amount,yaw,mark,below=false){
      if(amount===0)return material(from,yaw,mark,below);
      turn(yaw);const key='morphMaterial:'+below+':'+amount+':'+JSON.stringify(mark)+':'+from+':'+to;if(cache.has(key))return cache.get(key);
      const target=contours(to),source=contours(from).map((c,i)=>({closed:c.closed,points:c.points.map((q,j)=>({x:mix(q.x,target[i].points[j].x,amount),y:mix(q.y,target[i].points[j].y,amount)}))}));
      const p=materialFromContours(source,yaw,mark,below);cache.set(key,p);return p;
    }
    function muzzle(yaw,shape){
      const {sn,cs}=turn(yaw),p=new global.Path2D();
      const radius=Math.hypot(shape.rx*cs,shape.rz*sn),x=cx+(shape.x-cx)*cs+shape.z*sn;
      // The rounded muzzle continues into the pale jaw. A closed oval would
      // expose its lower edge as a small cut-out in the adjacent cheek patch.
      p.ellipse(x,shape.y,radius,shape.ry,0,Math.PI,Math.PI*2);
      const joinY=shape.y+shape.ry*.55,right=project(shape.x+shape.rx*2.91,joinY,yaw),left=project(shape.x-shape.rx*2.91,joinY,yaw);
      p.bezierCurveTo(x+radius,joinY-2,right.x,joinY-2,right.x,joinY);
      p.lineTo(right.x,bottom+depth);p.lineTo(left.x,bottom+depth);p.lineTo(left.x,joinY);
      p.bezierCurveTo(left.x,joinY-2,x-radius,joinY-2,x-radius,shape.y);p.closePath();return p;
    }
    function ear(point,source,side,root,yaw,flatDepth=0,attached=false){
      const {sn,cs}=turn(yaw),sign=side==='Left'||side===-1?-1:1;
      if(attached)return{...project(source.x,source.y,yaw),z:surface(source.x,source.y)};
      // The pinna has its own narrow plane. A steep cheek tangent must not
      // broaden an edge-on ear into a rounded lobe; its root still follows
      // the skull and the upper ear leans gently back from that attachment.
      const rootZ=surface(root.x,root.y),width=Math.hypot(cs-sign*.48*sn,.22*sn);
      const extra=(source.y-root.y)*.16+(point.z||0)+flatDepth;
      const x=cx+(root.x-cx)*cs+rootZ*sn+(point.x-root.x)*width+extra*sn;
      return{x,y:point.y,z:rootZ+extra};
    }
    return{cx,top,bottom,depth,row,surface,project,projectPolygon,frame,outline,outlinePoints,path,morphPath,back,cap,capPoints,material,morphMaterial,muzzle,ear,contours,extents};
  }
  global.GuideCatHead={create,contours};
})(typeof window!=='undefined'?window:globalThis);
