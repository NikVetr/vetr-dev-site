import {el} from '../shared/dom.js';
import {causes} from './core/catalog.js';
import {ALL,submit} from './core/network.js';
import {checkStudy,distribution,timingWindows,pathComparison} from './core/stories.js';
import {pct,followThrough,weighting,strength,families,matching,pathEvidence} from './story-details.js';
import {format,labelFor,palette} from './map.js';
import {evidencePage} from './evidence.js';

/** @typedef {import('./core/stories.js').Study} Study */
/** @typedef {import('./core/network.js').Dataset} Dataset */

const note=(/** @type {string} */ text)=>el('p',{class:'story-note'},[text]);
const live=()=>el('div',{class:'story-reading','aria-live':'polite','aria-atomic':'true'});
const caption=(/** @type {string} */ text)=>el('figcaption',{},[text]);
const headline=(/** @type {string} */ value,/** @type {string} */ label)=>
  el('div',{class:'story-value'},[el('strong',{},[value]),el('span',{},[label])]);
const source=(/** @type {string} */ title,/** @type {string} */ url)=>
  el('a',{href:url,target:'_blank',rel:'noopener noreferrer'},[title+' ↗']);
const compareNote='Each simulation reassigns affiliations while keeping each person’s number of affiliations, each organization’s recorded roster size and the role combinations at both ends. Exchanges stay within size bands (1, 2–9, 10+) and separate the original 38 intensively researched organizations from later additions.';
const rangeNote='Four seeded runs produced 500 simulated networks. The middle 95% describes variation across those networks. Missing records, inaccurate dates and selective research can introduce further uncertainty.';

/** @param {string} label @param {string[]} names @param {(index:number)=>void} change */
function choices(label,names,change){
  const buttons=names.map((name,i)=>{
    const button=el('button',{'aria-pressed':String(i===0)},[name]);
    button.onclick=()=>{
      for(const b of buttons)b.setAttribute('aria-pressed',String(b===button));
      change(i);
    };
    return button;
  });
  return el('div',{class:'story-choices',role:'group','aria-label':label},buttons);
}

/** @param {string} name @param {()=>void} update @param {boolean} [checked] */
function toggle(name,update,checked=false){
  const input=document.createElement('input');
  input.type='checkbox';input.checked=checked;input.onchange=update;
  return {input,label:el('label',{class:'check'},[input,name])};
}

