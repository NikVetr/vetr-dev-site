import {ALL,FIRST,connectionYear,criteria,includesType,validateOverlay} from './network.js';

/** @typedef {import('./network.js').Dataset} Dataset */
/** @typedef {import('./network.js').Request} Request */
/** @typedef {{id:string,access:string,locator:string,dates:string,basis:string,support:string,limit:string}} Finding */
/** @typedef {Finding & {title:string,org:string,url:string,reason:string}} Review */
/** @typedef {{year:string,section:string,entity:string,basis:string,scope:string,status:string,omissions:string,entries:string[][],sources:string[]}} Roster */
/** @typedef {[person:number,layer:number,year:number,indexed:boolean,title:string,url:string,evidence?:Finding|{flag:string}|null,days?:[string,string]]} Role */
/** @typedef {[url:string,tier:string,indexed:boolean,locator:string]} Citation */
/** @typedef {[first:number,second:number,type:string,status:string,indexed:boolean,url:string,sources?:Citation[],directions?:[string,boolean][]]} Disclosure */
/** @typedef {{items:Record<string,string>[],sources:Record<string,Record<string,string>>,orgs:Record<number,number[]>,people:Record<number,number[]>}} Reports */
/** @typedef {import('./network.js').Overlay & {names:string[], roles:Role[][], daySupport?:boolean, ties:Disclosure[],reviews?:Record<number,Review[]>,sections?:Record<number,Roster[]>,reports?:Reports,leadership?:Record<number,{roles:string,checked:string,url:string}>}} Research */

/** @param {Dataset} data @param {string} password @param {ArrayBuffer} file
 * @returns {Promise<Research>} */
export async function decryptResearch(data,password,file) {
  if(!password || file.byteLength<=44)throw new Error('Missing password or incomplete file.');
  const utf8=new TextEncoder();
  const material=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({
    name:'PBKDF2',salt:file.slice(0,16),iterations:1_200_000,hash:'SHA-256'
  },material,{name:'AES-GCM',length:256},false,['decrypt']);
  const packed=await crypto.subtle.decrypt({
    name:'AES-GCM',iv:file.slice(16,28),additionalData:utf8.encode(data.dataset)
  },key,file.slice(28));
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const records=await new Response(stream).json();
  validateOverlay(data,records);
  if (records.roles?.length!==data.nodes.length || !records.names?.length || !records.ties?.length)
    throw new Error('Incomplete research records.');
  return records;
}

/** @param {Role} row @param {ReturnType<typeof criteria>} filter */
function qualifies([,,start,indexed,,,,days],{year,excludeIndexed,commonDay}) {
  if(commonDay)return !!days && !indexed && (year===ALL ||
    (Number(days[0].slice(0,4))<=year && (year===FIRST || Number(days[1].slice(0,4))>=year)));
  return start<=year && !(excludeIndexed && indexed);
}

/** Both lists have already been restricted to the requested window. An
 * overlapping pair of intervals must therefore also intersect that window.
 * Return one supporting pair for inspection, including the matching role.
 * @param {Role[]} left @param {Role[]} right @param {number[]} layers
 * @returns {[Role,Role]|undefined} */
export function sharedDay(left,right,layers){
  for(const a of left)for(const b of right){
    const x=a[7],y=b[7];
    if(x && y && x[0]<=y[1] && y[0]<=x[1] && (layers.includes(a[1])||layers.includes(b[1])))return [a,b];
  }
}

/** @param {Role[]} rows @param {number[]} layers */
export function firstMatch(rows,layers){
  let first=Infinity;
  for(const row of rows)if(layers.includes(row[1]))first=Math.min(first,row[2]);
  return first;
}

