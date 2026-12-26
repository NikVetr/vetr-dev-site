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

test('translation confidence has a minimum for critical phrases and a defined range everywhere', () => {
  const errors = execFileSync('python3', ['-c', [
    'from validate_data import check_confidence, errors',
    'for section in ("dietary-needs", "greet"):',
    '    for value in ("1", "2", "source"):',
    '        check_confidence({"confidence": value}, section, section + "/" + value)',
    'print("\\n".join(errors))',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  assert.deepEqual(errors.trim().split('\n').map(line => line.split(' ')[0]),
    ['dietary-needs/1', 'dietary-needs/source', 'greet/source']);
});

test('metadata and alternate citations cannot stand in for a source for the primary text', () => {
  const output = execFileSync('python3', ['-c', [
    'from validate_data import generation_only',
    'for value in ["el-agent-v1;roman=elot743;ipa=espeak", "nl-med-v1;ipa=espeak",',
    '              "bn-allergen-v1;alt-source=https://example.org;safety-rev=1;ipa=reviewed",',
    '              "ja-gaps-v1;rule=polite", "nl-med-v1;Dictionary, p. 90;ipa=espeak",',
    '              "el-agent-v1;text-source=https://example.org;roman=elot743", "Dictionary-v2, p. 1"]:',
    '    print(generation_only(value))',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  assert.deepEqual(output.trim().split('\n'), ['True', 'True', 'True', 'True', 'False', 'False', 'False']);
});

test('critical revisions reject empty, noncanonical and duplicate numbers', () => {
  const result = execFileSync('python3', ['-c', [
    'from validate_data import safety_revision, errors',
    'for p in ["batch", "batch;safety-rev=2;ipa=espeak", "safety-rev=", "safety-rev=01",',
    '          "safety-rev=1;safety-rev=2"]:',
    '    print(safety_revision({"provenance": p}, "test"))',
    'print(len(errors))',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  assert.equal(result.trim(), 'None\n2\nNone\nNone\nNone\n3');
});

test('variant IPA checks symbols and provenance and counts only unreviewed pronunciations', () => {
  const result = execFileSync('python3', ['-c', [
    'from collections import Counter',
    'from validate_data import check_ipa, warn_unreviewed_ipa, errors, warnings',
    'path = "lang/el/variants.csv"',
    'counts = Counter()',
    'for line, (ipa, tags) in enumerate([("α", "ipa=reviewed"), ("a", "batch"),',
    '        ("i", "ipa=reviewed;ipa=espeak"), ("a", "batch;ipa=espeak"),',
    '        ("i", "ipa=espeak"), ("u", "ipa=reviewed"), ("", "")], 2):',
    '    check_ipa({"ipa": ipa, "provenance": tags}, f"{path}:{line}", counts)',
    'warn_unreviewed_ipa(path, counts)',
    'for message in errors + warnings: print(message)',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  const [symbol, provenance, duplicate, count, ...rest] = result.trim().split('\n');
  assert.match(symbol, /variants.csv:2 .*U\+03B1/);
  assert.match(provenance, /variants.csv:3 .*ipa=<method>/);
  assert.match(duplicate, /variants.csv:4 .*multiple ipa= tags/);
  assert.match(count, /variants.csv: 2 ipa cells from 'espeak'/);
  assert.deepEqual(rest, []);
});

test('a phrase citation needs a URL and its own wording, and only a primary source clears the batch warning', () => {
  const result = execFileSync('python3', ['-c', [
    'from validate_data import check_phrase_sources, generation_only, errors',
    'alt = "es-agent-v1;alt-source=https://example.org/alt;ipa=espeak"',
    'both = alt.replace(";alt-source", ";text-source=https://example.org/primary#page=2;alt-source")',
    'for line, other, provenance in [("ok", "B", both), ("missing", "", alt), ("bad", "B", "text-source=https://")]:',
    '    check_phrase_sources({"text": "A", "text_alt": other, "provenance": provenance}, line)',
    'print(generation_only(alt), generation_only(both), generation_only("es-agent-v1;ipa=espeak"))',
    'print("\\n".join(errors))',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  const [warnings, missing, bad, ...rest] = result.trim().split('\n');
  assert.equal(warnings, 'True False True');
  assert.match(missing, /^missing: alt-source .*empty text_alt/);
  assert.match(bad, /^bad: text-source .*URL/);
  assert.deepEqual(rest, []);
});

test('different dietary restrictions cannot share a phrase, including in alternatives and variants', () => {
  const output = execFileSync('python3', ['-c', [
    'from validate_data import check_critical_wording, errors, warnings',
    'seen = {}',
    'def add(key, text, alt=""):',
    '    check_critical_wording({"concept_id":"dietary-needs.no-" + key, "text":text, "text_alt":alt}, seen, key)',
    'add("peanuts", "Bila karanga", "Bila njugu")',
    'add("peanuts", "Bila njugu")',
    'add("nuts", "Bila korosho wala kokwa", "bila  njugu!")',
    'add("sesame", "Bila karanga")',
    'check_critical_wording({"concept_id":"dietary-needs.no-nuts","text":"Bila njugu"}, {}, "other pack")',
    'assert not warnings',
    'print("\\n".join(errors))',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  const errors = output.trim().split('\n');
  assert.equal(errors.length, 2);
  assert.match(errors[0], /no-nuts.*text_alt.*no-peanuts/);
  assert.match(errors[1], /no-sesame.*text.*no-peanuts/);
});

test('shared symptom wording flags a possible meaning change across critical sections', () => {
  const output = execFileSync('python3', ['-c', [
    'from validate_data import check_critical_wording, errors, warnings',
    'seen = {}',
    'check_critical_wording({"concept_id":"emergency-medical.i-feel-unwell","text_alt":"Kula mriyang"}, seen, "general")',
    'check_critical_wording({"concept_id":"pharmacy-symptoms.i-have-a-fever","text":"Kula mriyang."}, seen, "specific")',
    'assert not errors and len(warnings) == 1',
    'print(warnings[0])',
  ].join('\n')], { cwd: SCRIPTS, encoding: 'utf8' });
  assert.match(output, /i-have-a-fever.*text.*i-feel-unwell/);
});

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

test('updating one region keeps every other region\'s citation', () => {
  // The citation file was rebuilt from the batch alone, so a one-region update
  // deleted every other region's source, URL and verifier's notes.
  const csv = 'iso3166,name_en,emergency_numbers,currency,confidence,source,verified_at,flag_colors\r\n'
    + 'AA,Aland,111 all,AAD,2,Ministry A,2026-01-01,#000000\r\n'
    + 'BB,Bland,222 all,BBD,2,Ministry B,2026-01-01,#FFFFFF\r\n';
  const intro = [
    "# Where each region's emergency numbers came from",
    '',
    'Generated by `scripts/merge_regions.py`. The CSV cell has to fit one line of a',
    'pocket card, so the citation lives here. A row at `confidence: 1` is withheld from',
    'every sheet until someone raises it -- and raising it means adding a source below,',
    'not just changing the number.',
    '',
    '| ISO | Country | Numbers | Cur | Conf | Source | URL |',
    '|---|---|---|---|---|---|---|',
  ];
  const rowA = '| AA | Aland | `111 all` | AAD | 2 | Ministry A | https://example.invalid/a |';
  const noteA = ['- **AA Aland** — Checked by hand, and the second line of the note', '  stays with it.'];
  const noteB = '- **BB Bland** — The first check.';
  const notes = [...intro, rowA, '| BB | Bland | `222 all` | BBD | 2 | Ministry B | https://example.invalid/b |',
    '', '## Notes from the verifier', '', ...noteA, noteB].join('\n') + '\n';
  const root = scratch('merge_regions.py', {
    'data/registry/regions.csv': csv,
    'data/registry/regions-sources.md': notes,
    'empty.json': '{"regions": []}',
    'bb.json': JSON.stringify({ regions: [{ iso3166: 'BB', emergency_numbers: '223 all', currency: 'BBD',
      confidence: 2, source: 'Ministry B, again', url: 'https://example.invalid/b2', note: 'Rechecked.' }] }),
  });
  try {
    run(root, ['scripts/merge_regions.py', 'empty.json']);
    assert.equal(readFileSync(join(root, 'data/registry/regions-sources.md'), 'utf8'), notes, 'an empty batch changes nothing');
    run(root, ['scripts/merge_regions.py', 'bb.json']);
    assert.equal(readFileSync(join(root, 'data/registry/regions-sources.md'), 'utf8'), [...intro, rowA,
      '| BB | Bland | `223 all` | BBD | 2 | Ministry B, again | https://example.invalid/b2 |',
      '', '## Notes from the verifier', '', ...noteA,
      '- **BB Bland** — Rechecked.', '- **BB Bland, earlier** — The first check.'].join('\n') + '\n');
    // The same batch again is not a second recheck.
    const once = readFileSync(join(root, 'data/registry/regions-sources.md'), 'utf8');
    run(root, ['scripts/merge_regions.py', 'bb.json']);
    assert.equal(readFileSync(join(root, 'data/registry/regions-sources.md'), 'utf8'), once);
    // A file it cannot read is refused, not overwritten.
    writeFileSync(join(root, 'data/registry/regions-sources.md'), notes.replace('## Notes', 'Stray prose\n## Notes'));
    assert.throws(() => run(root, ['scripts/merge_regions.py', 'bb.json']), /neither the table nor the notes/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the transliterator\'s check writes nothing, even for a missing column', () => {
  // A file without its romanisation column was given one by `--check`.
  const pack = 'concept_id,text,text_alt,ipa,literal,note,confidence,provenance\r\n'
    + 'greet.hello,nuqneH,,,,,2,reviewed\r\n';
  const root = scratch('transliterate_native.py', { 'data/lang/tlh/social.csv': pack });
  try {
    const out = run(root, ['-c', [
      'import importlib.util, sys',
      "spec = importlib.util.spec_from_file_location('t', 'scripts/transliterate_native.py')",
      'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
      "stale, written = m.build('tlh', True)",
      'print(len(stale), written, stale[0].strip())',
    ].join('\n')]);
    assert.equal(out.trim(), '1 0 data/lang/tlh/social.csv: no romanization_okrand column');
    assert.equal(readFileSync(join(root, 'data/lang/tlh/social.csv'), 'utf8'), pack);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
