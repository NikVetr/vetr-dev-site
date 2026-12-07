// Recorded runs of the ordinary crossword optimizer, not an erase/refill effect: the saved
// heart, then the target morphs to a diamond, a spade, a club and back to the heart, and
// each time the crossword is refined from its current grid toward the new shape
// (crossword/examples/build-suits.mjs). The faint target warps through an outline per display
// frame while it moves, framed continuously. Cell proportions and the offset shadow follow the
// original R drawing. Letter ink is centered geometrically so font ascent/descender
// metrics cannot shift it.
import {readFileSync} from 'node:fs';
import {loadFaces} from '../../../message-collage/core/fonts.js';
import {WIDE,art,num,simplifyPath} from '../svg.mjs';
import {MASK_SIZE,fieldContours,fieldMask,morphField} from '../../../crossword/examples/suits.mjs';
import {packGrid} from '../../../crossword/examples/build-suits.mjs';

const {width:W,height:H}=WIDE;
const BOX=192,LEFT=(W-BOX)/2,TOP=6;
/** Seconds of each transition: the settled grid, the target's morph, then the refinement. */
const HOLD=.7,MORPH=1.5,CATCH=3.3,SEGMENT=HOLD+MORPH+CATCH;
/** At most this many displayed states per refinement, sampled among the grids it changed. */
const SAMPLES=5;
const LOSS={x:196,y:172,w:58,h:26};

/** @typedef {import('../../../crossword/examples/build-suits.mjs').Segment} Segment */
/** @typedef {import('../../../crossword/examples/suits.mjs').Suit} Suit */
/** @typedef {{iteration:number,score:number,grid:string[]}} State */

/** Every iteration of a refinement with its grid, rejected ones keeping the previous grid. @param {Segment} segment @returns {State[]} */
export function replay(segment){
 /** @type {string[]|undefined} */let grid;
 return segment.frames.map((f,i)=>{
  if(f.iteration!==i)throw new Error('crossword: recorded iterations are not consecutive');
  if(f.accepted!==false){if(!f.grid)throw new Error('crossword: accepted state without its grid');grid=f.grid;}
  else if(f.grid)throw new Error('crossword: rejected state should not record a grid');
  return {iteration:f.iteration,score:f.score,grid:/** @type {string[]} */(grid)};
 });
}

/** Actual chain states at evenly spaced display times: the grid current at each, kept from the
 * iteration that produced it. The last change is always included.
 * @param {State[]} states @param {number} [count]
 */
export function sampleChanges(states,count=SAMPLES){
 const n=states.length-1,changes=states.filter((s,i)=>i&&s.grid.join('\n')!==states[i-1].grid.join('\n'));
 const picked=Array.from({length:count},(_,s)=>changes.filter(c=>c.iteration<=n*((s+1)/count)**2).at(-1));
 return [...new Set(picked)].filter(s=>s!==undefined);
}

/** Display time of a refinement iteration: early iterations, where most changes happen, get more time. @param {number} i @param {number} n */
const catchTime=(i,n)=>HOLD+MORPH+CATCH*Math.sqrt(i/n);
/** How far the target is through a morph `u` of the way through its time: smoothstep, so the warp starts and lands gently. @param {number} u */
const smooth=u=>u*u*(3-2*u);
/** Seconds into a morph at which the target is `t` of the way there (smoothstep's inverse). @param {number} t */
const morphTime=t=>MORPH*(.5-Math.sin(Math.asin(1-2*t)/3));
/** The morph is drawn at up to FPS outlines a second, a new one once the outline has moved STEP canvas units somewhere. */
const FPS=60,STEP=.5;
/** Points on each half of a target outline, from the top to the bottom of the symmetry axis. */
const HALF=36;
/** Outline coordinates are rounded to this many canvas units. */
const PRECISION=.5;
/** Signed area (twice) of a ring. @param {number[][]} ring */
const area=ring=>ring.reduce((sum,[x,y],i)=>{const [x2,y2]=ring[(i+1)%ring.length];return sum+x*y2-x2*y;},0);
/**
 * A target's outline sampled the same way at every morph step, so consecutive outlines change
 * smoothly instead of flickering: the zero contour's main ring (sub-pixel specks dropped), its
 * right half resampled from the top to the bottom crossing of the symmetry axis by arc length
 * plus turning (so corners and the cleft keep points), mirrored. Also its exact extent. Mask
 * pixel units.
 * @param {import('../../../crossword/examples/suits.mjs').Field} field
 */
