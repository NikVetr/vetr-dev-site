// Corpus loading and the source x target join.
//
// Nothing here is per-language-pair on disk: each language contributes one
// directory of concept realizations, and a sheet is assembled by joining the
// target language's rows, the source language's rows, and a respelling layer on
// concept_id. Adding a language is one directory, and every pair with it works.

import { parseTable } from './csv.js';
import { parseAlternates } from './alternation.js';
import { readAxes } from './speaker.js';

/** @typedef {(relPath:string)=>Promise<string>} LoadText */

/** @param {Record<string,string>[]} rows @param {string} key */
function index(rows, key) {
  /** @type {Record<string,Record<string,string>>} */ const out = {};
  for (const row of rows) out[row[key]] = row;
  return out;
}

/** The three levels `data/registry/redundancy.csv` is allowed to record. */
const RELATIONS = new Set(['none', 'partial', 'duplicate']);

/**
 * `concept_id -> concept_id -> relation`, both ways round. Redundancy is symmetric
 * -- which of two substitutes the card should keep is already settled by
 * `importance` -- so the file stores each pair once, in id order.
 * @param {Record<string,string>[]} rows
 */
function redundancyTable(rows) {
  /** @type {Record<string,Record<string,string>>} */ const out = {};
  for (const row of rows) {
    if (!RELATIONS.has(row.relation)) {
      throw new Error(`redundancy.csv: ${row.concept_a} x ${row.concept_b} `
        + `has unknown relation "${row.relation}"`);
    }
    (out[row.concept_a] ??= {})[row.concept_b] = row.relation;
    (out[row.concept_b] ??= {})[row.concept_a] = row.relation;
  }
  return out;
}

/**
 * Registries plus the language-independent concept bank.
 * @param {LoadText} loadText
 */
export async function loadCorpus(loadText) {
  const read = async (/** @type {string} */ rel) => parseTable(await loadText(rel), rel);

  const [scriptRows, languageRows, paperRows, regionRows, speakerRows, listenerRows, toneRows,
    genderRows, nameLetters, sectionRows, roleRows, nameRows, legendRows, redundancyRows,
    coverageText, overridesText, rulesText, countriesText] = await Promise.all([
    read('data/registry/scripts.csv'), read('data/registry/languages.csv'),
    read('data/registry/paper.csv'), read('data/registry/regions.csv'),
    read('data/registry/speaker-axes.csv'), read('data/registry/listener-axes.csv'),
    read('data/registry/key-tones.csv'), read('data/registry/genders.csv'),
    read('data/registry/name-letters.csv'), read('data/registry/sections.csv'),
    read('data/registry/roles.csv'), read('data/registry/language-names.csv'),
    read('data/registry/romanizations.csv'), read('data/registry/redundancy.csv'),
    loadText('data/coverage.json'), loadText('data/respell/overrides/index.json'),
    loadText('data/respell/rules/index.json'), loadText('data/countries/index.json'),
  ]);
  const scripts = index(scriptRows, 'iso15924');
  const languages = index(languageRows, 'bcp47');
  const paper = index(paperRows, 'preset_id');
  const regions = index(regionRows, 'iso3166');
  const speakerAxes = readAxes(speakerRows);
  const listenerAxes = readAxes(listenerRows);
  const keyTones = Object.fromEntries(toneRows.map((row) => [row.concept_id, row.tone]));
  /** @type {Record<string, {gender:string, color:string}[]>} */ const genders = {};
  for (const row of genderRows) (genders[row.language] ??= []).push({ gender: row.gender, color: row.color });
  const roleTitles = Object.fromEntries(roleRows.map((r) => [r.color_role, r.title_en]));
  const coverage = JSON.parse(coverageText);
  const respellOverrides = new Set(/** @type {string[]} */ (JSON.parse(overridesText)));
  const languageNames = languageNameTable(nameRows);
  const respellRules = new Set(/** @type {string[]} */ (JSON.parse(rulesText)));
  const countries = new Set(/** @type {string[]} */ (JSON.parse(countriesText)));
  const romanLegends = Object.fromEntries(legendRows.map((r) => [`${r.target}__${r.system}`, r.legend]));
  sectionRows.sort((a, b) => Number(a.rank) - Number(b.rank));
  const groups = [...new Set(sectionRows.map((s) => s.group))];
  const groupRows = await Promise.all(groups.map(group => read(`data/concepts/${group}.csv`)));
  /** @type {Record<string,Record<string,string>[]>} */ const conceptsByGroup = {};
  for (const [i, group] of groups.entries()) {
    conceptsByGroup[group] = groupRows[i].sort((a, b) => Number(a.rank) - Number(b.rank));
  }
  const allConcepts = Object.values(conceptsByGroup).flat();

  // Which concepts stand in for which. `cluster_id` is the flat version of this:
  // one disjoint group per concept, so it cannot say that two members of a cluster
  // are opposites ("drinking water" / "not for drinking") or that the same sentence
  // is filed under two sections. This table is the *delta* from it -- only the
  // pairs a rated judgement puts somewhere `cluster_id` alone would not -- so
  // `solve/weights.js` reads the two together. See scripts/build_redundancy.py.
  const redundancy = redundancyTable(redundancyRows);
  /** @type {Record<string,string[]>} */ const conceptsByCluster = {};
  for (const c of allConcepts) (conceptsByCluster[c.cluster_id] ??= []).push(c.concept_id);

  return {
    scripts,
    languages,
    speakerAxes,
    listenerAxes,
    keyTones,
    genders,
    nameLetters,
    coverage,
    respellOverrides,
    respellRules,
    countries,
    languageNames,
    romanLegends,
    paper,
    regions,
    sections: sectionRows,
    sectionById: index(sectionRows, 'section_id'),
    roleTitles,
    groups,
    conceptsByGroup,
    concepts: index(allConcepts, 'concept_id'),
    redundancy,
    conceptsByCluster,
  };
}

/**
 * Section headings in the reader's language.
 *
 * A heading is structural text the *source*-language reader reads, so on a
 * `zh-Hans <- ja` sheet it belongs in Japanese -- it was English regardless, which
 * left a French card with French glosses under headings like "Phone, text + power".
 * Absent file means English, which is the same fallback the interface uses.
 * @param {LoadText} loadText @param {string} code
 * @returns {Promise<Record<string,string>>}
 */
