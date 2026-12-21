import {el} from '../shared/dom.js';
import {lightSwitch} from '../shared/light-switch.js';
import {motionEnabled,motionChanges,setMotionChoice,motionChoice} from '../shared/motion.js';
import {ALL,FIRST,periodName,periods,submit,validateOverlay,personalLinks} from './core/network.js';
import {networkMap, labelFor, format, sizeNames, palette, agePalette} from './map.js';
import {decryptResearch} from './core/research.js';
import {showRecords} from './records.js';

// Take the key out of the address bar before fetching application data.
let accessKey=new URLSearchParams(location.hash.slice(1)).get('research');
if(accessKey!==null) history.replaceState(null,'',location.pathname+location.search);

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

/** @param {import('./core/network.js').Dataset} data */
function run(data) {
  /** @typedef {import('./core/network.js').Graph} Graph */
  /** @typedef {import('./core/network.js').Link} Link */
  /** @type {Graph[]} */ let timeline=[];
  /** @type {number[]} */ let first=[];
  /** @type {Link[]} */ let personal=[];
  /** @type {import('./core/network.js').Overlay | null} */ let overlay=null;
  /** @type {import('./core/research.js').Research | null} */ let research=null;
  let scope='core',year=ALL,selected=-1,other=-1,limit=18,timer=0,tab='Links';
  const graph=()=>timeline[year-FIRST];
  const filters=()=>({scope,roles:select('roles').value,excludeIndexed:input('exclude').checked,layout:select('layout').value});
  const request=()=>({...filters(),through:year===ALL?/** @type {const} */('all'):year});
  const motion=lightSwitch({
    button:/** @type {HTMLButtonElement} */(field('motion')),label:'Animations',dark:motionEnabled,
    marks:['<span class="motion-label">Animations</span><svg class="motion-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 7h6M3 12h4M1 17h6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 4v16l13-8z" fill="currentColor"/></svg>',''],
    flip:()=>setMotionChoice(motionEnabled()?'off':'on')
  });
  function syncMotion() {
    const on=motionEnabled();
    motion.show();
    motion.button.title='Animations '+(on?'on':'off')+(motionChoice()===null?' · Following device preference':' · Saved site preference');
    input('lens').disabled=!on;
    input('lens-settings').disabled=!on || !input('lens').checked;
    field('motion-note').hidden=on;
    if(timeline.length)paint(0);
  }
  syncMotion();
  motionChanges.addEventListener('change',syncMotion);
  const map=networkMap(/** @type {HTMLCanvasElement} */ (field('map')),field('tip'),(id,neighbor)=>{
    if(id<0 || (selected===id && other===neighbor)) closePanel();
    else inspect(id,false,neighbor);
  });
  const api=Object.freeze({submit:(/** @type {import('./core/network.js').Request} */ request)=>submit(data,request)});
  Object.assign(window,{ElectronicAnthropology:api});
  const style=()=>({
    size:/** @type {keyof typeof sizeNames} */ (select('size').value), color:select('color').value,
    animate:motionEnabled(),labels:select('labels').value==='auto',lens:input('lens').checked,colored:input('colored').checked,
    pull:input('pull').checked,pan:input('pan').checked,nodeLaw:select('node-law').value,edgeLaw:select('edge-law').value,
    boundary:input('boundary').checked,gradient:input('gradient').checked,
    radius:input('radius-scale').valueAsNumber/100,warp:input('warp-scale').valueAsNumber/100,zoom:input('zoom-scale').valueAsNumber/100,
    nodeScale:input('node-scale').valueAsNumber/100,edgeScale:input('edge-scale').valueAsNumber/100
  });
  /** @param {number} ms */
  function paint(ms) {
    const appearance=style();
    map.show(graph(),first,data.groups,appearance,personal,selected,other,ms);
    const age=appearance.color==='age';
    const names=age?['Through 2015','2016–20','2021–26','Undated only']:data.groups.slice(0,scope==='core'?5:6);
    const colors=age?agePalette():palette();
    const key=field('shared-key');
    key.classList.toggle('blend',appearance.gradient);
    key.style.setProperty('--left',colors[0]);
    key.style.setProperty('--right',colors[appearance.color==='plain'?0:2]);
    field('groups').replaceChildren(...(appearance.color==='plain'?[]:names.map((name,i)=>
      el('div',{},[el('i',{style:'background:'+colors[i]}),name]))));
    field('size-key').textContent=sizeNames[appearance.size]+(appearance.size==='equal' || appearance.nodeLaw==='linear'?'':' · '+appearance.nodeLaw);
    field('private-key').hidden=!personal.length;
  }
  function details() {
    const records=field('records');
    records.replaceChildren();
    if (selected<0)return;
    const n=graph().nodes[selected];
    if (!n?.people) {selected=other=-1;inspector.hidden=true;return;}
    /** @type {Map<number,{id:number,shared:number,paths:number}>} */
    const links = new Map();
    for(const [type,edges] of Object.entries({shared:graph().edges,paths:personal})) {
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
    const endpoints=field('endpoints');
    endpoints.replaceChildren();
    field('organization').hidden=!!pair;
    const pathsEnabled=year===ALL && input('show-paths').checked;
    const tabs=pair?[]:['Links'];
    if(research) {
      if(!pair || pair.shared)tabs.push('People');
      if(pathsEnabled && (!pair || pair.paths))tabs.push('Personal');
    }
    if(!tabs.includes(tab))tab=tabs[0]??'';
    field('tabs').hidden=tabs.length<2;
    field('tabs').replaceChildren(...tabs.map(t=>{
      const button=el('button',{'aria-pressed':String(t===tab)},[t]);
      button.onclick=()=>{stop();tab=t;details();};
      return button;
    }));
    field('connections').hidden=tab!=='Links';
    if(research && tab!=='Links')
      showRecords(records,data,research,request(),selected,other,select('kind').value,tab==='Personal');
    if(pair) {
      field('name').textContent='Connection';
      field('category').textContent=periodName(year)+' · '+pair.shared+(pair.shared===1?' shared person':' shared people')+
        (pair.paths?' · '+pair.paths+(pair.paths===1?' personal path':' personal paths'):'');
      for(const id of [selected,other]){
        const button=el('button',{},[graph().nodes[id].name+' →']);
        button.onclick=()=>inspect(id,true);
        endpoints.append(button);
      }
      if(!research)records.append(el('p',{class:'note'},['Open the private link to see individual records and sources.']));
      return;
    }
    const rows=[...links.values()].sort((a,b)=>b.shared-a.shared||b.paths-a.paths);
    field('name').textContent=n.name;
    field('category').textContent=n.group+' · '+periodName(year);
    field('stats').replaceChildren(...[
      ['Recorded people',format(n.people)],['Connections',format(n.degree)],
      ['Weighted links',format(n.strength)],['Katz centrality',n.katz.toFixed(3)]
    ].map(([name,value])=>el('div',{},[el('dt',{},[name]),el('dd',{},[value])])));
    const max=Math.max(1,timeline.at(-1)?.nodes[selected].degree??1);
    field('spark').replaceChildren(...timeline.map((frame,i)=>{
      const v=frame.nodes[selected].degree;
      return el('i',{class:i+FIRST<=year?'active':'',title:periodName(i+FIRST)+' · '+v+' links',style:'height:'+v*100/max+'%'});
    }));
    field('neighbors-title').textContent=personal.length?'Shared people · personal paths':'Shared people';
    field('neighbors').replaceChildren(...rows.slice(0,limit).map(row=>{
      const button=el('button',{},[el('span',{},[graph().nodes[row.id].name]),el('b',{},[row.shared])]);
      if(row.paths)button.append(el('em',{},[row.paths+' '+(row.paths===1?'path':'paths')]));
      button.onclick=()=>inspect(selected,false,row.id);
      return button;
    }));
    if (!rows.length)field('neighbors').textContent='No recorded links under these filters.';
    field('more').hidden=rows.length<=limit;
  }
  function refresh(ms=0) {
    const frame=graph();
    personal=overlay && input('show-paths').checked ? personalLinks(data,overlay,
      request(),select('kind').value):[];
    slider.value=String(year);
    slider.setAttribute('aria-valuetext',periodName(year));
    field('period').textContent=periodName(year);
    field('meaning').textContent=year===ALL?'Includes undated':'Cumulative';
    field('totals').textContent=format(frame.count)+' organizations · '+format(frame.edges.length)+' links';
    const messages=[];
    if(research)messages.push('Private view');
    if(select('roles').value!=='all')messages.push(select('roles').selectedOptions[0].text);
    if(input('exclude').checked)messages.push('Index-only excluded');
    if(overlay && input('show-paths').checked)messages.push(year===ALL?
      format(personal.length)+' pairs with personal paths':'Personal paths in All years only');
    field('filter-note').textContent=messages.join(' · ');
    for(const [i,bar] of [...field('bars').children].entries())bar.classList.toggle('active',i+FIRST<=year);
    details();paint(ms);
  }
  function rebuild() {
    const query=filters();
    const three=query.layout.endsWith('3');
    field('rotation').hidden=!three;
    field('layout-note').textContent=three?'Drag to rotate · Shift-drag to pan':query.layout==='smacof'?
      (scope==='core'?'Fitted to direct overlap':'Fitted to direct and indirect overlap'):
      query.layout==='tsne2'?'Nearby dots favor similar rosters.':'Shared people pull nodes together.';
    timeline=periods.map(y=>submit(data,{...query,through:y===ALL?'all':y}));
    first=graph().nodes.map(node=>FIRST+timeline.findIndex(g=>g.nodes[node.id].people>0));
    const max=Math.max(1,timeline.at(-1)?.edges.length??1);
    field('bars').replaceChildren(...timeline.map(g=>el('i',{style:'height:'+100*g.edges.length/max+'%'})));
    for(const id of ['core','all'])field(id).setAttribute('aria-pressed',String(id===scope));
    refresh(440);
  }
  function stop() {
    clearTimeout(timer);timer=0;
    play.setAttribute('aria-label','Play');play.title='Play cumulative history (Space)';
    field('play-symbol').setAttribute('d','M7 4 20 12 7 20Z');
  }
  const interval=()=>1080/Number(select('speed').value);
  function advance() {
    year++;
    refresh(Math.min(interval()*.87,800));
    if(year===ALL)stop();
    else timer=window.setTimeout(advance,interval());
  }
  function toggle() {
    if(timer){stop();return;}
    if(year===ALL) {
      year=FIRST;
      refresh(235);
    }
    play.setAttribute('aria-label','Pause');play.title='Pause (Space)';
    field('play-symbol').setAttribute('d','M6 5h4v14H6ZM14 5h4v14h-4Z');
    timer=window.setTimeout(advance,interval());
  }
  function closePanel() {
    selected=other=-1;inspector.hidden=true;options.hidden=!pinned.matches;
    field('records').replaceChildren();
    field('settings').setAttribute('aria-expanded','false');
    paint(0);
  }
  /** @param {number} id @param {boolean} center @param {number} [neighbor] */
  function inspect(id,center,neighbor=-1) {
    stop(); selected=id;other=neighbor;limit=18;tab=other<0?'Links':'People';
    field('settings').setAttribute('aria-expanded','false');
    options.hidden=!pinned.matches;inspector.hidden=false;inspector.scrollTop=0;
    details();paint(0);
    if(center)map.center(id);
  }
  function search() {
    const text=input('query').value.toLowerCase().trim();
    const found=graph().nodes.filter(n=>n.people && (n.name.toLowerCase().includes(text)||labelFor(n).toLowerCase().includes(text)));
    const results=field('results');
    results.replaceChildren(...found.slice(0,75).map(n=>{
      const item=el('button',{},[el('span',{},[n.name]),el('b',{},[format(n.degree)])]);
      item.onclick=()=>{finder.close();inspect(n.id,true);};
      return item;
    }));
    if(!found.length)results.textContent='No results in this view. Try All organizations or All years.';
    if(found.length>75)results.append(el('p',{class:'note'},['Showing 75 of '+format(found.length)+'. Type more to narrow the list.']));
  }
  for(const id of ['core','all'])field(id).onclick=()=>{
    if (id===scope)return;
    stop();scope=id;selected=other=-1;inspector.hidden=true;rebuild();
  };
  for(const id of ['roles','exclude','layout'])field(id).onchange=()=>{stop();rebuild();};
  field('lens').onchange=syncMotion;
  for(const id of ['size','labels','boundary','gradient','color','node-law','edge-law','colored','pan','pull']) {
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
    const open=options.hidden;
    closePanel();options.hidden=!open;
    field('settings').setAttribute('aria-expanded',String(open));
  };
  field('more').onclick=()=>{limit+=40;details();};
  field('find').onclick=()=>{
    stop();input('query').value='';search();finder.showModal();input('query').focus();
  };
  input('query').oninput=search;
  input('query').addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();field('results').querySelector('button')?.click();}
  });
  field('about').onclick=()=>{stop(); guide.showModal();};
  field('provisional').onclick=()=>field('about').click();
  for(const button of document.querySelectorAll('[data-close]'))button.addEventListener('click',()=>{
    const dialog=button.closest('dialog');
    if(dialog)dialog.close();else closePanel();
  });
  for(const dialog of [guide,finder])dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  field('in').onclick=()=>map.zoom(1.32);
  field('out').onclick=()=>map.zoom(1/1.32);
  field('fit').onclick=()=>map.fit();
  play.onclick=toggle;
  slider.oninput=()=>{stop();year=slider.valueAsNumber;refresh(310);};
  field('timeline').addEventListener('wheel',e=>{
    e.preventDefault();
    if (!e.deltaY && !e.deltaX)return;
    stop();year=Math.max(FIRST,Math.min(ALL,year+Math.sign(e.deltaY||e.deltaX)));refresh(240);
  },{passive:false});
  for(const y of [FIRST,2015,2020,2025,ALL]) {
    field('ticks').append(el('span',{style:'left:'+100*(y-FIRST)/(ALL-FIRST)+'%'},[y===ALL?'All':String(y)]));
  }
  document.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||finder.open||guide.open)return;
    if(e.key==='Escape'){if(other>=0)inspect(selected,false);else closePanel();return;}
    if(e.target===input('private-link'))return;
    if(e.code==='Slash'){e.preventDefault();field('find').click();}
    if(e.code==='Space' && !e.repeat && (e.target===document.body || e.target===slider)){
      e.preventDefault();toggle();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  document.addEventListener('themechange',()=>paint(0));
  field('clear-file').onclick=()=>{
    research=null;overlay=null;input('show-paths').checked=false;
    field('access').hidden=false;
    field('file-status').textContent='';field('personal-options').hidden=true;
    select('kind').replaceChildren();refresh();
  };
  /** @param {import('./core/network.js').Overlay} next */
  function activate(next) {
    const types=[...new Set(next.paths.map(row=>row[4]))].sort();
    select('kind').replaceChildren(new Option('All disclosures','all'),
      ...types.map(t=>new Option(t.replaceAll('_',' '),t)));
    overlay=next;
    field('file-status').textContent=research?'Private view unlocked until you lock or reload. Personal paths appear in All years.':'Loaded for this tab only.';
    field('clear-file').textContent=research?'Lock private view':'Remove local data';
    field('personal-options').hidden=false;
    field('access').hidden=true;
    input('private-link').value='';
    input('show-paths').checked=true;stop();year=ALL;refresh();
  }
  /** @param {string} token */
  async function unlock(token) {
    input('private-link').value='';
    field('file-status').textContent='Opening private view…';
    input('unlock').disabled=input('upload').disabled=true;
    try{
      const response=await fetch('./data/research.bin',{cache:'no-store'});
      if(!response.ok)throw new Error();
      research=await decryptResearch(data,token,await response.arrayBuffer());
      activate(research);
    } catch {
      if(options.hidden)field('settings').click();
      field('file-status').scrollIntoView({block:'nearest'});
      field('file-status').textContent='Could not unlock this dataset. Check the private link and try again.';
    } finally {
      input('unlock').disabled=input('upload').disabled=false;
    }
  }
  field('unlock').onclick=()=>unlock(input('private-link').value.trim().split('#research=').at(-1)??'');
  input('private-link').onkeydown=e=>{if(e.key==='Enter')field('unlock').click();};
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
  field('show-paths').onchange=()=>{if(input('show-paths').checked){stop();year=ALL;}refresh();};
  select('kind').onchange=()=>refresh();
  rebuild();play.disabled=false;
  if(accessKey!==null){void unlock(accessKey);accessKey=null;}
}

try {
  const [data,layouts]=await Promise.all(['network','layouts'].map(async file=>{
    const response=await fetch('./data/'+file+'.json');
    if(!response.ok)throw new Error('Could not load '+file+' ('+response.status+').');
    return response.json();
  }));
  if(data.dataset!==layouts.dataset)throw new Error('Layout version mismatch. Reload the page.');
  run({...data,layouts});
} catch (error) {
  field('totals').textContent='Network unavailable';
  note.hidden=false;note.textContent=String(error);
  throw error;
}
