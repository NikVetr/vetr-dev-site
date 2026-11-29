// Drawing a conversation board: the owner's grid, and the listener's message.
//
// The whole interaction is two surfaces and one rule about each. The grid is stable
// -- the same buttons in the same places, every time, never reordered by use -- and
// the message fills the screen and dismisses when you tap it anywhere.
//
// This module renders and reports; it holds no state. `ui/conversation.js` owns the
// `BoardState` from `core/conversation.js` and hands a fresh one here after every
// action, which is what makes "a message returns to the grid it was opened from" a
// property of a reducer rather than something to hope the DOM remembers.

import { t } from './i18n.js';
import { openBoardMenu } from './board-menu.js';
import { centreMark, topicMark } from './topic-marks.js';
import { RATES } from './board-display.js';
import { installedApp, openApp } from './platform/shell.js';

/** Below this, stop shrinking and let the text scroll instead. */
const MIN_MESSAGE_PX = 28;
/** And above this, stop growing: past it a short message reads as a poster. */
const MAX_MESSAGE_PX = 150;
/** Below this a grid label is no longer readable at arm's length; shorten it instead. */
const MIN_CELL_PX = 12;
/** And above this a three-word label starts to look like a headline. */
const MAX_CELL_PX = 40;
/** A pointer that travels further than this was a scroll or a drag, not a tap. */
const TAP_SLOP_PX = 10;

/**
 * The owner's grid: one node's buttons, in the order the board author wrote them.
 *
 * Order is the author's and nothing reorders it -- not usage, not recency, not
 * importance, not a solver. Someone who has learned that "stop" is bottom-left must
 * still find it bottom-left when they need it most, and that is worth more than any
 * ranking could be. This is also why the buttons carry `button.id` rather than an
 * array index: a placement survives an edit somewhere else on the board.
 *
 * @param {HTMLElement} root
 * @param {import('../core/conversation.js').BoardNode} node
 * @param {object} config
 * @param {(button:import('../core/conversation.js').BoardButton)=>string} config.label
 * @param {(button:import('../core/conversation.js').BoardButton)=>boolean} config.available
 * @param {(button:import('../core/conversation.js').BoardButton)=>void} config.onPick
 * @param {string} config.lang  the owner's language, which the labels are in
 * @param {string} [config.title]  a heading the buttons complete, owner-language
 * @param {(button:import('../core/conversation.js').BoardButton)=>'set'|'unset'|null} [config.detail]
 *   for a button that says one of the reader's details, whether they have given it
 * @param {(button:import('../core/conversation.js').BoardButton)=>void} [config.onHold]
 * @param {(button:import('../core/conversation.js').BoardButton)=>void} [config.onHoldSay]  a hold on a
 *   sentence's button says it, where the setting asks for that; a filled-in button keeps its hold for clearing
 *   what holding a button whose detail is set does
 * @param {(button:import('../core/conversation.js').BoardButton)=>[number, number]|undefined} [config.mark]
 *   where in its label a search matched, for the found buttons
 * @param {(button:import('../core/conversation.js').BoardButton)=>SubLine[]} [config.sub]
 *   the lines a button carries under its words, where the settings ask for them
 * @param {(button:import('../core/conversation.js').BoardButton)=>{words:string[], bold:boolean, tone?:string}|null} [config.keys]
 *   the words of its label to set in bold, and their colour, where the settings ask for them
 */
export function renderGrid(root, node, { label, available, onPick, lang, title, detail, onHold, onHoldSay, mark, sub, keys }) {
  root.replaceChildren();
  root.lang = lang;
  root.removeAttribute('aria-busy');

  // **A heading the buttons complete, and only the owner ever sees it.** Four rows
  // reading "Please focus on my shoulders / my back / my neck / my feet" spend most
  // of a small screen saying the same five words, and a reader scanning them is
  // reading the part that does not vary. Said once with an ellipsis, the buttons can
  // be the body part alone.
  //
  // This is a *presentation* choice in the owner's language and nothing more. The
  // listener is still shown one complete idiomatic sentence -- the board format
  // forbids assembling a message from parts, and Mandarin would not take the
  // template anyway, since 按摩背部 is idiomatic where 按摩背 is not. So the split
  // lives in the catalogue, where each language decides for itself whether its own
  // prompt divides that way, and never in the corpus.
  if (title) {
    const heading = document.createElement('p');
    heading.className = 'board-grid-title';
    heading.textContent = title;
    heading.lang = lang;
    root.append(heading);
  }

  for (const button of node.buttons) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'board-cell';
    cell.dataset.button = button.id;
    // **Colour says what a button *does*, not what it is about.** It was the five
    // section colours of a printed sheet, which made a handsome grid and a hard one
    // to read: five saturated fills behind white type, and the label -- the thing a
    // reader is actually looking for -- fighting its own background. Neutral cells
    // and dark text give the words the contrast, and the one distinction left worth
    // drawing is the one that changes what happens next: whether this message can be
    // answered, or only shown.
    if (button.kind === 'submenu') cell.classList.add('board-cell-more');
    else if (button.kind === 'beacon') cell.classList.add('board-cell-beacon', `board-cell-beacon-${button.beacon}`);
    else if (button.replySetId) cell.classList.add('board-cell-asks');
    if (button.alert) cell.classList.add('board-cell-alert');
    if (button.own) cell.classList.add('board-cell-own');
    if (button.add) {
      cell.classList.add('board-cell-add');
      cell.setAttribute('aria-label', label(button));
    }
    // The label is its own element so the fitter can size the text without touching
    // the cell, whose height is the grid's to decide.
    const text = document.createElement('span');
    text.className = 'board-cell-label';
    text.textContent = button.add ? '' : label(button);
    // The letters a search matched, marked where they are in the words.
    const at = mark?.(button);
    if (at) {
      const said = label(button);
      const found = document.createElement('mark');
      found.className = 'board-cell-found';
      found.textContent = said.slice(at[0], at[1]);
      text.replaceChildren(said.slice(0, at[0]), found, said.slice(at[1]));
    }
    // The words that carry the sentence, in bold -- and in their colour where the reader
    // asked for one -- so "colder" is found among six requests without reading them.
    const key = !at && keys?.(button);
    if (key) text.replaceChildren(...emphasised(label(button), key));
    if (button.add) {
      const plus = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      plus.setAttribute('viewBox', '0 0 24 24');
      plus.setAttribute('class', 'board-cell-plus');
      plus.setAttribute('aria-hidden', 'true');
      plus.innerHTML = '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>';
      text.append(plus);
    }
    if (sub && !button.add) text.append(...subLines(sub(button)));
    cell.append(text);
    // Reinforced with a mark, because colour alone is not a signal: roughly one man
    // in twelve cannot use it, and a tinted cell in bright sun is a white cell.
    if (button.kind !== 'submenu' && button.replySetId) {
      cell.append(answerMark());
      cell.title = t('board.canAnswer');
    }
    // A topic's mark, drawn as the answer mark is: a silhouette behind the word, for
    // the eye that has stopped reading eleven titles and is looking for a shape.
    if (button.icon) cell.append(topicMark(button.icon, `plg-topic-${button.id}`, lang));
    // **A fill-in button says whether the reader's detail is in it, twice**: a box in
    // the corner, empty or ticked, and an empty one greyed as well, because a tint alone
    // is easy to miss in sun. Holding a filled one clears it -- for the next country, or
    // the next person to borrow the phone.
    const state = detail?.(button);
    let wasHeld = () => false;
    if (state) {
      const word = t(state === 'set' ? 'about.set' : 'about.unset');
      cell.classList.add('board-cell-detail', `board-cell-${state}`);
      const box = document.createElement('span');
      box.className = 'board-cell-box';
      box.setAttribute('aria-hidden', 'true');
      const said = document.createElement('span');
      said.className = 'visually-hidden';
      said.textContent = word;
      cell.append(box, said);
      cell.title = word;
      if (state === 'set' && onHold) wasHeld = holdable(cell, () => onHold(button));
    }
    if (onHoldSay && button.kind === 'message' && detail?.(button) !== 'set') wasHeld = holdable(cell, () => onHoldSay(button));
    // **A button the corpus cannot supply is visibly unavailable, not missing.**
    // Removing it would move every button after it, and a grid that rearranges
    // itself when content is incomplete is the one thing the layout must never do.
    if (!available(button)) {
      cell.disabled = true;
      cell.classList.add('board-cell-off');
      cell.title = t('board.unavailable');
    }
    cell.addEventListener('click', () => { if (!wasHeld()) onPick(button); });
    root.append(cell);
    const silhouette = /** @type {SVGSVGElement|null} */ (cell.querySelector('svg.board-cell-topic'));
    if (silhouette) centreMark(silhouette);
  }
  watchCells(root);
}

/**
 * @typedef {{text:string, lang:string, dir?:string, kind:'words'|'say'|'ipa'|'own'|'answers'}} SubLine
 */

/**
 * The lines a button can carry under its own words -- the other side's words, how to
 * say them, their IPA -- set inside the label, so the fitter sizes them with it and
 * nothing is pushed out of the cell: smaller type, never a clipped line.
 * @param {SubLine[]} lines
 */
function subLines(lines) {
  return lines.map(({ text, lang, dir, kind }) => {
    const line = document.createElement('span');
    line.className = `board-cell-sub board-cell-sub-${kind}`;
    line.lang = lang;
    if (dir) line.dir = dir;
    line.append(...blanked(text));
    return line;
  });
}

/** How long a press has to last to be a hold rather than a tap. */
const HOLD_MS = 600;

/**
 * Hold to act, on a control whose tap already means something else. Returns whether
 * the press that just ended was a hold, so the click that ends it is not a tap too.
 * @param {HTMLElement} cell @param {() => void} act
 */
export function holdable(cell, act) {
  let timer = 0;
  let held = false;
  const fire = () => { if (!held) { held = true; act(); } };
  cell.addEventListener('pointerdown', () => { held = false; timer = window.setTimeout(fire, HOLD_MS); });
  for (const end of ['pointerup', 'pointerleave', 'pointercancel']) {
    cell.addEventListener(end, () => clearTimeout(timer));
  }
  // A long press is a context menu on Android, and a right click is one on a desktop.
  cell.addEventListener('contextmenu', (event) => { event.preventDefault(); fire(); });
  // A key starts a fresh press as a pointer does. A right click has no click of its
  // own to use the flag up, so Enter or Space on the control afterwards was taken
  // for the end of that hold and ignored.
  cell.addEventListener('keydown', () => { held = false; });
  return () => held;
}

/**
 * The width of the widest line this element actually draws.
 *
 * **Not `scrollWidth`.** On a block element whose width is fixed by its container,
 * `scrollWidth` reports the container's width even when a word paints past it — 154
 * against a 153.6px box, for `Emergency` at a size that then wrapped to
 * `Emergenc / y`. The box metric cannot see the overflow it is clamped to, so the
 * width test it backed was never able to fail.
 *
 * A `Range` over the text reports one rectangle per line box, measured from the ink
 * rather than from the box, which is the number the fitter needs: if the widest line
 * is wider than the room, the size is too big and a word is about to be broken.
 * @param {HTMLElement} el
 */
function widestLine(el) {
  const along = vertical(el) ? 'height' : 'width';
  let widest = 0;
  for (const rect of lineRects(el)) if (rect[along] > widest) widest = rect[along];
  return widest;
}