/** @param {Study} study */
function causeStory(study){
  const more=followThrough('Compare counting rules','Do people with many affiliations drive the pattern?');
  const samples=['All roles','Match type','Stricter roles','Dated only'];
  const reading=live(),explanation=note('');
  const names=['overall','animals','ai','health','community','priorities','risk','reasoning','climate'];
  const labels=['All causes','Animal welfare','AI','Health & development','EA community','Cause prioritization','Global risks','Reasoning & forecasting','Climate'];
  let mode=0,selected=0;
  const models=[study.base,study.type,study.strict,study.dated];
  const rows=names.map((key,i)=>{
    const observed=el('strong'),expected=el('span',{class:'expected'});
    const plot=el('span',{class:'cause-track','aria-hidden':'true'},[
      el('i',{class:'interval'}),el('i',{class:'bridge'}),el('i',{class:'mean'}),el('i',{class:'actual'})]);
    const row=el('button',{class:'cause-row'},[el('span',{},[labels[i]]),plot,observed,expected]);
    if(i){
      const idx=Object.keys(causes).indexOf(key);
      row.style.setProperty('--color',palette()[idx]);
    }
    row.onclick=()=>{selected=i;update();};
    return {row,observed,expected,plot};
  });
  function update(){
    const values=models[mode].causes;
    weighting(more,models[mode],samples[mode]);
    const v=values[names[selected]];
    const [low,high]=v.interval;
    rows.forEach(({row,observed,expected,plot},i)=>{
      const item=values[names[i]],value=item.within/item.total;
      row.setAttribute('aria-pressed',String(selected===i));
      observed.textContent=pct(value);
      expected.textContent=pct(item.mean);
      row.setAttribute('aria-label',labels[i]+', observed '+pct(value)+', simulated '+pct(item.mean));
      for(const [name,n] of Object.entries({actual:value,mean:item.mean,low:item.interval[0],high:item.interval[1]})){
        plot.style.setProperty('--'+name,n*100+'%');
      }
    });
    reading.replaceChildren(headline(pct(v.within/v.total),'observed'),headline(pct(v.mean),'simulated mean'),
      el('p',{},[selected?
        format(v.within)+' of '+format(v.total)+' connections counted from '+labels[selected]+' reached another organization in that field.':
        format(v.within)+' of '+format(v.total)+' shared-person counts connected two organizations in the same field.',
        ' The middle 95% of simulations ran from '+pct(low)+' to '+pct(high)+'.',
        v.total<50?' This field has very few observations.':'']));
    explanation.textContent=[
      'All recorded roles, including participation and advisory work.',
      'Each exchange also preserves the type of organization, such as research or funding.',
      'Staff, leadership or board roles at both ends. Excludes chapters, hosted projects, index-only evidence and flagged observations.',
      'Only records with usable dates through 2026. These can include observation dates.'
    ][mode];
  }
  const controls=choices('Comparison sample',samples,i=>{mode=i;update();});
  update();
  return {
    more,title:'How often do affiliations share a cause?',
    lead:'Most overlaps cross fields. Yet people appear on two rosters in the same field far more often than the sizes of those rosters alone would suggest.',
    reading,controls:[controls,explanation],
    figure:[caption('Share of connections within the same primary cause'),
      el('div',{class:'cause-row cause-axis'},[el('span',{},['Primary cause']),el('div',{},[el('span',{},['0%']),el('b',{},['50%']),el('span',{},['100%'])]),el('span',{},['Actual']),el('span',{},['Sim.'])]),
      ...rows.map(r=>r.row),note('Select a row for counts. The colored dot marks the observed share. The hollow circle and band show the simulated mean and middle 95%.')],
    method:['One shared person counts once per organization pair. In a field row, count from each end in that field. A link within animal welfare contributes twice to its row and once to the overall total. Primary cause is the first tag in the catalog. It describes the organization, without implying a personal motivation.',
      'Equal person weighting averages each person’s fraction of same-field pairs among people with at least two organizations. Equal pair weighting counts a linked pair once however many people it shares. We recompute each measure in each simulation.',compareNote,rangeNote]
  };
}

