import {ALL,submit} from './network.js';
import {inScope} from './catalog.js';

/** @typedef {import('./network.js').Dataset} Dataset */
/** @typedef {{observed:number,draws:number[]}} Simulation */
/** @typedef {{observed:number,mean:number,interval:number[]}} Summary */
/** @typedef {{core:Simulation[],narrow:Simulation[],strength:Record<'core'|'narrow',(Summary & {minimum:number})[]>}} Comparison */
/** @typedef {{causes:Record<string,{within:number,total:number,mean:number,interval:number[]}>,weighting:Summary[],concentration:{multiple:number,frequent:number,counts:number}}} Causes */
/** @typedef {Record<string,Record<string,ReturnType<typeof pathComparison>['totals']>>} FieldCounts */
/** @typedef {'all'|'board'|'staff'|'work'} RoleSample */
/** @typedef {{dataset:string,catalog:[number,string,string,string][],tags:Record<number,string[]>,paths:Record<RoleSample,FieldCounts>,wider:Record<RoleSample,FieldCounts>,base:Causes & Comparison,type:Causes & Comparison,field:Comparison,both:Comparison,omit:Comparison,strict:Causes,dated:Causes}} Study */

/** @param {Dataset} data @param {Study} study */
export function checkStudy(data,study){
  const catalog=data.organizations.entries.flatMap((v,i)=>inScope(v,'adjacent')?[[i,v.tier,v.kind,v.causes[0]]]:[]);
  const tags=Object.fromEntries(catalog.map(([id])=>[id,data.organizations.entries[Number(id)].causes]));
  if(study.dataset!==data.dataset || JSON.stringify(study.catalog)!==JSON.stringify(catalog) ||
     JSON.stringify(study.tags)!==JSON.stringify(tags))
    throw new Error('The research sample and map have different versions. Reload to get matching files.');
  for(const model of [study.base,study.type,study.field,study.both,study.omit]){
    for(const rows of [model.core,model.narrow]){
      if(rows.length!==3 || rows.some(row=>row.draws.length!==500 ||
        row.draws.some((n,i,a)=>!Number.isInteger(n)||n<0||(i>0&&n<a[i-1]))))
        throw new Error('Incomplete simulation results.');
    }
  }
  return study;
}

/** @param {Simulation} row */
export function distribution({draws,observed}){
  // Same linear quantile definition as the offline analysis.
  const quantile=(/** @type {number} */ p)=>{
    const index=p*(draws.length-1),lo=Math.floor(index);
    return draws[lo]+(draws[lo+1]-draws[lo])*(index-lo);
  };
  return {observed,mean:draws.reduce((sum,n)=>sum+n,0)/draws.length,low:quantile(.025),high:quantile(.975)};
}

/** @typedef {{minimum?:number,sameCause?:boolean}} Eligibility */
/** @param {Dataset} data @param {Eligibility} [options] */
export function followUp(data,options){
  return timingWindows(data,options).map(({year,organizations,linked,unlinked})=>({year,organizations,linked,unlinked}));
}

const counts=()=>({linked:{total:0,gained:0},unlinked:{total:0,gained:0}});
/** Weight both rates by the mix of linked pairs in cells with both groups.
 * @param {Map<string,ReturnType<typeof counts>>} cells */
function standardize(cells){
  let groups=0,linked=0,gained=0,unlinked=0,expected=0;
  for(const {linked:a,unlinked:b} of cells.values()){
    if(!a.total || !b.total)continue;
    groups++;
    linked+=a.total;gained+=a.gained;unlinked+=b.total;
    expected+=a.total*b.gained/b.total;
  }
  return groups?{groups,linked,unlinked,linkedRate:gained/linked,unlinkedRate:expected/linked}:null;
}

/** Three-year follow-up, restricted to organizations observed at the start.
 * @param {Dataset} data @param {Eligibility} [options] */
export function timingWindows(data,{minimum=1,sameCause=false}={}){
  if(!Number.isInteger(minimum)||minimum<1)throw new Error('Choose a positive whole roster minimum.');
  if(!Number.isInteger(data.core))throw new Error('Missing original research sample size.');
  const band=(/** @type {number} */ n)=>[1,4,9,19,49,Infinity].findIndex(limit=>n<=limit);
  const years=Array.from({length:13},(_,i)=>submit(data,{through:2014+i}));
  return years.slice(0,-3).map((g,i)=>{
    const active=g.nodes.filter(n=>n.people>=minimum);
    const totals=counts(),coverage=[counts(),counts(),counts()];
    /** @type {Map<string,ReturnType<typeof counts>>[]} */
    const groups=[new Map(),new Map(),new Map()];
    const weights=(/** @type {typeof g} */ frame)=>new Map(frame.edges.map(e=>[e.a*g.nodes.length+e.b,e.weight]));
    const before=weights(g),after=weights(years[i+3]);
    for(let a=0;a<active.length;a++)for(let b=a+1;b<active.length;b++){
      const x=active[a],y=active[b];
      const same=x.causes[0]===y.causes[0];
      if(sameCause && !same)continue;
      const key=x.id*g.nodes.length+y.id;
      const n=before.get(key)??0, group=n?'linked':'unlinked';
      const gained=Number((after.get(key)??0)>n);
      const small=Math.min(x.people,y.people),large=Math.max(x.people,y.people);
      const profiles=Number(x.id<data.core)+Number(y.id<data.core);
      const bands=[band(small),band(large),same].join('/');
      const keys=[bands,[small,large,same].join('/'),bands+'/'+profiles];
      const rows=[totals,coverage[profiles]];
      groups.forEach((map,j)=>{
        let cell=map.get(keys[j]);
        if(!cell)map.set(keys[j],cell=counts());
        rows.push(cell);
      });
      for(const row of rows){
        row[group].total++;
        row[group].gained+=gained;
      }
    }
    const [bands,exact,research]=groups.map(standardize);
    return {year:2014+i,organizations:active.length,...totals,coverage,bands,exact,research};
  });
}

