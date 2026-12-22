import {el} from '../shared/dom.js';
import {causes,facets,inScope,kinds,tiers} from './core/catalog.js';

/** @typedef {import('./core/catalog.js').Selection} Selection */
/** @typedef {import('./core/catalog.js').Entry} Entry */
/** @param {Record<string,string>} labels @param {string} key */
const label=(labels,key)=>labels[key];

/** @param {HTMLElement} box @param {Entry} entry */
export function classification(box,entry){
  box.replaceChildren(el('summary',{},[label(tiers,entry.tier)]));
  if(entry.tier!=='unknown'){
    box.append(el('p',{},[label(kinds,entry.kind),' · ',entry.causes.map(area=>label(causes,area)).join(', ')]));
  }
  box.append(el('p',{},[entry.reason]));
  if(entry.source)box.append(el('a',{href:entry.source,target:'_blank',rel:'noopener noreferrer'},['Classification source ↗']));
  else if(entry.tier!=='unknown')box.append(el('small',{},['Evidence from the archived name only.']));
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
