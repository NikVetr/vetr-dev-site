// The studio: format on the left, faces in the middle, content on the right.
//
// The spec is the single source of truth. Panels report changes as patches and are
// told to sync afterwards, so no control ever has to read a value back out of the
// DOM -- which is how a dragged margin used to get overwritten by a dropdown.

import { THEME_IDS } from '../core/sheet-spec.js';
import { openAppearance, wireSiteMenu } from './site-menu.js';
import {
  prepareSheetOffline, browserSheetContext, ensureFontCss, loadText, loadLanguages, makeSpec,
  pairFromQuery, readerLanguage, setReaderLanguage, showFatal, afterPaint, withBusy, download,
} from './app.js';
import { buildBrowserSheet as buildSheet } from './sheet-client.js';
import { sheetRefresh } from './sheet-refresh.js';
import { loadFontsFor, stacksFor } from '../core/sheet.js';
import { paperSpec } from '../core/pack.js';
import { printed } from '../core/alternation.js';
import { contentBox } from '../core/solve/index.js';
import { elvenInset, isElven } from '../core/elven-frame.js';
import { proposeBalance } from '../core/solve/weights.js';
import { foldCards, splitCards } from '../render/impose.js';
import {
  faceSvgs, exportPdf, exportPng, exportSvg, loadIcons,
  showSavedImages, reportExportError,
} from './export.js';
import { createFormatPanel } from './format-panel.js';
import { createTree, revealItem, sectionConcepts } from './content-tree.js';
import { lockScreenSelection } from './chips.js';
import { renderFaces, highlight } from './preview.js';
import { openItemPopup, closeItemPopup } from './item-popup.js';
import {
  exportSheetCsv, importSheetCsv, loadEdits, saveEdits, clearEdits, loadConfig, saveConfig,
  setItemInclusion, itemIncluded, editOverride,
} from './io.js';
import { openQuiz, applyQuiz } from './quiz.js';
import { attachHandles } from './handles.js';
import { attachPanelResizers, attachPhoneChrome, revealPanel, widenPanel } from './panels.js';
import { createAddTerm } from './add-term.js';
import { readerSections } from './personal-data.js';
import { createWarnings } from './warnings.js';
import { openSectionFormat } from './section-format.js';
import { savedCardsSection } from './saved-cards.js';
import * as store from './platform/store.js';
import {
  applyStatic, languageName, loadCatalogue, loadUiLanguage, number, t, uiLanguage, useUiCatalogue,
} from './i18n.js';
import { createRunGuard } from './run-guard.js';

const BANNER_KEY = 'plg.banner-hidden';
// A full solve is a few hundred milliseconds of synchronous work, so the debounce
// has to be long enough that working down a list of checkboxes coalesces into one
// solve rather than queueing one per click.
const SOLVE_DEBOUNCE_MS = 260;
/** How much of a phone's column the content list opens to when a lock-screen level is
 * chosen: enough to see which sections lit up and how many of their rows came. */
const LOCK_SHARE = 0.36;

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * Narrow enough that the three panels are stacked rather than side by side.
 *
 * The same 700px the layout uses. Read per gesture rather than latched, so rotating
 * a phone gets the behaviour that matches what is actually on screen.
 */
const narrow = () => matchMedia('(max-width: 700px)').matches;

/**
 * The plan as it will be printed, for whichever finish is chosen.
 *
 * Both the canvas preview and all three export paths need this and they must agree:
 * a duplex overlay that showed a different imposition from the PDF would be worse
 * than no overlay at all.
 * @param {import('../core/types.js').LayoutPlan} plan
 * @param {{mode:''|'cut'|'fold', flip:'short-edge'|'long-edge'}} finish
 */
function imposed(plan, finish) {
  if (finish.mode === 'cut') return splitCards(plan, { flip: finish.flip });
  if (finish.mode === 'fold') return foldCards(plan, { flip: finish.flip });
  return plan;
}

