import {organize} from '../core/catalog.js';
import {peopleMap,sharedOrganizations,filterPeople} from '../core/people.js';
import {connectivity,evidenceCoverage} from '../core/experiments.js';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {submit,periods,ALL,personalLinks,validateOverlay,neighborhood,timing,adjustedOverlap} from '../core/network.js';
import {inspectPeople,indexPeople,searchKey,tracePerson} from '../core/research.js';

const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
data.layouts=JSON.parse(readFileSync(new URL('../data/layouts.json',import.meta.url),'utf8'));
data.organizations=organize(data,JSON.parse(readFileSync(new URL('../data/catalog.json',import.meta.url),'utf8')),
  JSON.parse(readFileSync(new URL('../data/focus.json',import.meta.url),'utf8')));
test('organization profiles cover the original roster research and the filing links use entity IDs',()=>{
  const {profiles}=JSON.parse(readFileSync(new URL('../data/organizations.json',import.meta.url),'utf8'));
  assert.deepEqual(Object.keys(profiles).sort(),data.nodes.slice(0,data.core).map((/** @type {string[]} */ n)=>n[0]).sort());
  for(const item of /** @type {import('../research-panel.js').Profiles['profiles'][string][]} */(Object.values(profiles))){
    for(const [,url] of item.links)assert.equal(new URL(url).protocol,'https:');
    if(item.filing){
      assert.match(item.ein??'',/^\d{8,9}$/);
      assert.ok([item.filing.revenue,item.filing.expenses,item.filing.netAssets].every(Number.isSafeInteger));
    }
  }
  assert.equal(adjustedOverlap(3,4,9),.5);
  assert.equal(adjustedOverlap(3,9,4),.5);
  assert.equal(adjustedOverlap(0,0,9),null);
  assert.throws(()=>adjustedOverlap(5,4,9),/overlap/);
});
test('the help table reports nearest neighbors with direct professional links',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  for(const scope of ['core','adjacent','all']){
    const {nodes,edges}=submit(data,{scope});
    const linked=nodes.map(()=>new Set());
    for(const {a,b} of edges){linked[a].add(b);linked[b].add(a);}
    for(const layout of ['smacof','smacofSphere','smacof3','tsne2','tsne3','force2','force3']){
      const positions=submit(data,{scope,layout}).nodes.filter(n=>n.people);
      let count=0;
      for(const p of positions){
        let min=Infinity,neighbor=-1;
        for(const q of positions){
          if(p===q)continue;
          const d=(p.x-q.x)**2+(p.y-q.y)**2+(p.z-q.z)**2;
          if(d<min){min=d;neighbor=q.id;}
        }
        if(linked[p.id].has(neighbor))count++;
      }
      const name=layout==='smacofSphere'?'SMACOF sphere':(layout.startsWith('smacof')?'SMACOF':layout.startsWith('tsne')?'t-SNE':'Force')+
        (layout.endsWith('3')?' 3D':' 2D');
      const result=scope!=='all'?count+' / '+positions.length:(100*count/positions.length).toFixed(1)+'%';
      assert.ok(html.split('<td>'+name+'</td>')[1].split('</tr>')[0].includes('>'+result+'</td>'),name+' '+scope);
    }
  }
});
test('the sphere preserves every SMACOF direction and uses one radius across filters',()=>{
  for(const scope of ['core','adjacent','all']){
    const original=submit(data,{scope,layout:'smacof3',roles:'board',through:2026});
    const sphere=submit(data,{scope,layout:'smacofSphere',roles:'board',through:2026});
    assert.deepEqual(sphere.edges,original.edges);
    for(const {id,x,y,z} of sphere.nodes.filter(n=>n.included)){
      const p=original.nodes[id],r=Math.hypot(p.x,p.y,p.z);
      assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-12);
      assert.ok(Math.hypot(x*r-p.x,y*r-p.y,z*r-p.z)<1e-12);
    }
  }
  const smacof3=data.organizations.fit.focus.smacof3.slice();
  smacof3[0]=[0,0,0];
  assert.throws(()=>submit({...data,organizations:{...data.organizations,fit:{...data.organizations.fit,focus:{smacof3}}}},{layout:'smacofSphere'}),/Cannot project/);
});
test('layout alternatives change coordinates alone, including depth in 3D',()=>{
  for(const scope of ['core','adjacent','all']){
    const base=submit(data,{scope});
    for(const layout of ['force2','force3','tsne2','tsne3','smacof3']){
      const next=submit(data,{scope,layout});
      assert.equal(next.nodes.length,base.nodes.length);
      assert.deepEqual(next.edges,base.edges);
      assert.ok(next.nodes.every(n=>Number.isFinite(n.x+n.y+n.z)&&n.katz===base.nodes[n.id].katz));
      assert.equal(next.nodes.some(n=>n.z!==0),layout.endsWith('3'));
    }
  }
  assert.throws(()=>submit(data,{layout:'invalid'}),/layout/);
});
test('all years reproduces the public family counts and reference Katz score',()=>{
  const full=submit(data);
  assert.equal(full.count,458);
  assert.equal(full.edges.length,2134);
  assert.equal(full.edges.reduce((n,e)=>n+e.weight,0),3302);
  assert.equal(full.nodes.reduce((n,v)=>n+v.people,0),3881);
  assert(Math.abs(full.nodes[11].katz-3.2423472246582534)<1e-10);
  assert.equal(submit(data,{roles:'board'}).edges.length,659);
  assert.equal(submit(data,{roles:'teamBoard'}).edges.length,1703);
  assert.deepEqual(submit(data,{roles:['board','staff','leadership']}),submit(data,{roles:'teamBoard'}));
  assert.equal(submit(data,{roles:[]}).edges.length,0);
  assert.throws(()=>submit(data,{roles:['staff','unknown']}),/role/);
  assert.equal(submit(data,{excludeIndexed:true}).edges.length,1869);
  const wide=submit(data,{scope:'all'});
  assert.equal(wide.count,4959);
  assert.equal(wide.edges.length,40860);
  assert.equal(wide.nodes.reduce((n,v)=>n+v.people,0),10413);
  assert.equal(wide.edges.filter(e=>e.b<38).length,265);
  assert.deepEqual(wide.edges.filter(e=>full.nodes[e.a].included && full.nodes[e.b].included),full.edges);
  assert.throws(()=>submit(data,{through:2027}),/2010/);
  assert.throws(()=>submit(data,{roles:'CEO'}),/role/);
});

