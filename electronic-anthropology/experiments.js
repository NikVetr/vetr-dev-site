import {el} from '../shared/dom.js';
import {connectivity} from './core/experiments.js';
import {checks} from './evidence.js';
import {format} from './map.js';
import {searchKey} from './core/research.js';

/** @typedef {ReturnType<typeof import('./core/experiments.js').evidenceCoverage>[number]} Coverage */
/** @typedef {import('./core/network.js').Graph} Graph */
/** @typedef {import('./core/people.js').PeopleMap} PeopleMap */

// Reuse the independent dated lists from the Coverage story. For IPA the
// chart uses the most recent list, not a sum across repeated snapshots.
const check=checks.find(item=>item.id==='rosters');
if(!check)throw new Error('Missing roster comparisons.');
const aliases=new Map([['Humane League','The Humane League'],['GovAI','Centre for the Governance of AI']]);
const audited=new Map(check.comparisons[0][2].map(row=>{
  const label=row[0].split(' · ')[0];
  return [aliases.get(label)??label,row];
}));
const ipa=check.comparisons[1][2].at(-1);
if(!ipa)throw new Error('Missing IPA leadership comparison.');
audited.set('Innovations for Poverty Action',ipa);
const fraction=['None','Under 25%','25–49%','50–74%','75–99%','100%'];
const band=(/** @type {number} */ n,/** @type {number} */ d)=>n===0?0:n===d?5:1+Math.floor(4*n/d);

/** @param {string} mode @param {Coverage[]} rows @param {import('./core/network.js').Dataset} data */
export function coverageScale(mode,rows,data){
  const colors=document.documentElement.dataset.theme==='dark'?
    ['#fa906b','#efb563','#d3ca75','#7cc996','#39ccbc','#81e3ff','#586775']:
    ['#b74132','#c67022','#98821c','#419250','#118882','#1764ac','#b1bbc4'];
  let labels=fraction,note='';
  const bands=rows.map((r,i)=>{
    switch(mode){
      case 'days':case 'dated':case 'beyond':return band(r[mode],r.total);
      case 'total':return [1,2,5,10,50].filter(n=>r.total>n).length;
      case 'last':return !r.last?0:r.last<=2015?1:r.last<=2020?2:r.last<=2024?3:r.last===2025?4:5;
      case 'audit':{
        const row=audited.get(data.nodes[i][0]);
        return row && row[2]?band(row[1],row[2]):6;
      }
      default:throw new Error('Unknown coverage measure.');
    }
  });
  if(mode==='last'){
    labels=['No supported day','Through 2015','2016–20','2021–24','2025','2026'];
    note='Latest year with day evidence anywhere on this roster. A snapshot can be stale.';
  }else if(mode==='total'){
    labels=['1 person','2 people','3–5','6–10','11–50','51+'];
    note='Distinct people recorded in any year. Actual headcounts are unknown.';
  }else if(mode==='audit'){
    labels=[...fraction,'No roster check'];
    note='Share of a published list matched at that organization in any year. Seven checks, including IPA’s latest leadership list. Gray means untested.';
  }else{
    const basis=mode==='days'?'a supported day':mode==='dated'?'a year marker':'evidence beyond a search index';
    note='Share of the full recorded roster with '+basis+'. A high share can describe a single person. Pin for counts.';
  }
  return {colors,labels,note,fills:bands.map(i=>colors[i])};
}

/** @param {HTMLElement} box @param {string} name @param {Coverage} row */
export function coverageDetail(box,name,row){
  const audit=audited.get(name);
  const counts=/** @type {[string,number][]} */([
    ['Year recorded',row.dated],['Supported day',row.days],['Beyond index',row.beyond]
  ]);
  box.replaceChildren(el('summary',{},['Evidence coverage · '+format(row.days)+' of '+format(row.total)+' dated to a day']),
    ...counts.map(([label,n])=>el('div',{class:'coverage-row'},[label,el('b',{},[format(n)+' / '+format(row.total)]),
      el('meter',{min:0,max:row.total,value:n,'aria-label':label})])),
    el('p',{class:'note'},['All years and roles. '+(row.last?'Last supported year '+row.last+'. ':'')+
      'These counts describe the archive. The full workforce may differ.']),
    el('p',{class:'note'},[audit?audit[0]+' · '+audit[1]+' of '+audit[2]+' listed people matched here in any year. ':'No independent roster check shown here. ',
      el('a',{href:'#story/evidence/rosters'},['Compare dated lists →'])]));
}

