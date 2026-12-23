import {el} from '../shared/dom.js';
import {causes,facets,inScope,kinds,tiers} from './core/catalog.js';

/** @typedef {{name:string,url:string,note?:string,sources?:string[]} & (
 * {match:'exact'|'variant'|'nested',id:number} |
 * {match:'absent',local:string,unit:string,tier:keyof typeof tiers,related?:number}
 * )} Listing */
/** @typedef {{name:string,url:string,rows:Listing[]}} Directory */
/** The independent sample includes funds and programs with no roster. Keep
 * these outside the graph and count listings, including repeats.
 * @param {{dataset:string,checked:string,groups:Directory[]}} sample
 * @param {import('./core/network.js').Dataset} data
 * @param {HTMLElement} summary @param {HTMLElement} container */
export function directoryCheck(sample,data,summary,container){
  if(sample.dataset!==data.dataset)throw new Error('Directory archive mismatch.');
  const rows=sample.groups.flatMap(g=>g.rows);
  const absent=rows.filter(row=>row.match==='absent');
  const units=new Map(absent.map(row=>[row.local,row.unit]));
  const institutions=[...units.values()].filter(unit=>unit==='institution').length;
  const nested=rows.filter(row=>row.match==='nested').length;
  summary.textContent='We selected '+rows.length+' directory listings before comparing names with the archive on '+sample.checked+'. '+
    (rows.length-absent.length-nested)+' matched a graph record and '+nested+' appeared under another record. '+
    absent.length+' had no match. After removing repeat listings, that leaves '+institutions+' institutions and '+
    (units.size-institutions)+' funds or hosted programs. The sample covers selected fields and years. It cannot estimate overall coverage.';
  const link=(/** @type {string} */ url,/** @type {string} */ name)=>{
    if(!url.startsWith('https://'))throw new Error('Invalid directory URL.');
    return el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},[name+' ↗']);
  };
  for(const group of sample.groups){
    const counts=Object.entries({exact:'exact',variant:'other names',nested:'under a parent',absent:'unmatched'})
      .map(([key,label])=>group.rows.filter(row=>row.match===key).length+' '+label).join(' · ');
    const list=el('ul');
    for(const row of group.rows){
      let status;
      if(row.match==='absent'){
        if(!row.local || !row.unit || !tiers[row.tier])throw new Error('Invalid directory unit for '+row.name);
        status='Unmatched · '+row.unit+' · '+tiers[row.tier];
      }else{
        const match=data.nodes[row.id]?.[0];
        if(!match || (row.match==='exact' && row.name!==match))throw new Error('Invalid directory match for '+row.name);
        status=row.match==='exact'?'Exact match':(row.match==='nested'?'Recorded under ':'Other name · ')+match;
      }
      const item=el('li',{},[link(row.url,row.name),el('small',{},[status])]);
      if(row.match==='absent' && row.related!==undefined){
        const name=data.nodes[row.related]?.[0];
        if(!name)throw new Error('Unknown related record for '+row.name);
        item.append(el('small',{},['Related record · '+name]));
      }
      if(row.note)item.append(el('small',{},[row.note]));
      if(row.sources?.length)item.append(el('small',{},row.sources.flatMap((url,i)=>[
        i?' · ':'',link(url,new URL(url).hostname.replace(/^www\./,''))
      ])));
      list.append(item);
    }
    const missing=document.createElement('input');
    missing.type='checkbox';
    missing.onchange=()=>group.rows.forEach((row,i)=>{
      list.children[i].toggleAttribute('hidden',missing.checked && row.match!=='absent');
    });
    container.append(el('details',{},[el('summary',{},[group.name,el('small',{},[counts])]),
      el('p',{},[link(group.url,'Directory source')]),el('label',{class:'check'},[missing,'Show unmatched listings only']),list]));
  }
}

