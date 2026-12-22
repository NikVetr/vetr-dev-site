import {el} from '../shared/dom.js';
import {searchKey} from './core/research.js';

/** @typedef {import('./core/research.js').Research} Research */
/** @typedef {{entity:string,period:string,form:string,revenue:number,expenses:number,netAssets:number}} Filing */
/** @typedef {{checked:string,profiles:Record<string,{note:string,links:string[][],ein?:string,filing?:Filing,historical?:boolean}>}} Profiles */
/** @typedef {Record<string,string>} Row */
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});

/** @param {string} url @param {string} label */
function link(url,label){
  if(!/^https?:\/\//i.test(url))return el('span',{},[label]);
  return el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},[label+' ↗']);
}

/** The snapshot and the time slider describe different populations.
 * @param {HTMLElement} box @param {Profiles} directory @param {string} name
 * @param {Research|null} records @param {number} id */
export function organizationProfile(box,directory,name,records,id){
  const profile=directory.profiles[name];
  box.hidden=!profile;
  if(!profile)return;
  const heading=profile.historical?'History and sources':'Leadership and finances';
  box.replaceChildren(el('summary',{},[heading]),
    el('div',{class:'note'},['Source check · '+directory.checked+' · Independent of timeline']),
    el('p',{},[profile.note]));
  const snapshot=records?.leadership?.[id];
  if(snapshot){
    box.append(el('strong',{},['Selected roles · '+snapshot.checked]));
    for(const line of snapshot.roles.split('\n'))box.append(el('div',{},[line]));
  }else if(!records && !profile.historical){
    box.append(el('div',{class:'note'},['Unlock to see names where verified.']));
  }
  for(const [label,url] of profile.links)if(!url.includes('projects.propublica.org'))box.append(link(url,label));
  if(profile.ein){
    const digits=profile.ein.padStart(9,'0');
    const report=profile.filing;
    if(report){
      box.append(el('h3',{},[report.entity]),el('div',{class:'note'},['Fiscal year ending '+report.period+' · Form '+report.form]));
      const table=el('table',{'aria-label':'US filing amounts in dollars'});
      for(const [label,amount] of Object.entries({'Revenue':report.revenue,'Expenses':report.expenses,'Net assets':report.netAssets})){
        table.append(el('tr',{},[el('th',{scope:'row'},[label]),el('td',{},[usd.format(amount)])]));
      }
      box.append(table);
    }else box.append(el('p',{class:'note'},['No figures available at the time of review.']));
    box.append(link('https://projects.propublica.org/nonprofits/organizations/'+profile.ein,
      'ProPublica · EIN '+digits.slice(0,2)+'-'+digits.slice(2)),
      el('div',{class:'note'},['US entity only. Figures may include grants or cover several projects.']));
  }else if(!profile.historical)box.append(el('div',{class:'note'},['No US filing linked for this profile.']));
}

const categories=new Map([
  ['authority','Governance and authority'],['policies','Conflict policies'],
  ['decisions','Grant and recommendation records'],['participation','Decision participants'],
  ['coverage','Grant register coverage'],['findings','Role verification'],
  ['entries','Roster observations'],['sections','Roster coverage']
]);
const caveats=new Map([
  ['findings','Reviewers assessed earlier claims and pair endpoints. “Retain” can support a proposed correction. No verdict automatically changes a graph link.'],
  ['entries','Historical source observations can repeat a person. Identity matches remain unconfirmed.'],
  ['sections','A published section can be complete while the organization’s roster is incomplete.'],
  ['decisions','These records include related announcements, fiscal hosts and recommendations. They can overlap. Do not add amounts as independent awards.'],
  ['participation','Only explicitly documented actions are listed. A missing disclosure or recusal is unknown.'],
  ['coverage','The registers are partial and do not establish how many applications were unsuccessful.']
]);

/** @param {Row} r @param {string[]} names */
function headline(r,names){
  switch(r.table){
    case 'findings':return [names[Number(r.person)],r.org_family||r.entity,r.decision.replaceAll('_',' '),r.role_title];
    case 'entries':return [r.year,r.printed_name,r.printed_title||r.category];
    case 'sections':return [r.snapshot_date||r.year,r.section,r.section_population];
    case 'authority':return [r.year,r.authority_type.replaceAll('_',' '),r.authorized_body||r.relation];
    case 'policies':return [r.year,r.policy_scope];
    case 'coverage':return [r.year,r.family,r.date_basis];
    case 'participation':return [r.year,r.participant_name,r.named_role||r.decision_function];
    default:return [r.year,r.family+' → '+r.recipient_family,r.project||r.recipient];
  }
}

/** @param {Row} row @param {Record<string,Row>} sources */
function evidence(row,sources){
  const content=el('div',{class:'evidence'});
  for(const [key,value] of Object.entries(row)){
    if(!value || ['work_key','table','source_ids','packet','person','status'].includes(key))continue;
    const label=key[0].toUpperCase()+key.slice(1).replaceAll('_',' ');
    content.append(el('div',{},[el('strong',{},[label+' ']),value]));
  }
  for(const id of row.source_ids.trim().split(/\s+/)){
    const s=sources[id];
    const ref=el('section',{},[link(s.url,s.title||s.publisher||id)]);
    if(s.archive_url)ref.append(' · ',link(s.archive_url,'Archive'));
    ref.append(el('div',{},[[s.access,s.document_date,s.locator].filter(Boolean).join(' · ')]),
      el('small',{},[id+' · Retrieved '+s.retrieved_date]));
    if(s.limitations)ref.append(el('div',{},[s.limitations]));
    content.append(ref);
  }
  return content;
}

/** @param {HTMLElement} box @param {Research} records @param {number[]} indices */
export function researchPanel(box,records,indices){
  const reports=records.reports;
  if(!reports || !indices.length)return;
  const rows=indices.map(i=>reports.items[i]);
  const panel=el('section',{class:'records research'});
  const category=document.createElement('select');
  for(const [key,label] of categories){
    const count=rows.filter(r=>r.table===key).length;
    if(count)category.add(new Option(label+' ('+count+')',key));
  }
  const query=document.createElement('input');
  query.type='search';query.placeholder='Search these records';query.autocomplete='off';
  query.setAttribute('aria-label','Search these records');
  const note=el('p',{class:'note'}),list=el('div');
  const more=el('button',{},['Show more']);
  let limit=20;
  const render=()=>{
    const key=category.value,term=searchKey(query.value);
    note.textContent=caveats.get(key)??'Historical records of formal authority. A power does not establish who exercised it.';
    const matches=rows.filter(r=>r.table===key && (!term ||
      searchKey([...headline(r,records.names),...Object.values(r)].join(' ')).includes(term)));
    list.replaceChildren();
    if(!matches.length)list.textContent='No matching research records.';
    for(const row of matches.slice(0,limit)){
      const item=el('details',{},[el('summary',{},[headline(row,records.names).filter(Boolean).join(' · '),
        el('small',{},[row.packet+' · Assignment '+row.status.replaceAll('_',' ')])])]);
      item.ontoggle=()=>{if(item.hasAttribute('open') && item.childElementCount===1)item.append(evidence(row,reports.sources));};
      list.append(item);
    }
    more.hidden=matches.length<=limit;
  };
  more.onclick=()=>{limit+=20;render();};
  category.onchange=()=>{limit=20;query.value='';render();};
  query.oninput=()=>{limit=20;render();};
  panel.append(el('label',{},['Research · All years',category]),query,note,list,more);
  box.append(panel);render();
}