/** @param {Study} study */
function coreStory(study){
  const more=followThrough('Break down the overlap','Which pairs account for the difference?');
  const reading=live(),explanation=note('');
  const holdCause=toggle('Match primary cause',update,true),holdType=toggle('Match organization type',update,true);
  const narrow=toggle('Exclude the cross-cause comparison tier',update);
  const plots=['People on multiple Core rosters','Core pairs sharing at least one person','Shared-person counts across Core pairs'].map(title=>{
    const value=el('strong'),low=el('span'),high=el('span'),text=el('span');
    const bins=Array.from({length:64},()=>el('i'));
    const plot=el('div',{class:'distribution','aria-hidden':'true'},[
      el('span',{class:'dist-band'}),...bins,el('span',{class:'dist-actual'})]);
    const box=el('div',{class:'dist-row'},[el('h3',{},[title,value]),plot,el('div',{class:'dist-scale'},[low,text,high])]);
    return {box,bins,plot,value,text,low,high};
  });
  function update(){
    const model=holdCause.input.checked?(holdType.input.checked?study.both:study.field):(holdType.input.checked?study.type:study.base);
    const group=narrow.input.checked?'narrow':'core';
    const rows=model[group];
    strength(more,model.strength[group],group==='core'?'Core':'Narrower Core');
    plots.forEach((plot,i)=>{
      const {mean,observed,low,high}=distribution(rows[i]);
      // Keep the horizontal scale fixed across both matching toggles for a given tier definition.
      const all=[study.base,study.type,study.field,study.both].map(s=>s[group][i].draws);
      const min=Math.floor((Math.min(observed,...all.map(v=>v[0]))-10)/20)*20;
      const max=Math.ceil((Math.max(observed,...all.map(v=>v[v.length-1]))+10)/20)*20;
      const pos=(/** @type {number} */ n)=>(n-min)/(max-min);
      const hist=plot.bins.map(()=>0);
      for(const n of rows[i].draws)hist[Math.floor(pos(n)*hist.length)]++;
      const peak=Math.max(...hist);
      plot.bins.forEach((b,j)=>b.style.height=100*hist[j]/peak+'%');
      plot.plot.style.setProperty('--low',pos(low)*100+'%');
      plot.plot.style.setProperty('--high',pos(high)*100+'%');
      plot.plot.style.setProperty('--actual',pos(observed)*100+'%');
      plot.value.textContent=format(observed);
      plot.text.textContent='Mean '+mean.toFixed(1)+' · 95% range '+Math.round(low)+'–'+Math.round(high);
      plot.low.textContent=format(min);plot.high.textContent=format(max);
    });
    const a=distribution(rows[2]),b=distribution(rows[1]);
    reading.replaceChildren(headline(format(a.observed),'observed'),headline(format(Math.round(a.mean)),'simulated mean'),
      el('p',{},['Count one person per linked pair first. That leaves '+format(a.observed-b.observed)+
        ' additional shared-person counts, compared with '+format(Math.round(a.mean-b.mean))+' in the simulations on average.']));
    explanation.textContent=holdCause.input.checked && holdType.input.checked?
      'With both matches, the number of linked pairs falls inside the simulated range. The total number of shared people counted across pairs is higher.':
      'Changing what stays fixed changes the comparison. Each simulation still preserves role combinations and recorded roster sizes.';
  }
  update();
  return {
    more,title:'Do the same organizations share people repeatedly?',
    lead:'Two organizations with three people in common make one linked pair and three shared-person counts. Compare those measures as you change which affiliations can be exchanged.',
    reading,controls:[holdCause.label,holdType.label,narrow.label,explanation],
    figure:[caption('Overlap within Core'),el('div',{class:'story-key'},[el('span',{class:'rule'},['Observed']),el('span',{class:'bars'},['500 simulations']),el('span',{class:'band'},['Middle 95%'])]),
      ...plots.map(p=>p.box),note('Each row has its own count scale. Taller bars mean more simulations in that part of the range.')],
    method:[compareNote,rangeNote,'The reference pool includes all 458 records. Core contains 156 records, or 146 without the comparison tier. Holding cause and type fixed limits which exchanges remain possible. Neither setting supplies a comparison with another professional community. That would require a separately sampled population with comparable fields, ages, locations and research coverage.']
  };
}

/** @param {string} tag @param {Record<string,string|number>} attrs */
function svg(tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
  return node;
}