/**
 * Whether the text is set turned -- `writing-mode: vertical-rl` with every glyph
 * on its side -- so that "the length of a line" is a height on screen. Turning used
 * to rotate the whole stage, controls and all; now only the sentence turns, the way
 * a person turns a page to show it across a table, and the controls stay where the
 * owner's thumb already is.
 * @param {HTMLElement} el
 */
const vertical = (el) => getComputedStyle(el).writingMode.startsWith('vertical');

/**
 * The line boxes the text actually occupies, in order.
 *
 * A `Range` over the element's contents rather than the element's own box: the box is
 * as wide as its container and says nothing about where the ink went. Zero-height
 * rects are the collapsed ones a range reports at its edges.
 * @param {HTMLElement} el
 */
function lineRects(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  // The hanging punctuation is not part of any line: it weighs nothing in the
  // centring and it must not register as a line of its own, which a zero-width box
  // holding a whole em of glyph otherwise does.
  // Unless the fitter has set it inline for this size, when it is part of its line
  // and the column alignment has to count it.
  const hang = el.querySelector(':scope > .board-message-punct');
  if (hang && !el.classList.contains('board-punct-inline')) range.setEndBefore(hang);
  // **One box per line, however many pieces it is set in.** A line with markup in it
  // -- the letters a search matched -- comes back as a rect per piece, and measuring
  // the pieces as lines set "afternoon" at a size where only "fternoon" fitted. Pieces
  // whose middles are within half a line of each other are one line.
  const across = vertical(el);
  /** @type {DOMRect[]} */ const lines = [];
  for (const rect of range.getClientRects()) {
    if (!(rect.height > 0)) continue;
    const mid = (/** @type {DOMRect} */ r) => (across ? r.left + r.width / 2 : r.top + r.height / 2);
    const size = across ? rect.width : rect.height;
    const i = lines.findIndex((line) => Math.abs(mid(line) - mid(rect)) < Math.min(size, across ? line.width : line.height) / 2);
    if (i < 0) { lines.push(rect); continue; }
    const line = lines[i];
    const left = Math.min(line.left, rect.left);
    const top = Math.min(line.top, rect.top);
    lines[i] = new DOMRect(left, top, Math.max(line.right, rect.right) - left, Math.max(line.bottom, rect.bottom) - top);
  }
  return lines;
}

/**
 * A sentence with its blank -- `{}`, where a listener's own name goes -- drawn as a space
 * to fill in, since they say it or write it: never printed as braces or as underscores.
 * @param {string} text
 * @returns {(string|HTMLElement)[]}
 */
function blanked(text) {
  return text.split('{}').flatMap((piece, k) => {
    if (!k) return [piece];
    const blank = document.createElement('span');
    blank.className = 'board-blank';
    return [blank, piece];
  });
}

/**
 * Whether the hanging end punctuation lands inside the text's own box.
 *
 * Measured as ink, like the lines: the span's box is zero wide by design, and a
 * full-width `！` is a whole em of glyph outside it. The fitter has to know that,
 * or it sizes the sentence as if the mark were not there and the mark goes off the
 * screen -- which is what happened to `救命！` at 150px on a 390px phone.
 *
 * Geometry rather than arithmetic, and on both sides. The first version required
 * `widest line + 2 * mark <= room`, and that is the wrong line: the mark hangs off
 * the *last* one, while the browser fills every wrapped line to the room -- so the
 * only size that could satisfy it was one where nothing wrapped, and an eight-character
 * question came out at 30px on a single line. Where the mark actually fell is the
 * question, so that is what is measured; the left edge is for a right-to-left text,
 * whose end is on that side.
 * @param {HTMLElement} el
 */
function hangFits(el) {
  const hang = /** @type {HTMLElement|null} */ (el.querySelector(':scope > .board-message-punct'));
  if (!hang) return true;
  const range = document.createRange();
  range.selectNodeContents(hang);
  const ink = range.getBoundingClientRect();
  // Against the surface's padding edge, not the text's own box: `alignColumns`
  // narrows the text to its widest line, and a mark hanging past a full last line
  // is still on the screen -- judged against the narrowed text it was refused, which
  // held a six-character question to one line at 90px when three lines of two
  // characters fitted at 140 with the mark in the margin.
  // The padding box, because the padding is exactly where a hanging mark belongs.
  const surface = /** @type {HTMLElement} */ (el.parentElement);
  const box = surface.getBoundingClientRect();
  // **A full-width mark is partly empty.** `！` and `？` are a whole em in a CJK face,
  // so a box that overhangs the surface can still have its ink on the screen -- and
  // refusing that set `命！` inline as two glyphs, which put 命 a half-glyph left of
  // the 救 above it.
  const wide = /[\u3000-\u303f\uff01-\uff60]$/u.test(hang.textContent ?? '');
  if (vertical(el)) {
    const slack = wide ? ink.height / 2 : 0;
    return ink.bottom <= box.bottom + slack && ink.top >= box.top;
  }
  // **Where the ink is, measured.** A Chinese face keeps a full-width mark's ink in the
  // left half of its em and a Japanese one centres it, so a half-em allowance hung
  // Japanese questions' `？` over the frame and off a phone's edge. And inside the
  // frame the surface draws around itself, by as much as the frame is inside the
  // surface: a mark on that line reads as spilling out of it.
  const s = getComputedStyle(surface);
  const inset = Math.max(0, -Number.parseFloat(s.outlineOffset));
  const frame = 2 * inset + Number.parseFloat(s.outlineWidth);
  const { left, right } = wide ? markInk(hang) : { left: 0, right: ink.width };
  return ink.left + right <= box.right - frame && ink.left + left >= box.left + frame;
}

/** The size a mark's ink is measured at; every other size is a multiple of it. */
const INK_EM = 100;
/** @type {Map<string, {left:number, right:number}>} */ const markInks = new Map();

/**
 * A mark's ink either side of where its glyph starts, in its own face at its own size,
 * as the language it is in draws it.
 *
 * **Drawn and read back, because WebKit's metrics cannot say it.** Its
 * `actualBoundingBoxLeft` and `Right` report the advance box whenever the ink lies
 * inside it, so every full-width `！` measured a whole em of ink and none could hang:
 * on an iPhone `救命！` was set inline at 150px, as `救` over `命！`, left of the
 * centre. So the ink is found in pixels, once per mark, face and language, as a share
 * of the em -- in the document and in the mark's language, which is how both engines
 * choose the face a language draws it in.
 * @param {HTMLElement} hang
 */
function markInk(hang) {
  const style = getComputedStyle(hang);
  const lang = hang.closest('[lang]')?.getAttribute('lang') ?? '';
  const mark = hang.textContent ?? '';
  const face = `${style.fontStyle} ${style.fontWeight} ${INK_EM}px ${style.fontFamily}`;
  const key = `${lang} ${face} ${mark}`;
  let ink = markInks.get(key);
  if (!ink) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 3 * INK_EM;
    canvas.lang = lang;
    canvas.style.cssText = 'position: fixed; visibility: hidden';
    document.body.append(canvas);
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
    g.font = face;
    g.textBaseline = 'middle';
    g.fillText(mark, INK_EM, 1.5 * INK_EM);
    const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
    canvas.remove();
    let lo = canvas.width;
    let hi = -1;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 128) continue;
      const x = ((i - 3) / 4) % canvas.width;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    ink = { left: (lo - INK_EM) / INK_EM, right: (hi + 1 - INK_EM) / INK_EM };
    // Not kept while the face is still arriving: the fit runs again when it lands,
    // and must not reuse the fallback's ink.
    if (document.fonts?.check(face, mark) !== false) markInks.set(key, ink);
  }
  const size = Number.parseFloat(style.fontSize);
  return { left: ink.left * size, right: ink.right * size };
}

/** Scripts whose characters are all one width, so that columns can be aligned. */
const SQUARE = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{P}\p{Zs}]+$/u;

/**
 * The text at the surface's full inline size with no column narrowing: the box the
 * fitter measures against. Upright, that is the block-level default and clearing the
 * style is enough. Turned, the inline size is the surface's *height*, and a vertical
 * flow inside a column flex box does not take it by itself -- it sizes to its own
 * content, so every line "fitted" a box exactly as long as the ink in it, which is
 * how a Tamil sentence grew to 126px and 913px of column off both ends of the screen.
 * @param {HTMLElement} text
 */
function fullSize(text) {
  text.classList.remove('board-text-columns');
  if (!vertical(text)) { text.style.inlineSize = ''; return; }
  const box = /** @type {HTMLElement} */ (text.parentElement);
  const style = getComputedStyle(box);
  text.style.inlineSize = `${box.clientHeight
    - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom)}px`;
}

/**
 * Where every character is the same width, align the characters rather than the lines.
 *
 * **Reported from a phone, and it is a real defect of centred text.** `救命！` set
 * large enough to wrap breaks as `救` / `命！`, because no line may begin with a
 * closing mark. Centre each line and the `救` sits on the screen's midline while the
 * `命` is pushed half a character to the left of it by the `！` on its right — two
 * characters that should be a column, visibly out of line.
 *
 * The fix is the one the owner described: align the lines to each other and centre the
 * *block*, so the characters form a column and the punctuation is what sits off to the
 * side. That needs the block to be as wide as its widest line, which is not a width
 * CSS can name — `fit-content` on a Han string resolves to the full container, since
 * the text can break between any two characters. So the width is measured here.
 *
 * **Only for scripts where it means anything.** Han, kana and Hangul are drawn on a
 * fixed em square, so equal line lengths really are aligned columns. Latin is
 * proportional: aligning the lines there would buy a ragged right edge and no column,
 * which is why the test is on the text rather than on a setting. And nothing happens
 * when the lines are already the same length -- a full grid of characters is balanced
 * however it is aligned.
 *
 * Narrowing the box cannot cause an overflow: every line already fitted the width
 * being set, because that width *is* one of the lines.
 * @param {HTMLElement} text
 */
function alignColumns(text) {
  fullSize(text);
  if (!SQUARE.test(text.textContent ?? '')) return;
  const along = vertical(text) ? 'height' : 'width';
  const widths = lineRects(text).map((rect) => rect[along]);
  if (widths.length < 2 || Math.max(...widths) - Math.min(...widths) < 1) return;
  text.style.inlineSize = `${Math.ceil(Math.max(...widths))}px`;
  text.classList.add('board-text-columns');
}

/**
 * The exact width a line of text has to fit in, in fractional pixels.
 *
 * **`clientWidth` will not do, and neither will a pixel of slack.** `clientWidth`
 * rounds — it says 154 for a box that is really 153.6 — and the old comparison added
 * a pixel on top of that to absorb integer `scrollWidth`. Between them they let a
 * line of 153.9 pass as fitting a box of 153.6, which is exactly the margin
 * `Emergency` was breaking in: measured as fitting, then wrapped by the browser.
 *
 * Both sides of the comparison are fractions now, so no slack is needed on the
 * width and none is given. Height keeps its pixel, because `scrollHeight` is still
 * an integer.
 * @param {HTMLElement} el
 */
function lineRoom(el) {
  const box = getComputedStyle(el);
  if (vertical(el)) {
    return el.getBoundingClientRect().height
      - Number.parseFloat(box.paddingTop) - Number.parseFloat(box.paddingBottom)
      - Number.parseFloat(box.borderTopWidth) - Number.parseFloat(box.borderBottomWidth);
  }
  return el.getBoundingClientRect().width
    - Number.parseFloat(box.paddingLeft) - Number.parseFloat(box.paddingRight)
    - Number.parseFloat(box.borderLeftWidth) - Number.parseFloat(box.borderRightWidth);
}

