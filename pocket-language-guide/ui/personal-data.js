// The storage half of the portable copy, in one place because three pages offer it.
//
// `core/personal.js` decides what a package is and whether one is acceptable;
// `ui/speaker-settings.js` draws the three buttons. This is the part in between —
// which keys are read, which are written, and what happens after — and it is its own
// module so that the gallery does not pull the board store and the sheet editor in
// just to know the reader's language.
//
// Every page passes `onChanged`, because what "reload" means differs: the board has
// the new phrases in front of the reader and repaints, while a sheet page has a
// solved layout built from the old edits and has to start again.

import { read as readPersonal, replaceAll, forgetAll } from './board-store.js';
import { allEdits, restoreEdits, forgetEdits, forgetConfigs } from './io.js';
import { personalSection, readProfile, writeProfile } from './speaker-settings.js';
import { aboutSection, askCountry, dietOptions, readAbout, writeAbout } from './about.js';
import { readUsage, writeUsage, forgetUsage } from './usage.js';
import { forgetDrill, readRecord, writeRecord } from './drill-store.js';
import { forgetCards, readCards, writeCards } from './saved-cards.js';
import { buildPackage, readPackage } from '../core/personal.js';
import { loadCountries } from '../core/pack.js';
import * as store from './platform/store.js';
import { settleWrites } from '../core/settle.js';

/**
 * The reader's own sections of a sheet page's settings: their details and their saved
 * copy, the two the boards and the languages carry as well, so all three ask the same
 * things in the same place. A card prints none of the details, so nothing is redrawn
 * when they change; a loaded or deleted copy changes the card's edits underneath a
 * solved layout, so the page starts again rather than re-deriving it by hand.
 * @param {object} config
 * @param {{countries: Set<string>}} config.corpus
 * @param {string} config.reader  the language the details are asked in
 * @param {(rel:string) => Promise<string>} config.loadText
 * @param {(blob:Blob, name:string) => void} config.save
 * @returns {Promise<() => HTMLElement[]>}  the sections, built afresh each time
 */
export async function readerSections({ corpus, reader, loadText, save }) {
  const diet = await dietOptions(loadText, reader);
  const nothing = () => {};
  // The countries' names are read when the question is asked, as the board reads them.
  const askFrom = corpus.countries.has(reader)
    ? () => { loadCountries(loadText, reader).then((names) => askCountry(names, reader, nothing)); }
    : undefined;
  return () => [
    aboutSection(nothing, diet, undefined, askFrom),
    personalSection(personalWiring({ save, onChanged: () => location.reload() })),
  ];
}

/**
 * The five things `personalSection` needs, wired to this app's own storage.
 *
 * @param {object} config
 * @param {() => void} config.onChanged   after an import or a delete has landed
 * @param {(blob:Blob, name:string) => void} config.save
 * @param {Record<string, Set<string>>} [config.boards]  screens an import may name;
 *   omitted on a page with no board loaded, which makes it a plain backup restore
 */
export function personalWiring({ onChanged, save, boards }) {
  return {
    save,
    gather: current,
    read: (/** @type {string} */ text) => readPackage(text, boards ? { boards } : {}),
    apply: async (/** @type {import('../core/personal.js').PersonalPackage} */ data) => {
      await store.withRollback(affectedKeys(data), () => put(data));
      onChanged();
    },
    forget: async () => {
      try {
        // The studio's saved card settings go too: "your settings and your saved card
        // edits" is what the confirmation promises, and a band can carry the reader's
        // own text -- a name, a number to call. So do the saved cards, and the quiz's
        // record of them.
        await Promise.all([forgetEdits(), forgetConfigs(), writeProfile({}), writeAbout({}),
          forgetAll(), forgetUsage(), forgetDrill(), forgetCards()]);
      } finally {
        onChanged();
      }
    },
  };
}

/** Everything a package carries, as it stands on this device. */
function current() {
  return buildPackage({
    boards: readPersonal().data,
    speaker: readProfile(),
    edits: allEdits(),
    about: readAbout(),
    usage: readUsage(),
    quiz: readRecord(),
    cards: readCards(),
  });
}

/** @param {import('../core/personal.js').PersonalPackage} pkg */
function affectedKeys(pkg) {
  const keys = [];
  if (pkg.speaker) keys.push('plg.speaker');
  if (pkg.about) keys.push('plg.about');
  if (pkg.boards) keys.push('plg.boards');
  if (pkg.usage) keys.push('plg.usage');
  if (pkg.quiz) keys.push('plg.drill-record');
  if (pkg.cards) keys.push('plg.cards');
  for (const pair of Object.keys(pkg.edits ?? {})) keys.push(`plg.edits.${pair}`);
  return keys;
}

/** @param {import('../core/personal.js').PersonalPackage} pkg */
async function put(pkg) {
  /** @type {Promise<unknown>[]} */ const jobs = [];
  if (pkg.speaker) jobs.push(writeProfile(pkg.speaker));
  if (pkg.about) jobs.push(writeAbout(pkg.about));
  if (pkg.edits) jobs.push(restoreEdits(pkg.edits));
  if (pkg.boards) jobs.push(replaceAll(pkg.boards));
  if (pkg.usage) jobs.push(writeUsage(/** @type {any} */ (pkg.usage)));
  if (pkg.quiz) jobs.push(writeRecord(/** @type {any} */ (pkg.quiz)));
  if (pkg.cards) jobs.push(writeCards(/** @type {any} */ (pkg.cards)));
  await settleWrites(jobs);
}
