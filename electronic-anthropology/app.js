import {el} from '../shared/dom.js';
import {ALL,FIRST,periodName,periods,submit,validateOverlay,personalLinks} from './core/network.js';
import {networkMap, labelFor, format, sizeNames, palette, agePalette} from './map.js';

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

/** @param {import('./core/network.js').Dataset} data */
function run(data) {
  /** @typedef {import('./core/network.js').Graph} Graph */
  /** @typedef {import('./core/network.js').Link} Link */
  /** @type {Graph[]} */ let timeline=[];
  /** @type {number[]} */ let first=[];
  /** @type {Link[]} */ let personal=[];
  /** @type {import('./core/network.js').Overlay | null} */ let overlay=null;
  let scope='core',year=ALL,selected=-1,limit=18,timer=0;
  const graph=()=>timeline[year-FIRST];
  const filters=()=>({scope,roles:select('roles').value,excludeIndexed:input('exclude').checked});
  const map=networkMap(/** @type {HTMLCanvasElement} */ (field('map')),field('tip'),id=>{
    if(id<0 || selected===id) closePanel();
    else inspect(id,false);
  });
  const api=Object.freeze({submit:(/** @type {import('./core/network.js').Request} */ request)=>submit(data,request)});
  Object.assign(window,{ElectronicAnthropology:api});
  const style=()=>({
    size:/** @type {keyof typeof sizeNames} */ (select('size').value), color:select('color').value,
    labels:select('labels').value==='auto',lens:input('lens').checked
  });
  /** @param {number} ms */
  function paint(ms) {
    const appearance=style();
    map.show(graph(),first,data.groups,appearance,personal,selected,ms);
    const age=appearance.color==='age';
    const names=age?['Through 2015','2016–20','2021–26','Undated only']:data.groups.slice(0,scope==='core'?5:6);
    const colors=age?agePalette():palette();
    field('groups').replaceChildren(...(appearance.color==='plain'?[]:names.map((name,i)=>
      el('div',{},[el('i',{style:'background:'+colors[i]}),name]))));
    field('size-key').textContent=sizeNames[appearance.size];
    field('private-key').hidden=!personal.length;
  }
  function details() {
    if (selected<0)return;
    const n=graph().nodes[selected];
    if (!n?.people) {selected=-1;inspector.hidden=true;return;}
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
      button.onclick=()=>inspect(row.id,true);
      return button;
    }));
    if (!rows.length)field('neighbors').textContent='No recorded links under these filters.';
    field('more').hidden=rows.length<=limit;
  }
  function refresh(ms=0) {
    const frame=graph();
    personal=overlay && input('show-paths').checked ? personalLinks(data,overlay,
      {...filters(),through:year===ALL?'all':year},select('kind').value):[];
    slider.value=String(year);
    slider.setAttribute('aria-valuetext',periodName(year));
    field('period').textContent=periodName(year);
    field('meaning').textContent=year===ALL?'Includes undated':'Cumulative';
    field('totals').textContent=format(frame.count)+' organizations · '+format(frame.edges.length)+' links';
    const messages=[];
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
    selected=-1;inspector.hidden=true;options.hidden=true;
    field('settings').setAttribute('aria-expanded','false');
    paint(0);
  }
  /** @param {number} id @param {boolean} center */
  function inspect(id,center) {
    stop(); selected=id;limit=18;
    field('settings').setAttribute('aria-expanded','false');
    options.hidden=true;inspector.hidden=false;inspector.scrollTop=0;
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
    stop();scope=id;selected=-1;inspector.hidden=true;rebuild();
  };
  for(const id of ['roles','exclude'])field(id).onchange=()=>{stop();rebuild();};
  for(const id of ['size','labels','lens','color'])field(id).onchange=()=>paint(id==='size'?350:0);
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
  input('query').addEventListener('keydown',e=>{if(e.key==='Enter')field('results').querySelector('button')?.click();});
  field('about').onclick=()=>{stop(); guide.showModal();};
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
    if(e.key==='Escape'){closePanel();return;}
    if(e.code==='Slash'){e.preventDefault();field('find').click();}
    if(e.code==='Space' && !e.repeat && (e.target===document.body || e.target===slider)){
      e.preventDefault();toggle();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  document.addEventListener('themechange',()=>paint(0));
  field('clear-file').onclick=()=>{
    overlay=null;input('show-paths').checked=false;
    field('file-status').textContent='';field('personal-options').hidden=true;
    select('kind').replaceChildren();refresh();
  };
  input('upload').onchange=async()=>{
    const file=input('upload').files?.[0];
    if(!file)return;
    input('upload').value='';stop();
    try{
      if(file.size>2_000_000)throw new Error('The local overlay must be smaller than 2 MB.');
      const next=validateOverlay(data,JSON.parse(await file.text()));
      const types=[...new Set(next.paths.map(row=>row[4]))].sort();
      select('kind').replaceChildren(new Option('All disclosures','all'),
        ...types.map(t=>new Option(t.replaceAll('_',' '),t)));
      overlay=next;
      field('file-status').textContent='Loaded for this tab only.';
      field('personal-options').hidden=false;
      input('show-paths').checked=true;year=ALL;refresh();
    } catch (error) {
      field('file-status').textContent=error instanceof SyntaxError?'Invalid JSON file.':String(error);
    }
  };
  field('show-paths').onchange=()=>{if(input('show-paths').checked){stop();year=ALL;}refresh();};
  select('kind').onchange=()=>refresh();
  rebuild();play.disabled=false;
}

try {
  const response=await fetch('./data/network.json');
  if(!response.ok)throw new Error('Could not load the network ('+response.status+').');
  run(await response.json());
} catch (error) {
  field('totals').textContent='Network unavailable';
  note.hidden=false;note.textContent=String(error);
  throw error;
}
