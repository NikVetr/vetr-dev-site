/** @typedef {{id:number,u:number,v:number,baseRadius:number}} Projected */
/** @typedef {{x:number,y:number,r:number}} Circle */

/** Fit projected neighbors once when focus changes. All positions are in
 * screen pixels. This is a display transform, independent of graph metrics.
 * @param {Circle} pin @param {Projected} origin @param {Projected[]} peers
 * @param {number} width @param {number} height */
export function fitNeighbors(pin,origin,peers,width,height){
  /** @type {Map<number,Circle>} */ const targets=new Map();
  let left=0,right=0,up=0,down=0,outside=false;
  for(const p of peers){
    const x=p.u-origin.u,y=p.v-origin.v;
    left=Math.max(left,-x);right=Math.max(right,x);
    up=Math.max(up,-y);down=Math.max(down,y);
    outside ||= p.u<0 || p.u>width || p.v<0 || p.v>height;
  }
  if(!outside)return {targets,sx:1,sy:1};
  const marginX=Math.min(55,width*.12),marginY=Math.min(45,height*.12);
  const room=(/** @type {number} */ side,/** @type {number} */ margin)=>side-Math.min(margin,side*.25);
  const fit=Math.min(1,left?room(pin.x,marginX)/left:1,right?room(width-pin.x,marginX)/right:1,
    up?room(pin.y,marginY)/up:1,down?room(height-pin.y,marginY)/down:1);
  const w=width-2*marginX,h=height-2*marginY;
  const spanX=left+right,spanY=up+down;
  let sx=fit,sy=fit,dx=0,dy=0;
  // Near an edge a single neighbor can force the entire view into a sliver.
  // Allow the group to shift into free space, preserving its axis ordering
  // and limiting the aspect ratio change to 1.5 in either direction.
  const cramped=fit<.8 && (fit*fit*spanX*spanY<w*h*.24 || fit*Math.min(spanX/w,spanY/h)<.28);
  if(cramped){
    sx=Math.min(1,w/Math.max(spanX,1));
    sy=Math.min(1,h/Math.max(spanY,1));
    sx=Math.min(sx,1.5*sy);sy=Math.min(sy,1.5*sx);
    // Center a narrow group in the available dimension. Otherwise shift
    // only as far as needed to bring the outermost neighbor inside.
    dx=spanX*sx<w*.5?width/2-pin.x+(left-right)*sx/2:
      Math.max(marginX+sx*left-pin.x,Math.min(0,width-marginX-sx*right-pin.x));
    dy=spanY*sy<h*.5?height/2-pin.y+(up-down)*sy/2:
      Math.max(marginY+sy*up-pin.y,Math.min(0,height-marginY-sy*down-pin.y));
  }
  const radius=Math.pow(Math.sqrt(sx*sy),.38);
  for(const p of peers){
    targets.set(p.id,{x:pin.x+dx+sx*(p.u-origin.u),y:pin.y+dy+sy*(p.v-origin.v),r:p.baseRadius*radius});
  }
  if(!cramped)return {targets,sx,sy};
  if(peers.length===1){
    for(const p of targets.values()){
      if(Math.hypot(p.x-pin.x,p.y-pin.y)<pin.r+p.r+9){
        p.x=width/2;p.y=height/2;
      }
    }
  }

  // Resolve local collisions without moving the pin. Bound pairwise work
  // for hubs with hundreds of neighbors by testing only against the pin.
  const circles=[pin,...targets.values()];
  const rounds=peers.length<=96?8:1;
  for(let k=0;k<rounds;k++){
    for(let i=1;i<circles.length;i++){
      const a=circles[i];
      for(let j=0;j<(rounds===1?1:i);j++){
        const b=circles[j],min=a.r+b.r+9;
        const x=a.x-b.x,y=a.y-b.y;
        if(Math.abs(x)>=min || Math.abs(y)>=min)continue;
        const distance=Math.hypot(x,y);
        if(distance>=min)continue;
        const step=(min-distance)/(j?2:1);
        const vx=step*(distance?x/distance:Math.cos(i)),vy=step*(distance?y/distance:Math.sin(i));
        a.x+=vx;a.y+=vy;
        if(j){b.x-=vx;b.y-=vy;}
      }
    }
    for(const p of targets.values()){
      p.x=Math.max(marginX,Math.min(width-marginX,p.x));
      p.y=Math.max(marginY,Math.min(height-marginY,p.y));
    }
  }
  return {targets,sx,sy};
}
