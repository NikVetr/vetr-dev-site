// The join: what a pair's rows say once the pair is known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildBlocks, fillLanguageSlots, loadCorpus, loadLanguage, loadRespellOverrides,
  sayable,
} from '../core/pack.js';
import { buildContent } from '../core/content.js';
import { referenceSpec } from '../scripts/spec.mjs';

test('language loads share in-flight reads but never mutable rows or failed reads', async () => {
  let reads = 0;
  let fail = false;
  const loadText = async () => {
    reads += 1;
    if (fail) throw new Error('connection lost');
    return 'concept_id,text\nhello,Hello\n';
  };
  const corpus = { groups: ['core'], coverage: { missingCritical: {}, missingOther: {}, safetyRevisions: {} } };
  const [a, b] = await Promise.all([loadLanguage(loadText, 'en', corpus), loadLanguage(loadText, 'en', corpus)]);
  assert.equal(reads, 1);
  a.hello.text = 'changed';
  assert.equal(b.hello.text, 'Hello');
  assert.equal((await loadLanguage(loadText, 'en', corpus)).hello.text, 'Hello');
  fail = true;
  await assert.rejects(loadLanguage(loadText, 'es', corpus), /connection lost/);
  fail = false;
  assert.equal((await loadLanguage(loadText, 'es', corpus)).hello.text, 'Hello');
  assert.equal(reads, 3);
  const other = async () => 'concept_id,text\nhello,Another corpus\n';
  assert.equal((await loadLanguage(other, 'en', corpus)).hello.text, 'Another corpus');
});

/** The corpus, once. */
let held;
const context = async () => {
  held ??= await loadCorpus((rel) => readFile(rel, 'utf8'));
  return held;
};

test('a failed refresh disables only the superseded critical rows, even on a cached read', async () => {
  const load = async () => 'concept_id,text,provenance\n'
    + 'unmarked,old wording,batch-v1\n'
    + 'older,previous correction,batch-v1;safety-rev=1;ipa=espeak\n'
    + 'current,corrected,batch-v1;safety-rev=2;ipa=espeak\n'
    + 'unrelated,available,batch-v1\n';
  const coverage = { missingCritical: {}, missingOther: {}, safetyRevisions: {} };
  const corpus = { groups: ['emergency'], coverage };
  assert.equal(Object.keys(await loadLanguage(load, 'en', corpus)).length, 4);
  coverage.safetyRevisions = { en: { unmarked: '1', older: '2', current: '2' } };
  assert.deepEqual(Object.keys(await loadLanguage(load, 'en', corpus)), ['current', 'unrelated']);
  assert.equal(Object.keys(await loadLanguage(load, 'fr', corpus)).length, 4);
});

test('a saved pack cannot restore unavailable food questions outside critical sections', async () => {
  const loadText = async (/** @type {string} */ rel) => {
    const csv = await readFile(rel, 'utf8');
    return rel === 'data/lang/am/food.csv' ? csv
      + 'food-ordering.is-this-vegetarian,old question,,,,,,2,old\r\n'
      + 'dietary-needs.i-am-vegan,old declaration,,,,,,2,old\r\n' : csv;
  };
  const rows = await loadLanguage(loadText, 'am', await context());
  assert.equal(rows['food-ordering.is-this-vegetarian'], undefined);
  assert.equal(rows['dietary-needs.i-am-vegan'], undefined);
  assert.ok(rows['dietary-needs.no-meat']);
  assert.ok(rows['food-ordering.water-please']);
});

test('a saved language cannot restore withdrawn critical wording on either side of a sheet', async () => {
  const corpus = await context();
  const loadText = async (/** @type {string} */ rel) => {
    const csv = await readFile(rel, 'utf8');
    if (rel === 'data/lang/yo/food.csv') return csv + 'dietary-needs.no-nuts,Láì sí èso,,,,,2,old\r\n';
    if (rel === 'data/lang/yo/emergency.csv') return csv
      + 'medical-conditions.my-blood-sugar-is-low,Ìwọ̀n súgà inú ẹ̀jẹ̀ mi ti dín kù,,,,,2,old\r\n'
      + 'pharmacy-symptoms.motion-sickness-tablets,oògùn ìrora ìrìn-àjò,,,,,2,old\r\n';
    return csv;
  };
  for (const [target, source] of [['yo', 'en'], ['en', 'yo']]) {
    const spec = await referenceSpec(target, source);
    const content = await buildContent({ loadText, corpus }, spec);
    const rows = target === 'yo' ? content.targetRows : content.sourceRows;
    assert.equal(rows['dietary-needs.no-nuts'], undefined);
    assert.ok(rows['dietary-needs.no-peanuts']);
    assert.equal(rows['pharmacy-symptoms.motion-sickness-tablets'], undefined);
    assert.equal(rows['medical-conditions.my-blood-sugar-is-low'], undefined);
    assert.ok(rows['medical-conditions.please-give-me-sugar-or-juice']);
    assert.equal(rows['pharmacy-symptoms.bandage'].text, 'bándéèjì');
  }
});