/** @typedef {import('./core/catalog.js').Selection} Selection */
/** @typedef {import('./core/catalog.js').Entry} Entry */
/** @param {Record<string,string>} labels @param {string} key */
const label=(labels,key)=>labels[key];

/** @param {HTMLElement} box @param {Entry} entry */
export function classification(box,entry){
  box.replaceChildren(el('summary',{},[label(tiers,entry.tier)]));
  if(entry.kind!=='unknown'){
    box.append(el('p',{},[label(kinds,entry.kind),' · ',entry.causes.map(area=>label(causes,area)).join(', ')]));
  }
  if(entry.host)box.append(el('p',{},['Host · ',entry.host]));
  box.append(el('p',{},[entry.reason]));
  if(entry.period)box.append(el('p',{},['Evidence from ',entry.period]));
  if(entry.source){
    for(const url of [entry.source,...entry.also??[]]){
      const domain=new URL(url).hostname.replace(/^www\./,'');
      box.append(el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},[domain+' ↗']));
    }
  } else if(entry.tier==='unclear')box.append(el('small',{},['No verifiable public source for this record yet.']));
}

/** @param {Entry[]} entries @param {(id:string)=>HTMLElement} field @param {()=>void} change */
export function organizationFilters(entries,field,change){
  const keys=/** @type {(keyof Selection)[]} */(['tiers','causes','kinds']);
  const labels={tiers:'Membership tier',causes:'Cause area',kinds:'Organization type'};
  const controls=field('org-choices');
  /** @param {keyof Selection} key */
  const items=key=>[...field(key).querySelectorAll('input')];
  /** @returns {Selection} */
  function read(){
    const selection=/** @type {Selection} */({});
    for(const key of keys){
      const choices=items(key).filter(item=>!item.disabled);
      const checked=choices.filter(item=>item.checked);
      if(checked.length!==choices.length)selection[key]=checked.map(item=>item.value);
    }
    return selection;
  }
  function reset(){
    for(const item of controls.querySelectorAll('input'))item.checked=true;
  }
  for(const key of keys){
    const all=el('button',{type:'button','aria-label':'Select all · '+labels[key]},['All']);
    all.onclick=()=>{for(const item of items(key))item.checked=true;change();};
    const group=el('fieldset',{id:key},[el('legend',{},[labels[key],all])]);
    for(const [value,name] of Object.entries(facets[key])){
      const input=document.createElement('input');
      input.type='checkbox';input.value=value;input.checked=true;
      const only=el('button',{type:'button','aria-label':'Only '+name},['Only']);
      only.onclick=()=>{for(const other of items(key))other.checked=other===input;change();};
      const check=el('label',{class:'check'},[input,name]);
      group.append(el('div',{},[check,el('small'),only]));
    }
    controls.append(group);
  }
  controls.onchange=change;
  field('reset-orgs').onclick=()=>{reset();change();};
  let previous='';
  function update(/** @type {string} */ scope){
    if(scope!==previous){
      const before=read();
      const pool=entries.filter(e=>inScope(e,scope));
      for(const key of keys)for(const input of items(key)){
        const count=pool.filter(e=>key==='tiers'?e.tier===input.value:key==='causes'?e.causes.includes(input.value):e.kind===input.value).length;
        const row=input.closest('div'),total=row?.querySelector('small');
        if(!row || !total)throw new Error('Missing organization filter');
        row.hidden=input.disabled=!count;
        input.checked=key==='tiers' || !before[key] || before[key].includes(input.value);
        total.textContent=count.toLocaleString('en-US');
      }
      previous=scope;
    }
    const selected=read();
    const summary=Object.entries(selected).map(([key,values])=>{
      const k=/** @type {keyof Selection} */(key);
      return values.length===1?label(facets[k],values[0]):labels[k]+' ('+values.length+')';
    });
    field('org-summary').textContent=summary.join(' · ') || 'Tier, cause area & type';
    field('reset-orgs').hidden=!summary.length;
    return selected;
  }
  return {update,reset};
}