/** @param {(id:string)=>HTMLElement} field @param {()=>void} change */
export function removalPanel(field,change){
  const panel=/** @type {HTMLDetailsElement} */(field('experiment'));
  const search=/** @type {HTMLInputElement} */(field('omit-query'));
  const orgs=new Set(/** @type {number[]} */([])),people=new Set(/** @type {number[]} */([]));
  /** @type {Graph['nodes']} */ let choices=[];
  /** @type {number[]} */ let top=[];
  const ids=()=>[...orgs];
  const persons=()=>[...people];
  const clear=()=>{orgs.clear();people.clear();search.value='';};
  const resetPeople=()=>{people.clear();field('removed').replaceChildren();};
  function remove(/** @type {number} */ id,byPerson=false){
    (byPerson?people:orgs).add(id);
    panel.open=true;search.value='';change();
  }
  function results(){
    const key=searchKey(search.value.trim());
    const found=choices.filter(n=>!orgs.has(n.id) && (!key||searchKey(n.name).includes(key))).slice(0,5);
    const buttons=found.map(n=>{
      const button=el('button',{title:'Remove '+n.name},[el('span',{},[n.name]),el('b',{},['− ',format(n.people)])]);
      button.onclick=()=>remove(n.id);
      return button;
    });
    field('omit-results').replaceChildren(...buttons);
    if(!buttons.length)field('omit-results').textContent='No matching organizations.';
  }
  search.oninput=results;
  search.onkeydown=e=>{if(e.key==='Enter')field('omit-results').querySelector('button')?.click();};
  field('restore').onclick=()=>{clear();change();};
  field('largest').onclick=()=>{for(const id of top)orgs.add(id);search.value='';change();};
  /** @param {Graph} organizations @param {Graph|PeopleMap} before @param {Graph|PeopleMap} after */
  function show(organizations,before,after){
    const active=orgs.size+people.size;
    field('experiment-status').textContent=active?active+' removed':'Compare network connectivity';
    if(!panel.open)return;
    choices=organizations.nodes.filter(n=>n.people).sort((a,b)=>b.people-a.people||a.id-b.id);
    top=choices.slice(0,5).map(n=>n.id);
    const largest=/** @type {HTMLButtonElement} */(field('largest'));
    largest.disabled=top.every(id=>orgs.has(id));
    largest.textContent='Remove top '+top.length+' roster'+(top.length===1?'':'s');
    largest.title=top.map(i=>organizations.nodes[i].name).join(', ');
    field('restore').hidden=!active;
    const byPerson=after.layout==='people';
    field('omission-note').textContent=byPerson?'Remove a roster below or a pinned person on the map. Person removals reset on leaving People.':'Remove a roster here or from a pinned organization. Counts use professional links only.';
    const old=connectivity(before),now=before===after?old:connectivity(after);
    const measures=/** @type {[keyof typeof old,string][]} */([
      ['count',byPerson?'People':'Organizations'],['links','Links'],['largest','Largest group'],
      ['components','Groups'],['isolated','Isolated'],['reachable','Reachable pairs']
    ]);
    const loss=old.links-now.links;
    const rows=measures.map(([key,label])=>el('tr',{},[
      el('th',{scope:'row'},[label]),el('td',{},[format(old[key])]),el('td',{},[format(now[key])])
    ]));
    field('impact').replaceChildren(el('table',{},[
      el('thead',{},[el('tr',{},['','Before','After'].map(s=>el('th',{},[s])))]),el('tbody',{},rows)
    ]));
    if(active && old.links){
      const percent=(100*loss/old.links).toFixed(1);
      field('impact').append(el('strong',{},[format(loss)+' links lost · '+percent+'%']),
        el('div',{class:'loss-track'},[el('div',{style:'width:'+percent+'%'})]));
    }
    field('removed').replaceChildren(...[orgs,people].flatMap((set,k)=>[...set].map(id=>{
      const name=(k?after:organizations).nodes[id].name;
      const button=el('button',{'aria-label':'Restore '+name},[el('span',{},[name]),el('b',{},['Restore'])]);
      button.onclick=()=>{set.delete(id);change();};
      return button;
    })));
    results();
  }
  return {panel,ids,persons,remove,clear,resetPeople,show};
}
