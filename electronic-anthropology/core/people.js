import {causes} from './catalog.js';
import {ALL,criteria} from './network.js';
import {firstMatch,personRoles,sharedDay} from './research.js';

/** @typedef {import('./network.js').Dataset} Dataset */
/** @typedef {import('./network.js').Request} Request */
/** @typedef {import('./research.js').Directory} Directory */
/** @typedef {ReturnType<typeof peopleMap>} PeopleMap */

// Pack roster groups largest first. Within each disk the golden angle keeps
// adjacent IDs apart. Only the anchor organization determines membership here.
/** @param {number[][]} groups @param {number} count */
function positions(groups,count){
  const points=Array.from({length:count},()=>({x:0,y:0,z:0}));
  /** @type {{x:number,y:number,r:number}[]} */ const disks=[];
  const angle=Math.PI*(3-Math.sqrt(5));
  let extent=1;
  for(const ids of groups.filter(g=>g.length).sort((a,b)=>b.length-a.length)){
    const r=Math.sqrt(ids.length)+.55;
    let x=0,y=0;
    // Try tangent placements on each existing disk, then keep the most central.
    let best=Infinity;
    for(const d of disks){
      for(let k=0;k<24;k++){
        const u=d.x+(d.r+r)*Math.cos(k*Math.PI/12),v=d.y+(d.r+r)*Math.sin(k*Math.PI/12);
        const norm=u*u+v*v;
        if(norm>=best || disks.some(p=>p!==d && (p.x-u)**2+(p.y-v)**2<(p.r+r)**2))continue;
        best=norm;x=u;y=v;
      }
    }
    if(disks.length && !Number.isFinite(best))throw new Error('Could not place roster disk.');
    disks.push({x,y,r});extent=Math.max(extent,Math.hypot(x,y)+r);
    ids.forEach((id,i)=>{
      points[id].x=x+Math.sqrt(i)*Math.cos(angle*i);
      points[id].y=y+Math.sqrt(i)*Math.sin(angle*i);
    });
  }
  for(const p of points){p.x*=.74/extent;p.y*=.74/extent;}
  return points;
}

/** Build one stable layout for a filtered organization set. The time slider
 * changes eligible memberships and links without reassigning people to disks.
 * @param {Dataset} data @param {Directory} directory @param {Request} request */
export function peopleLayout(data,directory,request={}){
  const filter=criteria(data,{...request,through:'all'});
  const lists=directory.people.map((_,i)=>personRoles(directory,filter,i));
  const groups=data.nodes.map(()=>/** @type {number[]} */([]));
  const sizes=new Uint32Array(groups.length);
  for(const list of lists)for(const org of list.keys())sizes[org]++;
  const anchors=lists.map((list,id)=>{
    let anchor=-1;
    for(const org of list.keys())if(anchor<0 || sizes[org]>sizes[anchor])anchor=org;
    if(anchor>=0)groups[anchor].push(id);
    return anchor;
  });
  const points=positions(groups,lists.length);
  const first=lists.map(list=>{
    let start=ALL;
    for(const rows of list.values())for(const row of rows)start=Math.min(start,row[2]);
    return start;
  });
  return {points,anchors,first};
}

/** Project eligible person–organization records. A role qualifies a pair at
 * the shared organization only. Repeated records never multiply that link.
 * @param {Dataset} data @param {Directory} directory @param {Request} request
 * @param {ReturnType<typeof peopleLayout>} layout */
export function peopleMap(data,directory,request={},layout=peopleLayout(data,directory,request)){
  const filter=criteria(data,request);
  const rosters=data.nodes.map(()=>/** @type {number[]} */([]));
  const nodes=directory.people.map(({name},id)=>{
    const affiliations=personRoles(directory,filter,id);
    const matches=new Set();
    for(const [org,rows] of affiliations){
      rosters[org].push(id);
      if(firstMatch(rows,filter.layers)<=filter.year)matches.add(org);
    }
    const anchor=layout.anchors[id], entry=data.organizations.entries[anchor];
    const group=causes[/** @type {keyof typeof causes} */(entry?.causes[0]??'unknown')];
    return {id,name,anchor,group,tier:entry?.tier??'unknown',...layout.points[id],affiliations,matches,
      people:affiliations.size,degree:0,strength:0};
  });
  /** @type {Map<number,import('./network.js').Link>} */ const pairs=new Map();
  rosters.forEach((ids,org)=>{
    for(let i=0;i<ids.length;i++){
      const a=ids[i],match=nodes[a].matches.has(org);
      for(let j=i+1;j<ids.length;j++){
        const b=ids[j];
        if(!match && !nodes[b].matches.has(org))continue;
        if(filter.commonDay && !sharedDay(nodes[a].affiliations.get(org)??[],nodes[b].affiliations.get(org)??[],filter.layers))continue;
        const key=a*nodes.length+b;
        const edge=pairs.get(key);
        if(edge)edge.weight++;
        else {
          pairs.set(key,{a,b,weight:1});
          nodes[a].degree++;nodes[b].degree++;
        }
        nodes[a].strength++;nodes[b].strength++;
      }
    }
  });
  return {nodes,edges:[...pairs.values()],count:nodes.filter(n=>n.people).length,minimum:1,
    commonDay:filter.commonDay,layers:filter.layers,
    layout:'people',wide:true,first:layout.first,through:request.through??'all'};
}

/** Reuse the projected pairs while moving the threshold. No unfiltered
 * links survive in the focused neighborhood or in the degree counts.
 * @param {PeopleMap} graph @param {number} minimum @param {number[]} [omit] */
export function filterPeople(graph,minimum,omit=[]){
  if(!Number.isSafeInteger(minimum)||minimum<1)throw new Error('Minimum must be a positive integer.');
  if(!Array.isArray(omit)||omit.some(i=>!Number.isInteger(i)||!graph.nodes[i]))throw new Error('Invalid person omission.');
  if(minimum===1 && !omit.length)return graph;
  const hidden=new Set(omit);
  const nodes=graph.nodes.map(node=>({...node,people:hidden.has(node.id)?0:node.people,degree:0,strength:0}));
  const edges=graph.edges.filter(({a,b,weight})=>{
    if(weight<minimum || !nodes[a].people || !nodes[b].people)return false;
    nodes[a].degree++;nodes[b].degree++;
    nodes[a].strength+=weight;nodes[b].strength+=weight;
    return true;
  });
  return {...graph,nodes,edges,minimum,count:nodes.filter(n=>n.people).length};
}

/** @param {PeopleMap} graph @param {number} a @param {number} b */
export function sharedOrganizations(graph,a,b){
  const left=graph.nodes[a],right=graph.nodes[b];
  if(!left || !right || a===b)throw new Error('Choose two different people.');
  if(!left.people || !right.people)return [];
  const shared=[...left.affiliations.keys()].filter(org=>right.affiliations.has(org) &&
    (left.matches.has(org)||right.matches.has(org)) &&
    (!graph.commonDay || sharedDay(left.affiliations.get(org)??[],right.affiliations.get(org)??[],graph.layers)));
  return shared.length>=graph.minimum?shared:[];
}
