import {el} from '../shared/dom.js';
import {format} from './map.js';
import {lineageCounts} from './core/stories.js';

/** @typedef {import('./core/stories.js').Study} Study */
/** @typedef {import('./core/stories.js').Summary} Summary */
/** @typedef {ReturnType<typeof import('./core/stories.js').timingWindows>[number]} WindowRow */
export const pct=(/** @type {number} */ value)=>(100*value).toFixed(1)+'%';
const note=(/** @type {string} */ text)=>el('p',{class:'story-note'},[text]);

/** @param {string[]} columns @param {(string|number|HTMLElement)[][]} rows */
function table(columns,rows){
  const labels=columns.map(text=>el('th',{scope:'col'},[text]));
  return el('table',{class:'study-table'},[el('thead',{},[el('tr',{},labels)]),
    el('tbody',{},rows.map(([name,...cells])=>el('tr',{},[el('th',{scope:'row'},[name]),
      ...cells.map(value=>el('td',{},[value]))])))]);
}

/** @param {string} link @param {string} title */
export function followThrough(link,title){
  const jump=el('button',{class:'study-jump'},[link+' ↓']);
  const heading=el('h3',{id:'study-question',tabindex:'-1'},[title]);
  const copy=el('div'),figure=el('figure');
  const back=el('button',{class:'study-jump'},['Back to controls ↑']);
  const section=el('section',{class:'study-detail','aria-labelledby':'study-question'},[
    el('div',{},[heading,copy]),figure,back]);
  jump.onclick=()=>{
    heading.focus({preventScroll:true});
    section.scrollIntoView({block:'start'});
  };
  back.onclick=()=>{
    const controls=jump.previousElementSibling;
    const first=controls?.querySelector('input,button,select');
    if(first instanceof HTMLElement)first.focus({preventScroll:true});
    else jump.focus({preventScroll:true});
    controls?.scrollIntoView({block:'center'});
  };
  return {section,jump,copy,figure};
}

/** @typedef {ReturnType<typeof followThrough>} Detail */
/** @param {string} title @param {string[]} names @param {Summary[]} rows @param {boolean} shares */
function estimates(title,names,rows,shares){
  const value=shares?pct:(/** @type {number} */ n)=>n.toFixed(1);
  const scale=shares?1:Math.max(...rows.map(row=>Math.max(row.observed,row.interval[1])))*1.05;
  return table([title,'Observed','Mean','Middle 95%'],rows.map(({observed,mean,interval},i)=>{
    const [lo,hi]=interval;
    const track=el('span',{class:'estimate-track','aria-hidden':'true'},[
      el('i',{style:'width:'+observed/scale*100+'%'}),
      el('b',{style:'left:'+mean/scale*100+'%'})]);
    return [el('div',{},[names[i],track]),el('strong',{},[shares?pct(observed):format(observed)]),
      value(mean),value(lo)+'–'+value(hi)];
  }));
}

/** @param {Detail} view @param {Study['strict']} model @param {string} sample */
export function weighting(view,model,sample){
  const {multiple,frequent,counts}=model.concentration;
  const {within,total,mean,interval}=model.causes.overall;
  const rows=[{observed:within/total,mean,interval},...model.weighting];
  view.copy.replaceChildren(el('p',{},['Five affiliations produce ten pairs of organizations. In this sample, '+
    format(frequent)+' of the '+format(multiple)+' people on multiple rosters appear on at least five. They account for '+
    format(counts)+' of '+format(total)+' shared-person counts ('+pct(counts/total)+').']),
    el('p',{},['Giving each person the same weight changes the within-field share from '+pct(rows[0].observed)+
      ' to '+pct(rows[1].observed)+'. The corresponding simulated mean is '+pct(rows[1].mean)+'.']));
  view.figure.replaceChildren(el('figcaption',{},['Same-field share across all causes · '+sample]),
    estimates('Counting rule',['Each shared person per pair','Equal weight per person','Equal weight per linked pair','Any shared tag per count'],rows,true),
    note('Bars show observations from 0 to 100%. Ticks show simulation means. The first three rows use primary causes. The last uses all tags, so a single common topic is enough.'));
}

