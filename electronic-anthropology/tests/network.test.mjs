import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {submit,periods,ALL,personalLinks,validateOverlay} from '../core/network.js';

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
