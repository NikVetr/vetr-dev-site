// Numeric role observations arrive on stdin from stories.py. Emit counts alone.
import {readFileSync} from 'node:fs';
import {fieldPair,fieldYears} from './core/stories.js';

const {fields,roles}=JSON.parse(readFileSync(0,'utf8'));
const keys=[...new Set(/** @type {string[]} */ (Object.values(fields)))];
function tabulate(/** @type {boolean} */ work){
  const people=fieldYears(fields,roles,work);
  return Object.fromEntries(keys.map(a=>[a,Object.fromEntries(keys.filter(b=>a!==b)
    .map(b=>[b,fieldPair(people,a,b).totals]))]));
}
process.stdout.write(JSON.stringify({all:tabulate(false),work:tabulate(true)}));