/**
 * The mark on a cell the other person can answer.
 *
 * **Two overlapping speech bubbles, not a return arrow.** `↩` says "this goes back",
 * which is the opposite of what the cell does; two bubbles say a conversation, which
 * is exactly what it does. Drawn rather than set as a character, because there is no
 * glyph for this that every phone has and a missing one would render as tofu in the
 * corner of a button.
 *
 * Inline, and it is 500 bytes: a board is the one surface that has to work with no
 * preparation, and a sprite or an icon fetch is one more thing to have not arrived.
 */
export function answerMark() {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'board-cell-mark');
  svg.setAttribute('viewBox', '0 0 256 208');
  svg.setAttribute('aria-hidden', 'true');
  // The lower bubble is drawn in front and knocks a gap out of the upper one, so the
  // two read as separate rather than merging into a blob. The gap is wide -- 18 units
  // of a 256-unit drawing -- because at 12% opacity behind a word there is no tonal
  // difference between the two shapes to separate them, only the space.
  const defs = document.createElementNS(SVG, 'defs');
  defs.innerHTML = `<path id="plg-b-up" d="${UPPER}"/><path id="plg-b-lo" d="${LOWER}"/>`
    + '<mask id="plg-b-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="208">'
    + '<rect width="256" height="208" fill="white"/>'
    + '<use href="#plg-b-lo" fill="black" stroke="black" stroke-width="18" stroke-linejoin="round"/>'
    + '</mask>';
  svg.append(defs);
  svg.insertAdjacentHTML('beforeend',
    '<use href="#plg-b-up" fill="currentColor" mask="url(#plg-b-cut)"/>'
    + '<use href="#plg-b-lo" fill="currentColor"/>');
  return svg;
}
const SVG = 'http://www.w3.org/2000/svg';
const UPPER = 'M38 8H127C143.6 8 157 21.4 157 38V86C157 102.6 143.6 116 127 116H60L23 144C20.4 146 18 '
  + '144.1 18.6 140.8L24 110C14 104 8 93 8 80V38C8 21.4 21.4 8 38 8Z';
const LOWER = 'M133 57H219C235 57 248 70 248 86V142C248 157.4 236.1 170 221 171L222 198C222.2 201.7 '
  + '218.1 203.3 215.6 200.6L188 171H133C117 171 104 158 104 142V86C104 70 117 57 133 57Z';

/**
 * Set every label as large as fits its own cell, in both directions.
 *
 * **Grows as well as shrinks, and each cell answers for itself.** The cells are a
 * fixed grid so the arrangement never moves, which means a label cannot be given
 * more room — only more or less type. A short label has no reason to wear the size a
 * long one was forced down to, so "Please stop" is set large and "That's good — keep
 * it there" is set smaller, and both fill their box.
 *
 * Both dimensions, because either can be the binding one: a long word overflows
 * sideways at a size three lines would have fitted vertically. Wrapping stays
 * natural — `overflow-wrap: anywhere` is the last resort for a word with no break in
 * it, and nothing here truncates, ellipsizes or clips. If a label genuinely cannot
 * be read at the floor, the answer is a shorter `labelKey` in the board, not a
 * smaller size.
 *
 * A binary search rather than a walk: the answer is anywhere in a 12–40px range and
 * eight probes settle it to under a pixel, where stepping by 8% took thirty layouts
 * to cross the same distance. Still the browser's own text layout throughout — the
 * print solver measures advance widths for paper and has no business here.
 * @param {HTMLElement} root
 */
function fitCells(root, cellSel = '.board-cell', labelSel = '.board-cell-label') {
  if (root.classList.contains('board-grid-mosaic') && !root.classList.contains('board-grid-results')) {
    fitMosaic(root, labelSel);
    return;
  }
  if (root.classList.contains('board-grid-words') && !root.classList.contains('board-grid-results')) {
    fitWords(root, labelSel);
    return;
  }
  for (const node of root.querySelectorAll(cellSel)) {
    const cell = /** @type {HTMLElement} */ (node);
    const label = /** @type {HTMLElement} */ (cell.querySelector(labelSel));
    if (!label) continue;
    // **Against the cell's content box, not the label's own size.** The label is a
    // block with `height: auto`, so it grows to hold whatever it is given and can
    // never overflow *itself* -- comparing it to its own `scrollHeight` said every
    // size fitted and set the whole grid at the ceiling. What is fixed is the cell,
    // whose height the grid decides; the room inside it is that minus its padding.
    const box = getComputedStyle(cell);
    // Physical padding, not the logical `paddingBlockStart` family: `getComputedStyle`
    // does not resolve those everywhere, and an empty string parses to `NaN`, which
    // makes every comparison below false and pins the whole grid at the floor. The
    // padding here is symmetric, so there is nothing for the logical names to buy.
    const room = {
      h: cell.clientHeight - Number.parseFloat(box.paddingTop)
        - Number.parseFloat(box.paddingBottom),
      w: cell.clientWidth - Number.parseFloat(box.paddingLeft)
        - Number.parseFloat(box.paddingRight),
    };
    if (!(room.h > 0 && room.w > 0)) continue;
    // A pixel of slack, because `scrollWidth` and `scrollHeight` are integers and the
    // room they are compared against is not: a label filling a 153.6px box reports
    // 154 and failed the test at every size, which pinned the grid at the floor.
    // **Measured with normal wrapping, so a size that would split a word counts as
    // too big.** `overflow-wrap: anywhere` lets any size "fit", because a word can
    // always be broken between two letters -- which is how "Comfort" came to be set
    // at the ceiling and drawn as "Comfor / t". Words break between words while a
    // size is being chosen; `anywhere` goes back on afterwards as the last resort
    // for a word that cannot fit even at the floor, because nothing here may clip.
    label.style.overflowWrap = 'normal';
    const fits = (/** @type {number} */ px) => {
      label.style.fontSize = `${px}px`;
      // Height from the box, width from the ink: see `widestLine`. Measuring width
      // with `scrollWidth` here reported the cell's own width whatever the text did,
      // so five of the eight topic labels were set at a size that broke a word.
      // The block axis is across the cell when the grid is turned, and a label that
      // overflows it did so out of the cell's side: the one turned answer of nine
      // that wrapped to five lines drew its last character below its button.
      const blocked = vertical(label)
        ? label.scrollWidth <= room.w + 1 : label.scrollHeight <= room.h + 1;
      return blocked && widestLine(label) <= lineRoom(label);
    };
    let lo = MIN_CELL_PX;
    let hi = MAX_CELL_PX;
    if (!fits(hi)) {
      for (let i = 0; i < 8; i += 1) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid; else hi = mid;
      }
      // `lo` is the last size known to fit; the loop may have left `hi` set.
      label.style.fontSize = `${lo}px`;
    }
    label.style.overflowWrap = '';
  }
  // **The topics are one list at one size.** Each cell fitted alone set "Time" at
  // the ceiling and "Sights and tickets" at half of it, which read as eleven
  // unrelated buttons; the smallest size any of them needed is the size they all
  // take, and the shorter words are still the shorter words. A board takes the same
  // rule where the reader has asked for one size of type.
  if (root.classList.contains('board-grid-topics') || root.classList.contains('board-grid-even')) {
    const labels = [...root.querySelectorAll(labelSel)].map((n) => /** @type {HTMLElement} */ (n));
    const least = Math.min(...labels.map((l) => Number.parseFloat(l.style.fontSize) || MAX_CELL_PX));
    for (const label of labels) label.style.fontSize = `${least}px`;
  }
}

/**
 * Buttons sized to their words: every label at one size, the largest at which the
 * whole grid still fits its screen, and each row as tall as its words need -- the
 * rows are `auto` here, and share what is left over. For a reader who would rather
 * read one size of type than see the buttons line up. The same tests as a cell's
 * own fit: nothing may overflow the grid along its block axis, and no word may be
 * broken to make a size fit. Returns the size it settled on.
 * @param {HTMLElement} root @param {string} labelSel
 */
function fitWords(root, labelSel) {
  const labels = [...root.querySelectorAll(labelSel)].map((n) => /** @type {HTMLElement} */ (n));
  for (const label of labels) label.style.overflowWrap = 'normal';
  const fits = (/** @type {number} */ px) => {
    for (const label of labels) label.style.fontSize = `${px}px`;
    const blocked = vertical(root) ? root.scrollWidth <= root.clientWidth + 1 : root.scrollHeight <= root.clientHeight + 1;
    return blocked && labels.every((label) => widestLine(label) <= lineRoom(label));
  };
  let lo = MIN_CELL_PX;
  let hi = MAX_CELL_PX;
  if (!fits(hi)) {
    for (let i = 0; i < 8; i += 1) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid; else hi = mid;
    }
    fits(lo);
  } else {
    lo = hi;
  }
  for (const label of labels) label.style.overflowWrap = '';
  return lo;
}

/** How many lines a mosaic tries setting each button's words in; a fourth never won. */
const MOSAIC_LINES = [1, 2, 3];

/**
 * Buttons as a mosaic: in their order, wrapping into rows, each as wide as its words
 * and growing with its row to fill the screen's width, the rows sharing its height --
 * a row of short buttons beside a row with one long one. Every label at one size, the
 * largest `fitWords` finds.
 *
 * **As wide as its words set in a few lines, not in one.** A width that follows a
 * label's whole length leaves a short one no room to wrap, so every label stays on one
 * line, the width sets the type and the height goes unused: the German taxi requests
 * came out at 13px on a phone. So each label is measured once, as one line and as its
 * longest word, and given the width of its words in one, two or three lines -- never
 * less than that word -- in `em`, so it follows every size the search tries. The count
 * that lets the largest type is kept: a tall phone keeps more lines than a desktop.
 * @param {HTMLElement} root @param {string} labelSel
 */
function fitMosaic(root, labelSel) {
  const labels = [...root.querySelectorAll(labelSel)].map((n) => /** @type {HTMLElement} */ (n));
  /** @param {HTMLElement} label @param {string} size */
  const ems = (label, size) => { label.style.inlineSize = size; return widestLine(label) / MAX_CELL_PX; };
  // Measured on its own, not shrunk to its button: shrunk, a long label wraps and
  // measures as a short one.
  const words = labels.map((label) => {
    label.style.flex = 'none';
    label.style.fontSize = `${MAX_CELL_PX}px`;
    const measured = { line: ems(label, 'max-content'), word: ems(label, 'min-content') };
    label.style.flex = '';
    return measured;
  });
  const setIn = (/** @type {number} */ lines) => {
    labels.forEach((label, i) => { label.style.inlineSize = `${Math.max(words[i].line / lines, words[i].word)}em`; });
    return fitWords(root, labelSel);
  };
  const sizes = MOSAIC_LINES.map(setIn);
  setIn(MOSAIC_LINES[sizes.indexOf(Math.max(...sizes))]);
}

/**
 * Refit a grid whenever anything that could change the answer changes.
 *
 * Four things do, and each has to be watched separately. The **font** arrives late,
 * and a fit measured against a fallback is a fit against the wrong advance widths.
 * The **cell size** changes on rotation, on a window resize, and — the one that is
 * easy to miss — when the reader turns up their system text size, because that moves
 * `rem` and so moves the grid's own track sizes. A `ResizeObserver` on the grid sees
 * all three of those as one event. The **labels** change when the board navigates,
 * which is `renderGrid` calling this again.
 * @param {HTMLElement} root
 */
