// Highest applicable tier wins. The registry is independent of roles and links.
export const tiers = {
  explicit:'1 · EA identity or service', origin:'2 · EA origins', comparison:'3 · Cross-cause comparison',
  institutional:'Institutional tie', specialist:'Related work', unknown:'Unassessed',
  unclear:'Unresolved', outside:'Outside criteria'
};
export const causes = {
  community:'EA community', priorities:'Cause prioritization', ai:'Artificial intelligence',
  animals:'Animal welfare', health:'Health & development', unknown:'No assigned cause',
  risk:'Global risks', reasoning:'Reasoning & forecasting', climate:'Climate'
};
export const kinds = {
  community:'Community & infrastructure', group:'Geographic & campus groups',
  research:'Research & evaluation', funding:'Funding & giving', careers:'Careers & training',
  delivery:'Programs & advocacy', company:'Companies', program:'Hosted projects & funds', unknown:'No assigned type'
};
export const facets = {tiers,causes,kinds};
/** @typedef {{tier:string,causes:string[],kind:string,reason:string,source?:string,also?:string[],period?:string,host?:string}} Entry */
/** @typedef {{tiers?:string[],causes?:string[],kinds?:string[]}} Selection */
/** @typedef {{dataset:string,ids:number[],focus:Record<string,number[][]>}} Fit */
/** @type {Entry} */ const unknown={tier:'unknown',causes:['unknown'],kind:'unknown',reason:'No classification yet. This record may still be relevant to EA.'};

/** Bind compact layout rows to original family IDs, shared by every private and public table.
 * @param {{dataset:string,nodes:[string,...unknown[]][]}} data @param {Record<string,Entry>} catalog @param {Fit} fit */
export function organize(data,catalog,fit){
  const ids=fit.ids;
  if(data.dataset!==fit.dataset)throw new Error('Catalog layout mismatch.');
  const entries=data.nodes.map(([name])=>Object.hasOwn(catalog,name)?catalog[name]:unknown);
  const rows=new Int32Array(entries.length).fill(-1);
  let next=0,reviewed=0;
  entries.forEach(({tier,kind,causes:areas,reason,source,also=[]},i)=>{
    if(entries[i]===unknown)return;
    reviewed++;
    if(tier==='unknown' || !Object.hasOwn(tiers,tier) || !Object.hasOwn(kinds,kind) ||
       !areas.length || !areas.every(area=>Object.hasOwn(causes,area)) || !reason ||
       (source && !source.startsWith('https://')) || also.some(url=>!url.startsWith('https://')) ||
       (tier!=='explicit' && tier!=='unclear' && !source))
      throw new Error('Invalid catalog entry or layout order for '+data.nodes[i][0]);
    if(!inScope(entries[i],'adjacent'))return;
    if(ids[next]!==i)throw new Error('Catalog layout mismatch for '+data.nodes[i][0]);
    rows[i]=next++;
  });
  if(next!==ids.length || reviewed!==Object.keys(catalog).length)throw new Error('Catalog contains an unknown family.');
  return {entries,rows,fit};
}

/** @param {Entry} entry @param {string} scope */
export function inScope(entry,scope){
  const {tier}=entry;
  return scope==='all' || tier==='explicit' || tier==='origin' || tier==='comparison' ||
    (scope==='adjacent' && (tier==='institutional' || tier==='specialist'));
}

/** @param {Entry[]} entries @param {string} scope @param {Selection} request */
export function membership(entries,scope,request){
  if(!['core','adjacent','all'].includes(scope))throw new Error('Choose core, adjacent or all for scope.');
  for(const key of /** @type {(keyof Selection)[]} */ (Object.keys(facets))){
    const values=request[key];
    if(values!==undefined && (!Array.isArray(values)||values.some(v=>typeof v!=='string'||
       (!Object.hasOwn(facets[key],v) && !(key==='tiers' && v==='adjacent')))))
      throw new Error('Unknown organization filter for '+key+'.');
  }
  const {tiers,causes,kinds}=request;
  // The original API's combined filter still selects both adjacent subgroups.
  const levels=tiers?.includes('adjacent')?[...tiers,'institutional','specialist']:tiers;
  return entries.map(entry=>inScope(entry,scope) && (!levels || levels.includes(entry.tier))
    && (!kinds || kinds.includes(entry.kind)) && (!causes || entry.causes.some(c=>causes.includes(c))));
}
