import {surfaceArc} from './core/sphere.js';
import {inScope,tiers} from './core/catalog.js';
import {fitNeighbors} from './core/focus.js';
import {spatialLayout} from './core/network.js';

/** @typedef {import('./core/network.js').Graph | import('./core/people.js').PeopleMap} Graph */
/** @typedef {Graph['nodes'][number]} Org */
/** @typedef {import('./core/network.js').Link} Link */
/** @typedef {{id:number,x:number,y:number,r:number,u:number,v:number,z:number,lastX:number,lastY:number,lastR:number,baseRadius:number,inside:boolean,phase:number}} Point */
/** @typedef {{id:number,x:number,y:number,r:number,reach:number}} Anchor */
/** @typedef {{size:'people'|'degree'|'strength'|'katz'|'equal', color:string, fills?:string[], labels:boolean, moveNames:boolean, animate:boolean, lens:boolean, colored:boolean, pull:boolean, pan:boolean, nodeLaw:string, edgeLaw:string, nodeScale:number,edgeScale:number, gradient:boolean, boundary:boolean, radius:number, warp:number, zoom:number}} Style */
export const sizeNames = {people:'Recorded people',degree:'Connections',strength:'Weighted links',katz:'Katz centrality',equal:'Equal circles'};
const shortNames = ['80,000 Hours','AI Impacts','ARC','Ambitious Impact','Animal Advocacy Careers',
  'Animal Alliance Asia','ACE','Anthropic','BERI','CFAR','CEA','Coefficient Giving','Effective Ventures',
  'Epoch AI','Evidence Action','FAR AI','FTX Future Fund','Faunalytics','Forecasting Research Inst.',
  'Forethought','Founders Pledge','FHI','GiveDirectly','GiveWell','GWWC','Good Ventures','Leverage Research',
  'Lightcone','Longview Philanthropy','METR','MIRI','OpenAI','Redwood Research','Rethink Charity',
  'Rethink Charity Canada','Rethink Priorities','The Life You Can Save','Wild Animal Initiative'];
export const labelFor = (/** @type {Org} */ n) => 'affiliations' in n?n.name:shortNames[n.id] || n.name;
export const format = (/** @type {number} */ n) => n.toLocaleString('en-US');
const clamp = (/** @type {number} */ x) => Math.max(0, Math.min(1,x));
const ease = (/** @type {number} */ t) => t*t*(3-2*t);
const dark = () => document.documentElement.dataset.theme==='dark';
/** @param {number} value @param {string} law */
function transform(value,law,anchor=1) {
  if(law==='sqrt')return Math.sqrt(value*anchor);
  if(law==='log')return anchor*Math.log1p(value)/Math.log1p(anchor);
  return value;
}

/** @param {string} color */
function textColor(color) {
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  return 'rgb('+rgb.map(c=>Math.round(dark()?c*.76+61:c*.69)).join(',')+')';
}

export function palette(night=dark()) {
  return night ? ['#75bbff','#eec261','#b194f8','#f58c54','#3dc6af','#92a8b9','#ee8ead','#86ccdf','#b4d675'] :
    ['#2878ba','#bb881e','#8656b1','#dc6931','#15927f','#8499a9','#bc5175','#45899b','#729628'];
}
export function agePalette() {
  return dark()?['#72cfed','#61c9ab','#e3b965','#abb3bf']:['#195d9d','#168a78','#c68c26','#8d9ba9'];
}

/** @param {HTMLCanvasElement} canvas @param {HTMLElement} tip
 * @param {(id:number,neighbor:number)=>void} onSelect
 * @param {(box:HTMLElement,a:number,b:number)=>void} edgePeople */
