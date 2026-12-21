import {el} from '../shared/dom.js';
import {inspectPeople,searchKey} from './core/research.js';
import {labelFor,format} from './map.js';
import {ALL} from './core/network.js';

/** @typedef {import('./core/research.js').Research} Research */
/** @typedef {import('./core/research.js').Role} Role */
/** @typedef {import('./core/network.js').Dataset} Dataset */
/** @typedef {import('./core/network.js').Request} Request */

/** @param {string} url @param {string} text */
function source(url,text) {
  return /^https?:\/\//i.test(url) ? el('a',{href:url,title:url,target:'_blank',rel:'noopener noreferrer'},
    [text+' · '+new URL(url).hostname.replace(/^www\./,'')+' ↗']) : el('span',{},[text]);
}

/** @param {import('./core/research.js').Finding} item */
function finding(item){
  const detail=el('details',{class:'finding'},[el('summary',{},['Research note · '+item.id])]);
  for(const line of [item.dates,item.basis,item.locator,item.support,item.limit]){
    if(line)detail.append(el('div',{},[line]));
  }
  return detail;
}

/** @param {string} org @param {Role[]} rows */
function evidence(org,rows) {
  const list=el('div',{class:'evidence'},[el('strong',{},[org])]);
  for (const [,layer,year,indexed,title,url,item] of rows.toSorted((a,b)=>a[2]-b[2])) {
    const when=year===ALL?'Undated':'By '+year;
    const role=['Staff','Leadership','Board','Other'][layer];
    const label=item && 'access' in item && item.access==='secondary'?'Secondary':indexed?'Index only':'Source';
    list.append(el('div',{},[title]),el('small',{},[role+' · '+when+' · ',source(url,label)]));
    if(item)list.append('flag' in item?el('small',{class:'tie'},[item.flag+' · See person for review']):finding(item));
  }
  return list;
}

/** @param {HTMLElement} box @param {import('./core/research.js').Roster[]} sections */
export function showRosters(box,sections){
  box.append(el('p',{class:'note'},['Historical transcriptions. Names have not been matched to individual IDs. These lists do not add graph links.']));
  for(const section of sections){
    const label=section.year+' · '+section.section+' · '+section.entries.length+' entries';
    const panel=el('details',{class:'transcription'},[
      el('summary',{},[label,el('small',{},[section.status.replaceAll('_',' ')])]),
      el('strong',{},[section.entity])
    ]);
    for(const text of [section.scope,section.basis,section.omissions])if(text)panel.append(el('p',{},[text]));
    const sources=el('details',{},[el('summary',{},['Section sources'])]);
    for(const url of section.sources)sources.append(el('div',{},[source(url,'Source')]));
    if(section.sources.length)panel.append(sources);
    for(const [name,title,capacity,url,access,locator,uncertainty] of section.entries){
      panel.append(el('div',{class:'evidence'},[el('strong',{},[name]),el('div',{},[title||capacity]),
        el('small',{},[source(url,access.replaceAll('_',' ')),' · '+locator]),el('div',{},[uncertainty])]));
    }
    box.append(panel);
  }
}

/** @typedef {import('./core/research.js').Directory} Directory */
/** @typedef {import('./core/research.js').Trace} Trace */
/** @typedef {import('./core/research.js').Disclosure} Disclosure */
/** @typedef {(id:number)=>void} Choose */

/** @param {string} name @param {number} id @param {Choose} select */
function personButton(name,id,select) {
  const button=el('button',{class:'person-link',title:'Show affiliations and paths on map'},[name]);
  button.onclick=()=>select(id);
  return button;
}

/** @param {Disclosure} tie */
function tieLabel([,,type,status]) {
  return (status==='former'?'Former · ':status.startsWith('historical')?'Historical · ':'')+type.replaceAll('_',' ');
}

/** @param {Disclosure} tie */
function citations([,,,,indexed,url,sources]) {
  const box=el('div',{class:'citations'});
  for(const [link,tier,indexOnly,locator] of sources??[[url,'Source',indexed,'']]) {
    const text=indexOnly?'Index only':tier.replaceAll('_',' ');
    box.append(source(link,text.charAt(0).toUpperCase()+text.slice(1)));
    if(locator)box.append(el('small',{},[locator]));
  }
  return box;
}

