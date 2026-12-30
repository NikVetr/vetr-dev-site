import {causes,inScope,organize,tiers} from './core/catalog.js';
import {classification,organizationFilters,directoryCheck} from './organization-filters.js';
import {el} from '../shared/dom.js';
import {lightSwitch} from '../shared/light-switch.js';
import {motionEnabled,motionChanges,setMotionChoice,motionChoice} from '../shared/motion.js';
import {ALL,FIRST,periodName,periods,submit,timing,validateOverlay,personalLinks,neighborhood,spatialLayout} from './core/network.js';
import {comparison} from './charts.js';
import {researchStories} from './stories.js';
import {networkMap,format,sizeNames,palette,agePalette} from './map.js';
import {decryptResearch,indexPeople,tracePerson} from './core/research.js';
import {filterPeople,peopleLayout,peopleMap,sharedOrganizations} from './core/people.js';
import {connectivity,evidenceCoverage} from './core/experiments.js';
import {coverageDetail,coverageScale,removalPanel} from './experiments.js';
import {showRecords,showTrace,findRecords,showRosters,showEdgePeople,showPeers,sharedRoles} from './records.js';
import {organizationProfile,researchPanel} from './research-panel.js';

// Discard obsolete private fragments without reading or using their value.
if(location.hash.startsWith('#research='))history.replaceState(null,'',location.pathname+location.search);

/** @param {string} id */
function field(id) {
  const item = document.getElementById(id);
  if (!item) throw new Error('Missing control '+id);
  return item;
}
const input = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (field(id));
const select = (/** @type {string} */ id) => /** @type {HTMLSelectElement} */ (field(id));
const modal = (/** @type {string} */ id) => /** @type {HTMLDialogElement} */ (field(id));
const play=/** @type {HTMLButtonElement} */ (field('play'));
const finder=modal('finder'), guide=modal('guide'), slider=input('year');
const options=field('options'), inspector=field('inspect'), note=field('notice');
const pinned=matchMedia('(min-width: 1000px) and (min-height: 551px)');

