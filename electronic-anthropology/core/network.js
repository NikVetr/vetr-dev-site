import {membership,causes} from './catalog.js';
// One time bucket per year. The last bucket also admits affiliations with no date.
export const FIRST = 2010;
export const LAST = 2026;
export const ALL = LAST + 1;
export const periods = Array.from({length: ALL - FIRST + 1}, (_, i) => FIRST + i);
export const periodName = (/** @type {number} */ year) =>
  year === ALL ? 'All years' : year === FIRST ? '≤ 2010' : String(year);

/** @typedef {[string,number,number,number,number[],number?,number?]} Family */
/** @typedef {{dataset:string,all:Record<string,number[][]>}} Layouts */
/** @typedef {{members:[number,number][],links:[number,number,number,number][]}} DayWindow */
/** @typedef {{nodes: Family[], patterns: number[][], organizations:ReturnType<typeof import('./catalog.js').organize>, beta:number, links:number[], groups:string[], dataset:string, version:number, core:number, layoutDataset?:string, layouts?:Layouts, days?:{last:number[],windows:DayWindow[]}}} Dataset */
/** @typedef {import('./catalog.js').Selection & {scope?:string, roles?:string|string[], excludeIndexed?:boolean, through?:number|'all', layout?:string, omit?:number[], commonDay?:boolean}} Request */
/** @typedef {{a:number,b:number,weight:number}} Link */
/** @typedef {[number,number,number,number,string,number]} Path */
/** @typedef {{dataset:string, paths:Path[]}} Overlay */
/** @typedef {ReturnType<typeof submit>} Graph */

export const roles = {
  all: [0,1,2,3], teamBoard: [0,1,2], team: [0,1], leadershipBoard: [1,2], leadership: [1], board: [2]
};

const roleNames=['staff','leadership','board','other'];

/** Accept individual selections as well as the named API presets.
 * @param {string|string[]} selection */
function roleLayers(selection){
  if(Array.isArray(selection)){
    const layers=[...new Set(selection)].map(name=>roleNames.indexOf(name));
    if(!layers.includes(-1))return layers.length===roleNames.length?roles.all:layers;
  }else if(typeof selection==='string' && Object.hasOwn(roles,selection)){
    return roles[/** @type {keyof typeof roles} */(selection)];
  }
  throw new Error('Unknown role filter.');
}

/** @param {string} layout */
export const spatialLayout=layout=>layout.endsWith('3') || layout==='smacofSphere';

/** @param {Dataset} data @param {Request} request */
export function criteria(data, request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('Expected a request object.');
  const {scope = 'adjacent', roles: role = 'all', excludeIndexed = false, through = 'all'} = request;
  if (Object.keys(request).some(k => !['scope','roles','through','excludeIndexed','layout','tiers','causes','kinds','omit','commonDay'].includes(k))) throw new Error('Unknown request field.');
  const {omit=[],commonDay=false}=request;
  if(typeof commonDay!=='boolean')throw new Error('commonDay must be a boolean.');
  if(!Array.isArray(omit) || omit.some(i=>!Number.isInteger(i)||!data.nodes[i]))throw new Error('Invalid organization omission.');
  const {entries,fit}=data.organizations;
  const included=membership(entries,scope,request);
  for(const id of omit)included[id]=false;
  const layers=roleLayers(role);
  if (typeof excludeIndexed !== 'boolean') throw new Error('excludeIndexed must be a boolean.');
  const year = through === 'all' ? ALL : through;
  if (through !== 'all' && (!Number.isInteger(year) || year < FIRST || year > LAST)) throw new Error('Choose 2010–2026 or all.');
  const first=(/** @type {number[]} */ selected)=>data.patterns.map(v=>
    Math.min(...selected.map(k=>v[k+(excludeIndexed?4:0)] || Infinity)));
  const starts=first(roles.all);
  const matches=layers===roles.all?starts:first(layers);
  // A role constrains the pair. Roster sizes still use all eligible records,
  // so a staff-only endpoint is visible and overlap fractions stay bounded.
  const since=(/** @type {number} */ a,/** @type {number} */ b)=>
    connectionYear(starts[a],starts[b],matches[a],matches[b]);
  const layout=request.layout??'smacof';
  const wide=scope==='all';
  const source=layout==='smacofSphere'?'smacof3':layout;
  const coords=wide?data.layouts?.all[source]:fit.focus[source];
  if (typeof source!=='string' || !/^(smacof3?|(force|tsne)[23])$/.test(source) ||
      (wide && data.layouts?.dataset!==(data.layoutDataset??data.dataset)) ||
      (!(wide && source==='smacof') && coords?.length!==(wide?entries.length:fit.ids.length)))
    throw new Error('Unknown or unavailable layout.');
  if(commonDay && !data.days?.windows[year-FIRST])throw new Error('Missing common-day data.');
  return {year, starts, since, layers, restricted:layers!==roles.all, excludeIndexed, included,wide,coords,layout,commonDay};
}