/** @param {import('./network.js').Graph} graph @param {number[]} ids */
export function lineageCounts(graph,ids){
  const selected=new Set(ids);
  const groups=Array.from({length:3},()=>({pairs:0,shared:0,repeats:0}));
  for(const {a,b,weight} of graph.edges){
    if(!inScope(graph.nodes[a],'core') || !inScope(graph.nodes[b],'core'))continue;
    const item=groups[Number(selected.has(a))+Number(selected.has(b))];
    item.pairs++;item.shared+=weight;item.repeats+=weight-1;
  }
  return groups;
}

/** Earliest usable year for each person's fields. Keep undated affiliations.
 * @param {Record<number,string>} fields
 * @param {Array<Array<[number,number,number,boolean,...unknown[]]>>} roles
 * @param {boolean} work */
export function fieldYears(fields,roles,work){
  return fieldRecords(fields,roles,work?1:3,work).people;
}

/** @param {Record<number,string>} fields @param {Parameters<typeof fieldYears>[1]} roles
 * @param {number} maxRole @param {boolean} excludeIndexed @param {string} [first] */
function fieldRecords(fields,roles,maxRole,excludeIndexed,first){
  /** @type {Map<number,Map<string,number>>} */
  const people=new Map();
  /** @type {Map<number,string|null>} */
  const sole=new Map();
  for(const [key,field] of Object.entries(fields)){
    for(const [person,role,year,indexed] of roles[Number(key)]){
      if(role>maxRole || (excludeIndexed && indexed))continue;
      if(field===first){
        const prior=sole.get(person);
        sole.set(person,prior===undefined||prior===key?key:null);
      }
      const record=people.get(person)??new Map();
      record.set(field,Math.min(year,record.get(field)??ALL));
      people.set(person,record);
    }
  }
  return {people,sole};
}

/** @param {ReturnType<typeof fieldYears>} people @param {string} a @param {string} b */
export function fieldPair(people,a,b){
  if(a===b)throw new Error('Choose two different causes.');
  const totals={people:0,first:0,second:0,tied:0,undated:0};
  const matches=[];
  for(const [person,years] of people){
    const x=years.get(a),y=years.get(b);
    if(!x)continue;
    totals.people++;
    if(!y)continue;
    const order=x===ALL||y===ALL?'undated':x<y?'first':x>y?'second':'tied';
    totals[order]++;
    matches.push({person,x,y,order});
  }
  return {totals,matches};
}

/** An organization can supply at most one side. Under the wider rule, exclude dual-tag
 * organizations before deriving the denominator, dates and distinct people for this pair.
 * @param {Record<number,string[]>} tags
 * @param {Parameters<typeof fieldYears>[1]} roles
 * @param {string} a @param {string} b @param {RoleSample} sample @param {boolean} wider */
export function pathComparison(tags,roles,a,b,sample,wider){
  const fields=Object.fromEntries(Object.entries(tags).flatMap(([id,areas])=>{
    const selected=wider?areas:areas.slice(0,1);
    const x=selected.includes(a),y=selected.includes(b);
    return x===y?[]:[[id,x?a:b]];
  }));
  const maxRole={all:3,board:2,staff:1,work:1}[sample];
  if(maxRole===undefined)throw new Error('Unknown role sample.');
  const {people,sole}=fieldRecords(fields,roles,maxRole,sample==='work',a);
  const {totals,matches}=fieldPair(people,a,b);
  const missingFirst=matches.filter(row=>row.x===ALL && row.y!==ALL).length;
  const missingSecond=matches.filter(row=>row.y===ALL && row.x!==ALL).length;
  // Dropping an organization loses a shared person only if it is their sole
  // qualifying affiliation on this side. The reversed comparison covers the other side.
  /** @type {Map<string,number>} */
  const losses=new Map();
  for(const {person} of matches){
    const id=sole.get(person);
    if(id)losses.set(id,(losses.get(id)??0)+1);
  }
  const maxLoss=Math.max(0,...losses.values());
  return {totals:{...totals,missingFirst,missingSecond,maxLoss},matches};
}