/** The blocks a pair produces, slots filled the way `core/sheet.js` fills them.
 * @param {any} corpus @param {string} target @param {string} source */
const blocksFor = async (corpus, target, source) => {
  const spec = await referenceSpec(target, source);
  const load = (/** @type {string} */ code) => loadLanguage(
    (rel) => readFile(rel, 'utf8'), code, corpus);
  const [targetRows, sourceRows] = await Promise.all([load(target), load(source)]);
  const pair = { target, source };
  const respell = await loadRespellOverrides(
    (rel) => readFile(rel, 'utf8'), target, source, spec.accent, targetRows);
  fillLanguageSlots(targetRows, { ...pair, locale: target, names: corpus.languageNames[target] });
  fillLanguageSlots(sourceRows, { ...pair, locale: source, names: corpus.languageNames[source] });
  return buildBlocks({ corpus, targetRows, sourceRows, respell, spec });
};

const ID = 'communication.do-you-speak-english';

/**
 * One cell through the real substitution.
 * @param {string} text @param {{locale:string, target:string, source:string,
 *   names?:Record<string,{name:string, roman:string, ipa:string}>}} args
 * @param {string} [roman]
 */
function fill(text, args, roman) {
  /** @type {Record<string,Record<string,string>>} */
  const rows = { [ID]: { text, ...(roman ? { romanization_pinyin: roman } : {}) } };
  fillLanguageSlots(rows, { names: {}, ...args });
  return rows[ID];
}

test('what is said of a text is the text without its labels', () => {
  // A trailing parenthesis tells two rows apart on the card and a bracketed or
  // plus-joined slot names a word the reader supplies; none of it is speech. The
  // same rule is `spoken()` in scripts/build_ipa.py, so the ipa column, the
  // respelling read from it and the voice agree.
  assert.equal(sayable('Hello (polite)'), 'Hello');
  assert.equal(sayable('yen (symbol)'), 'yen');
  assert.equal(sayable('want to [verb]'), 'want to');
  assert.equal(sayable('quero + infinitivo'), 'quero');
  assert.equal(sayable('2 + classifier'), '2');
  // Optional speech inside the sentence stays: only the trailing label goes.
  assert.equal(sayable('(Excuse me,) where is the station?'), '(Excuse me,) where is the station?');
  assert.equal(sayable('Is it (very) spicy?'), 'Is it (very) spicy?');
});

test('a language slot is rendered in the language of the cell it sits in', () => {
  // The rule that matters, and the reason the narrower one ("target in the gloss,
  // source in the target text") does not work: one cell has to serve both sides.
  // `communication.do-you-speak-english` is "do you speak *the traveller's*
  // language", so the French cell says `Parlez-vous {source} ?` and that same cell
  // is the gloss when French is the reader's language.
  assert.equal(
    fill('Parlez-vous {source} ?', { locale: 'fr', target: 'fr', source: 'es' }).text,
    'Parlez-vous espagnol ?',
  );
  assert.equal(
    fill('Parlez-vous {source} ?', { locale: 'fr', target: 'zh-Hans', source: 'fr' }).text,
    'Parlez-vous français ?',
  );
});

test('Javanese phrases retain their written wording when the browser falls back to English', async (t) => {
  const corpus = await context();
  const rows = await loadLanguage((rel) => readFile(rel, 'utf8'), 'jv', corpus);
  const DisplayNames = Intl.DisplayNames;
  t.mock.method(Intl, 'DisplayNames', function () {
    return new DisplayNames('en', { type: 'language' });
  });
  fillLanguageSlots(rows, { locale: 'jv', target: 'jv', source: 'en', names: corpus.languageNames.jv });
  assert.equal(rows['communication.i-do-not-speak-this-language'].text, 'Kula mboten saged basa Jawa');
  assert.equal(rows['communication.i-speak-only-a-little-of-this'].text, 'Kula namung saged sekedhik basa Jawa');
  assert.equal(rows[ID].text, 'Panjenengan saged basa Inggris?');
  assert.equal(rows['phone-translation.please-write-the-place-name'].text,
    'Nyuwun tulung, nyerat nami panggènanipun ing basa Jawa');
});