export function networkMap(canvas,tip,onSelect,edgePeople) {
  const context=canvas.getContext('2d');
  if (!context) throw new Error('A 2D canvas is required.');
  const ctx=context;
  let width=0, height=0, dpi=1, scale=1, tx=0, ty=0;
  /** @type {Graph} */
  let graph;
  /** @type {import('./core/research.js').Trace | null} */
  let trace=null;
  /** @type {Style} */
  let style;
  /** @type {Link[]} */
  let paths=[];
  /** @type {Point[]} */
  let points=[];
  /** @type {number[]} */
  let first=[];
  /** @type {number[]} */ let priority=[];
  /** @type {number[]} */ let oldRadius=[];
  /** @type {number[]} */ let target=[];
  /** @type {Map<number,number>} */ let oldEdges=new Map();
  let scope='';
  /** @type {{old:(Point & {degree:number})[],exits:number[],camera:typeof camera,wide:boolean,main:Link[],faint:Link[],private:Link[],
   * startMix:number,mix:number,yaw:number,pitch:number,layer?:{camera:typeof camera,attached:Link[]}}|null} */
  let transition=null;
  let playhead=1;
  function seek(/** @type {number} */ progress){
    playhead=progress;schedule();
  }
  let selection=-1, other=-1, hover=-1, start=0, duration=0, raf=0;
  let px=-1,py=-1, lensX=-1,lensY=-1,power=0;
  let camera={cx:0,cy:0,factor:1};
  let range=0,yaw=0,pitch=0,lastPaint=0;
  let gridYaw=0,gridPitch=0;
  /** @type {Map<number,{owner:number,x:number,y:number,r:number,start:number}>} */
  const journeys=new Map();
  /** @type {Link[][]} */ let incident=[];
  /** @type {number[]} */ let prominence=[];
  /** @type {Link[]} */ let faintLinks=[];
  /** @type {Link[]} */ let mainLinks=[];
  /** @type {Link[][]} */ let faintAt=[];
  const backgroundLines=document.createElement('canvas');
  let stamp='',baseX=0,baseY=0;
  /** @type {Set<number>} */ const moving=new Set();
  /** @type {Anchor|null} */ let held=null;
  /** @type {({pin:Anchor} & ReturnType<typeof fitNeighbors>)|null} */ let pulled=null;
  /** @type {Anchor|null} */ let pending=null;
  /** @type {Link|null} */ let edge=null;
  let dwell=0, candidate='', activeKey='', pointerX=0,pointerY=0,peek=false;
  // Weights mix the unfiltered drawing (-1) and focused drawings. Interrupting
  // a fade starts from the last painted mix, even during rapid target changes.
  let weights=new Map([[-1,1]]), previous=weights, goal=-1, fadeStart=0;
  /** @type {Map<number,{angle:number,reach:number,alpha:number,visible:boolean}>} */
  const annotations=new Map();
  let lastLabelFrame=0,steadyPan=false;
  /** @type {string[]} */ let labelColors=[];
  let paper='', ink='', wire='', personal='',grid='';
  /** @type {string[]} */
  let colors=[];
  function theme() {
    const css=getComputedStyle(canvas);
    [paper,ink,wire,personal,grid]=['--bg','--text','--wire','--personal','--dot'].map(k=>css.getPropertyValue(k).trim());
    if (!graph) return;
    const groups=palette(), age=agePalette(),levels=Object.keys(tiers);
    colors=graph.nodes.map((node,i)=>{
      if(style.fills)return style.fills[i];
      if (style.color==='plain') return groups[0];
      if (style.color==='tier') return groups[levels.indexOf(node.tier)];
      if (style.color==='age') return age[first[i]<=2015?0:first[i]<=2020?1:first[i]<=2026?2:3];
      return groups[dataGroups.indexOf(node.group)];
    });
    const shades=new Map([...new Set(colors)].map(c=>[c,textColor(c)]));
    labelColors=colors.map(c=>shades.get(c)??ink);
  }
  /** @type {string[]} */
  let dataGroups=[];
  function schedule() {
    if (graph && !canvas.hidden && !raf) raf=requestAnimationFrame(paint);
  }
  function resize() {
    if(canvas.hidden)return;
    if(width===canvas.clientWidth && height===canvas.clientHeight && dpi===Math.min(2,devicePixelRatio || 1))return;
    if(graph)leave();
    width=canvas.clientWidth; height=canvas.clientHeight;
    dpi=Math.min(2,devicePixelRatio || 1);
    canvas.width=Math.round(width*dpi); canvas.height=Math.round(height*dpi);
    ctx.setTransform(dpi,0,0,dpi,0,0);
    if(graph)redrawCamera();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  const isWide=()=>graph.wide;
  const assessed=(/** @type {number} */ i)=>graph.layout==='people'||inScope(graph.nodes[i],'adjacent');
  const peripheral=(/** @type {number} */ a,/** @type {number} */ b)=>!assessed(a)||!assessed(b);
  const sphere=()=>graph.layout==='smacofSphere';
  const spatial=()=>spatialLayout(graph.layout);
  function resetCamera(/** @type {Graph} */ view){
    scale=1;tx=ty=yaw=0;
    // Face the cluster of core organizations in the full-network fit.
    pitch=view.layout==='smacofSphere'?(view.wide?1.4:.28):0;
  }
  /** @param {{x:number,y:number,z:number}} n */
  function rotate(n,azimuth=yaw,elevation=pitch) {
    if(!spatial())return n;
    const x=n.x*Math.cos(azimuth)+n.z*Math.sin(azimuth),z=n.z*Math.cos(azimuth)-n.x*Math.sin(azimuth);
    return {x,y:n.y*Math.cos(elevation)-z*Math.sin(elevation),z:z*Math.cos(elevation)+n.y*Math.sin(elevation)};
  }
  function geometry() {
    const narrow=width<720 && height>width;
    const hPad=narrow?143:height<350?42:78;
    const wPad=width<600?42:135;
    const w=Math.max(110,width-wPad), h=Math.max(100,height-hPad);
    const factor=sphere()?Math.min(w,h)*.465:Math.min(w,h)/1.53;
    return {factor:factor*scale,cx:width/2+tx,cy:height/2+ty-(narrow?28:0),
      size:Math.min(1.2,Math.max(.54,Math.min(w,h)/620))*Math.pow(scale,.38)};
  }
  /** @param {Org} n */
  function radius(n) {
    if (!n.people) return 0;
    if (style.size==='equal') return style.nodeScale*(isWide()?2.4:8);
    if('affiliations' in n){
      if(style.size==='katz')throw new Error('Katz scores apply to organizations only.');
      const k=style.size==='people'?2.1:.31;
      return style.nodeScale*Math.max(1.8,k*Math.sqrt(transform(n[style.size],style.nodeLaw)));
    }
    const k=isWide()?{people:1.42,degree:.84,strength:.69,katz:2.3}:{people:1.44,degree:3.25,strength:1.82,katz:10.2};
    const area=transform(n[style.size],style.nodeLaw,style.size==='katz'||isWide()?1:10);
    return style.nodeScale*(area?k[style.size]*Math.sqrt(area):3.8);
  }
  // Only the renderer keeps departing records. Hit testing, counts and
  // inspection all use the destination graph from the first frame.
  /** @param {Graph} next */
  function scopeChange(next){
    const leaving=(/** @type {Link} */ e)=>!next.nodes[e.a].people || !next.nodes[e.b].people;
    const old=points.map(p=>({...p,phase:p.r?p.phase:0,degree:graph.nodes[p.id].degree}));
    const exits=old.filter(p=>p.r && !next.nodes[p.id].people).map(p=>p.id);
    const startMix=transition?.mix??Number(graph.wide);
    return {
      old,exits,camera,wide:startMix>0,startMix,mix:startMix,yaw:gridYaw,pitch:gridPitch,
      main:(trace?.edges??mainLinks).concat(transition?.main??[]).filter(leaving),
      faint:trace?[]:faintLinks.concat(transition?.faint??[]).filter(leaving),
      private:(trace?.paths??paths).concat(transition?.private??[]).filter(leaving)
    };
  }
  /** @param {Graph} next @param {number[]} years @param {string[]} groups
   * @param {Style} settings @param {Link[]} personalPaths @param {number} selected
   * @param {number} neighbor @param {number} ms @param {import('./core/research.js').Trace | null} person
   * @param {Graph|null|undefined} from @param {number} progress @param {string} nextScope */
  function show(next,years,groups,settings,personalPaths,selected,neighbor,ms,person,from,progress,nextScope) {
    const reset=!graph || graph.wide!==next.wide || graph.layout!==next.layout;
    transition=graph && scope!==nextScope && graph.layout===next.layout && !!person===!!trace && ms && settings.animate && progress===1
      ?scopeChange(next):null;
    scope=nextScope;
    steadyPan=false;
    const changed=graph!==next;
    // A click commits the current projection. Showing its records must not
    // start a second camera, lens or fade transition.
    if(!reset && selected>=0 && held?.id===selected && graph===next)clearPreview();
    else leave();
    if(changed || !settings.pull || paths.length!==personalPaths.length ||
       settings.nodeScale!==style.nodeScale || settings.size!==style.size || settings.nodeLaw!==style.nodeLaw) pulled=null;
    if(reset) {
      goal=selected;weights=previous=new Map([[selected,1]]);fadeStart=0;
      resetCamera(next);
    }
    if(reset || transition){
      moving.clear();journeys.clear();power=0;
    }
    if (reset && !transition) {
      annotations.clear();
      points=next.nodes.map(({id})=>({id,x:0,y:0,r:0,u:0,v:0,z:0,lastX:0,lastY:0,lastR:0,baseRadius:0,inside:false,phase:0}));
    }
    const prior=from===undefined?(reset?null:graph):from;
    if(style?.fills!==settings.fills)stamp='';
    style=settings;
    oldRadius=transition?transition.old.map(p=>p.r):prior?(from?prior.nodes.map(radius):target):next.nodes.map(()=>0);
    oldEdges=new Map();
    if(prior && !transition && (ms || progress<1)) {
      for(const e of person?trace?.edges??[]:prior.edges)oldEdges.set(e.a*next.nodes.length+e.b,e.weight);
      if(from===undefined)for(const e of paths)oldEdges.set(-1-e.a*next.nodes.length-e.b,e.weight);
    }
    playhead=progress;
    if(changed){
      stamp='';mainLinks=[];faintLinks=[];
      faintAt=next.nodes.map(()=>[]);
      for(const e of next.edges){
        if(next.wide && e.weight===1 && (next.layout==='people'?next.edges.length>5000:
          !inScope(next.nodes[e.a],'adjacent')||!inScope(next.nodes[e.b],'adjacent'))){
          faintLinks.push(e);faintAt[e.a].push(e);faintAt[e.b].push(e);
        }else mainLinks.push(e);
      }
      if(!faintLinks.length)backgroundLines.width=backgroundLines.height=0;
    }
    if(changed || (paths!==personalPaths && (paths.length || personalPaths.length)) || trace!==person){
      incident=next.nodes.map(()=>[]);prominence=next.nodes.map(()=>0);
      for(const group of [person?.paths??personalPaths,person?.edges??next.edges]){
        for(const link of group){incident[link.a].push(link);incident[link.b].push(link);}
      }
    }
    graph=next;paths=personalPaths;first=years;selection=selected;other=neighbor;dataGroups=groups;trace=person;
    target=graph.nodes.map(radius);
    priority=graph.nodes.filter(n=>n.people).sort((a,b)=>(Number(assessed(b.id))-Number(assessed(a.id)))||b.people-a.people).map(n=>n.id);
    start=performance.now();duration=transition?(reset?1000:560):style.animate && progress===1?ms:0;
    const priorColors=colors;
    theme();
    if(transition)for(const id of transition.exits)colors[id]=priorColors[id];
    schedule();
  }
  // Above 100% compose two monotone passes so points never cross the rim.
  function warp(/** @type {number} */ distance) {
    if(distance>=1)return 0;
    const amount=2.48*power*(1-distance)**2;
    if(style.warp<=1)return amount*style.warp;
    const k=1+amount;
    return k*(1+2.48*power*(style.warp-1)*(1-distance*k)**2)-1;
  }
  // The graticule rotates with the fitted directions. Only draw its near half.
  function globe() {
    const {cx,cy,factor:r}=camera;
    const light=ctx.createRadialGradient(cx-.31*r,cy-.37*r,0,cx,cy,r);
    light.addColorStop(0,dark()?'#83c8df17':'#ffffffd9');
    light.addColorStop(.86,dark()?'#5d98ba0d':'#b4d4e338');
    light.addColorStop(1,dark()?'#67bad222':'#95bdcf50');
    ctx.beginPath();ctx.arc(cx,cy,r,0,2*Math.PI);
    ctx.fillStyle=light;ctx.fill();ctx.strokeStyle=wire;ctx.lineWidth=1;
    ctx.globalAlpha=.35;ctx.stroke();
    ctx.beginPath();
    // Six meridian circles and five parallels spaced at 30 degrees.
    for(let line=-5;line<=5;line++){
      const angle=line*Math.PI/6,s=Math.sin(angle),c=Math.cos(angle);
      let pen=false;
      for(let j=0;j<=180;j++){
        const t=j*Math.PI/90,u=Math.cos(t),v=Math.sin(t);
        const p=rotate(line<0?{x:s*u,y:c,z:s*v}:{x:c*u,y:v,z:s*u},gridYaw,gridPitch);
        if(p.z<0){pen=false;continue;}
        const x=cx+p.x*r,y=cy-p.y*r;
        if(pen)ctx.lineTo(x,y);else ctx.moveTo(x,y);
        pen=true;
      }
    }
    ctx.globalAlpha=dark()?.22:.19;ctx.lineWidth=.8;ctx.stroke();ctx.globalAlpha=1;
  }
  function background() {
    ctx.fillStyle=grid;ctx.beginPath();
    for(let x=width/2%23;x<width;x+=23)for(let y=height/2%23;y<height;y+=23){
      const dx=x-lensX,dy=y-lensY,k=power?warp(Math.hypot(dx,dy)/range):0;
      ctx.rect(x+dx*k-.8,y+dy*k-.8,1.6,1.6);
    }
    ctx.fill();
    if(sphere())globe();
    if(!power || !style.boundary)return;
    const glow=ctx.createRadialGradient(lensX,lensY,0,lensX,lensY,range);
    glow.addColorStop(0,dark()?'#79e6de21':'#defbf67a');
    glow.addColorStop(.82,dark()?'#75cfdf09':'#b4def021');
    glow.addColorStop(.98,dark()?'#79dede28':'#75babe38');
    glow.addColorStop(1,'transparent');
    ctx.globalAlpha=power;
    ctx.fillStyle=glow;ctx.beginPath();ctx.arc(lensX,lensY,range,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle=wire;ctx.globalAlpha=power*.28;ctx.lineWidth=1;ctx.stroke();
    ctx.globalAlpha=1;
  }
  const arrival=(/** @type {number} */ id)=>(transition?points[id].phase<1:!oldRadius[id])?((id*47)%97)/245:0;
  // Within-year order is only a visual stagger. Both ends grow toward each
  // other because the data cannot establish which way anyone travelled.
  /** @param {number} a @param {number} b @param {number} t */
  function reveal(a,b,t){
    // Both endpoints must be present. Keeping this phase on the displayed
    // points lets an interrupted expansion retract from its current length.
    if(transition)t=Math.min(points[a].phase,points[b].phase);
    if(t===1)return 1;
    const delay=Math.max(arrival(a),arrival(b),.4*((a*29+b*71)%89)/89);
    return ease(clamp((t-delay)/Math.min(.82,1-delay)));
  }
  /** @param {number} t */
  function project(t) {
    const view=geometry(),move=ease(t);
    if(transition)transition.mix=transition.startMix+(Number(isWide())-transition.startMix)*t;
    gridYaw=yaw;gridPitch=pitch;
    if(transition && sphere()){
      const origin=transition.camera;
      gridYaw+=(transition.yaw-yaw)*(1-move);
      gridPitch+=(transition.pitch-pitch)*(1-move);
      view.cx+=(origin.cx-view.cx)*(1-move);
      view.cy+=(origin.cy-view.cy)*(1-move);
      view.factor+=(origin.factor-view.factor)*(1-move);
    }
    camera=view;
    const {cx,cy,factor,size}=view;
    range=style.radius*Math.min(228,width*.38,height*.46);
    for (const n of graph.nodes) {
      const i=n.id, p=points[i];
      if(!n.people && !p.r && !oldRadius[i])continue;
      p.lastX=p.x;p.lastY=p.y;p.lastR=p.r;
      // Stagger arrivals inside a year only for display. Their order has no date meaning.
      const old=transition?.old[i];
      const exit=old && !target[i];
      p.phase=old?old.phase+(Number(!exit)-old.phase)*t:Number(!!target[i]);
      const growth=exit?1-ease(clamp((1-t-arrival(i))/.56)):oldRadius[i]?move:ease(clamp((t-arrival(i))/.56));
      const initial=old?old.r:oldRadius[i]*size;
      p.r=initial+(target[i]*size-initial)*growth;
      if(trace?.nodes.has(i))p.r=Math.max(p.r,4*growth);
      p.baseRadius=p.r;
      if (!p.r && !transition) continue;
      const pos=rotate(n);
      p.x=p.u=cx+pos.x*factor;
      p.y=p.v=cy-pos.y*factor;
      p.z=pos.z;
      if(old?.r && transition){
        const f=exit?0:move;
        if(sphere()){
          // Sample one point on the same great circle used to draw links.
          const origin=transition.camera;
          const start={u:cx+(old.u-origin.cx)*factor/origin.factor,v:cy+(old.v-origin.cy)*factor/origin.factor,
            x:old.x,y:old.y,z:old.z};
          if(exit){p.u=start.u;p.v=start.v;p.z=start.z;}
          else surfaceArc(start,p,view,f,f,true,(x,y,_,z)=>{p.u=x;p.v=y;p.z=z;});
          p.x=p.u+(old.x-old.u)*(1-f);p.y=p.v+(old.y-old.v)*(1-f);
        }else{
          p.x=p.u=old.x+(p.x-old.x)*f;
          p.y=p.v=old.y+(p.y-old.y)*f;
          p.z=old.z+(p.z-old.z)*f;
        }
      }
      p.inside=false;
      if (power>.001) {
        const dx=p.x-lensX,dy=p.y-lensY;
        const distance=Math.hypot(dx,dy)/range;
        const amount=warp(distance);
        p.inside=distance<1;
        p.x+=dx*amount;
        p.y+=dy*amount;
        if(p.inside)p.r*=1+style.zoom*2.48*power*(1-distance)**2*(isWide()?.94:.72);
      }
    }
  }
  // Only physical pointer motion can change the target. Test the frame the
  // user saw, including a neighbor partway through a pull or release.
  function displayedNode(/** @type {number} */ x,/** @type {number} */ y,touch=false) {
    let best=-1,closest=Infinity;
    for(const hit of [pending,held]){
      if(hit && Math.hypot(x-hit.x,y-hit.y)<=hit.reach)return hit.id;
    }
    points.forEach(({x:u,y:v,r},i)=>{
      if(!r || !graph.nodes[i].people)return;
      const d=Math.hypot(u-x,v-y);
      if(d<closest && d<=Math.max(touch?18:isWide()?10:15,r+3)){best=i;closest=d;}
    });
    return best;
  }
  function anchor(/** @type {number} */ id){
    const {x,y,r}=points[id];
    return {id,x,y,r,reach:Math.max(r+3,isWide()?10:15)};
  }
  /** @param {number} x @param {number} y */
  function aim(x,y) {
    pointerX=x;pointerY=y;
    const id=displayedNode(x,y);
    // A second, label-only neighborhood follows the pointer while the lens stays pinned.
    const nearby=selection>=0 && id!==selection;
    if(nearby || peek){peek=nearby;schedule();}
    const link=other<0 && id<0?pickLink(x,y):null;
    const key=link?'edge'+link.a+','+link.b:'node'+id;
    if(key===candidate && dwell)return;
    clearTimeout(dwell);dwell=0;pending=null;candidate=key;
    if(selection>=0 && (held || id!==selection || other>=0)){
      // The lens has its own stationary center. A pointer over a strand
      // may preview its records without moving the locked neighborhood.
      if(link && link===edge){positionTip();return;}
      if(edge){edge=null;updateTip();schedule();}
      canvas.style.cursor=id>=0 || link?'pointer':'grab';
      if(link)dwell=window.setTimeout(()=>{
        dwell=0;edge=link;updateTip();schedule();
      },125);
      return;
    }
    if(key===activeKey){
      px=x;py=y;schedule();return;
    }
    if(id<0 && hover>=0){
      // Withdraw the old lens in place before following open space again.
      hover=-1;held=null;px=py=-1;activeKey='';schedule();
    }
    if(id>=0)pending=anchor(id);
    dwell=window.setTimeout(()=>{
      dwell=0;activeKey=key;steadyPan=false;
      px=pointerX;py=pointerY;hover=id;
      held=pending;pending=null;
      canvas.style.cursor=id<0?'grab':'pointer';
      schedule();
    },125);
  }
  const obstacles=Array.from(document.querySelectorAll('#summary,#key,#zoom,#resume'));
  function reserved() {
    return obstacles.flatMap(item=>{
      if(!(item instanceof HTMLElement)||item.hidden)return [];
      const x=item.offsetLeft,y=item.offsetTop;
      return [[x-5,y-4,x+item.offsetWidth+5,y+item.offsetHeight+4]];
    });
  }
  /** @param {number} now @param {Anchor|null} hit */
  function reel(now,hit) {
    if(!hit)pulled=null;
    else if(pulled?.pin!==hit){
      const ids=new Set(incident[hit.id].map(e=>e.a===hit.id?e.b:e.a));
      const peers=[...ids].map(id=>points[id]).filter(p=>p.r);
      pulled={pin:hit,...fitNeighbors(hit,points[hit.id],peers,width,height)};
      for(const id of pulled.targets.keys())moving.add(id);
    }
    // Use absolute screen positions. Interpolating displacements relative to
    // a moving lens would move the anchor when the pointer drifts inside it.
    if(hit)moving.add(hit.id);
    if(pending && style.pull)moving.add(pending.id);
    let active=false;
    for(const id of moving) {
      const p=points[id];
      if(!p.r){moving.delete(id);journeys.delete(id);continue;}
      const fixed=hit?.id===id?hit:pending?.id===id?pending:null;
      if(fixed){
        journeys.delete(id);p.x=fixed.x;p.y=fixed.y;
        if(fixed===pending || pulled?.targets.size)p.r=fixed.r;
        continue;
      }
      const pull=pulled?.targets.get(id);
      const {x,y,r}=pull??p;
      const owner=pull && hit?hit.id:-1;
      let journey=journeys.get(id);
      if(!journey || journey.owner!==owner){
        journey={owner,x:p.lastX,y:p.lastY,r:p.lastR,start:now};
        journeys.set(id,journey);
      }
      const f=style.animate?ease(clamp((now-journey.start)/540)):1;
      if(f===1){
        p.x=x;p.y=y;p.r=r;
        if(!pull){moving.delete(id);journeys.delete(id);}
      }else{
        p.x=journey.x+(x-journey.x)*f;
        p.y=journey.y+(y-journey.y)*f;
        p.r=journey.r+(r-journey.r)*f;
        active=true;
      }
    }
    return active;
  }
  /** @param {CanvasRenderingContext2D|Path2D} path @param {Point} p @param {Point} q
   * @param {number} start @param {number} end @param {boolean} base */
  function arc(path,p,q,start,end,base){
    surfaceArc(p,q,camera,start,end,base,(x,y,t)=>{
      if(t===start)path.moveTo(x,y);
      else path.lineTo(x,y);
    });
  }
  // Lens sampling bends plane links. Spherical links use the same path
  // in animated, highlighted, personal, cached and hit-tested layers.
  /** @param {Point} p @param {Point} q */
  function segment(p,q,trim=0,end=1) {
    if(sphere()){arc(ctx,p,q,trim,end,false);return;}
    const grow=end-trim;
    if(!power || isWide() || moving.has(p.id) || moving.has(q.id)){
      const dx=q.x-p.x,dy=q.y-p.y;
      ctx.moveTo(p.x+dx*trim,p.y+dy*trim);ctx.lineTo(p.x+dx*end,p.y+dy*end);
      return;
    }
    const dx=q.u-p.u,dy=q.v-p.v;
    const steps=Math.max(1,Math.min(140,Math.ceil(Math.hypot(dx,dy)*grow/12)));
    for(let j=0;j<=steps;j++){
      const x=p.u+dx*(trim+grow*j/steps)-lensX,y=p.v+dy*(trim+grow*j/steps)-lensY;
      const k=1+warp(Math.hypot(x,y)/range);
      if(j)ctx.lineTo(lensX+x*k,lensY+y*k);
      else ctx.moveTo(lensX+x*k,lensY+y*k);
    }
  }
  /** @param {Point} p @param {Point} q @param {number} growth */
  function connection(p,q,growth){
    ctx.beginPath();
    if(growth===1)segment(p,q);
    else {segment(p,q,0,growth/2);segment(p,q,1-growth/2,1);}
    ctx.stroke();
  }
  /** @param {number} x @param {number} y */
  function pickLink(x,y,tolerance=5) {
    if(selection<0)return null;
    const warped=power && !isWide();
    // At the lens center, test the inverse image of the pointer against the
    // straight line. Touch input and the wide view use the visible segments.
    let best=tolerance*tolerance;
    /** @type {Link | null} */
    let hit=null;
    for(const link of incident[selection]) {
      const {a,b}=link;

      const p=points[a],q=points[b];
      if(!p.r || !q.r || !graph.nodes[a].people || !graph.nodes[b].people)continue;
      if(sphere()){
        let u=p.x,v=p.y;
        surfaceArc(p,q,camera,0,1,false,(sx,sy,t)=>{
          if(!t)return;
          const dx=sx-u,dy=sy-v;
          const k=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1));
          const d=(x-u-k*dx)**2+(y-v-k*dy)**2;
          if(d<best){hit=link;best=d;}
          u=sx;v=sy;
        });
        continue;
      }
      const curved=warped && !moving.has(a) && !moving.has(b);
      const u=curved?p.u:p.x,v=curved?p.v:p.y;
      const dx=(curved?q.u:q.x)-u,dy=(curved?q.v:q.y)-v;
      const k=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy));
      const d=((x-u-k*dx)**2+(y-v-k*dy)**2)*(curved?(1+warp(0))**2:1);
      if(d<best){hit=link;best=d;}
    }
    return hit;
  }
  /** @param {number} a @param {number} b @param {boolean} privateLayer @param {string} fallback */
  function lineColor(a,b,privateLayer,fallback,base=false) {
    if(!style.gradient)return fallback;
    if(colors[a]===colors[b] && !privateLayer)return colors[a];
    const p=points[a],q=points[b];
    const blend=base?ctx.createLinearGradient(p.u,p.v,q.u,q.v):ctx.createLinearGradient(p.x,p.y,q.x,q.y);
    blend.addColorStop(.13,colors[a]);
    if(privateLayer)blend.addColorStop(.5,personal);
    blend.addColorStop(.87,colors[b]);
    return blend;
  }
  /** @param {number} now @param {number} focus */
  function fade(now,focus){
    if(focus!==goal){
      previous=weights;goal=focus;fadeStart=now;
    }
    if(!fadeStart)return false;
    const t=style.animate?ease(clamp((now-fadeStart)/750)):1;
    if(t===1){
      weights=new Map([[goal,1]]);fadeStart=0;return false;
    }
    weights=new Map([[goal,t]]);
    for(const [id,weight] of previous) {
      const rest=weight*(1-t);
      if(rest>.0001)weights.set(id,(weights.get(id)??0)+rest);
    }
    return true;
  }
  // A single cached layer holds the full map's unwarped professional links.
  // During focus changes it fades as a unit behind live incident lines.
  // During playback and free lens exploration use the current endpoints.
  /** @param {CanvasRenderingContext2D} ctx @param {number} t @param {number} pad @param {Link[]} [links] */
  function drawFaint(ctx,t,pad,links=faintLinks){
    const base=ctx.canvas===backgroundLines;
    /** @type {Map<string,Path2D>} */ const stripes=new Map();
    /** @type {Map<string,string[]>} */ const ramps=new Map();
    function strokeBatch(){
      for(const [color,path] of stripes){ctx.strokeStyle=color;ctx.stroke(path);}
      stripes.clear();
    }
    function stripe(/** @type {string} */ color){
      let path=stripes.get(color);
      if(!path){path=new Path2D();stripes.set(color,path);}
      return path;
    }
    ctx.globalAlpha=(base?1:weights.get(-1)??0)*(dark()?.079:.051);
    ctx.lineWidth=style.edgeScale*.48*Math.min(2,Math.sqrt(scale));
    let count=0;
    for (const {a,b} of links) {
      if(!base && (weights.has(a) || weights.has(b)))continue;
      const p=points[a], q=points[b];
      if(!base && (!p.r || !q.r))continue;
      const g=t===1 || oldEdges.has(a*graph.nodes.length+b)?1:reveal(a,b,t);
      if(!g)continue;
      const x=base?p.u:p.x,y=base?p.v:p.y,u=base?q.u:q.x,v=base?q.v:q.y;
      if(!sphere() && (Math.max(x,u)<-pad || Math.min(x,u)>width+pad || Math.max(y,v)<-pad || Math.min(y,v)>height+pad))continue;
      const dx=u-x,dy=v-y;
      /** @type {string[]|undefined} */ let ramp=undefined;
      if(style.gradient && colors[a]!==colors[b]){
        const key=colors[a]+colors[b];
        ramp=ramps.get(key);
        if(!ramp){
          ramp=[0,1,2,3,4].map(k=>'rgb('+[1,3,5].map(i=>Math.round(
            ((4-k)*parseInt(colors[a].slice(i,i+2),16)+k*parseInt(colors[b].slice(i,i+2),16))/4)).join(',')+')');
          ramps.set(key,ramp);
        }
      }
      const hue=style.gradient?colors[a]:wire;
      const parts=ramp?.length??1;
      for(let j=0;j<parts;j++){
        const path=stripe(ramp?.[j]??hue);
        const lo=j/parts,hi=(j+1)/parts;
        const add=(/** @type {number} */ start,/** @type {number} */ end)=>{
          if(sphere())arc(path,p,q,start,end,base);
          else {path.moveTo(x+start*dx,y+start*dy);path.lineTo(x+end*dx,y+end*dy);}
        };
        if(g===1)add(lo,hi);
        else {
          if(lo<g/2)add(lo,Math.min(hi,g/2));
          if(hi>1-g/2)add(Math.max(lo,1-g/2),hi);
        }
      }
      if(++count%500===0)strokeBatch();
    }
    strokeBatch();
  }
  // In All, tens of thousands of thin links have two unassessed endpoints.
  // Neither endpoint travels between fits. Fade these together, but redraw
  // every link attached to a moving organization at its current position.
  /** @param {number} t @param {Link[]} links */
  function scopeBackground(t,links){
    if(!transition || links.length<1500){
      drawFaint(ctx,t,0,links);return;
    }
    if(!transition.layer){
      /** @type {Link[]} */ const attached=[];
      /** @type {Link[]} */ const fixed=[];
      for(const e of links)(assessed(e.a)||assessed(e.b)?attached:fixed).push(e);
      backgroundLines.width=canvas.width;backgroundLines.height=canvas.height;
      const layer=backgroundLines.getContext('2d');
      if(!layer)throw new Error('Cannot create the peripheral link layer.');
      layer.setTransform(dpi,0,0,dpi,0,0);
      drawFaint(layer,1,0,fixed);
      transition.layer={camera,attached};
    }
    const {camera:base,attached}=transition.layer;
    const k=sphere() || isWide()?camera.factor/base.factor:1;
    ctx.globalAlpha=(weights.get(-1)??0)*ease(clamp((transition.mix-.22)/.78));
    const fixed=!sphere() && !isWide();
    ctx.drawImage(backgroundLines,fixed?0:camera.cx-base.cx*k,fixed?0:camera.cy-base.cy*k,backgroundLines.width*k/dpi,backgroundLines.height*k/dpi);
    drawFaint(ctx,t,0,attached);
  }
  /** @param {number} a @param {number} b */
  const wideOpacity=(a,b)=>peripheral(a,b)?.09:.25;
  /** @param {number} ambient @param {number} t */
  function backdrop(ambient,t){
    if(!ambient || !faintLinks.length)return false;
    // On very dense 3D maps the background must be reprojected after every
    // turn. Defer only faint, unselected paths until the gesture ends.
    if(spatial() && pointers.size && dragged>4 && faintLinks.length>=1500)return false;
    if(transition){
      scopeBackground(t,faintLinks);return false;
    }
    if(t<1 || (power && style.warp && weights.size===1) || faintLinks.length<1500){
      drawFaint(ctx,t,0);return false;
    }
    const pad=Math.min(192,Math.ceil(Math.max(width,height)*.18));
    const key=[width,height,dpi,scale,yaw,pitch,style.color,style.gradient,style.edgeScale,style.edgeLaw,wire,dark()].join();
    if(stamp!==key || Math.max(Math.abs(tx-baseX),Math.abs(ty-baseY))>pad-2){
      backgroundLines.width=Math.ceil((width+2*pad)*dpi);
      backgroundLines.height=Math.ceil((height+2*pad)*dpi);
      const layer=backgroundLines.getContext('2d');
      if(!layer)throw new Error('Cannot create the peripheral link layer.');
      layer.setTransform(dpi,0,0,dpi,pad*dpi,pad*dpi);
      drawFaint(layer,t,pad);
      for(const {a,b,weight} of mainLinks){
        const p=points[a],q=points[b];
        if(!p.r || !q.r)continue;
        const depth=sphere() && (p.z<0 || q.z<0)?(p.z<0 && q.z<0?.33:.64):1;
        layer.strokeStyle=lineColor(a,b,false,wire,true);
        layer.globalAlpha=wideOpacity(a,b)*depth;
        layer.lineWidth=style.edgeScale*transform(weight,style.edgeLaw)*.55;
        layer.beginPath();
        if(sphere())arc(layer,p,q,0,1,true);
        else {layer.moveTo(p.u,p.v);layer.lineTo(q.u,q.v);}
        layer.stroke();
      }
      stamp=key;baseX=tx;baseY=ty;
    }
    ctx.globalAlpha=ambient;
    ctx.drawImage(backgroundLines,tx-baseX-pad,ty-baseY-pad,backgroundLines.width/dpi,backgroundLines.height/dpi);
    return true;
  }
  /** @param {Link[]} links @param {number} t @param {number} focus @param {boolean} privateLayer
   * @param {Set<number>} neighbors */
  function drawLinks(links,t,focus,privateLayer,neighbors,exiting=false) {
    const wide=exiting?transition?.wide:isWide();
    const ambient=weights.get(-1)??0;
    const batch=wide && !privateLayer && !trace && !exiting;
    // A single large roster can generate tens of thousands of pairs.
    // Reveal those single-organization lines only around the current person.
    const cached=batch && graph.layout!=='people' && backdrop(ambient,t);
    if(batch){
      /** @type {Set<Link>} */ const emphasized=new Set();
      for(const id of weights.keys())if(id>=0)for(const item of faintAt[id])emphasized.add(item);
      links=emphasized.size?mainLinks.concat([...emphasized]):mainLinks;
    }
    ctx.strokeStyle=privateLayer?personal:wire;
    if(privateLayer)ctx.setLineDash([4,4]);
    for(const {a,b,weight} of links) {
      const incident=focus===a||focus===b;
      const key=a*graph.nodes.length+b;
      const prior=t===1?weight:oldEdges.get(privateLayer?-1-key:key)??0;
      const amount=prior===weight?1:reveal(a,b,t);
      const grow=prior?1:amount;
      if(!grow)continue;
      if(trace){
        const p=points[a],q=points[b];
        if(!p.r||!q.r)continue;
        ctx.strokeStyle=lineColor(a,b,privateLayer,privateLayer?personal:wire);
        ctx.globalAlpha=incident?.98:links.length>100?.32:.86;
        ctx.lineWidth=style.edgeScale*(privateLayer?2.4:2)*(incident?1.5:1);
        connection(p,q,grow);
        continue;
      }
      const emphasis=(weights.get(a)??0)+(weights.get(b)??0);
      const faint=batch && peripheral(a,b) && weight===1;
      if(wide && !incident && !emphasis && (!ambient || faint || cached))continue;
      const p=points[a],q=points[b];
      if (!p.r || !q.r) continue;
      if (incident && !exiting) neighbors.add(focus===a?b:a);
      const value=prior?prior+(weight-prior)*amount:weight;
      ctx.strokeStyle=lineColor(a,b,privateLayer,privateLayer?personal:incident?colors[focus]:wire);
      const compact=Math.min(.62,.22+.043*value);
      const blend=transition && !peripheral(a,b)?ease(transition.mix):wide?1:0;
      const normal=faint?(dark()?.079:.051):privateLayer?(wide && peripheral(a,b)?.38:.7):compact+(wideOpacity(a,b)-compact)*blend;
      const depth=sphere() && (p.z<0 || q.z<0)?(p.z<0 && q.z<0?.33:.64):1;
      const background=(cached?0:ambient*normal)+(wide?0:.048)*(1-ambient-emphasis);
      ctx.globalAlpha=clamp(grow*(background*depth+emphasis*(wide?.58:.86)));
      ctx.lineWidth=style.edgeScale*transform(value,style.edgeLaw)*(privateLayer?1.25:1.05-.5*blend+(.41-.01*blend)*emphasis);
      connection(p,q,grow);
      if(amount<1 && !wide && !privateLayer){
        // A pair of short highlights also marks increases on existing lines.
        ctx.globalAlpha=clamp(.78*Math.sin(amount*Math.PI)*(ambient+emphasis));
        ctx.lineWidth+=1.3;ctx.lineCap='round';
        const length=Math.max(1,Math.hypot(q.x-p.x,q.y-p.y));
        const start=Math.max(0,amount/2-Math.min(.06,10/length));
        ctx.beginPath();segment(p,q,start,amount/2);segment(p,q,1-amount/2,1-start);ctx.stroke();
        ctx.lineCap='butt';
      }
    }
    ctx.setLineDash([]);ctx.globalAlpha=1;
  }
  /** @param {number} i @param {boolean} primary @param {boolean} active @param {boolean} dim */
  function dot(i,primary,active,dim) {
    const {x,y,r}=points[i];
    if (!r || x+r<0 || y+r<0 || x-r>width || y-r>height) return;
    const color=colors[i];
    const z=points[i].z;
    const depth=sphere()?(z<0?.32:.9+.1*z):clamp(.86+.26*z);
    const visible=clamp((weights.get(-1)??0)+prominence[i]);
    ctx.globalAlpha=(dim?(trace?.13:.24+.76*visible):1)*(spatial()&&!active?depth:1);
    if (active) {
      ctx.beginPath();ctx.arc(x,y,r+5,0,Math.PI*2);
      ctx.lineWidth=1.8;ctx.strokeStyle=color;ctx.stroke();
    }
    const degree=transition && !target[i]?transition.old[i].degree:graph.nodes[i].degree;
    const hollow=(style.size==='degree'||style.size==='strength') && !degree;
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=hollow?paper:color;
    if (!primary && !active) ctx.globalAlpha*=.75;
    ctx.fill();
    if (hollow || primary || active || r>=4) {
      ctx.strokeStyle=hollow?color:paper;ctx.lineWidth=r<5?1:1.85;ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  /** @param {number} focus @param {Set<number>} neighbors @param {number} now */
  function drawNames(focus,neighbors,now) {
    const dt=Math.max(1,now-lastLabelFrame>140?16:Math.min(84,now-lastLabelFrame));
    lastLabelFrame=now;
    const step=style.animate?1-Math.exp(-dt/72):1;
    let gliding=false;
    for(const tag of annotations.values())tag.visible=false;
    const wide=isWide(), mobile=width<680 || height<400;
    const font=mobile?11:wide?12:13;
    ctx.font='550 '+font+'px system-ui, sans-serif';
    ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=4;ctx.strokeStyle=paper;ctx.fillStyle=ink;
    // Use the same offset for placement and painting. By default an
    // obstructed label fades away instead of orbiting its node.
    /** @param {{angle:number,reach:number}} tag @param {number} x @param {number} y
     * @param {number} offset @param {number} w */
    function position(tag,x,y,offset,w){
      const u=Math.cos(tag.angle),v=Math.sin(tag.angle);
      const k=tag.reach/Math.max(Math.abs(u),Math.abs(v));
      return [x+u*k*(offset+w/2)-w/2,y+v*k*(offset+font/2)];
    }
    const boxes=reserved();
    for (const i of priority) {
      const p=points[i],{x,y,r}=p;
      if(moving.has(i))p.inside=power>.001 && Math.hypot(x-lensX,y-lensY)<range;
      if ((neighbors.has(i) || (!trace && assessed(i)) || i===focus) && r>0 && x+r>=0 && y+r>=0 && x-r<width && y-r<height)
        boxes.push([x-r-2,y-r-2,x+r+2,y+r+2]);
    }
    const pinned=peek && selection>=0;
    const distance=(/** @type {number} */ i)=>{
      const p=points[i];
      return (p.x-(pinned?pointerX:lensX))**2+(p.y-(pinned?pointerY:lensY))**2;
    };
    const lens=pinned?priority.filter(i=>neighbors.has(i) && distance(i)<Math.max(points[i].r+8,style.lens?range:52)**2):
      power && focus<0?priority.filter(i=>points[i].inside):[];
    if(wide || pinned)lens.sort((a,b)=>distance(a)-distance(b));
    const nearby=new Set(pinned?lens:[]);
    const order=new Set([...(focus>=0?[focus]:[]),...nearby,...(trace?.nodes??[]),...lens,
      ...priority.filter(i=>neighbors.has(i)),...(!trace && focus<0?priority:[])]);
    // Thin the labels while the two fits cross, then restore detail.
    const detail=transition && focus<0?ease(Math.abs(2*transition.mix-1)):1;
    const limit=8+Math.round(((mobile?18:wide?32:38)-8)*detail);
    let painted=0;
    for (const i of order) {
      const local=nearby.has(i) || points[i].inside || moving.has(i) || trace?.nodes.has(i);
      if(sphere() && points[i].z<0 && i!==focus && !local && !neighbors.has(i))continue;
      if (!style.labels && i!==focus && !local)continue;
      if (painted>=limit) break;
      const {x,y,r}=points[i];
      if (!r || x<0 || y<0 || x>width || y>height)continue;
      const name=labelFor(graph.nodes[i]);
      const w=ctx.measureText(name).width;
      const offset=r+(trace?.roles.has(i)?9:6);
      const right=[x+offset,y],left=[x-offset-w,y];
      const sides=x>=width/2?[right,left]:[left,right];
      const vertical=[[x-w/2,y-offset-font*.5],[x-w/2,y+offset+font*.5]];
      const fixed=!style.moveNames && annotations.get(i);
      const candidates=fixed?[position(fixed,x,y,offset,w)]:[...sides,...vertical];
      if(!fixed && (local || neighbors.has(i) || i===focus)){
        for(const d of (i===focus?[16,-16,32,-32,48,-48,64,-64]:[14,-14,26,-26])){
          for(const [l] of sides)candidates.push([l,y+d]);
          if(Math.abs(d)>r+8)candidates.push([x-w/2,y+d]);
        }
      }
      for (const [l,m] of candidates) {
        const a=l-3,b=m-font*.65,c=l+w+3,d=m+font*.65;
        if (a<3||c>width-3||b<2||d>height-2||boxes.some(([x1,y1,x2,y2])=>a<x2&&c>x1&&b<y2&&d>y1))continue;
        if(fixed){
          fixed.visible=true;
          boxes.push([a,b,c,d]);painted++;break;
        }
        // Interpolate the shortest angle around the node's clearance
        // rectangle. A straight tween between opposite sides crosses the dot.
        const u=(l+w/2-x)/(offset+w/2),v=(m-y)/(offset+font/2);
        const angle=Math.atan2(v,u),reach=Math.max(Math.abs(u),Math.abs(v));
        const tag=annotations.get(i)??{angle,reach,alpha:0,visible:true};
        const delta=Math.atan2(Math.sin(angle-tag.angle),Math.cos(angle-tag.angle));
        if(style.animate && (Math.abs(delta)>.002 || Math.abs(tag.reach-reach)>.002)){
          tag.angle+=Math.sign(delta)*Math.min(dt*.009,Math.abs(delta)*step);
          tag.reach+=(reach-tag.reach)*step;
          gliding=true;
        } else {tag.angle=angle;tag.reach=reach;}
        tag.visible=true;
        annotations.set(i,tag);
        boxes.push([a,b,c,d]);painted++;break;
      }
    }
    for(const [i,tag] of annotations){
      if(selection>=0 && i!==selection && !neighbors.has(i)){
        annotations.delete(i);
        continue;
      }
      const {x,y,r,inside}=points[i];
      const local=nearby.has(i) || (focus<0 && (inside || moving.has(i))) || trace?.nodes.has(i);
      const alpha=!tag.visible?0:local || i===focus || neighbors.has(i)?1:weights.get(-1)??0;
      tag.alpha+=(alpha-tag.alpha)*step;
      if(Math.abs(alpha-tag.alpha)<.01)tag.alpha=alpha;
      else gliding=true;
      if(!r || (!tag.visible && !tag.alpha)){
        // A label can leave the viewport or pass behind a control and
        // reappear during the same pan. Remember its side until then.
        if(!steadyPan || !r){
          annotations.delete(i);
          // Once a blocked name has faded, try the other positions on
          // the next frame, without waiting for a click to repaint.
          if(r && !style.moveNames && order.has(i))gliding=true;
        }
        continue;
      }
      const name=labelFor(graph.nodes[i]),w=ctx.measureText(name).width;
      const offset=r+(trace?.roles.has(i)?9:6);
      const [l,m]=position(tag,x,y,offset,w);
      ctx.globalAlpha=tag.alpha;
      const dx=Math.min(l+w,Math.max(l,x))-x,dy=Math.min(m+font/2,Math.max(m-font/2,y))-y;
      const length=Math.hypot(dx,dy);
      if(length>r+2 && (neighbors.has(i) || i===focus || length>r+8)){
        // A contrasting underlay separates the label leader from graph links.
        ctx.save();ctx.beginPath();ctx.moveTo(x+dx*r/length,y+dy*r/length);ctx.lineTo(x+dx,y+dy);
        ctx.strokeStyle=paper;ctx.lineWidth=3;ctx.stroke();
        ctx.strokeStyle=labelColors[i];ctx.lineWidth=1.2;ctx.stroke();ctx.restore();
      }
      ctx.fillStyle=style.colored?labelColors[i]:ink;
      ctx.strokeText(name,l,m);ctx.fillText(name,l,m);
    }
    ctx.globalAlpha=1;
    return gliding;
  }
  /** @param {number} now */
  function paint(now) {
    raf=0;
    const t=duration?clamp((now-start)/duration):style.animate?playhead:1;
    const settled=t===1 && transition;
    if(settled){
      if(!faintLinks.length && settled.layer)backgroundLines.width=backgroundLines.height=0;
      transition=null;
    }
    const desired=style.animate && px>=0 && style.lens ? 1:0;
    const dt=now-lastPaint>120?16:Math.max(1,now-lastPaint);
    lastPaint=now;
    const follow=1-Math.exp(-dt/62);
    power=style.animate?power+(desired-power)*follow:0;
    if(Math.abs(power-desired)<.005) power=desired;
    let following=false;
    if(px>=0){
      following=power>follow+.001 && Math.hypot(px-lensX,py-lensY)>.25;
      lensX=following?lensX+(px-lensX)*follow:px;
      lensY=following?lensY+(py-lensY)*follow:py;
    }
    project(t);
    if(settled)oldRadius=target;
    const reeling=reel(now,style.pull?held:null);
    const focus=hover>=0?hover:selection;
    const fading=fade(now,focus);
    const pair=other>=0?{a:selection,b:other}:edge;
    // Blend the old and new neighborhoods too, so their circles do not
    // flash dim when the focus changes or is released.
    prominence.fill(0);
    for(const [id,value] of weights)if(id>=0){
      prominence[id]+=value;
      const peers=new Set(incident[id].map(e=>e.a===id?e.b:e.a));
      for(const neighbor of peers)prominence[neighbor]+=value;
    }
    ctx.clearRect(0,0,width,height);
    background();
    const neighbors=trace?.nodes??new Set();
    if(transition){
      if(transition.faint.length)scopeBackground(t,transition.faint);
      if(transition.main.length)drawLinks(transition.main,t,focus,false,neighbors,true);
      if(transition.private.length)drawLinks(transition.private,t,focus,true,neighbors,true);
    }
    if(!trace) {
      drawLinks(graph.edges,t,focus,false,neighbors);
      if (paths.length)drawLinks(paths,t,focus,true,neighbors);
    }
    if(pair) {
      const {a,b}=pair;
      const personalPath=paths.some(e=>e.a===a&&e.b===b || e.a===b&&e.b===a);
      ctx.strokeStyle=lineColor(a,b,personalPath,personalPath?personal:ink);
      if(personalPath)ctx.setLineDash([6,4]);
      ctx.lineWidth=Math.max(1.5,3.5*style.edgeScale);ctx.beginPath();segment(points[a],points[b]);ctx.stroke();ctx.setLineDash([]);
    }
    // Batch small context dots, separating the far hemisphere on the sphere.
    const batch=!style.fills && graph.layout!=='people' && (isWide() || transition?.wide) && style.color!=='age' && style.color!=='tier' &&
      style.size!=='degree' && style.size!=='strength';
    if(batch) {
      // Keep paths short. Appending thousands of arcs to one Path2D can
      // dominate frame time, particularly with continuously changing radii.
      let front=new Path2D(),back=sphere()?new Path2D():null;
      ctx.fillStyle=colors[graph.nodes.findIndex(n=>n.tier==='unknown')];
      for (let i=0;i<points.length;i++) {
        const {x,y,r}=points[i];
        if(!assessed(i) && r>0 && r<4 && x+r>=0 && y+r>=0 && x-r<=width && y-r<=height && i!==focus && !neighbors.has(i)) {
          const path=back && points[i].z<0?back:front;
          path.moveTo(x+r,y);path.arc(x,y,r,0,Math.PI*2);
        }
        if(i%128===127 || i===points.length-1){
          ctx.globalAlpha=trace?.115:.25+.47*(weights.get(-1)??0);
          ctx.fill(front);front=new Path2D();
          if(back){ctx.globalAlpha*=.35;ctx.fill(back);back=new Path2D();}
        }
      }
      ctx.globalAlpha=1;
    }
    const depth=spatial()?priority.concat(transition?.exits??[]).sort((a,b)=>points[a].z-points[b].z):null;
    for (let j=0;j<(depth?.length??points.length);j++) {
      const i=depth?depth[j]:points.length-j-1;
      if(batch && !assessed(i) && points[i].r<4 && !neighbors.has(i)) continue;
      // The lens magnifies nearby circles. Only direct connections stay bright.
      if(i!==focus && !trace?.nodes.has(i))dot(i,assessed(i),false,!neighbors.has(i));
    }
    // A short expanding outline calls attention to newly documented core families.
    if (t<1 && !isWide() && !transition?.wide) {
      for (const id of transition?priority.concat(transition.exits):priority) {
        const {x,y,r}=points[id];
        const exit=transition && !target[id];
        if ((oldRadius[id] && !exit) || !r) continue;
        const pulse=clamp(((exit?1-t:t)-arrival(id))/.6);
        ctx.beginPath();ctx.arc(x,y,r+pulse*17,0,Math.PI*2);
        ctx.strokeStyle=colors[id];ctx.globalAlpha=Math.sin(pulse*Math.PI)*.5;ctx.lineWidth=1.7;ctx.stroke();
      }
      ctx.globalAlpha=1;
    }
    if(trace){
      drawLinks(trace.edges,t,focus,false,neighbors);
      drawLinks(trace.paths,t,focus,true,neighbors);
      for(const id of trace.nodes)dot(id,true,trace.roles.has(id),false);
    }
    if (focus>=0)dot(focus,assessed(focus),true,false);
    if(pair)for(const id of [pair.a,pair.b])dot(id,assessed(id),true,false);
    const gliding=drawNames(focus,neighbors,now);
    if ((duration && t<1) || desired!==power || following || reeling || fading || gliding) schedule();
  }
  const preview=document.createElement('div');
  preview.className='edge-people';
  function updateTip(){
    preview.replaceChildren();
    tip.classList.remove('expanded');
    tip.hidden=!edge;
    tip.replaceChildren();
    canvas.style.cursor=edge?'pointer':'grab';
    if(edge){
      const title=document.createElement('strong'),details=document.createElement('small');
      const {a,b}=edge;
      const neighbor=a===selection?b:a;
      title.textContent=labelFor(graph.nodes[selection])+' ↔ '+labelFor(graph.nodes[neighbor]);
      const shared=graph.edges.find(e=>e.a===a&&e.b===b)?.weight??0;
      const count=paths.find(e=>e.a===a&&e.b===b)?.weight??0;
      details.textContent=graph.layout==='people'?shared+(shared===1?' shared organization':' shared organizations'):
        !shared && count?count+(count===1?' personal path':' personal paths'):shared+(shared===1?' shared person':' shared people')+
        (count?' · '+count+(count===1?' personal path':' personal paths'):'');
      edgePeople(preview,selection,neighbor);
      tip.replaceChildren(title,details);
      if(preview.childElementCount){
        tip.classList.add('expanded');
        const help=document.createElement('small');
        tip.append(preview,help);
        help.textContent='Click to lock the line and inspect sources';
        preview.scrollTop=0;
        if(preview.scrollHeight>preview.clientHeight)help.prepend('Wheel to scroll · ');
      }
      positionTip();
    }
  }
  function positionTip(){
    const p={x:pointerX,y:pointerY,r:10};
    const w=tip.offsetWidth,h=tip.offsetHeight;
    let x=p.x-w/2,y=p.y-p.r-h-12;
    if(y<4 && p.y+p.r+h+16>height && (p.x>w+18 || width-p.x>w+18)) {
      x=p.x>width/2?p.x-w-14:p.x+14;
      y=p.y-h/2;
    } else if(y<4 && p.y<height/2)y=p.y+p.r+12;
    tip.style.left=Math.max(4,Math.min(width-w-4,x))+'px';
    tip.style.top=Math.max(4,Math.min(height-h-4,y))+'px';
  }
  function clearPreview(){
    clearTimeout(dwell);dwell=0;candidate=activeKey='';
    peek=false;hover=-1;pending=edge=null;updateTip();
  }
  function leave(){
    clearPreview();px=py=-1;held=null;pulled=null;schedule();
  }
  // A camera reset changes the coordinate system. Do not reel a node from
  // its old screen coordinates or hit-test against the previous projection.
  function redrawCamera(){
    steadyPan=false;moving.clear();journeys.clear();power=0;leave();
    cancelAnimationFrame(raf);
    paint(performance.now());
  }
  function fit(){
    resetCamera(graph);
    // A new inspector may have just changed the available width.
    if(width!==canvas.clientWidth || height!==canvas.clientHeight)resize();
    if(!trace?.nodes.size){redrawCamera();return;}
    const orgs=[...trace.nodes].map(i=>rotate(graph.nodes[i]));
    const xs=orgs.map(n=>n.x),ys=orgs.map(n=>n.y);
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    const base=geometry().factor;
    const top=height<400?34:width<680?78:102,bottom=height<400?26:100;
    scale=Math.max(.5,Math.min(isWide()?7:2.5,Math.max(100,width-146)/(base*(x1-x0)),
      Math.max(85,height-top-bottom)/(base*(y1-y0))));
    const {cx,cy,factor}=geometry();
    tx=width/2-cx-(x0+x1)*factor/2;
    ty=(height+top-bottom)/2-cy+(y0+y1)*factor/2;
    redrawCamera();
  }
  // Move the locked projection and any in-flight motion in the same
  // coordinate system as the camera. Never refit a pin just because it moved.
  /** @param {number} dx @param {number} dy */
  function moveLock(dx,dy,f=1){
    if(!held || held.id!==selection)return;
    const size=Math.pow(f,.38);
    const move=(/** @type {{x:number,y:number,r:number}} */ p)=>{
      p.x=p.x*f+dx;p.y=p.y*f+dy;p.r*=size;
    };
    move(held);
    held.reach=Math.max(held.r+3,isWide()?10:15);
    if(pulled)for(const point of pulled.targets.values())move(point);
    for(const point of journeys.values())move(point);
    if(px>=0){
      px=px*f+dx;py=py*f+dy;
      lensX=lensX*f+dx;lensY=lensY*f+dy;
    }
  }
  function zoom(/** @type {number} */ ratio,x=width/2,y=height/2) {
    steadyPan=false;
    // A pending dwell belongs to the pre-zoom screen coordinates.
    if(dwell && !held)clearPreview();
    const next=Math.max(.5,Math.min(24,scale*ratio));
    const f=next/scale;
    const offset=width<720 && height>width?28:0;
    tx=tx*f+(x-width/2)*(1-f);ty=ty*f+(y-height/2+offset)*(1-f);
    scale=next;
    if(held && held.id===selection){
      moveLock(x*(1-f),y*(1-f),f);
      clearPreview();
    }else if(held && style.pull){
      pulled=null;
      // Keep the underlying projection under the anchor, even after release.
      const pos=rotate(graph.nodes[held.id]),{cx,cy,factor}=geometry();
      tx+=held.x-(cx+pos.x*factor);
      ty+=held.y-(cy-pos.y*factor);
    }
    schedule();
  }
  function center(/** @type {number} */ id) {
    if (!graph?.nodes[id])return;
    if(sphere()){
      // Turn even a far-side search result toward the viewer.
      const {x,y,z}=graph.nodes[id];
      yaw=-Math.atan2(x,z);pitch=Math.atan2(y,Math.hypot(x,z));
      tx=ty=0;
      if(isWide())scale=Math.max(2,scale);
      redrawCamera();return;
    }
    if(isWide())scale=Math.max(3,scale);
    const {cx,cy,factor}=geometry();
    const pos=rotate(graph.nodes[id]);
    tx+=width/2-cx-pos.x*factor;ty+=height/2-cy+pos.y*factor;
    redrawCamera();
  }
  // Orbit a selection about its existing screen position. Rotate the
  // pulled neighborhood at its locked scale, without fitting a new box.
  function orbit(/** @type {number} */ dx,/** @type {number} */ dy){
    const oldYaw=yaw,oldPitch=pitch;
    yaw+=dx*.009;pitch-=dy*.009;
    if(selection<0)return;
    const {factor}=geometry();
    const shift=(/** @type {number} */ id)=>{
      const n=graph.nodes[id],before=rotate(n,oldYaw,oldPitch),after=rotate(n);
      return {x:(after.x-before.x)*factor,y:(before.y-after.y)*factor};
    };
    const origin=shift(selection);
    tx-=origin.x;ty-=origin.y;
    if(!pulled)return;
    for(const [id,point] of pulled.targets){
      const delta=shift(id);
      point.x+=(delta.x-origin.x)*pulled.sx;
      point.y+=(delta.y-origin.y)*pulled.sy;
    }
  }
  /** @type {Map<number,{x:number,y:number,startX:number,startY:number,button:number}>} */
  const pointers=new Map();
  canvas.addEventListener('contextmenu',e=>{if(graph && spatial())e.preventDefault();});
  canvas.addEventListener('auxclick',e=>{if(graph && spatial())e.preventDefault();});
  let dragged=0;
  canvas.addEventListener('pointerdown',e=>{
    if(!graph || (e.button!==0 && !spatial()))return;
    if(e.button!==0)e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY,startX:e.offsetX,startY:e.offsetY,button:e.button});
    dragged=pointers.size>1?10:0;
  });
  canvas.addEventListener('pointermove',e=>{
    const x=e.offsetX,y=e.offsetY,prev=pointers.get(e.pointerId);
    if (!prev) {
      if(graph && e.pointerType!=='touch')aim(x,y);
      return;
    }
    const dx=x-prev.x,dy=y-prev.y;
    dragged+=Math.hypot(dx,dy);
    if(pointers.size===2) {
      const other=[...pointers.values()].find(p=>p!==prev);
      if(other)zoom(Math.hypot(x-other.x,y-other.y)/Math.max(1,Math.hypot(prev.x-other.x,prev.y-other.y)),
        (x+other.x)/2,(y+other.y)/2);
    } else if (dragged>4) {
      steadyPan=!style.moveNames;
      if(spatial() && prev.button===1)zoom(Math.exp(-dy*.009),prev.startX,prev.startY);
      else if(spatial() && prev.button===0 && !e.shiftKey && !style.pan)orbit(dx,dy);
      else {tx+=dx;ty+=dy;moveLock(dx,dy);}
    }
    prev.x=x;prev.y=y;
    if(dragged>4){
      if(held && held.id===selection){clearPreview();schedule();}
      else leave();
    }
  });
  canvas.addEventListener('pointerup',e=>{
    pointers.delete(e.pointerId);
    if(dragged>4){schedule();return;}
    if(e.button!==0 || !graph)return;
    // Clicks use displayed geometry immediately, independently of dwell.
    const best=displayedNode(e.offsetX,e.offsetY,e.pointerType==='touch');
    const strand=best<0?pickLink(e.offsetX,e.offsetY,e.pointerType==='touch'?10:5):null;
    if(strand){
      const neighbor=selection===strand.a?strand.b:strand.a;
      onSelect(selection,neighbor===other?-1:neighbor);
      return;
    }
    if(best>=0 && held?.id!==best){
      held=pending?.id===best?pending:anchor(best);
      px=py=-1;
    }
    onSelect(best,-1);
  });
  canvas.addEventListener('pointercancel',e=>{
    pointers.delete(e.pointerId);
    if(selection<0)leave();
    else {clearPreview();schedule();}
  });
  canvas.addEventListener('pointerleave',()=>{
    if(selection<0)leave();
    else {clearPreview();schedule();}
  });
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    if(edge && !e.ctrlKey && preview.scrollHeight>preview.clientHeight){
      preview.scrollTop+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?preview.clientHeight:1);
      return;
    }
    zoom(Math.exp(-e.deltaY*(e.deltaMode===1?.05:.0017)),e.offsetX,e.offsetY);
  },{passive:false});
  function hide(){
    leave();
    cancelAnimationFrame(raf);raf=0;
  }
  return {show,fit,zoom,center,seek,hide};
}