test('cumulative playback retains previous nodes, people and weights, then admits undated claims',()=>{
  let prior=submit(data,{through:2010});
  assert.equal(prior.count,11);
  for(const y of periods.slice(1)){
    const next=submit(data,{through:y===ALL?'all':y});
    for(const n of prior.nodes)assert(next.nodes[n.id].people>=n.people);
    for(const edge of prior.edges){
      const found=next.edges.find(e=>e.a===edge.a && e.b===edge.b);
      assert(found && found.weight>=edge.weight);
    }
    if(y===2025)assert.equal(next.edges.length,367);
    if(y===2026)assert.equal(next.edges.length,709);
    prior=next;
  }
  assert.equal(prior.edges.length,2134);
});

test('private overlay is validated and only available at all years',()=>{
  const file=validateOverlay(data,{dataset:data.dataset,paths:[[0,1,0,0,'friends',1]]});
  assert.equal(personalLinks(data,file,{},'all').length,1);
  assert.equal(personalLinks(data,file,{through:2026},'all').length,0);
  assert.throws(()=>validateOverlay(data,{...file,dataset:'wrong'}));
  assert.throws(()=>validateOverlay(data,{...file,paths:[[0,1,0,0,'',1]]}));
});

test('the person projection counts distinct shared organizations and matches either role there',()=>{
  const people=indexPeople({dataset:data.dataset,names:['A','B','C','D'],paths:[],roles:[
    [[0,2,2012,false,'Chair',''],[0,2,2017,false,'Trustee',''],[1,0,2018,false,'Staff','']],
    [[0,0,2018,true,'Staff',''],[1,0,ALL,false,'Staff',''],[2,2,2019,false,'Chair','']]
  ],ties:[[0,3,'friends','historical',false,'']]});
  const map=peopleMap(data,people);
  assert.equal(map.count,3);
  assert.equal(map.nodes[0].people,2);
  assert.equal(map.nodes[0].degree,2);
  assert.equal(map.nodes[0].strength,3);
  assert.deepEqual(sharedOrganizations(map,1,0),[0,1]);
  assert.deepEqual(map.edges,[{a:0,b:1,weight:2},{a:0,b:2,weight:1},{a:1,b:2,weight:1}]);
  const repeated=filterPeople(map,2);
  assert.deepEqual(connectivity(repeated),{count:3,links:1,largest:2,components:2,isolated:1,reachable:1});
  assert.deepEqual(sharedOrganizations(repeated,0,2),[]);
  assert.equal(repeated.nodes[1].strength,2);
  assert.equal(filterPeople(map,2,[0]).edges.length,0);
  assert.equal(filterPeople(map,1,[1]).count,2);
  assert.equal(map.nodes[0].degree,2);
  assert.throws(()=>filterPeople(map,0));
  const board=peopleMap(data,people,{roles:'board'});
  assert.deepEqual(sharedOrganizations(board,1,0),[0]);
  assert.deepEqual(sharedOrganizations(board,0,2),[1]);
  assert.equal(board.edges.length,3);
  assert.deepEqual(peopleMap(data,people,{through:2018}).edges,[{a:0,b:1,weight:1}]);
  assert.equal(peopleMap(data,people,{excludeIndexed:true}).edges.length,2);
  assert.equal(peopleMap(data,people,{causes:['animals']}).count,0);
  assert.equal(peopleMap(data,people,{roles:[]}).edges.length,0);
  assert.throws(()=>sharedOrganizations(map,1,1),/different/);
});

