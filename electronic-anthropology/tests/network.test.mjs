import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {submit,periods,ALL,personalLinks,validateOverlay,neighborhood,timing,adjustedOverlap} from '../core/network.js';
import {inspectPeople,indexPeople,searchKey,tracePerson} from '../core/research.js';

const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
data.layouts=JSON.parse(readFileSync(new URL('../data/layouts.json',import.meta.url),'utf8'));
test('organization profiles cover the core and the filing links use entity IDs',()=>{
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
  for(const scope of ['core','all']){
    const {nodes,edges}=submit(data,{scope});
    const linked=nodes.map(()=>new Set());
    for(const {a,b} of edges){linked[a].add(b);linked[b].add(a);}
    for(const layout of ['smacof','smacofSphere','smacof3','tsne2','tsne3','force2','force3']){
      const positions=submit(data,{scope,layout}).nodes;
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
      const result=scope==='core'?count+' / '+nodes.length:(100*count/nodes.length).toFixed(1)+'%';
      assert.ok(html.split('<td>'+name+'</td>')[1].split('</tr>')[0].includes('>'+result+'</td>'),name+' '+scope);
    }
  }
});
test('the sphere preserves every SMACOF direction and uses one radius across filters',()=>{
  for(const scope of ['core','all']){
    const original=submit(data,{scope,layout:'smacof3',roles:'board',through:2026});
    const sphere=submit(data,{scope,layout:'smacofSphere',roles:'board',through:2026});
    assert.deepEqual(sphere.edges,original.edges);
    for(const {id,x,y,z} of sphere.nodes){
      const p=original.nodes[id],r=Math.hypot(p.x,p.y,p.z);
      assert.ok(Math.abs(Math.hypot(x,y,z)-1)<1e-12);
      assert.ok(Math.hypot(x*r-p.x,y*r-p.y,z*r-p.z)<1e-12);
    }
  }
  const smacof3=data.layouts.core.smacof3.slice();
  smacof3[0]=[0,0,0];
  assert.throws(()=>submit({...data,layouts:{...data.layouts,core:{smacof3}}},{layout:'smacofSphere'}),/Cannot project/);
});
test('layout alternatives change coordinates alone, including depth in 3D',()=>{
  for(const scope of ['core','all']){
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
  assert.equal(full.count,38);
  assert.equal(full.edges.length,265);
  assert.equal(full.edges.reduce((n,e)=>n+e.weight,0),833);
  assert.equal(full.nodes.reduce((n,v)=>n+v.people,0),2518);
  assert(Math.abs(full.nodes[11].katz-2.101570170688368)<1e-10);
  assert.equal(submit(data,{roles:'board'}).edges.length,140);
  assert.equal(submit(data,{roles:'teamBoard'}).edges.length,250);
  assert.deepEqual(submit(data,{roles:['board','staff','leadership']}),submit(data,{roles:'teamBoard'}));
  assert.equal(submit(data,{roles:[]}).edges.length,0);
  assert.throws(()=>submit(data,{roles:['staff','unknown']}),/role/);
  assert.equal(submit(data,{excludeIndexed:true}).edges.length,262);
  const wide=submit(data,{scope:'all'});
  assert.equal(wide.count,4959);
  assert.equal(wide.edges.length,40860);
  assert.equal(wide.nodes.reduce((n,v)=>n+v.people,0),10413);
  assert.deepEqual(wide.edges.filter(e=>e.b<38),full.edges);
  assert.throws(()=>submit(data,{through:2027}),/2010/);
  assert.throws(()=>submit(data,{roles:'CEO'}),/role/);
});

test('cumulative playback retains previous nodes, people and weights, then admits undated claims',()=>{
  let prior=submit(data,{through:2010});
  assert.equal(prior.count,6);
  for(const y of periods.slice(1)){
    const next=submit(data,{through:y===ALL?'all':y});
    for(const n of prior.nodes)assert(next.nodes[n.id].people>=n.people);
    for(const edge of prior.edges){
      const found=next.edges.find(e=>e.a===edge.a && e.b===edge.b);
      assert(found && found.weight>=edge.weight);
    }
    if(y===2025)assert.equal(next.edges.length,164);
    if(y===2026)assert.equal(next.edges.length,234);
    prior=next;
  }
  assert.equal(prior.edges.length,265);
});

test('private overlay is validated and only available at all years',()=>{
  const file=validateOverlay(data,{dataset:data.dataset,paths:[[0,1,0,0,'friends',1]]});
  assert.equal(personalLinks(data,file,{},'all').length,1);
  assert.equal(personalLinks(data,file,{through:2026},'all').length,0);
  assert.throws(()=>validateOverlay(data,{...file,dataset:'wrong'}));
  assert.throws(()=>validateOverlay(data,{...file,paths:[[0,1,0,0,'',1]]}));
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
    const ids=request.scope?[11,23,3926]:graph.nodes.map(n=>n.id);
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
