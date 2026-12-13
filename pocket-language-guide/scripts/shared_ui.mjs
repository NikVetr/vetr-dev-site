// Generated local copies keep the standalone server, offline shell and native app
// self-contained. The site-wide implementation remains in ../../shared/.
import { readFile, writeFile } from 'node:fs/promises';

/** Site-wide files and the local copies made of them in ui/. */
const COPIES = [
  ['tool-nav.css', 'collection-nav.css'], ['tool-nav.js', 'collection-nav.js'],
  ['probit.svg', 'probit.svg'],
  ['light-switch.css', 'light-switch.css'], ['light-switch.js', 'light-switch.js'],
  ['run-guard.js', 'run-guard.js'], ['site-map.js', 'site-map.js'],
];

/** @param {{check?: boolean}} [options] */
export async function syncSharedUI({ check = false } = {}) {
  for (const [name, local] of COPIES) {
    const source = new URL(`../../shared/${name}`, import.meta.url);
    const target = new URL(`../ui/${local}`, import.meta.url);
    const bytes = await readFile(source);
    let current;
    try { current = await readFile(target); }
    catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
    }
    if (current?.equals(bytes)) continue;
    if (check) throw new Error(`ui/${local} is stale; run npm run shell`);
    await writeFile(target, bytes);
  }
}
