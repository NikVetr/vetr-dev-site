// Highest applicable tier wins. The registry is independent of roles and links.
export const tiers = {
  explicit:'1 · EA identity or service', origin:'2 · EA origins', comparison:'3 · Cross-cause comparison',
  adjacent:'Adjacent', unknown:'Unassessed'
};
export const causes = {
  community:'EA community', priorities:'Cause prioritization', ai:'Artificial intelligence',
  animals:'Animal welfare', health:'Global health & poverty', unknown:'Unassessed',
  risk:'Global risks', reasoning:'Reasoning & forecasting', climate:'Climate'
};
export const kinds = {
  community:'Community & infrastructure', group:'Geographic & campus groups',
  research:'Research & evaluation', funding:'Funding & giving', careers:'Careers & training',
  delivery:'Programs & advocacy', company:'Companies', program:'Hosted projects & funds', unknown:'Unassessed'
};
export const facets = {tiers,causes,kinds};
/** @typedef {{tier:string,causes:string[],kind:string,reason:string,source?:string}} Entry */
/** @typedef {{tiers?:string[],causes?:string[],kinds?:string[]}} Selection */
/** @typedef {{dataset:string,ids:number[],focus:Record<string,number[][]>}} Fit */
/** @type {Entry} */ const unknown={tier:'unknown',causes:['unknown'],kind:'unknown',reason:'No classification yet. This record may still be relevant to EA.'};

/** Bind compact layout rows to original family IDs, shared by every private and public table.
 * @param {{dataset:string,nodes:[string,...unknown[]][]}} data @param {Record<string,Entry>} catalog @param {Fit} fit */
export function organize(data,catalog,fit){
  const ids=fit.ids;
  if(data.dataset!==fit.dataset || ids.length!==Object.keys(catalog).length)throw new Error('Catalog layout mismatch.');
  const entries=data.nodes.map(([name])=>Object.hasOwn(catalog,name)?catalog[name]:unknown);
  const rows=new Int32Array(entries.length).fill(-1);
  let next=0;
  entries.forEach(({tier,kind,causes:areas,reason,source},i)=>{
    if(entries[i]===unknown)return;
    if(ids[next]!==i || tier==='unknown' || !Object.hasOwn(tiers,tier) || !Object.hasOwn(kinds,kind) ||
       !areas.length || !areas.every(area=>Object.hasOwn(causes,area)) || !reason || (source && !source.startsWith('https://')))
      throw new Error('Invalid catalog entry or layout order for '+data.nodes[i][0]);
    rows[i]=next++;
  });
  if(next!==ids.length)throw new Error('Catalog contains an unknown family.');
  return {entries,rows,fit};
}

/** @param {Entry} entry @param {string} scope */
export function inScope(entry,scope){
  return scope==='all' || (entry.tier!=='unknown' && (scope==='adjacent' || entry.tier!=='adjacent'));
}

/** @param {Entry[]} entries @param {string} scope @param {Selection} request */
export function membership(entries,scope,request){
  if(!['core','adjacent','all'].includes(scope))throw new Error('Choose core, adjacent or all for scope.');
  for(const key of /** @type {(keyof Selection)[]} */ (Object.keys(facets))){
    const values=request[key];
    if(values!==undefined && (!Array.isArray(values)||values.some(v=>typeof v!=='string'||!Object.hasOwn(facets[key],v))))
      throw new Error('Unknown organization filter for '+key+'.');
  }
  const {tiers,causes,kinds}=request;
  return entries.map(entry=>inScope(entry,scope) && (!tiers || tiers.includes(entry.tier))
    && (!kinds || kinds.includes(entry.kind)) && (!causes || entry.causes.some(c=>causes.includes(c))));
}