export async function loadSectionTitles(loadText, code) {
  const rel = `data/registry/section-titles/${code}.csv`;
  try {
    /** @type {Record<string,string>} */ const out = {};
    for (const row of parseTable(await loadText(rel), rel)) out[row.section_id] = row.title;
    return out;
  } catch (err) {
    if (isMissingFile(err)) return {};
    throw err;
  }
}

/**
 * Whether a concept belongs on a sheet for this target. Empty `applies_to` means
 * every target, which is almost all of them.
 * @param {Record<string,string>} concept @param {string} target
 */
export function appliesTo(concept, target) {
  const only = concept.applies_to;
  return !only || only.split(';').includes(target);
}

/**
 * The printer-and-paper half of a spec, from the registry row that describes it.
 *
 * One function because three places were building this by hand and one of them --
 * the dev scripts' `referenceSpec` -- had the printable-area inset and the minimum
 * type bump hardcoded to zero. That made the committed gallery thumbnails a
 * slightly different sheet from the one the app renders for the same pair, which
 * showed the moment the lightbox began typesetting the faces for real.
 * @param {{paper:Record<string,Record<string,string>>}} corpus
 * @param {string} presetId
 * @returns {import('./types.js').PaperSpec}
 */
export function paperSpec(corpus, presetId) {
  const paper = corpus.paper[presetId];
  if (!paper) throw new Error(`no paper preset "${presetId}"`);
  return {
    presetId,
    borderless: paper.borderless === '1',
    oversprayPct: Number(paper.overspray_pct),
    nonprintablePt: Number(paper.nonprintable_pt),
    minRulePt: Number(paper.min_rule_pt),
    minSizeDelta: Number(paper.min_size_delta),
  };
}

/**
 * Whether a language has enough rows to render a sheet from. A handful of stray
 * rows is not a language pack, so this asks for a real fraction of the bank.
 *
 * This is the one place that decides, because the registry's `status` column is
 * editorial intent and had been standing in for the fact: the studio offered
 * Spanish glosses, 404ed on all fifteen data files, and rendered a blank sheet
 * without saying anything.
 * @param {{total:number, languages:Record<string,number>}} coverage
 * @param {string} bcp47
 */
export function hasContent(coverage, bcp47) {
  return (coverage.languages[bcp47] ?? 0) >= coverage.total * 0.25;
}

/**
 * Whether a failed load means the file is absent rather than momentarily
 * unreachable: a 404 in the browser, ENOENT in Node. The distinction matters
 * because a draft language really has no file for some sections, while a 503 from
 * a warming CDN or a dropped connection means we failed to fetch rows that exist
 * -- and treating those alike printed a sheet quietly missing whole sections.
 * @param {any} err
 */
export function isMissingFile(err) {
  return err?.status === 404 || err?.code === 'ENOENT';
}

/**
 * One language's realizations, keyed by concept_id. Missing concepts are simply
 * absent -- draft languages are legitimately partial.
 * @param {LoadText} loadText @param {string} bcp47
 * @param {{groups:string[], coverage:{missingCritical:Record<string,string[]>, missingOther:Record<string,string[]>,
 *   safetyRevisions:Record<string,Record<string,string>>}}} corpus
 */
export async function loadLanguage(loadText, bcp47, { groups, coverage }) {
  if (!coverage?.missingCritical) throw new Error('data/coverage.json lacks the list of missing critical phrases');
  if (!coverage.missingOther) throw new Error('data/coverage.json lacks the list of other missing phrases');
  if (!coverage.safetyRevisions) throw new Error('data/coverage.json lacks critical phrase revisions');
  let cache = languagesByLoader.get(loadText);
  if (!cache) { cache = new Map(); languagesByLoader.set(loadText, cache); }
  const key = JSON.stringify([bcp47, groups]);
  let pending = cache.get(key);
  if (!pending) {
    pending = readLanguage(loadText, bcp47, groups);
    cache.set(key, pending);
    pending.catch(() => cache.delete(key)); // a failed connection must be retryable
  }
  const rows = await pending;
  // Slots and speaker variants modify rows; cached corpus rows never escape.
  const copy = Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, { ...row }]));
  // A failed offline refresh can leave an older language file in the pack cache.
  // A withdrawn restaurant question can matter just as much as a dietary declaration.
  for (const missing of [coverage.missingCritical, coverage.missingOther]) {
    for (const id of missing[bcp47] ?? []) delete copy[id];
  }
  // A corrected translation retains its concept ID. Until its download succeeds,
  // treat the obsolete wording like a missing phrase and keep the rest of the pack.
  for (const [id, revision] of Object.entries(coverage.safetyRevisions[bcp47] ?? {})) {
    if (!copy[id]?.provenance?.split(';').includes(`safety-rev=${revision}`)) delete copy[id];
  }
  return copy;
}

/** @type {WeakMap<LoadText, Map<string, Promise<Record<string, Record<string, string>>>>>} */
const languagesByLoader = new WeakMap();

/** @param {LoadText} loadText @param {string} bcp47 @param {string[]} groups */
async function readLanguage(loadText, bcp47, groups) {
  const tables = await Promise.all(groups.map(async (group) => {
    let text;
    try {
      text = await loadText(`data/lang/${bcp47}/${group}.csv`);
    } catch (err) {
      // A draft language legitimately has no file for some groups. Anything other
      // than "absent" means we failed to fetch rows that do exist, and carrying on
      // would print a sheet silently missing a section -- possibly Emergency.
      if (isMissingFile(err)) return [];
      throw err;
    }
    return parseTable(text, `data/lang/${bcp47}/${group}.csv`);
  }));
  return Object.fromEntries(tables.flat().map((row) => [row.concept_id, row]));
}

/**
 * One language's speaker variants, or an empty table where the file was never written.
 *
 * `data/lang/<bcp47>/variants.csv` sits beside the section files and has their
 * columns plus a leading `variant`, which is a key from `core/speaker.js`. Absent for
 * every language with no declared axis and for most of the 22 that have one, because
 * only the concepts that genuinely differ get a row.
 * @param {LoadText} loadText @param {string} bcp47
 * @returns {Promise<import('./speaker.js').VariantTable>}
 */