test('common days require overlapping roles and do not bridge separate observations',()=>{
  const request={commonDay:true,roles:'board'};
  const records=/** @type {import('../core/research.js').Research} */({
    dataset:data.dataset,names:['A','B','C'],paths:[],ties:[],roles:[
      [[0,2,2020,false,'Board','',null,['2020-02-05','2020-02-05']],
        [0,2,2020,false,'Board','',null,['2020-06-03','2020-06-03']],
        [0,0,2020,false,'Staff','',null,['2020-03-01','2020-03-31']],
        [1,0,2019,false,'Staff','',null,['2019-11-01','2020-02-05']],
        [2,0,2020,false,'Staff','',null,['2020-03-10','2020-03-10']]],
      [[0,0,2019,false,'Staff','',null,['2019-11-01','2020-02-05']]],
      [[0,0,2020,false,'Staff','',null,['2020-03-10','2020-03-10']]]
    ]});
  const dir=indexPeople(records);
  const g=peopleMap(data,dir,request);
  assert.deepEqual(g.edges,[{a:0,b:1,weight:1}]);
  assert.deepEqual(sharedOrganizations(g,0,2),[]);
  assert.equal(peopleMap(data,dir,{...request,through:2021}).count,0);
  assert.deepEqual(inspectPeople(data,records,request,0,1).people,[0]);
  assert.deepEqual(inspectPeople(data,records,request,0,2).people,[]);
  assert.deepEqual(tracePerson(data,dir,request,0).edges,[{a:0,b:1,weight:1}]);
});