test('the gloss names the language being learned, not the reader’s own', () => {
  // This was wrong on 135 of the 240 pairs, and not vaguely wrong: the French card
  // read `Je ne parle pas français` and its German gloss read `Ich spreche kein
  // Deutsch`, so the sentence the reader was shown was false.
  assert.equal(
    fill('Ich spreche kein {target}', { locale: 'de', target: 'fr', source: 'de' }).text,
    'Ich spreche kein Französisch',
  );
  assert.equal(
    fill('I do not speak {target}', { locale: 'en', target: 'fr', source: 'en' }).text,
    'I do not speak French',
  );
});

test('a script subtag is dropped, because nobody asks about simplified Chinese', () => {
  assert.equal(
    fill('Je ne parle pas {target}', { locale: 'fr', target: 'zh-Hans', source: 'fr' }).text,
    'Je ne parle pas chinois',
  );
});

test('the registry supplies what ICU cannot: a romanised name', () => {
  // The romanisation column is keyed to the target alone, so it cannot be curated
  // per pair the way the respelling can, and ICU has no romanisations. Without a
  // registry entry the gap is visible rather than wrong.
  const bare = fill('你会说{source}吗？', { locale: 'zh-Hans', target: 'zh-Hans', source: 'en' }, 'ni hui shuo {source} ma?');
  assert.equal(bare.text, '你会说英语吗？');
  assert.ok(!bare.romanization_pinyin.includes('{'), 'the placeholder must not survive');

  const named = fill(
    '你会说{source}吗？',
    {
      locale: 'zh-Hans',
      target: 'zh-Hans',
      source: 'en',
      names: { en: { name: '英语', roman: 'yingyu', ipa: 'iŋy' } },
    },
    'ni hui shuo {source} ma?',
  );
  assert.equal(named.romanization_pinyin, 'ni hui shuo yingyu ma?');
});

test('an ipa cell keeps its own blank slot and loses only an unnamed language', () => {
  // Two rules in one cell, and the first one used to eat the second. The guard was
  // "blank the ipa if a brace survived the substitution", which is right for a
  // language nobody has an IPA for -- but `{}`, the ordinary blank the traveller
  // fills in, is a brace that always survives, so every ipa cell carrying one was
  // blanked at render time: 747 cells, 44 per language, each printing an empty
  // respelling column for a row whose transcription was sitting on disk.
  assert.equal(
    fill('sin˧ ɣɔj˨˩ˀ t̪oj˧ zəɪ˨˩ˀ luc˧˥ {}', { locale: 'vi', target: 'vi', source: 'en' }).ipa,
    undefined, 'no ipa field to fill',
  );
  /** @type {Record<string,Record<string,string>>} */
  const kept = { [ID]: { ipa: 'me ʝˈamo {}' } };
  fillLanguageSlots(kept, { locale: 'es', target: 'es', source: 'en', names: {} });
  assert.equal(kept[ID].ipa, 'me ʝˈamo {}', 'the blank slot is a token the respeller passes through');

  // And a language the registry has no IPA for still blanks the whole cell, because
  // the alternative prints a fluent sentence with the language silently missing.
  /** @type {Record<string,Record<string,string>>} */
  const unnamed = { [ID]: { ipa: 'paʁlˈevˈu {source}' } };
  fillLanguageSlots(unnamed, { locale: 'fr', target: 'fr', source: 'es', names: {} });
  assert.equal(unnamed[ID].ipa, '');
  /** @type {Record<string,Record<string,string>>} */
  const named = { [ID]: { ipa: 'paʁlˈevˈu {source}' } };
  fillLanguageSlots(named, {
    locale: 'fr', target: 'fr', source: 'es',
    names: { es: { name: 'espagnol', roman: '', ipa: 'ɛspanjˈɔl' } },
  });
  assert.equal(named[ID].ipa, 'paʁlˈevˈu ɛspanjˈɔl');
});

test('a stale curated reading cannot replace the pronunciation of a changed phrase', async () => {
  const corpus = await context();
  const spec = await referenceSpec('fr', 'en');
  const loadText = async (/** @type {string} */ rel) => {
    if (rel === 'data/respell/overrides/fr__en__en-US.csv') {
      return 'concept_id,respell,text\r\n'
        + 'pharmacy-symptoms.antihistamine,stale reading,ancien texte\r\n'
        + 'communication.i-do-not-speak-this-language,matching reading,Je ne parle pas {target}\r\n';
    }
    return readFile(rel, 'utf8');
  };
  const { respell } = await buildContent({ corpus, loadText }, spec);
  assert.ok(respell['pharmacy-symptoms.antihistamine']);
  assert.notEqual(respell['pharmacy-symptoms.antihistamine'], 'stale reading');
  assert.equal(respell['communication.i-do-not-speak-this-language'], 'matching reading');
});