function watchCells(root) {
  fitCells(root);
  if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(() => fitCells(root));
  // One observer per grid element, replaced when the grid is re-rendered into the
  // same node -- otherwise every navigation would leave another one behind.
  observer?.disconnect();
  observer = new ResizeObserver(() => fitCells(root));
  observer.observe(root);
}
/** @type {ResizeObserver|null} */ let observer = null;

/**
 * The same, for the answer grid.
 *
 * Its own observer rather than a second use of the grid's, because the two are
 * different elements with different lifetimes -- the answers are a screen over the
 * grid, and disconnecting the grid's observer to watch them would leave the grid
 * unfitted for the resize that happens while they are open.
 * @param {HTMLElement} list
 */
function watchAnswers(list) {
  const fit = () => fitCells(list, '.board-answer', '.board-answer-label');
  fit();
  if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(fit);
  answersObserver?.disconnect();
  answersObserver = new ResizeObserver(fit);
  answersObserver.observe(list);
}
/** @type {ResizeObserver|null} */ let answersObserver = null;

/**
 * The listener's message, filling the screen.
 *
 * A `<button>` carrying the text, with the controls as siblings rather than children
 * -- a button inside a button is invalid and, worse, ambiguous about which one a tap
 * meant. So Reply and Speak sit beside the surface and their clicks never pass
 * through it.
 *
 * There is no visible Back control and no instruction paragraph, which is a product
 * decision and not an omission. The surface's own accessible name carries the return
 * action for a screen reader, so nothing is lost to someone who cannot see that the
 * whole card is tappable.
 *
 * @param {HTMLElement} stage
 * @param {import('../core/conversation.js').ResolvedPhrase} phrase
 * @param {object} config
 * @param {()=>void} config.onDismiss
 * @param {(()=>void)|null} config.onReply   null when this session shows only
 * @param {string} config.replyLabel         in the *listener's* language
 * @param {boolean} [config.incoming]        an answer coming back the other way
 * @param {import('../core/conversation.js').ColourRole} [config.colour]
 * @param {(()=>void|Promise<unknown>)|null} [config.onSpeak]  null where no voice
 *   can say this. A rejection is reported rather than swallowed, so the promise is
 *   handed on rather than caught by the caller.
 * @param {string} [config.speakLabel]        in the *owner's* language
 * @param {number} [config.rate]              how fast Speak reads, shown on the control beside it
 * @param {(rate:number)=>void} [config.onRate]  the reader picked another speed
 * @param {string} [config.rateLabel]         the speed control's accessible name
 * @param {{id:string, name:string}[]} [config.voices]  the voices for this language, best first
 * @param {string} [config.voiceId]          the one chosen, or '' for the automatic pick
 * @param {(id:string)=>void} [config.onVoice]  the reader picked a voice
 * @param {string} [config.voiceLabel]        the voice column's heading
 * @param {string} [config.voiceAutoLabel]    the automatic pick's label
 * @param {boolean} [config.turned]          whether the sentence starts sideways
 * @param {(turned:boolean)=>void} [config.onTurn]  the owner turned it
 * @param {{owner:boolean, roman:boolean, ipa:boolean, turn?:boolean}} [config.show]  what the reader
 *   has asked the second line to carry; the controls are gated by the caller
 * @param {(reason:string)=>string} [config.speakError]  a speech failure's `reason`
 *   in the owner's words
 */
export function renderMessage(stage, phrase,
  { onDismiss, onReply, replyLabel, incoming, colour, onSpeak, speakLabel = '',
    rate = 1, onRate, rateLabel = '', speakError,
    voices = [], voiceId = '', onVoice, voiceLabel = '', voiceAutoLabel = '',
    turned = false, onTurn,
    show = { owner: true, roman: true, ipa: false, turn: true } }) {
  stage.replaceChildren();
  stage.hidden = false;
  stage.className = 'board-stage';
  stage.classList.toggle('board-stage-incoming', Boolean(incoming));
  // **The same colour the button was, filling the screen.** That is what makes it
  // colour *coding* rather than decoration: the red rectangle the owner pressed is
  // the red screen they are now holding up, so they can see they pressed the right
  // one without reading their own language back. White type on all five, which is
  // also why the roles are the printed sheet's -- those hexes were already chosen
  // dark enough to carry it.
  if (colour) stage.classList.add(`board-role-${colour}`);

  const surface = document.createElement('button');
  surface.type = 'button';
  surface.className = 'board-message';
  // The name is the return action, not the text: a screen reader already reads the
  // text from the elements below, and repeating it here would say everything twice.
  surface.setAttribute('aria-label', t('board.dismiss'));

  const big = document.createElement('p');
  big.className = 'board-message-text';
  big.lang = phrase.listener.lang;
  big.dir = phrase.listener.dir;
  // **The end punctuation hangs.** Lines are centred on their words, and a final
  // full stop or question mark is not a word: counted, it shifts the last line half a
  // glyph off the lines above it, which the eye reads as a mistake before it reads the
  // sentence. So the trailing marks go in a zero-width box that overflows visibly --
  // they sit exactly where they would have, after the last character, and weigh
  // nothing in the centring. Zero width rather than an absolute position because a
  // positioned inline still counts towards the box's scrollable overflow, and the
  // fitter reads that.
  // Only a full-width mark hangs. A CJK `？` is a whole em with its ink in the left
  // third, and set inline it drags the last line half a glyph off centre; a Latin `?`
  // is a sliver, and hung it sat against the edge of the screen looking dropped.
  const trailing = /[\u3000-\u303f\uff01-\uff60]+$/u.exec(phrase.listener.text);
  const body = trailing ? phrase.listener.text.slice(0, -trailing[0].length) : phrase.listener.text;
  big.append(...blanked(body));
  if (trailing) {
    const punct = document.createElement('span');
    punct.className = 'board-message-punct';
    punct.textContent = trailing[0];
    big.append(punct);
  }

  // The owner's own wording, small and secondary: it is a confirmation that the
  // right button was pressed, not part of what is being said to anyone. Its own
  // `lang` and `dir`, because the two languages routinely run opposite ways.
  //
  // **Three things can share this line and each is off or on by itself**, so it is
  // built from whatever is left rather than written out: the meaning, how to say it
  // in the reader's own letters, and the same in IPA. The separator is a rule
  // between spans rather than a `|` in the text, because a pipe inside one element
  // picks up the direction of whatever it lands next to and a Hebrew gloss beside a
  // Latin romanisation put it at the wrong end of the line.
  const small = document.createElement('p');
  small.className = 'board-message-gloss';
  /** @param {string} text @param {string} lang @param {string} dir @param {string} cls */
  const part = (text, lang, dir, cls) => {
    const span = document.createElement('span');
    span.className = cls;
    span.append(...blanked(text));
    span.lang = lang;
    span.dir = dir;
    return span;
  };
  const parts = [];
  if (show.owner) parts.push(part(phrase.owner.text, phrase.owner.lang, phrase.owner.dir, 'gloss-own'));
  // The owner's own letters, so it takes their language and direction.
  if (show.roman && phrase.listener.say) {
    parts.push(part(phrase.listener.say, phrase.owner.lang, phrase.owner.dir, 'gloss-say'));
  }
  if (show.ipa && phrase.listener.ipa) {
    parts.push(part(`/${phrase.listener.ipa}/`, 'und-fonipa', 'ltr', 'gloss-ipa'));
  }
  small.append(...parts);

  surface.append(big);
  // **What the stranger reads, and what the owner holds.** The sentence and Reply
  // are for the person across the table, so they share a box that turns with the
  // Turn control -- Reply is set sideways beside the sentence, where "under it" is
  // for someone reading the turned screen. The gloss, Speak, speed and Turn are the
  // owner's, so they stay upright in one row at the foot and take as little of the
  // screen as one line of small type and three buttons can. Reply is outside the
  // surface because a button may not contain a button, and because a tap on Reply
  // must not also dismiss.
  const read = document.createElement('div');
  read.className = 'board-read';
  read.append(surface);
  stage.append(read);
  const foot = document.createElement('div');
  foot.className = 'board-foot';
  if (parts.length) foot.append(small);

  // **A scroll is not a tap.** A long message scrolls inside the surface, and the
  // gesture that scrolls it ends with a click on most touch platforms. Comparing
  // where the pointer went down with where it came up -- and whether the surface
  // scrolled underneath it -- separates the two without a timer and without
  // swallowing a genuine tap.
  let origin = /** @type {{x:number, y:number, top:number}|null} */ (null);
  surface.addEventListener('pointerdown', (event) => {
    origin = { x: event.clientX, y: event.clientY, top: surface.scrollTop };
  });
  surface.addEventListener('click', (event) => {
    const moved = origin && (Math.abs(event.clientX - origin.x) > TAP_SLOP_PX
      || Math.abs(event.clientY - origin.y) > TAP_SLOP_PX
      || surface.scrollTop !== origin.top);
    origin = null;
    // A keyboard activation reports 0,0 and has no origin, which reads as "did not
    // move" and dismisses -- which is what Enter on a focused surface should do.
    if (!moved) onDismiss();
  });

  const controls = document.createElement('div');
  controls.className = 'board-controls';

  // **Speak is the owner's control, and Reply is the listener's.** They sit side by
  // side and are labelled from different catalogues for that reason: the owner
  // presses Speak, so it is in their language; the listener presses Reply, so it is
  // in theirs. Audio is off until pressed -- nothing is spoken on open, on restore,
  // or on changing a setting -- and a device with no voice for this language simply
  // has no button, because text has to work regardless.
  // **A voice that fails has to say so.** The button's presence is a claim that the
  // device can read this out, and it is made before anything is tried -- so when the
  // engine then refuses, silence leaves the owner tapping a dead control in front of
  // someone who is waiting. One line, next to the button, in the owner's language,
  // because the owner is the one who pressed it and the one who can do something
  // about it. Cleared on the next attempt, so a retry that works looks like it did.
  const trouble = document.createElement('p');
  trouble.className = 'board-speech-trouble';
  trouble.setAttribute('role', 'status');

  if (onSpeak) {
    const speakButton = document.createElement('button');
    speakButton.type = 'button';
    speakButton.className = 'board-control board-speak';
    speakButton.textContent = speakLabel;
    speakButton.addEventListener('click', () => {
      trouble.textContent = '';
      Promise.resolve(onSpeak()).catch((err) => {
        trouble.textContent = speakError?.(err?.reason ?? 'synthesis-failed') ?? '';
      });
    });
    controls.append(speakButton);

    // **The speed is a setting on Speak, not a second Speak.** A stranger who did not
    // catch a synthesised sentence needs it slower, not louder; a fluent one may want
    // it at pace. So the control beside Speak shows the multiplier Speak will use and
    // opens the list of others -- it never speaks by itself. Its face is a numeral,
    // which needs no translation and reads the same in every script; the accessible
    // name comes from the owner's catalogue, because the owner is the one pressing it.
    if (onRate) {
      const rateButton = document.createElement('button');
      rateButton.type = 'button';
      rateButton.className = 'board-control board-rate';
      rateButton.textContent = `${rate}\u00d7`;
      if (rateLabel) rateButton.setAttribute('aria-label', rateLabel);
      rateButton.setAttribute('aria-haspopup', 'menu');
      // The voices beside the speeds, when there is a choice: `openRateMenu`.
      rateButton.addEventListener('click', () => openRateMenu(rateButton, {
        rate, onRate, voices, voiceId, onVoice, voiceLabel, voiceAutoLabel,
      }));
      controls.append(rateButton);
    }
  }

  if (onReply) {
    const reply = document.createElement('button');
    reply.type = 'button';
    // **The one control on this screen a stranger has to find**, and the only one
    // addressed to them: everything else here is the owner's. It is drawn like it --
    // filled, bold, larger than the rest of the row -- because somebody who has just
    // been handed a phone showing a sentence in their own language has to see, in
    // one glance and without reading the whole screen, that they can answer.
    reply.className = 'board-control board-reply';
    // The listener is the one reading this, so it is in their language and carries
    // their direction. The owner never needs to read it.
    reply.lang = phrase.listener.lang;
    reply.dir = phrase.listener.dir;
    // An arrow after the word, which says "this leads somewhere" in no language.
    // Its own element rather than part of the string: a glyph gets no bidi treatment
    // and has to be turned over by hand for a reader who starts from the right.
    const onward = document.createElement('span');
    onward.className = 'board-reply-arrow';
    onward.textContent = '\u2192';
    onward.setAttribute('aria-hidden', 'true');
    reply.append(document.createTextNode(replyLabel), onward);
    reply.addEventListener('click', onReply);
    read.append(reply);
  }
  // Off only if the reader has said so: it is the control that makes a phone usable
  // held out across a counter, and the default is to have it.
  stage.classList.toggle('board-stage-turned', turned);
  if (show.turn !== false) controls.append(turnControl(stage, surface, big, turned, onTurn));
  // A sibling of the surface, never a child: a button inside a button is invalid,
  // and being a sibling is what structurally stops a control's click reaching the
  // dismiss handler. The row is always drawn now, because the turn control is always
  // in it -- Speak and Reply are the two that come and go.
  foot.append(controls);
  stage.append(foot, trouble);

  watchMessage(big, surface);
  surface.focus();
  return surface;
}

