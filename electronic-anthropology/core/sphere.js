/** @typedef {{x:number,y:number,u:number,v:number,z:number}} Endpoint */
/** @typedef {{cx:number,cy:number,factor:number}} Camera */
/** Sample the shortest great circle after rotation, before orthographic projection.
 * u,v are unwarped pixel coordinates and z is depth on the unit sphere.
 * The final correction keeps a warped or pulled endpoint on its displayed dot.
 * @param {Endpoint} p @param {Endpoint} q @param {Camera} camera
 * @param {number} start @param {number} end @param {boolean} base
 * @param {(x:number,y:number,t:number,z:number)=>void} visit */
export function surfaceArc(p,q,{cx,cy,factor},start,end,base,visit){
  const ax=(p.u-cx)/factor,ay=(p.v-cy)/factor,az=p.z;
  const bx=(q.u-cx)/factor,by=(q.v-cy)/factor,bz=q.z;
  const dot=ax*bx+ay*by+az*bz;
  let x=bx-dot*ax,y=by-dot*ay,z=bz-dot*az;
  let norm=Math.sqrt(x*x+y*y+z*z);
  const angle=Math.atan2(norm,dot);
  if(norm<1e-10){
    // The plane is ambiguous for an exactly antipodal pair.
    if(Math.abs(az)<.9){x=-ay;y=ax;z=0;}
    else {x=0;y=-az;z=ay;}
    norm=Math.sqrt(x*x+y*y+z*z);
  }
  const span=angle*(end-start);
  // Bound the sagitta to roughly half a CSS pixel at ordinary zoom levels.
  const steps=Math.max(1,Math.ceil(span*Math.sqrt(factor)/2));
  const ds=Math.sin(span/steps),dc=Math.cos(span/steps);
  let s=Math.sin(angle*start),c=Math.cos(angle*start);
  for(let i=0;i<=steps;i++){
    const t=start+(end-start)*i/steps;
    const dx=base?0:(1-t)*(p.x-p.u)+t*(q.x-q.u);
    const dy=base?0:(1-t)*(p.y-p.v)+t*(q.y-q.v);
    visit(cx+factor*(ax*c+x*s/norm)+dx,cy+factor*(ay*c+y*s/norm)+dy,t,az*c+z*s/norm);
    const next=s*dc+c*ds;
    c=c*dc-s*ds;s=next;
  }
}
