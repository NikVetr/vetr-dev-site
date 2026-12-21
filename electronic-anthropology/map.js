/** @typedef {import('./core/network.js').Graph} Graph */
/** @typedef {Graph['nodes'][number]} Org */
/** @typedef {import('./core/network.js').Link} Link */
/** @typedef {{x:number,y:number,r:number,u:number,v:number,z:number,dx:number,dy:number,inside:boolean}} Point */
/** @typedef {{size:'people'|'degree'|'strength'|'katz'|'equal', color:string, labels:boolean, lens:boolean, colored:boolean, pull:boolean, pan:boolean, nodeLaw:string, edgeLaw:string, nodeScale:number,edgeScale:number}} Style */
export const sizeNames = {people:'Recorded people',degree:'Connections',strength:'Weighted links',katz:'Katz centrality',equal:'Equal circles'};
const shortNames = ['80,000 Hours','AI Impacts','ARC','Ambitious Impact','Animal Advocacy Careers',
  'Animal Alliance Asia','ACE','Anthropic','BERI','CFAR','CEA','Coefficient Giving','Effective Ventures',
  'Epoch AI','Evidence Action','FAR AI','FTX Future Fund','Faunalytics','Forecasting Research Inst.',
  'Forethought','Founders Pledge','FHI','GiveDirectly','GiveWell','GWWC','Good Ventures','Leverage Research',
  'Lightcone','Longview Philanthropy','METR','MIRI','OpenAI','Redwood Research','Rethink Charity',
  'Rethink Charity Canada','Rethink Priorities','The Life You Can Save','Wild Animal Initiative'];
export const labelFor = (/** @type {Org} */ n) => shortNames[n.id] || n.name;
export const format = (/** @type {number} */ n) => n.toLocaleString('en-US');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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

export function palette() {
  return dark() ? ['#75bbff','#eec261','#b194f8','#f58c54','#3dc6af','#92a8b9'] :
    ['#2878ba','#bb881e','#8656b1','#dc6931','#15927f','#8499a9'];
}
export function agePalette() {
  return dark()?['#72cfed','#61c9ab','#e3b965','#abb3bf']:['#195d9d','#168a78','#c68c26','#8d9ba9'];
}

/** @param {HTMLCanvasElement} canvas @param {HTMLElement} tip
 * @param {(id:number,neighbor:number)=>void} onSelect */