/**
 * Whether the stage is turned sideways. Module state, deliberately.
 *
 * Someone showing phrases in a verbose language wants every one of them turned, not
 * one, so the choice outlives the message it was made on. It does not outlive the
 * page: a preference this cheap to re-make is not worth a stored key, and a board
 * that opened sideways after a restart would be a surprise nobody asked for.
 */

/**
 * The control that turns the message sideways, and the reason it is a control.
 *
 * A long sentence in a portrait window runs out of *width* first and is set small
 * with the screen's long axis unused. Turning it is worth roughly double the type
 * size — but which way round the phone should be is the owner's call, made in front
 * of the person they are showing it to, so it is a button and not a measurement. A
 * circling arrow says "turn this" in no language: three quarters of a turn rather
 * than a half, because a half-circle with a head on it reads as "undo", and the head
 * is a solid triangle whose tip carries past where the stroke stops, so the direction
 * survives being drawn at 22 pixels.
 *
 * @param {HTMLElement} stage @param {HTMLElement} surface @param {HTMLElement} text
 * @param {boolean} turned  where it starts
 * @param {(turned:boolean)=>void} [onTurn]  told on every press, so the choice can be kept
 */
function turnControl(stage, surface, text, turned, onTurn) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'board-control board-turn';
  button.setAttribute('aria-label', t('board.turn'));
  button.setAttribute('aria-pressed', String(turned));
  button.title = t('board.turn');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  // Nine o'clock round clockwise to six, and the head is its own filled path: a
  // stroked chevron at this size merges with the arc it sits on.
  svg.innerHTML = '<path d="M5 11A7 7 0 1 1 13.4 17.6" fill="none" stroke="currentColor"'
    + ' stroke-width="2" stroke-linecap="round"/>'
    + '<path d="M13.6 14 13.6 21.2 7.2 17.6Z" fill="currentColor"/>';
  button.append(svg);
  button.addEventListener('click', () => {
    turned = !turned;
    onTurn?.(turned);
    button.setAttribute('aria-pressed', String(turned));
    stage.classList.toggle('board-stage-turned', turned);
    // The box is a different shape now, so the size that filled the old one is the
    // wrong answer. The observer would catch this too; doing it here means the text
    // is never drawn at the stale size for a frame.
    fitFoot(surface);
  });
  return button;
}

/**
 * Refit a message whenever the box it is in changes shape.
 *
 * Fitting once was a gap, not a decision: turning the phone over changes both axes
 * and left a message set for the other orientation — small in landscape, overflowing
 * in portrait. The same observer covers the turn control and a system text-size
 * change, for the same reason the grid has one.
 * @param {HTMLElement} text @param {HTMLElement} box
 */
function watchMessage(text, box) {
  fitFoot(box);
  shape?.disconnect();
  // A dismissed stage is `display: none`, which reports a 0x0 box and would send
  // the fitter down thirty pointless steps to the floor on every dismissal.
  shape = new ResizeObserver(() => { if (box.clientHeight > 0) fitFoot(box); });
  shape.observe(box);
}

/**
 * Size what sits around the sentence to the sentence.
 *
 * **Reply is as large as the sentence's whitespace lets it be, in one of two
 * rectangles.** It is sized first in a row of its own under the sentence, with the
 * sentence fitted round it; `placeReply` then takes it out of the row into whichever
 * empty rectangle -- the band under the last line, or the corner the last line's short
 * end leaves -- lets it be larger, and centres it there. The corner is what a turned
 * sentence of two columns wants, where the second column ends halfway down; the band is
 * what a one-line sentence wants, where beside it there is nothing. Reply's type is
 * capped at four fifths of the sentence's either way and its label stays on one line.
 *
 * **The gloss takes the room the row gives it**, from the body size down to the
 * small one, at no more than two lines: the row's other half is three buttons, and
 * a gloss set small beside them left a hand's width of nothing between the two.
 * @param {HTMLElement} box  the message surface
 */
function fitFoot(box) {
  const stage = box.closest('.board-stage');
  const text = /** @type {HTMLElement|null} */ (box.querySelector('.board-message-text'));
  if (!stage || !text) return;
  const reply = /** @type {HTMLElement|null} */ (stage.querySelector('.board-reply'));
  // **The sentence first, beside a Reply at its resting size.** A Reply still wearing
  // the size it was given upright is, turned, a column as wide as the sentence's --
  // the sentence was fitted into what that left and came out one column at 79px.
  text.style.translate = '';
  if (reply) {
    reply.style.fontSize = '';
    reply.style.left = reply.style.top = '';
    reply.classList.remove('board-reply-beside');
    /** @type {HTMLElement} */ (reply.parentElement).style.gap = '';
  }
  fitMessage(text, box);
  if (reply) {
    const textSize = () => Number.parseFloat(getComputedStyle(text).fontSize);
    const read = /** @type {HTMLElement} */ (reply.parentElement);
    // **Below.** Reply in its own row across the box, no wider than the sentence
    // leaves unused -- or a fifth of the box, whichever is more. A Reply set at four
    // fifths of a turned sentence would otherwise stand beside it as wide as one of
    // its columns; but a sentence that fills one column of three has two columns of
    // room, and a one-line sentence upright has most of the screen below it.
    const along = vertical(reply) ? 'scrollHeight' : 'scrollWidth';
    // A line's space kept clear of the frame on both sides, as everything inside it is:
    // a Reply the whole width of the read area ran to within a few pixels of the frame.
    const edge = box.getBoundingClientRect();
    const drawn = Math.max(0, -Number.parseFloat(getComputedStyle(box).outlineOffset) || 0);
    const room = (vertical(reply) ? edge.height : edge.width) - 2 * drawn - 2 * leading(text).gap;
    const along2 = vertical(reply) ? 'width' : 'height';
    const across = vertical(reply) ? 'offsetWidth' : 'offsetHeight';
    const readAcross = vertical(reply) ? read.clientWidth : read.clientHeight;
    const pad = getComputedStyle(box);
    const boxPad = vertical(reply)
      ? Number.parseFloat(pad.paddingLeft) + Number.parseFloat(pad.paddingRight)
      : Number.parseFloat(pad.paddingTop) + Number.parseFloat(pad.paddingBottom);
    // Less a margin: the sentence's columns are measured to the pixel, and a Reply
    // that takes every one of the rest forces a refit that drops a column.
    const spare = readAcross - text.getBoundingClientRect()[along2] - boxPad - 32;
    const most = Math.max(readAcross * 0.2, spare);
    // Its words inside its own padding, not only its box inside the room: a Reply whose
    // text had run into its side padding passed on its box and came out with a hair of
    // space at the sides and a band above and below. Measured from the text's own box,
    // because no scroll size counts an overflow that stays inside the padding -- and
    // **along the line only**. Across it a font's box is taller than its line in many
    // faces (SF on an iPhone, the CJK and Indic faces on Android) and overhangs the
    // padding where there is no ink, which failed every size on a phone and left every
    // Reply at its floor.
    const inside = () => {
      const edge = reply.getBoundingClientRect();
      const own = getComputedStyle(reply);
      const range = document.createRange();
      range.selectNodeContents(reply);
      const ink = range.getBoundingClientRect();
      return vertical(reply)
        ? ink.top >= edge.top + Number.parseFloat(own.paddingTop) - 1
          && ink.bottom <= edge.bottom - Number.parseFloat(own.paddingBottom) + 1
        : ink.left >= edge.left + Number.parseFloat(own.paddingLeft) - 1
          && ink.right <= edge.right - Number.parseFloat(own.paddingRight) + 1;
    };
    const below = shrinkReply(reply, textSize(),
      () => reply[along] <= room && reply[across] <= most && inside());
    if (reply[along] > room) reply.classList.remove('board-reply-line');
    // The sentence's box has just changed shape by however much Reply grew, so it
    // is fitted again -- now, not a frame later when the observer notices, or the
    // text is drawn overflowing for that frame. **With the space Reply will sit at held
    // open between them**, which grows with the sentence: held open only as the row's
    // own small gap, the pair came out taller than the frame, and Reply ran over its
    // edge or shrank to a sliver once it was made to fit. It is a line's space, so it
    // is re-read as the sentence settles.
    const buffer = () => leading(text).gap;
    for (let k = 0; k < 3; k += 1) {
      const held = buffer();
      read.style.gap = `${held}px`;
      fitMessage(text, box);
      if (Math.abs(buffer() - held) < 1) break;
    }
    if (!box.classList.contains('board-message-scrolls')) placeReply(text, reply, box, read, below);
  }
  const gloss = /** @type {HTMLElement|null} */ (stage.querySelector('.board-message-gloss'));
  if (gloss) {
    for (const size of ['1.05rem', '0.95rem', '0.9rem', '0.84rem', '0.78rem']) {
      gloss.style.fontSize = size;
      const line = Number.parseFloat(getComputedStyle(gloss).lineHeight);
      if (gloss.scrollHeight <= line * 2.4) break;
    }
  }
}

/**
 * Reply's type from four fifths of the sentence's down, on one line, until `fits`.
 * @param {HTMLElement} reply @param {number} textPx @param {() => boolean} fits
 * @returns {number} the size settled on, 16 at the least
 */