/** @param {Study} study @param {Dataset} data */
function lineageStory(study,data){
  const g=submit(data);
  const renamed='https://www.givingwhatwecan.org/blog/announcement-renaming-of-legal-entity-to-effective-ventures-foundation';
  const givewell='https://coefficientgiving.org/our-history/';
  const points=[
    {id:11,x:78,y:22,year:2017,url:givewell,text:'Coefficient Giving traces its origins to GiveWell Labs. It became independent from GiveWell as the Open Philanthropy Project in 2017.'},
    {id:23,x:78,y:76,year:2011,url:givewell,text:'GiveWell and Good Ventures began the collaboration that gave rise to GiveWell Labs, the predecessor of Coefficient Giving.'},
    {id:24,x:42,y:87,year:2024,url:'https://www.givingwhatwecan.org/blog/spin-out',text:'Giving What We Can announced that it had left the Effective Ventures foundations to operate through independent charities.'},
    {id:12,x:16,y:66,year:2022,url:renamed,text:'The legal entities that hosted several projects adopted the Effective Ventures name. The Centre for Effective Altruism continued as a project.'},
    {id:10,x:16,y:30,year:2022,url:renamed,text:'The Centre for Effective Altruism kept its program name when its host became Effective Ventures. Earlier references to CEA can refer to different units.'},
    {id:0,x:42,y:10,year:2025,url:'https://80000hours.org/2025/05/80000-hours-completes-spin-out-from-effective-ventures/',text:'80,000 Hours announced that it had completed its separation from Effective Ventures in May 2025.'}
  ];
  const drawing=svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'});
  /** @type {{p:typeof points[number],q:typeof points[number],line:SVGElement,n:number}[]} */ const edges=[];
  for(const [i,p] of points.entries())for(const q of points.slice(i+1)){
    const edge=g.edges.find(e=>e.a===Math.min(p.id,q.id) && e.b===Math.max(p.id,q.id));
    if(!edge)continue;
    const line=svg('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,'stroke-width':1+edge.weight*.38,'vector-effect':'non-scaling-stroke'});
    drawing.append(line);
    edges.push({p,q,line,n:edge.weight});
  }
  const reading=live(),detail=el('div',{class:'family-detail'});
  const dots=points.map(p=>{
    const node=g.nodes[p.id];
    const button=el('button',{style:'left:'+p.x+'%;top:'+p.y+'%','aria-label':node.name},
      [el('i'),el('span',{},[labelFor(node)])]);
    button.onclick=()=>select(p);
    return button;
  });
  /** @param {typeof points[number]} focus */
  function select(focus){
    dots.forEach((dot,i)=>dot.setAttribute('aria-pressed',String(points[i]===focus)));
    const records=[];
    for(const {p,q,line,n} of edges){
      const peer=p===focus?q:q===focus?p:null;
      line.classList.toggle('lit',!!peer);
      if(peer)records.push({peer,n});
    }
    records.sort((a,b)=>b.n-a.n);
    const name=g.nodes[focus.id].name;
    reading.replaceChildren(el('div',{class:'family-heading'},[focus.year+' · '+name]),
      el('p',{},[focus.text,' ',source('Source',focus.url)]));
    detail.replaceChildren(el('h3',{},['People shared with '+name]),...records.map(({peer,n})=>{
      const b=el('button',{},[labelFor(g.nodes[peer.id]),el('b',{},[n])]);
      b.onclick=()=>dots[points.indexOf(peer)].click();
      return b;
    }));
  }
  select(points[0]);
  const more=followThrough('Set the six aside','How much overlap remains without these six?');
  families(more,g,points.map(p=>p.id),study);
  const remaining=distribution(study.omit.core[2]);
  return {
    more,title:'One institution can leave several names on the map',
    lead:'The four largest overlaps in Core connect six organizations. Some shared a host. Others grew out of the same project. Select an organization to see its history.',
    reading,controls:[detail],
    figure:[caption('Six organizations with shared histories'),
      el('div',{class:'family-map'},[drawing,...dots]),
      note('Line width increases with the number of people in common across all years. Positions group related histories. Lines do not imply a legal relationship.')],
    method:['We selected these six after inspecting the four strongest Core pairs. Removing all six, then matching both primary cause and organization type, leaves '+remaining.observed+' shared-person counts within Core versus a simulated mean of '+remaining.mean.toFixed(1)+'. Other shared hosts and spinouts may remain.',compareNote,rangeNote]
  };
}

/** @param {Dataset} data */
function timingStory(data){
  const comparison=followThrough('Compare similar pairs','What happens when we match roster sizes?');
  const reading=live(),subtitle=note('');
  const more=toggle('At least five people on each roster',recalculate);
  const same=toggle('Same primary cause only',recalculate);
  const range=document.createElement('input');
  range.type='range';range.min='2014';range.max='2023';range.value='2022';
  range.setAttribute('aria-label','Starting year');range.oninput=update;
  const chart=el('div',{class:'trend'});
  const yearLabel=el('strong');
  const table=el('table',{class:'trend-table'});
  const groups=/** @type {const} */ (['linked','unlinked']);
  const plot=svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'});
  const cursor=el('div',{class:'trend-cursor'});
  const lines=groups.map(group=>{
    const line=svg('polyline',{class:group,'vector-effect':'non-scaling-stroke'});
    plot.append(line);
    return line;
  });
  const grid=[0,20,40,60].map(n=>el('div',{class:'trend-grid',style:'bottom:'+100*n/60+'%'},[el('span',{},[n+'%'])]));
  const buttons=Array.from({length:10},(_,j)=>{
    const year=2014+j;
    const mark=el('button',{style:'left:'+100*j/9+'%','aria-label':'Start in '+year},
      [el('i',{class:'linked'}),el('i',{class:'unlinked'}),el('span',{},[year])]);
    mark.onclick=()=>{range.value=String(year);update();};
    return mark;
  });
  chart.append(...grid,plot,cursor,...buttons);
  /** @type {ReturnType<typeof timingWindows>} */ let values;
  function recalculate(){
    values=timingWindows(data,{minimum:more.input.checked?5:1,sameCause:same.input.checked});
    table.replaceChildren(el('thead',{},[el('tr',{},['Start','Linked','Unlinked'].map(t=>el('th',{},[t])))]));
    const body=el('tbody');
    values.forEach(row=>{
      const cells=groups.map(group=>{
        const {gained,total}=row[group];
        return el('td',{},[gained+' / '+format(total)+' ('+pct(gained/total)+')']);
      });
      body.append(el('tr',{},[el('th',{},[row.year]),...cells]));
    });
    table.append(body);
    groups.forEach((group,i)=>{
      const coords=values.map((row,j)=>{
        const {gained,total}=row[group];
        const y=100*gained/total/.6;
        if(!total || y>100)throw new Error('Check coverage and timing chart scale.');
        const dot=buttons[j].querySelectorAll('i')[i];
        dot.style.bottom=y+'%';
        return (100*j/9)+','+(100-y);
      });
      lines[i].setAttribute('points',coords.join(' '));
    });
    update();
  }
  function update(){
    const idx=Number(range.value)-2014;
    const {year,linked,unlinked,organizations}=values[idx];
    matching(comparison,values[idx]);
    yearLabel.textContent=year+' → '+(year+3);
    cursor.style.left=100*idx/9+'%';
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===idx)));
    reading.replaceChildren(headline(pct(linked.gained/linked.total),'already linked'),
      headline(pct(unlinked.gained/unlinked.total),'previously unlinked'),
      el('p',{},['By '+(year+3)+', '+linked.gained+' of '+format(linked.total)+' linked pairs and '+
        unlinked.gained+' of '+format(unlinked.total)+' unlinked pairs had gained at least one shared person.']));
    subtitle.textContent=organizations+' organizations met the starting roster minimum in '+year+'. '+
      (year===2023?'This window includes a sharp increase in documentation in 2026.':'Move the slider to compare three-year windows.');
  }
  recalculate();
  return {
    more:comparison,title:'Does earlier overlap predict more overlap?',
    lead:'Start with organizations already in the dated record. Group each pair by whether it shared anyone then. Three years later, how many pairs have added a shared person?',
    reading,controls:[more.label,same.label,subtitle],
    figure:[caption('Pairs gaining a shared person in the next three years'),
      el('div',{class:'story-key'},[el('span',{class:'linked'},['Already linked']),el('span',{class:'unlinked'},['Previously unlinked'])]),
      chart,el('div',{class:'year-choice'},[yearLabel,range]),
      note('The horizontal axis shows the starting year. Each window overlaps the next.'),
      el('details',{},[el('summary',{},['See the underlying counts']),table])],
    method:['Only dated affiliations enter this comparison. A pair gains a shared person when its distinct overlap count rises. Dates can refer to a documented role, an observation or the end of a reporting period. The data cannot distinguish hiring from later documentation.',
      'Classify the smaller and larger starting rosters using bands of 1, 2–4, 5–9, 10–19, 20–49 or 50+ recorded people. Separate pairs with the same primary cause from pairs with different causes. For groups containing both linked and unlinked pairs, average the unlinked rates weighted by the number of linked pairs in each group. The alternatives use exact sizes or additionally match the number of extensively researched organizations.',
      'Roster size, shared hosts, geography and research effort can all affect the rates. Try both restrictions together. Small groups can fluctuate sharply. Of the 2,134 links across all years, only 709 have usable dates at both ends. A prospective hiring study would need applicant pools and appointment dates.']
  };
}

