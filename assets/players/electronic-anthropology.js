// Coordinates are the catalog and full SMACOF fits on a 264 × 220 card.
// A shared clock carries both the map and the underline through three scopes.
/** @typedef {{nodes:number[][],edges:number[][],colors:string[][]}} Plan */
export const period=8.4;
export const lineStyles=[[.28,.11],[.38,.32],[.66,.48],[1.15,.63]];
/** @param {number} people @param {number} wide */
export function radius(people,wide){
  return (.88+.47*Math.sqrt(people))*(1-.63*wide);
}

/** @type {Promise<Plan>|undefined} */ let plan;
export function prepare(){
  plan??=fetch(new URL('../cards/electronic-anthropology-motion.json',import.meta.url)).then(r=>{
    if(!r.ok)throw new Error('Electronic Anthropology preview: HTTP '+r.status);
    return r.json();
  });
  return plan;
}

/** @param {number} t */
function ease(t){return t<=0?0:t>=1?1:t*t*(3-2*t);}

/** @param {HTMLElement} art @param {Plan} plan */
export function create(art,{nodes,edges,colors}){
  const svg=/** @type {SVGSVGElement} */(art.querySelector('svg'));
  const mark=/** @type {SVGRectElement} */(svg.querySelector('.scope-mark'));
  const canvas=document.createElement('canvas');
  canvas.className='card-player';
  const ctx=/** @type {CanvasRenderingContext2D} */(canvas.getContext('2d'));
  const points=nodes.map(([level,group,people,x,y,u,v],id)=>({
    level,group,people,x:x/10,y:y/10,u:u/10,v:v/10,
    delay:level===2?.22*Math.hypot(x,y)/920+.12*(id*.618%1):.32*(id*.618%1),
    px:0,py:0,r:0
  }));
  const focus=points.filter(p=>p.level<2),outer=points.filter(p=>p.level===2);
  let night=0,paper='',wire='',elapsed=0,frame=0,last=0,previous=-1;
  function draw(){
    const t=elapsed%period;
    const enter=ease((t-.35)/1.55),expand=ease((t-2.85)/1.8),reset=ease((t-5.95)/1.95);
    const adjacent=enter-reset,wide=expand-reset;
    const position=adjacent+wide;
    if(position===previous)return;
    previous=position;
    mark.setAttribute('x',String(10+74*adjacent+106*wide));
    mark.setAttribute('width',String(64+34*(adjacent-wide)));
    ctx.save();ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.restore();
    for(const p of focus){
      const growth=p.level?ease((adjacent-p.delay)/.68):1;
      const slide=.23*(1-growth);
      p.px=(p.u*(1-wide)+p.x*wide)*(1-slide);
      p.py=(p.v*(1-wide)+p.y*wide)*(1-slide);
      p.r=radius(p.people,wide)*growth;
    }
    // The new outer cloud spreads out from the moving center, with the
    // smallest, most distant points arriving last and leaving first.
    if(wide)for(const p of outer){
      const grow=ease((wide-p.delay)/.66);
      p.px=p.x*(.26+.74*grow);p.py=p.y*(.26+.74*grow);
      p.r=(.42+.18*Math.sqrt(p.people))*grow;
    }
    ctx.strokeStyle=wire;
    for(let i=0;i<edges.length;i++){
      if(!i&&!wide)continue;
      const row=edges[i];
      ctx.lineWidth=lineStyles[i][0];
      ctx.globalAlpha=lineStyles[i][1]*(i?1-.64*wide:wide);
      ctx.beginPath();
      for(let j=0;j<row.length;j+=2){
        const a=points[row[j]],b=points[row[j+1]];
        if(a.r<.12 || b.r<.12)continue;
        ctx.moveTo(a.px,a.py);ctx.lineTo(b.px,b.py);
      }
      ctx.stroke();
    }
    if(wide){
      ctx.fillStyle=colors[night][5];ctx.globalAlpha=.84*wide;
      ctx.beginPath();
      for(const p of outer)if(p.r>.04){
        ctx.moveTo(p.px+p.r,p.py);ctx.arc(p.px,p.py,p.r,0,2*Math.PI);
      }
      ctx.fill();
    }
    ctx.globalAlpha=1;
    ctx.strokeStyle=paper;ctx.lineWidth=.55-.32*wide;
    for(const p of focus)if(p.r>.04){
      ctx.fillStyle=colors[night][p.group];
      ctx.beginPath();ctx.arc(p.px,p.py,p.r,0,2*Math.PI);ctx.fill();ctx.stroke();
    }
  }
  function refresh(){
    const css=getComputedStyle(art);
    night=Number(document.documentElement.dataset.theme==='dark');
    paper=css.getPropertyValue('--art-paper').trim();
    wire=css.getPropertyValue('--art-muted').trim();
    const dpi=Math.min(2,devicePixelRatio);
    canvas.width=Math.round(art.clientWidth*dpi);
    canvas.height=Math.round(art.clientHeight*dpi);
    const s=Math.min(canvas.width/264,canvas.height/220);
    ctx.setTransform(s,0,0,s,canvas.width/2,canvas.height/2-13*s);
    previous=-1;draw();
  }
  function tick(/** @type {number} */ time){
    if(last)elapsed+=(time-last)/1000;
    last=time;draw();frame=requestAnimationFrame(tick);
  }
  function pause(){cancelAnimationFrame(frame);last=frame=0;}
  refresh();art.append(canvas);
  const observer=new ResizeObserver(refresh);
  observer.observe(art);
  document.addEventListener('themechange',refresh);
  return {
    play(){if(!frame)frame=requestAnimationFrame(tick);},
    pause,
    destroy(){
      pause();observer.disconnect();document.removeEventListener('themechange',refresh);
      canvas.remove();mark.setAttribute('x','10');mark.setAttribute('width','64');
    }
  };
}