test('fixed coverage denominators, calendar windows and reversible omissions',()=>{
  const baseline=submit(data),coverage=evidenceCoverage(data);
  assert.equal(baseline.nodes.filter(n=>n.people&&coverage[n.id].total===1).length,256);
  const g=submit(data,{commonDay:true});
  assert.equal(g.count,166);
  assert.equal(g.edges.length,204);
  for(const n of g.nodes)if(n.included)assert.equal(n.people,coverage[n.id].days);
  assert.equal(submit(data,{commonDay:true,through:2025}).edges.length,6);
  const omitted=submit(data,{omit:[10]});
  assert.equal(omitted.edges.length,baseline.edges.length-baseline.nodes[10].degree);
  assert.equal(omitted.count,baseline.count-1);
  assert.equal(omitted.nodes[10].people,0);
  assert.equal(submit(data).edges.length,baseline.edges.length);
  assert.throws(()=>submit(data,{omit:[-1]}));
  assert.throws(()=>timing(data,{commonDay:true},10));
});
test('inspection counts shared people once, matches either role and orients personal paths',()=>{
  /** @type {import('../core/research.js').Research} */
  const records={dataset:data.dataset,names:['First','Second','Third'],paths:[],roles:[
    [[0,2,2012,false,'Chair',''],[0,2,2017,false,'Trustee',''],[1,0,2018,false,'Staff','']],
    [[0,2,2018,true,'Trustee',''],[1,2,ALL,false,'Chair','']]
  ],ties:[[0,1,'friends','historical',false,''],[1,2,'housemates','as_disclosed',false,'']]};
  const node=inspectPeople(data,records,{},0);
  assert.equal(node.paths.length,2);
  assert.equal(node.people.length,2);
  const edge=inspectPeople(data,records,{},0,1);
  assert.deepEqual(edge.people,[0,1]);
  assert.deepEqual(edge.paths.map(p=>[p.from,p.to]),[[0,1],[1,0]]);
  assert.deepEqual(inspectPeople(data,records,{roles:'board'},0,1).people,[0,1]);
  assert.deepEqual(inspectPeople(data,records,{excludeIndexed:true},0,1).people,[1]);
  assert.deepEqual(inspectPeople(data,records,{through:2018},0,1).people,[0]);
  assert.equal(inspectPeople(data,records,{through:2026},0,1).paths.length,0);
  assert.equal(inspectPeople(data,records,{},0,1,'housemates').paths.length,0);
  const index=indexPeople(records);
  const trace=tracePerson(data,index,{},0);
  assert.deepEqual(trace.edges,[{a:0,b:1,weight:1}]);
  assert.deepEqual(trace.paths,[{a:0,b:1,weight:2}]);
  assert.equal(trace.roles.get(0)?.length,2);
  assert.equal(tracePerson(data,index,{excludeIndexed:true},0).edges.length,0);
  assert.equal(tracePerson(data,index,{roles:'board'},0).paths[0].weight,2);
  assert.equal(tracePerson(data,index,{through:2018},0).paths.length,0);
  assert.equal(tracePerson(data,index,{},2).roles.size,0);
  assert.equal(tracePerson(data,index,{},2).disclosures.length,1);
  assert.equal(tracePerson(data,index,{},1,'friends').disclosures.length,1);
  assert.equal(tracePerson(data,index,{},1,'').paths.length,0);
  assert.equal(searchKey('  Élodie  García-López '),'elodie garcia lopez');
  assert.throws(()=>tracePerson(data,index,{},3),/Unknown person/);
});

test('neighborhood counts each reachable peer at its shortest distance and ignores inactive nodes',()=>{
  const graph=submit(data);
  graph.nodes=graph.nodes.slice(0,7);
  graph.nodes[6].people=0;
  graph.count=6;
  graph.edges=[[0,1],[0,2],[0,3],[1,2],[1,4],[2,4]].map(([a,b])=>({a,b,weight:3}));
  assert.deepEqual(neighborhood(graph,0),{hops:[3,1],unreachable:1,connected:1,possible:3,clustering:1/3});
  assert.deepEqual(neighborhood(graph,5),{hops:[],unreachable:5,connected:0,possible:0,clustering:null});
  assert.throws(()=>neighborhood(graph,6),/represented/);
});