function shrinkReply(reply, textPx, fits) {
  let size = Math.max(16, textPx * 0.8);
  reply.classList.add('board-reply-line');
  reply.style.fontSize = `${size}px`;
  while (size > 16 && !fits()) {
    size = Math.max(16, size * 0.92);
    reply.style.fontSize = `${size}px`;
  }
  return size;
}

/**
 * The message in the sentence's own terms: `u` runs along its lines and `v` across them,
 * in the order they are read, so one placement serves a sentence upright or turned and
 * written either way. Turned, the lines run down the screen and stack leftward; right to
 * left, they run the other way along.
 * @param {HTMLElement} text
 */
function axes(text) {
  const turned = vertical(text);
  const su = getComputedStyle(text).direction === 'rtl' ? -1 : 1;
  const sv = turned ? -1 : 1;
  /** @param {{left:number, right:number, top:number, bottom:number}} r */
  const uv = (r) => {
    const [a0, a1] = turned ? [r.top, r.bottom] : [r.left, r.right];
    const [b0, b1] = turned ? [r.left, r.right] : [r.top, r.bottom];
    return { u0: su > 0 ? a0 : -a1, u1: su > 0 ? a1 : -a0, v0: sv > 0 ? b0 : -b1, v1: sv > 0 ? b1 : -b0 };
  };
  /** Where a box given in those terms starts on the screen. @param {{u0:number, u1:number, v0:number, v1:number}} b */
  const screen = (b) => {
    const x = turned ? [b.v0 * sv, b.v1 * sv] : [b.u0 * su, b.u1 * su];
    const y = turned ? [b.u0 * su, b.u1 * su] : [b.v0 * sv, b.v1 * sv];
    return { left: Math.min(...x), top: Math.min(...y) };
  };
  return { turned, uv, screen, sv };
}

/** How much of an em a line's ink fills: a CJK ideograph inks about 0.88 of it, and so,
 * near enough, does a line of Latin from its capitals to its descenders. */
const INK_SHARE = 0.88;

/**
 * **The space between two of the sentence's lines, as the eye sees it**: the owner's
 * measure for every space inside the frame -- from the sentence to Reply, from the
 * sentence to the frame and from Reply to the frame -- so that they read as one rhythm
 * with the lines themselves. `inset` is how much of a line's box is empty above and
 * below its ink, half of `gap`, since a box's distance is not its ink's.
 * @param {HTMLElement} text
 */
function leading(text) {
  const style = getComputedStyle(text);
  const size = Number.parseFloat(style.fontSize);
  const line = Number.parseFloat(style.lineHeight) || size * 1.15;
  const gap = Math.max(0, line - INK_SHARE * size);
  return { gap, inset: gap / 2 };
}

/**
 * Reply in whichever of the sentence's two empty rectangles lets it be larger, and in
 * the middle of it: as far from the sentence as from the frame, along the line and
 * across it alike.
 *
 * The two rectangles are the band under the last line, the frame's whole width, and the
 * corner beside the last line's end, from the line before it down to the frame. Reply
 * already has its size in the band -- the one it was given in its row, with the sentence
 * fitted round it -- and is sized again for the corner, with the sentence at the same
 * size, so the two are compared fairly; the larger wins and a tie goes to the band.
 *
 * **Under the sentence, the height left over is shared three ways**: above the sentence,
 * between the two, and under Reply. Reply is then centred between the sentence and the
 * frame, and the sentence between the frame and Reply -- rather than the two standing as
 * a pair in the middle, with Reply much nearer the sentence above it than the frame
 * below. In the corner the sentence stays centred in the frame. It is moved, never
 * resized: its size was settled first and is the thing the screen is for.
 *
 * Distances are to the frame's drawn line, which is what the eye measures them against,
 * and never less than the surface's padding from it -- or, from the sentence, than a
 * third of the sentence's size, which grows with it: at a poster size the padding alone
 * put Reply a finger's width from a word the height of a hand.
 * @param {HTMLElement} text @param {HTMLElement} reply @param {HTMLElement} box @param {HTMLElement} read
 * @param {number} below  Reply's size in the band
 */
function placeReply(text, reply, box, read, below) {
  const size = Number.parseFloat(getComputedStyle(text).fontSize);
  // Out of the flow: the frame is the whole read area now, the sentence centred in it.
  reply.classList.add('board-reply-beside');
  read.style.gap = '';
  const { turned, uv, screen, sv } = axes(text);
  const style = getComputedStyle(box);
  const { gap: lead, inset } = leading(text);
  const line = Math.max(0, -Number.parseFloat(style.outlineOffset) || 0);
  const edge = uv(box.getBoundingClientRect());
  const frame = { u0: edge.u0 + line, u1: edge.u1 - line, v0: edge.v0 + line, v1: edge.v1 - line };
  const lines = lineRects(text).map(uv).sort((m, n) => m.v0 - n.v0);
  let last = lines[lines.length - 1];
  const before = lines[lines.length - 2];
  // The last line ends where its ink does: at the end mark's own ink where there is one,
  // hung or in the line, rather than at the end of its em -- a full-width ？ inks a part of
  // its square, and down a turned line the rest read as space above Reply.
  const hang = /** @type {HTMLElement|null} */ (text.querySelector(':scope > .board-message-punct'));
  if (hang) {
    const range = document.createRange();
    range.selectNodeContents(hang);
    const mark = range.getBoundingClientRect();
    const ink = markInk(hang);
    // Turned, every glyph lies a quarter turn clockwise, so the mark's ink down the line is
    // its ink along a horizontal line, from the top of its box.
    const end = turned ? mark.top + ink.right
      : getComputedStyle(text).direction === 'rtl' ? -(mark.left + ink.left) : mark.left + ink.right;
    last = { ...last, u1: text.classList.contains('board-punct-inline') ? Math.min(last.u1, end) : Math.max(last.u1, end) };
  }
  const block = { v0: lines[0].v0, v1: Math.max(...lines.map((l) => l.v1)) };
  const extent = () => (turned ? { u: reply.offsetHeight, v: reply.offsetWidth } : { u: reply.offsetWidth, v: reply.offsetHeight });

  // The corner: from the last line's ink to the frame, and from the line before's ink (or
  // the frame's top) to the frame's foot -- each a line's space clear of both.
  const top = before ? before.v1 - inset : frame.v0;
  const room = { u: frame.u1 - last.u1 - 2 * lead, v: frame.v1 - top - 2 * lead };
  let beside = 0;
  if (room.u > 0 && room.v > 0) {
    let px = size * 0.8;
    reply.style.fontSize = `${px}px`;
    const at = extent();
    px = Math.min(px, (px * room.u) / at.u, (px * room.v) / at.v);
    for (let k = 0; k < 8 && px >= 16; k += 1, px *= 0.96) {
      reply.style.fontSize = `${px}px`;
      const e = extent();
      if (e.u <= room.u + 0.5 && e.v <= room.v + 0.5) { beside = px; break; }
    }
  }
  reply.style.fontSize = `${beside > below ? beside : below}px`;
  const r = extent();
  let u0;
  let v0;
  if (beside > below) {
    u0 = (last.u1 + frame.u1 - r.u) / 2;
    v0 = (top + frame.v1 - r.v) / 2;
  } else {
    // Each space at a line's, measured to ink -- the frame to the sentence, the sentence
    // to Reply, Reply to the frame -- and whatever is left over shared equally by the
    // three; short of room, all three give way alike.
    const free = frame.v1 - frame.v0 - (block.v1 - block.v0) - r.v;
    const want = 3 * lead - 2 * inset;
    const spare = free >= want ? (free - want) / 3 : 0;
    const k = free >= want ? 1 : Math.max(0, free) / want;
    const above = (lead - inset) * k + spare;
    const between = (lead - inset) * k + spare;
    const shift = frame.v0 + above - block.v0;
    text.style.translate = turned ? `${shift * sv}px 0` : `0 ${shift * sv}px`;
    u0 = (frame.u0 + frame.u1 - r.u) / 2;
    v0 = block.v1 + shift + between;
  }
  const at = screen({ u0, u1: u0 + r.u, v0, v1: v0 + r.v });
  const origin = read.getBoundingClientRect();
  reply.style.left = `${at.left - origin.left}px`;
  reply.style.top = `${at.top - origin.top}px`;
}
/**
 * The speeds Speak can take, against `anchor`, and the voices beside them when there is
 * a choice: the two are one decision -- how this voice reads -- and a reader who wants a
 * different voice should not have to find the settings dialog to say so. All of them,
 * the automatic pick first, in a column that scrolls -- the desktop offers five
 * hundred, and a reader who wants the ninth should not need another screen. The
 * message's speed control opens it, and so does a hold on the grid's speak-on-tap switch.
 * @param {HTMLElement} anchor
 * @param {{rate:number, onRate:(r:number)=>void, voices:{id:string, name:string}[], voiceId?:string,
 *   onVoice?:(id:string)=>void, voiceLabel?:string, voiceAutoLabel?:string}} choice
 */
export function openRateMenu(anchor, { rate, onRate, voices, voiceId, onVoice, voiceLabel = '', voiceAutoLabel = '' }) {
  const aside = onVoice && voices.length > 1 ? {
    title: voiceLabel,
    items: [{ label: voiceAutoLabel, current: !voiceId, run: () => onVoice('') },
      ...voices.map((v) => ({ label: v.name, current: v.id === voiceId, run: () => onVoice(v.id) }))],
  } : undefined;
  openBoardMenu(anchor, RATES.map((r) => ({ label: `${r}\u00d7`, current: r === rate, run: () => onRate(r) })), aside);
}

/**
 * A label with its key words set apart: each word's first place in it, in order.
 * @param {string} said @param {{words: string[], bold: boolean, tone?: string}} key
 * @returns {(string|HTMLElement)[]}
 */
function emphasised(said, { words, bold, tone }) {
  /** @type {(string|HTMLElement)[]} */ const out = [];
  let from = 0;
  for (const [at, word] of words.map((w) => /** @type {[number, string]} */ ([said.indexOf(w), w]))
    .filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0])) {
    if (at < from) continue;
    const gap = said.slice(from, at);
    const last = out.at(-1);
    // Two keys a space apart -- `two | tickets` -- are one bold run, not two either side
    // of a plain space.
    if (last instanceof HTMLElement && !gap.trim()) {
      last.textContent += gap + word;
    } else {
      const b = document.createElement('span');
      b.className = tone ? `board-key board-key-${tone}` : 'board-key';
      b.classList.toggle('board-key-bold', bold);
      b.textContent = word;
      out.push(gap, b);
    }
    from = at + word.length;
  }
  out.push(said.slice(from));
  return out;
}

/** @type {ResizeObserver|null} */ let shape = null;

/** Google Translate's own codes where they differ from ours. */
const GOOGLE = /** @type {Record<string,string>} */ ({ 'zh-Hans': 'zh-CN', fil: 'tl', jv: 'jw' });
/** The languages DeepL translates, from its published list (developers.deepl.com,
 * "Supported languages"), in our codes; and its codes where they differ. */
const DEEPL = new Set(['ar', 'bn', 'cs', 'de', 'el', 'en', 'es', 'fa', 'fi', 'fil', 'fr', 'gu',
  'ha', 'he', 'hi', 'hr', 'hu', 'hy', 'id', 'it', 'ja', 'jv', 'ka', 'ko', 'ml', 'mr', 'ms', 'ne',
  'nl', 'pa', 'pl', 'pt', 'ro', 'ru', 'sv', 'sw', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'uz', 'vi',
  'zh-Hans']);