function sampledOutline(field){
 const ring=fieldContours(field,4).reduce((a,b)=>Math.abs(area(b))>Math.abs(area(a))?b:a),axis=MASK_SIZE/2,n=ring.length;
 /** @type {{i:number,y:number}[]} */const crossings=[];
 ring.forEach((p,i)=>{const q=ring[(i+1)%n];if((p[0]<axis)!==(q[0]<axis))crossings.push({i,y:p[1]+(axis-p[0])/(q[0]-p[0])*(q[1]-p[1])});});
 if(crossings.length!==2)throw new Error('crossword: a target outline should cross its symmetry axis twice');
 const [top,bottom]=crossings.sort((a,b)=>a.y-b.y),half=[[axis,top.y]];
 for(let i=(top.i+1)%n;;i=(i+1)%n){half.push(ring[i]);if(i===bottom.i)break;}
 half.push([axis,bottom.y]);
 if(half[1][0]<axis)half.forEach(p=>{p[0]=2*axis-p[0];});
 const heading=(/** @type {number} */i)=>Math.atan2(half[i+1][1]-half[i][1],half[i+1][0]-half[i][0]);
 const turn=(/** @type {number} */i)=>i<1||i>half.length-2?0:Math.abs(((heading(i)-heading(i-1)+3*Math.PI)%(2*Math.PI))-Math.PI);
 const at=[0];for(let i=1;i<half.length;i++)at.push(at[i-1]+Math.hypot(half[i][0]-half[i-1][0],half[i][1]-half[i-1][1])+8*(turn(i-1)+turn(i))/2);
 const right=Array.from({length:HALF+1},(_,k)=>{
  const s=k*at[at.length-1]/HALF;let j=0;while(j<half.length-2&&at[j+1]<s)j++;
  const u=Math.min(1,(s-at[j])/(at[j+1]-at[j]||1));return [half[j][0]+u*(half[j+1][0]-half[j][0]),half[j][1]+u*(half[j+1][1]-half[j][1])];
 });
 const ys=half.map(p=>p[1]),maxX=Math.max(...half.map(p=>p[0]));
 return {points:[...right,...right.slice(1,-1).reverse().map(([x,y])=>[2*axis-x,y])],box:[2*axis-maxX,Math.min(...ys),maxX,Math.max(...ys)]};
}
/** The extent of a target mask's pixels, as the picture term trims it. @param {string[]} mask */
function maskBox(mask){
 const rows=mask.flatMap((row,r)=>row.includes('#')?[r]:[]),cols=[...mask[0]].flatMap((_,c)=>mask.some(row=>row[c]==='#')?[c]:[]);
 return [cols[0],rows[0],cols[cols.length-1]+1,rows[rows.length-1]+1];
}
/** @type {Map<string,number[]>} */const maskOffsets=new Map();
/** How far each suit's mask extent lies from its outline's exact extent. @param {Suit} suit */
function maskOffset(suit){
 let offset=maskOffsets.get(suit);
 if(!offset){const field=morphField(suit,suit,0),mb=maskBox(fieldMask(field));offset=sampledOutline(field).box.map((v,i)=>mb[i]-v);maskOffsets.set(suit,offset);}
 return offset;
}
/**
 * The target `t` of the way from one suit to the next, in canvas units, normalised like the
 * picture-comparison term: its mask trimmed and centred in a square. During a morph the trimmed
 * extent follows the outline's exact extent, offset to meet the masks' extents at both suits, so
 * the framing moves continuously.
 * @param {Suit} from @param {Suit} to @param {number} t
 */