export async function loadVariants(loadText, bcp47) {
  const rel = `data/lang/${bcp47}/variants.csv`;
  /** @type {import('./speaker.js').VariantTable} */ const out = {};
  let text;
  try {
    text = await loadText(rel);
  } catch (err) {
    // Absent is the normal case here, unlike in `loadLanguage`: most languages have
    // no variants at all, so a 404 is data, not a fault. Anything else still throws.
    if (isMissingFile(err)) return out;
    throw err;
  }
  for (const row of parseTable(text, rel)) {
    const { variant, ...fields } = row;
    if (!variant || !row.concept_id) continue;
    (out[variant] ??= {})[row.concept_id] = fields;
  }
  return out;
}

/**
 * One language's key words: for each concept, the words of its sentence that carry
 * its meaning, which a board sets in bold so the reader finds "colder" among six
 * requests at a glance. Sparse, and absent for a language nobody has marked yet --
 * `coverage.json` lists the ones that have a file, so none is asked for that does not
 * exist, which offline would be a failed load rather than an empty one.
 * @param {LoadText} loadText @param {string} bcp47
 * @returns {Promise<Record<string, string[]>>}
 */
export async function loadKeys(loadText, bcp47) {
  // Beside the packs rather than in them, as the country names are: every tool that reads
  // a pack reads each of its files as a section of rows.
  const rel = `data/emphasis/${bcp47}.csv`;
  /** @type {Record<string, string[]>} */ const out = {};
  for (const row of parseTable(await loadText(rel), rel)) {
    out[row.concept_id] = row.key.split('|').map((key) => key.trim()).filter(Boolean);
  }
  return out;
}

/**
 * Path of the curated respelling file for a triple. `corpus.respellOverrides` says
 * whether it exists.
 * @param {string} target @param {string} source @param {string} accent
 */
export function respellOverrideFile(target, source, accent) {
  return `data/respell/overrides/${target}__${source}__${accent}.csv`;
}

/**
 * Hand-curated respellings for one (target, source, accent) triple. Sparse by
 * design: most pairs have none, and the transducer covers the rest.
 * @param {LoadText} loadText @param {string} target @param {string} source @param {string} accent
 * @param {Record<string,Record<string,string>>} rows target rows before language slots are filled
 */
export async function loadRespellOverrides(loadText, target, source, accent, rows) {
  const rel = respellOverrideFile(target, source, accent);
  /** @type {Record<string,string>} */ const out = {};
  try {
    // The CSV and the language file refresh independently on a saved device.
    // A mismatched reading must give way to the current phrase's own IPA.
    for (const { concept_id, text, respell } of parseTable(await loadText(rel), rel)) {
      if (text && rows[concept_id]?.text === text) out[concept_id] = respell;
    }
  } catch {
    return out;
  }
  return out;
}

/**
 * A user's item-level edits, layered over the corpus. Overrides replace field
 * values for an existing concept; extras are new items the corpus never had, which
 * is how someone adds their own vocabulary -- or an external model's -- without
 * the corpus having to change.
 * @typedef {Object} SheetEdits
 * @property {Record<string,{values:Partial<Record<import('./types.js').FieldId,string>>, include:boolean}>} overrides
 * @property {{conceptId:string, sectionId:string, template:string, weight:number,
 *            values:Partial<Record<import('./types.js').FieldId,string>>}[]} extras
 */

/**
 * @typedef {Object} PackInput
 * @property {Awaited<ReturnType<typeof loadCorpus>>} corpus
 * @property {Record<string,Record<string,string>>} targetRows
 * @property {Record<string,Record<string,string>>} sourceRows
 * @property {Record<string,string>} respell
 * @property {import('./types.js').SheetSpec} spec
 * @property {SheetEdits} [edits]
 * @property {Record<string,string>} [sectionTitles] headings in the source language;
 *   absent or incomplete falls back to `title_en`
 * @property {Record<string,string>} [emergencyLabels] the service words the region's
 *   numbers are labelled with, in the source language; absent falls back to English
 */

/**
 * Which section carries the local emergency numbers, and the minimum confidence
 * they must have been reviewed to. Wrong numbers here are worse than none.
 */
const EMERGENCY_SECTION = 'emergency-medical';
const MIN_EMERGENCY_CONFIDENCE = 2;

/**
 * The local emergency numbers as a note, or null if this region has none we are
 * willing to print. Returned rather than pushed so the caller can also warn.
 * @param {Awaited<ReturnType<typeof loadCorpus>>} corpus
 * @param {string} regionCode
 * @param {string} [source] the reader's language, for the country name and the frame
 * @param {Record<string,string>} [labels] service words, keyed by their English
 */
export function emergencyNote(corpus, regionCode, source = 'en', labels = {}) {
  const region = corpus.regions[regionCode];
  if (!region || !region.emergency_numbers.trim()) return null;
  if (Number(region.confidence) < MIN_EMERGENCY_CONFIDENCE) {
    return { text: null, region, reason: 'unreviewed' };
  }
  const numbers = region.emergency_numbers.split(';').map((n) => n.trim()).filter(Boolean)
    // `119 fire` -> the number, then the service in the reader's language. The CSV
    // holds the English service word, which doubles as the lookup key: there are ten
    // of them across all 49 regions, and using the English as the key means the
    // registry stays readable and needs no migration when a label is added.
    //
    // The frame carries no preposition, in English or in the three other languages
    // written so far. "In {region}" wanted an article for three of the 49 names --
    // "In United States" -- and in Portuguese a contraction and in Turkish a
    // locative suffix, none of which a frame that never sees the name can supply.
    // A bare `{region}:` under a heading that already says Emergency is right for
    // every country and two characters shorter.
    .map((entry) => {
      const [, digits, label] = /^([\d/]+)\s*(.*)$/.exec(entry) ?? [];
      if (!digits) return entry;
      const service = labels[label] ?? label;
      return service ? `${digits} ${service}` : digits;
    });
  return {
    text: (labels._frame ?? '{region}: {numbers}')
      .replace('{region}', regionName(regionCode, source, region.name_en))
      .replace('{numbers}', numbers.join(' \u00b7 ')),
    region,
    reason: null,
  };
}