const DEEPL_CODE = /** @type {Record<string,string>} */ ({ 'zh-Hans': 'zh', fil: 'tl' });
/** Naver Papago's sixteen languages, as its own codes, keyed by ours. */
const PAPAGO = /** @type {Record<string,string>} */ ({
  ar: 'ar', de: 'de', en: 'en', es: 'es', fr: 'fr', hi: 'hi', id: 'id', it: 'it', ja: 'ja',
  ko: 'ko', pt: 'pt', ru: 'ru', th: 'th', vi: 'vi', 'zh-Hans': 'zh-CN',
});
const EAST_ASIAN = new Set(['ja', 'ko', 'zh-Hans']);

/**
 * The translators' own apps, where the phone has them: an iOS URL scheme or an Android
 * package each, asked for by `installedApp`. An app found opens in place of its web
 * page -- set to the pair where its scheme takes one (Google's does) -- because a link
 * from inside an app went to the browser, not to the app the reader had installed.
 * Apple's Translate is offered only on an iPhone that has it; it publishes no page.
 */
const TRANSLATOR_APPS = /** @type {Record<string, (from: string, to: string) => {ios: string[], android: string[]}>} */ ({
  'board.openTranslator': (from, to) => ({
    ios: [`googletranslate://?sl=${GOOGLE[from] ?? from}&tl=${GOOGLE[to] ?? to}`],
    android: ['com.google.android.apps.translate'],
  }),
  'board.openDeepL': () => ({ ios: ['deepl://'], android: ['com.deepl.mobiletranslator'] }),
  'board.openPapago': () => ({ ios: ['papago://'], android: ['com.naver.labs.translator'] }),
  'board.openApple': () => ({ ios: ['translate://'], android: [] }),
});

/**
 * Links that open a translator set from one language to the other: Google's for any
 * pair, DeepL's where it has both languages, and Papago's where one side is Chinese,
 * Japanese or Korean -- the languages it is strongest in -- and it has the other.
 *
 * Web addresses in a browser, where a page cannot know what is installed. Inside the
 * app each is then checked against the phone's own apps and opens the app where there
 * is one, and an iPhone with Apple's Translate is offered that too.
 * @param {string} from @param {string} to
 * @param {(key: string) => string} say  the reader's own catalogue: it is their hand on the phone
 */
export function translatorLinks(from, to, say) {
  /** @type {[string, string][]} */ const links = [
    ['board.openTranslator', `https://translate.google.com/?sl=${GOOGLE[from] ?? from}&tl=${GOOGLE[to] ?? to}&op=translate`],
  ];
  if (DEEPL.has(from) && DEEPL.has(to)) {
    links.push(['board.openDeepL', `https://www.deepl.com/translator#${DEEPL_CODE[from] ?? from}/${DEEPL_CODE[to] ?? to}/`]);
  }
  if ((EAST_ASIAN.has(from) || EAST_ASIAN.has(to)) && PAPAGO[from] && PAPAGO[to]) {
    links.push(['board.openPapago', `https://papago.naver.com/?sk=${PAPAGO[from]}&tk=${PAPAGO[to]}`]);
  }
  const p = document.createElement('p');
  p.className = 'board-links';
  /** @param {string} key @param {string} href */
  const link = (key, href) => {
    const a = document.createElement('a');
    a.className = 'btn';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = `${say(key)} \u2197`;
    return a;
  };
  for (const [key, href] of links) {
    const a = link(key, href);
    p.append(a);
    installedApp(TRANSLATOR_APPS[key](from, to)).then((app) => {
      if (app) a.addEventListener('click', (event) => { event.preventDefault(); openApp(app); });
    });
  }
  // No web page to fall back to, so drawn only once the phone says it has the app.
  installedApp(TRANSLATOR_APPS['board.openApple'](from, to)).then((app) => {
    if (!app) return;
    const a = link('board.openApple', app);
    a.addEventListener('click', (event) => { event.preventDefault(); openApp(app); });
    p.append(a);
  });
  return p;
}

/**
 * The listener's answers, over the question they are answering.
 *
 * The question stays on screen. Someone being asked "does this contain peanuts?"
 * should not have to remember the question while choosing between four answers, and
 * a reply board that replaces the question is a reply board that gets the wrong
 * answer.
 *
 * @param {HTMLElement} stage
 * @param {import('../core/conversation.js').ResolvedPhrase} question
 * @param {{id:string, phrase:import('../core/conversation.js').ResolvedPhrase, entry?:boolean}[]} answers
 * @param {object} config
 * @param {(id:string)=>void} config.onAnswer
 * @param {()=>void} config.onCancel
 * @param {string} config.closeLabel  in the listener's language
 * @param {import('../core/conversation.js').ColourRole} [config.colour]
 * @param {boolean} [config.turned]  the answers set sideways, as the sentence was
 * @param {(phrase:import('../core/conversation.js').ResolvedPhrase)=>SubLine[]} [config.sub]
 *   the lines each answer carries under its words, where the settings ask for them
 */
export function renderReply(stage, question, answers, { onAnswer, onCancel, closeLabel, colour, turned = false, sub }) {
  stage.replaceChildren();
  stage.hidden = false;
  stage.className = 'board-stage';
  // The answers are the stranger's to read, so they turn with the sentence.
  if (turned) stage.classList.add('board-stage-turned');
  // The question's own colour, so the answers read as part of the same exchange
  // rather than as a new screen that happens to have appeared.
  if (colour) stage.classList.add(`board-role-${colour}`);

  const asked = document.createElement('p');
  asked.className = 'board-asked';
  asked.textContent = question.listener.text;
  asked.lang = question.listener.lang;
  asked.dir = question.listener.dir;

  const list = document.createElement('div');
  list.className = 'board-answers';
  list.lang = question.listener.lang;
  list.dir = question.listener.dir;
  const count = new Intl.NumberFormat(question.listener.lang);
  for (const [k, { id, phrase, entry }] of answers.entries()) {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'board-answer';
    // In the listener's own digits, where their language has its own.
    const number = document.createElement('span');
    number.className = 'board-answer-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = count.format(k + 1);
    choice.append(number);
    // The one that opens a keypad is marked, because it is the only answer here
    // that does not answer anything by itself.
    if (entry) choice.classList.add('board-answer-entry');
    // The one that rejects the set is marked too: it is the door to the fuller
    // translator rather than an answer, and it is drawn dark so it reads as one.
    if (phrase.id === 'board-answers.none-of-these') choice.classList.add('board-answer-none');
    // The listener's own reading of their own answer -- including a quantity, which
    // is formatted from a number rather than stored as a sentence.
    //
    // **In its own element, because these are fitted now.** The size was a `clamp`
    // in `vw`, which is blind to how much text a cell holds and to how tall the
    // screen is: on a 740x360 phone held sideways it resolved to 33px and drew
    // `这里面没有我想说的` straight out through the bottom of its own button. The
    // grid has solved this since the first phone report; the answers were the one
    // surface still guessing.
    const label = document.createElement('span');
    label.className = 'board-answer-label';
    label.append(...blanked(phrase.listener.text), ...(sub ? subLines(sub(phrase)) : []));
    choice.append(label);
    choice.addEventListener('click', () => onAnswer(id));
    list.append(choice);
  }
  watchAnswers(list);

  // Cancelling claims no answer at all, which is a different thing from answering
  // "I don't know" -- and both have to be reachable, because a listener who will
  // not use the board is not the same as a listener who is unsure.
  // **Small, and in the corner.** It was a centred control the size of an answer,
  // which put a way *out* of the question among the ways to answer it -- and the
  // listener's eye goes to the middle. An arrow plus the word, at the lower inline
  // start, reads as "back" rather than as a thirteenth option. `inline-start`, not
  // left, so an Arabic or Hebrew board puts it under the edge that reader starts
  // from. Still the listener's language: they are the one pressing it.
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'board-back';
  close.lang = question.listener.lang;
  close.dir = question.listener.dir;
  const arrow = document.createElement('span');
  arrow.className = 'board-back-arrow';
  arrow.textContent = '\u2190';
  arrow.setAttribute('aria-hidden', 'true');
  close.append(arrow, document.createTextNode(` ${closeLabel}`));
  close.addEventListener('click', onCancel);

  stage.append(asked, list, close);
  /** @type {HTMLElement|null} */ (list.querySelector('button'))?.focus();
}

/** Put the stage away. @param {HTMLElement} stage */
export function clearStage(stage) {
  stage.hidden = true;
  stage.replaceChildren();
}

/**
 * Make the message as large as it can be without clipping.
 *
 * Browser text layout, not the print solver: this is a `<p>` in a box, and the sheet
 * engine's business is advance widths on paper. CSS does most of it through a
 * viewport-relative clamp; this only closes the gap when a long custom phrase would
 * otherwise overflow, and it stops at a floor rather than shrinking to fit.
 *
 * Below the floor the text scrolls, which is the honest failure: **nothing here may
 * clip, ellipsize or drop a word.** A message that loses its negation is worse than
 * a message that has to be scrolled, and by some distance.
 * @param {HTMLElement} text @param {HTMLElement} box
 */
export function fitMessage(text, box) {
  // Measured after the font that will draw it has arrived. A fit computed against a
  // fallback face is a fit against the wrong advance widths, and the correction
  // lands as a visible jump just as the reader starts reading.
  const run = () => {
    // Width and columns undone before measuring: a box narrowed to its own widest
    // line is a box that reports its own ink as the room available, which is the
    // measurement the width test exists to avoid.
    fullSize(text);
    text.style.fontSize = '';
    let size = Number.parseFloat(getComputedStyle(text).fontSize);
    // **Both axes, and the second one is the bug this was written to fix.** The test
    // used to be height alone, and with `overflow-wrap: anywhere` growing the text
    // never overflowed sideways -- the browser just broke a word instead. So the
    // loop happily grew until `supervisor` was set across two lines as
    // `supervis / or`, which is what a phone actually showed a stranger.
    //
    // Measuring against `normal` is what makes the width test mean something: with
    // any breaking allowed, an over-long word is silently absorbed and `scrollWidth`
    // never exceeds `clientWidth`. Forbidding it for the measurement lets the word
    // overflow, which is the signal to stop growing. The CSS keeps `break-word` for
    // the real render, so a word longer than the whole line still breaks rather than
    // running off the screen -- but only after the fitter has failed to avoid it.
    const fits = () => settle(text, box);
    // **It grows as well as shrinks.** The CSS clamp is in `vw`, which is the right
    // unit for not overflowing sideways and blind to the other axis -- so on a tall
    // phone a four-character message was set at 43px in 844px of screen. The whole
    // promise of this view is that the message is large enough to read from across a
    // room, and half of that is filling the height a width-based rule cannot see.
    //
    // Bounded walks in both directions rather than a binary search: from the clamp's
    // own value the answer is a handful of steps away, and a loop that cannot run
    // more than thirty times cannot become a frame-rate problem on a slow phone.
    if (fits()) {
      // **With a mark hanging, fitting is not monotone in size.** Whether the mark
      // stays on screen depends on how the lines happen to wrap: eight characters at
      // 63px wrap 4+4 and the full last line pushes the mark off, at 95px they wrap
      // 3+3+2 and the short last line leaves it room, at 110px it is 2+2+2+2 and off
      // again. Stopping at the first miss left that question at 58px. So while a mark
      // hangs the walk runs to the cap and keeps the largest size that fitted; with
      // nothing hanging the landscape is monotone and the first miss is the answer.
      const hanging = text.querySelector(':scope > .board-message-punct') !== null;
      const inline = () => text.classList.contains('board-punct-inline');
      let best = size;
      // The largest size at which the mark still hangs, kept apart: hanging is the
      // layout wanted, and a size the mark only fits inline at is taken over it
      // only for a clear gain -- `救命！` at 150 inline puts 命 half a glyph left of
      // 救, and at 123 hanging it is under it.
      let hung = inline() ? 0 : size;
      for (let i = 0; i < 30 && size < MAX_MESSAGE_PX; i += 1) {
        size = Math.min(MAX_MESSAGE_PX, size * 1.08);
        text.style.fontSize = `${size}px`;
        if (fits()) { best = size; if (!inline()) hung = size; continue; }
        if (!hanging) break;
      }
      if (hung >= best * 0.75) best = hung;
      text.style.fontSize = `${best}px`;
      // The layout state -- columns, whether the mark hangs -- is the last size
      // tried, not the best; one more pass sets it for the size that is kept.
      if (hanging) fits();
    } else {
      for (let i = 0; i < 30 && size > MIN_MESSAGE_PX; i += 1) {
        size = Math.max(MIN_MESSAGE_PX, size * 0.92);
        text.style.fontSize = `${size}px`;
        if (fits()) break;
      }
    }
    box.classList.toggle('board-message-scrolls', vertical(text)
      ? box.scrollWidth > box.clientWidth + 1 : box.scrollHeight > box.clientHeight + 1);
    alignColumns(text);
  };
  run();
  if (document.fonts?.status !== 'loaded') document.fonts?.ready.then(run);
}

