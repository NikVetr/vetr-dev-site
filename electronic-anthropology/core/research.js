import {ALL,criteria,validateOverlay} from './network.js';

/** @typedef {import('./network.js').Dataset} Dataset */
/** @typedef {import('./network.js').Request} Request */
/** @typedef {{id:string,access:string,locator:string,dates:string,basis:string,support:string,limit:string}} Finding */
/** @typedef {Finding & {title:string,org:string,url:string,reason:string}} Review */
/** @typedef {{year:string,section:string,entity:string,basis:string,scope:string,status:string,omissions:string,entries:string[][],sources:string[]}} Roster */
/** @typedef {[person:number,layer:number,year:number,indexed:boolean,title:string,url:string,evidence?:Finding|{flag:string}]} Role */
/** @typedef {[url:string,tier:string,indexed:boolean,locator:string]} Citation */
/** @typedef {[first:number,second:number,type:string,status:string,indexed:boolean,url:string,sources?:Citation[],directions?:[string,boolean][]]} Disclosure */
/** @typedef {import('./network.js').Overlay & {names:string[], roles:Role[][], ties:Disclosure[],reviews?:Record<number,Review[]>,sections?:Record<number,Roster[]>}} Research */

/** @param {Dataset} data @param {string} token @param {ArrayBuffer} file
 * @returns {Promise<Research>} */
export async function decryptResearch(data,token,file) {
  if (!/^[\w-]{43}$/.test(token)) throw new Error('Invalid research link.');
  const raw=atob(token.replaceAll('-','+').replaceAll('_','/'));
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(raw,c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);
  const packed=await crypto.subtle.decrypt({
    name:'AES-GCM',iv:file.slice(0,12),additionalData:new TextEncoder().encode(data.dataset)
  },key,file.slice(12));
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const records=await new Response(stream).json();
  validateOverlay(data,records);
  if (records.roles?.length!==data.nodes.length || !records.names?.length || !records.ties?.length)
    throw new Error('Incomplete research records.');
  return records;
}

/** @param {Role} row @param {ReturnType<typeof criteria>} filter */
function qualifies([,layer,start,indexed],{year,layers,excludeIndexed}) {
  return start<=year && layers.includes(layer) && !(excludeIndexed && indexed);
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
    if(org>=filter.limit)continue;
    const valid=rows.filter(row=>qualifies(row,filter));
    if(valid.length)result.set(org,valid);
  }
  return result;
}

/** Project one person's observations onto the same organization pairs as the aggregate graph.
 * @param {Dataset} data @param {Directory} directory @param {Request} request
 * @param {number} id @param {string} kind */
export function tracePerson(data,directory,request,id,kind='all') {
  const filter=criteria(data,request);
  const {people,ties}=directory;
  if(!Number.isInteger(id)||!people[id])throw new Error('Unknown person.');
  const affiliations=(/** @type {number} */ person)=>personRoles(directory,filter,person);
  const roles=affiliations(id),nodes=new Set(roles.keys());
  const edges=[];
  for(const a of roles.keys()) for(const b of roles.keys()) if(a<b)edges.push({a,b,weight:1});
  /** @type {Map<number, import('./network.js').Link>} */ const pairs=new Map();
  const disclosures=[];
  if(filter.year===ALL && kind)for(const tie of ties){
    const [x,y,type]=tie;
    if((id!==x && id!==y) || (kind!=='all' && kind!==type))continue;
    const other=id===x?y:x,otherRoles=affiliations(other);
    disclosures.push({tie,other,otherRoles});
    for(const left of roles.keys())for(const right of otherRoles.keys()){
      if(left===right)continue;
      nodes.add(right);
      const a=Math.min(left,right),b=Math.max(left,right),key=a*filter.limit+b;
      const link=pairs.get(key)??{a,b,weight:0};
      link.weight++;
      pairs.set(key,link);
    }
  }
  return {id,roles,nodes,edges,paths:[...pairs.values()],disclosures};
}

/** A shared person is counted once. Retain every qualifying role as evidence.
 * For two organizations, orient each personal path from the selected one to its neighbor.
 * @param {Dataset} data @param {Research} records @param {Request} request
 * @param {number} a @param {number} [b] @param {string} [kind] */
export function inspectPeople(data,records,request,a,b=-1,kind='all') {
  const filter=criteria(data,request),{year,limit}=filter;
  if(a===b || b< -1)throw new Error('Choose a different second organization.');
  /** @param {number} id */
  function roster(id) {
    if(!Number.isInteger(id) || id<0 || id>=limit) throw new Error('Organization outside this view.');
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
  const people=[...left.keys()].filter(p=>!right||right.has(p))
    .sort((x,y)=>records.names[x].localeCompare(records.names[y]));
  /** @type {{tie:Disclosure,from:number,to:number}[]} */
  const paths=[];
  if (year===ALL && kind) for(const tie of records.ties) {
    const [x,y,type]=tie;
    if(kind!=='all' && type!==kind) continue;
    if(left.has(x) && (!right || right.has(y))) paths.push({tie,from:x,to:y});
    if(left.has(y) && (right?right.has(x):!left.has(x))) paths.push({tie,from:y,to:x});
  }
  return {people,left,right,paths};
}