/**
 * A country's name in the reader's language. The platform already knows every one
 * of them in every language here -- checked against all 49 regions and all sixteen
 * reader languages -- which is a better answer than 784 cells in a registry file
 * that would go stale. Same argument as `Intl.DisplayNames` for language names.
 * @param {string} code ISO 3166-1 alpha-2
 * @param {string} locale @param {string} fallback
 */
function regionName(code, locale, fallback) {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) || fallback;
  } catch {
    return fallback;
  }
}

/**
 * One reading language's respelling rule table.
 *
 * Keyed on the reader and their accent rather than on the pair, which is the whole
 * point: the table says how *an English speaker* spells a sound, and the sound
 * comes from the target's `ipa` column. That is what makes the respelling column
 * O(N) rather than O(N^2). See `core/respell.js`.
 * @param {LoadText} loadText @param {string} source @param {string} accent
 */
export async function loadRespellRules(loadText, source, accent) {
  return JSON.parse(await loadText(`data/respell/rules/${source}__${accent}.json`));
}

/**
 * One language's word for every country and continent, by region code: CLDR's name
 * for a list, the form its "I am from" frame takes, and that form's IPA.
 * @param {LoadText} loadText @param {string} code
 * @returns {Promise<Map<string, import('./conversation.js').Choice>>}
 */
export async function loadCountries(loadText, code) {
  const file = `data/countries/${code}.csv`;
  return new Map(parseTable(await loadText(file), file)
    .map((row) => [row.region, { name: row.name, sentence: row.insert || row.name, ipa: row.ipa }]));
}

/**
 * What one language calls another, where `Intl.DisplayNames` will not do.
 *
 * ICU answers this for every pair, so the registry only carries what it gets wrong
 * for our purposes -- which is two things. Russian needs the prepositional case,
 * because no nominal frame takes `английский` and there is not even a shared
 * preposition: `по-английски` against `на хинди`. And the seven romanised packs
 * need the *romanisation* of each name, which ICU cannot give at all.
 *
 * `locale` is the language doing the naming -- the language of the cell the name
 * will be written into -- and `bcp47` is the language being named.
 *
 * **The table's fourth column, `title`, is deliberately not read here.** It is the
 * dictionary form of the eleven cells whose `name` is inflected, and it exists for
 * the one thing a sheet never does: print a language name on its own. A sheet only
 * ever prints one inside the sentence the cell was written for, so `{target}` in
 * `Nemluvím {target}` wants `klingonsky` and would be wrong with `klingonština`.
 * The title is `ui/i18n.js`'s business -- card headings, page headings, column
 * captions -- and this module must not import from `ui/`. Nor does it need an
 * `ipa`: `build_ipa.py` phonemises what gets spoken, and nothing speaks a heading.
 * @param {Record<string,string>[]} rows
 * @returns {Record<string, Record<string,{name:string, roman:string, ipa:string}>>}
 */
function languageNameTable(rows) {
  /** @type {Record<string, Record<string,{name:string, roman:string, ipa:string}>>} */
  const out = {};
  for (const row of rows) {
    (out[row.locale] ??= {})[row.bcp47] = {
      name: row.name || row.cldr_name || '', roman: row.romanization, ipa: row.ipa ?? '',
    };
  }
  return out;
}

/** @param {string} bcp47 */
const baseLanguage = (bcp47) => bcp47.split('-')[0];

/**
 * What to write where a cell says `{target}` or `{source}`.
 *
 * Three columns rather than two, because the sheet names a language in three
 * alphabets at once: its own script, its romanisation, and -- since the respelling
 * column is generated from the `ipa` cell -- IPA. Only the registry can answer the
 * last two; `Intl` knows names, not transcriptions, which is why `ipa` has no
 * fallback and an absent one blanks the cell rather than guessing.
 * @param {string} subject the language being named
 * @param {string} locale  the language doing the naming
 * @param {Record<string,{name:string, roman:string, ipa:string}>} overrides
 * @param {'name'|'roman'|'ipa'} which
 */
function languageName(subject, locale, overrides, which) {
  const own = overrides[subject];
  if (which === 'roman') return own?.roman || '';
  if (which === 'ipa') return own?.ipa || '';
  if (own?.name) return own.name;
  try {
    const display = new Intl.DisplayNames([locale], { type: 'language' });
    // **A locale ICU cannot display in gets no fallback at all**, and this is the
    // one place that had to be told so. `tlh` and `qya` are in CLDR as subjects and
    // neither is a display locale, so asking either of them for a name silently
    // answers in *English* -- and since these two now write pIqaD and tengwar, the
    // answer was English in Latin letters dropped into a cell of a different
    // script, which is the one thing `fillLanguageSlots` promises cannot happen.
    // `resolvedOptions().locale` is what tells them apart: it reports the locale
    // ICU actually fell back to. `cldr_names` in `scripts/build_ipa.py` asks the
    // identical question, and the two disagreeing is why the `ipa` column already
    // refused this fallback while the rendered cell still took it.
    if (display.resolvedOptions().locale.split('-')[0] !== baseLanguage(locale)) return '';
    return display.of(baseLanguage(subject)) || baseLanguage(subject);
  } catch {
    return baseLanguage(subject);
  }
}

/** Which cells can carry a placeholder. Respellings cannot: they are already
 * curated per pair, so the local word for the reader's language is written into
 * them directly -- and it has to be, because French `par-lay voo zahn-GLEH` carries
 * a liaison that vanishes the moment the language changes.
 *
 * `ipa` can, and has to. The respelling column for the other 256 pairs is generated
 * from this cell, so a slot row with no `ipa` printed a blank respelling: a Russian
 * reader's Japanese sheet showed the kana and the romanisation for
 * `{target}の文を見せてください` and nothing in Cyrillic. `scripts/build_ipa.py` now
 * leaves both slots in the transcription and the name's own IPA goes in here --
 * `{target}` from the 17 rows where a language names itself, `{source}` from the
 * other 272, which is the same mechanism over the whole matrix rather than its
 * diagonal. */
const SLOT_FIELDS = ['text', 'text_alt', 'literal', 'ipa'];
const LANGUAGE_SLOT = /\{(target|source)\}/g;

