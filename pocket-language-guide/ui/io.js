// CSV round-trip for item-level editing.
//
// The export is the whole sheet, one row per item, with every field the renderer
// uses. Hand it to a spreadsheet or paste it into a chat with content/LLM_SPEC.md,
// change what you like, import it back. Rows match on concept_id, so a re-import
// updates in place instead of duplicating; a row with a new id becomes a custom
// item in the section it names.

import { parseTable, serialize, stripFormulaGuard } from '../core/csv.js';
import { download } from './app.js';
import * as store from './platform/store.js';
import { settleWrites } from '../core/settle.js';
import { CUSTOM_TEMPLATES } from '../core/import-validation.js';

const EDIT_KEY = 'plg.edits';
const CONFIG_KEY = 'plg.studio';

export const CSV_HEADER = [
  'concept_id', 'section_id', 'template', 'include',
  'target_text', 'romanization', 'ipa', 'gloss', 'respell',
  'importance', 'notes',
];

/** @typedef {import('../core/pack.js').SheetEdits} SheetEdits */

/** @param {string} target @param {string} source @returns {SheetEdits} */
export function loadEdits(target, source) {
  try {
    const raw = store.get(`${EDIT_KEY}.${target}__${source}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { overrides: parsed.overrides ?? {}, extras: parsed.extras ?? [] };
    }
  } catch {
    // A corrupt entry should not brick the studio; start clean instead.
  }
  return { overrides: {}, extras: [] };
}

/**
 * @param {string} target @param {string} source @param {SheetEdits} edits
 * @returns {Promise<void>} settled when the edits are on disk, or refused
 */
export function saveEdits(target, source, edits) {
  return store.set(`${EDIT_KEY}.${target}__${source}`, JSON.stringify(edits));
}

/**
 * Explicit checkbox choices supersede exclusions kept by older CSV imports.
 * The text layer stays intact; only rows that already have an override need a write.
 * @param {SheetEdits} edits @param {Record<string,boolean>} items
 * @returns {SheetEdits}
 */
export function setItemInclusion(edits, items) {
  const overrides = { ...edits.overrides };
  for (const [id, include] of Object.entries(items)) {
    if (overrides[id]) overrides[id] = { ...overrides[id], include };
  }
  return { ...edits, overrides };
}

/**
 * A row's edited text, laid over what the row already held. The editors show only the
 * columns on view, so a correction in a hidden column stays as it was; `include` is kept
 * too, because switching a row off and correcting its text are separate decisions.
 * @param {SheetEdits} edits @param {string} conceptId
 * @param {SheetEdits['overrides'][string]['values']} values
 * @returns {SheetEdits}
 */
export function editOverride(edits, conceptId, values) {
  const held = edits.overrides[conceptId];
  return {
    ...edits,
    overrides: {
      ...edits.overrides,
      [conceptId]: { values: { ...held?.values, ...values }, include: held?.include ?? true },
    },
  };
}

/** @param {import('../core/types.js').SheetSpec} spec @param {SheetEdits} edits
 * @param {string} id @param {string} section */
export function itemIncluded(spec, edits, id, section) {
  return spec.selection.sections[section] !== false
    && spec.selection.items[id] !== false && edits.overrides[id]?.include !== false;
}

/** @param {string} target @param {string} source @returns {Promise<void>} */
export function clearEdits(target, source) {
  return store.remove(`${EDIT_KEY}.${target}__${source}`);
}

/**
 * The studio's card as the reader left it: every setting, plus the two things the
 * format panel holds outside the spec -- what is done to the paper, and the PNG
 * resolution. `spec` leaves out the pair, which the address names, and the voice,
 * which is the reader's own setting and is read afresh wherever a card is made.
 * @typedef {Object} StudioConfig
 * @property {Partial<import('../core/types.js').SheetSpec>} spec
 * @property {{mode:''|'cut'|'fold', flip:'short-edge'|'long-edge'}} finish
 * @property {number} dpi
 */

/**
 * Keyed by pair, as the edits are, so each card a reader is working on comes back
 * as it was left: the app closing mid-card is the commonest way a phone ends a
 * session, and the settings are most of the work in one.
 * @param {string} target @param {string} source @returns {StudioConfig|null}
 */
export function loadConfig(target, source) {
  const raw = store.get(`${CONFIG_KEY}.${target}__${source}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // The same rule as a corrupt edit: start from the defaults rather than not at all.
    console.warn(`[plg] the saved settings for ${target}__${source} are unreadable; starting fresh`);
    return null;
  }
}

/**
 * @param {string} target @param {string} source @param {StudioConfig} config
 * @returns {Promise<void>} settled when the settings are on disk, or refused
 */
export function saveConfig(target, source, config) {
  return store.set(`${CONFIG_KEY}.${target}__${source}`, JSON.stringify(config));
}

/** A named card replaces both halves of a pair or neither.
 * @param {string} target @param {string} source @param {StudioConfig} config @param {SheetEdits} edits */
export function restoreCard(target, source, config, edits) {
  const pair = `${target}__${source}`;
  return store.withRollback([`${CONFIG_KEY}.${pair}`, `${EDIT_KEY}.${pair}`], () => settleWrites([
    saveConfig(target, source, config), saveEdits(target, source, edits),
  ]));
}

/** Drop every pair's saved settings. @returns {Promise<void>} */
export async function forgetConfigs() {
  await Promise.all(store.keys(`${CONFIG_KEY}.`).map((key) => store.remove(key)));
}

/**
 * @param {Object} input
 * @param {any} input.corpus
 * @param {import('../core/types.js').Block[]} input.blocks
 * @param {import('../core/types.js').SheetSpec} input.spec
 * @param {SheetEdits} input.edits
 * @param {string} input.name
 */
export function exportSheetCsv({ corpus, blocks, spec, edits, name }) {
  const records = sheetCsvRecords({ corpus, blocks, spec, edits });
  download(
    new Blob([serialize(CSV_HEADER, records, { bom: true })], { type: 'text/csv;charset=utf-8' }),
    `${name}-${spec.target}-${spec.source}.csv`,
  );
}

/** The records before delivery, shared by previews and round-trip checks.
 * @param {Omit<Parameters<typeof exportSheetCsv>[0], 'name'>} input */
export function sheetCsvRecords({ corpus, blocks, spec, edits }) {
  /** @type {Map<string, Partial<Record<import('../core/types.js').FieldId, string>>>} */
  const rows = new Map();
  for (const block of blocks) {
    if (block.kind === 'note' && block.conceptId) {
      rows.set(block.conceptId, { ...edits.overrides[block.conceptId]?.values, gloss: block.text });
    }
    for (const row of block.rows ?? []) {
      for (const member of row.members ?? [row]) rows.set(member.conceptId, member.values);
    }
  }

  /** @type {Record<string,string>[]} */ const records = [];
  for (const section of corpus.sections) {
    for (const concept of corpus.conceptsByGroup[section.group] ?? []) {
      if (concept.section_id !== section.section_id) continue;
      const row = rows.get(concept.concept_id);
      const saved = edits.overrides[concept.concept_id];
      // Items the pair cannot render at all are left out; there is nothing to edit.
      if (!row && !saved) continue;
      // **An edited row that is switched off still has its edit.** `rows` comes from
      // the solved blocks, so a row excluded from the sheet has no entry there -- and
      // exporting `{}` for it wrote a line of blanks, which on reimport replaced the
      // saved override with those blanks and lost the edit. The override is the
      // fallback, and where both exist the rendered row already includes it.
      const values = row ?? saved?.values ?? {};
      records.push({
        concept_id: concept.concept_id,
        section_id: concept.section_id,
        template: concept.default_template,
        include: rows.has(concept.concept_id) ? 'yes' : 'no',
        target_text: values.script ?? '',
        romanization: values.roman ?? '',
        ipa: values.ipa ?? '',
        gloss: values.gloss ?? '',
        respell: values.respell ?? '',
        importance: concept.importance,
        notes: concept.notes ?? '',
      });
    }
  }
  for (const extra of edits.extras) {
    // A custom row can be edited and switched off like any other, and both live in
    // `overrides` under its own id -- so exporting `extra.values` and a hardcoded
    // `yes` threw away every change made since it was added.
    const saved = edits.overrides[extra.conceptId];
    const values = { ...extra.values, ...(saved?.values ?? {}) };
    records.push({
      concept_id: extra.conceptId,
      section_id: extra.sectionId,
      template: extra.template,
      include: itemIncluded(spec, edits, extra.conceptId, extra.sectionId) ? 'yes' : 'no',
      target_text: values.script ?? '',
      romanization: values.roman ?? '',
      ipa: values.ipa ?? '',
      gloss: values.gloss ?? '',
      respell: values.respell ?? '',
      importance: String(extra.weight),
      notes: 'custom',
    });
  }

  return records;
}

/**
 * Apply an edited CSV. Unknown concept_ids become custom items, which is how a
 * user or an external model adds vocabulary without touching the corpus.
 * @param {string} text
 * @param {any} corpus
 * @param {SheetEdits} current
 * @returns {{edits:SheetEdits, updated:number, added:number, problems:string[], inclusion:Record<string,boolean>}}
 */
export function importSheetCsv(text, corpus, current) {
  const rows = parseTable(text, 'import');
  const missing = CSV_HEADER.filter((h) => !(h in (rows[0] ?? {})));
  if (!rows.length) throw new Error('the file has no data rows');
  if (missing.length) throw new Error(`missing column(s): ${missing.join(', ')}`);

  /** @type {SheetEdits} */
  const edits = { overrides: { ...current.overrides }, extras: [...current.extras] };
  /** @type {Record<string,boolean>} */ const inclusion = {};
  /** @type {string[]} */ const problems = [];
  let updated = 0;
  let added = 0;

  const clean = (/** @type {string} */ v) => stripFormulaGuard(v ?? '').trim();

  for (const [i, row] of rows.entries()) {
    const id = clean(row.concept_id);
    const line = i + 2;
    if (!id || ['__proto__', 'constructor', 'prototype'].includes(id)) {
      problems.push(`row ${line}: missing or unsafe concept_id`);
      continue;
    }
    const existing = edits.extras.find(extra => extra.conceptId === id);
    const values = {
      ...existing?.values,
      ...edits.overrides[id]?.values,
      script: clean(row.target_text),
      roman: clean(row.romanization),
      ipa: clean(row.ipa),
      gloss: clean(row.gloss),
      respell: clean(row.respell),
    };
    const include = clean(row.include).toLowerCase();
    const on = include === '' || ['yes', 'y', 'true', '1'].includes(include);

    if (corpus.concepts[id]) {
      edits.overrides[id] = { values, include: on };
      inclusion[id] = on;
      updated += 1;
      continue;
    }
    const sectionId = clean(row.section_id);
    if (!corpus.sectionById[sectionId]) {
      problems.push(`row ${line}: unknown section_id "${sectionId}" for new item "${id}"`);
      continue;
    }
    if (!values.script || !values.gloss) {
      problems.push(`row ${line}: new item "${id}" needs both target_text and gloss`);
      continue;
    }
    // A note is prose in the *reader's* language *about* the target, so `core/pack.js`
    // reads its text from the source row -- which a new concept does not have. Left
    // accepted, `template=note` imported cleanly and then threw on the next solve.
    const template = clean(row.template) || 'entry';
    if (template === 'note') {
      problems.push(`row ${line}: new item "${id}" cannot be a note -- a note's text `
        + 'comes from the reader-side row of an existing concept');
      continue;
    }
    if (!CUSTOM_TEMPLATES.includes(template)) {
      problems.push(`row ${line}: unknown template "${template}"`);
      continue;
    }
    const weight = Number(clean(row.importance));
    edits.extras = edits.extras.filter((e) => e.conceptId !== id);
    edits.extras.push({
      conceptId: id,
      sectionId,
      template,
      weight: Number.isFinite(weight) && weight >= 0 && weight <= 1 ? weight : 0.5,
      values,
    });
    // `include` was parsed and then dropped for a new row, so an excluded one came
    // back switched on. `buildBlocks` filters every concept, custom included, on
    // `overrides[id].include`, so that is where the flag goes.
    edits.overrides[id] = { values, include: on };
    inclusion[id] = on;
    added += 1;
  }

  return { edits, updated, added, problems, inclusion };
}

/**
 * Every pair's saved sheet edits, and the way to put them back.
 *
 * Keyed by pair, which is how they are stored: a reader who has corrected a Russian
 * respelling and a Japanese gloss has two separate things, and a portable copy has
 * to carry both without merging them.
 */
export function allEdits() {
  /** @type {Record<string, unknown>} */ const out = {};
  for (const pair of store.keys(`${EDIT_KEY}.`)) {
    const raw = store.get(pair);
    if (!raw) continue;
    try {
      out[pair.slice(EDIT_KEY.length + 1)] = JSON.parse(raw);
    } catch {
      // A corrupt entry is not carried forward. It cannot be used here either.
    }
  }
  return out;
}

/** @param {Record<string, unknown>} edits keyed by pair @returns {Promise<void>} */
export async function restoreEdits(edits) {
  await settleWrites(Object.entries(edits).map(([pair, value]) => (
    store.set(`${EDIT_KEY}.${pair}`, JSON.stringify(value)))));
}

/** Drop every pair's edits. @returns {Promise<number>} how many pairs were cleared */
export async function forgetEdits() {
  const keys = [...store.keys(`${EDIT_KEY}.`)];
  await settleWrites(keys.map((key) => store.remove(key)));
  return keys.length;
}
