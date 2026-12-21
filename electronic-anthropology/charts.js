import {el} from '../shared/dom.js';
import {ALL,FIRST,timing} from './core/network.js';
import {labelFor,format,palette} from './map.js';

/** @typedef {import('./core/network.js').Dataset} Dataset */
/** @typedef {import('./core/network.js').Request} Request */
/** @typedef {import('./core/network.js').Graph} Graph */
/** @typedef {ReturnType<typeof timing>[number]} Row */
/** @typedef {{row:number,col:number}} Cursor */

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

/** @param {Dataset} data @param {(a:number,b:number)=>void} inspect
 * @param {()=>void} openTiming @param {(id:string)=>HTMLElement} field */
export function comparison(data,inspect,openTiming,field){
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
  let mode='',year=ALL,progress=1,org=-1,peer=-1,page=0,ready=false;
  let w=0,h=0,ox=0,oy=0,dx=1,dy=1,nx=1,ny=1;
  let ink='',muted='',line='',paper='',accent='',faint='';
  /** @type {string[]} */ let hues=[];
  /** @type {string[]} */ let heat=[];
  /** @type {string[]} */ let orders=[];
  const last=()=>frames[frames.length-1];
  const frame=()=>frames[year-FIRST];
  const name=(/** @type {number} */ id)=>labelFor(last().nodes[id]);
  const hue=(/** @type {number} */ id)=>hues[data.nodes[id][1]];
  let limit=0;
  const matrixLimit=()=>Number(select('matrix-count').value)||(pan.clientWidth<660?15:38);
  const fraction=()=>select('measure').value==='fraction';
  const pair=()=>rows.find(r=>r.peer===peer);
  const selectedRow=()=>rows[page*pageSize+(cursor?.row??0)];
  const sliced=()=>rows.slice(page*pageSize,(page+1)*pageSize);
  const dateOf=(/** @type {{x:number,y:number}} */ cell)=>Math.max(FIRST,cell.x,cell.y);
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
      ids.sort((a,b)=>data.nodes[a][1]-data.nodes[b][1]||name(a).localeCompare(name(b)));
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
      choose.value=String(org);
      field('view-note').textContent='Rows follow all-years overlap. One person can appear in many rows. Dates refer to first qualifying records. They cannot establish a career move.';
    }
    ready=true;
    cursor=null;
    pan.scrollTo(0,0);
  }
  function header(){
    const matrix=mode==='overlap',grid=!matrix && peer>=0;
    const focus=org<0?'':name(org);
    field('chart-title').textContent=matrix?'Roster overlap':grid?focus+' × '+name(peer):'First records · '+focus;
    field('chart-caption').textContent=matrix?
      (fraction()?'Shared people as a share of each row’s roster.':'Each cell counts people recorded at both organizations.')+
      ' '+ids.length+' organizations grouped by field. Select a cell to compare.' :
      grid?'Each circle groups people with the same two first years. Only observed years are shown.':
      'One dot per shared person in each row. Select a row to compare first years.';
    field('all-peers').hidden=field('swap').hidden=!grid;
    field('pages').hidden=matrix || grid || rows.length<=pageSize;
    field('page-count').textContent=(page*pageSize+1)+'–'+Math.min(rows.length,(page+1)*pageSize)+' of '+rows.length;
    button('prev-page').disabled=page===0;
    button('next-page').disabled=(page+1)*pageSize>=rows.length;
    const labels=matrix?(fraction()?['0','<5%','5–<10%','10–<25%','25–<50%','≥50%']:['0','1','2–3','4–7','8–15','16+']):
      [focus+' first','Same year',grid?name(peer)+' first':'Other first',grid && years.includes(ALL)?'Undated (?)':'Undated'];
    legend.classList.toggle('dots',!matrix);
    legend.replaceChildren(...labels.map((label,i)=>el('span',{},[el('i',{style:'background:'+(matrix?heat:orders)[i]}),label])));
    if(matrix)legend.append(el('span',{},['· No roster']));
    if(grid)legend.append(el('span',{},['Area = shared people']));
    field('pair-timing').hidden=!matrix;
  }
  function selection(){
    if(mode==='overlap' && cursor)return [ids[cursor.row],ids[cursor.col]];
    return [org,mode==='timing' && peer<0?selectedRow()?.peer??-1:peer];
  }
  function describe(){
    const [a,b]=selection();
    const n=a<0 || b<0?0:weight(a,b);
    button('inspect-pair').disabled=!n;
    button('pair-timing').disabled=a===b || !available.has(key(a,b));
    if(a<0 || b<0){
      detail.textContent='No matching pairs. Try another organization or role filter.';
      return;
    }
    const left=frame().nodes[a].people,right=frame().nodes[b].people;
    let title=name(a)+' × '+name(b)+' · '+n+' shared',text='';
    if(a===b){
      title=name(a);text=left+' recorded people · '+frame().nodes[a].degree+' connections';
    }else if(mode==='overlap'){
      text=left+' recorded at '+name(a)+' ('+pct(n,left)+' shared) · '+right+' at '+name(b)+' ('+pct(n,right)+' shared)';
    }else{
      const row=peer<0?selectedRow():pair();
      if(!row)throw new Error('Missing pair history.');
      const counts=[0,0,0,0];
      for(const d of row.years)if(dateOf(d)<=year)counts[d.order]+=d.count;
      text=counts[0]+' '+name(a)+' first · '+counts[1]+' same year · '+counts[2]+' '+name(b)+' first · '+counts[3]+' undated';
      if(peer>=0 && cursor){
        const x=years[cursor.col],y=years[cursor.row];
        const c=row.years.find(d=>d.x===x && d.y===y);
        const count=c && dateOf(c)<=year?c.count:0;
        title=name(a)+' '+yearName(x)+' × '+name(b)+' '+yearName(y)+' · '+count+' of '+n+' shared';
      }
    }
    detail.replaceChildren(el('strong',{},[title]),text);
  }
  function resize(){
    if(!mode || !pan.clientWidth || !ready)return;
    const matrix=mode==='overlap',grid=!matrix && peer>=0;
    if(matrix && matrixLimit()!==limit){reset();return;}
    nx=matrix?ids.length:grid?years.length:1;
    ny=matrix || grid?nx:sliced().length;
    const small=pan.clientWidth<560;
    const pad=small?9:24;
    ox=matrix?(small?125:184):grid?(small?74:96):small?102:Math.min(220,pan.clientWidth*.25);
    oy=matrix?(small?74:94):grid?(small?9:26):16;
    const right=matrix?Math.max(36,pad):grid?14:42;
    const bottom=grid?64:12;
    dx=Math.max(matrix?14:grid?15:181,Math.min(matrix?48:grid?78:Infinity,(pan.clientWidth-ox-right)/Math.max(1,nx)));
    dy=Math.max(matrix?13:grid?14:31,Math.min(matrix?38:grid?72:61,(pan.clientHeight-oy-bottom)/Math.max(1,ny)));
    ox+=Math.max(0,(pan.clientWidth-ox-right-dx*nx)/2);
    oy+=Math.max(0,(pan.clientHeight-oy-bottom-dy*ny)/2);
    w=Math.ceil(ox+nx*dx+right);h=Math.ceil(oy+ny*dy+bottom);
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
        const v=share?n/people:n;
        const prev=share?old/(before?.nodes[id].people||1):old;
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
  function strips(){
    const visible=sliced();
    // The two dated lanes use the same pitch. Separate lanes keep ties and
    // undated evidence out of either directional count.
    const parts=[0,.33,.49,.82,1];
    const maxima=orders.map((_,i)=>Math.max(1,...visible.map(r=>r.counts[i])));
    maxima[0]=maxima[2]=Math.max(maxima[0],maxima[2]);
    for(const [i,row] of visible.entries()){
      const y=oy+dy*(i+.5),selected=i===(cursor?.row??0);
      ctx.fillStyle=selected?line:i%2?faint:paper;
      ctx.fillRect(0,y-dy/2,w,dy-1);
      dot(10,y,3.6,hue(row.peer));
      text(name(row.peer),20,y,ox-25,'left',selected?ink:muted,selected,ox<140?11:13);
      text(String(weight(org,row.peer)),w-10,y,32,'right',ink,true,13);
      const used=[0,0,0,0];
      for(const cell of row.years){
        const yearSeen=dateOf(cell);
        if(yearSeen>year)continue;
        const lane=cell.order;
        const area=dx*(parts[lane+1]-parts[lane])-6;
        const across=Math.max(1,Math.ceil(maxima[lane]/Math.max(1,Math.ceil(maxima[lane]*9/area))));
        const deep=Math.ceil(maxima[lane]/across);
        const pitch=Math.min(15,area/across,(dy-5)/deep);
        const sign=lane===0?-1:1;
        const start=ox+dx*(lane===0?parts[1]:parts[lane])+sign*3;
        for(let j=0;j<cell.count;j++){
          const k=used[lane]++;
          const f=yearSeen<year?1:ease((progress-(k%8)*.037)/.73);
          if(!f)continue;
          const x=start+sign*((k%across)+.5)*pitch;
          const lines=Math.ceil(row.counts[lane]/across);
          const v=y+(Math.floor(k/across)-(lines-1)/2)*pitch;
          const r=pitch*.37;
          ctx.globalAlpha=f;
          dot(x-sign*(1-f)*Math.min(22,area*.23),v,r*Math.sqrt(f),orders[lane]);
          ctx.globalAlpha=1;
        }
      }
    }
    ctx.fillStyle=muted;ctx.globalAlpha=.3;
    for(const k of parts.slice(1,-1))ctx.fillRect(ox+k*dx,oy,1,dy*ny);
    ctx.globalAlpha=1;
  }
  function grid(){
    const row=pair();
    if(!row)return;
    const top=Math.max(...row.years.map(d=>d.count));
    // The later endpoint determines when a cell enters. Highlight just that
    // year's row and column up to the diagonal, including the undated margin.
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
      const seen=dateOf(cell);
      if(seen>year)continue;
      const x=ox+(years.indexOf(cell.x)+.5)*dx,y=oy+(years.indexOf(cell.y)+.5)*dy;
      const f=seen<year?1:ease(progress);
      const r=Math.min(dx,dy)*.44*Math.sqrt(cell.count/top);
      if(seen===year && progress<1){
        ctx.lineWidth=1.4;ctx.strokeStyle=orders[cell.order];ctx.globalAlpha=pulse;
        ctx.beginPath();ctx.arc(x,y,r*(.55+progress),0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;
      }
      dot(x,y,r*Math.sqrt(f),orders[cell.order]);
      if(f>.72 && r>10)text(String(cell.count),x,y,2*r,'center',paper,true,12);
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
    else strips();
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
      choose.replaceChildren(...nodes.map(n=>new Option(n.name,String(n.id))));
    }
    frames=timeline;filters=query;year=y;progress=t;
    mode=view;colors();
    if(changed)reset();
    else {header();reframe();draw();}
  }
  function seek(/** @type {number} */ t){progress=t;draw();}
  function focus(/** @type {number} */ a,/** @type {number} */ b){
    org=a;peer=b;page=0;ready=false;
  }
  function hide(){mode='';}
  for(const id of ['matrix-count','measure'])select(id).onchange=reset;
  choose.onchange=()=>{focus(Number(choose.value),-1);reset();};
  button('prev-page').onclick=()=>{page--;reset();};
  button('next-page').onclick=()=>{page++;reset();};
  button('swap').onclick=()=>{focus(peer,org);reset();};
  button('all-peers').onclick=()=>{peer=-1;reset();};
  button('inspect-pair').onclick=()=>{
    const [a,b]=selection();
    if(a>=0 && b>=0 && weight(a,b))inspect(a,b);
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
    if(row<0 || row>=ny || (nx!==1 && (col<0 || col>=nx)))return null;
    return {row,col:nx===1?0:col};
  }
  function activate(){
    const [a,b]=selection();
    if(a<0 || b<0)return;
    if(mode==='overlap'){
      if(a===b && frame().nodes[a].people){inspect(a,-1);return;}
      org=a;peer=b;describe();draw();
    }else if(peer<0 && b>=0){peer=b;reset();}
    else if(peer>=0 && weight(a,b))inspect(a,b);
  }
  canvas.onpointermove=e=>{if(e.pointerType!=='touch'){const point=hit(e);if(point)aim(point);}};
  canvas.onpointerleave=()=>{if(mode){cursor=null;describe();draw();}};
  canvas.onclick=e=>{const point=hit(e);if(point){aim(point);activate();}};
  canvas.onkeydown=e=>{
    if(!nx || !ny)return;
    if(e.key==='Enter'){e.preventDefault();activate();return;}
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();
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