/**
 * Fill `{target}` and `{source}` in one language's rows.
 *
 * Seven concepts in the bank name a language, and before this they either named
 * the wrong one or named none. `communication.do-you-speak-english` hardcoded
 * English in all sixteen packs, so a Spanish traveller in France held up a card
 * asking whether the waiter spoke *English*; and the gloss of
 * `communication.i-do-not-speak-this-language` named the reader's own language, so
 * on 135 of the 240 pairs it printed something false -- `Je ne parle pas français`
 * glossed as `Ich spreche kein Deutsch`.
 *
 * One rule covers both, and the narrower version of it does not: **a placeholder
 * names which side of the pair, and is rendered in the language of the cell it sits
 * in.** So the French cell `Parlez-vous {source} ?` prints `espagnol` when French is
 * the target and a Spaniard is reading it, and `français` when French is the source
 * -- because then the source *is* French. One cell, both jobs.
 *
 * Two things fall out. A substituted cell can never contain a script its own font
 * stack cannot draw, since a language only ever names another in its own words. And
 * a `note` needs no placeholder at all: it prints source-side only, so both would
 * resolve to constants and prose is clearer.
 *
 * @param {Record<string,Record<string,string>>} rows  one language's rows, mutated
 * @param {Object} args
 * @param {string} args.locale  the language these rows are written in
 * @param {string} args.target
 * @param {string} args.source
 * @param {Record<string,{name:string, roman:string, ipa:string}>} [args.names] the
 *   `locale` row of the registry table, where it has one
 */
export function fillLanguageSlots(rows, { locale, target, source, names = {} }) {
  for (const row of Object.values(rows)) {
    for (const [field, value] of Object.entries(row)) {
      if (!value || !value.includes('{')) continue;
      const which = field.startsWith('romanization_') ? 'roman'
        : /** @type {'name'|'roman'|'ipa'} */ (field === 'ipa' ? 'ipa' : 'name');
      if (which === 'name' && !SLOT_FIELDS.includes(field)) continue;
      let missing = false;
      const filled = value.replace(
        LANGUAGE_SLOT,
        (/** @type {string} */ _, /** @type {string} */ side) => {
          const name = languageName(side === 'target' ? target : source, locale, names, which);
          if (!name) missing = true;
          return name;
        },
      );
      // No name, no cell -- and the test has to be whether the *substitution* was
      // empty rather than whether braces survived it, because `languageName`
      // answers an absent `ipa` with an empty string and not with the placeholder.
      // A cell that kept the sentence and dropped the name would be worse than a
      // blank one: `xoŋ˧ aː˨˩ˀ` respells as a fluent question with the language
      // silently missing, where an empty cell prints the blank column these rows
      // print today.
      //
      // It applies to the written cell as well as to the `ipa`, now that a name can
      // genuinely be absent: `languageName` no longer invents one for a locale ICU
      // cannot display in, so a Klingon or Quenya cell whose registry row is missing
      // would otherwise print ` lambë?` -- the sentence with a hole where the
      // language should be. Nothing reaches it today; `tlh` has all twenty-two names
      // and no Quenya cell carries a placeholder.
      row[field] = missing ? '' : filled;
    }
  }
  return rows;
}

/**
 * The service words a region's emergency numbers are labelled with, in the reader's
 * language. Registry rather than `data/i18n/`, for the same reason the section
 * headings are: `core/` renders the sheet and must not reach into the interface's
 * catalogues. Missing file or missing row falls back to the English in the CSV.
 * @param {(rel:string)=>Promise<string>} loadText @param {string} code
 */
export async function loadEmergencyLabels(loadText, code) {
  try {
    const rows = parseTable(await loadText(`data/registry/emergency-labels/${code}.csv`), code);
    return Object.fromEntries(rows.map((r) => [r.label, r.text]));
  } catch (err) {
    if (isMissingFile(err)) return {};
    throw err;
  }
}

/**
 * A section's rows in the order the card prints them.
 *
 * **One shape at a time inside a section**, unless the reader has said otherwise. A
 * row's template comes from its concept, and a section mixes them freely -- `toilets`
 * is fifteen phrases and ten words -- so in rank order the two shapes alternate row by
 * row: a phrase laid out in two columns with its respelling underneath, then a word in
 * a three-column grid with the respelling beside it, then another phrase. The run loop
 * in `buildBlocks` already groups *consecutive* rows of one template, so all that was
 * needed was to stop rank order from interleaving them.
 *
 * A stable sort by template, phrases first. Rank still orders the rows inside each
 * group, so nothing about the priority ladder changes; the section simply reads as a
 * block of phrases followed by a block of reference words instead of the two shuffled
 * together. Forcing one template on the whole section was the other option and it is
 * worse both ways: the reference grid is much the more compact of the two, and a long
 * phrase does not fit it. Grouped by the *whole* template name, not just
 * entry-versus-rest: `toilets` and `pharmacy-symptoms` alternate `refphrase` with
 * `ref`, which are two different grids and read as two different shapes. `entry` leads
 * because the phrases are the substance of a section and the reference words are its
 * appendix; the rest keep the order they first appear in, so the arrangement is still
 * the corpus's and not this function's.
 *
 * **The reader's own order wins** (`spec.itemOrder`, set by dragging rows in the
 * studio's list), shapes and all: it is the order they put the rows in, and a row
 * quietly put back where it came from would be a drag that did nothing. A row it does
 * not name -- a term added since -- follows the ones it does, in the default order.
 * Exported for the content list, which shows the rows in this same order.
 * @template {Record<string, string>} C
 * @param {C[]} concepts  in rank order
 * @param {string[]} [order]  the reader's, by concept id
 * @returns {C[]}
 */
export function sectionOrder(concepts, order) {
  const shape = new Map([['entry', 0]]);
  for (const c of concepts) {
    if (!shape.has(c.default_template)) shape.set(c.default_template, shape.size);
  }
  const sorted = [...concepts].sort((a, b) => (shape.get(a.default_template) ?? 0)
    - (shape.get(b.default_template) ?? 0));
  if (!order) return sorted;
  const at = new Map(order.map((id, i) => [id, i]));
  return sorted.sort((a, b) => (at.get(a.concept_id) ?? order.length)
    - (at.get(b.concept_id) ?? order.length));
}