function targetOutline(from,to,t){
 const {points,box}=sampledOutline(morphField(from,to,t)),a=maskOffset(from),b=maskOffset(to);
 const [x0,y0,x1,y1]=box.map((v,i)=>v+(1-t)*a[i]+t*b[i]),w=x1-x0,h=y1-y0,side=Math.max(w,h),unit=BOX/side;
 return points.map(([c,r])=>[LEFT+(c-x0+(side-w)/2)*unit,TOP+(r-y0+(side-h)/2)*unit]);
}
/** How far an outline has moved: the farthest any point of one lies from the other (a symmetric Hausdorff distance between their vertices and edges). @param {number[][]} a @param {number[][]} b */
function moved(a,b){
 const away=(/** @type {number[][]} */from,/** @type {number[][]} */to)=>Math.max(...from.map(([x,y])=>Math.min(...to.map(([ax,ay],i)=>{
  const [bx,by]=to[(i+1)%to.length],dx=bx-ax,dy=by-ay,u=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(x-ax-u*dx,y-ay-u*dy);
 }))));
 return Math.max(away(a,b),away(b,a));
}
/** Path data of an outline to the nearest PRECISION canvas units, in relative steps. @param {number[][]} points */
function outlinePath(points){
 const q=points.map(p=>p.map(v=>Math.round(v/PRECISION))).filter((p,i,all)=>!i||p[0]!==all[i-1][0]||p[1]!==all[i-1][1]);
 const step=(/** @type {number} */v)=>`${v<0?'-':' '}${num(Math.abs(v)*PRECISION,2).replace(/^0\./,'.')}`;
 return `M${q[0].map(v=>num(v*PRECISION,2)).join(' ')}l${q.slice(1).map(([x,y],i)=>step(x-q[i][0])+step(y-q[i][1])).join('').trim()}z`;
}

const name=(/** @type {string} */s)=>s[0].toUpperCase()+s.slice(1);

/** Reads the saved example and suit history and checks that they chain without gaps. */
export function readHistory(){
 const read=(/** @type {string} */f)=>readFileSync(new URL(`../../../crossword/examples/${f}`,import.meta.url),'utf8');
 const {request,result}=JSON.parse(read('heart-example.json'));
 const saved=JSON.parse(read('suits-history.json'));
 if(request.entriesText!==read('weather.txt')||request.target.mask.join('\n')!==read('heart-notched.txt').trim())throw new Error('crossword: regenerate saved example');
 /** @type {Segment[]} */const segments=saved.segments;
 const opening=result.crosswords[0].refined;
 if(saved.source!=='heart-example.json'||segments[0]?.from!=='heart'||segments.at(-1)?.to!=='heart')throw new Error('crossword: suit history must start and end at the saved heart');
 /** @type {State[][]} */const states=segments.map(replay);
 segments.forEach((s,k)=>{
  const before=k?segments[k-1].result:opening,first=states[k][0],last=states[k].at(-1);
  if(k&&s.from!==segments[k-1].to)throw new Error('crossword: suit transitions do not chain');
  if(first.grid.join('\n')!==packGrid(before.grid).join('\n'))throw new Error('crossword: a refinement does not start from the previous grid');
  if(s.morph.length!==saved.morphSteps||s.morph.at(-1)?.score!==first.score||states[k].length!==s.nIter+1)throw new Error('crossword: morph and refinement scores do not meet');
  if(!last||last.grid.join('\n')!==packGrid(s.result.grid).join('\n')||last.score!==s.result.score)throw new Error('crossword: a refinement does not end at its saved result');
 });
 return {opening,segments,states};
}

/** Locate complete across and down answers by their first cell center. @param {string[]} grid */
export function wordPlacements(grid){
 const rows=grid.length,cols=grid[0].length,pitch=BOX/Math.max(rows,cols);
 const ox=LEFT+(BOX-cols*pitch)/2,oy=TOP+(BOX-rows*pitch)/2;
 const at=(r,c)=>grid[r]?.[c] && grid[r][c]!=='.' ? grid[r][c] : '';
 const words=new Map();
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  if(!at(r,c))continue;
  for(const [dx,dy] of [[1,0],[0,1]]){
   if(at(r-dy,c-dx)||!at(r+dy,c+dx))continue;
   let word='';
   for(let i=0;at(r+i*dy,c+i*dx);i++)word+=at(r+i*dy,c+i*dx);
   if(words.has(word))throw new Error('Duplicate answer in preview: '+word);
   words.set(word,{x:ox+(c+.5)*pitch,y:oy+(r+.5)*pitch,pitch,angle:dy*90});
  }
 }
 return words;
}