/** @param {HTMLElement} box @param {Dataset} data @param {Research} records
 * @param {Request} request @param {number} a @param {number} b @param {string} kind
 * @param {boolean} personal @param {Choose} select */
export function showRecords(box,data,records,request,a,b,kind,personal,select) {
  const {people,left,right,paths}=inspectPeople(data,records,request,a,b,kind);
  const org=data.nodes[a][0],other=b>=0?data.nodes[b][0]:'';
  if(personal) {
    const list=el('div',{class:'records'});
    box.append(el('p',{class:'note'},['These provisional reports may be historical, disputed or mistaken. '+
      (b<0?'The first person has a role here.':'Each person has a role at the organization shown.')]));
    for(const {tie,from,to} of paths) {
      const detail=el('details',{},[
        el('summary',{},[el('b',{},[records.names[from]+' & '+records.names[to]]),el('small',{class:'tie'},[tieLabel(tie)])]),
        personButton(records.names[from],from,select),evidence(org,left.get(from)??[]),
        personButton(records.names[to],to,select)
      ]);
      const otherRoles=(right??left).get(to);
      if(otherRoles)detail.append(evidence(other||org,otherRoles));
      list.append(el('section',{},[detail,citations(tie)]));
    }
    if(!paths.length)list.textContent='No disclosures for this selection.';
    box.append(list);
    return;
  }
  const body=el('tbody');
  const table=el('table',{class:'roster records','aria-label':right?'People at both organizations':'People at this organization'},[
    el('thead',{},[el('tr',{},[el('th',{scope:'col'},['Name']),el('th',{scope:'col'},['Role & evidence'])])]),body
  ]);
  const more=el('button',{},['Show more people']);
  const query=/** @type {HTMLInputElement} */ (el('input',{type:'search',placeholder:'Filter people','aria-label':'Filter roster',autocomplete:'off',spellcheck:'false'}));
  let matches=people,count=0;
  function append() {
    for(const p of matches.slice(count,count+30)) {
      const roles=left.get(p)??[],otherRoles=right?.get(p);
      const person=personButton(records.names[p],p,select);
      const role=el('details',{},[el('summary',{},[roles[0][4]+(otherRoles?' · '+otherRoles[0][4]:'')])]);
      role.ontoggle=()=>{
        if(!role.hasAttribute('open') || role.children.length>1)return;
        role.append(evidence(org,roles));
        if(otherRoles)role.append(evidence(other,otherRoles));
      };
      const row=el('tr',{},[el('td',{},[person]),el('td',{},[role])]);
      row.onclick=e=>{if(e.target instanceof HTMLTableCellElement)person.click();};
      body.append(row);
    }
    count+=30;
    more.hidden=count>=matches.length;
    table.hidden=!matches.length;
  }
  const summary=el('p',{class:'note'});
  function filter(){
    const words=searchKey(query.value).split(' ');
    matches=people.filter(p=>words.every(word=>searchKey(records.names[p]).includes(word)));
    summary.textContent=(matches.length===people.length?'':matches.length+' of ')+people.length+
      (right?' shared':' recorded')+(people.length===1?' person':' people')+'. Select a name to map their connections or a role to see sources.';
    count=0;body.replaceChildren();append();
  }
  filter();more.onclick=append;query.oninput=filter;
  box.append(summary);
  if(people.length>10)box.append(query);
  box.append(table,more);
}

/** @param {HTMLElement} box @param {Dataset} data @param {Directory} directory
 * @param {Trace} trace @param {Choose} choosePerson @param {Choose} chooseOrg */