/**
 * Assemble ordered blocks for the sheet. A section contributes one heading plus
 * one block per contiguous run of concepts sharing a template, which is how the
 * reference mixes a phrase grid and phrase rows under a single heading.
 * @param {PackInput} input
 * @returns {import('./types.js').Block[]}
 */
export function buildBlocks({
  corpus, targetRows, sourceRows, respell, spec, edits, sectionTitles, emergencyLabels,
}) {
  const { selection } = spec;
  const overrides = edits?.overrides ?? {};
  const extras = edits?.extras ?? [];
  /** @type {import('./types.js').Block[]} */ const blocks = [];

  for (const section of corpus.sections) {
    if (selection.sections[section.section_id] === false) continue;
    const own = (corpus.conceptsByGroup[section.group] ?? [])
      .filter((c) => c.section_id === section.section_id);
    // Custom items join the section they name, after its own concepts.
    const custom = extras
      .filter((e) => e.sectionId === section.section_id)
      .map((e) => ({
        concept_id: e.conceptId,
        section_id: e.sectionId,
        default_template: e.template,
        importance: String(e.weight),
        rank: '9999',
        custom: '1',
      }));
    const concepts = [...own, ...custom]
      .filter((c) => selection.items[c.concept_id] !== false)
      .filter((c) => overrides[c.concept_id]?.include !== false)
      // A few concepts only mean something for one target. The bank was seeded
      // from Chinese and Japanese sheets, so Chinese measure words, the yuan,
      // Japanese counters and "write it in Roman letters" arrived dressed as
      // universal entries -- and a Spanish sheet was printing all of them.
      .filter((c) => appliesTo(c, spec.target))
      // `priority` trims the corpus from the bottom by importance. An item ticked
      // by hand outranks it: the ladder is a bulk default -- "give me the top of
      // the list" -- and a tick in the content tree is a specific instruction, so
      // overriding it would make that checkbox a silent no-op. A custom item
      // carries importance 1, so nothing a reader typed is ever cut.
      .filter((c) => Number(c.importance) >= spec.priority
        || selection.items[c.concept_id] === true)
      .filter((c) => c.custom === '1' || (targetRows[c.concept_id] && sourceRows[c.concept_id]));

    const ordered = sectionOrder(concepts, spec.itemOrder?.[section.section_id]);

    // No rows, no heading. A section is only as wide as the concepts that survive
    // every filter above, and importance is not spread evenly across them --
    // `emergency-medical` is dense with high-importance rows where `hike` has
    // none -- so a priority step empties whole sections. This is the line that
    // stops their headings printing over nothing.
    if (!ordered.length) continue;

    blocks.push({
      kind: 'heading',
      sectionId: section.section_id,
      // The registry's role is the default; the content tree can override it.
      colorRole: spec.sectionColors?.[section.section_id] ?? section.color_role,
      stretch: 0,
      level: /** @type {1|2|3} */ (Number(section.default_level)),
      text: sectionTitles?.[section.section_id] || section.title_en,
      icon: section.icon || null,
    });

    // The reference sheet printed 110/119/120 straight after the emergency
    // heading. Those are facts about the country, not the language, so they come
    // from the region registry and lead the section here too.
    if (section.section_id === EMERGENCY_SECTION) {
      const note = emergencyNote(corpus, spec.region, spec.source, emergencyLabels);
      if (note?.text) {
        blocks.push({
          kind: 'note',
          sectionId: section.section_id,
          colorRole: section.color_role,
          stretch: 0,
          text: note.text,
        });
      }
    }

    /** @type {import('./types.js').Block|null} */ let run = null;
    for (const concept of ordered) {
      const template = concept.default_template;
      if (template === 'note') {
        run = null;
        // A note is prose in the *reader's* language about the target -- Chinese
        // classifiers, Japanese counters -- so its text comes from the source row.
        // A language that has the row but left it blank was drawing an empty
        // bordered box on the card, which is worse than the note being absent: it
        // takes the space and says nothing.
        // `?.` on the source row too: a note's prose comes from the reader-side row
        // of an existing concept, and a *custom* concept has none. An imported
        // `template=note` is refused now, but one may already be sitting in a
        // reader's saved edits from before that check existed, and a stored edit
        // should not be able to throw on the next solve.
        const text = overrides[concept.concept_id]?.values?.gloss
          ?? sourceRows[concept.concept_id]?.text ?? '';
        if (text.trim()) {
          blocks.push({
            kind: 'note',
            conceptId: concept.concept_id,
            sectionId: section.section_id,
            colorRole: section.color_role,
            stretch: 0,
            text,
          });
        }
        continue;
      }
      if (!run || run.templateId !== template) {
        run = {
          kind: 'items',
          sectionId: section.section_id,
          colorRole: section.color_role,
          stretch: 0,
          templateId: template,
          rows: [],
        };
        blocks.push(run);
      }
      /** @type {import('./types.js').ItemRow[]} */ (run.rows).push(itemRow(
        concept,
        targetRows[concept.concept_id],
        sourceRows[concept.concept_id],
        respell,
        spec,
        overrides[concept.concept_id]?.values,
        extras.find((e) => e.conceptId === concept.concept_id)?.values,
      ));
    }
  }
  for (const block of blocks) mergeIdenticalRows(block);
  return blocks;
}

/**
 * Whether two rows spelled alike are said alike, judged on the most precise reading
 * both carry: IPA, else the romanisation, else the respelling. Every row folded into
 * a kept one is checked, so a row with no IPA cannot bridge two that disagree. A
 * reading one of them lacks is not a difference -- most custom rows have none -- and
 * the respelling counts only without the other two, since it is written from the IPA
 * for the reader and a hand-written override can lag it.
 * @param {import('./types.js').ItemRow} a @param {import('./types.js').ItemRow} b
 */
function saidAlike(a, b) {
  for (const field of /** @type {const} */ (['ipa', 'roman', 'respell'])) {
    const x = (a.values[field] ?? '').trim();
    const y = (b.values[field] ?? '').trim();
    if (x && y) return x === y;
  }
  return true;
}