test('first-record years reproduce each pair and reverse with the anchor',()=>{
  for(const request of [{},{roles:'teamBoard',through:2025},{scope:'all',excludeIndexed:true}]){
    const graph=submit(data,request);
    const ids=request.scope?[11,23,3926]:graph.nodes.filter(n=>n.included).map(n=>n.id);
    for(const id of ids){
      const rows=timing(data,request,id);
      assert.equal(rows.length,graph.nodes[id].degree);
      const weights=new Map(graph.edges.filter(e=>e.a===id || e.b===id).map(e=>[e.a===id?e.b:e.a,e.weight]));
      for(const r of rows){
        assert.equal(r.total,weights.get(r.peer));
        assert.equal(r.total,r.years.reduce((n,v)=>n+v.count,0));
        if(request.through)assert.equal(r.counts[3],0);
      }
    }
  }
  assert.deepEqual(timing(data,{},11).find(r=>r.peer===23)?.counts,[6,0,18,3]);
  assert.deepEqual(timing(data,{},23).find(r=>r.peer===11)?.counts,[18,0,6,3]);
  assert.throws(()=>timing(data,{},39),/Choose an organization/);
});

test('a later board appointment admits the pair once, with earlier staff dates intact',()=>{
  const sample={...data,patterns:[
    [2011,0,2020,0,2011,0,0,0], [2014,0,0,0,2014,0,0,0], [2011,0,2017,0,2011,0,2017,0]
  ],links:[0,1,0,1,1,0,1,2,1,1,0,1,1,1,1]};
  const query={roles:'board'};
  /** @type {import('../core/network.js').Overlay} */
  const file={dataset:data.dataset,paths:[[0,1,1,0,'friends',1],[0,1,1,1,'friends',1]]};
  assert.equal(submit(sample,{...query,through:2016}).edges.length,0);
  assert.equal(submit(sample,{...query,through:2019}).edges[0].weight,1);
  assert.equal(submit(sample,query).edges[0].weight,2);
  assert.equal(submit(sample,{...query,excludeIndexed:true}).edges[0].weight,1);
  assert.deepEqual(personalLinks(sample,file,query,'all'),[{a:0,b:1,weight:1}]);
  assert.deepEqual(personalLinks(sample,file,{...query,excludeIndexed:true},'all'),[]);
  assert.deepEqual(timing(sample,query,1)[0].years,[
    {x:2014,y:2011,count:2,order:2,arrivals:[[2017,1],[2020,1]]}
  ]);
  /** @type {import('../core/research.js').Research} */
  const records={dataset:data.dataset,names:['First','Second'],paths:[],roles:[
    [[0,0,2011,false,'Staff',''],[0,2,2020,true,'Trustee','']],
    [[0,0,2014,false,'Staff',''],[1,0,2015,false,'Staff','']],
    [[0,0,2016,false,'Staff','']]
  ],ties:[[0,1,'friends','historical',false,'']]};
  const pair=inspectPeople(sample,records,query,1,0);
  assert.equal(pair.arrivals.get(0),2020);
  assert.equal(pair.paths.length,1);
  assert.equal(inspectPeople(sample,records,{...query,through:2019},1,0).people.length,0);
  const directory=indexPeople(records);
  const trace=tracePerson(sample,directory,query,0);
  assert.deepEqual(trace.edges,[{a:0,b:1,weight:1},{a:0,b:2,weight:1}]);
  assert.deepEqual(trace.paths,[{a:0,b:1,weight:1}]);
  assert.deepEqual(tracePerson(sample,directory,query,1).paths,trace.paths);
  assert.equal(tracePerson(sample,directory,{...query,excludeIndexed:true},1).paths.length,0);
  const combination={roles:['board','other']},types=['family','friends'];
  assert.deepEqual(personalLinks(sample,file,combination,types),trace.paths);
  assert.deepEqual(inspectPeople(sample,records,combination,1,0,types),pair);
  assert.deepEqual(tracePerson(sample,directory,combination,0,types),trace);
  assert.equal(inspectPeople(sample,records,combination,1,0,['family']).paths.length,0);
  assert.equal(tracePerson(sample,directory,combination,1,['family']).paths.length,0);
});

