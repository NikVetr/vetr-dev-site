import {ALL,FIRST} from './network.js';

/** Count connected components, including singletons, and the unordered
 * pairs that can reach one another by any number of professional links.
 * @param {{nodes:{people:number}[],edges:{a:number,b:number}[]}} graph */
export function connectivity({nodes,edges}){
  const parent=nodes.map((_,i)=>i);
  const size=nodes.map(n=>Number(n.people>0));
  function root(/** @type {number} */ i){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  }
  for(const {a,b} of edges){
    let i=root(a),j=root(b);
    if(i===j)continue;
    if(size[i]<size[j])[i,j]=[j,i];
    parent[j]=i;size[i]+=size[j];size[j]=0;
  }
  let count=0,largest=0,components=0,isolated=0,reachable=0;
  for(const n of size)if(n){
    count+=n;components++;largest=Math.max(largest,n);
    if(n===1)isolated++;
    reachable+=n*(n-1)/2;
  }
  return {count,links:edges.length,largest,components,isolated,reachable};
}

/** Fixed archive denominators prevent an evidence filter from inflating
 * its own coverage. Each family counts each recorded person once.
 * @param {import('./network.js').Dataset} data */
export function evidenceCoverage(data){
  const support=data.days;
  if(!support || support.last.length!==data.nodes.length)throw new Error('Missing evidence coverage data.');
  const supported=new Map(support.windows[ALL-FIRST].members);
  return data.nodes.map((node,i)=>{
    const members=node[4];
    let total=0,dated=0,beyond=0;
    for(let j=0;j<members.length;j+=2){
      const years=data.patterns[members[j]],count=members[j+1];
      total+=count;
      if(years.slice(0,4).some(y=>y>0 && y<ALL))dated+=count;
      if(years.slice(4).some(Boolean))beyond+=count;
    }
    const days=supported.get(i)??0;
    if(!total || days>Math.min(dated,beyond))throw new Error('Invalid coverage counts for '+node[0]);
    return {total,dated,beyond,days,last:support.last[i]};
  });
}
