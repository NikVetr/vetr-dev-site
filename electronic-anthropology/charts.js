import {el} from '../shared/dom.js';
import {ALL,FIRST,periods,timing,adjustedOverlap} from './core/network.js';
import {labelFor,format,palette} from './map.js';

/** @typedef {import('./core/network.js').Dataset} Dataset */
/** @typedef {import('./core/network.js').Request} Request */
/** @typedef {import('./core/network.js').Graph} Graph */
/** @typedef {ReturnType<typeof timing>[number]} Row */
/** @typedef {{row:number,col:number}} Cursor */
/** @typedef {{year:number,count:number}} Strand */

const pageSize=16;
const yearName=(/** @type {number} */ y)=>y===ALL?'Undated':String(y);
const ease=(/** @type {number} */ t)=>t<0?0:t>1?1:t*t*(3-2*t);
const pct=(/** @type {number} */ n,/** @type {number} */ total)=>total?(100*n/total).toFixed(1)+'%':'no roster';
// Index the lower triangle once so the same pair works in both orientations.
function key(/** @type {number} */ a,/** @type {number} */ b){
  const hi=Math.max(a,b);
  return hi*(hi+1)/2+Math.min(a,b);
}

/** @param {Graph|undefined} graph @param {Set<number>} ids */
function weights(graph,ids){
  const counts=new Map();
  if(graph)for(const {a,b,weight} of graph.edges){
    if(ids.has(a) && ids.has(b))counts.set(key(a,b),weight);
  }
  return counts;
}

/** @param {Dataset} data @param {(a:number,b:number,strand?:Strand)=>void} inspect
 * @param {()=>void} openTiming @param {(id:string)=>HTMLElement} field @param {()=>void} release */
