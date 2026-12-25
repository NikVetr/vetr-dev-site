// Use the same all-years SMACOF projections as Explore. The preview ships
// coordinates and selected lines only. It never needs the private directory.
import {readFileSync,writeFileSync} from 'node:fs';
import {organize,causes} from '../../../electronic-anthropology/core/catalog.js';
import {submit} from '../../../electronic-anthropology/core/network.js';
import {palette} from '../../../electronic-anthropology/map.js';
import {period,radius,lineStyles} from '../../../assets/players/electronic-anthropology.js';
import {art,num,WIDE,PAPER,LINE,INK,MUTED} from '../svg.mjs';

const name='electronic-anthropology';
const read=(/** @type {string} */ file)=>JSON.parse(readFileSync(new URL('../../../electronic-anthropology/data/'+file+'.json',import.meta.url),'utf8'));

export function build(){
  const data=read('network');
  data.layouts=read('layouts');
  data.organizations=organize(data,read('catalog'),read('focus'));
  const [core,adjacent,all]=['core','adjacent','all'].map(scope=>submit(data,{scope}));
  const groups=Object.values(causes);
  // Tenths of a pixel on the preview. Only the first two scopes share a fit.
  const nodes=all.nodes.map(({id,people,group,x,y})=>{
    const focus=adjacent.nodes[id];
    const tier=core.nodes[id].people?0:focus.people?1:2;
    return [tier,groups.indexOf(group),people,Math.round(x*1150),Math.round(-y*1150),
      ...(focus.people?[Math.round(focus.x*1280),Math.round(-focus.y*1280)]:[])];
  });
  // Outside the catalog, retain one of each node's strongest lines. The
  // 40,000-line projection otherwise merges into a single disk at tile size.
  const edges=lineStyles.map(()=>/** @type {number[]} */([]));
  const seen=new Set();
  for(const {a,b,weight} of all.edges.sort((l,r)=>r.weight-l.weight)){
    const level=Math.max(nodes[a][0],nodes[b][0]);
    if(level===2){
      if((nodes[a][0]!==2||seen.has(a)) && (nodes[b][0]!==2||seen.has(b)))continue;
      seen.add(a);seen.add(b);
    }
    const band=level===2?0:weight===1?1:weight<5?2:3;
    edges[band].push(a,b);
  }
  const counts=[core.count,adjacent.count,all.count];
  if(nodes.some(n=>n[1]<0||!n[2]))throw new Error('Missing cause or empty organization in preview');
  const colors=[palette(false),palette(true)];
  writeFileSync(new URL('../../../assets/cards/electronic-anthropology-motion.json',import.meta.url),
    JSON.stringify({nodes,edges,colors})+'\n');
  const path=(/** @type {number} */ id)=>num(nodes[id][5]/10)+' '+num(nodes[id][6]/10);
  const lines=edges.map((pairs,i)=>{
    let d='';
    for(let k=0;k<pairs.length;k+=2){
      const a=pairs[k],b=pairs[k+1];
      if(!nodes[a][0]&&!nodes[b][0])d+='M'+path(a)+'L'+path(b);
    }
    const [width,opacity]=lineStyles[i];
    return d?'<path d="'+d+'" fill="none" stroke="'+MUTED+'" stroke-width="'+width+'" opacity="'+opacity+'"/>':'';
  }).join('');
  const dots=nodes.filter(n=>!n[0]).map(([,group,people,,,x,y])=>
    '<circle cx="'+num(x/10)+'" cy="'+num(y/10)+'" r="'+num(radius(people,0),2)+'" class="g'+group+'"/>').join('');
  const labels=['Core','+ Adjacent','All'].map((text,i)=>
    '<text class="scope" x="'+[42,133,222][i]+'" y="210">'+text+' <tspan>'+counts[i].toLocaleString('en-US')+'</tspan></text>').join('');
  const css=colors[0].map((c,i)=>'& .g'+i+' {fill:'+c+'} :root[data-theme="dark"] & .g'+i+' {fill:'+colors[1][i]+'}').join('\n');
  return art({name,...WIDE,period,player:name,
    defs:'<pattern id="ea-grid" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r=".65" fill="'+LINE+'"/></pattern>',
    body:'<rect width="264" height="195" fill="url(#ea-grid)"/>'+
      '<g transform="translate(132 97)" class="player-still">'+lines+'<g stroke="'+PAPER+'" stroke-width=".55">'+dots+'</g></g>'+
      '<path d="M9 196H255" stroke="'+LINE+'"/><rect class="scope-mark" x="10" y="195" width="64" height="2.4" rx="1.2" fill="var(--primary)"/>'+labels,
    css:css+'\n& .scope{font:600 11px system-ui,sans-serif;text-anchor:middle;fill:'+INK+'} & .scope tspan{font-weight:450;fill:'+MUTED+'}'});
}