/** Earliest evidence of both affiliations and a matching role on either side.
 * @param {number} a @param {number} b @param {number} matchA @param {number} matchB */
export function connectionYear(a,b,matchA,matchB){
  return Math.max(a,b,Math.min(matchA,matchB));
}

/** Fixed attenuation from the retained sensitivity analysis. Each filtered graph is
 * a subgraph of the full reference graph, where beta times spectral radius is 0.5.
 * @param {number} n @param {Link[]} edges @param {number} beta */
function katz(n, edges, beta) {
  let values = new Float64Array(n).fill(1), next = new Float64Array(n);
  for (let step = 0; step < 100; step++) {
    next.fill(1);
    for (const {a,b,weight} of edges) {
      next[a] += beta * weight * values[b];
      next[b] += beta * weight * values[a];
    }
    let delta = 0;
    for (let i = 0; i < n; i++) delta = Math.max(delta, Math.abs(next[i]-values[i]));
    if (delta < 1e-12) return next;
    [values, next] = [next, values];
  }
  throw new Error('Katz centrality did not converge.');
}

/** @param {Dataset} data @param {Request} [request] */
export function submit(data, request = {}) {
  const {year,starts,since,included,wide,coords,layout,commonDay,layers} = criteria(data,request);
  const window=commonDay?data.days?.windows[year-FIRST]:undefined;
  const counts=window && new Map(window.members);
  const nodes = data.nodes.map(([name,,x,y,members],id) => {
    let people = 0;
    if(included[id] && counts)people=counts.get(id)??0;
    else if(included[id])for (let i=0;i<members.length;i+=2) {
      if (starts[members[i]] <= year) people += members[i+1];
    }
    const {entries,rows}=data.organizations;
    const entry=entries[id],row=wide?id:rows[id];
    const xyz=row<0?[0,0,0]:coords?coords[row]:[x,y];
    // The stored 3D SMACOF fit is centered. Keep each direction, discard radius.
    const norm=layout==='smacofSphere' && row>=0?Math.hypot(xyz[0],xyz[1],xyz[2]):1;
    if(!Number.isFinite(norm)||!norm)throw new Error('Cannot project organization '+id+' onto the sphere.');
    return {id, name, ...entry,included:included[id],group:causes[/** @type {keyof typeof causes} */(entry.causes[0])], x:xyz[0]/norm,y:xyz[1]/norm,z:(xyz[2]??0)/norm,
      people, degree:0, strength:0, katz:0};
  });
  /** @type {Link[]} */
  const edges = [];
  function add(/** @type {number} */ a,/** @type {number} */ b,/** @type {number} */ weight){
    const last = edges.at(-1);
    if (last && last.a===a && last.b===b) last.weight+=weight;
    else {
      edges.push({a,b,weight});
      nodes[a].degree++;
      nodes[b].degree++;
    }
    nodes[a].strength+=weight;
    nodes[b].strength+=weight;
  }
  if(window){
    const mask=layers.reduce((m,k)=>m|(1<<k),0);
    for(const [a,b,roles,count] of window.links)if(included[a] && included[b] && (mask&roles))add(a,b,count);
  }else{
    const v=data.links;
    for(let i=0;i<v.length;i+=5){
      const a=v[i],b=v[i+1];
      if(included[a] && included[b] && since(v[i+2],v[i+3])<=year)add(a,b,v[i+4]);
    }
  }
  const scores = katz(nodes.length,edges,data.beta);
  for (const node of nodes) node.katz = node.people ? scores[node.id] : 0;
  return {through:year===ALL?'all':year, layout, wide, nodes, edges, count:nodes.filter(n=>n.people>0).length};
}

/** With all roles, cosine similarity between binary membership vectors.
 * Filtered numerators retain the full eligible roster denominators.
 * @param {number} shared @param {number} left @param {number} right */
export function adjustedOverlap(shared,left,right){
  if(![shared,left,right].every(n=>Number.isInteger(n) && n>=0) || shared>Math.min(left,right))
    throw new Error('Invalid overlap counts.');
  return left && right?shared/Math.sqrt(left*right):null;
}

/** Unweighted shortest paths and local clustering on the current professional graph.
 * @param {Graph} graph @param {number} id */