/** @typedef {{current:()=>import('./core/research.js').Research|null,inspect:(id:number)=>void}} PrivateView */
/** @param {Dataset} data @param {(id:string)=>HTMLElement} field @param {()=>void} pause @param {PrivateView} access */
export function researchStories(data,field,pause,access){
  const panel=field('stories'),nav=field('story-nav');
  const links=[...nav.querySelectorAll('a')];
  const workspace=[field('workspace'),field('playback')];
  const title=document.title;
  /** @type {Promise<Study>|undefined} */ let pending;
  function load(){
    pending??=fetch('./data/stories.json').then(async response=>{
      if(!response.ok)throw new Error('Could not load research results.');
      return checkStudy(data,await response.json());
    });
    return pending;
  }
  function explore(){
    if(panel.hidden)return;
    history.pushState(null,'',location.pathname+location.search);
    show();
    links[0].focus();
  }
  let version=0;
  async function show(){
    const ticket=++version;
    const evidence=location.hash==='#story/evidence' || location.hash.startsWith('#story/evidence/');
    const route=evidence?'#story/evidence':location.hash;
    const index=links.findIndex(link=>link.hash===route);
    const open=index>0;
    links.forEach((a,i)=>{
      if(i===(open?index:0))a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    for(const part of workspace)part.inert=open;
    document.body.classList.toggle('reading-story',open);
    panel.hidden=!open;
    panel.replaceChildren();
    document.title=open?links[index].textContent+' · '+title:title;
    if(!open)return;
    pause();
    panel.append(note('Loading research…'));
    try{
      const study=await load();
      if(ticket!==version)return;
      if(evidence){
        const topic=location.hash.split('/')[2]||'careers';
        panel.replaceChildren(evidencePage(topic));
        panel.scrollTop=0;
        if(!nav.contains(document.activeElement))panel.focus({preventScroll:true});
        return;
      }
      const pages={'#story/causes':()=>causeStory(study),'#story/paths':()=>pathsStory(study,access),
        '#story/core-ties':()=>coreStory(study),'#story/lineage':()=>lineageStory(study,data),'#story/timing':()=>timingStory(data)};
      const page=pages[/** @type {keyof typeof pages} */(links[index].hash)]();
      const related={
        '#story/causes':['rosters','Whose records are missing?'],
        '#story/paths':['careers','What did the career review find?'],
        '#story/core-ties':['history','What if we combine related organizations?'],
        '#story/lineage':['funding','Which came first, funding or staff overlap?'],
        '#story/timing':['starts','Did hiring at AI organizations accelerate?']
      };
      const [topic,question]=related[/** @type {keyof typeof related} */(route)];
      const next=links[(index+1)%links.length];
      const article=el('article',{'aria-labelledby':'story-title'},[
        el('div',{class:'story-copy'},[
          el('div',{class:'story-kicker'},['Study 0'+index+'  /  0'+Object.keys(pages).length+'   ·   '+links[index].textContent]),
          el('h2',{id:'story-title'},[page.title]),el('p',{class:'story-lead'},[page.lead]),
          page.reading,el('div',{class:'story-controls'},page.controls),page.more.jump,
          el('a',{class:'evidence-link',href:'#story/evidence/'+topic},[question+' →'])]),
        el('figure',{},page.figure),
        page.more.section,
        el('div',{class:'story-bottom'},[
          el('details',{},[el('summary',{},['Methods & limitations']),
            ...page.method.map(p=>el('p',{},[p])),
            el('p',{},[source('Data and methods','https://github.com/NikVetr/vetr-dev-site/tree/main/electronic-anthropology')])]),
          el('div',{class:'story-sample'},['22 Dec 2026 · Core + Adjacent · Independent of Explore filters']),
          el('a',{href:next.hash},[next===links[0]?'Back to Explore':'Next · '+next.textContent,' →'])])
      ]);
      panel.replaceChildren(article);
      panel.scrollTop=0;
      if(!nav.contains(document.activeElement))panel.focus({preventScroll:true});
    }catch(error){
      if(ticket!==version)return;
      pending=undefined;
      panel.replaceChildren(el('p',{role:'alert'},['Story unavailable. ',String(error),' ',el('a',{href:'#explore'},['Return to Explore'])]));
    }
  }
  window.addEventListener('hashchange',show);
  return {show,explore};
}

/** @param {Study} study @param {PrivateView} access */
function pathsStory(study,access){
  const more=followThrough('Compare roles and cause tags','How much depends on the definition?');
  let wider=false;
  const rule=choices('Cause tags',['Primary cause','Any tag'],i=>{wider=i===1;update();});
  const tagNote=note('');
  const reading=live(),summary=caption(''),noteBox=note('');
  const labels=/** @type {Record<string,string>} */({...causes,ai:'AI'});
  const keys=Object.keys(study.paths.all);
  const a=document.createElement('select'),b=document.createElement('select');
  for(const menu of [a,b]){
    for(const key of keys)menu.add(new Option(labels[key],key));
    menu.onchange=update;
  }
  a.value='animals';b.value='ai';
  const work=toggle('Staff or leadership at both ends',update);
  const controls=el('div',{class:'path-fields'},[el('label',{},['First field',a]),el('label',{},['Compare with',b])]);
  const table=el('div',{class:'path-table'}),people=el('div',{class:'path-people'});
  function update(){
    for(const menu of [a,b])for(const opt of menu.options)opt.disabled=opt.value===(menu===a?b:a).value;
    const x=a.value,y=b.value;
    const sample=work.input.checked?'work':'all';
    const dataset=(wider?study.wider:study.paths)[sample];
    pathEvidence(more,study,x,y,labels,wider,sample);
    tagNote.textContent=wider?'Each comparison excludes organizations tagged with both fields.':'Each organization counts in its primary field only.';
    const t=dataset[x][y];
    const total=t.first+t.second+t.tied+t.undated;
    const names=[labels[x]+' earlier',labels[y]+' earlier','Same year','Missing date'];
    const values=[t.first,t.second,t.tied,t.undated];
    reading.replaceChildren(headline(format(total),'in both fields'),
      headline(format(t.first+t.second),'with distinct years'),
      el('p',{},[format(total)+' of '+format(t.people)+' people recorded in '+labels[x]+
        ' also appear in '+labels[y]+' ('+pct(total/t.people)+'). '+
        (total?labels[x]+' appears earlier for '+t.first+' and '+labels[y]+' for '+t.second+'. The records alone cannot establish job moves.':'There are no shared people under this definition.')]));
    noteBox.textContent=work.input.checked?'Staff and leadership only. Excludes observations based solely on search indexes.':
      'Includes board, advisory and program roles. Choose staff or leadership to narrow the comparison.';
    summary.textContent=labels[x]+' and '+labels[y]+' · first dated appearances';
    const strip=el('div',{class:'path-strip','aria-hidden':'true'});
    const legend=el('div',{class:'path-legend'});
    values.forEach((n,i)=>{
      strip.append(el('i',{class:'path-'+i,style:'width:'+100*n/Math.max(total,1)+'%'}));
      legend.append(el('span',{},[el('i',{class:'path-'+i}),names[i],el('strong',{},[n])]));
    });
    table.replaceChildren(strip,legend);
    if(t.undated)table.append(note('Years missing for '+labels[x]+' alone ('+t.missingFirst+
      '), '+labels[y]+' alone ('+t.missingSecond+') or both fields ('+(t.undated-t.missingFirst-t.missingSecond)+').'));
    table.append(el('h3',{},['Overlap with '+labels[y]]),
      note('Share of each field’s recorded people who also appear in '+labels[y]+'. Select a row to compare dates.'));
    const rows=keys.filter(k=>k!==y).map(k=>{
      const v=dataset[k][y],n=v.first+v.second+v.tied+v.undated;
      return {k,n,den:v.people,ratio:n/v.people};
    }).sort((l,r)=>r.ratio-l.ratio);
    for(const {k,n,den,ratio} of rows){
      const button=el('button',{class:'path-row','aria-pressed':String(k===x)},[
        el('span',{},[labels[k]]),el('span',{class:'path-meter'},[el('i',{style:'width:'+ratio*100+'%'})]),
        el('span',{},[n+' / '+den]),el('strong',{},[pct(ratio)])]);
      button.onclick=()=>{
        a.value=k;update();
        const selected=table.querySelector('button[aria-pressed=true]');
        if(selected instanceof HTMLElement)selected.focus({preventScroll:true});
      };
      table.append(button);
    }
    people.replaceChildren();
    const records=access.current();
    if(!records){
      people.append(note('Unlock People in Explore settings to inspect individual records here.'));
      return;
    }
    const {matches,totals}=pathComparison(study.tags,records.roles,x,y,sample,wider);
    if(JSON.stringify(totals)!==JSON.stringify(t))throw new Error('The private records do not match this story.');
    if(!matches.length)return;
    const list=el('details',{},[el('summary',{},['Inspect '+matches.length+' shared people'])]);
    list.append(note(labels[x]+' / '+labels[y]+' · first recorded year. Select a name to open their trace in Explore.'));
    const date=(/** @type {number} */ n)=>n===ALL?'?':String(n);
    for(const item of matches.sort((l,r)=>l.x-r.x||l.y-r.y)){
      const button=el('button',{},[records.names[item.person],el('span',{},[date(item.x)+' / '+date(item.y)])]);
      button.onclick=()=>access.inspect(item.person);
      list.append(button);
    }
    people.append(list);
  }
  update();
  return {
    more,title:'Which field appears first?',
    lead:'The proposed shift from animal welfare to AI is one example. Compare any two fields to see how often the records establish an order.',
    reading,controls:[controls,rule,tagNote,work.label,noteBox,people],
    figure:[summary,table,note('People can appear in several comparisons. Small rosters can give unstable percentages.')],
    method:['Each person counts once per field. Primary cause uses the first tag of each organization. Any tag uses primary and secondary tags, setting aside organizations carrying both selected tags before calculating dates and denominators. The excluded set can differ by row. AI covers the broader field, including work outside AI safety.',
      'The sensitivity check omits each organization in turn and reports the largest decrease in the number of shared people for each side separately. The two decreases can involve the same people. For animal welfare and AI we also checked the earliest years against archived role dates. The staff or leadership case with explicit start dates draws on one document. Individual evidence remains available after unlocking in Explore.',
      'The earliest dated record in each field can reflect an observation or a reporting period. An earlier undated affiliation could reverse the apparent order. A shared name establishes neither a career change nor a recruitment channel. The archive follows affiliations and has uneven coverage by cause and year.']
  };
}