export function showTrace(box,data,directory,trace,choosePerson,chooseOrg) {
  const {roles,edges,paths,disclosures}=trace;
  const list=el('div',{class:'records profile'});
  const total=directory.people[trace.id].roles.size;
  const note=el('p',{class:'note'},[!total?'No recorded affiliation. There are no organization links to draw.':
    !roles.size?'No affiliations match this view.':
    edges.length===0 && !paths.length?'One affiliation is visible. Two distinct organizations are needed for a line.':
    'Rings mark this person’s affiliations. Solid lines join them. Dashed lines show links through another person’s reported relationship with them.']);
  list.append(el('h3',{},[format(roles.size)+' of '+format(total)+(total===1?' organization':' organizations')]),note);
  const first=(/** @type {Role[]} */ rows)=>Math.min(...rows.map(row=>row[2]));
  for(const [id,rows] of [...roles].sort((a,b)=>first(a[1])-first(b[1]))){
    const when=first(rows);
    const button=el('button',{class:'visit-org'},[data.nodes[id][0]+' →']);
    button.onclick=()=>chooseOrg(id);
    list.append(el('section',{},[button,el('details',{},[
      el('summary',{},[(when===ALL?'Undated':'By '+when)+' · '+rows[0][4]]),
      evidence(data.nodes[id][0],rows)
    ])]));
  }
  if(disclosures.length)list.append(el('h3',{},['Personal disclosures']),el('p',{class:'note'},[
    'Provisional, undated disclosures. Some may have no matching organization pair.']));
  for(const {tie,other,otherRoles} of disclosures){
    const title=personButton(directory.people[other].name,other,choosePerson);
    const detail=el('details',{},[el('summary',{class:'tie'},[tieLabel(tie)]),citations(tie)]);
    for(const [org,rows] of otherRoles)detail.append(evidence(data.nodes[org][0],rows));
    list.append(el('section',{},[title,detail]));
  }
  const reviews=directory.reviews?.[trace.id];
  if(reviews?.length){
    const pending=el('details',{class:'review'},[
      el('summary',{},['Outside the graph · '+reviews.length]),
      el('p',{class:'note'},['All years and roles. These research notes require review or refer to organizations outside the map. They do not change the graph.'])
    ]);
    for(const item of reviews){
      pending.append(el('section',{},[el('strong',{},[item.reason]),el('div',{},[[item.org,item.title].filter(Boolean).join(' · ')]),
        source(item.url,item.access.replaceAll('_',' ')),finding(item)]));
    }
    list.append(pending);
  }
  box.append(list);
}

/** @param {HTMLElement} results @param {import('./core/network.js').Graph} graph
 * @param {Dataset} data @param {Directory|null} directory @param {string} query @param {string} mode
 * @param {Choose} chooseOrg @param {Choose} choosePerson */
export function findRecords(results,graph,data,directory,query,mode,chooseOrg,choosePerson) {
  const text=searchKey(query),words=text.split(' ');
  /** @param {string} key */
  const rank=key=>key===text?0:key.startsWith(text)?1:words.every(w=>key.includes(w))?2:3;
  /** @type {{score:number,id:number,name:string,person:boolean}[]} */ const hits=[];
  if(mode!=='people')for(const n of graph.nodes) {
    if(!n.people)continue;
    const score=Math.min(rank(searchKey(n.name)),rank(searchKey(labelFor(n))));
    if(score<3)hits.push({score,id:n.id,name:n.name,person:false});
  }
  if(directory && mode!=='orgs')directory.people.forEach(({key,name},id)=>{
    const score=rank(key);
    if(score<3)hits.push({score,id,name,person:true});
  });
  hits.sort((a,b)=>a.score-b.score||a.name.localeCompare(b.name));
  const more=el('button',{},['Show more results']);
  let count=0;
  function append(){
    more.remove();
    for(const {person,id,name} of hits.slice(count,count+60)) {
      const button=el('button');
      if(person && directory) {
        const orgs=[...directory.people[id].roles.keys()];
        const summary=orgs.length?orgs.slice(0,2).map(i=>data.nodes[i][0]).join(' · ')+(orgs.length>2?' +'+(orgs.length-2):''):'No recorded affiliation';
        button.append(el('span',{},[name,el('small',{},[summary])]),el('b',{},['Person']));
      } else button.append(el('span',{},[name]),el('b',{},[format(graph.nodes[id].degree)+' links']));
      button.onclick=()=>(person?choosePerson:chooseOrg)(id);
      results.append(button);
    }
    count+=60;
    if(hits.length>count)results.append(more);
  }
  results.replaceChildren();results.scrollTop=0;
  if(!hits.length)results.textContent=mode==='people'?'No matching person.':'No matches. Organization results follow the current filters.';
  more.onclick=append;append();
}