test('adjacent subgroups have distinct evidence and the directory sample creates no archive nodes',()=>{
  const institutional=submit(data,{tiers:['institutional']});
  const related=submit(data,{tiers:['specialist']});
  assert.equal(institutional.nodes[19].included,true);
  assert.equal(related.nodes[19].included,false);
  assert.equal(related.nodes[27].included,true);
  const combined=submit(data,{tiers:['adjacent']});
  assert.equal(combined.count,institutional.count+related.count);
  assert.deepEqual(combined,submit(data,{tiers:['institutional','specialist']}));
  assert.equal(combined.nodes[1687].included,true);
  assert.equal(combined.nodes[1687].tier,'institutional');
  assert.match(combined.nodes[1687].reason,/distinct/);
  assert.equal(combined.nodes[2268].included,false);
  assert.equal(combined.nodes[2268].tier,'unclear');
  const all=submit(data,{scope:'all'});
  assert.equal(all.nodes[2268].included,true);
  assert.equal(all.nodes[3669].tier,'outside');
  assert.equal(all.nodes.filter(n=>n.tier==='explicit'&&!n.source).length,0);
  assert.equal(all.nodes.filter(n=>n.tier==='unclear').length,44);
  assert.equal(all.nodes.filter(n=>n.tier==='outside').length,254);
  for(const n of all.nodes){
    if(n.tier==='institutional'||n.tier==='specialist')assert.ok(n.source);
    if(['outside','unclear','unknown'].includes(n.tier))assert.equal(data.organizations.rows[n.id],-1);
  }
  const sample=JSON.parse(readFileSync(new URL('../data/coverage.json',import.meta.url),'utf8'));
  assert.equal(sample.dataset,data.dataset);
  const missing=new Set();
  /** @type {Record<string,number>} */
  const matches={exact:0,variant:0,nested:0,absent:0};
  for(const {rows} of sample.groups)for(const row of rows){
    matches[row.match]++;
    if(row.match==='absent'){
      assert.equal(row.id,undefined);
      if(row.related!==undefined)assert.ok(all.nodes[row.related]?.name);
      missing.add(row.local);
    }else assert.ok(all.nodes[row.id].tier!=='unknown');
  }
  assert.deepEqual(matches,{exact:34,variant:11,nested:4,absent:59});
  assert.equal(missing.size,56);
});

test('tiers are independent of the links and facets apply at both ends of all projections',()=>{
  const base=submit(data),core=submit(data,{scope:'core'});
  assert.equal(core.count,156);
  assert.equal(core.edges.length,504);
  assert.equal(core.nodes[10].tier,'explicit');
  assert.equal(core.nodes[3].tier,'origin');
  assert.equal(core.nodes[11].tier,'comparison');
  assert.equal(core.nodes[31].included,false);
  assert.equal(core.nodes[3785].included,true);
  assert.equal(core.nodes[10].x,base.nodes[10].x);
  assert.equal(submit({...data,links:[]},{scope:'core'}).count,core.count);
  const r={causes:['animals'],kinds:['research']},g=submit(data,r);
  assert.equal(g.count,19);
  assert.equal(g.edges.length,31);
  for(const n of g.nodes.filter(n=>n.people))assert.ok(n.causes.includes('animals') && n.kind==='research');
  assert.deepEqual(g.edges,base.edges.filter(({a,b})=>g.nodes[a].included && g.nodes[b].included));
  assert.equal(submit(data,{tiers:['explicit','origin']}).count,146);
  assert.equal(submit(data,{scope:'all',tiers:['unknown']}).count,4203);
  assert.equal(submit(data,{causes:[]}).count,0);
  assert.throws(()=>submit(data,{tiers:['fake']}),/filter/);
  assert.throws(()=>timing(data,r,10),/organization/);
  assert.equal(timing(data,r,6).length,g.nodes[6].degree);
  const query={tiers:['explicit','comparison']};
  /** @type {import('../core/network.js').Overlay} */
  const file={dataset:data.dataset,paths:[[0,10,0,0,'friends',1],[0,11,0,0,'friends',1],[0,10,0,0,'family',2],[0,31,0,0,'friends',1]]};
  assert.deepEqual(personalLinks(data,file,query,'all'),[{a:0,b:10,weight:3},{a:0,b:11,weight:1}]);
});