export function neighborhood(graph,id) {
  if(!Number.isInteger(id)||!graph.nodes[id]?.people)throw new Error('Choose a represented organization.');
  /** @type {number[][]} */ const adjacent=graph.nodes.map(()=>[]);
  for(const {a,b} of graph.edges) {
    adjacent[a].push(b);
    adjacent[b].push(a);
  }
  const distance=new Int32Array(adjacent.length).fill(-1);
  distance[id]=0;
  const queue=[id];
  /** @type {number[]} */ const hops=[];
  let connected=0;
  for(const a of queue) {
    for(const b of adjacent[a]) {
      if(distance[b]<0){
        queue.push(b);
        const d=distance[b]=distance[a]+1;
        hops[d-1]=(hops[d-1]??0)+1;
      }
      if(a<b && distance[a]===1 && distance[b]===1)connected++;
    }
  }
  const degree=adjacent[id].length,possible=degree>1?degree*(degree-1)/2:0;
  return {hops,unreachable:graph.count-queue.length,connected,possible,clustering:possible?connected/possible:null};
}

/** @param {Dataset} data @param {Overlay} file */
export function validateOverlay(data,file) {
  const index = (/** @type {number} */ v, /** @type {number} */ n) => Number.isInteger(v) && v>=0 && v<n;
  if (file?.dataset !== data.dataset || !Array.isArray(file.paths) || !file.paths.length ||
      !file.paths.every(row => {
        if (!Array.isArray(row) || row.length!==6) return false;
        const [a,b,x,y,t,w]=row;
        return index(a,data.nodes.length) && index(b,data.nodes.length) && a<b &&
          index(x,data.patterns.length) && index(y,data.patterns.length) &&
          typeof t==='string' && /^[a-z_]{1,50}$/.test(t) && Number.isSafeInteger(w) && w>0;
      })) throw new Error('Choose the local relationship file for this dataset.');
  return file;
}

/** @param {string|string[]} kind @param {string} type */
export function includesType(kind,type){
  return Array.isArray(kind)?kind.includes(type):kind==='all'||kind===type;
}

/** Private disclosures do not date simultaneous service. Keep them out of
 * the professional metrics and every historical frame.
 * @param {Dataset} data @param {Overlay} file @param {Request} request @param {string|string[]} kind */
export function personalLinks(data,file,request,kind) {
  const {year,since,included}=criteria(data,request);
  /** @type {Link[]} */
  const edges=[];
  if (year !== ALL || request.commonDay) return edges;
  /** @type {Map<number,Link>} */
  const pairs=new Map();
  for (const [a,b,x,y,type,w] of file.paths) {
    if (!included[a] || !included[b] || since(x,y)>year || !includesType(kind,type)) continue;
    const key=a*included.length+b,link=pairs.get(key);
    if(link)link.weight+=w;
    else {
      const item={a,b,weight:w};
      edges.push(item);pairs.set(key,item);
    }
  }
  return edges;
}

/** First qualifying evidence at both ends, ordered from the chosen organization.
 * Exact years are retained even when the timeline folds them into the first frame.
 * @param {Dataset} data @param {Request} request @param {number} org */
export function timing(data,request,org){
  if(request.commonDay)throw new Error('Timing uses cumulative first records. Choose cumulative evidence.');
  const {year,starts,since,included}=criteria(data,request);
  if(!Number.isInteger(org) || !included[org])throw new Error('Choose an organization in this view.');
  /** @type {Map<number,Map<number,Map<number,number>>>} */
  const groups=new Map();
  const links=data.links;
  for(let i=0;i<links.length;i+=5){
    const a=links[i],b=links[i+1];
    if(a>org)break;
    if(!included[a] || !included[b] || (a!==org && b!==org))continue;
    const peer=org===a?b:a;
    const x=starts[links[i+(org===a?2:3)]],y=starts[links[i+(org===a?3:2)]];
    const date=since(links[i+2],links[i+3]);
    if(date>year)continue;
    const group=groups.get(peer)??new Map();
    const cell=x*(ALL+1)+y;
    const arrivals=group.get(cell)??new Map();
    const period=Math.max(FIRST,date);
    arrivals.set(period,(arrivals.get(period)??0)+links[i+4]);
    group.set(cell,arrivals);
    groups.set(peer,group);
  }
  return [...groups].map(([peer,cells])=>{
    const counts=[0,0,0,0];
    const years=[...cells].map(([key,entries])=>{
      const arrivals=[...entries].sort((a,b)=>a[0]-b[0]);
      const count=arrivals.reduce((n,[,v])=>n+v,0);
      const x=Math.floor(key/(ALL+1)),y=key%(ALL+1);
      const order=x===ALL || y===ALL?3:x<y?0:x===y?1:2;
      counts[order]+=count;
      return {x,y,count,order,arrivals};
    }).sort((a,b)=>Math.max(a.x,a.y)-Math.max(b.x,b.y)||a.x-b.x||a.y-b.y);
    return {peer,counts,years,total:counts.reduce((a,b)=>a+b,0)};
  }).sort((a,b)=>b.total-a.total||a.peer-b.peer);
}
