import {el} from '../shared/dom.js';
import {inspectPeople} from './core/research.js';
import {ALL} from './core/network.js';

/** @typedef {import('./core/research.js').Research} Research */
/** @typedef {import('./core/research.js').Role} Role */
/** @typedef {import('./core/network.js').Dataset} Dataset */
/** @typedef {import('./core/network.js').Request} Request */

/** @param {string} url @param {string} text */
function source(url,text) {
  return /^https?:\/\//i.test(url) ? el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},[text+' ↗']) : el('span',{},[text]);
}

/** @param {string} org @param {Role[]} rows */
function evidence(org,rows) {
  const list=el('div',{class:'evidence'},[el('strong',{},[org])]);
  for (const [,layer,year,indexed,title,url] of rows.toSorted((a,b)=>a[2]-b[2])) {
    const when=year===ALL?'Undated':'By '+year;
    const role=['Staff','Leadership','Board','Other'][layer];
    list.append(el('div',{},[title]),el('small',{},[role+' · '+when+' · ',source(url,indexed?'Index only':'Source')]));
  }
  return list;
}

/** @param {HTMLElement} box @param {Dataset} data @param {Research} records
 * @param {Request} request @param {number} a @param {number} b @param {string} kind
 * @param {boolean} personal */
export function showRecords(box,data,records,request,a,b,kind,personal) {
  const {people,left,right,paths}=inspectPeople(data,records,request,a,b,kind);
  const org=data.nodes[a][0],other=b>=0?data.nodes[b][0]:'';
  const list=el('div',{class:'records'});
  if(personal) {
    box.append(el('p',{class:'note'},['Disclosures can be historical. Current status is unknown. '+
      (b<0?'The first person has a role here.':'Each person has a role at the organization shown.')]));
    for(const {tie,from,to} of paths) {
      const [, ,type,status,indexed,url]=tie;
      const label=(status==='former'?'Former · ':status.startsWith('historical')?'Historical · ':'')+type.replaceAll('_',' ');
      const detail=el('details',{},[
        el('summary',{},[el('b',{},[records.names[from]+' & '+records.names[to]]),el('small',{class:'tie'},[label])]),
        source(url,indexed?'Disclosure · index only':'Disclosure source'),
        evidence(org,left.get(from)??[])
      ]);
      const otherRoles=(right??left).get(to);
      if(otherRoles) detail.append(evidence(other||org,otherRoles));
      list.append(detail);
    }
    if(!paths.length)list.textContent='No disclosures for this selection.';
  } else {
    box.append(el('p',{class:'note'},[people.length+(b>=0?' shared':' recorded')+
      (people.length===1?' person':' people')+'. Open a name for roles and sources. Dates show evidence, not necessarily hiring.']));
    const more=el('button',{},['Show more people']);
    let count=0;
    function append() {
      for(const p of people.slice(count,count+30)) {
        const roles=left.get(p)??[], otherRoles=right?.get(p);
        const detail=el('details',{},[el('summary',{},[
          el('b',{},[records.names[p]]),el('small',{},[roles[0][4]+(otherRoles?' · '+otherRoles[0][4]:'')])
        ])]);
        detail.ontoggle=()=>{
          if(!detail.hasAttribute('open') || detail.children.length>1)return;
          detail.append(evidence(org,roles));
          if(otherRoles)detail.append(evidence(other,otherRoles));
        };
        list.append(detail);
      }
      count+=30;
      more.hidden=count>=people.length;
    }
    append();more.onclick=append;
    box.append(list,more);
    return;
  }
  box.append(list);
}
