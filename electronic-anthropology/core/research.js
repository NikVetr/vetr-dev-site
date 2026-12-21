import {ALL,criteria,validateOverlay} from './network.js';

/** @typedef {import('./network.js').Dataset} Dataset */
/** @typedef {import('./network.js').Request} Request */
/** @typedef {[person:number,layer:number,year:number,indexed:boolean,title:string,url:string]} Role */
/** @typedef {[url:string,tier:string,indexed:boolean,locator:string]} Citation */
/** @typedef {[first:number,second:number,type:string,status:string,indexed:boolean,url:string,sources?:Citation[]]} Disclosure */
/** @typedef {import('./network.js').Overlay & {names:string[], roles:Role[][], ties:Disclosure[]}} Research */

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

/** A shared person is counted once. Retain every qualifying role as evidence.
 * For two organizations, orient each personal path from the selected one to its neighbor.
 * @param {Dataset} data @param {Research} records @param {Request} request
 * @param {number} a @param {number} [b] @param {string} [kind] */
export function inspectPeople(data,records,request,a,b=-1,kind='all') {
  const {year,layers,excludeIndexed,limit}=criteria(data,request);
  if(a===b || b< -1)throw new Error('Choose a different second organization.');
  /** @param {number} id */
  function roster(id) {
    if(!Number.isInteger(id) || id<0 || id>=limit) throw new Error('Organization outside this view.');
    /** @type {Map<number,Role[]>} */
    const result=new Map();
    for(const row of records.roles[id]) {
      const [person,layer,start,indexed]=row;
      if(start>year || !layers.includes(layer) || (excludeIndexed && indexed)) continue;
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
