import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {submit,periods,ALL,personalLinks,validateOverlay} from '../core/network.js';
import {inspectPeople} from '../core/research.js';

const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
test('all years reproduces the public family counts and reference Katz score',()=>{
  const full=submit(data);
  assert.equal(full.count,38);
  assert.equal(full.edges.length,257);
  assert.equal(full.edges.reduce((n,e)=>n+e.weight,0),749);
  assert.equal(full.nodes.reduce((n,v)=>n+v.people,0),2469);
  assert(Math.abs(full.nodes[11].katz-1.97943208393135)<1e-10);
  assert.equal(submit(data,{roles:'board'}).edges.length,35);
  assert.equal(submit(data,{roles:'teamBoard'}).edges.length,185);
  assert.equal(submit(data,{excludeIndexed:true}).edges.length,248);
  const wide=submit(data,{scope:'all'});
  assert.equal(wide.count,4959);
  assert.equal(wide.edges.length,40272);
  assert.equal(wide.nodes.reduce((n,v)=>n+v.people,0),10248);
  assert.deepEqual(wide.edges.filter(e=>e.b<38),full.edges);
  assert.throws(()=>submit(data,{through:2027}),/2010/);
  assert.throws(()=>submit(data,{roles:'CEO'}),/role/);
});

test('cumulative playback retains previous nodes, people and weights, then admits undated claims',()=>{
  let prior=submit(data,{through:2010});
  assert.equal(prior.count,4);
  for(const y of periods.slice(1)){
    const next=submit(data,{through:y===ALL?'all':y});
    for(const n of prior.nodes)assert(next.nodes[n.id].people>=n.people);
    for(const edge of prior.edges){
      const found=next.edges.find(e=>e.a===edge.a && e.b===edge.b);
      assert(found && found.weight>=edge.weight);
    }
    if(y===2025)assert.equal(next.edges.length,47);
    if(y===2026)assert.equal(next.edges.length,120);
    prior=next;
  }
  assert.equal(prior.edges.length,257);
});

test('private overlay is validated and only available at all years',()=>{
  const file=validateOverlay(data,{dataset:data.dataset,paths:[[0,1,0,0,'friends',1]]});
  assert.equal(personalLinks(data,file,{},'all').length,1);
  assert.equal(personalLinks(data,file,{through:2026},'all').length,0);
  assert.throws(()=>validateOverlay(data,{...file,dataset:'wrong'}));
  assert.throws(()=>validateOverlay(data,{...file,paths:[[0,1,0,0,'',1]]}));
});

test('inspection counts shared people once, filters both roles and orients personal paths',()=>{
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
  assert.deepEqual(inspectPeople(data,records,{roles:'board'},0,1).people,[0]);
  assert.deepEqual(inspectPeople(data,records,{excludeIndexed:true},0,1).people,[1]);
  assert.deepEqual(inspectPeople(data,records,{through:2018},0,1).people,[0]);
  assert.equal(inspectPeople(data,records,{through:2026},0,1).paths.length,0);
  assert.equal(inspectPeople(data,records,{},0,1,'housemates').paths.length,0);
});