test('great circles follow the surface in both directions and keep displayed endpoints',async()=>{
  const {surfaceArc}=await import('../core/sphere.js');
  const camera={cx:0,cy:0,factor:200};
  const a={x:200,y:0,u:200,v:0,z:0},b={x:0,y:160,u:0,v:160,z:.6};
  const half=(/** @type {typeof b} */ q,base=true)=>{
    const points=/** @type {number[][]} */([]);
    surfaceArc(a,q,camera,0,.5,base,(x,y,t,z)=>points.push([x,y,t,z]));
    assert.ok(points.length>3);
    if(base)for(const [x,y,,z] of points)assert.ok(Math.abs(Math.hypot(x/200,y/200,z)-1)<1e-10);
    return points[points.length-1];
  };
  const [x,y,t,z]=half(b);
  assert.equal(t,.5);
  assert.ok(Math.abs(x-200/Math.SQRT2)<1e-8 && Math.abs(y-160/Math.SQRT2)<1e-8);
  assert.ok(Math.abs(z-.6/Math.SQRT2)<1e-8);
  half({...a,u:-200,x:-200});
  const moved=half({...b,x:10,y:140},false);
  assert.ok(Math.abs(moved[0]-x-5)<1e-8 && Math.abs(moved[1]-y+10)<1e-8);
  const points=/** @type {number[][]} */([]);
  surfaceArc(b,a,camera,.5,1,true,(u,v)=>points.push([u,v]));
  assert.ok(Math.hypot(points[0][0]-x,points[0][1]-y)<1e-8);
  assert.ok(Math.hypot(points[points.length-1][0]-200,points[points.length-1][1])<1e-8);
});

test('the stories count unique people, preserve missing dates and use distinct public pairs',async()=>{
  const {checkStudy,fieldYears,fieldPair,followUp,distribution}=await import('../core/stories.js');
  const study=checkStudy(data,JSON.parse(readFileSync(new URL('../data/stories.json',import.meta.url),'utf8')));
  const g=submit(data);
  const within=g.edges.filter(e=>g.nodes[e.a].causes[0]===g.nodes[e.b].causes[0]);
  assert.equal(study.base.causes.overall.within,within.reduce((n,e)=>n+e.weight,0));
  assert.equal(study.base.causes.overall.total,g.edges.reduce((n,e)=>n+e.weight,0));
  assert.equal(distribution(study.both.core[2]).mean,857.886);
  assert.throws(()=>checkStudy(data,{...study,catalog:[]}),/different versions/);
  assert.deepEqual(followUp(data)[8],{year:2022,organizations:122,linked:{total:233,gained:42},unlinked:{total:7148,gained:78}});
  assert.deepEqual(followUp(data,{minimum:5,sameCause:true})[8].linked,{total:39,gained:11});
  const fields={0:'animals',1:'ai',2:'animals'};
  const roles=/** @type {Array<Array<[number,number,number,boolean]>>} */([
    [[0,0,2023,false],[1,0,ALL,false],[2,2,2018,false],[3,0,2023,false]],
    [[0,1,2020,false],[1,0,2024,true],[2,0,2017,false],[3,1,2023,false]],
    [[0,0,2019,false],[0,0,2019,false]]]);
  assert.deepEqual(fieldPair(fieldYears(fields,roles,false),'animals','ai').totals,
    {people:4,first:1,second:1,tied:1,undated:1});
  assert.deepEqual(fieldPair(fieldYears(fields,roles,true),'animals','ai').totals,
    {people:3,first:1,second:0,tied:1,undated:0});
  for(const tab of [...Object.values(study.paths),...Object.values(study.wider)])for(const [a,targets] of Object.entries(tab)){
    for(const [b,row] of Object.entries(targets)){
      assert.equal(row.first,tab[b][a].second);
      assert.equal(row.tied,tab[b][a].tied);
      assert.equal(row.undated,tab[b][a].undated);
      assert.equal(row.missingFirst,tab[b][a].missingSecond);
      assert.ok(row.missingFirst+row.missingSecond<=row.undated);
      assert.ok(row.maxLoss>=0 && row.maxLoss<=row.first+row.second+row.tied+row.undated);
      assert.ok(row.first+row.second+row.tied+row.undated<=row.people);
    }
  }
});