/** @param {Detail} view @param {Study['both']['strength']['core']} bins @param {string} scope */
export function strength(view,bins,scope){
  const middle=bins[1],large=bins[3];
  view.copy.replaceChildren(el('p',{},['In this comparison, '+format(middle.observed)+' pairs share two to four people. The simulated mean is '+
    middle.mean.toFixed(1)+'. For pairs sharing ten or more people, the same comparison is '+large.observed+' versus '+large.mean.toFixed(1)+'.']),
    el('p',{},['Each pair falls in one row. A few very large overlaps can raise the total number of shared people while barely changing the number of linked pairs.']));
  view.figure.replaceChildren(el('figcaption',{},['Linked organization pairs · '+scope]),
    estimates('People in common',['One','Two to four','Five to nine','Ten or more'],bins,false),
    note('Bars count pairs from zero on a common scale. Ticks show simulated means. The ranges use the same 500 networks and matching settings as the histograms.'));
}

/** @param {Detail} view @param {Study} study @param {string} a @param {string} b
 * @param {Record<string,string>} labels @param {boolean} wider @param {'all'|'work'} active */
export function pathEvidence(view,study,a,b,labels,wider,active){
  /** @param {Study['paths']} data @param {import('./core/stories.js').RoleSample} sample */
  function cell(data,sample){
    const r=data[sample][a][b],n=r.first+r.second+r.tied+r.undated;
    return el('span',{class:'path-fraction'},[el('strong',{},[format(n)+' / '+format(r.people)]),
      el('small',{},[r.people?pct(n/r.people):'No records'])]);
  }
  const data=wider?study.wider:study.paths;
  const samples=/** @type {const} */ (['all','board','staff','work']);
  const titles=['All roles','Staff, leadership or board','Staff or leadership','Same, excluding index-only evidence'];
  const [all,teamBoard,staff]=samples.map(k=>{
    const r=data[k][a][b];return r.first+r.second+r.tied+r.undated;
  });
  const dual=Object.values(study.tags).filter(tags=>tags.includes(a)&&tags.includes(b)).length;
  const caseStudy=(a==='ai'&&b==='animals')||(a==='animals'&&b==='ai');
  const current=data[active][a][b];
  const n=current.first+current.second+current.tied+current.undated;
  const label=wider?'Using any tag':'Using primary causes';
  const selected=active==='work'?'the staff or leadership filter':'all roles included';
  view.copy.replaceChildren(el('p',{},[all?
    label+', we find '+staff+' of '+all+' with staff or leadership roles in both fields. Including board roles adds '+(teamBoard-staff)+
    '. Other roles, such as program participation, add '+(all-teamBoard)+'.':
    'No one appears in both fields under this definition. Sparse coverage can hide real connections.']));
  if(n)view.copy.append(el('p',{},['With '+selected+', how many of the '+n+' would still appear in both fields if we left out one organization? The lowest count is '+
    (n-current.maxLoss)+' when omitting an organization in '+labels[a]+' and '+(n-data[active][b][a].maxLoss)+' when omitting one in '+labels[b]+'.']));
  if(caseStudy)view.copy.append(note(wider?
    'Nine of the 13 staff or leadership overlaps with evidence beyond an index depend on one research organization whose primary cause is cause prioritization.':
    'Only one of the three animal-first sequences has explicit start dates on both sides. One source places an animal welfare role before an AI role. It cannot tell us whether the person left the field or how they were recruited.'));
  view.figure.replaceChildren(el('figcaption',{},[labels[a]+' participants also recorded in '+labels[b]]),
    table(['Eligible roles at both ends','Primary cause','Any tag'],samples.map((key,i)=>
      [titles[i],cell(study.paths,key),cell(study.wider,key)])),
    note('Each cell counts shared people out of everyone eligible in '+labels[a]+'. The any-tag comparison excludes '+
      dual+' organization'+(dual===1?'':'s')+' tagged with both fields from both rosters. The denominator changes with each rule.'));
}