/**
 * Fold together rows whose target text came out the same.
 *
 * Concepts are language-independent, so two of them can land on one word: Spanish
 * says `Buenos días` for both "hello (polite)" and "good morning", and `Buenas
 * noches` for both "good evening" and "good night". Printing the same phrase twice
 * on a pocket card is worse than useless -- it reads as a mistake, and it costs a
 * row that something else could have had.
 *
 * Merging is better than dropping one, because the collapse is itself the lesson:
 * "Buenos días — Hello (polite) / Good morning" tells a reader that Spanish does
 * not make the distinction their own language does. The first row keeps its
 * pronunciation and its concept id; only the gloss grows.
 *
 * Within one block, so the fold never crosses a section or a template: the same
 * word under two different headings is two different pieces of advice.
 *
 * **Only when it is said the same way, too.** The merged row prints one reading, so
 * a spelling with two -- a Chinese polyphone, unpointed Hebrew, a reader's own row --
 * would teach one meaning with the other's pronunciation. See `saidAlike`.
 * @param {import('./types.js').Block} block
 */
export function mergeIdenticalRows(block) {
  if (block.kind !== 'items' || !block.rows?.length) return;
  /** Rows kept so far, by spelling, each with every row folded into it. */
  /** @type {Map<string, {row: import('./types.js').ItemRow, members: import('./types.js').ItemRow[]}[]>} */
  const bySpelling = new Map();
  /** @type {import('./types.js').ItemRow[]} */ const kept = [];
  for (const row of block.rows) {
    const key = (row.values.script ?? '').trim();
    const alike = key ? bySpelling.get(key) ?? [] : [];
    const found = alike.find(({ members }) => members.every((member) => saidAlike(member, row)));
    if (!found) {
      if (key) bySpelling.set(key, [...alike, { row, members: [row] }]);
      kept.push(row);
      continue;
    }
    const held = found.row;
    if (!held.members) {
      // Keep the first meaning and its own priority for CSV and quiz selections.
      found.members[0] = { ...held, values: { ...held.values } };
      held.members = found.members;
    }
    found.members.push(row);
    const glosses = new Set(
      [held.values.gloss ?? '', row.values.gloss ?? '']
        .flatMap((g) => g.split(' / ')).map((g) => g.trim()).filter(Boolean),
    );
    const mirrored = held.values.numeral === held.values.gloss;
    held.values.gloss = [...glosses].join(' / ');
    if (mirrored) held.values.numeral = held.values.gloss;
    held.weight = Math.max(held.weight, row.weight);
    held.mergedFrom = [...(held.mergedFrom ?? []), row.conceptId];
  }
  block.rows = kept;
}

/**
 * @param {Record<string,string>} concept
 * @param {Record<string,string>|undefined} target
 * @param {Record<string,string>|undefined} source
 * @param {Record<string,string>} respell
 * @param {import('./types.js').SheetSpec} spec
 * @param {Partial<Record<import('./types.js').FieldId,string>>} [override]
 * @param {Partial<Record<import('./types.js').FieldId,string>>} [custom]
 * @returns {import('./types.js').ItemRow}
 */
function itemRow(concept, target, source, respell, spec, override, custom) {
  const base = {
    script: target?.text ?? '',
    script_alt: target?.text_alt || '',
    roman: target?.[`romanization_${spec.romanization}`] ?? '',
    ipa: target?.ipa || '',
    literal: target?.literal || '',
    gloss: source?.text ?? '',
    // The numeral column of a number table is a source-language label, so it
    // reads from the same cell as the gloss; templates pick one or the other.
    numeral: source?.text ?? '',
    respell: respell[concept.concept_id] ?? '',
  };
  // Blank cells in an edited CSV mean "leave it alone", not "delete it": a user
  // clearing one column by accident should not silently drop content.
  const merged = { ...base };
  for (const layer of [custom, override]) {
    if (!layer) continue;
    for (const [key, value] of Object.entries(layer)) {
      if (value !== undefined && value !== '') merged[/** @type {'script'} */ (key)] = value;
    }
  }
  if (merged.numeral === base.numeral && merged.gloss !== base.gloss) merged.numeral = merged.gloss;
  // A template's alternatives print joined, `el/la`, and where they sit is kept for
  // their colours (`core/alternation.js`).
  /** @type {NonNullable<import('./types.js').ItemRow['alternates']>} */ const alternates = {};
  for (const [field, value] of Object.entries(merged)) {
    const { text, groups } = parseAlternates(value);
    if (!groups.length) continue;
    merged[/** @type {'script'} */ (field)] = text;
    alternates[/** @type {'script'} */ (field)] = groups;
  }
  return {
    conceptId: concept.concept_id, weight: Number(concept.importance), values: merged,
    ...(Object.keys(alternates).length ? { alternates } : {}),
  };
}

/**
 * Extra breathing room the default sheet asks for, in points at nominal type size.
 *
 * Shared because both default specs have to agree: the app builds one and
 * `scripts/spec.mjs` builds the other for the committed thumbnails, and the last
 * time those two drifted the gallery advertised a sheet nobody could print. It is
 * the setting the panel calls `Normal` -- the reference sheet's own padding is
 * essentially nil, which is right for reproducing it and cramped for reading it.
 */
export const DEFAULT_PADDING = 1.4;

/**
 * Whether anyone speaks the language -- whether it can be a reader's own, and so a
 * sheet's source or a board's owner, and whether its words have a sound to romanise
 * or respell. The registry says so by giving it an "I speak" label; Morse, which is
 * learnt and never spoken, has none and is offered only as something to learn.
 * @param {Record<string,string>} lang a languages.csv row
 */
export const isSpoken = (lang) => Boolean(lang.speak_label);

/**
 * The part of a corpus text that is said aloud.
 *
 * A row's `text` may carry a label that is for the eye: a trailing parenthesis that
 * tells two rows apart on the card -- `Hello (polite)`, `yen (symbol)`, `Forint
 * (Zeichen)` -- or a bracketed slot that stands for a word the reader supplies,
 * `want to [verb]` -- or, in twenty packs, `quero + infinitivo`, the same slot
 * written with a spaced plus and the label after it. Neither is speech. The speech
 * engine and the pronunciation columns take this rather than the text; the card
 * prints the text. The same rule, character for character, is `spoken()` in
 * scripts/build_ipa.py.
 * @param {string} text
 */