test('wider comparisons remove dual-tag organizations before counting roles and dates',async()=>{
  const {pathComparison}=await import('../core/stories.js');
  const roles=/** @type {Array<Array<[number,number,number,boolean]>>} */([
    [[1,0,2015,false],[2,0,2012,false]],[[1,0,2018,false],[3,2,ALL,false]],[[1,1,2020,true],[3,1,2022,false]]]);
  const tags={0:['animals','ai'],1:['health','animals'],2:['ai']};
  assert.deepEqual(pathComparison(tags,roles,'animals','ai','board',true).totals,
    {people:2,first:1,second:0,tied:0,undated:1,missingFirst:1,missingSecond:0,maxLoss:2});
  assert.equal(pathComparison({...tags,0:['animals']},roles,'animals','ai','board',true).totals.maxLoss,1);
  assert.equal(pathComparison(tags,roles,'animals','ai','work',true).matches.length,0);
  assert.equal(pathComparison(tags,roles,'animals','ai','staff',true).matches.length,1);
  assert.equal(pathComparison(tags,roles,'animals','ai','all',false).totals.people,2);
});

test('comparison summaries partition the same Core links and retain comparable starting pairs',async()=>{
  const {checkStudy,lineageCounts,timingWindows}=await import('../core/stories.js');
  const s=checkStudy(data,JSON.parse(readFileSync(new URL('../data/stories.json',import.meta.url),'utf8')));
  for(const model of [s.base,s.type,s.field,s.both,s.omit]){
    for(const key of /** @type {const} */ (['core','narrow'])){
      assert.equal(model.strength[key].reduce((n,v)=>n+v.observed,0),model[key][1].observed);
      const expected=model[key][1].draws.reduce((n,v)=>n+v,0)/500;
      assert.ok(Math.abs(model.strength[key].reduce((n,v)=>n+v.mean,0)-expected)<1e-8);
    }
  }
  assert.deepEqual(s.both.strength.core.map(row=>row.observed),[359,119,18,8]);
  assert.equal(s.both.strength.core[1].mean,95.068);
  const graph=submit(data);
  assert.deepEqual(lineageCounts(graph,[0,10,11,12,23,24]),[
    {pairs:248,shared:347,repeats:99},{pairs:241,shared:386,repeats:145},{pairs:15,shared:178,repeats:163}]);
  assert.equal(s.base.concentration.counts,1624);
  assert.equal(s.base.weighting[1].observed,graph.edges.filter(e=>graph.nodes[e.a].causes[0]===graph.nodes[e.b].causes[0]).length/graph.edges.length);
  const row=timingWindows(data)[8];
  assert.equal(row.bands?.groups,38);
  assert.equal(row.bands?.linked,227);
  assert.equal(row.bands?.unlinked,6849);
  assert.equal(row.bands?.linkedRate,39/227);
  assert.ok(Math.abs((row.bands?.unlinkedRate??0)-.08031311996)<1e-10);
  assert.equal(row.exact?.linked,164);
  assert.deepEqual(row.coverage.map(c=>c.linked.gained),[0,7,35]);
  assert.equal(timingWindows(data,{minimum:9999})[8].bands,null);
});