/** @param {string} text */
export function searchKey(text) {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

/** Keep the reverse index in the unlocked session, including names without a roster.
 * @param {Research} records */
export function indexPeople(records) {
  const people=records.names.map(name=>({name,key:searchKey(name),roles:/** @type {Map<number,Role[]>} */(new Map())}));
  records.roles.forEach((rows,org)=>{
    for(const row of rows) {
      const {roles}=people[row[0]];
      const list=roles.get(org)??[];
      list.push(row);
      roles.set(org,list);
    }
  });
  return {people,ties:records.ties,reviews:records.reviews};
}
/** @typedef {ReturnType<typeof indexPeople>} Directory */
/** @typedef {ReturnType<typeof tracePerson>} Trace */

/** @param {Directory} directory @param {ReturnType<typeof criteria>} filter @param {number} person */
export function personRoles(directory,filter,person){
  /** @type {Map<number,Role[]>} */ const result=new Map();
  for(const [org,rows] of directory.people[person].roles) {
    if(!filter.included[org])continue;
    const valid=rows.filter(row=>qualifies(row,filter));
    if(valid.length)result.set(org,valid);
  }
  return result;
}

/** Project one person's observations onto the same organization pairs as the aggregate graph.
 * @param {Dataset} data @param {Directory} directory @param {Request} request
 * @param {number} id @param {string|string[]} kind */
export function tracePerson(data,directory,request,id,kind='all') {
  const filter=criteria(data,request);
  const {people,ties}=directory;
  if(!Number.isInteger(id)||!people[id])throw new Error('Unknown person.');
  const affiliations=(/** @type {number} */ person)=>personRoles(directory,filter,person);
  const all=affiliations(id);
  const matches=(/** @type {Role[]} */ rows)=>firstMatch(rows,filter.layers)<=filter.year;
  const roles=new Map([...all].filter(([,rows])=>matches(rows)));
  const edges=[];
  for(const [a,left] of all)for(const [b,right] of all){
    if(a>=b || !(matches(left)||matches(right)))continue;
    if(filter.commonDay && !sharedDay(left,right,filter.layers))continue;
    edges.push({a,b,weight:1});
    roles.set(a,left);roles.set(b,right);
  }
  const nodes=new Set(roles.keys());
  /** @type {Map<number, import('./network.js').Link>} */ const pairs=new Map();
  const disclosures=[];
  if(!filter.commonDay && filter.year===ALL && kind)for(const tie of ties){
    const [x,y,type]=tie;
    if((id!==x && id!==y) || !includesType(kind,type))continue;
    const other=id===x?y:x,otherRoles=affiliations(other);
    if(filter.restricted && ![...all.values(),...otherRoles.values()].some(matches))continue;
    for(const [left,source] of all)for(const [right,target] of otherRoles){
      if(left===right || !(matches(source)||matches(target)))continue;
      roles.set(left,source);
      nodes.add(left);nodes.add(right);
      const a=Math.min(left,right),b=Math.max(left,right),key=a*filter.included.length+b;
      const link=pairs.get(key)??{a,b,weight:0};
      link.weight++;
      pairs.set(key,link);
    }
    if(filter.restricted && ![...all.values()].some(matches)){
      for(const [org,rows] of otherRoles)if(!matches(rows))otherRoles.delete(org);
    }
    disclosures.push({tie,other,otherRoles});
  }
  return {id,roles,nodes,edges,paths:[...pairs.values()],disclosures};
}

/** A shared person is counted once. Retain every qualifying role as evidence.
 * For two organizations, orient each personal path from the selected one to its neighbor.
 * @param {Dataset} data @param {Research} records @param {Request} request
 * @param {number} a @param {number} [b] @param {string|string[]} [kind] */
export function inspectPeople(data,records,request,a,b=-1,kind='all') {
  const filter=criteria(data,request),{year,included}=filter;
  if(a===b || b< -1)throw new Error('Choose a different second organization.');
  /** @param {number} id */
  function roster(id) {
    if(!Number.isInteger(id) || !included[id]) throw new Error('Organization outside this view.');
    /** @type {Map<number,Role[]>} */
    const result=new Map();
    for(const row of records.roles[id]) {
      const [person]=row;
      if(!qualifies(row,filter)) continue;
      const list=result.get(person)??[];
      list.push(row);
      result.set(person,list);
    }
    return result;
  }
  const left=roster(a),right=b<0?null:roster(b);
  /** @type {Map<number,number>} */ const arrivals=new Map();
  const people=[...left.keys()].filter(id=>{
    if(!right)return true;
    const x=left.get(id)??[],y=right.get(id);
    if(!y)return false;
    if(filter.commonDay){
      const match=sharedDay(x,y,filter.layers);
      if(!match)return false;
      left.set(id,[match[0]]);right.set(id,[match[1]]);
      return true;
    }
    const date=connectionYear(Math.min(...x.map(r=>r[2])),Math.min(...y.map(r=>r[2])),
      firstMatch(x,filter.layers),firstMatch(y,filter.layers));
    if(date>year)return false;
    arrivals.set(id,Math.max(FIRST,date));
    return true;
  }).sort((x,y)=>records.names[x].localeCompare(records.names[y]));
  /** @type {{tie:Disclosure,from:number,to:number}[]} */
  const paths=[];
  // A single organization can also have disclosures with no second roster.
  // When filtering those, look for a matching counterpart in this scope.
  const elsewhere=new Set();
  if(!filter.commonDay && !right && year===ALL && kind && filter.restricted){
    for(let i=0;i<records.roles.length;i++)if(included[i] && i!==a)for(const row of records.roles[i]){
      if(qualifies(row,filter) && filter.layers.includes(row[1]))elsewhere.add(row[0]);
    }
  }
  /** @param {number} from @param {number} to */
  function connects(from,to){
    const source=left.get(from);
    if(!source)return false;
    const match=firstMatch(source,filter.layers)<=year;
    if(!right)return !filter.restricted || match || elsewhere.has(to);
    const target=right.get(to);
    return target && (match || firstMatch(target,filter.layers)<=year);
  }
  if (!filter.commonDay && year===ALL && kind) for(const tie of records.ties) {
    const [x,y,type]=tie;
    if(!includesType(kind,type)) continue;
    const forward=connects(x,y);
    if(forward)paths.push({tie,from:x,to:y});
    if((right || !forward) && connects(y,x))paths.push({tie,from:y,to:x});
  }
  return {people,left,right,paths,arrivals};
}
