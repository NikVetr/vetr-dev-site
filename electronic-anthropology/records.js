import {sharedOrganizations} from './core/people.js';
import {el} from '../shared/dom.js';
import {inspectPeople,searchKey,personRoles,firstMatch,sharedDay} from './core/research.js';
import {labelFor,format} from './map.js';
import {ALL,criteria} from './core/network.js';

/** @typedef {import('./core/research.js').Research} Research */
/** @typedef {import('./core/research.js').Role} Role */
/** @typedef {import('./core/network.js').Dataset} Dataset */
/** @typedef {import('./core/network.js').Request} Request */
/** @typedef {import('./core/network.js').Graph['nodes'][number]} Org */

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
  for (const [,layer,year,indexed,title,url,item,days] of rows.toSorted((a,b)=>a[2]-b[2])) {
    const when=year===ALL?'Undated':'By '+year;
    const role=['Staff','Leadership','Board','Other'][layer];
    const label=item && 'access' in item && item.access==='secondary'?'Secondary':indexed?'Index only':'Source';
    list.append(el('div',{},[title]),el('small',{},[role+' · '+when+' · ',source(url,label)]));
    if(days)list.append(el('small',{},[days[0]===days[1]?'Evidence on '+days[0]:'Supported interval '+days.join(' to ')]));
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

// The source's A and B can differ both from the stored pair and the pin order.
/** @param {Disclosure} tie @param {number} from @param {string} first @param {string} second */
function relationship(tie,from,first,second) {
  const [code,forward]=tie[7]?.[0]??['undirected',true];
  const [a,b]=(from===tie[0])===forward?[first,second]:[second,first];
  switch(code){
    case 'a_is_child_of_b':return a+' · child of '+b;
    case 'a_is_grandchild_of_b':return a+' · grandchild of '+b;
    case 'b_uncle_of_a':return b+' · uncle of '+a;
    case 'a_landlord_of_b':return a+' · landlord of '+b;
    case 'a_describes_b':return a+' described '+b+' as a friend';
    case 'biography_reports_a_as_friend_of_b':return a+' described as a friend of '+b+' in a biography';
    default:return first+' ↔ '+second;
  }
}

const firstYear=(/** @type {Role[]} */ rows)=>Math.min(...rows.map(row=>row[2]));

/** @param {Role} a @param {Role} b */
function overlapText(a,b){
  if(!a[7]||!b[7])throw new Error('Missing dates for a common-day link.');
  const start=a[7][0]>b[7][0]?a[7][0]:b[7][0],end=a[7][1]<b[7][1]?a[7][1]:b[7][1];
  return 'Shared evidence · '+start+(start===end?'':' to '+end);
}

/** @param {string} label @param {Role[]} rows */
function roleLine(label,rows){
  const seen=new Set(),roles=[];
  for(const [,layer,year,,title] of rows.toSorted((x,y)=>x[2]-y[2])){
    const name=title||['Staff','Leadership','Board','Other'][layer];
    if(seen.has(name))continue;
    seen.add(name);
    roles.push(name+(year===ALL?' (undated)':' (by '+year+')'));
  }
  const flagged=rows.some(row=>row[6] && 'flag' in row[6]);
  return el('div',{class:'role-line'},[el('b',{},[label]),' · '+(roles.join(', ')||'No role in this view'),flagged?' · Under review':'']);
}

/** @param {HTMLElement} box @param {Dataset} data @param {Research} records
 * @param {Request} request @param {Org} a @param {Org} b @param {string|string[]} kind */
export function showEdgePeople(box,data,records,request,a,b,kind,personalOnly=false) {
  const {people,left,right,paths}=inspectPeople(data,records,request,a.id,b.id,kind);
  if(!right)throw new Error('Missing second organization.');
  const one=labelFor(a),two=labelFor(b);
  if(paths.length)box.append(el('small',{},['Personal paths · provisional reports']));
  for(const {tie,from,to} of paths){
    const first=records.names[from],second=records.names[to];
    box.append(el('section',{class:'personal'},[
      el('strong',{},[relationship(tie,from,first,second)]),' · '+tieLabel(tie),
      roleLine(first+' at '+one,left.get(from)??[]),roleLine(second+' at '+two,right.get(to)??[])
    ]));
  }
  if(personalOnly)return;
  if(people.length)box.append(el('small',{},[request.commonDay?'One supported overlap per person':'Shared people · arrows show the order of first records. They can’t establish a move.']));
  for(const id of people){
    const x=left.get(id)??[],y=right.get(id)??[];
    const start=firstYear(x),end=firstYear(y);
    const order=request.commonDay?overlapText(x[0],y[0]):start===ALL || end===ALL?'Order unknown':start===end?'Same year':
      start<end?one+' → '+two:two+' → '+one;
    box.append(el('section',{class:'professional'},[
      el('strong',{},[records.names[id]]),' · '+order,roleLine(one,x),roleLine(two,y)
    ]));
  }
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
 * @param {Request} request @param {number} a @param {number} b @param {string|string[]} kind
 * @param {boolean} personal @param {Choose} select @param {Directory} directory @param {number} [period] */
export function showRecords(box,data,records,request,a,b,kind,personal,select,directory,period=0) {
  const {people:roster,left,right,paths,arrivals}=inspectPeople(data,records,request,a,b,kind);
  const people=period && right?roster.filter(id=>arrivals.get(id)===period):roster;
  const org=data.nodes[a][0],other=b>=0?data.nodes[b][0]:'';
  if(personal) {
    const list=el('div',{class:'records'});
    const filter=criteria(data,request);
    box.append(el('p',{class:'note'},['Provisional reports may be historical, disputed or mistaken. Expand for role evidence.']));
    for(const {tie,from,to} of paths) {
      const first=records.names[from],second=records.names[to];
      const origin=left.get(from)??[];
      const destinations=right?new Map([[b,right.get(to)??[]]]):personRoles(directory,filter,to);
      if(!right && firstMatch(origin,filter.layers)>filter.year){
        for(const [id,rows] of destinations)if(id===a || firstMatch(rows,filter.layers)>filter.year)destinations.delete(id);
      }
      const heading=el('summary',{},[
        el('b',{},[relationship(tie,from,first,second)]),el('small',{class:'tie'},[tieLabel(tie)]),
        roleLine(first+' at '+org,origin)
      ]);
      for(const [id,rows] of destinations)heading.append(roleLine(second+' at '+data.nodes[id][0],rows));
      if(!destinations.size)heading.append(roleLine(second,[]));
      const detail=el('details',{},[heading,personButton(first,from,select),evidence(org,origin),personButton(second,to,select)]);
      for(const [id,rows] of destinations)detail.append(evidence(data.nodes[id][0],rows));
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
      const role=el('details',{},[el('summary',{},otherRoles?
        [roleLine(org,roles),roleLine(other,otherRoles),...(request.commonDay?[el('small',{},[overlapText(roles[0],otherRoles[0])])]:[])]:[roles[0][4]])]);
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
export function showTrace(box,data,directory,trace,choosePerson,chooseOrg,personalOnly=false) {
  const {roles,edges,paths,disclosures}=trace;
  const list=el('div',{class:'records profile'});
  const total=directory.people[trace.id].roles.size;
  const note=el('p',{class:'note'},[!total?'No recorded affiliation. There are no organization links to draw.':
    !roles.size?'No affiliations match this view.':
    personalOnly?'Only disclosed personal paths are drawn. Rings mark recorded affiliations.':
    edges.length===0 && !paths.length?'No pair of affiliations meets the current link criteria.':
    'Rings mark this person’s affiliations. Solid lines join them. Dashed lines show links through another person’s reported relationship with them.']);
  list.append(el('h3',{},[format(roles.size)+' of '+format(total)+(total===1?' organization':' organizations')]),note);
  for(const [id,rows] of [...roles].sort((a,b)=>firstYear(a[1])-firstYear(b[1]))){
    const [,,when,,title]=rows.reduce((a,b)=>b[2]<a[2]?b:a);
    const button=el('button',{class:'visit-org'},[data.nodes[id][0]+' →']);
    button.onclick=()=>chooseOrg(id);
    list.append(el('section',{},[button,el('details',{},[
      el('summary',{},[(when===ALL?'Undated':'By '+when)+' · '+title]),
      evidence(data.nodes[id][0],rows)
    ])]));
  }
  if(disclosures.length)list.append(el('h3',{},['Personal disclosures']),el('p',{class:'note'},[
    'Provisional, undated disclosures. Some may have no matching organization pair.']));
  for(const {tie,other,otherRoles} of disclosures){
    const title=personButton(directory.people[other].name,other,choosePerson);
    const first=directory.people[trace.id].name,second=directory.people[other].name;
    const detail=el('details',{},[el('summary',{},[relationship(tie,trace.id,first,second)+' · '+tieLabel(tie)])]);
    for(const [name,at] of /** @type {[string,Map<number,Role[]>][]} */ ([[first,roles],[second,otherRoles]])){
      for(const [org,rows] of at)detail.append(roleLine(name+' at '+data.nodes[org][0],rows));
      if(!at.size)detail.append(roleLine(name,[]));
    }
    detail.append(citations(tie));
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

/** @param {HTMLElement} box @param {Dataset} data @param {import('./core/people.js').PeopleMap} graph
 * @param {number} a @param {number} b @param {Choose} [select] */
export function sharedRoles(box,data,graph,a,b,select){
  for(const org of sharedOrganizations(graph,a,b)){
    const section=el('section',{class:'professional'},[el('strong',{},[data.nodes[org][0]])]);
    const match=graph.commonDay?sharedDay(graph.nodes[a].affiliations.get(org)??[],graph.nodes[b].affiliations.get(org)??[],graph.layers):undefined;
    if(match)section.append(el('small',{},[overlapText(...match)]));
    for(const id of [a,b]){
      const node=graph.nodes[id],rows=match?[match[id===a?0:1]]:node.affiliations.get(org)??[];
      section.append(roleLine(node.name,rows));
      if(select)section.append(el('details',{},[el('summary',{},['Evidence for '+node.name]),evidence(node.name,rows)]));
    }
    if(select){
      const button=el('button',{class:'visit-org'},['Open organization →']);
      button.onclick=()=>select(org);
      section.append(button);
    }
    box.append(section);
  }
}

/** @param {HTMLElement} box @param {Dataset} data @param {import('./core/people.js').PeopleMap} graph
 * @param {number} id @param {number} peer @param {Choose} choosePerson @param {Choose} choosePair @param {Choose} chooseOrg */
export function showPeers(box,data,graph,id,peer,choosePerson,choosePair,chooseOrg){
  const node=graph.nodes[id],list=el('div',{class:'records profile'});
  box.append(list);
  if(peer>=0){
    const back=el('button',{},['← '+node.name]);
    back.onclick=()=>choosePair(-1);
    list.append(back,personButton(graph.nodes[peer].name,peer,choosePerson),
      el('p',{class:'note'},[graph.commonDay?'One supported overlap per organization. A common day does not establish personal contact.':'Affiliations can be years apart. The records do not establish personal contact.']));
    sharedRoles(list,data,graph,id,peer,chooseOrg);
    return;
  }
  if(!node.people){
    list.append(el('p',{class:'note'},['No recorded affiliations match these filters.']));
    return;
  }
  const orgs=el('details',{},[el('summary',{},['Organizations and sources ('+node.people+')'])]);
  for(const [org,rows] of node.affiliations)orgs.append(evidence(data.nodes[org][0],rows));
  list.append(el('p',{class:'note'},['Grouped by '+data.nodes[node.anchor][0]+' across all years.']),orgs);
  if(!node.degree){
    list.append(el('p',{class:'note'},[graph.minimum>1?'No connections meet the minimum of '+graph.minimum+' shared organizations.':'No shared organizations under these filters.']));
    return;
  }
  /** @type {{other:number,weight:number,name:string,names:string[],key:string}[]} */ const peers=[];
  for(const {a,b,weight} of graph.edges){
    if(a!==id && b!==id)continue;
    const other=a===id?b:a;
    const names=sharedOrganizations(graph,id,other).map(org=>data.nodes[org][0]);
    const name=graph.nodes[other].name;
    peers.push({other,weight,name,names,key:searchKey(name+' '+names.join(' '))});
  }
  peers.sort((a,b)=>b.weight-a.weight || a.name.localeCompare(b.name));
  const results=el('div'),more=el('button',{},['Show more']);
  const query=/** @type {HTMLInputElement} */(el('input',{class:'peer-search',type:'search',placeholder:'Person or organization','aria-label':'Filter connections',autocomplete:'off'}));
  let limit=20;
  function update(){
    const key=searchKey(query.value);
    const matches=peers.filter(p=>p.key.includes(key));
    results.replaceChildren(...matches.slice(0,limit).map(({other,name,names})=>{
      const button=el('button',{class:'peer'},[name,el('small',{},[names.join(' · ')])]);
      button.onclick=()=>choosePair(other);
      return button;
    }));
    if(!matches.length)results.textContent='No matching connections.';
    more.hidden=matches.length<=limit;
  }
  query.oninput=()=>{limit=20;update();};
  more.onclick=()=>{limit+=40;update();};
  list.append(el('h3',{},['Shared organizations']),query,results,more);
  update();
}
