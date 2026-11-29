// The Python maintenance scripts that write the corpus, each run on a small corpus
// of its own: a copy of the script in a scratch root, since each finds `data/` beside
// its own folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SCRIPTS = new URL('../scripts/', import.meta.url);

/** A scratch root holding a copy of `script` and the given files. @param {string} script @param {Record<string, string>} files */
function scratch(script, files) {
  const root = mkdtempSync(join(tmpdir(), 'plg-maint-'));
  mkdirSync(join(root, 'scripts'));
  copyFileSync(new URL(script, SCRIPTS), join(root, 'scripts', script));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

/** @param {string} root @param {string[]} args */
const run = (root, args) => execFileSync('python3', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

test('merging an expansion keeps every section\'s default and every column', () => {
  // Every existing section used to be switched on and the hardcoded header written,
  // so a merge put default-off sections on every default sheet and dropped any
  // column added after the script.
  const sections = 'section_id,group,color_role,default_level,icon,title_en,rank,scope,audience_tags,importance,default_on,review\r\n'
    + 'greet,social,comm,1,hand,Greetings,1,universal,social,0.90,1,checked\r\n'
    + 'kind-words,social,comm,2,heart,Kind words,2,universal,social,0.55,0,keep me\r\n';
  const concepts = 'concept_id,section_id,default_template,kind,slug_en,rank,importance,cluster_id,cluster_rank,slots,register,applies_to,notes,origin\r\n'
    + 'greet.hello,greet,entry,word,hello,1,0.900,greet.hello,0,0,neutral,,,seed\r\n';
  const english = 'concept_id,text,text_alt,ipa,literal,note,confidence,provenance\r\n'
    + 'greet.hello,Hello,,,,,2,seed\r\n';
  const root = scratch('merge_expansion.py', {
    'data/registry/sections.csv': sections,
    'data/concepts/social.csv': concepts,
    'data/lang/en/social.csv': english,
    'node_modules/lucide-static/icons/sun.svg': '<svg/>',
    'empty.json': '{}',
    'more.json': JSON.stringify({
      sections: [{ section_id: 'weather', group: 'social', color_role: 'comm', default_level: 2, icon: 'sun',
        title_en: 'Weather', audience_tags: 'travel', importance: 0.4, after: 'greet' }],
      items: [{ section_id: 'weather', slug_en: 'rain', en: 'rain', slots: 0, default_template: 'entry',
        kind: 'word', importance: 0.4, cluster: 'rain' }],
    }),
  });
  try {
    run(root, ['scripts/merge_expansion.py', 'empty.json']);
    assert.equal(readFileSync(join(root, 'data/registry/sections.csv'), 'utf8'), sections);
    assert.equal(readFileSync(join(root, 'data/concepts/social.csv'), 'utf8'), concepts);
    assert.equal(readFileSync(join(root, 'data/lang/en/social.csv'), 'utf8'), english);

    run(root, ['scripts/merge_expansion.py', 'more.json']);
    assert.equal(readFileSync(join(root, 'data/registry/sections.csv'), 'utf8'),
      'section_id,group,color_role,default_level,icon,title_en,rank,scope,audience_tags,importance,default_on,review\r\n'
      + 'greet,social,comm,1,hand,Greetings,1,universal,social,0.90,1,checked\r\n'
      + 'weather,social,comm,2,sun,Weather,2,universal,travel,0.40,0,\r\n'
      + 'kind-words,social,comm,2,heart,Kind words,3,universal,social,0.55,0,keep me\r\n');
    const added = readFileSync(join(root, 'data/concepts/social.csv'), 'utf8').split('\r\n');
    assert.equal(added[0], concepts.split('\r\n')[0], 'the extra column is kept');
    assert.ok(added.includes('greet.hello,greet,entry,word,hello,1,0.900,greet.hello,0,0,neutral,,,seed'));
    assert.ok(added.includes('weather.rain,weather,entry,word,rain,1,0.400,weather.rain,0,0,neutral,,,'),
      'a new row leaves the column it knows nothing of empty');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