export async function build(){
 const {opening,segments,states}=readHistory();
 const historyEnd=segments.length*SEGMENT, PERIOD=historyEnd+1.2;
 // One timeline of what is shown: target outline, grid, caption, and the penalty trace.
 /** @type {{start:number,points:number[][]}[]} */const targets=[{start:0,points:targetOutline('heart','heart',0)}];
 /** @type {{start:number,grid:string[],score:number}[]} */const grids=[{start:0,grid:packGrid(opening.grid),score:opening.score}];
 /** @type {{start:number,label:string,score:number}[]} */const captions=[{start:0,label:'Saved heart',score:opening.score}];
 /** @type {number[][]} */const trace=[[0,opening.score]];
 segments.forEach((s,k)=>{
  const t0=k*SEGMENT,n=states[k].length-1;
  trace.push([t0+HOLD,trace[trace.length-1][1]]);
  const frames=Math.round(MORPH*FPS);
  for(let f=1;f<=frames;f++){
   const points=targetOutline(s.from,s.to,smooth(f/frames)),last=targets[targets.length-1].points;
   if(f===frames||moved(last,points)>=STEP)targets.push({start:t0+HOLD+f/frames*MORPH,points});
  }
  s.morph.forEach(m=>{
   const at=t0+HOLD+morphTime(m.t);
   captions.push({start:at,label:`${name(s.from)} → ${s.to}`,score:m.score});
   trace.push([at,m.score]);
  });
  states[k].slice(1).forEach(st=>trace.push([t0+catchTime(st.iteration,n),st.score]));
  for(const st of sampleChanges(states[k])){
   const at=t0+catchTime(st.iteration,n);
   grids.push({start:at,grid:st.grid,score:st.score});
   captions.push({start:at,label:`${name(s.to)} · MCMC ${st.iteration}/${s.nIter}`,score:st.score});
  }
 });
 if(trace.some(p=>!(p[1]>0)))throw new Error('crossword: the log-scaled penalty needs positive scores');
 const face=(await loadFaces(['Inter'],['bold'])).get('Inter|bold');
 if(!face)throw new Error('crossword: bundled bold font unavailable');
 const chars=[...new Set(grids.flatMap(g=>[...g.grid.join('')]).filter(ch=>ch!=='.'))];
 const glyphs=new Map(chars.map(ch=>{
  const glyph=/** @type {any} */(face.font.glyphForCodePoint(/** @type {number} */(ch.codePointAt(0))));
  const b=glyph.bbox;
  return [ch,{id:`crossword-letter-${ch.codePointAt(0)}`,path:glyph.path.toSVG(),cx:(b.minX+b.maxX)/2,cy:(b.minY+b.maxY)/2}];
 }));
 const scale=.49/face.capAscent;
 // Browsers paint a path's markers as one drawing; a positioned <use> per cell is costly to repaint.
 const defs=[...glyphs.values()].map(g=>`<marker id="${g.id}" markerUnits="userSpaceOnUse" markerWidth="1.1" markerHeight="1.1" overflow="visible"><rect class="shadow" x=".14" y=".14" width=".9" height=".9" fill="var(--art-ink)" fill-opacity=".68"/><rect class="cells" x=".05" y=".05" width=".9" height=".9" fill="var(--surface)" stroke="var(--art-ink)" stroke-width=".04"/><path class="letters" fill="var(--crossword-letter, var(--art-ink))" d="${g.path}" transform="translate(${num(.5-scale*g.cx,7)} ${num(.5+scale*g.cy,7)}) scale(${num(scale,10)} ${num(-scale,10)})"/></marker>`).join('');

 const minScore=Math.min(...trace.map(p=>p[1])),maxScore=Math.max(...trace.map(p=>p[1]));
 const at=(/** @type {number[]} */[t,score])=>[LOSS.x+t/historyEnd*LOSS.w,LOSS.y+LOSS.h-(Math.log(score/minScore))/Math.log(maxScore/minScore)*LOSS.h];
 // Rejected iterations leave the penalty flat; dropping the inner points of a flat run draws the same line.
 const kept=trace.filter((pt,i)=>i===0||i===trace.length-1||!(pt[1]===trace[i-1][1]&&pt[1]===trace[i+1][1]));
 const tracePath=kept.map((p,i)=>`${i?'L':'M'}${at(p).map(v=>num(v,2)).join(' ')}`).join('');
 // A small suit above the trace where each target is reached.
 const suitIcon=(/** @type {string} */suit,/** @type {number} */x)=>{
  const field=morphField(/** @type {any} */(suit),/** @type {any} */(suit),0);
  return simplifyPath(fieldContours(field,1).map(ring=>`M${ring.map(p=>p.join(' ')).join('L')}Z`).join(''),(c,r)=>[x+(c-32)*.1,LOSS.y-3.9+(r-31)*.1],.12);
 };
 const reached=segments.map((s,k)=>{const time=k*SEGMENT+HOLD+MORPH;return {suit:s.to,time,x:at([time,1])[0]}});
 const p=(/** @type {number} */t)=>num(t/PERIOD*100,4);
 // The target outlines and captions are strips of items placed SHIFT apart, far outside
 // the canvas; one stepped translation brings the current item into view. Browsers move the
 // strip without repainting it, and the loop runs a handful of animations, not one per item.
 const SHIFT=1000;
 /** @param {string} kind @param {{start:number}[]} items @param {(item:any)=>string} markup */
 const strip=(kind,items,markup)=>({
  body:`<g class="${kind}">${items.map((item,i)=>`<g${i?` transform="translate(${i*SHIFT} 0)"`:''}>${markup(item)}</g>`).join('')}</g>`,
  loop:`& .${kind} { animation: crossword-${kind} ${num(PERIOD,3)}s step-end infinite; }\n@keyframes crossword-${kind} { ${items.map((item,i)=>`${p(item.start)}% { transform:translate(${-i*SHIFT}px,0); }`).join(' ')} }`,
 });
 // A repaint per frame would cost this page more than the whole card, so the morph is a strip
 // too. Its items carry no scale: a scaled item makes the browser re-layerize the page per step.
 const targetLayer=strip('targets',targets,t=>`<path d="${outlinePath(t.points)}"/>`);
 // Keep one group per answer throughout the flight. Its letters counter-rotate
 // about their cell centers, so an across-to-down turn stays legible.
 const placements=grids.map(g=>wordPlacements(g.grid));
 const gridMarkup=[], wordLoops=[];
 for(const [word, openingPose] of placements[0]){
  const id='crossword-word-'+word.toLowerCase();
  const transform=({x,y,pitch,angle})=>`translate(${num(x,4)}px,${num(y,4)}px) scale(${num(pitch,6)}) rotate(${angle}deg)`;
  const stops=[{time:0,pose:openingPose}];
  let lastTime=0, lastPose=openingPose;
  for(let i=1;i<=grids.length;i++){
   const time=i===grids.length?PERIOD:grids[i].start;
   const pose=placements[i%grids.length].get(word);
   if(!pose)throw new Error('Missing crossword answer: '+word);
   if(transform(pose)!==transform(lastPose)){
    const depart=Math.max(lastTime,time-.78);
    if(depart>stops.at(-1).time)stops.push({time:depart,pose:lastPose});
    stops.push({time,pose});
   }
   lastPose=pose;lastTime=time;
  }
  const keys=fn=>stops.map(({time,pose})=>`${p(time)}% { transform:${fn(pose)}; }`).join(' ');
  const upright=pose=>`rotate(${-pose.angle}deg)`;
  wordLoops.push(`& .${id} { animation:${id} ${PERIOD}s ease-in-out infinite; }
& .${id} .tile { animation:${id}-ink ${PERIOD}s ease-in-out infinite; }
@keyframes ${id} { ${keys(transform)} }
@keyframes ${id}-ink { ${keys(upright)} }`);
  const tiles=[...word].map((ch,i)=>`<g transform="translate(${i} 0)"><path class="tile" style="transform:${upright(openingPose)}" marker-start="url(#${glyphs.get(ch).id})" d="M-.5 -.5h0"/></g>`).join('');
  gridMarkup.push(`<g class="${id}" style="transform:${transform(openingPose)}">${tiles}</g>`);
 }
 const gridLayer={body:`<g class="grids">${gridMarkup.join('')}</g>`,loop:wordLoops.join('\n')};
 captions.push({...captions[0],start:PERIOD-.08});
 const captionLayer=strip('captions',captions,c=>`<text class="step" x="7" y="212">${c.label}</text><text class="score" x="${LOSS.x+LOSS.w}" y="${LOSS.y+LOSS.h+9}">${Math.round(c.score).toLocaleString('en-US')}</text>`);
 // The cursor follows the trace at its vertices' times, moving linearly between them, and a
 // curtain uncovers the trace up to it. Neither may sit in a transformed group: there the
 // browser repaints the page each frame instead of moving them on the compositor.
 const cursorKeys=kept.map(pt=>{const [x,y]=at(pt);return `${p(pt[0])}% { transform:translate(${num(x,2)}px,${num(y,2)}px); }`}).join(' ');
 const [cx,cy]=at(trace[0]);
 const suits=reached.map((m,i)=>`<path class="suit suit-${i}" d="${suitIcon(m.suit,m.x)}"/>`).join('');
 const suitLoop=reached.map((m,i)=>`& .suit-${i} { animation: crossword-suit-${i} ${num(PERIOD,3)}s step-end infinite; }\n@keyframes crossword-suit-${i} { 0% { opacity:0; } ${p(m.time)}% { opacity:1; } ${p(historyEnd)}% { opacity:1; animation-timing-function:ease-out; } ${p(PERIOD-.12)}%, 100% { opacity:0; } }`).join('\n');
 const plot=`<g class="loss"><rect class="panel" x="${LOSS.x-4}" y="${LOSS.y-17}" width="${LOSS.w+8}" height="${LOSS.h+29}" rx="2"/><text x="${LOSS.x-1}" y="${LOSS.y-10}">Penalty (log)</text>${suits}<path class="trace" d="${tracePath}"/></g><rect class="curtain" x="${LOSS.x}" y="${LOSS.y-2}" width="${LOSS.w+1}" height="${LOSS.h+4}"/><circle class="cursor" r="1.6" style="transform:translate(${num(cx,2)}px,${num(cy,2)}px)"/>`;
 return art({name:'crossword',period:PERIOD,frames:grids.length,width:W,height:H,
  defs,
  body:`${targetLayer.body}${gridLayer.body}${plot}${captionLayer.body}`,
  css:`& .targets { fill:#dc8899; opacity:.13; }\n:root[data-theme="dark"] & { --crossword-letter:#fff; }\n& .step,& .score,& .loss text { font:7px Arial,sans-serif; fill:var(--art-ink); }\n& .score { text-anchor:end; }\n& .loss .panel,& .curtain { fill:var(--surface); }\n& .curtain { transform:scaleX(0); }\n& .grids path { fill:none; }\n& .trace { stroke:var(--art-muted); stroke-width:.8; fill:none; stroke-linejoin:round; }\n& .suit { fill:var(--art-muted); }\n& .cursor { fill:var(--art-ink); }`,
  loop:`${targetLayer.loop}\n${gridLayer.loop}\n${captionLayer.loop}\n${suitLoop}\n& .curtain { transform-origin:${LOSS.x+LOSS.w+1}px 0; animation:crossword-reveal ${num(PERIOD,3)}s linear infinite; }\n@keyframes crossword-reveal { 0%, 100% { transform:scaleX(1); } ${p(historyEnd)}% { transform:scaleX(0); } }\n& .cursor { animation:crossword-cursor ${num(PERIOD,3)}s linear infinite; }\n@keyframes crossword-cursor { ${cursorKeys} 100% { transform:translate(${num(cx,2)}px,${num(cy,2)}px); } }`});
}
