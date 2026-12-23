import {ALL,submit} from './network.js';
import {inScope} from './catalog.js';

/** @typedef {import('./network.js').Dataset} Dataset */
/** @typedef {{observed:number,draws:number[]}} Simulation */
/** @typedef {{core:Simulation[],narrow:Simulation[]}} Comparison */
/** @typedef {{causes:Record<string,{within:number,total:number,mean:number,interval:number[]}>}} Causes */
/** @typedef {Record<string,Record<string,ReturnType<typeof fieldPair>['totals']>>} FieldCounts */
/** @typedef {{dataset:string,catalog:[number,string,string,string][],paths:{all:FieldCounts,work:FieldCounts},base:Causes & Comparison,type:Causes & Comparison,field:Comparison,both:Comparison,omit:Comparison,strict:Causes,dated:Causes}} Study */

/** @param {Dataset} data @param {Study} study */
export function checkStudy(data,study){
  const catalog=data.organizations.entries.flatMap((v,i)=>inScope(v,'adjacent')?[[i,v.tier,v.kind,v.causes[0]]]:[]);
  if(study.dataset!==data.dataset || JSON.stringify(study.catalog)!==JSON.stringify(catalog))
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

/** Three-year follow-up, restricted to organizations observed at the start.
 * @param {Dataset} data @param {{minimum?:number,sameCause?:boolean}} [options] */
export function followUp(data,{minimum=1,sameCause=false}={}){
  if(!Number.isInteger(minimum)||minimum<1)throw new Error('Choose a positive whole roster minimum.');
  const years=Array.from({length:13},(_,i)=>submit(data,{through:2014+i}));
  return years.slice(0,-3).map((g,i)=>{
    const active=g.nodes.filter(n=>n.people>=minimum);
    const counts=[{total:0,gained:0},{total:0,gained:0}];
    const weights=(/** @type {typeof g} */ frame)=>new Map(frame.edges.map(e=>[e.a*g.nodes.length+e.b,e.weight]));
    const before=weights(g),after=weights(years[i+3]);
    for(let a=0;a<active.length;a++)for(let b=a+1;b<active.length;b++){
      const x=active[a],y=active[b];
      if(sameCause && x.causes[0]!==y.causes[0])continue;
      const key=x.id*g.nodes.length+y.id;
      const n=before.get(key)??0, group=counts[n?1:0];
      group.total++;
      if((after.get(key)??0)>n)group.gained++;
    }
    return {year:2014+i,organizations:active.length,linked:counts[1],unlinked:counts[0]};
  });
}

/** Earliest usable year for each person's primary fields. Keep undated affiliations.
 * @param {Record<number,string>} fields
 * @param {Array<Array<[number,number,number,boolean,...unknown[]]>>} roles
 * @param {boolean} work */
export function fieldYears(fields,roles,work){
  /** @type {Map<number,Map<string,number>>} */
  const people=new Map();
  for(const [key,field] of Object.entries(fields)){
    for(const [person,role,year,indexed] of roles[Number(key)]){
      if(work && (role>1 || indexed))continue;
      const record=people.get(person)??new Map();
      record.set(field,Math.min(year,record.get(field)??ALL));
      people.set(person,record);
    }
  }
  return people;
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
