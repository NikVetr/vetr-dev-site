// Numeric role observations arrive on stdin from stories.py. Emit group totals and organization tags only.
import {readFileSync} from 'node:fs';
import {pathComparison} from './core/stories.js';

const {tags,roles}=JSON.parse(readFileSync(0,'utf8'));
const keys=[...new Set(/** @type {string[][]} */ (Object.values(tags)).map(v=>v[0]))];
const samples=/** @type {const} */ (['all','board','staff','work']);
function tabulate(/** @type {boolean} */ wider){
  return Object.fromEntries(samples.map(sample=>[sample,Object.fromEntries(keys.map(a=>
    [a,Object.fromEntries(keys.filter(b=>a!==b)
      .map(b=>[b,pathComparison(tags,roles,a,b,sample,wider).totals]))]))]));
}
process.stdout.write(JSON.stringify({tags,paths:tabulate(false),wider:tabulate(true)}));