/** @param {Detail} view @param {import('./core/network.js').Graph} graph @param {number[]} ids
 * @param {Study} study */
export function families(view,graph,ids,study){
  const [neither,one,both]=lineageCounts(graph,ids);
  const total=neither.repeats+one.repeats+both.repeats;
  const after=study.omit.strength.core[1];
  const groups=[both,one,neither];
  const labels=['Both','One','Neither'];
  view.copy.replaceChildren(el('p',{},['Give every linked pair its first shared person, then count the rest. The '+both.pairs+
    ' pairs among these six organizations contribute '+both.repeats+' of '+total+' repeats ('+pct(both.repeats/total)+').']),
    el('p',{},['Set all six organizations aside and rerun the comparison matching both cause and type. '+
      after.observed+' remaining pairs share two to four people, compared with a simulated mean of '+after.mean.toFixed(1)+
      '. The six were chosen after looking at the largest overlaps.']));
  view.figure.replaceChildren(el('figcaption',{},['Where repeat counts come from across Core']),
    el('div',{class:'repeat-strip','aria-hidden':'true'},groups.map((r,i)=>
      el('span',{class:'path-'+i,style:'width:'+r.repeats/total*100+'%'},[pct(r.repeats/total)]))),
    table(['Among the six','Pairs','Shared counts','Repeats'],groups.map((row,i)=>[
      el('span',{class:'repeat-key'},[el('i',{class:'path-'+i}),labels[i]]),row.pairs,row.shared,row.repeats])),
    note('The bar divides all repeat counts by how many members of each pair belong to the six. One person can contribute to several pairs. Many of these pairs have no documented shared host.'));
}

/** @param {Detail} view @param {WindowRow} row */
export function matching(view,row){
  const {year,bands,coverage,linked,unlinked}=row;
  if(!bands)throw new Error('No comparable pairs in this window.');
  const gap=(/** @type {number} */ value)=>(100*value).toFixed(1);
  const raw=linked.gained/linked.total-unlinked.gained/unlinked.total;
  const matched=bands.linkedRate-bands.unlinkedRate;
  view.copy.replaceChildren(el('p',{},['In '+year+'–'+(year+3)+', the gap between linked and unlinked pairs changes from '+
    gap(raw)+' to '+gap(matched)+' percentage points after matching roster size bands and whether the two causes agree.']),
    el('p',{},[bands.groups+' groups contain both kinds of pairs. We give each group the same weight in both columns, based on how many linked pairs it contains. Pairs without a comparable group drop out.']),
    note(linked.gained?(linked.gained-coverage[0].linked.gained)+' of '+linked.gained+' gains among linked pairs involve at least one of the original 38 extensively researched organizations. Coverage may help explain the difference.':'No linked pair gained a shared person during this window.'));
  const options=[{linked:linked.total,unlinked:unlinked.total,linkedRate:linked.gained/linked.total,
    unlinkedRate:unlinked.gained/unlinked.total},bands,row.exact,row.research];
  view.figure.replaceChildren(el('figcaption',{},['Pairs gaining a shared person · '+year+'–'+(year+3)]),
    table(['Comparison','Linked','Unlinked','Pairs kept¹'],['All eligible pairs','Size bands','Exact sizes','Bands + coverage'].map((label,i)=>{
      const v=options[i];
      return v?[label,el('strong',{},[pct(v.linkedRate)]),pct(v.unlinkedRate),format(v.linked)+' / '+format(v.unlinked)]:[label,'—','—','None'];
    })),
    note('¹ Linked / unlinked pairs used. Each matched row groups by whether causes agree and both roster sizes. Coverage also accounts for how many organizations in the pair belong to the original 38. Small groups can produce unstable rates.'));
}