test('a respelling is never substituted into', () => {
  // Respellings are curated per pair already, and they have to be: the French
  // `par-lay voo zahn-GLEH` carries a liaison /z/ that vanishes with `espagnol`,
  // so a generated one would be wrong rather than merely clumsy.
  const row = fill('Parlez-vous {source} ?', { locale: 'fr', target: 'fr', source: 'es' });
  assert.equal(row.respell, undefined);
  /** @type {Record<string,Record<string,string>>} */
  const rows = { [ID]: { text: 'x', respell: 'par-lay voo {source}' } };
  fillLanguageSlots(rows, { locale: 'fr', target: 'fr', source: 'es', names: {} });
  assert.equal(rows[ID].respell, 'par-lay voo {source}', 'left alone for a human to write');
});

test("a card in a woman's voice respells her row, not the curated man's one", async () => {
  // The curated sheet spells the pack's own rows, so it gives way wherever the
  // reader's voice replaced a row; the respelling generated from the variant's IPA
  // is the one that says what she will say.
  const corpus = await context();
  const ctx = { corpus, loadText: (/** @type {string} */ rel) => readFile(rel, 'utf8') };
  const spec = await referenceSpec('es', 'en');
  const id = 'dietary-needs.i-am-vegan';
  const his = await buildContent(ctx, spec);
  const hers = await buildContent(ctx, { ...spec, speaker: { speaker_gender: 'feminine' } });
  assert.deepEqual([his.targetRows[id].text, his.respell[id]], ['Soy vegano', 'soy veh-GAH-no']);
  assert.equal(hers.targetRows[id].text, 'Soy vegana');
  assert.match(hers.respell[id], /-na$/);
});

test('every pack agrees on which slots a concept takes', async () => {
  // The check that stops `Parlez-vous anglais ?` being written again. A concept
  // either names a language or it does not, so if one pack's cell carries a
  // placeholder and another's does not, one of them is hardcoding a language --
  // which is exactly how all sixteen packs came to ask about English.
  const corpus = await loadCorpus((rel) => readFile(rel, 'utf8'));
  const ready = corpus.languages
    ? Object.values(corpus.languages).filter((l) => l.status === 'ready').map((l) => l.bcp47)
    : [];
  assert.ok(ready.length >= 16, `expected the ready languages, got ${ready.length}`);

  /** @type {Map<string, Map<string, string[]>>} */ const byConcept = new Map();
  for (const code of ready) {
    const rows = await loadLanguage((rel) => readFile(rel, 'utf8'), code, corpus);
    for (const [id, row] of Object.entries(rows)) {
      const slots = [...(row.text ?? '').matchAll(/\{(target|source)\}/g)].map((m) => m[1]).sort();
      if (!byConcept.has(id)) byConcept.set(id, new Map());
      const seen = /** @type {Map<string,string[]>} */ (byConcept.get(id));
      const key = slots.join(',');
      seen.set(key, (seen.get(key) ?? []).concat(code));
    }
  }
  const disagreeing = [...byConcept.entries()]
    .filter(([, seen]) => seen.size > 1)
    .map(([id, seen]) => `${id}: ${[...seen].map(([k, v]) => `${k || '(none)'}=${v.join(' ')}`).join(' | ')}`);
  assert.deepEqual(disagreeing, []);

  // And it has to be checking something: a corpus whose placeholders were reverted
  // would satisfy the agreement check above vacuously, which is the failure mode two
  // other tests in this suite have already had. Six concepts carry a slot -- two
  // `{source}`, "does anyone here speak *my* language", and four `{target}`, "I do
  // not speak / please write *the local* language".
  const slotted = [...byConcept.entries()].filter(([, seen]) => [...seen.keys()].some(Boolean));
  assert.ok(slotted.length >= 6, `${slotted.length} concepts carry a language slot`);
});