export function networkMap(canvas,tip,onSelect) {
  const context=canvas.getContext('2d');
  if (!context) throw new Error('A 2D canvas is required.');
  const ctx=context;
  let width=0, height=0, dpi=1, scale=1, tx=0, ty=0;
  /** @type {Graph} */
  let graph;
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
  /** @type {Set<number>} */
  let oldEdges=new Set();
  let selection=-1, other=-1, hover=-1, start=0, duration=0, raf=0;
  let px=-1,py=-1, lensX=-1,lensY=-1,power=0;
  let range=0,yaw=0,pitch=0,lastPaint=0;
  /** @type {Set<number>} */ const moving=new Set();
  /** @type {string[]} */ let labelColors=[];
  let paper='', ink='', wire='', personal='';
  /** @type {string[]} */
  let colors=[];
  function theme() {
    const css=getComputedStyle(canvas);
    [paper,ink,wire,personal]=['--bg','--text','--wire','--personal'].map(k=>css.getPropertyValue(k).trim());
    if (!graph) return;
    const groups=palette(), age=agePalette();
    colors=graph.nodes.map((node,i)=>{
      if (style.color==='plain') return groups[0];
      if (style.color==='age') return age[first[i]<=2015?0:first[i]<=2020?1:first[i]<=2026?2:3];
      return groups[dataGroups.indexOf(node.group)];
    });
    const shades=new Map([...new Set(colors)].map(c=>[c,textColor(c)]));
    labelColors=colors.map(c=>shades.get(c)??ink);
  }
  /** @type {string[]} */
  let dataGroups=[];
  function schedule() {
    if (graph && !raf) raf=requestAnimationFrame(paint);
  }
  function resize() {
    width=canvas.clientWidth; height=canvas.clientHeight;
    dpi=Math.min(2,devicePixelRatio || 1);
    canvas.width=Math.round(width*dpi); canvas.height=Math.round(height*dpi);
    ctx.setTransform(dpi,0,0,dpi,0,0);
    schedule();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  const isWide=()=>graph.nodes.length>38;
  const spatial=()=>graph.layout.endsWith('3');
  /** @param {Org} n */
  function rotate(n) {
    if(!spatial())return n;
    const x=n.x*Math.cos(yaw)+n.z*Math.sin(yaw),z=n.z*Math.cos(yaw)-n.x*Math.sin(yaw);
    return {x,y:n.y*Math.cos(pitch)-z*Math.sin(pitch),z:z*Math.cos(pitch)+n.y*Math.sin(pitch)};
  }
  function geometry() {
    const narrow=width<720 && height>width;
    const hPad=narrow?143:height<350?42:78;
    const wPad=width<600?42:135;
    const w=Math.max(110,width-wPad), h=Math.max(100,height-hPad);
    const original=graph.layout==='smacof' && !isWide();
    const factor=Math.min(w/(original?1.51:1.58),h/(original?1.43:1.58));
    return {factor:factor*scale,cx:width/2+tx-(original?.051*factor*scale:0),
      cy:height/2+ty+(original?.032*factor*scale:0)-(narrow?28:0),
      size:Math.min(1.2,Math.max(.54,Math.min(w,h)/620))*Math.pow(scale,.38)};
  }
  /** @param {Org} n */
  function radius(n) {
    if (!n.people) return 0;
    if (style.size==='equal') return style.nodeScale*(isWide()?2.4:8);
    const k=isWide()?{people:1.42,degree:.84,strength:.69,katz:2.3}:{people:1.44,degree:3.25,strength:1.82,katz:10.2};
    const area=transform(n[style.size],style.nodeLaw,style.size==='katz'||isWide()?1:10);
    return style.nodeScale*(area?k[style.size]*Math.sqrt(area):3.8);
  }
  /** @param {Graph} next @param {number[]} years @param {string[]} groups
   * @param {Style} settings @param {Link[]} personalPaths @param {number} selected
   * @param {number} neighbor @param {number} ms */
  function show(next,years,groups,settings,personalPaths,selected,neighbor,ms) {
    const reset=!graph || graph.nodes.length!==next.nodes.length || graph.layout!==next.layout;
    if (reset) {
      tx=ty=yaw=pitch=0; scale=1;moving.clear();
      points=next.nodes.map(()=>({x:0,y:0,r:0,u:0,v:0,z:0,dx:0,dy:0,inside:false}));
    }
    oldRadius=reset?next.nodes.map(()=>0):target;
    oldEdges=new Set(!reset && ms?graph.edges.map(e=>e.a*next.nodes.length+e.b):[]);
    graph=next;style=settings;paths=personalPaths;first=years;selection=selected;other=neighbor;dataGroups=groups;
    target=graph.nodes.map(radius);
    priority=graph.nodes.filter(n=>n.people).sort((a,b)=>(Number(a.id>=38)-Number(b.id>=38))||b.people-a.people).map(n=>n.id);
    start=performance.now();duration=reduced.matches?0:ms;
    theme(); schedule();
  }
  // This radial transform remains monotone. A node under the pointer stays put,
  // while neighbors spread out and settle smoothly at the rim.
  function magnify(/** @type {number} */ x, /** @type {number} */ y) {
    const d2=x*x+y*y;
    return d2>=range*range?0:2.48*power*(1-Math.sqrt(d2)/range)**2;
  }
  function bubble() {
    if(!power)return;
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
  /** @param {number} t */
  function project(t) {
    const {cx,cy,factor,size}=geometry();
    range=Math.min(228,width*.38,height*.46);
    let closest=Infinity;
    hover=-1;
    for (const n of graph.nodes) {
      const i=n.id, p=points[i];
      // Stagger arrivals inside a year only for display. Their order has no date meaning.
      const delay=oldRadius[i]===0 ? ((i*47)%97)/320 : 0;
      const growth=ease(clamp((t-delay)/(1-delay)));
      p.r=(oldRadius[i]+(target[i]-oldRadius[i])*growth)*size;
      if (!p.r) continue;
      const pos=rotate(n);
      p.x=p.u=cx+pos.x*factor;
      p.y=p.v=cy-pos.y*factor;
      p.z=pos.z;
      p.inside=false;
      if (power>.001) {
        const dx=p.x-lensX,dy=p.y-lensY;
        const amount=magnify(dx,dy);
        p.inside=amount>0;
        p.x+=dx*amount;
        p.y+=dy*amount;
        p.r*=1+amount*(isWide()?.94:.72);
      }
      if (px>=0 && n.people) {
        const distance=Math.hypot(p.x-px,p.y-py);
        if (distance<Math.max(p.r+3,isWide()?10:15) && distance<closest) {
          closest=distance;hover=i;
        }
      }
    }
  }
  function reserved() {
    const mobile=width<680 || height<400;
    return [[0,0,width<680?width:245,height<400?52:mobile?76:158],
      [0,height-(height<400?0:mobile?103:191),mobile?width:185,height],[width-65,height-155,width,height]];
  }
  // Pull offscreen neighbors onto the four sides, in approximate angular
  // order. Interpolate offsets so a departing pointer releases them smoothly.
  /** @param {number} now */
  function reel(now) {
    const step=reduced.matches?1:1-Math.exp(-Math.min(42,now-lastPaint)/90);
    lastPaint=now;
    /** @type {Map<number,number[]>} */
    const targets=new Map();
    if(hover>=0 && style.pull) {
      /** @type {Set<number>} */ const linked=new Set();
      for(const group of [graph.edges,paths])for(const {a,b} of group) {
        if(a===hover)linked.add(b);
        if(b===hover)linked.add(a);
      }
      /** @type {number[][]} */ const sides=[[],[],[],[]];
      const occupied=reserved();
      const reserve=(/** @type {number} */ x,/** @type {number} */ y,/** @type {number} */ r)=>
        occupied.push([x-r-6,y-r-6,x+r+6,y+r+6]);
      reserve(points[hover].x,points[hover].y,points[hover].r);
      for(const id of linked) {
        const p=points[id];
        if(!p.r)continue;
        if(p.x>=0 && p.x<=width && p.y>=0 && p.y<=height){
          reserve(p.x,p.y,p.r);continue;
        }
        const x=p.x/width-.5,y=p.y/height-.5;
        sides[Math.abs(x)>Math.abs(y)?(x<0?0:1):(y<0?2:3)].push(id);
      }
      sides.forEach((side,i)=>{
        const vertical=i<2;
        const center=vertical?height*.5:width*.5;
        const axis=vertical?width:height;
        const along=(/** @type {number} */ id)=>{
          const p=points[id];
          return ((vertical?p.y:p.x)-center)/Math.abs((vertical?p.x:p.y)-axis/2);
        };
        side.sort((a,b)=>along(a)-along(b));
        const pad=Math.min(88,center*.28);
        const start=width>=680?Math.min(center*.8,[178,pad,270,204][i]):pad;
        const end=width>=680?Math.min(center*.8,[212,170,pad,pad][i]):pad;
        side.forEach((id,j)=>{
          const p=points[id];
          const border=Math.min(axis*.2,Math.max(42,p.r+16));
          const fraction=.6*(j+.5)/side.length+.4*clamp(.5+along(id)*axis/(4*center));
          const place=start+fraction*(2*center-start-end);
          // Try nearby positions clear of controls and other neighbors. For a
          // dense hub keep the original ordering without a quadratic search.
          const cross=i%2?axis-border:border;
          let x=vertical?cross:place,y=vertical?place:cross;
          if(linked.size<90){
            const r=p.r;
            search:for(let lane=0;lane<4;lane++)for(const shift of [0,24,-24,48,-48,72,-72]) {
              const inset=lane*36*(i%2?-1:1);
              const a=x+(vertical?inset:shift),b=y+(vertical?shift:inset);
              if(a<r+5||b<r+5||a+r>width-5||b+r>height-5)continue;
              if(occupied.some(([l,t,h,v])=>a+r>l&&a-r<h&&b+r>t&&b-r<v))continue;
              x=a;y=b;break search;
            }
            reserve(x,y,r);
          }
          targets.set(id,[x-p.x,y-p.y]);
          moving.add(id);
        });
      });
    }
    let active=false;
    for(const id of moving) {
      const p=points[id], [x,y]=targets.get(id)??[0,0];
      p.dx+=(x-p.dx)*step;p.dy+=(y-p.dy)*step;
      if(Math.abs(x-p.dx)+Math.abs(y-p.dy)<.5){
        p.dx=x;p.dy=y;
        if(!targets.has(id))moving.delete(id);
      } else active=true;
      p.x+=p.dx;p.y+=p.dy;p.u+=p.dx;p.v+=p.dy;
    }
    return active;
  }
  // Sample the same lens along core links so they bend with the nodes.
  // The full cloud keeps straight, batched segments for interactive frame rates.
  /** @param {Point} p @param {Point} q */
  function segment(p,q,grow=1) {
    const trim=(1-grow)*.5;
    if(!power || isWide() || p.dx || q.dx || p.dy || q.dy){
      const dx=(q.x-p.x)*trim,dy=(q.y-p.y)*trim;
      ctx.moveTo(p.x+dx,p.y+dy);ctx.lineTo(q.x-dx,q.y-dy);
      return;
    }
    const dx=q.u-p.u,dy=q.v-p.v;
    const steps=Math.max(1,Math.min(140,Math.ceil(Math.hypot(dx,dy)*grow/12)));
    for(let j=0;j<=steps;j++){
      const x=p.u+dx*(trim+grow*j/steps)-lensX,y=p.v+dy*(trim+grow*j/steps)-lensY;
      const k=1+magnify(x,y);
      if(j)ctx.lineTo(lensX+x*k,lensY+y*k);
      else ctx.moveTo(lensX+x*k,lensY+y*k);
    }
  }
  /** @param {number} x @param {number} y */
  function pickLink(x,y,tolerance=5) {
    const warped=power && !isWide();
    // At the lens center, test the inverse image of the pointer against the
    // straight line. Touch input and the wide view use the visible segments.
    const radius=tolerance/(warped?1+2.48*power:1);
    let best=radius*radius;
    /** @type {Link | null} */
    let hit=null;
    for(const links of [paths,graph.edges]) for(const link of links) {
      const {a,b}=link;
      if(selection>=0 && a!==selection && b!==selection)continue;
      const p=points[a],q=points[b];
      if(!p.r || !q.r || !graph.nodes[a].people || !graph.nodes[b].people)continue;
      const u=warped?p.u:p.x,v=warped?p.v:p.y;
      const dx=(warped?q.u:q.x)-u,dy=(warped?q.v:q.y)-v;
      const k=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy));
      const d=(x-u-k*dx)**2+(y-v-k*dy)**2;
      if(d<best){hit=link;best=d;}
    }
    return hit;
  }
  /** @param {Link[]} links @param {number} t @param {number} focus @param {boolean} privateLayer
   * @param {Set<number>} neighbors */
  function drawLinks(links,t,focus,privateLayer,neighbors) {
    const wide=isWide();
    ctx.strokeStyle=privateLayer?personal:wire;
    if(privateLayer) ctx.setLineDash([4,4]);
    // Batch the many thin background links. Only the active neighborhood needs individual strokes.
    if (wide && focus<0) {
      ctx.beginPath();
      ctx.globalAlpha=(privateLayer?.35:dark()?.079:.051);
      ctx.lineWidth=style.edgeScale*(privateLayer?.85:.48)*Math.min(2,Math.sqrt(scale));
      let batch=0;
      for (const {a,b,weight} of links) {
        if(weight!==1 || b<38)continue;
        const p=points[a], q=points[b];
        if(!p.r || !q.r)continue;
        ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
        if (++batch===240) {ctx.stroke();ctx.beginPath();batch=0;}
      }
      ctx.stroke();
    }
    for(const {a,b,weight} of links) {
      const incident=focus===a||focus===b;
      if (wide && !incident && (focus>=0 || (b>=38 && weight===1))) continue;
      const p=points[a],q=points[b];
      if (!p.r || !q.r) continue;
      if (incident) neighbors.add(focus===a?b:a);
      const grow=(t===1 || oldEdges.has(a*graph.nodes.length+b))?1:ease(clamp((t-.13)/.87));
      if (incident && !privateLayer) ctx.strokeStyle=colors[focus];
      else ctx.strokeStyle=privateLayer?personal:wire;
      ctx.globalAlpha=grow*(incident?(wide?.58:.86):focus>=0?.048:wide&&b>=38?(privateLayer?.38:.09):privateLayer?.7:wide?.25:Math.min(.62,.22+.043*weight));
      ctx.lineWidth=style.edgeScale*transform(weight,style.edgeLaw)*(privateLayer?1.25:incident?(wide?.95:1.46):wide?.55:1.05);
      ctx.beginPath();segment(p,q,grow);ctx.stroke();
    }
    ctx.setLineDash([]);ctx.globalAlpha=1;
  }
  /** @param {number} i @param {boolean} primary @param {boolean} active @param {boolean} dim */
  function dot(i,primary,active,dim) {
    const {x,y,r}=points[i];
    if (!r || x+r<0 || y+r<0 || x-r>width || y-r>height) return;
    const color=colors[i];
    ctx.globalAlpha=(dim?.24:1)*(spatial()&&!active?clamp(.86+.26*points[i].z):1);
    if (active) {
      ctx.beginPath();ctx.arc(x,y,r+5,0,Math.PI*2);
      ctx.lineWidth=1.8;ctx.strokeStyle=color;ctx.stroke();
    }
    const hollow=(style.size==='degree'||style.size==='strength') && !graph.nodes[i].degree;
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=hollow?paper:color;
    if (!primary && !active) ctx.globalAlpha*=.75;
    ctx.fill();
    if (primary || active || r>=4) {
      ctx.strokeStyle=hollow?color:paper;ctx.lineWidth=r<5?1:1.85;ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  /** @param {number} focus @param {Set<number>} neighbors */
  function drawNames(focus,neighbors) {
    const wide=isWide(), mobile=width<680 || height<400;
    const font=mobile?11:wide?12:13;
    ctx.font='550 '+font+'px system-ui, sans-serif';
    ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=4;ctx.strokeStyle=paper;ctx.fillStyle=ink;
    const boxes=reserved();
    if(!tip.hidden)boxes.push([tip.offsetLeft,tip.offsetTop,tip.offsetLeft+tip.offsetWidth,tip.offsetTop+tip.offsetHeight]);
    for (const i of priority) {
      const {x,y,r}=points[i];
      if ((i<38 || i===focus) && r>0) boxes.push([x-r-2,y-r-2,x+r+2,y+r+2]);
    }
    const lens=power?priority.filter(i=>points[i].inside):[];
    if(wide) lens.sort((a,b)=>{
      const p=points[a],q=points[b];
      return (p.x-lensX)**2+(p.y-lensY)**2-(q.x-lensX)**2-(q.y-lensY)**2;
    });
    const order=new Set([...(focus>=0?[focus]:[]),...lens,...moving,...(focus<0?priority:neighbors)]);
    let painted=0;
    for (const i of order) {
      const local=points[i].inside || moving.has(i);
      if ((!style.labels && i!==focus && !local) || (i===hover && !tip.hidden))continue;
      if (painted>=(mobile?18:wide?32:38)) break;
      const {x,y,r}=points[i];
      if (!r || x<0 || y<0 || x>width || y>height)continue;
      const name=i===0 && focus<0 && !local ? '80k' : labelFor(graph.nodes[i]);
      ctx.fillStyle=style.colored?labelColors[i]:ink;
      const w=ctx.measureText(name).width;
      const offset=r+6;
      const right=[x+offset,y],left=[x-offset-w,y];
      const sides=x>=width/2?[right,left]:[left,right];
      const vertical=[[x-w/2,y-offset-font*.5],[x-w/2,y+offset+font*.5]];
      const candidates=[...sides,...vertical];
      if(local){
        for(const d of [16,-16,32,-32,48,-48,64,-64,80,-80]){
          for(const [l] of sides)candidates.push([l,y+d]);
          if(Math.abs(d)>r+8)candidates.push([x-w/2,y+d]);
        }
      }
      for (const [l,m] of candidates) {
        const a=l-3,b=m-font*.65,c=l+w+3,d=m+font*.65;
        if (a<3||c>width-3||b<2||d>height-2||boxes.some(([x1,y1,x2,y2])=>a<x2&&c>x1&&b<y2&&d>y1))continue;
        if(local && Math.abs(m-y)>r+10) {
          ctx.save();ctx.strokeStyle=colors[i];ctx.lineWidth=.8;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(Math.min(l+w,Math.max(l,x)),m);ctx.stroke();ctx.restore();
        }
        boxes.push([a,b,c,d]);ctx.strokeText(name,l,m);ctx.fillText(name,l,m);painted++;break;
      }
    }
  }
  /** @param {number} now */
  function paint(now) {
    raf=0;
    const t=duration?clamp((now-start)/duration):1;
    const desired=px>=0 && style.lens ? 1:0;
    power+=(desired-power)*.33;
    if(Math.abs(power-desired)<.005) power=desired;
    if(px>=0) {lensX=px;lensY=py;}
    project(t);
    const reeling=reel(now);
    const focus=hover>=0?hover:selection;
    const edge=hover<0 && px>=0?pickLink(px,py):null;
    const pair=edge??(other>=0 && hover<0?{a:selection,b:other}:null);
    ctx.clearRect(0,0,width,height);
    bubble();
    const neighbors=new Set();
    drawLinks(graph.edges,t,focus,false,neighbors);
    if (paths.length)drawLinks(paths,t,focus,true,neighbors);
    if(pair) {
      const {a,b}=pair;
      const personalPath=paths.some(e=>e.a===a&&e.b===b || e.a===b&&e.b===a);
      ctx.strokeStyle=personalPath?personal:ink;
      if(personalPath)ctx.setLineDash([6,4]);
      ctx.lineWidth=Math.max(1.5,3.5*style.edgeScale);ctx.beginPath();segment(points[a],points[b]);ctx.stroke();ctx.setLineDash([]);
    }
    // One fill for the thousands of small, identically colored context dots.
    const batch=isWide() && style.color!=='age' && style.size!=='degree' && style.size!=='strength';
    if(batch) {
      ctx.fillStyle=colors[38];ctx.globalAlpha=focus<0?.72:.25;ctx.beginPath();
      for (let i=38;i<points.length;i++) {
        const {x,y,r}=points[i];
        if(r>0 && r<4 && i!==focus && !neighbors.has(i)) {
          ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,Math.PI*2);
        }
      }
      ctx.fill();ctx.globalAlpha=1;
    }
    const depth=spatial()?priority.slice().sort((a,b)=>points[a].z-points[b].z):null;
    for (let j=0;j<(depth?.length??points.length);j++) {
      const i=depth?depth[j]:points.length-j-1;
      if(batch && i>=38 && points[i].r<4 && !neighbors.has(i)) continue;
      if(i!==focus)dot(i,i<38,false,focus>=0&&!neighbors.has(i)&&!points[i].inside);
    }
    // A short expanding outline calls attention to newly documented core families.
    if (t<1 && !isWide()) {
      for (const id of priority) {
        const {x,y,r}=points[id];
        if (oldRadius[id] || !r) continue;
        ctx.beginPath();ctx.arc(x,y,r+t*17,0,Math.PI*2);
        ctx.strokeStyle=colors[id];ctx.globalAlpha=(1-t)*.7;ctx.lineWidth=1.7;ctx.stroke();
      }
      ctx.globalAlpha=1;
    }
    if (focus>=0)dot(focus,focus<38,true,false);
    if(pair)for(const id of [pair.a,pair.b])dot(id,id<38,true,false);
    tip.hidden=hover<0 && !edge;
    canvas.style.cursor=tip.hidden?'grab':'pointer';
    if(!tip.hidden) {
      const title=document.createElement('strong'),details=document.createElement('small');
      if(edge) {
        const {a,b}=edge;
        title.textContent=labelFor(graph.nodes[a])+' ↔ '+labelFor(graph.nodes[b]);
        const shared=graph.edges.find(e=>e.a===a&&e.b===b)?.weight??0;
        const count=paths.find(e=>e.a===a&&e.b===b)?.weight??0;
        details.textContent=shared+(shared===1?' shared person':' shared people')+
          (count?' · '+count+(count===1?' personal path':' personal paths'):'');
      } else {
        const node=graph.nodes[hover];
        title.textContent=node.name;
        details.textContent=format(node.people)+' recorded · '+format(node.degree)+' links · Katz '+node.katz.toFixed(2);
      }
      tip.replaceChildren(title,details);
      const p=edge?{x:px,y:py,r:10}:points[hover];
      tip.style.left=Math.max(4,Math.min(width-tip.offsetWidth-4,p.x-tip.offsetWidth/2))+'px';
      const y=p.y-p.r-tip.offsetHeight-12;
      tip.style.top=Math.min(height-tip.offsetHeight-3,y>0?y:p.y+p.r+12)+'px';
    }
    drawNames(focus,neighbors);
    if (t<1 || desired!==power || reeling) schedule();
  }
  function leave(){ px=py=-1;schedule(); }
  function fit(){scale=1;tx=ty=yaw=pitch=0;leave();}
  function zoom(/** @type {number} */ ratio,x=width/2,y=height/2) {
    const next=Math.max(.5,Math.min(24,scale*ratio));
    const f=next/scale;
    tx=tx*f+(x-width/2)*(1-f);ty=ty*f+(y-height/2)*(1-f);
    scale=next;schedule();
  }
  function center(/** @type {number} */ id) {
    if (!graph?.nodes[id])return;
    if(isWide())scale=Math.max(3,scale);
    const {cx,cy,factor}=geometry();
    const pos=rotate(graph.nodes[id]);
    tx+=width/2-cx-pos.x*factor;ty+=height/2-cy+pos.y*factor;
    leave();
  }
  /** @type {Map<number,{x:number,y:number}>} */
  const pointers=new Map();
  let dragged=0;
  canvas.addEventListener('pointerdown',e=>{
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
    dragged=pointers.size>1?10:0;
  });
  canvas.addEventListener('pointermove',e=>{
    const x=e.offsetX,y=e.offsetY,prev=pointers.get(e.pointerId);
    if (!prev) {
      if(e.pointerType!=='touch'){px=x;py=y;schedule();}
      return;
    }
    const dx=x-prev.x,dy=y-prev.y;
    dragged+=Math.hypot(dx,dy);
    if(pointers.size===2) {
      const other=[...pointers.values()].find(p=>p!==prev);
      if(other)zoom(Math.hypot(x-other.x,y-other.y)/Math.max(1,Math.hypot(prev.x-other.x,prev.y-other.y)),
        (x+other.x)/2,(y+other.y)/2);
    } else if (dragged>4) {
      if(spatial() && !e.shiftKey && !style.pan){yaw+=dx*.009;pitch-=dy*.009;}
      else { tx+=dx;ty+=dy; }
    }
    prev.x=x;prev.y=y;leave();
  });
  canvas.addEventListener('pointerup',e=>{
    pointers.delete(e.pointerId);
    if (dragged>4 || !graph) return;
    let best=-1,closest=Infinity;
    points.forEach(({x,y,r},i)=>{
      const d=Math.hypot(x-e.offsetX,y-e.offsetY);
      if (r && graph.nodes[i].people && d<closest && d<=Math.max(e.pointerType==='touch'?18:12,r+4)) {
        best=i;closest=d;
      }
    });
    const edge=best<0?pickLink(e.offsetX,e.offsetY,e.pointerType==='touch'?10:5):null;
    leave();
    if(edge && selection===edge.b)onSelect(edge.b,edge.a);
    else onSelect(edge?.a??best,edge?.b??-1);
  });
  canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);leave();});
  canvas.addEventListener('pointerleave',leave);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault(); zoom(Math.exp(-e.deltaY*(e.deltaMode===1?.05:.0017)),e.offsetX,e.offsetY);
  },{passive:false});
  return {show,fit,zoom,center};
}