export const sayable = (text) => text
  .replace(/\s*[（(][^()（）]*[)）]\s*$/u, '')
  .replace(/\s*\[[^\]]*\]/g, ' ')
  .replace(/\s\+\s.*$/, '')
  // `alérgico/a`: a Latin gender suffix after an unspaced slash. `1,000`: a
  // thousands separator, which a voice reads as "one, zero zero zero".
  .replace(/(?<=[a-zà-ÿ])\/[a-zà-ÿ]{1,2}\b/g, '')
  .replace(/(?<=\d)[,\u00a0 ](?=\d{3}\b)/g, '')
  .replace(/\s{2,}/g, ' ')
  .trim();

/**
 * The columns a sheet starts with. A language nobody speaks has nothing to
 * pronounce, so its card is the code and the gloss alone -- a romanisation or
 * respelling column would print empty and warn that it had.
 * @param {Record<string,string>} target a languages.csv row
 * @returns {import('./types.js').FieldId[]}
 */
export const defaultFieldSet = (target) => (isSpoken(target)
  ? ['script', 'roman', 'gloss', 'respell', 'numeral'] : ['script', 'gloss', 'numeral']);

/**
 * The `spec.priority` ladder: how far down the corpus, by `importance`, each step
 * keeps.
 *
 * Here rather than in the panel that draws it, for the same reason
 * `DEFAULT_PADDING` is: these are not opinions about words, they are measurements
 * of what fits, and `tests/solve.test.mjs` asserts them. The panel supplies the
 * captions.
 *
 * Each is a cut in the distribution that fills a real card, measured on the
 * default selection at the default spacing:
 *
 *   - `minimum` (10 concepts under 5 headings) fits **one phone face at full
 *     nominal type** in every language. That is the whole point of the top step:
 *     one image, set as a lock screen. One phone face holds about 23 concepts with
 *     every field pushed to its script's floor, 18 at the comfort threshold and
 *     14-16 at nominal size -- and the next cut down the distribution, 0.90, is 35
 *     concepts under 12 headings, which overflows one face by 20% even at the
 *     floor. So this is the only step in the distribution that fits one, and it
 *     fits with room rather than by a hair.
 *   - `essential` (about 90) fills **one sheet** -- two faces of the 7x5in card --
 *     at nominal type in every script measured but Tamil, which takes 0.61: the
 *     greetings, thanks and apology, yes and no, the questions a traveller asks,
 *     the number line from 0 to 9, and the emergency, pharmacy and police lines.
 *     This was the lock-screen set until the owner found ten phrases "way too
 *     restrictive" for a step called essential; that set is `minimum` now. Four
 *     concepts were rescored so the cut is coherent rather than arbitrary: `no`
 *     beside `yes`, `excuse me` beside `thank you`, `how much`, and `she` beside
 *     `he`. 0.85 rather than 0.86 because the last few rows fill the second face:
 *     at 0.86 up to seven of its columns were left loose.
 *   - `core` (about 130) fits one sheet at about 0.8 of nominal in the denser
 *     scripts and two sheets at nominal in the rest.
 *   - `wide` (about 260) fits two sheets, four faces -- the count both hand-built
 *     reference sheets settled on -- at 0.9 of nominal in Latin and Chinese.
 *   - `all` keeps everything, which is eight faces or more. The default: trimming
 *     the corpus is for fitting a card the content will not fit, and the reference
 *     card is not that card.
 *
 * A floor on importance rather than a count, so the step means the same thing on
 * every pair -- importance belongs to the concept, and every language realises the
 * same bank. Plain `importance` and not the cluster-decayed score in
 * `solve/weights.js`, which measures marginal value against a sheet already chosen:
 * that is the right question when filling whitespace and the wrong one here, where
 * the set has to be stable and nested. It is also unsafe on this corpus --
 * `numbers-money.misc` holds the number line, 0 through 10, as one cluster, so a
 * decay would delete counting from the card. Plain importance is monotone in
 * `cluster_rank` in 110 of the 114 clustered pairs, so a cut takes cluster prefixes
 * anyway: it never offers `hello (polite)` without `hello`.
 *
 * **Measured against the alternative rather than assumed.** Once the redundancy
 * table covered `numbers-money` the obvious next move was to make each step a
 * marginal-value budget of the same size, using `solve/weights.js`'s own scorer.
 * Run per target across all 53 it was rejected, for a reason that is a property of
 * the data and not of the implementation: `partial` discounts a currency symbol
 * exactly when its word is present, so a budget drops the symbol and keeps the
 * word on essentially every target -- and a card carrying one without the other is
 * a sign nobody can read. A co-print constraint is not expressible as a
 * keep-factor, which is why it stays enforced in `validate_data.py` against both
 * `applies_to` and these steps. The swap at `core` is also a policy change rather
 * than a fix: it trades `i-need-insulin`, `where-is` and `where-public-toilet` for
 * 36 rows of the number line.
 */
export const PRIORITY_STEPS = { all: 0, wide: 0.74, core: 0.82, essential: 0.85, minimum: 0.95 };

/**
 * Default selection: every section whose audience tags overlap the reader's
 * interests. With no interests given, everything except the `default_on: 0`
 * sections is on.
 *
 * Typed to the section rows alone rather than to a whole corpus, because
 * `referenceSpec` builds a spec without ever loading one.
 * @param {{sections:Record<string,string>[]}} corpus
 * @param {string[]} interests
 */
export function defaultSelection(corpus, interests = []) {
  /** @type {Record<string,boolean>} */ const sections = {};
  for (const section of corpus.sections) {
    if (interests.length) {
      // The quiz is an explicit request, so it decides on its own and a section's
      // `default_on` does not veto it.
      const tags = section.audience_tags.split(';').filter(Boolean);
      sections[section.section_id] = tags.some((t) => t === 'core' || interests.includes(t));
    } else if (section.default_on === '0') {
      // On the shelf but not on the card. The corpus carries more than a pocket
      // sheet can hold, and a section that a traveler needs once (customs, buying
      // a SIM) or only if it applies to them (chronic medication, travelling with
      // children) should not push the everyday content onto extra paper. One click
      // in the content panel, or one answer in the quiz, brings it back.
      sections[section.section_id] = false;
    }
  }
  return { sections, items: /** @type {Record<string,boolean>} */ ({}) };
}