test('a section shows one row shape at a time', async () => {
  // A row's template comes from its concept and a section mixes them freely --
  // `toilets` is fifteen phrases and ten words -- so in rank order the two shapes
  // alternated row by row: a phrase in two columns with its respelling underneath,
  // then a word in a three-column grid with the respelling beside it, then another
  // phrase. `buildBlocks` already groups *consecutive* rows of one template into a
  // run, so the fix was to stop rank order interleaving them.
  //
  // Asserted as "no template appears in two separate runs", which is the property,
  // rather than as an expected sequence, which would be a snapshot of the corpus.
  const ctx = await context();
  for (const [target, source] of [['es', 'en'], ['ja', 'en'], ['el', 'hu']]) {
    const blocks = await blocksFor(ctx, target, source);
    /** @type {Record<string, string[]>} */ const seq = {};
    let section = null;
    for (const b of blocks) {
      if (b.kind === 'heading') { section = b.sectionId; seq[section] = []; continue; }
      if (b.kind === 'items' && section) seq[section].push(b.templateId ?? 'entry');
    }
    for (const [id, list] of Object.entries(seq)) {
      const runs = list.filter((v, i) => i === 0 || v !== list[i - 1]);
      assert.equal(runs.length, new Set(list).size,
        `${target}<-${source} ${id} interleaves its templates: ${runs.join(' > ')}`);
    }
  }
});

test('rows spelled alike merge only when they are said alike', () => {
  // The merge key was the script alone, so two readings of one spelling printed one
  // meaning with the other's pronunciation, and the second reading was lost.
  const section = { section_id: 'basics', group: 'basics', color_role: 'comm', default_level: '1', title_en: 'Basics' };
  const concept = (/** @type {string} */ id) => ({ concept_id: id, section_id: 'basics', default_template: 'entry', importance: '1' });
  const ids = ['basics.own', 'basics.a', 'basics.b', 'basics.c'];
  const corpus = /** @type {any} */ ({ sections: [section], sectionById: { basics: section },
    concepts: Object.fromEntries(ids.map((id) => [id, concept(id)])), conceptsByGroup: { basics: ids.map(concept) } });
  const spec = /** @type {any} */ ({ target: 'zh-Hans', source: 'en', priority: 0, romanization: 'pinyin',
    selection: { sections: {}, items: {} } });
  const targetRows = {
    // No reading at all, like most of a reader's own rows: it differs from nothing,
    // but it must not let `háng` join the `xíng` rows folded into it.
    'basics.own': { text: '行' },
    'basics.a': { text: '行', romanization_pinyin: 'xíng', ipa: 'ɕiŋ˧˥' },
    'basics.b': { text: '行', romanization_pinyin: 'háng', ipa: 'xɑŋ˧˥' },
    'basics.c': { text: '行', romanization_pinyin: 'xíng', ipa: 'ɕiŋ˧˥' },
  };
  const sourceRows = { 'basics.own': { text: 'line' }, 'basics.a': { text: 'OK' }, 'basics.b': { text: 'row' }, 'basics.c': { text: 'to walk' } };
  const rows = buildBlocks({ corpus, spec, respell: {}, targetRows, sourceRows }).flatMap((b) => b.rows ?? []);
  assert.deepEqual(rows.map((r) => [r.conceptId, r.values.gloss, r.mergedFrom ?? []]), [
    ['basics.own', 'line / OK / to walk', ['basics.a', 'basics.c']],
    ['basics.b', 'row', []],
  ]);
});

test('every corpus file keeps its CRLF line endings', async () => {
  // `load_rows` in `scripts/build_ipa.py` splits on `\r\n` so that it can keep every
  // untouched line byte-identical and leave a diff of exactly the cells that
  // changed. A corpus file rewritten with bare LF therefore becomes one enormous
  // "line" and `csv.reader` refuses the whole file — which is a confusing way to
  // find out, since the error names a newline rather than a file. Nothing enforced
  // it until seven files were rewritten with LF and the generator stopped.
  //
  // **Every line, not one line.** This asked only whether the file contained a
  // `\r\n` anywhere, which a file with one CRLF line and eight hundred LF lines
  // passes -- and that file is exactly what breaks the generator, because
  // `load_rows` splits on `\r\n` and would read the eight hundred as a single
  // record. So count: a corpus file has as many `\r\n` as it has `\n`.
  const { glob } = await import('node:fs/promises');
  /** @type {string[]} */ const wrong = [];
  for await (const path of glob('data/lang/*/*.csv')) {
    const raw = await readFile(path, 'utf8');
    const lines = raw.split('\n').length - 1;
    const crlf = raw.split('\r\n').length - 1;
    if (crlf !== lines) wrong.push(`${path} (${crlf} of ${lines})`);
  }
  assert.deepEqual(wrong, [], `these want CRLF on every line: ${wrong.join(', ')}`);
});