/** @param {import('./core/network.js').Dataset} data @param {import('./research-panel.js').Profiles} profiles */
function run(data,profiles) {
  /** @typedef {import('./core/network.js').Graph} Graph */
  /** @typedef {import('./core/network.js').Link} Link */
  /** @type {Graph[]} */ let timeline=[];
  /** @type {number[]} */ let first=[];
  /** @type {Link[]} */ let personal=[];
  /** @type {import('./core/network.js').Overlay | null} */ let overlay=null;
  /** @type {import('./core/research.js').Research | null} */ let research=null;
  /** @type {import('./core/research.js').Directory | null} */ let directory=null;
  /** @type {import('./core/research.js').Trace | null} */ let trace=null;
  /** @type {ReturnType<typeof peopleLayout> | null} */ let disks=null;
  /** @type {import('./core/people.js').PeopleMap | null} */ let people=null;
  /** @type {import('./core/people.js').PeopleMap | null} */ let priorPeople=null;
  let byPerson=false,peer=-1,orgSize='people';
  let person=-1,returnOrg=-1,returnPerson=-1,mode='both';
  let scope='adjacent',year=ALL,selected=-1,other=-1,limit=18,timer=0,tab='Links';
  let progress=1,lastTick=0,view='map';
  /** @type {import('./core/people.js').PeopleMap|null} */ let rawPeople=null;
  /** @type {import('./core/people.js').PeopleMap|null} */ let basePeople=null;
  /** @type {Graph|null} */ let baseGraph=null;
  const coverage=evidenceCoverage(data);
  const commonDay=()=>select('date-rule').value==='day';
  const minShared=()=>input('minimum').valueAsNumber;
  const removals=removalPanel(field,()=>{
    stop();
    if(removals.ids().includes(selected) || byPerson && removals.persons().includes(person)){
      selected=other=person=peer=-1;inspector.hidden=true;
    }
    rebuild();
  });
  removals.panel.ontoggle=()=>{if(timeline.length)compareRemovals();};
  field('omit-pin').onclick=()=>{
    const id=byPerson?person:selected;
    if(id<0)return;
    removals.remove(id,byPerson);
    if(options.hidden)field('settings').click();
    removals.panel.scrollIntoView({block:'nearest'});
  };
  /** @type {import('./charts.js').Strand|undefined} */ let strand;
  const graph=()=>timeline[year-FIRST];
  const only=()=>input('personal-only').checked;
  /** @type {Graph} */ let personalMap;
  /** @type {string|string[]} */ let roles='all';
  /** @type {string|string[]} */ let kinds='';
  // The group checkbox can select or clear the entire list. Mixed
  // selections still filter by the individual checked boxes.
  function checked(/** @type {string} */ list,/** @type {string} */ master,/** @type {EventTarget|null} */ change){
    const all=input(master);
    const items=[...field(list).querySelectorAll('input')];
    if(change===all)for(const item of items)item.checked=all.checked;
    const selected=items.filter(item=>item.checked);
    all.checked=items.length>0 && selected.length===items.length;
    all.indeterminate=selected.length>0 && !all.checked;
    return selected.map(item=>item.value);
  }
  function roleLabel(){
    return typeof roles==='string'?'All roles':roles.length?roles.map(r=>r[0].toUpperCase()+r.slice(1)).join(', '):'No roles';
  }
  function readFilters(/** @type {EventTarget|null} */ change=null){
    const selected=checked('role-list','all-roles',change);
    const paths=checked('path-list','show-paths',change);
    roles=input('all-roles').checked?'all':selected;
    kinds=input('show-paths').checked?'all':paths.length?paths.flatMap(value=>value.split(' ')):'';
    const personalLabel=kinds==='all'?'All personal paths':paths.length?paths.length+' personal '+(paths.length===1?'type':'types'):'No personal paths';
    field('role-summary').textContent=roleLabel()+(overlay && !byPerson && !commonDay()?' · '+personalLabel:'');
  }
  const scopes=['core','adjacent','all'];
  for(const id of scopes){
    const count=field(id).querySelector('b');
    if(count)count.textContent=format(data.organizations.entries.filter(item=>inScope(item,id)).length);
  }
  const tierCount=(/** @type {string} */ tier)=>format(data.organizations.entries.filter(e=>e.tier===tier).length);
  field('adjacent').title='Core plus '+tierCount('institutional')+' with institutional ties and '+tierCount('specialist')+' with related work';
  field('all').title='Includes '+tierCount('unknown')+' unassessed records';
  const orgFilters=organizationFilters(data.organizations.entries,field,()=>{
    stop();rebuild();if(person>=0)map.fit();
  });
  let selection=orgFilters.update(scope);
  const restricted=()=>Object.keys(selection).length>0;
  const filters=()=>({scope,...selection,roles,commonDay:commonDay(),omit:removals.ids(),excludeIndexed:input('exclude').checked,layout:select('layout').value});
  const request=()=>({...filters(),through:year===ALL?/** @type {const} */('all'):year});
  const motion=lightSwitch({
    button:/** @type {HTMLButtonElement} */(field('motion')),label:'Animations',dark:motionEnabled,
    marks:['<span class="motion-label">Animations</span><svg class="motion-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 7h6M3 12h4M1 17h6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 4v16l13-8z" fill="currentColor"/></svg>',''],
    flip:()=>setMotionChoice(motionEnabled()?'off':'on')
  });
  function syncMotion() {
    const on=motionEnabled();
    field('stories').classList.toggle('animated',on);
    motion.show();
    motion.button.title='Animations '+(on?'on':'off')+(motionChoice()===null?' · Following device preference':' · Saved site preference');
    input('lens').disabled=!on;
    field('lens-settings').toggleAttribute('disabled',!on || !input('lens').checked);
    field('motion-note').hidden=on;
    if(timeline.length)paint(0);
  }
  syncMotion();
  motionChanges.addEventListener('change',syncMotion);
  const map=networkMap(/** @type {HTMLCanvasElement} */ (field('map')),field('tip'),(id,neighbor)=>{
    if(byPerson){
      if(id<0 || (id===person && peer===neighbor))closePanel();
      else pinPerson(id,neighbor);
      return;
    }
    if(id<0 || (selected===id && other===neighbor)) closePanel();
    else inspect(id,false,neighbor);
  },(box,a,b)=>{
    if(people)sharedRoles(box,data,people,a,b);
    else if(research)showEdgePeople(box,data,research,request(),graph().nodes[a],graph().nodes[b],kinds,only());
  });
  const charts=comparison(data,(a,b,cohort)=>inspect(a,false,b,cohort),()=>switchView('timing'),field,()=>{if(selected>=0)closePanel();});
  function pinPerson(/** @type {number} */ id,/** @type {number} */ neighbor,center=false){
    person=id;peer=neighbor;
    openDetails();refresh();
    if(center && people?.nodes[id].people)map.center(id);
  }
  function syncDateControls(){
    const day=commonDay();
    field('day-note').hidden=!day;
    field('bars').classList.toggle('yearly',day);
    field('spark').classList.toggle('yearly',day);
    input('exclude').disabled=day;
    (/** @type {HTMLButtonElement} */(field('views').querySelector('[value=timing]'))).disabled=day;
    select('date-rule').disabled=view==='timing';
    field('path-options').hidden=field('personal-only-option').hidden=!overlay || byPerson || day;
    if(day)input('personal-only').checked=false;
    slider.setAttribute('aria-label',day?'Common day within year':'Cumulative affiliations through year');
  }
  function projection(/** @type {boolean} */ enable){
    if(!directory || enable===byPerson)return;
    stop();
    if(selected>=0)closePanel();
    byPerson=enable;peer=-1;
    disks=people=priorPeople=rawPeople=basePeople=null;
    if(!enable)removals.resetPeople();
    input('personal-only').checked=false;
    field('org-nodes').setAttribute('aria-pressed',String(!enable));
    field('people-nodes').setAttribute('aria-pressed',String(enable));
    field('people-note').hidden=!enable;
    field('org-layout').hidden=field('coverage-option').hidden=enable;
    if(enable && select('color').value==='coverage')select('color').value='group';
    field('minimum-control').hidden=!enable;
    syncDateControls();
    field('swap-nodes').textContent=enable?'Show organization map':'Show people map';
    field('stage').setAttribute('aria-label',enable?'People network':'Organization network');
    field('map').setAttribute('aria-label',enable?'People connected by shared organizations. Use Find to select a person.':
      'Interactive map of shared professional affiliations. Use Find for keyboard access to every visible organization.');
    const control=select('size');
    if(enable)orgSize=control.value;
    control.value=enable?'people':orgSize;
    for(const item of control.options){
      if(item.value==='people')item.textContent=enable?'Organizations':'Recorded people';
      if(item.value==='katz')item.hidden=item.disabled=enable;
    }
    const label=field('shared-key').querySelector('span');
    if(label)label.textContent=enable?'Shared organizations':'Shared people';
    readFilters();refresh();
    fitPerson();
    if(!pinned.matches)dock();
  }
  function fitPerson(){
    if(people?.nodes[person]?.people)map.center(person);
    else map.fit();
  }
  for(const button of field('projection').querySelectorAll('button')){
    button.onclick=()=>{
      stories.explore();
      if(view!=='map')switchView('map');
      projection(button.id==='people-nodes');
    };
  }
  field('swap-nodes').onclick=()=>projection(!byPerson);
  function switchView(/** @type {string} */ next){
    if(byPerson && next!=='map')projection(false);
    if(person>=0 && next!=='map')closePanel();
    if(view!==next && strand){strand=undefined;details();}
    if(next!=='map' && only()){
      input('personal-only').checked=false;refresh();
    }
    view=next;
    syncDateControls();
    const isMap=view==='map';
    if(isMap)charts.hide();
    for(const item of document.querySelectorAll('#views button')){
      item.setAttribute('aria-pressed',String(item.getAttribute('value')===view));
    }
    for(const block of document.querySelectorAll('.map-controls,#map,#summary,#key,#zoom'))block.toggleAttribute('hidden',!isMap);
    field('comparison').hidden=field('analysis-help').hidden=isMap;
    field('matrix-options').hidden=view!=='overlap';
    field('timing-options').hidden=view!=='timing';
    if(!pinned.matches)dock();
    if(!isMap)map.hide();
    paint(0);
  }
  for(const b of field('views').querySelectorAll('button')){
    b.onclick=()=>{
      if(b.value!==view){
        if(selected>=0)charts.focus(selected,other);
        else if(b.value==='timing')charts.focus(-1,-1);
      }
      switchView(b.value);
    };
  }
  const api=Object.freeze({
    coverage:()=>evidenceCoverage(data),
    connectivity:(/** @type {import('./core/network.js').Request} */ request)=>connectivity(submit(data,request)),
    submit:(/** @type {import('./core/network.js').Request} */ request)=>submit(data,request),
    timing:(/** @type {import('./core/network.js').Request} */ request,/** @type {number} */ org)=>timing(data,request,org)
  });
  Object.assign(window,{ElectronicAnthropology:api});
  const style=()=>({
    size:/** @type {keyof typeof sizeNames} */ (select('size').value), color:select('color').value,
    animate:motionEnabled(),labels:select('labels').value==='auto',moveNames:input('move-names').checked,
    lens:input('lens').checked,colored:input('colored').checked,
    pull:input('pull').checked,pan:input('pan').checked,nodeLaw:select('node-law').value,edgeLaw:select('edge-law').value,
    boundary:input('boundary').checked,gradient:input('gradient').checked,
    radius:input('radius-scale').valueAsNumber/100,warp:input('warp-scale').valueAsNumber/100,zoom:input('zoom-scale').valueAsNumber/100,
    nodeScale:input('node-scale').valueAsNumber/100,edgeScale:input('edge-scale').valueAsNumber/100
  });
  /** @param {number} ms */
  function paint(ms) {
    if(view!=='map'){
      charts.show(view,timeline,filters(),year,motionEnabled()?progress:1);
      return;
    }
    const appearance=style();
    const scale=appearance.color==='coverage'?coverageScale(select('coverage-measure').value,coverage,data):null;
    field('coverage-control').hidden=!scale;
    field('coverage-description').textContent=scale?.note??'';
    const keyScope=scope+'-'+Number(commonDay())+'-'+removals.ids().join(',');
    const current=people??graph();
    const from=progress<1?timeline[year-FIRST-1]??null:undefined;
    if(people)map.show(people,people.first,data.groups,appearance,[],people.nodes[person]?.people?person:-1,
      peer,ms,null,progress<1?priorPeople:undefined,progress,'people-'+keyScope+'-'+removals.persons().join(','));
    else map.show(only()?personalMap:graph(),first,data.groups,{...appearance,fills:scale?.fills},personal,selected,other,ms,trace,from,progress,keyScope);
    const age=appearance.color==='age';
    const byTier=appearance.color==='tier';
    const names=scale?.labels??(age?['Through 2015','2016–20','2021–26','Undated only']:byTier?Object.values(tiers):data.groups);
    const present=new Set(current.nodes.filter(n=>n.people).map(n=>byTier?Object.keys(tiers).indexOf(n.tier):data.groups.indexOf(n.group)));
    const colors=scale?.colors??(age?agePalette():palette());
    const key=field('shared-key');
    key.hidden=only();
    key.classList.toggle('blend',appearance.gradient);
    key.style.setProperty('--left',colors[0]);
    key.style.setProperty('--right',colors[appearance.color==='plain'?0:2]);
    field('groups').replaceChildren(...(scale?[el('strong',{},[select('coverage-measure').selectedOptions[0].text])]:[]),
      ...(appearance.color==='plain'?[]:names.flatMap((name,i)=>
      age||scale||present.has(i)?[el('div',{},[el('i',{style:'background:'+colors[i]}),name])]:[])));
    field('size-key').textContent=(byPerson && appearance.size==='people'?'Organizations':sizeNames[appearance.size])+
      (appearance.size==='equal' || appearance.nodeLaw==='linear'?'':' · '+appearance.nodeLaw);
    field('private-key').hidden=!(trace?.paths??personal).length;
  }
  function plots(){
    const max=Math.max(1,timeline.at(-1)?.nodes[selected].degree??1);
    const spark=field('spark');
    const captions=timeline.map((g,i)=>periodName(i+FIRST)+' · '+g.nodes[selected].degree+' links');
    spark.setAttribute('aria-label',captions.join(', '));
    spark.replaceChildren(...timeline.map((frame,i)=>{
      const v=frame.nodes[selected].degree;
      return el('i',{class:activeYear(i)?'active':'',title:captions[i],style:'height:'+v*100/max+'%'});
    }));
    const {hops,unreachable,connected,possible,clustering}=neighborhood(graph(),selected);
    const counts=[hops[0]??0,hops[1]??0,hops.slice(2).reduce((a,b)=>a+b,0),unreachable];
    const peak=Math.max(...counts,1);
    field('distances').replaceChildren(...counts.map((value,i)=>el('div',{},[
      ['1 step','2 steps','3+ steps','None'][i],
      el('i',{style:'width:'+100*value/peak+'%'}),el('span',{},[format(value)])
    ])));
    const percent=clustering===null?'':(clustering*100).toFixed(1)+'%';
    field('clustering').replaceChildren(...(clustering===null?['Clustering needs at least two neighbors.']:[
      el('div',{},['Local clustering',el('b',{},[percent])]),
      el('div',{class:'track'},[el('i',{style:'width:'+percent})]),
      format(connected)+' of '+format(possible)+' neighbor pairs are linked.'
    ]));
  }
  const plotToggle=field('plot-toggle');
  plotToggle.onclick=()=>plotToggle.setAttribute('aria-expanded',String(plotToggle.getAttribute('aria-expanded')!=='true'));
  function details() {
    field('omit-pin').hidden=true;
    const records=field('records');
    records.replaceChildren();
    const profile=field('org-profile');
    profile.replaceChildren();profile.hidden=true;
    const back=field('person-return');
    const canReturn=returnOrg>=0 && graph().nodes[returnOrg]?.people;
    back.hidden=byPerson || !directory || !(person>=0?canReturn:returnPerson>=0&&selected>=0);
    back.textContent=back.hidden?'':'← '+(person>=0?data.nodes[returnOrg][0]:directory?.people[returnPerson].name);
    field('person-map').hidden=person<0;
    field('swap-nodes').hidden=person<0;
    field('full-record').hidden=person<0 || (scope==='all' && !restricted() && year===ALL && roles==='all' &&
      !input('exclude').checked && !commonDay() && !removals.ids().length && (!byPerson || minShared()===1 && !removals.persons().length));
    field('resume').hidden=person<0 || !inspector.hidden;
    field('resume').textContent=person<0?'':directory?.people[person].name+' · Details';
    if(people && person>=0){
      const node=people.nodes[person];
      const shared=peer>=0?sharedOrganizations(people,person,peer).length:0;
      if(!shared)peer=-1;
      field('omit-pin').hidden=peer>=0 || !node.people;
      field('omit-pin').textContent='Remove person from map';
      field('name').textContent=node.name+(peer>=0?' ↔ '+people.nodes[peer].name:'');
      field('category').textContent=periodName(year)+' · '+(peer>=0?
        shared+(shared===1?' shared organization':' shared organizations'):
        format(node.degree)+(node.degree===1?' connection':' connections'));
      for(const panel of ['organization','tabs','connections'])field(panel).hidden=true;
      field('endpoints').replaceChildren();
      showPeers(records,data,people,person,peer,id=>pinPerson(id,-1,true),id=>pinPerson(person,id),id=>inspect(id,true));
      return;
    }
    if(trace && directory){
      field('name').textContent=directory.people[person].name;
      field('category').textContent=only()?format(trace.paths.length)+' personal pairs':periodName(year)+' · '+format(trace.edges.length)+' professional '+
        (trace.edges.length===1?'link':'links')+(trace.paths.length?' · '+format(trace.paths.length)+(trace.paths.length===1?' personal pair':' personal pairs'):'');
      for(const panel of ['organization','tabs','connections'])field(panel).hidden=true;
      field('endpoints').replaceChildren();
      showTrace(records,data,directory,trace,focusPerson,id=>inspect(id,true),only());
      const reviews=research?.reports?.people[person];
      if(research && reviews)researchPanel(records,research,reviews);
      return;
    }
    if (selected<0)return;
    const n=graph().nodes[selected];
    if (!n?.people) {selected=other=-1;inspector.hidden=true;return;}
    /** @type {Map<number,{id:number,shared:number,paths:number}>} */
    const links = new Map();
    for(const [type,edges] of Object.entries({shared:only()?[]:graph().edges,paths:personal})) {
      for(const edge of edges) {
        if (edge.a!==selected && edge.b!==selected)continue;
        const id=edge.a===selected?edge.b:edge.a;
        const row=links.get(id)??{id,shared:0,paths:0};
        if (type==='shared') row.shared=edge.weight;
        else row.paths=edge.weight;
        links.set(id,row);
      }
    }
    const pair=links.get(other);
    if(!pair)other=-1;
    if(!pair || (strand && strand.year>year))strand=undefined;
    const endpoints=field('endpoints');
    endpoints.replaceChildren();
    field('organization').hidden=!!pair;
    const pathsEnabled=!commonDay() && !strand && year===ALL && !!kinds;
    const tabs=pair?[]:['Links'];
    const history=research?.sections?.[selected];
    const reports=research?.reports?.orgs[selected];
    if(!pair)organizationProfile(profile,profiles,n.name,research,selected);
    if(research) {
      if(!pair || pair.shared)tabs.push('People');
      if(pathsEnabled && (!pair || pair.paths))tabs.push('Personal');
      if(!pair && history && year===ALL)tabs.push('Rosters');
      if(!pair && reports && year===ALL)tabs.push('Research');
    }
    if(!tabs.includes(tab))tab=tabs[0]??'';
    field('tabs').hidden=tabs.length<2;
    field('tabs').replaceChildren(...tabs.map(t=>{
      const button=el('button',{'aria-pressed':String(t===tab)},[t]);
      button.onclick=()=>{stop();tab=t;details();};
      return button;
    }));
    field('connections').hidden=tab!=='Links';
    if(tab==='Research' && reports && research)researchPanel(records,research,reports);
    else if(tab==='Rosters' && history)showRosters(records,history);
    else if(research && directory && tab!=='Links')
      showRecords(records,data,research,request(),selected,other,kinds,tab==='Personal',focusPerson,directory,strand?.year);
    if(pair) {
      field('name').textContent='Connection';
      field('category').textContent=only()?pair.paths+(pair.paths===1?' personal path':' personal paths'):strand?(strand.year===ALL?'Undated':periodName(strand.year))+' strand · '+strand.count+' of '+pair.shared+' shared':
        periodName(year)+' · '+pair.shared+(pair.shared===1?' shared person':' shared people')+
        (pair.paths?' · '+pair.paths+(pair.paths===1?' personal path':' personal paths'):'');
      for(const id of [selected,other]){
        const button=el('button',{},[graph().nodes[id].name+' →']);
        button.onclick=()=>inspect(id,true);
        endpoints.append(button);
      }
      if(!research)records.append(el('p',{class:'note'},['Enter the password in Settings to see individual records and sources.']));
      return;
    }
    const rows=[...links.values()].sort((a,b)=>b.shared-a.shared||b.paths-a.paths);
    field('name').textContent=n.name;
    field('omit-pin').hidden=false;
    field('omit-pin').textContent='Remove organization from map';
    coverageDetail(field('coverage-detail'),n.name,coverage[n.id]);
    classification(field('classification'),n);
    field('category').textContent=n.group+' · '+periodName(year);
    field('stats').replaceChildren(...[
      ['Recorded people',format(n.people)],['Connections',format(n.degree)],
      ['Weighted links',format(n.strength)],['Katz centrality',n.katz.toFixed(3)]
    ].map(([name,value])=>el('div',{},[el('dt',{},[name]),el('dd',{},[value])])));
    field('mean-links').textContent=(n.strength/n.people).toFixed(2)+' other organizations per recorded person on average';
    for(const id of ['stats','mean-links','plot-toggle','org-plots'])field(id).hidden=only();
    if(!only())plots();
    field('neighbors-title').textContent=only()?'Personal paths':personal.length?'Shared people · personal paths':'Shared people';
    field('neighbors').replaceChildren(...rows.slice(0,limit).map(row=>{
      const button=el('button',{},[el('span',{},[graph().nodes[row.id].name]),el('b',{},[only()?'':row.shared])]);
      if(row.paths)button.append(el('em',{},[row.paths+' '+(row.paths===1?'path':'paths')]));
      button.onclick=()=>inspect(selected,false,row.id);
      return button;
    }));
    if (!rows.length)field('neighbors').textContent='No recorded links under these filters.';
    field('more').hidden=rows.length<=limit;
  }
  function compareRemovals(){
    const current=people??graph();
    if(!removals.panel.open){
      removals.show(graph(),current,current);
      return;
    }
    const full={...request(),omit:[]};
    const removed=removals.ids().length>0;
    if(removed && baseGraph?.through!==full.through)baseGraph=submit(data,full);
    const baseline=removed && baseGraph?baseGraph:graph();
    if(people && directory && rawPeople){
      if(removed && basePeople?.through!==full.through)basePeople=peopleMap(data,directory,full);
      const raw=removed && basePeople?basePeople:rawPeople;
      const before=!removed && !removals.persons().length?people:filterPeople(raw,minShared());
      removals.show(baseline,before,people);
    }else removals.show(baseline,baseline,graph());
  }
  function activeYear(/** @type {number} */ index){
    return commonDay()?index+FIRST===year:index+FIRST<=year;
  }
  function refresh(ms=0) {
    const frame=graph();
    if(byPerson && directory && (!people || people.through!==request().through)){
      disks??=peopleLayout(data,directory,request());
      priorPeople=progress<1 && year>FIRST?people:null;
      if(rawPeople?.through!==request().through){
        rawPeople=peopleMap(data,directory,request(),disks);
        const max=rawPeople.edges.reduce((v,e)=>Math.max(e.weight,v),Math.max(minShared(),2));
        input('minimum').max=String(max);
      }
      people=filterPeople(rawPeople,minShared(),removals.persons());
      field('minimum-value').textContent=String(minShared());
    }
    personal=!byPerson && overlay && kinds?personalLinks(data,overlay,request(),kinds):[];
    trace=!byPerson && directory && person>=0?tracePerson(data,directory,request(),person,kinds):null;
    if(trace && only())trace.edges=[];
    play.disabled=slider.disabled=select('speed').disabled=only();
    field('personal-only-note').hidden=!only();
    field('bars').hidden=only() || byPerson;
    playhead();
    slider.setAttribute('aria-valuetext',periodName(year));
    field('period').textContent=periodName(year);
    field('meaning').textContent=commonDay()?'Common day':only()?'Personal only':year===ALL?'Includes undated':'Cumulative';
    field('totals').textContent=people?format(people.count)+(people.count===1?' person':' people')+' · '+
      format(people.edges.length)+(people.edges.length===1?' pair':' pairs'):
      format(frame.count)+' organizations · '+(only()?format(personal.length)+' personal pairs':format(frame.edges.length)+' links');
    const messages=[];
    if(!(people??frame).count)messages.push('No matching records. Try another year or reset Organizations.');
    else if(restricted())messages.push(field('org-summary').textContent);
    if(research)messages.push('Private view');
    if(commonDay())messages.push('Common day');
    const removed=removals.ids().length+removals.persons().length;
    if(removed)messages.push(removed+' removed');
    if(Array.isArray(roles))messages.push(roles.length?roleLabel():'Select a role to show links');
    if(input('exclude').checked)messages.push('Index-only excluded');
    if(people){
      if(people.minimum>1)messages.push(people.minimum+'+ shared organizations');
      else if(people.edges.length>5000)messages.push('2+ shared organizations shown. Focus for all links.');
    }else if(trace)messages.push('One person · '+format(trace.nodes.size)+' highlighted organizations');
    else if(!commonDay() && overlay && kinds && !only())messages.push(year===ALL?
      format(personal.length)+' pairs with personal paths':'Personal paths in All years only');
    field('filter-note').textContent=messages.join(' · ');
    for(const [i,bar] of [...field('bars').children].entries())bar.classList.toggle('active',activeYear(i));
    compareRemovals();details();paint(ms);
  }
  function rebuild() {
    disks=people=priorPeople=rawPeople=basePeople=baseGraph=null;
    strand=undefined;
    selection=orgFilters.update(scope);
    field('scope-name').textContent=scope==='all'?'All organizations':scope==='core'?'Core · Tiers 1–3':'Core, institutional ties & related work';
    const query=filters();
    const three=spatialLayout(query.layout);
    field('rotation').hidden=!three;
    field('layout-note').textContent=three?
      (query.layout==='smacofSphere'?'Links follow the surface. Fainter nodes lie on the far side. ':'')+
      'Drag to rotate · Right or Shift to pan · Middle to zoom':query.layout==='smacof'?
      (scope!=='all'?'Fitted to direct overlap':'Fitted to direct and indirect overlap'):
      query.layout==='tsne2'?'Nearby dots favor similar rosters.':'Shared people pull nodes together.';
    timeline=periods.map(y=>submit(data,{...query,through:y===ALL?'all':y}));
    personalMap={...timeline[ALL-FIRST],edges:[]};
    first=graph().nodes.map(node=>FIRST+timeline.findIndex(g=>g.nodes[node.id].people>0));
    const max=Math.max(1,timeline.at(-1)?.edges.length??1);
    field('bars').replaceChildren(...timeline.map(g=>el('i',{style:'height:'+100*g.edges.length/max+'%'})));
    for(const id of scopes)field(id).setAttribute('aria-pressed',String(id===scope));
    refresh(440);
  }
  // Each interval draws toward one snapshot. Keep the numeric
  // results on the year being revealed, even when playback is paused.
  function playhead() {
    const smooth=progress<1 && motionEnabled() && year>FIRST;
    const step=smooth?'any':'1';
    if(slider.step!==step)slider.step=step;
    slider.value=String(smooth?year-1+progress:year);
  }
  function pause() {
    cancelAnimationFrame(timer);timer=0;
    play.setAttribute('aria-label','Play');play.title=commonDay()?'Play yearly windows (Space)':'Play cumulative history (Space)';
    field('play-symbol').setAttribute('d','M7 4 20 12 7 20Z');
  }
  function stop(){
    pause();
    if(progress<1){progress=1;playhead();(view==='map'?map:charts).seek(1);}
  }
  function advance(/** @type {number} */ now) {
    const elapsed=Math.max(0,now-lastTick);
    lastTick=now;
    progress+=elapsed*Number(select('speed').value)/1080;
    if(progress>=1 && year<ALL){
      progress=Math.min(.99,progress-1);year++;
      refresh();
    } else {
      progress=Math.min(1,progress);
      playhead();
      if(motionEnabled())(view==='map'?map:charts).seek(progress);
    }
    if(progress===1)pause();
    else timer=requestAnimationFrame(advance);
  }
  function toggle() {
    if(play.disabled)return;
    if(timer){pause();return;}
    if(progress===1){
      year=year===ALL?FIRST:year+1;
      progress=0;refresh();
    }
    play.setAttribute('aria-label','Pause');play.title='Pause (Space)';
    field('play-symbol').setAttribute('d','M6 5h4v14H6ZM14 5h4v14h-4Z');
    lastTick=performance.now();timer=requestAnimationFrame(advance);
  }
  function closePanel() {
    strand=undefined;
    const reset=person>=0;
    person=peer=selected=other=returnOrg=returnPerson=-1;
    inspector.hidden=true;options.hidden=!pinned.matches;
    field('settings').setAttribute('aria-expanded',String(pinned.matches));
    field('name').textContent=field('category').textContent='';
    refresh();
    if(reset && !byPerson)map.fit();
  }
  function openDetails(){
    pause();
    field('settings').setAttribute('aria-expanded',String(pinned.matches));
    options.hidden=!pinned.matches;inspector.hidden=false;inspector.scrollTop=0;
  }
  /** @param {number} id @param {boolean} center @param {number} [neighbor] @param {import('./charts.js').Strand} [cohort] */
  function inspect(id,center,neighbor=-1,cohort) {
    if(byPerson)projection(false);
    strand=cohort;
    if(person>=0)returnPerson=person;
    person=-1;selected=id;other=neighbor;limit=18;tab=only() && research && kinds?'Personal':research?'People':'Links';
    if(view!=='map' && center)charts.focus(id,neighbor);
    openDetails();refresh();
    if(center && view==='map')map.center(id);
  }
  /** @param {number} id */
  function focusPerson(id) {
    if(!directory)return;
    if(byPerson){pinPerson(id,-1,true);return;}
    if(view!=='map')switchView('map');
    if(selected>=0)returnOrg=selected;
    person=id;selected=other=-1;
    openDetails();
    // Preserve deliberate membership filters when opening individual records.
    const full=tracePerson(data,directory,{scope:'all'},person,kinds);
    if(scope==='adjacent' && !restricted() && !commonDay() && !removals.ids().length && [...full.nodes].some(i=>!graph().nodes[i].included)){
      scope='all';rebuild();
    } else refresh();
    map.fit();
  }
  field('person-return').onclick=()=>person>=0?inspect(returnOrg,true):focusPerson(returnPerson);
  field('full-record').onclick=()=>{
    stop();year=ALL;scope='all';orgFilters.reset();input('exclude').checked=false;
    removals.clear();select('date-rule').value='lifetime';input('minimum').value='1';syncDateControls();
    input('all-roles').checked=true;readFilters(input('all-roles'));
    rebuild();map.fit();
  };
  field('person-map').onclick=()=>{
    inspector.hidden=true;field('resume').hidden=false;map.fit();
  };
  field('resume').onclick=()=>focusPerson(person);
  function search() {
    findRecords(field('results'),graph(),data,directory,input('query').value,mode,
      id=>{finder.close();inspect(id,true);},
      id=>{finder.close();focusPerson(id);});
  }
  function syncFinder(){
    const label=directory?'Find an organization or person':'Find an organization';
    field('search-label').textContent=label;
    field('find').setAttribute('aria-label',label);field('find').title=label+' (/)';
    field('search-mode').hidden=!directory;
    field('search-note').textContent=directory?'Search all '+format(directory.people.length)+' people. Organization results follow your current filters.':
      'Organization results follow your filters. Unlock the private view in Settings to search people.';
    mode='both';
    for(const button of field('search-mode').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.value===mode));
    if(finder.open)search();
  }
  for(const button of field('search-mode').querySelectorAll('button')){
    button.onclick=()=>{
      mode=button.value;
      for(const b of field('search-mode').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
      search();input('query').focus();
    };
  }
  finder.addEventListener('close',()=>{input('query').value='';field('results').replaceChildren();});
  syncFinder();
  for(const id of scopes)field(id).onclick=()=>{
    stories.explore();
    if (id===scope)return;
    stop();scope=id;selected=other=-1;
    if(person<0){inspector.hidden=true;returnPerson=-1;}
    rebuild();if(person>=0)map.fit();
  };
  for(const id of ['role-options','exclude','layout'])field(id).onchange=e=>{
    stop();readFilters(e.target);rebuild();if(person>=0)map.fit();
  };
  select('date-rule').onchange=()=>{
    stop();syncDateControls();readFilters();rebuild();
  };
  input('minimum').oninput=()=>{
    stop();people=null;refresh(210);
  };
  select('coverage-measure').onchange=()=>paint(0);
  field('lens').onchange=syncMotion;
  for(const id of ['size','labels','move-names','boundary','gradient','color','node-law','edge-law','colored','pan','pull']) {
    field(id).onchange=()=>paint(id==='size'||id==='node-law'?350:0);
  }
  for(const id of ['node','edge','radius','warp','zoom'])input(id+'-scale').oninput=()=>{
    field(id+'-pct').textContent=input(id+'-scale').value+'%';
    paint(0);
  };
  function dock(){
    options.hidden=!pinned.matches;
    field('settings').setAttribute('aria-expanded',String(pinned.matches));
  }
  dock();pinned.addEventListener('change',dock);
  field('settings').onclick=()=>{
    stories.explore();
    const open=options.hidden;
    inspector.hidden=open || (person<0 && selected<0);field('resume').hidden=true;
    options.hidden=!open;
    field('settings').setAttribute('aria-expanded',String(open));
  };
  field('more').onclick=()=>{limit+=40;details();};
  field('find').onclick=()=>{
    stories.explore();
    stop();input('query').value='';syncFinder();search();finder.showModal();input('query').focus();
  };
  input('query').oninput=search;
  input('query').addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();field('results').querySelector('button')?.click();}
  });
  field('about').onclick=()=>{stop();guide.showModal();field('guide-title').scrollIntoView();};
  field('tier-guide').onclick=()=>{stop();guide.showModal();field('tier-heading').scrollIntoView();};
  field('limitations').onclick=field('provisional').onclick=()=>field('about').click();
  for(const button of document.querySelectorAll('[data-close]'))button.addEventListener('click',()=>{
    const dialog=button.closest('dialog');
    if(dialog)dialog.close();
    else if(options.contains(button))field('settings').click();
    else closePanel();
  });
  for(const dialog of [guide,finder])dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  field('in').onclick=()=>map.zoom(1.32);
  field('out').onclick=()=>map.zoom(1/1.32);
  field('fit').onclick=()=>map.fit();
  play.onclick=toggle;
  slider.oninput=()=>{
    const target=Math.round(slider.valueAsNumber);
    stop();year=target;refresh(310);
  };
  slider.onkeydown=e=>{
    if(progress===1 || !e.key.startsWith('Arrow'))return;
    e.preventDefault();stop();
    year=Math.max(FIRST,Math.min(ALL,year+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)));
    refresh(240);
  };
  field('timeline').addEventListener('wheel',e=>{
    e.preventDefault();
    if (!e.deltaY && !e.deltaX)return;
    if(only())return;
    stop();year=Math.max(FIRST,Math.min(ALL,year+Math.sign(e.deltaY||e.deltaX)));refresh(240);
  },{passive:false});
  for(const y of [FIRST,2015,2020,2025,ALL]) {
    field('ticks').append(el('span',{style:'left:'+100*(y-FIRST)/(ALL-FIRST)+'%'},[y===ALL?'All':String(y)]));
  }
  document.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||finder.open||guide.open)return;
    if(!field('stories').hidden){
      if(e.key==='Escape')stories.explore();
      return;
    }
    if(e.key==='Escape'){if(peer>=0)pinPerson(person,-1);else if(other>=0)inspect(selected,false);else closePanel();return;}
    if(e.target instanceof HTMLInputElement && e.target!==slider)return;
    if(e.code==='Slash'){e.preventDefault();field('find').click();}
    if(e.code==='Space' && !e.repeat && (e.target===document.body || e.target===slider || e.target===field('chart'))){
      e.preventDefault();toggle();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  document.addEventListener('themechange',()=>paint(0));
  field('clear-file').onclick=()=>{
    if(byPerson)projection(false);
    input('minimum').value='1';
    field('projection').hidden=true;
    directory=research=overlay=null;
    input('personal-only').checked=false;field('personal-only-option').hidden=true;
    field('path-options').hidden=true;field('path-list').replaceChildren();readFilters();
    input('query').value='';field('results').replaceChildren();syncFinder();
    closePanel();
    options.hidden=false;field('settings').setAttribute('aria-expanded','true');
    field('access').hidden=false;
    field('file-status').textContent='';field('personal-options').hidden=true;
  };
  /** @param {import('./core/network.js').Overlay} next */
  function activate(next) {
    field('projection').hidden=!directory;
    const types=new Set(next.paths.map(row=>row[4]));
    for(const tie of research?.ties??[])types.add(tie[2]);
    // Group the two spellings in the controls only. The source records
    // and API retain their original disclosure codes.
    const labels=new Map([
      ['grandparent_grandchild','Grandparent and grandchild'],['landlord_tenant','Landlord and tenant'],
      ['parent_child','Parent and child'],['uncle_niece','Uncle and niece'],
      ['self_described_friendship','Self-described friendship'],['spouse spouses','Spouses']
    ]);
    if(types.has('spouse') && types.has('spouses')){
      types.delete('spouse');types.delete('spouses');types.add('spouse spouses');
    }
    field('path-list').replaceChildren(...[...types].sort().map(type=>
      el('label',{class:'check'},[el('input',{type:'checkbox',value:type,checked:''}),
        labels.get(type)??type[0].toUpperCase()+type.slice(1).replaceAll('_',' ')])));
    field('personal-only-option').hidden=false;
    field('path-options').hidden=false;
    overlay=next;syncDateControls();readFilters();
    field('file-status').textContent=(research?'Unlocked until you lock or reload.':'Loaded for this tab only.')+
      ' Filter personal paths under Role at either end in All years.';
    field('clear-file').textContent=research?'Lock private view':'Remove local data';
    field('personal-options').hidden=false;
    field('access').hidden=true;
    input('private-password').value='';
    stop();year=ALL;refresh();
  }
  async function unlock() {
    const password=input('private-password').value;
    if(!password){
      field('file-status').textContent='Enter the password to unlock the private view.';
      input('private-password').focus();return;
    }
    input('private-password').value='';
    field('file-status').textContent='Opening private view…';
    input('private-password').disabled=input('unlock').disabled=input('upload').disabled=true;
    try{
      const response=await fetch('./data/research.bin',{cache:'no-store'});
      if(!response.ok)throw new Error();
      const records=await decryptResearch(data,password,await response.arrayBuffer());
      if(!records.daySupport){
        field('file-status').textContent='The private file is missing role dates. Reload to get the matching file.';
        return;
      }
      directory=indexPeople(records);research=records;syncFinder();activate(records);
    } catch {
      if(options.hidden)field('settings').click();
      field('file-status').scrollIntoView({block:'nearest'});
      field('file-status').textContent='Could not unlock the records. Check your password and connection.';
    } finally {
      input('private-password').disabled=input('unlock').disabled=input('upload').disabled=false;
    }
  }
  field('unlock').onclick=unlock;
  input('private-password').onkeydown=e=>{if(e.key==='Enter')field('unlock').click();};
  input('upload').onchange=async()=>{
    const file=input('upload').files?.[0];
    if(!file)return;
    input('upload').value='';stop();
    try{
      if(file.size>2_000_000)throw new Error('The local overlay must be smaller than 2 MB.');
      activate(validateOverlay(data,JSON.parse(await file.text())));
    } catch (error) {
      field('file-status').textContent=error instanceof SyntaxError?'Invalid JSON file.':String(error);
    }
  };
  input('personal-only').onchange=()=>{
    stop();year=ALL;
    if(only() && !kinds){
      input('show-paths').checked=true;readFilters(input('show-paths'));
    }
    tab=only() && research?'Personal':'Links';
    refresh();
  };
  field('path-options').onchange=e=>{
    readFilters(e.target);
    if(kinds && e.target instanceof HTMLInputElement && e.target.checked){stop();year=ALL;}
    refresh();if(person>=0)map.fit();
  };
  const stories=researchStories(data,field,pause,{
    current:()=>research,
    inspect:id=>{stories.explore();focusPerson(id);}
  });
  readFilters();rebuild();play.disabled=false;
  stories.show();
}

try {
  const [data,layouts,profiles,catalog,fit,coverage]=await Promise.all(['network','layouts','organizations','catalog','focus','coverage'].map(async file=>{
    const response=await fetch('./data/'+file+'.json');
    if(!response.ok)throw new Error('Could not load '+file+' ('+response.status+').');
    return response.json();
  }));
  if((data.layoutDataset??data.dataset)!==layouts.dataset)throw new Error('Layout version mismatch. Reload the page.');
  directoryCheck(coverage,data,field('coverage-summary'),field('directories'));
  run({...data,layouts,groups:Object.values(causes),organizations:organize(data,catalog,fit)},profiles);
} catch (error) {
  field('totals').textContent='Network unavailable';
  note.hidden=false;note.textContent=String(error);
  throw error;
}