async function main() {
  const { languages, coverage } = await loadLanguages();
  const choice = pairFromQuery(new URLSearchParams(location.search), readerLanguage(languages, coverage));
  // The interface language is the one the sheet is glossed into -- the reader's
  // own -- so it is loaded before anything is drawn, static markup included.
  await loadUiLanguage(choice.source, loadText);
  applyStatic();
  const ctx = await browserSheetContext();
  // **The reader's own details and their saved copy are in the settings**, as on the
  // boards and the languages -- the same sections, in the same words -- while the one
  // fact about them that changes the card, how they speak, is in the format panel.
  let reader = await readerSections({ corpus: ctx.corpus, reader: choice.source, loadText, save: download });
  // **The settings borrow the warnings while they are open.** The record is parked in
  // the phone's menu, which a desktop never shows, so on a desktop it is handed to the
  // settings dialog -- the bars it flies into -- and taken back when that closes.
  wireSiteMenu(() => {
    const record = $('warnings-menu');
    openAppearance([record, savedCards(), ...reader()]).addEventListener('close', () => $('header-menu').append(record));
  });
  const presets = JSON.parse(await loadText('data/presets.json'));
  const icons = await loadIcons();
  /** @type {Record<string,any>} */ const themes = {};
  for (const id of THEME_IDS) themes[id] = await ctx.theme(id);

  const saved = loadConfig(choice.target, choice.source);
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || (narrow() && matchMedia('(pointer: coarse)').matches);
  /** @param {string} source @param {ReturnType<typeof loadConfig>} saved */
  function cardSpec(source, saved) {
    const pair = { ...choice, source };
    // The device supplies a first format, never a replacement for a reader's choice.
    const savedAspect = saved?.spec.geometry?.pageW != null || saved?.spec.geometry?.pageH != null;
    const initialChoice = mobile && !pair.geometry && !savedAspect
      ? { ...pair, geometry: 'phone-19-5x9' } : pair;
    /** @type {import('../core/types.js').SheetSpec} */
    let spec = makeSpec(ctx, presets, initialChoice);
    // **The card comes back as it was left.** Every change below is saved as it is
    // made (`persist`), and a phone closes an app without asking -- so what the studio
    // opens on is the reader's own card for this pair where there is one, over the
    // defaults, which still fill in anything a card saved by an older build lacks.
    // The paper's facts are the registry's rather than the reader's, so only which paper
    // it was comes back: a printer margin corrected in `paper.csv` reaches a saved card.
    if (saved) {
      const kept = saved.spec.paper?.presetId;
      spec = {
        ...spec, ...saved.spec,
        geometry: { ...spec.geometry, ...saved.spec.geometry },
        // A preset the registry no longer has (renamed, or from an imported card) falls
        // back to the default rather than refusing to open the pair at all.
        paper: paperSpec(ctx.corpus, kept && ctx.corpus.paper[kept] ? kept : spec.paper.presetId),
      };
    }
    return spec;
  }
  let spec = cardSpec(choice.source, saved);
  prepareSheetOffline(ctx, spec, isElven(spec));
  let edits = loadEdits(spec.target, spec.source);
  /** @type {number|null} */ let focused = 0;
  // Grid view is either something the reader asked for or a consequence of there
  // being no faces to show. Only the first should survive a re-solve.
  let gridByChoice = false;
  /** @type {import('../core/types.js').LayoutPlan|null} */ let plan = null;
  /** @type {import('../core/types.js').Block[]} */ let blocks = [];
  /** @type {string[]} */ let svgs = [];
  let manifest = /** @type {any} */ (null);
  /** @type {Awaited<ReturnType<typeof buildSheet>>|null} */ let built = null;
  /** @type {ReturnType<typeof createTree>|null} */ let updateTree = null;
  let treeKey = '';
  /** @type {ReturnType<typeof createAddTerm>|null} */ let addTerm = null;
  /** @type {(()=>void)|null} */ let detachHandles = null;
  let pngDpi = saved?.dpi ?? 600;

  // A native Preferences write can settle after a later edit. Serialize the
  // snapshots and keep each refusal visible until that record is saved.
  let writes = Promise.resolve();
  const refused = new Set();
  /** @param {'edits'|'settings'} part @param {()=>Promise<void>} write */
  function autosave(part, write) {
    writes = writes.then(write).then(() => { refused.delete(part); }, (error) => {
      refused.add(part);
      console.warn('[plg] card save failed', error);
    }).then(() => {
      $('save-warning').hidden = !refused.size;
      $('save-error').textContent = refused.size ? t('studio.unsaved') : '';
    });
  }
  function persistEdits() {
    const { target, source } = spec;
    const snapshot = edits;
    autosave('edits', () => saveEdits(target, source, snapshot));
  }
  $('retry-save').onclick = () => {
    if (refused.has('edits')) persistEdits();
    if (refused.has('settings')) persist();
  };

  const refresh = sheetRefresh(solve, SOLVE_DEBOUNCE_MS, showFatal);
  function schedule() {
    persist();
    refresh.schedule();
  }

  /**
   * Keep the card as it stands. Every spec change goes through `schedule`, which
   * calls this, and the two settings the panel holds itself call it directly. The
   * pair is left out because the address names it, and the voice because it is the
   * reader's, read afresh by `makeSpec` wherever a card is made.
   */
  function persist() {
    const { target, source, speaker, ...kept } = spec;
    const snapshot = { spec: kept, finish: format.finish(), dpi: pngDpi };
    autosave('settings', () => saveConfig(target, source, snapshot));
  }

  /** Keep explicit content choices and legacy CSV inclusion flags in step.
   * @param {{sections?:Record<string,boolean>, items?:Record<string,boolean>, sectionColors?:Record<string,string>}} patch */
  function toggleContent(patch) {
    marked = null;
    if (patch.items) {
      edits = setItemInclusion(edits, patch.items);
      persistEdits();
    }
    spec = {
      ...spec,
      selection: {
        sections: { ...spec.selection.sections, ...(patch.sections ?? {}) },
        items: { ...spec.selection.items, ...(patch.items ?? {}) },
      },
      sectionColors: { ...spec.sectionColors, ...(patch.sectionColors ?? {}) },
    };
    schedule();
  }

  /** A row edited in the list or the card pop-up, merged over what the row held.
   * @param {string} conceptId @param {Parameters<typeof editOverride>[2]} values */
  function saveOverride(conceptId, values) {
    edits = editOverride(edits, conceptId, values);
    persistEdits();
    schedule();
  }

  // Imports and approved balance proposals replace an entire draft. Keep the
  // controls on that draft until the native write and the in-memory commit agree.
  /** @param {import('../core/pack.js').SheetEdits} nextEdits */
  async function replaceEdits(nextEdits) {
    studio.inert = true;
    try {
      await writes;
      await saveEdits(spec.target, spec.source, nextEdits);
      refused.delete('edits');
      $('save-warning').hidden = !refused.size;
      edits = nextEdits;
    } finally {
      studio.inert = false;
    }
  }

  /** @param {ReturnType<typeof importSheetCsv>} result
   * @param {import('../core/types.js').SheetSpec} [base] */
  async function commitImport(result, base = spec) {
    await replaceEdits(result.edits);
    const sections = { ...base.selection.sections };
    const items = { ...base.selection.items, ...result.inclusion };
    for (const [id, on] of Object.entries(result.inclusion)) {
      if (!on) continue;
      const section = ctx.corpus.concepts[id]?.section_id
        ?? result.edits.extras.find((row) => row.conceptId === id)?.sectionId;
      if (!section) continue;
      if (sections[section] === false) {
        // Opening a hidden section imports these rows, not its untouched siblings.
        // Preserve explicit picks, including custom rows made before this import.
        const definition = ctx.corpus.sectionById[section];
        const siblings = [
          ...(ctx.corpus.conceptsByGroup[definition.group] ?? [])
            .filter((row) => row.section_id === section).map((row) => row.concept_id),
          ...result.edits.extras.filter((row) => row.sectionId === section).map((row) => row.conceptId),
        ];
        for (const sibling of siblings) {
          if (!(sibling in result.inclusion) && base.selection.items[sibling] !== true) items[sibling] = false;
        }
      }
      sections[section] = true;
    }
    spec = { ...base, selection: {
      sections, items,
    } };
    schedule();
  }

  // The reader-language loads `retranslate` starts.
  const readerLoads = createRunGuard();
  /** @param {{mode:''|'cut'|'fold', flip:'short-edge'|'long-edge'}} finish */
  const formatConfig = (finish) => ({
    root: $('format'),
    spec,
    presets,
    corpus: ctx.corpus,
    languages,
    themes,
    finish,
    dpi: pngDpi,
    /** @param {Partial<import('../core/types.js').SheetSpec>} patch */
    onChange: async (patch) => {
      marked = null;
      if (patch.source) return retranslate(patch.source);
      spec = { ...spec, ...patch };
      // Off a screen there is no lock screen, so what one set aside comes back.
      if (spec.lockScreen && !spec.geometry.screen) {
        const { lockScreen: { kept }, ...rest } = spec;
        spec = { ...rest, selection: kept.selection, autoFaces: kept.autoFaces };
      }
      schedule();
    },
    /** @param {''|'beginner'|'intermediate'|'advanced'} level */
    onLockScreen: (level) => {
      marked = null;
      spec = lockScreen(level);
      // **The list opens beside the panel the choice was made in**, so the reader can
      // press the other levels and watch which sections light up and how many of
      // their rows came, then go on to change any of them there.
      if (level) {
        widenPanel($('tree'), LOCK_SHARE);
        const first = ctx.corpus.sections.find((section) => spec.selection.sections[section.section_id]);
        $('section-picker').querySelector(`[data-section="${first?.section_id}"]`)
          ?.scrollIntoView({ block: 'center' });
      }
      schedule();
    },
    onFinishChange: () => { persist(); renderCanvas(); },
    /** @param {number} dpi */
    onDpiChange: (dpi) => { pngDpi = dpi; persist(); },
  });
  let format = createFormatPanel(formatConfig(saved?.finish ?? { mode: '', flip: 'short-edge' }));

  // Keep the selector usable for cancellation or another choice. Everything
  // else still belongs to the old card until the new solve is ready.
  let switching = false;
  /** @type {HTMLElement[]} */ const frozen = [];
  /** @param {string} source */
  async function retranslate(source) {
    const load = readerLoads.start();
    const selector = /** @type {HTMLSelectElement} */ ($('source'));
    $('reader-error').hidden = true;
    if (!switching) {
      switching = true;
      closeItemPopup();
      for (let node = /** @type {HTMLElement} */ (selector); node.parentElement && node !== document.body; node = node.parentElement) {
        for (const peer of node.parentElement.children) {
          if (peer instanceof HTMLElement && peer !== node && !peer.inert) {
            peer.inert = true;
            frozen.push(peer);
          }
        }
      }
    }
    $('status').dataset.busy = '1';
    let installed = false;
    try {
      await writes;
      if (!load.current || refused.size || source === spec.source) return;
      const chosen = await loadCatalogue(source, loadText);
      if (!load.current) return;
      if (chosen.code !== source) throw new Error('Missing catalogue: ' + source);
      const saved = loadConfig(spec.target, source);
      const next = saved ? cardSpec(source, saved)
        : { ...spec, source, accent: ctx.corpus.languages[source].default_accent };
      const nextEdits = loadEdits(next.target, source);
      const [sections, nextManifest, nextBuilt] = await Promise.all([
        readerSections({ corpus: ctx.corpus, reader: source, loadText, save: download }),
        ensureFontCss(ctx, next.target, source, next.typeface, isElven(next)),
        buildSheet(ctx, next, nextEdits),
      ]);
      if (!load.current) return;
      installed = true;
      $('diff').hidden = true;
      $('saved-images').hidden = true;
      spec = next;
      edits = nextEdits;
      reader = sections;
      pngDpi = saved?.dpi ?? pngDpi;
      setReaderLanguage(source);
      useUiCatalogue(chosen);
      applyStatic();
      format = createFormatPanel(formatConfig(saved?.finish ?? format.finish()));
      updateTree = null;
      addTerm = null;
      const url = new URL(location.href);
      url.searchParams.set('source', source);
      history.replaceState(history.state, '', url);
      quizLink();
      display(nextManifest, nextBuilt);
      if (!saved) persist();
      prepareSheetOffline(ctx, spec, isElven(spec));
    } catch (error) {
      if (!load.current) return;
      if (installed) return showFatal(error);
      console.warn('[plg] reader change failed', error);
      $('reader-error').hidden = false;
      $('reader-error').textContent = t('studio.readerFailed');
    } finally {
      if (load.current) {
        switching = false;
        for (const peer of frozen.splice(0)) peer.inert = false;
        if (!installed) {
          selector.value = spec.source;
          refresh.schedule();
        }
      }
    }
  }

  /**
   * The screen set up as a lock screen for a level of the language, or -- given no
   * level -- put back as it was before. One face, because a phone has one lock screen,
   * and the level's essentials as the selection (`lockScreenSelection`), out of the
   * rows the content list itself offers. What it replaces is kept on the spec, and a
   * second level keeps the first one's, so Off is always the reader's own card.
   * @param {''|'beginner'|'intermediate'|'advanced'} level
   * @returns {import('../core/types.js').SheetSpec}
   */
  function lockScreen(level) {
    const { lockScreen: held, ...rest } = spec;
    const kept = held?.kept ?? { selection: spec.selection, autoFaces: spec.autoFaces, faces: spec.geometry.faces };
    if (!level) {
      return {
        ...rest, selection: kept.selection, autoFaces: kept.autoFaces,
        geometry: { ...spec.geometry, faces: kept.faces },
      };
    }
    if (!built || !plan) throw new Error('a lock screen is chosen from a solved card, and there is none yet');
    const rows = { corpus: ctx.corpus, spec, targetRows: built.targetRows, sourceRows: built.sourceRows, edits };
    const sections = ctx.corpus.sections.map((section) => ({
      sectionId: section.section_id, title: section.title_en, icon: null, items: sectionConcepts(rows, section),
    }));
    const box = contentBox(spec.geometry, spec.paper, plan.bands, elvenInset(spec));
    return {
      ...rest,
      lockScreen: { level, kept },
      autoFaces: false,
      geometry: { ...spec.geometry, faces: 1 },
      selection: lockScreenSelection({ corpus: ctx.corpus, level, sections, area: box.width * box.height }),
    };
  }

  /**
   * The card as a saved card would keep it: the spec fields that differ from a fresh
   * card of this pair -- the paper as its preset's id, which is all the studio reads
   * back of it -- with the finish, the resolution, the pair's own edits, and what the
   * list says about it, counted off the solve in front of the reader.
   */
  const cardSnapshot = () => {
    if (!plan) throw new Error('a card is saved from a solved sheet, and there is none yet');
    const fresh = /** @type {Record<string, unknown>} */ (makeSpec(ctx, presets, { target: spec.target, source: spec.source }));
    const { target, source, speaker, ...kept } = spec;
    const differs = Object.fromEntries(Object.entries(kept)
      .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(fresh[key])));
    if (differs.paper) differs.paper = { presetId: spec.paper.presetId };
    const sections = new Set(blocks.filter((b) => b.rows?.length).map((b) => b.sectionId));
    return {
      target, source, spec: differs, finish: format.finish(), dpi: pngDpi,
      ...(edits.extras.length || Object.keys(edits.overrides).length ? { edits } : {}),
      summary: {
        sections: sections.size, items: shownItems(), faces: plan.faces.length,
        width: spec.geometry.pageW, height: spec.geometry.pageH,
      },
    };
  };
  /** @param {string} code */
  const nameOf = (code) => languageName(code, ctx.corpus.languages[code]?.exonym_en ?? code);
  const savedCards = () => savedCardsSection({
    snapshot: cardSnapshot,
    name: t('cards.defaultName', {
      language: nameOf(spec.target),
      date: new Intl.DateTimeFormat(uiLanguage(), { dateStyle: 'medium' }).format(Date.now()),
    }),
    pairName: (target, source) => t('studio.pair', { target: nameOf(target), source: nameOf(source) }),
    known: (code) => Boolean(ctx.corpus.languages[code]),
    save: download,
  });

  // --- banner and quiz ----------------------------------------------------

  const studio = /** @type {HTMLElement} */ (document.querySelector('.studio'));
  attachPanelResizers(studio);
  // The header's overflow menu and the panels' collapse bars, at the stacked width
  // only. See `ui/panels.js` for why both are built rather than written in the
  // markup: the markup is the desktop's, and this is taken down again above 700px.
  attachPhoneChrome(studio, () => [savedCards(), ...reader()]);

  // **The banner does not hide any more, and the stored flag is cleared.** It lives
  // in the header rather than in a bar of its own, so it is one line among the
  // controls and costs nothing to keep -- which removed the reason to hide it from a
  // reader, and then left the reason to hide it from *itself*: answering the quiz set
  // a flag that never cleared, so a reader who answered it once could not reach it
  // again. Re-running it is an obvious thing to want, the questionnaire being the one
  // control that sets several others at once. The key is removed rather than merely
  // ignored, so anyone already carrying it gets the banner back instead of holding a
  // value nothing reads. With storage blocked there is nothing kept to clear.
  store.remove(BANNER_KEY).catch(() => {});
  $('quiz-open').addEventListener('click', async () => {
    const answers = await openQuiz({
      spec, corpus: ctx.corpus,
      previewCsv: (text) => importSheetCsv(text, ctx.corpus, edits),
      applyCsv: async (text, answers) => {
        const result = importSheetCsv(text, ctx.corpus, edits);
        if (result.problems.length) throw new Error(result.problems.join('\n'));
        await commitImport(result, applyQuiz(spec, ctx.corpus, answers));
      },
    });
    if (!answers) return;
    spec = applyQuiz(spec, ctx.corpus, answers);
    schedule();
  });

  // The quiz is a page of its own for the same pair, which until the reader chooses
  // otherwise asks about the rows this card carries.
  const quizLink = () => {
    /** @type {HTMLAnchorElement} */ ($('drill-open')).href = `drill.html?target=${
      encodeURIComponent(spec.target)}&source=${encodeURIComponent(spec.source)}`;
  };
  quizLink();

  // --- solving ------------------------------------------------------------

  /** @param {()=>boolean} current */
  async function solve(current) {
    $('status').dataset.busy = '1';
    // Yield so the busy state paints before the solver takes the main thread.
    await afterPaint();

    if (!current() || switching) return;
    const active = spec;
    const [nextManifest, nextBuilt] = await Promise.all([
      ensureFontCss(ctx, spec.target, spec.source, spec.typeface, isElven(spec)),
      buildSheet(ctx, spec, edits),
    ]);
    if (!current() || switching || active !== spec) return;
    display(nextManifest, nextBuilt);
  }

  /** @param {Awaited<ReturnType<typeof ensureFontCss>>} nextManifest
   * @param {Awaited<ReturnType<typeof buildSheet>>} nextBuilt */
  function display(nextManifest, nextBuilt) {
    manifest = nextManifest;
    built = nextBuilt;
    const { theme, targetRows, sourceRows } = built;
    blocks = built.blocks;
    plan = built.plan;
    const stacks = stacksFor(ctx.corpus, spec.target, spec.source, spec.typeface, isElven(spec));
    svgs = plan.faces.length ? faceSvgs({ plan, manifest, icons, stacks, name: 'x' }) : [];
    if (!svgs.length) focused = null;
    else if (focused === null && !gridByChoice) focused = 0;
    else if (focused !== null && focused >= svgs.length) focused = 0;

    // In the reader's own language, not in English. This said "Chinese to German"
    // in a German interface, which is the one place on the page that names both
    // languages and so the most conspicuous place to get it wrong.
    $('pair').textContent = t('studio.pair', {
      target: languageName(spec.target, ctx.corpus.languages[spec.target].exonym_en),
      source: languageName(spec.source, ctx.corpus.languages[spec.source].exonym_en),
    });
    $('status').dataset.busy = '0';
    $('status').textContent = plan.faces.length
      ? t('studio.status', { faces: plan.faces.length, scale: number(plan.scale, 2) })
      : t('studio.nothingToLayOut');
    showWarnings(plan.warnings);
    reset.textContent = t('studio.discardEdits');
    reset.hidden = !edits.extras.length && !Object.keys(edits.overrides).length;

    // One hit area per printed item, after merging and fitting. Headings and
    // explanatory notes have section hit areas without a concept ID.
    const rows = plan.faces.reduce((n, face) => n + face.hits.filter(hit => hit.conceptId).length, 0);
    $('printed-rows').textContent = rows ? t('studio.printedRows', { rows }) : '';
    /** @type {HTMLButtonElement} */ ($('reset-formats')).disabled = !Object.keys(spec.sectionFormats ?? {}).length;

    // Rebuilt only when its shape changes -- a term added or removed, or a column
    // switched on. Otherwise only checkboxes and counts change, so scroll position
    // and expanded sections survive a re-solve.
    //
    // `fieldSet` is part of the shape because a tree row carries one cell per shown
    // column and the row editor one input per cell, both built at construction: with
    // only the extras in the key, switching IPA on left the tree with no IPA cell and
    // the editor with no IPA field, and neither ever caught up.
    const nextTreeKey = [spec.fieldSet.join(','), ...edits.extras.map((e) => e.conceptId)]
      .join('|');
    if (!updateTree || nextTreeKey !== treeKey) {
      treeKey = nextTreeKey;
      updateTree = createTree({
        root: $('tree'),
        pickerRoot: $('section-picker'),
        corpus: ctx.corpus,
        sectionTitles: built.sectionTitles,
        targetRows,
        sourceRows,
        spec,
        theme,
        icons,
        edits,
        // An edit lands in `edits.overrides`, the layer the CSV import writes, so it
        // persists across a reload and leaves with an export.
        onEdit: saveOverride,
        onToggle: toggleContent,
        // Only the keys the section sets apart are kept, and a section that sets none
        // is dropped, so "has its own format" is simply "is in the table".
        onFormat: (sectionId, title) => openSectionFormat({
          title,
          spec,
          format: spec.sectionFormats?.[sectionId] ?? {},
          onChange: (format) => {
            marked = null;
            const { [sectionId]: _, ...rest } = spec.sectionFormats ?? {};
            spec = { ...spec, sectionFormats: Object.keys(format).length ? { ...rest, [sectionId]: format } : rest };
            schedule();
          },
        }),
        onReorder: (sectionId, ids) => {
          marked = null;
          spec = { ...spec, itemOrder: { ...spec.itemOrder, [sectionId]: ids } };
          schedule();
        },
        onHover: (id) => highlight($('face-area'), id),
        // The mirror of the canvas's own `onPick`, which brings a row in the tree
        // into view: a click in the tree brings the row on the *card* into view.
        // Only the focused face carries a hit layer, so a row on another face needs
        // that face focused first -- which the plan can answer and the DOM cannot.
        onPick: (id) => {
          const at = plan?.faces.findIndex(
            (face) => face.hits.some((hit) => hit.conceptId === id),
          ) ?? -1;
          if (at >= 0 && at !== focused) {
            focused = at;
            renderCanvas();
          }
          highlight($('face-area'), id);
        },
      });
    }
    $('counts').textContent = t('studio.counts', updateTree(spec, blocks, marked, edits));
    // Custom items are written into the same edits an import produces, so a term
    // typed here and a term imported from a CSV behave identically.
    if (!addTerm) {
      addTerm = createAddTerm({
        root: $('add-term'),
        corpus: ctx.corpus,
        sectionTitles: built.sectionTitles,
        spec: () => spec,
        edits: () => edits,
        onAdd: (entry) => {
          edits = { ...edits, extras: [...edits.extras, entry] };
          persistEdits();
          // A new item is worth nothing if its section is switched off.
          spec = {
            ...spec,
            selection: {
              sections: { ...spec.selection.sections, [entry.sectionId]: true },
              items: { ...spec.selection.items, [entry.conceptId]: true },
            },
          };
          schedule();
        },
      });
    }
    addTerm.sync();
    // The pair's own cells go with it, so the column toggles can draw the words
    // they control rather than a shape standing in for them.
    format.sync(spec, plan.geometry.faces, {
      targetRows: built.targetRows,
      sourceRows: built.sourceRows,
      respell: built.respell,
    });
    renderCanvas();
  }

  const showWarnings = createWarnings({
    menu: $('warnings-menu'),
    list: $('warnings'),
    count: $('warnings-count'),
    buttons: [$('site-menu'), $('header-more')],
    onFix: (fix) => {
      spec = { ...spec, ...fix.patch };
      schedule();
    },
  });

  /**
   * How many items the card carries. Concepts, not rows: two that came out as the same
   * target text share one row, and both are on the card. Counting rows made the number
   * drop when a pack got *better* at collapsing a distinction its language does not make.
   */
  function shownItems() {
    return blocks.reduce((n, b) => n + (b.conceptId ? 1 : 0) + (b.rows ?? []).reduce(
      (k, r) => k + 1 + (r.mergedFrom?.length ?? 0), 0,
    ), 0);
  }

  // --- canvas -------------------------------------------------------------

  function renderCanvas() {
    if (!plan) return;
    // The popup is anchored to a hit box this is about to replace, so it can no
    // longer be pointing at anything true.
    closeItemPopup();
    detachHandles?.();
    detachHandles = null;

    // With a cut or a fold selected, the canvas shows the imposed sheet rather than a
    // single face: what matters then is what goes on the paper.
    //
    // **Only a cut gets the duplex overlay, and that is not an omission.** The
    // overlay lays each face over the next one, which is exactly right for a cut,
    // where consecutive faces are one card's front and its back. A fold's
    // consecutive faces are the two *sides of one sheet*, and under a short-edge
    // flip the front's left half backs the back's *right* half -- so overlaying them
    // as they come would pair page 4 with page 2 and quietly claim that is what the
    // printer will do. Showing what will be printed, and saying why it is out of
    // order, is the honest answer; checking a fold is a matter of folding one.
    const finish = format.finish();
    if (finish.mode && plan.faces.length) {
      const cards = imposed(plan, finish);
      const sides = faceSvgs({ plan: cards, manifest, icons, stacks: [], name: 'x' });
      renderFaces({
        root: $('face-area'),
        plan: cards,
        svgs: sides,
        focused: null,
        ...(finish.mode === 'cut' ? { duplex: sides } : {}),
        onFocus: () => {},
        onPick: () => {},
        onHover: () => {},
      });
      // Say what the canvas has become. Without this the pages silently reorder,
      // which for a fold is the correct output and looks like a fault.
      const note = document.createElement('p');
      note.className = 'small muted';
      note.textContent = t(finish.mode === 'fold' ? 'studio.foldOrder' : 'studio.duplexChecking');
      $('face-area').prepend(note);
      return;
    }

    renderFaces({
      root: $('face-area'),
      plan,
      svgs,
      focused,
      onFocus: (i) => { focused = i; renderCanvas(); },
      // From the button that leads the thumbnail strip, where "All faces" now lives.
      onGrid: () => {
        if (!svgs.length) return;
        gridByChoice = true;
        focused = null;
        renderCanvas();
      },
      // **On a phone the content list is a screen and a half away, so the row is
      // edited over the card instead.** The three panels stack at this width with
      // the card first, so scrolling to the list -- which is the right answer on a
      // desktop, where both are in front of you -- threw the reader away from the
      // thing they had just tapped. The popup offers the same four decisions the
      // list does for a row, and keeps "show in list" as a way back for the things
      // it does not do.
      onPick: (id, box) => {
        if (!narrow() || !built) { revealItem($('tree'), id); return; }
        const { theme, targetRows, sourceRows, sectionTitles } = built;
        const concept = ctx.corpus.concepts[id];
        const sectionId = concept?.section_id ?? '';
        const section = ctx.corpus.sectionById[sectionId];
        // Keep generated columns, but edit only this meaning of a shared row.
        const row = blocks.flatMap((b) => b.rows ?? []).flatMap((r) => r.members ?? [r])
          .find((r) => r.conceptId === id);
        const values = row
          ? Object.fromEntries(Object.entries(/** @type {any} */ (row.values))
            .filter(([field]) => spec.fieldSet.includes(/** @type {any} */ (field))
              && field !== 'numeral')
            .map(([field, v]) => [field, String(v ?? '')]))
          : {
            script: printed(targetRows[id]?.text ?? ''),
            gloss: printed(sourceRows[id]?.text ?? ''),
          };
        const role = spec.sectionColors?.[sectionId] ?? section?.color_role ?? '';
        const roles = /** @type {Record<string,string>} */ (theme?.colors?.roles ?? {});
        openItemPopup({
          conceptId: id,
          anchor: box,
          title: values.script || values.gloss || id,
          sectionId,
          sectionTitle: sectionTitles?.[sectionId] || section?.title_en || sectionId,
          itemOn: itemIncluded(spec, edits, id, sectionId),
          sectionOn: spec.selection.sections[sectionId] !== false,
          role,
          colours: Object.entries(roles).map(([r, hex]) => ({
            key: r, hex: String(hex), label: t(`colour.${r}`),
          })),
          values,
          target: spec.target,
          source: spec.source,
          onToggle: toggleContent,
          onEdit: saveOverride,
          onReveal: (conceptId) => {
            // The list may be folded into its bar on a phone, in which case
            // scrolling it to the row would move nothing anyone can see.
            revealPanel($('tree'));
            revealItem($('tree'), conceptId);
          },
        });
      },
      onHover: (id) => highlight($('face-area'), id),
    });

    const focusedFace = $('face-area').querySelector('.face.focused');
    if (!(focusedFace instanceof HTMLElement)) return;
    detachHandles = attachHandles({
      face: focusedFace,
      spec,
      bands: plan.bands,
      onCommit: (geometry) => {
        spec = { ...spec, geometry };
        schedule();
      },
    });
  }

  // --- content ------------------------------------------------------------

  $('all-on').addEventListener('click', () => {
    edits = setItemInclusion(edits, Object.fromEntries(Object.keys(edits.overrides).map((id) => [id, true])));
    persistEdits();
    spec = { ...spec, selection: { sections: {}, items: {} } };
    schedule();
  });
  $('all-off').addEventListener('click', () => {
    /** @type {Record<string,boolean>} */ const off = {};
    for (const s of ctx.corpus.sections) off[s.section_id] = false;
    spec = { ...spec, selection: { sections: off, items: {} } };
    schedule();
  });

  // Every section back on the card's own format, in one press.
  $('reset-formats').addEventListener('click', () => {
    marked = null;
    spec = { ...spec, sectionFormats: {} };
    schedule();
  });

  $('balance').addEventListener('click', () => balance().catch(showFatal));
  async function balance() {
    await refresh.flush();
    await loadFontsFor(ctx, spec.target, spec.source, spec.typeface);
    if (isElven(spec)) await loadFontsFor(ctx, spec.target, spec.source, 'serif');
    if (switching || !plan || !built) return;
    if (!plan.faces.length) {
      showDiff({
        adds: [],
        removes: [],
        slack: 0,
        note: t('studio.balanceWarnings'),
      });
      return;
    }
    const box = contentBox(spec.geometry, spec.paper, plan.bands, elvenInset(spec));
    showDiff(proposeBalance({
      allowRemovals: true, edits,
      corpus: ctx.corpus,
      spec,
      theme: built.theme,
      measurer: ctx.measurer,
      registry: ctx.registry,
      targetRows: built.targetRows,
      sourceRows: built.sourceRows,
      respell: built.respell,
      blocks,
      plan,
      colWidth: box.colWidth,
      colHeight: box.height,
    }));
  }

  /**
   * What the last balance changed, until the reader touches anything else.
   *
   * Balancing can move a dozen rows at once and the only feedback was the total
   * changing, so the answer to "what did that do" was to compare two numbers.
   * Cleared on the next interaction, which is what makes it a diff rather than a
   * permanent decoration.
   * @type {Record<string,boolean>|null}
   */
  let marked = null;

  /** @param {ReturnType<typeof proposeBalance>} diff */
  function showDiff(diff) {
    const reviewedSpec = spec;
    const reviewedEdits = edits;
    const reviewedPlan = plan;
    const panel = $('diff');
    panel.hidden = false;
    const note = document.createElement('p');
    note.style.margin = '0';
    note.textContent = diff.note;

    const list = document.createElement('ul');
    /** @type {HTMLInputElement[]} */ const boxes = [];
    const changes = [
      ...diff.removes.map((entry) => ({ ...entry, on: false })),
      ...diff.adds.map((entry) => ({ ...entry, on: true })),
    ];
    for (const change of changes) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = change.on || diff.adds.length > 0;
      box.dataset.concept = change.conceptId;
      box.dataset.include = String(change.on);
      box.setAttribute('aria-label', change.on
        ? t('studio.balanceAdd', { label: change.label })
        : t('studio.balanceRemove', { label: change.label }));
      boxes.push(box);
      const label = document.createElement('label');
      const text = document.createElement('span');
      text.textContent = `${change.on ? '+' : '−'} ${change.label}`;
      const why = document.createElement('span');
      why.className = 'why';
      why.textContent = change.reason;
      label.append(box, text, why);
      const li = document.createElement('li');
      li.append(label);
      list.append(li);
    }

    const actions = document.createElement('div');
    actions.className = 'row';
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'ghost';
    dismiss.textContent = changes.length ? t('studio.rejectAll') : t('studio.close');
    dismiss.addEventListener('click', () => { panel.hidden = true; });
    actions.append(dismiss);
    if (changes.length) {
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.className = 'primary';
      apply.textContent = t('studio.applyTicked');
      const syncApply = () => { apply.disabled = !boxes.some((box) => box.checked); };
      for (const box of boxes) box.addEventListener('change', syncApply);
      syncApply();
      apply.addEventListener('click', async () => {
        if (spec !== reviewedSpec || edits !== reviewedEdits || !reviewedPlan) {
          note.textContent = t('studio.balanceChanged');
          return;
        }
        const taken = new Set(boxes
          .filter((box) => box.checked && box.dataset.concept)
          .map((box) => /** @type {string} */ (box.dataset.concept)));
        /** @type {Record<string,boolean>} */ const items = {};
        /** @type {Record<string,boolean>} */ const sections = {};
        for (const add of diff.adds) {
          if (!taken.has(add.conceptId)) continue;
          items[add.conceptId] = true;
          sections[add.sectionId] = true;
        }
        for (const remove of diff.removes) {
          if (taken.has(remove.conceptId)) items[remove.conceptId] = false;
        }
        // Most proposals come from a section the default card hides, and switching a
        // section on brings all of its items with it -- so accepting one row from
        // "With children" would quietly add twelve. Turn the rest of that section
        // off explicitly, leaving only what was ticked.
        //
        // Except the rows the reader ticked themselves. Those are already `true` in
        // the spec, and blanket-clearing the section took them away again: accept one
        // proposal from a hidden section and every item you had picked out of it
        // vanished, which is the opposite of what accepting an addition means.
        for (const sectionId of Object.keys(sections)) {
          if (spec.selection.sections[sectionId] !== false) continue;
          const section = ctx.corpus.sectionById[sectionId];
          for (const concept of ctx.corpus.conceptsByGroup[section.group] ?? []) {
            if (concept.section_id !== sectionId) continue;
            if (items[concept.concept_id]) continue;
            if (spec.selection.items[concept.concept_id]) continue;
            items[concept.concept_id] = false;
          }
          for (const extra of edits.extras) {
            if (extra.sectionId !== sectionId || items[extra.conceptId]
              || spec.selection.items[extra.conceptId]) continue;
            items[extra.conceptId] = false;
          }
        }
        // What balancing did, so the reader can see it rather than infer it from a
        // count. `items` holds both halves already: `true` is a row it added and
        // `false` is one it turned off to stop a whole section arriving with it --
        // which is the surprising half and the one worth colouring.
        const next = {
          ...spec,
          selection: {
            sections: { ...spec.selection.sections, ...sections },
            items: { ...spec.selection.items, ...items },
          },
        };
        const nextEdits = setItemInclusion(edits, items);
        apply.disabled = true;
        try {
          // Approval can select a replacement without its matching removal. Solve
          // that exact subset at the current size before committing any changes.
          const checked = await buildSheet(ctx, {
            ...next, autoFaces: false, scale: reviewedPlan.scale,
            geometry: reviewedPlan.geometry,
          }, nextEdits);
          if (!checked.plan.faces.length
            || checked.plan.warnings.some((warning) => warning.severity === 'error')) {
            note.textContent = t('studio.balanceDoesNotFit');
            return;
          }
          if (spec !== reviewedSpec || edits !== reviewedEdits) {
            note.textContent = t('studio.balanceChanged');
            return;
          }
          if (switching) return;
          await replaceEdits(nextEdits);
          marked = items;
          spec = next;
        } catch (err) {
          note.textContent = t('studio.balanceFailed', { reason: err instanceof Error ? err.message : String(err) });
          console.warn('[plg] balance failed', err);
          return;
        } finally {
          syncApply();
        }
        panel.hidden = true;
        schedule();
      });
      actions.prepend(apply);
    }
    panel.replaceChildren(note, ...(changes.length ? [list] : []), actions);
  }

  // --- export -------------------------------------------------------------

  const name = () => `${ctx.corpus.languages[spec.target].exonym_en
    .toLowerCase().replace(/\W+/g, '-').replace(/^-|-$/g, '')}-pocket-guide`;

  // Hold the pair while an export waits for the latest solve. A second
  // simultaneous download may still be using the same selector.
  let exporting = 0;
  /** @param {()=>Promise<void>} run */
  async function exportCard(run) {
    if (switching) return;
    const selector = /** @type {HTMLSelectElement} */ ($('source'));
    exporting++;
    selector.disabled = true;
    try {
      await run();
    } catch (error) {
      failed(error);
    } finally {
      selector.disabled = --exporting > 0;
    }
  }

  /** Exporting cards is the same plan, cut or folded and paired for duplexing. */
  const exportInput = async () => {
    await refresh.flush();
    if (!plan) throw new Error('nothing solved yet');
    const finish = format.finish();
    return {
      plan: imposed(plan, finish),
      manifest,
      icons,
      name: finish.mode ? `${name()}-${finish.mode === 'fold' ? 'fold' : 'cards'}` : name(),
      stacks: stacksFor(ctx.corpus, spec.target, spec.source, spec.typeface, isElven(spec)),
      present: (/** @type {any[]} */ files, /** @type {string} */ pages) => {
        showSavedImages($('saved-images'), files, pages);
        // They land in the content panel, which on a phone the reader may have
        // folded away -- and then the export would look like it had done nothing.
        revealPanel($('saved-images'));
      },
    };
  };

  /** Nothing-to-export is a sentence; anything else is still fatal. */
  const failed = (/** @type {unknown} */ err) => reportExportError(err, $('status'), showFatal);

  $('pdf').addEventListener('click', () => exportCard(() => withBusy($('pdf'), t('common.buildingPdf'), async () => exportPdf(
    await exportInput(),
    {
      title: t('quick.heading', {
        language: languageName(spec.target, ctx.corpus.languages[spec.target].exonym_en),
      }),
      language: spec.source,
    },
  ))));
  $('png').addEventListener('click', () => exportCard(() => withBusy($('png'), t('common.rendering'),
    async (onProgress) => exportPng({ ...await exportInput(), onProgress }, pngDpi))));
  $('svg').addEventListener('click', () => exportCard(() => withBusy($('svg'), t('common.buildingSvg'),
    async () => exportSvg(await exportInput()))));

  $('csv-out').addEventListener('click', () => exportCard(async () => {
    await refresh.flush();
    exportSheetCsv({ corpus: ctx.corpus, blocks, spec, edits, name: name() });
  }));
  $('csv-in').addEventListener('click', () => /** @type {HTMLInputElement} */ ($('csv-file')).click());
  $('csv-file').addEventListener('change', async (event) => {
    const file = /** @type {HTMLInputElement} */ (event.target).files?.[0];
    if (!file || switching) return;
    studio.inert = true;
    try {
      const text = await file.text();
      const result = importSheetCsv(text, ctx.corpus, edits);
      await commitImport(result);
      const skipped = result.problems.length
        ? t('studio.importSkipped', { problems: result.problems.slice(0, 8).join('\n') })
        : '';
      alert(t('studio.imported', { updated: result.updated, added: result.added, skipped }));
      schedule();
    } catch (err) {
      alert(t('studio.importFailed', {
        reason: err instanceof Error ? err.message : String(err),
      }));
    } finally {
      studio.inert = false;
      /** @type {HTMLInputElement} */ ($('csv-file')).value = '';
    }
  });

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'ghost small';
  reset.hidden = true;
  reset.addEventListener('click', () => {
    const { target, source } = spec;
    autosave('edits', () => clearEdits(target, source));
    edits = { extras: [], overrides: {} };
    schedule();
  });
  $('csv-in').after(reset);

  await refresh.flush();
}

main().catch(showFatal);