export function comparison(data,inspect,openTiming,field,release){
  const canvas=/** @type {HTMLCanvasElement} */(field('chart'));
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Comparison charts require a 2D canvas.');
  const ctx=context,pan=field('chart-pan'),legend=field('chart-key'),detail=field('chart-detail');
  const select=(/** @type {string} */ id)=>/** @type {HTMLSelectElement} */(field(id));
  const choose=select('anchor-org');
  const button=(/** @type {string} */ id)=>/** @type {HTMLButtonElement} */(field(id));
  /** @type {Graph[]} */ let frames=[];
  /** @type {Request} */ let filters={};
  /** @type {Row[]} */ let rows=[];
  /** @type {number[]} */ let ids=[];
  /** @type {number[]} */ let years=[];
  /** @type {Map<number,number>} */ let current=new Map(),previous=new Map();
  /** @type {Map<number,number>} */ let available=new Map();
  /** @type {Cursor|null} */ let cursor=null;
  // A negative column selects a whole row. A nonnegative one selects the
  // people first counted for this pair in that period.
  /** @type {Array<Cursor & {path:Path2D,x:number,y:number}>} */ let strands=[];
  /** @type {Array<Row & {cohorts:number[]}>} */ let lanes=[];
  let locked=false,center=0,dwell=0;
  /** @type {Cursor|null} */ let pending=null;
  function cancelHover(){
    clearTimeout(dwell);dwell=0;pending=null;
  }
  const overview=()=>mode==='timing' && peer<0;
  const slot=(/** @type {number} */ i)=>i<center?i:i+1;
  const laneY=(/** @type {number} */ i)=>oy+dy*(i+.5);
  let mode='',year=ALL,progress=1,org=-1,peer=-1,page=0,ready=false;
  let w=0,h=0,ox=0,oy=0,dx=1,dy=1,nx=1,ny=1;
  let ink='',muted='',line='',paper='',accent='',faint='';
  /** @type {string[]} */ let hues=[];
  /** @type {string[]} */ let heat=[];
  /** @type {string[]} */ let orders=[];
  const last=()=>frames[frames.length-1];
  const frame=()=>frames[year-FIRST];
  const name=(/** @type {number} */ id)=>labelFor(last().nodes[id]);
  const group=(/** @type {number} */ id)=>data.groups.indexOf(last().nodes[id].group);
  const hue=(/** @type {number} */ id)=>hues[group(id)];
  let limit=0;
  const matrixLimit=()=>Number(select('matrix-count').value)||(pan.clientWidth<660?15:38);
  const fraction=()=>select('measure').value!=='count';
  const adjusted=()=>select('measure').value==='cosine';
  const pair=()=>rows.find(r=>r.peer===peer);
  const selectedRow=()=>lanes[cursor?.row??center-1];
  const sliced=()=>rows.slice(page*pageSize,(page+1)*pageSize);
  // Earliest affiliations determine grid coordinates. A matching role may
  // appear later, so people in one cell can arrive in different frames.
  const included=(/** @type {Row['years'][number]} */ cell,period=0,through=year)=>
    cell.arrivals.reduce((n,[date,v])=>date<=through && (!period || date===period)?n+v:n,0);
  const weight=(/** @type {number} */ a,/** @type {number} */ b)=>current.get(key(a,b))??0;
  function colors(){
    const css=getComputedStyle(canvas);
    [ink,muted,line,paper,accent,faint]=['--text','--muted','--border','--bg','--primary','--surface-2'].map(k=>css.getPropertyValue(k).trim());
    hues=palette();
    const dark=document.documentElement.dataset.theme==='dark';
    heat=dark?['#20313e','#2d535c','#326f74','#419d9c','#5bc5b4','#a0f1d6']:
      ['#e8eef2','#b9e1dd','#80cbc2','#42ab9f','#168378','#075753'];
    orders=[hues[4],hues[1],hues[2],hues[5]];
  }
  function setup(){
    const all=last().nodes.filter(n=>n.people).sort((a,b)=>b.strength-a.strength||a.id-b.id);
    if(!last().nodes[org]?.people){org=all[0]?.id??-1;peer=-1;}
    if(mode==='overlap'){
      limit=matrixLimit();
      const pinned=[org,peer].filter(id=>last().nodes[id]?.people);
      ids=[...new Set([...pinned,...all.map(n=>n.id)])].slice(0,limit);
      available=weights(last(),new Set(ids));
      ids.sort((a,b)=>group(a)-group(b)||name(a).localeCompare(name(b)));
      if(!ids.includes(peer)){
        const match=last().edges.filter(e=>e.a===org||e.b===org).sort((a,b)=>b.weight-a.weight)
          .map(e=>e.a===org?e.b:e.a).find(id=>ids.includes(id));
        peer=match??ids.find(id=>id!==org)??-1;
      }
      field('view-note').textContent='Rows and columns follow the same group order. Smaller selections include the strongest organizations by all-years weighted links and your selected pair. Use Find to include another organization.';
    }else{
      rows=org<0?[]:timing(data,{...filters,through:'all'},org);
      const row=pair();
      if(!row)peer=-1;
      years=row?[...new Set(row.years.flatMap(d=>[d.x,d.y]))].sort((a,b)=>a-b):[];
      if(page*pageSize>=rows.length)page=0;
      // Alternate strongest pairs above and below the anchor. Shortening
      // the busiest paths leaves the outer lanes for less frequent links.
      const slice=sliced();
      const ordered=[...slice.filter((_,i)=>!(i%2)).reverse(),...slice.filter((_,i)=>i%2)];
      center=Math.ceil(slice.length/2);
      lanes=ordered.map(row=>{
        const counts=periods.map(()=>0);
        for(const d of row.years)for(const [date,n] of d.arrivals)counts[date-FIRST]+=n;
        return {...row,cohorts:counts};
      });
      choose.value=String(org);
      field('view-note').textContent='The largest all-years overlaps sit nearest the center. A person can appear in many rows. First records cannot establish employment duration or a career move.';
    }
    cancelHover();ready=true;locked=false;strands=[];
    cursor=null;
    pan.scrollTo(0,0);
  }
  function header(){
    const matrix=mode==='overlap',grid=!matrix && peer>=0;
    const focus=org<0?'':name(org);
    field('chart-title').textContent=org<0?'No matching organizations':matrix?'Roster overlap':grid?focus+' × '+name(peer):'Shared people · '+focus;
    field('chart-caption').textContent=matrix?
      (adjusted()?'Shared people divided by the geometric mean of both recorded rosters.':
        fraction()?'Shared people as a share of each row’s roster.':'Each cell counts people recorded at both organizations.')+
      (filters.commonDay?' Common day. ':' ')+ids.length+' organizations grouped by field. Select a cell to compare.' :
      grid?'Each circle groups people with the same two first years. Only observed years are shown.':
      'Bars start at the first recorded affiliation. A strand appears when both records and the selected role are documented.';
    field('all-peers').hidden=field('swap').hidden=!grid;
    field('pages').hidden=matrix || grid || rows.length<=pageSize;
    field('page-count').textContent=(page*pageSize+1)+'–'+Math.min(rows.length,(page+1)*pageSize)+' of '+rows.length;
    button('prev-page').disabled=page===0;
    button('next-page').disabled=(page+1)*pageSize>=rows.length;
    field('pair-timing').hidden=grid || !!filters.commonDay;
    field('pair-timing').textContent=matrix?'See timing →':'Year grid →';
    legend.classList.toggle('dots',grid);
    if(overview()){
      legend.replaceChildren(el('span',{},[el('i',{class:'strand-key'}),'Thicker strands carry more people']),
        el('span',{},['? Undated']),el('span',{},['Click a strand to lock it or a name for the year grid']));
      return;
    }
    const labels=matrix?(fraction()?['0','<5%','5–<10%','10–<25%','25–<50%','≥50%']:['0','1','2–3','4–7','8–15','16+']):
      [focus+' first','Same year',name(peer)+' first',years.includes(ALL)?'Undated (?)':'Undated'];
    legend.replaceChildren(...labels.map((label,i)=>el('span',{},[el('i',{style:'background:'+(matrix?heat:orders)[i]}),label])));
    if(matrix)legend.append(el('span',{},['· No roster']));
    if(grid)legend.append(el('span',{},['Area = shared people']));
  }
  function selection(){
    if(mode==='overlap' && cursor)return [ids[cursor.row],ids[cursor.col]];
    return [org,mode==='timing' && peer<0?selectedRow()?.peer??-1:peer];
  }
  function describe(){
    const [a,b]=selection();
    const n=a<0 || b<0?0:weight(a,b);
    button('inspect-pair').disabled=!n;
    button('inspect-pair').textContent=overview() && locked?'Inspect strand':'Inspect pair';
    button('pair-timing').disabled=a<0 || b<0 || a===b || (mode==='overlap' && !available.has(key(a,b)));
    if(a<0 || b<0){
      detail.textContent='No matching pairs. Try another organization or role filter.';
      return;
    }
    const left=frame().nodes[a].people,right=frame().nodes[b].people;
    let title=name(a)+' × '+name(b)+' · '+n+' shared',text='';
    if(a===b){
      title=name(a);text=left+' recorded people · '+frame().nodes[a].degree+' connections';
    }else if(!left || !right){
      title=name(a)+' × '+name(b)+' · Comparison unavailable';
      text='No recorded roster for '+[!left?name(a):'',!right?name(b):''].filter(Boolean).join(' or ')+' in this period.';
    }else if(mode==='overlap'){
      const score=adjustedOverlap(n,left,right);
      if(adjusted() && score!==null)title+=' · '+pct(score,1)+' adjusted';
      text=left+' recorded at '+name(a)+' ('+pct(n,left)+' shared) · '+right+' at '+name(b)+' ('+pct(n,right)+' shared)';
    }else{
      const row=peer<0?selectedRow():pair();
      if(!row)throw new Error('Missing pair history.');
      const counts=[0,0,0,0];
      const cohort=overview() && cursor && cursor.col>=0?FIRST+cursor.col:0;
      for(const d of row.years)counts[d.order]+=included(d,cohort);
      if(cohort){
        const total=counts.reduce((sum,k)=>sum+k,0);
        const when=cohort===FIRST?'≤ 2010':cohort===ALL?'Undated qualification':yearName(cohort);
        title=(locked?'Locked · ':'')+when+' · '+name(a)+' × '+name(b)+' · '+total+' of '+n+' shared';
      }
      text=counts[0]+' '+name(a)+' first · '+counts[1]+' same year · '+counts[2]+' '+name(b)+' first · '+counts[3]+' undated first affiliations';
      if(peer>=0 && cursor){
        const x=years[cursor.col],y=years[cursor.row];
        const c=row.years.find(d=>d.x===x && d.y===y);
        const count=c?included(c):0;
        title=name(a)+' '+yearName(x)+' × '+name(b)+' '+yearName(y)+' · '+count+' of '+n+' shared';
      }
    }
    detail.replaceChildren(el('strong',{},[title]),text);
  }
  function resize(){
    if(!mode || !pan.clientWidth || !ready)return;
    const matrix=mode==='overlap',grid=!matrix && peer>=0;
    if(matrix && matrixLimit()!==limit){reset();return;}
    nx=matrix?ids.length:grid?years.length:periods.length;
    ny=matrix || grid?nx:lanes.length;
    const height=overview()?ny+1:ny;
    const small=pan.clientWidth<560;
    const pad=small?9:24;
    ox=matrix?(small?125:184):grid?(small?74:96):small?106:Math.min(196,pan.clientWidth*.24);
    oy=matrix?(small?74:94):grid?(small?9:26):35;
    const right=matrix?Math.max(36,pad):grid?14:small?27:48;
    const bottom=grid?64:12;
    dx=Math.max(matrix?14:grid?15:12,Math.min(matrix?48:grid?78:Infinity,(pan.clientWidth-ox-right)/Math.max(1,nx)));
    dy=Math.max(matrix?13:grid?14:small?24:28,Math.min(matrix?38:grid?72:53,(pan.clientHeight-oy-bottom)/Math.max(1,height)));
    ox+=Math.max(0,(pan.clientWidth-ox-right-dx*nx)/2);
    oy+=Math.max(0,(pan.clientHeight-oy-bottom-dy*height)/2);
    w=Math.ceil(ox+nx*dx+right);h=Math.ceil(oy+height*dy+bottom);
    const dpi=Math.min(2,devicePixelRatio||1);
    canvas.style.width=w+'px';canvas.style.height=h+'px';
    canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi);ctx.setTransform(dpi,0,0,dpi,0,0);
    draw();
  }
  new ResizeObserver(resize).observe(pan);

  /** @param {string} value @param {number} x @param {number} y @param {number} width
   * @param {CanvasTextAlign} align @param {string} color */
  function text(value,x,y,width,align,color,bold=false,size=12){
    ctx.font=(bold?'620 ':'450 ')+size+'px system-ui, sans-serif';
    ctx.textAlign=align;ctx.fillStyle=color;
    if(ctx.measureText(value).width>width){
      while(value.length && ctx.measureText(value+'…').width>width)value=value.slice(0,-1);
      value+='…';
    }
    ctx.fillText(value,x,y);
  }
  /** @param {number} x @param {number} y @param {number} r @param {string} color */
  function dot(x,y,r,color){
    if(r<=0)return;
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
  }
  /** @param {number} i @param {number} j */
  function outline(i,j){
    if(i<0 || j<0)return;
    ctx.strokeStyle=ink;ctx.lineWidth=1.6;ctx.strokeRect(ox+j*dx+.5,oy+i*dy+.5,dx-1,dy-1);
  }
  function matrix(){
    const [a,b]=selection(),share=fraction();
    const cosine=adjusted();
    const thresholds=share?[.05,.1,.25,.5]:[2,4,8,16];
    const bin=(/** @type {number} */ value)=>value===0?0:1+thresholds.filter(t=>value>=t).length;
    const size=Math.min(13,dy*.85);
    const before=frames[year-FIRST-1];
    for(const [i,id] of ids.entries()){
      const y=oy+(i+.5)*dy,x=ox+(i+.5)*dx;
      const people=frame().nodes[id].people;
      const active=id===a||id===b;
      const color=active?ink:people?muted:line;
      text(name(id),ox-12,y,Math.min(180,ox-16),'right',color,active,size);
      ctx.save();ctx.translate(x,oy-10);ctx.rotate(-1.09);
      text(name(id),0,0,Math.min(90,oy-14),'left',color,active,Math.min(size,dx*.8));
      ctx.restore();
      ctx.fillStyle=hue(id);
      ctx.fillRect(ox-7,y-dy/2+1,4,dy-1);ctx.fillRect(x-dx/2+1,oy-7,dx-1,4);
      for(const [j,other] of ids.entries()){
        const x0=ox+j*dx,y0=oy+i*dy;
        if(!people || !frame().nodes[other].people){dot(x0+dx/2,y0+dy/2,1,line);continue;}
        if(i===j){dot(x0+dx/2,y0+dy/2,Math.min(dx,dy)*.25,hue(id));continue;}
        const n=weight(id,other),old=previous.get(key(id,other))??0;
        const f=ease((progress-.16*((id+other)%7)/7)/.84);
        const v=cosine?adjustedOverlap(n,people,frame().nodes[other].people)??0:share?n/people:n;
        const prev=cosine?adjustedOverlap(old,before?.nodes[id].people??0,before?.nodes[other].people??0)??0:
          share?old/(before?.nodes[id].people||1):old;
        const box=(/** @type {number} */ value,scale=1)=>{
          ctx.fillStyle=heat[bin(value)];
          ctx.fillRect(x0+1+(dx-2)*(1-scale)/2,y0+1+(dy-2)*(1-scale)/2,(dx-2)*scale,(dy-2)*scale);
        };
        if(f<1)box(prev);
        if(f>0){
          ctx.globalAlpha=f;box(v,n>old && !old?Math.sqrt(f):1);ctx.globalAlpha=1;
        }
        if(f>0 && f<1 && n>old){
          ctx.globalAlpha=Math.sin(Math.PI*f);ctx.strokeStyle=accent;ctx.lineWidth=1.6;
          ctx.strokeRect(x0+1,y0+1,dx-2,dy-2);ctx.globalAlpha=1;
        }
      }
    }
    const r=ids.indexOf(a),c=ids.indexOf(b);
    if(r>=0 && c>=0){
      ctx.fillStyle=ink;ctx.globalAlpha=.065;
      ctx.fillRect(ox,oy+r*dy,dx*nx,dy);ctx.fillRect(ox+c*dx,oy,dx,dy*ny);ctx.globalAlpha=1;
      outline(r,c);outline(c,r);
    }
  }
  function gantt(){
    const y0=laneY(center),end=ox+dx*(nx-1),bottom=oy+(ny+1)*dy;
    const through=Math.min(end,ox+dx*(year-FIRST+progress));
    const small=dx<29;
    const currentRow=cursor?.row??-1;
    const yearCol=cursor?.col??-1;
    strands=[];
    // A quiet, separate column for missing dates. Dated bars stop before it.
    ctx.fillStyle=faint;ctx.fillRect(end,oy,dx,bottom-oy);
    for(const [i,date] of periods.entries()){
      const x=ox+i*dx;
      const selected=yearCol===i || (yearCol<0 && date===year && date!==ALL);
      ctx.fillStyle=selected?accent:line;
      ctx.globalAlpha=selected?.08:i%2?.12:0;
      ctx.fillRect(x,oy,dx,bottom-oy);
      ctx.globalAlpha=.68;ctx.fillRect(x,oy,1,bottom-oy);ctx.globalAlpha=1;
      const interval=dx<21?4:small?2:1;
      if(i%interval===0 || date===ALL){
        const label=date===ALL?'?':(i===0?'≤':'')+(dx<41?String(date).slice(2):date);
        text(label,x+dx/2,oy-15,Math.max(30,dx*interval),'center',selected?accent:muted,selected,small?10:12);
      }
    }
    if(!small)text('Shared',w-5,oy-15,46,'right',muted,false,11);
    ctx.fillStyle=accent;ctx.globalAlpha=.075;ctx.fillRect(0,y0-dy/2,w,dy);ctx.globalAlpha=1;
    if(currentRow>=0){
      ctx.fillStyle=ink;ctx.globalAlpha=.06;ctx.fillRect(0,laneY(slot(currentRow))-dy/2,w,dy);ctx.globalAlpha=1;
    }
    /** @param {number} id @param {number} y @param {boolean} selected */
    function bar(id,y,selected){
      const anchor=id===org,color=anchor?accent:hue(id);
      const start=frames.findIndex(f=>f.nodes[id].people);
      const x=ox+(start+.09)*dx;
      const seen=start>=0 && FIRST+start<=year;
      dot(9,y,anchor?5:3.6,color);
      text(name(id),19,y,ox-24,'left',selected || anchor?ink:muted,anchor || selected,ox<132?11:13);
      if(!anchor)text(String(weight(org,id)),w-6,y,36,'right',seen?ink:muted,selected,12);
      if(!seen || x>=through)return;
      const thickness=anchor?7:5;
      ctx.globalAlpha=anchor?.75:selected?.5:.22;
      ctx.fillStyle=color;ctx.fillRect(x,y-thickness/2,through-x,thickness);
      ctx.globalAlpha=1;ctx.fillRect(x,y-thickness,1.8,2*thickness);
    }
    bar(org,y0,false);
    for(const [i,lane] of lanes.entries())bar(lane.peer,laneY(slot(i)),i===currentRow);
    if(through<end){
      ctx.fillStyle=accent;ctx.globalAlpha=.55;ctx.fillRect(through-1,oy,1.5,bottom-oy);ctx.globalAlpha=1;
    }

    // Keep each fan inside its year. Farther destinations turn sooner,
    // so their curves nest outside the nearer ones without crossing.
    const order=lanes.map((_,i)=>i).sort((a,b)=>
      Number(a===currentRow)-Number(b===currentRow) || Math.abs(slot(b)-center)-Math.abs(slot(a)-center));
    for(const i of order){
      const lane=lanes[i],y=laneY(slot(i)),distance=Math.abs(slot(i)-center);
      for(const [col,count] of lane.cohorts.entries()){
        const seen=FIRST+col;
        if(!count || seen>year)continue;
        const t=seen<year?1:ease(progress);
        if(t<=0)continue;
        const selected=i===currentRow && (yearCol<0 || yearCol===col);
        const color=seen===ALL?muted:hue(lane.peer);
        const size=Math.sqrt(count);
        const rank=(distance-1)/Math.max(1,center-1);
        const x0=ox+dx*(col+.31-.21*rank),span=dx*(.58-.11*rank);
        const rise=y-y0;
        // de Casteljau subdivision reveals a prefix of the final cubic.
        // End tangents are horizontal when the strand meets both bars.
        const x=x0+span*(1.44*t-1.32*t*t+.88*t*t*t),v=y0+rise*ease(t);
        const path=new Path2D();
        path.moveTo(x0,y0);
        path.bezierCurveTo(x0+.48*span*t,y0,x0+span*(.96*t-.44*t*t),y0+rise*t*t,x,v);
        const width=Math.min(dx*.29,.52+.83*size)+(selected?1:0);
        ctx.globalAlpha=currentRow<0?.81:selected?1:i===currentRow?.54:.19;
        ctx.strokeStyle=paper;ctx.lineWidth=width+(small?.6:1.3);ctx.stroke(path);
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);
        const r=Math.min(dx*.3,dy*.32,2+1.27*size);
        dot(x,v,r+1,paper);dot(x,v,r,color);
        if(selected && yearCol===col){
          ctx.lineWidth=1.4;ctx.strokeStyle=ink;
          ctx.beginPath();ctx.arc(x,v,r+2.5,0,2*Math.PI);ctx.stroke();
        }
        ctx.globalAlpha=1;
        strands.push({row:i,col,path,x,y:v});
      }
    }
  }
  function grid(){
    const row=pair();
    if(!row)return;
    const top=Math.max(...row.years.map(d=>d.count));
    // Highlight the current first-year axes, then pulse every growing cell.
    const pulse=Math.sin(Math.PI*progress);
    const active=years.filter(v=>Math.max(FIRST,v)===year).length;
    const end=years.filter(v=>Math.max(FIRST,v)<=year).length;
    if(active && progress<1){
      ctx.fillStyle=accent;ctx.globalAlpha=pulse*.14;
      ctx.fillRect(ox,oy+(end-active)*dy,dx*end,active*dy);
      ctx.fillRect(ox+(end-active)*dx,oy,active*dx,dy*(end-active));ctx.globalAlpha=1;
    }
    for(let i=0;i<ny;i++){
      const y=oy+dy*(i+.5),x=ox+dx*(i+.5);
      const highlighted=cursor?.row===i||cursor?.col===i||Math.max(FIRST,years[i])===year;
      const v=years[i]===ALL?'?':String(years[i]);
      text(v,ox-8,y,45,'right',highlighted?ink:muted,highlighted);
      ctx.save();ctx.translate(x,oy+ny*dy+8);
      if(dx<40)ctx.rotate(-1.17);
      text(v,0,dx<40?0:7,46,dx<40?'right':'center',highlighted?ink:muted,highlighted);
      ctx.restore();
      for(let j=0;j<nx;j++){
        const undated=years[j]===ALL||years[i]===ALL;
        ctx.fillStyle=undated?line:orders[j===i?1:j<i?0:2];
        ctx.globalAlpha=undated?.48:j===i?.16:.065;
        ctx.fillRect(ox+j*dx+1,y-dy/2+1,dx-2,dy-2);ctx.globalAlpha=1;
      }
    }
    for(const cell of row.years){
      const count=included(cell);
      if(!count)continue;
      const added=included(cell,year);
      const x=ox+(years.indexOf(cell.x)+.5)*dx,y=oy+(years.indexOf(cell.y)+.5)*dy;
      const f=1-added/count*(1-ease(progress));
      const r=Math.min(dx,dy)*.44*Math.sqrt(count/top);
      if(added && progress<1){
        ctx.lineWidth=1.4;ctx.strokeStyle=orders[cell.order];ctx.globalAlpha=pulse;
        ctx.beginPath();ctx.arc(x,y,r*(.55+progress),0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;
      }
      dot(x,y,r*Math.sqrt(f),orders[cell.order]);
      if(f>.72 && r>10)text(String(count),x,y,2*r,'center',paper,true,12);
    }
    if(cursor)outline(cursor.row,cursor.col);
    const cx=ox+dx*nx/2,cy=oy+dy*ny/2;
    text(name(org)+' · first year',cx,h-12,w-36,'center',ink,true,13);
    ctx.save();ctx.translate(18,cy);ctx.rotate(-Math.PI/2);
    text(name(peer)+' · first year',0,0,h-40,'center',ink,true,13);ctx.restore();
  }
  function draw(){
    if(!mode || !ready)return;
    ctx.clearRect(0,0,w,h);ctx.textBaseline='middle';
    if(nx===0 || ny===0)text('No matching records',w/2,h/2,w,'center',muted);
    else if(mode==='overlap')matrix();
    else if(peer>=0)grid();
    else gantt();
  }
  function reframe(){
    const relevant=new Set(mode==='overlap'?ids:[org,...sliced().map(r=>r.peer),peer]);
    current=weights(frame(),relevant);
    previous=weights(frames[year-FIRST-1],relevant);
    describe();
  }
  function reset(){
    setup();header();reframe();resize();
  }
  /** @param {string} view @param {Graph[]} timeline @param {Request} query @param {number} y @param {number} t */
  function show(view,timeline,query,y,t){
    const changed=mode!==view || frames!==timeline || !ready;
    if(view==='timing' && (frames!==timeline || mode!==view || !choose.length)){
      const nodes=timeline[timeline.length-1].nodes.filter(n=>n.people).sort((a,b)=>a.name.localeCompare(b.name));
      choose.disabled=!nodes.length;
      choose.replaceChildren(...nodes.map(n=>new Option(n.name,String(n.id))));
    }
    frames=timeline;filters=query;year=y;progress=t;
    mode=view;colors();
    if(overview() && cursor && cursor.col>year-FIRST){locked=false;cursor=null;}
    if(changed)reset();
    else {header();reframe();draw();}
  }
  function seek(/** @type {number} */ t){progress=t;draw();}
  function focus(/** @type {number} */ a,/** @type {number} */ b){
    org=a;peer=b;page=0;ready=false;
  }
  function hide(){cancelHover();mode='';}
  for(const id of ['matrix-count','measure'])select(id).onchange=reset;
  choose.onchange=()=>{release();focus(Number(choose.value),-1);reset();};
  button('prev-page').onclick=()=>{page--;reset();};
  button('next-page').onclick=()=>{page++;reset();};
  button('swap').onclick=()=>{focus(peer,org);reset();};
  button('all-peers').onclick=()=>{peer=-1;reset();};
  button('inspect-pair').onclick=()=>{
    const [a,b]=selection();
    if(a<0 || b<0 || !weight(a,b))return;
    const strand=overview() && locked && cursor?{year:FIRST+cursor.col,count:selectedRow().cohorts[cursor.col]}:undefined;
    inspect(a,b,strand);
  };
  button('pair-timing').onclick=()=>{
    const [a,b]=selection();
    focus(a,b);openTiming();
  };
  /** @param {Cursor} point */
  function aim(point){
    if(cursor?.row===point.row && cursor.col===point.col)return;
    cursor=point;describe();draw();
  }
  /** @param {MouseEvent} event */
  function hit(event){
    const col=Math.floor((event.offsetX-ox)/dx),row=Math.floor((event.offsetY-oy)/dy);
    if(overview()){
      const x=event.offsetX,y=event.offsetY;
      const slack=dx<24?6:5;
      let best=Infinity;
      /** @type {Cursor|null} */ let match=null;
      // Prefer the nearest end dot, then the closest visible curve.
      ctx.save();ctx.resetTransform();
      for(const strand of strands){
        if(strand.col!==col)continue;
        const d=Math.hypot(x-strand.x,y-strand.y);
        if(d<=slack+2 && d<best){match=strand;best=d;}
        if(best<=slack+2)continue;
        for(let r=1;r<=slack && slack+2+r<best;r+=2){
          ctx.lineWidth=2*r;
          if(ctx.isPointInStroke(strand.path,x,y)){match=strand;best=slack+2+r;break;}
        }
      }
      ctx.restore();
      if(match)return match;
      if(row<0 || row>ny || row===center || (x>=ox && col<nx))return null;
      return {row:row<center?row:row-1,col:-1};
    }
    if(row<0 || row>=ny || (nx!==1 && (col<0 || col>=nx)))return null;
    return {row,col:nx===1?0:col};
  }
  function activate(){
    const [a,b]=selection();
    if(a<0 || b<0)return;
    if(mode==='overlap'){
      if(a===b && frame().nodes[a].people){inspect(a,-1);return;}
      org=a;peer=b;describe();draw();
    }else if(overview() && cursor && cursor.col>=0){
      if(locked){clearCursor();return;}
      locked=true;describe();draw();
    }
    else if(peer<0 && b>=0){peer=b;reset();}
    else if(peer>=0 && weight(a,b))inspect(a,b);
  }
  function clearCursor(){
    if(!mode || !cursor)return;
    locked=false;cursor=null;describe();draw();
  }
  canvas.onpointermove=e=>{
    if(e.pointerType==='touch')return;
    const point=hit(e);
    canvas.style.cursor=point?'pointer':'default';
    if(locked)return;
    if(!overview()){if(point)aim(point);return;}
    if(pending && pending.row===point?.row && pending.col===point.col)return;
    cancelHover();
    if(!point){clearCursor();return;}
    pending=point;
    dwell=window.setTimeout(()=>{
      pending=null;
      if(point.col<=year-FIRST)aim(point);
    },125);
  };
  canvas.onpointerleave=()=>{cancelHover();if(!locked)clearCursor();};
  canvas.onclick=e=>{
    cancelHover();
    const point=hit(e);
    if(!point){if(overview())clearCursor();return;}
    if(cursor?.row!==point.row || cursor.col!==point.col)locked=false;
    aim(point);activate();
  };
  canvas.onkeydown=e=>{
    cancelHover();
    if(!nx || !ny)return;
    if(e.key==='Escape' && locked){e.stopPropagation();clearCursor();return;}
    if(e.key==='Enter'){e.preventDefault();activate();return;}
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    if(overview()){
      locked=false;
      let i=cursor?.row??center-1;
      const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
      if(step){
        let col=cursor?.col??-1;
        if(step<0 && col<0)col=year-FIRST+1;
        do {col+=step;}while(col>=0 && col<=year-FIRST && !lanes[i].cohorts[col]);
        aim({row:i,col:col>year-FIRST?-1:col});
      }else{
        i=Math.min(ny-1,Math.max(0,i+(e.key==='ArrowDown'?1:-1)));
        aim({row:i,col:-1});
      }
      const y=oy+dy*slot(i);
      if(y<pan.scrollTop || y+dy>pan.scrollTop+pan.clientHeight)pan.scrollTop=Math.max(0,y+dy/2-pan.clientHeight/2);
      return;
    }
    const row=cursor?.row??(mode==='overlap'?Math.max(0,ids.indexOf(org)):0);
    const col=cursor?.col??(mode==='overlap'?Math.max(0,ids.indexOf(peer)):0);
    const i=Math.max(0,Math.min(ny-1,row+Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')));
    const j=Math.max(0,Math.min(nx-1,col+Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')));
    aim({row:i,col:j});
    const x=ox+j*dx,y=oy+i*dy;
    if(x+dx>pan.scrollLeft+pan.clientWidth || x<pan.scrollLeft)pan.scrollLeft=Math.max(0,x+dx/2-pan.clientWidth/2);
    if(y+dy>pan.scrollTop+pan.clientHeight || y<pan.scrollTop)pan.scrollTop=Math.max(0,y+dy/2-pan.clientHeight/2);
  };
  return {show,seek,hide,focus};
}