/**
 * Lay the sentence out at its current size and say whether it fits the surface:
 * `fitMessage`'s test, and the one step `fitFoot` repeats at sizes below the
 * largest when it is looking for the size that leaves Reply a corner.
 * @param {HTMLElement} text @param {HTMLElement} box
 */
function settle(text, box) {
  const held = text.style.overflowWrap;
  text.style.overflowWrap = 'normal';
  // Height from the box that clips, width from the ink -- the same asymmetry
  // `widestLine` exists for, and for the same reason: no box metric on a
  // container-width element can report the word hanging out of it.
  // Width is measured on unconstrained lines, so the block is reset first --
  // `alignColumns` does that itself -- and the mark is measured *after* it, on
  // the layout the text will actually take. A square script's last line starts
  // at the block's left edge, not centred, which is further left than a centred
  // line and leaves the mark more room: judged against centred lines, an
  // eight-character question ending in `？` was refused every size above 58px
  // that the column layout would have carried at 120.
  fullSize(text);
  // The mark hangs unless this size proves it cannot; a size that set it inline
  // must not decide for the next one.
  text.classList.remove('board-punct-inline');
  // Overflow is checked along the block axis, which is across the screen when
  // the text is turned: the sentence must fit the surface both ways.
  const blocked = vertical(text)
    ? box.scrollWidth <= box.clientWidth : box.scrollHeight <= box.clientHeight;
  let ok = blocked && widestLine(text) <= lineRoom(text);
  if (ok) {
    alignColumns(text);
    ok = hangFits(text);
    // **A mark that cannot hang sits in the line instead.** A full-width `？` is
    // a whole em, and no margin is an em wide; refusing every size at which it
    // would not hang held a seven-glyph question to one line at 36px, when set
    // inline it wraps two to a line at 150. So the mark hangs where it can and
    // takes its place where it cannot, size by size.
    if (!ok && text.querySelector(':scope > .board-message-punct')) {
      text.classList.add('board-punct-inline');
      fullSize(text);
      ok = (vertical(text) ? box.scrollWidth <= box.clientWidth : box.scrollHeight <= box.clientHeight)
        && widestLine(text) <= lineRoom(text);
      if (ok) alignColumns(text); else text.classList.remove('board-punct-inline');
    }
  }
  text.style.overflowWrap = held;
  return ok;
}

/**
 * The keypad, for an answer the grid did not offer.
 *
 * **The question stays on screen throughout**, exactly as it does behind the answer
 * list — someone typing a number should not have to remember what they are
 * answering. Confirm and Cancel are both present and both say what they do; cancel
 * goes back to the answers, because a listener who opened this by mistake wanted the
 * list they were just looking at.
 *
 * What is confirmed is a **structured quantity**, never a string. The owner's reading
 * of it is formatted from that value in their own language, so the two sides cannot
 * drift and no wording has to exist for it in any of the fifty-one.
 *
 * **Four keypads, because there are four things a number can be here.** *How long*
 * is a duration and needs its unit chosen; *when* is a time of day, which the
 * platform's own picker already knows how to ask for in the reader's convention; a
 * bare *count* is a platform number or a how-many; and a *price* needs its currency
 * chosen -- the ones of the countries that speak the listener's language first, and
 * every other in a menu behind them. The clock and the count were the gap every tree
 * audit found independently — with only a duration to offer, a board asked "what
 * time does it open?" and had nowhere to put "ten".
 *
 * `check` both validates and parses, and hands back the value it parsed. The view
 * used to re-derive it from the raw string after `check` had already done the work,
 * which is two parsers to keep agreeing about what a number is.
 *
 * @param {HTMLElement} stage
 * @param {import('../core/conversation.js').ResolvedPhrase} question
 * @param {object} config
 * @param {'duration'|'clock'|'count'|'price'} config.kind  which keypad
 * @param {(value:import('../core/quantity.js').Quantity)=>void} config.onConfirm
 * @param {()=>void} config.onCancel
 * @param {(raw:string, choice:string) =>
 *   {value:import('../core/quantity.js').Quantity, said:string}|null} config.check
 *   `choice` is the unit a duration is in, or the currency a price is in
 * @param {Record<string,string>} config.words  labels, in the listener's language
 * @param {{shown:{code:string, label:string}[], more:{code:string, label:string}[]}} [config.currencies]
 *   for a price: the listener's own currencies, and every other
 * @param {boolean} [config.turned]  set sideways, as the sentence and the answers are
 * @param {import('../core/conversation.js').ColourRole} [config.colour]
 */
export function renderEntry(stage, question,
  { kind = 'duration', onConfirm, onCancel, check, words, colour, turned = false, currencies }) {
  stage.replaceChildren();
  stage.hidden = false;
  stage.className = 'board-stage board-stage-entry';
  if (turned) stage.classList.add('board-stage-turned');
  if (colour) stage.classList.add(`board-role-${colour}`);

  const asked = document.createElement('p');
  asked.className = 'board-asked';
  asked.textContent = question.listener.text;
  asked.lang = question.listener.lang;
  asked.dir = question.listener.dir;

  const amount = document.createElement('input');
  if (kind === 'clock') {
    // **The platform's own picker, deliberately.** It hands back one unambiguous
    // `HH:MM` whatever it displayed, and it is the control this device always shows
    // for a time. Two text fields would be a worse control in every locale and a
    // differently worse one in each.
    //
    // Honest limit: a browser draws this in the *device's* convention, not in the
    // one named by `lang` -- so a Mandarin listener on an English phone gets a
    // twelve-hour picker. The preview underneath is formatted in the listener's own
    // language, which is where the convention that matters is shown, and the value
    // crossing back carries no convention at all.
    amount.type = 'time';
  } else {
    // `inputmode` rather than `type="number"`, which brings spinners nobody wants on
    // a phone and a locale-dependent parse. The value is validated as digits anyway.
    amount.type = 'text';
    amount.inputMode = 'numeric';
  }
  amount.className = 'board-entry-amount';
  if (kind === 'price') amount.inputMode = 'decimal';
  amount.setAttribute('aria-label', kind === 'clock' ? words.time
    : kind === 'count' || kind === 'price' ? words.number : words.amount);

  // **What the number is in**: a unit for a duration, a currency for a price -- one
  // choice of a few, the one in force marked, and the menu of the rest behind it
  // where a price has more currencies than a row can hold.
  const units = document.createElement('div');
  units.className = 'board-entry-units';
  units.setAttribute('role', 'group');
  units.setAttribute('aria-label', kind === 'price' ? words.currency : words.unit);
  const options = kind === 'price'
    ? /** @type {NonNullable<typeof currencies>} */ (currencies).shown
    : /** @type {const} */ (['minute', 'hour', 'day']).map((code) => ({ code, label: words[code] }));
  let choice = options[0].code;
  /** @param {{code:string, label:string}} option */
  const unitButton = (option) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'board-entry-unit';
    b.textContent = option.label;
    b.dataset.unit = option.code;
    b.addEventListener('click', () => choose(option));
    return b;
  };
  /** @param {{code:string, label:string}} option */
  const choose = (option) => {
    choice = option.code;
    // A currency from the menu takes its place in the row, so what is in force is
    // always one of the buttons on screen.
    if (![...units.children].some((b) => /** @type {HTMLElement} */ (b).dataset.unit === option.code)) {
      units.insertBefore(unitButton(option), more);
    }
    for (const b of /** @type {HTMLElement[]} */ ([...units.children])) {
      b.classList.toggle('board-entry-unit-on', b.dataset.unit === choice);
    }
    sync();
  };
  units.append(...options.map(unitButton));
  const more = document.createElement('button');
  if (kind === 'price' && currencies?.more.length) {
    more.type = 'button';
    more.className = 'board-entry-unit board-entry-more';
    more.textContent = '\u2026';
    more.setAttribute('aria-label', words.moreCurrencies);
    more.addEventListener('click', () => openBoardMenu(more, currencies.more.map((option) => ({
      label: option.label, current: option.code === choice, run: () => choose(option),
    }))));
    units.append(more);
  }
  /** @type {HTMLElement} */ (units.firstElementChild).classList.add('board-entry-unit-on');

  // The exact text the owner will be shown, updating as it is typed. The same rule
  // the custom-phrase editor follows: a preview that is not the thing itself has
  // misled whoever read it.
  const preview = document.createElement('p');
  preview.className = 'board-entry-preview';
  preview.lang = question.listener.lang;
  preview.dir = question.listener.dir;

  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.className = 'board-control board-entry-confirm';
  confirm.textContent = words.confirm;

  const sync = () => {
    const read = check(amount.value, choice);
    preview.textContent = read?.said ?? words.invalid;
    preview.classList.toggle('board-entry-preview-empty', !read);
    confirm.disabled = !read;
  };
  amount.addEventListener('input', sync);
  sync();

  confirm.addEventListener('click', () => {
    const read = check(amount.value, choice);
    if (read) onConfirm(read.value);
  });
  // Enter confirms, which is what a numeric keypad's own key will send.
  amount.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !confirm.disabled) confirm.click();
  });

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'board-control board-close';
  cancel.textContent = words.cancel;
  cancel.addEventListener('click', onCancel);

  const row = document.createElement('div');
  row.className = 'board-entry-row';
  row.lang = question.listener.lang;
  row.dir = question.listener.dir;
  // A unit is a question only a duration and a price have: a time of day and a bare
  // number are each one thing, and three greyed buttons beside them would be furniture.
  row.append(amount, ...(kind === 'duration' || kind === 'price' ? [units] : []));

  const actions = document.createElement('div');
  actions.className = 'board-controls';
  actions.append(cancel, confirm);

  stage.append(asked, row, preview, actions);
  amount.focus();
}
