// The conversation board in a browser.
//
// `tests/conversation.test.mjs` already pins every row of the navigation table
// against the reducer, so this file has a narrower job: prove the DOM dispatches
// those actions, that a tap lands where a tap should, and that the page does not
// drag the typesetting engine along to show a sentence.

import { test, expect } from '@playwright/test';

const BOARD = '/conversation.html?target=zh-Hans&source=en&board=spa';

/** Dismiss a message by tapping its surface in a corner: Reply is drawn inside the surface
 * now, grouped with the sentence at its middle, so a click at the centre can land on Reply.
 * @param {import('@playwright/test').Page} page */
const dismiss = (page) => page.locator('.board-message').click({ position: { x: 12, y: 12 } });

/**
 * The controls that are part of the exchange, which is Speak and Reply.
 *
 * The turn control shares their row and is not one of them: it is always present and
 * it is about how the screen is drawn rather than about what is being said, so every
 * test that means "the button the listener presses" has to say so.
 */
const EXCHANGE = '.board-reply';

/** @param {import('@playwright/test').Page} page */
async function board(page) {
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
}

test('one tap shows the whole message, and one tap puts it away', async ({ page }) => {
  await board(page);
  // B01: no confirmation, no intermediate page.
  await page.locator('[data-button="hurts"]').click();
  const surface = page.locator('.board-message');
  await expect(surface).toBeVisible();

  // The listener's language is the big text, and it is the listener's own script --
  // not a romanisation, not the owner's wording.
  const big = page.locator('.board-message-text');
  await expect(big).toHaveAttribute('lang', 'zh-Hans');
  expect(await big.textContent()).toMatch(/\p{Script=Han}/u);
  // The owner's own wording is present but secondary, as a confirmation that the
  // right button was pressed. The language is on the span rather than the paragraph
  // because that line can now carry three of them -- the meaning, the romanisation
  // and the IPA -- and they are not all in the same one.
  await expect(page.locator('.board-message-gloss .gloss-own')).toHaveAttribute('lang', 'en');

  // B05: no visible Back control and no instruction paragraph on the message.
  await expect(page.locator('.board-stage .board-up')).toHaveCount(0);
  const stageText = await page.locator('.board-stage').innerText();
  expect(stageText.toLowerCase()).not.toMatch(/tap (anywhere|here|to)/);

  // B02: the surface itself, text included, is the way back.
  await big.click();
  await expect(surface).toHaveCount(0);
  await expect(page.locator('.board-cell').first()).toBeVisible();
});

test('the opening tap cannot also dismiss the message', async ({ page }) => {
  // B03, and the reason the reducer ignores a second `open`: the click that opened
  // the message must not reach a listener that closes it. Ten in a row, because the
  // failure is a race and one pass proves little.
  await board(page);
  for (let i = 0; i < 10; i += 1) {
    await page.locator('[data-button="pause"]').click();
    await expect(page.locator('.board-message')).toBeVisible();
    await dismiss(page);
    await expect(page.locator('.board-message')).toHaveCount(0);
  }
});

test('a message opened from a submenu returns to that submenu', async ({ page }) => {
  // The one hard navigation requirement. Returning to the board's root instead
  // would make a submenu unusable for more than one message.
  await board(page);
  await page.locator('[data-button="focus"]').click();
  await expect(page.locator('[data-button="shoulders"]')).toBeVisible();
  await page.locator('[data-button="shoulders"]').click();
  await dismiss(page);
  // Back on the child grid, not the root: the body areas are still on screen.
  await expect(page.locator('[data-button="shoulders"]')).toBeVisible();
  await expect(page.locator('[data-button="hurts"]')).toHaveCount(0);
  // And the parent control is offered here, where a Back *is* wanted.
  await expect(page.locator('#board-up')).toBeVisible();
  await page.locator('#board-up').click();
  await expect(page.locator('[data-button="hurts"]')).toBeVisible();
  // At the root the control stays, because the root has a parent now: the topic
  // list. It used to vanish here, which left a board with no way out of itself.
  await expect(page.locator('#board-up')).toBeVisible();
  await expect(page.locator('#board-up')).toHaveAttribute('aria-label', 'All topics');
});

test('the buttons stay where they were put', async ({ page }) => {
  // B06. Nothing reorders by use, and coming back from a message must not shuffle
  // the grid under someone who has learned where a button is.
  await board(page);
  const order = () => page.locator('.board-cell').evaluateAll(
    (ns) => ns.map((n) => n.getAttribute('data-button')),
  );
  const before = await order();
  for (const id of ['hurts', 'stop', 'hurts', 'hurts', 'pause']) {
    await page.locator(`[data-button="${id}"]`).click();
    await dismiss(page);
  }
  expect(await order()).toEqual(before);
});

test('keyboard and focus work without any visible instruction', async ({ page }) => {
  // B14. Escape is an alternative route out, not a control added to the message,
  // and dismissing returns focus to the cell that opened it -- on a grid of
  // near-identical cells, landing at the top means counting from the start again.
  await board(page);
  await page.locator('[data-button="gentler"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.board-message')).toBeVisible();
  // The surface's accessible name carries the return action for a screen reader.
  await expect(page.locator('.board-message')).toHaveAttribute('aria-label', /close/i);
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-message')).toHaveCount(0);
  await expect(page.locator('[data-button="gentler"]')).toBeFocused();
});

test('showing a phrase does not load the solver, fontkit or pdf-lib', async ({ page }) => {
  // B17 and C2's closing requirement, asked of the network rather than of the
  // import graph: a board is a view over language content, not a small sheet.
  /** @type {string[]} */ const fetched = [];
  page.on('request', (r) => { if (/\.(js|mjs)$/.test(r.url())) fetched.push(r.url()); });
  await board(page);
  await page.locator('[data-button="hurts"]').click();
  await expect(page.locator('.board-message')).toBeVisible();
  const names = fetched.map((u) => u.replace(/.*:\d+\//, ''));
  // The walk has to have walked: an empty list would pass every assertion below.
  expect(names).toContain('ui/conversation.js');
  expect(names.filter((n) => /fontkit|pdf-lib|core\/solve|render\//.test(n))).toEqual([]);
});

test('a message with no answers offers no reply, and gaps are reported', async ({ page }) => {
  // B08. There is no reply screen after every statement: the control appears only on
  // a message that has answers, and "it hurts here" is not a question. Replies are on
  // by default now -- while they were behind `?replies=1` the tint and the ↩ mark that
  // promise an answer were decorating cells that behaved like every other one.
  await board(page);
  // `please stop` rather than `it hurts here`: the reply-set audit gave the latter an
  // answer space, and a therapist answering "which area do you mean?" is the point of
  // that change. Stopping is an instruction with nothing to say back to it.
  await page.locator('[data-button="stop"]').click();
  // The row itself is always there -- the turn control is in it -- so what is
  // asserted is that nothing in the *exchange* is offered on a message that cannot
  // be answered and cannot be spoken.
  await expect(page.locator(EXCHANGE))
    .toHaveCount(0);
  // B16: nothing on this board is unavailable for en/zh-Hans, so no warning.
  await expect(page.locator('#board-status')).toBeEmpty();
});

test('a name is answered with a name: its blank drawn to fill, and no yes or no', async ({ page }) => {
  // "What is your name?" once offered yes, no and "One more time, please?" -- a set
  // written for another question. The listener gives their name into a blank, drawn as
  // a space to fill rather than braces, or declines.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro&screen=about');
  await page.locator('[data-button="yourname"]').click();
  await page.locator('.board-reply').click();
  const answers = page.locator('.board-answer');
  await expect(answers).toHaveCount(3);
  await expect(answers.first().locator('.board-blank')).toHaveCount(1);
  await expect(page.locator('.board-answers')).not.toContainText('{}');
  await expect(page.locator('.board-answers')).not.toContainText('是');
  await answers.first().click();
  const said = page.locator('.board-message-text');
  await expect(said).toContainText('My name is');
  await expect(said.locator('.board-blank')).toHaveCount(1);
  await expect(said).not.toContainText('{}');
});

test('the taxi screen is for someone already in the taxi', async ({ page }) => {
  // Where to turn, rather than calling a taxi or asking where to be picked up.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  for (const id of ['straight', 'left', 'right', 'uturn', 'stophere']) {
    await expect(page.locator(`[data-button="${id}"]`)).toBeVisible();
  }
  for (const id of ['calltaxi', 'meter', 'pickup']) await expect(page.locator(`[data-button="${id}"]`)).toHaveCount(0);
  await expect(page.locator('[data-button="uturn"]')).toContainText('Please turn around');
});

test('a board refuses a language it cannot say, and names it', async ({ page }) => {
  // A board needs text on *both* sides, so one whose phrases have no Quenya is not a
  // board for a Quenya listener -- better a clear refusal than letting every button
  // resolve to nothing and reporting ten unavailable phrases, which is true and
  // tells the reader nothing.
  //
  // It names the **language**, not the pairs it does serve. That list used to be one
  // pair; it is computed from the corpus now and is most of a fifty-three-language
  // registry, which is not something a reader can act on.
  await page.goto('/conversation.html?target=qya&source=en&board=spa');
  const shown = page.locator('body');
  await expect(shown).toContainText(/does not have every phrase it needs/i);
  await expect(shown).toContainText('Quenya');
  await expect(page.locator('.board-cell')).toHaveCount(0);

  // ...and the topic list simply does not offer it, which is the path a reader
  // actually takes: a board they cannot use is absent rather than broken.
  await page.goto('/conversation.html?target=qya&source=en');
  await expect(page.locator('#board-title')).toHaveText('Context');
  // No cell at all; the plus in the footer still makes a context of the reader's own,
  // which any pair can have: its sentences are theirs to write.
  await expect(page.locator('.board-cell')).toHaveCount(0);
  await expect(page.locator('#board-add-bar')).toBeVisible();
  await expect(page.locator('#board-status')).not.toBeEmpty();
});

test('an unavailable button is drawn in place, not removed', async ({ page }) => {
  // B16's other half, and a unit test of a DOM function rather than of the page:
  // when the corpus cannot supply one phrase the cell must stay where it is and go
  // dim. A grid that closes a gap is a grid whose buttons have moved, and someone
  // who has learned that "stop" is bottom-left must still find it bottom-left.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const drawn = await page.evaluate(async () => {
    const { renderGrid } = await import('/ui/conversation-view.js');
    const root = document.createElement('div');
    document.body.append(root);
    renderGrid(root, {
      buttons: [
        { id: 'a', kind: 'message' },
        { id: 'gone', kind: 'message' },
        { id: 'c', kind: 'message' },
      ],
    }, {
      lang: 'en',
      label: (b) => b.id,
      available: (b) => b.id !== 'gone',
      onPick: () => {},
    });
    return [...root.querySelectorAll('button')].map((n) => ({
      id: n.dataset.button, off: n.disabled,
    }));
  });
  // All three, in the author's order, with the middle one disabled in place.
  expect(drawn).toEqual([
    { id: 'a', off: false },
    { id: 'gone', off: true },
    { id: 'c', off: false },
  ]);
});

// --- replies (C3) -----------------------------------------------------------

/** The same board with the two-way interaction switched on. */
const REPLIES = `${BOARD}&replies=1`;

test('a reply is offered only where there are answers, and only when asked for', async ({ page }) => {
  await page.goto(REPLIES);
  await expect(page.locator('.board-cell').first()).toBeVisible();

  // B08's other half. `avoid` carries a reply set; `stop` does not, and a board must
  // not put a Reply control on every statement.
  await page.locator('[data-button="stop"]').click();
  await expect(page.locator(EXCHANGE))
    .toHaveCount(0);
  await dismiss(page);

  await page.locator('[data-button="avoid"]').click();
  const reply = page.locator(EXCHANGE);
  await expect(reply).toHaveCount(1);
  // The listener reads this one too, so it is in their language and not the owner's.
  await expect(reply).toHaveText(/\p{Script=Han}/u);
  // ...and it is still just a message until someone presses it. No forced reply
  // screen after a statement.
  await expect(page.locator('.board-answers')).toHaveCount(0);
});

test('the answers are the listener\'s, and the chosen one comes back as the owner\'s', async ({ page }) => {
  // B09. The question stays on screen while the answers are offered, because
  // somebody choosing between six answers should not have to remember what was
  // asked.
  await page.goto(REPLIES);
  await page.locator('[data-button="avoid"]').click();
  const asked = await page.locator('.board-message-text').textContent();
  await page.locator(EXCHANGE).click();

  await expect(page.locator('.board-answers')).toBeVisible();
  await expect(page.locator('.board-answer')).toHaveCount(6);
  await expect(page.locator('.board-asked')).toHaveText(asked ?? '');
  // Every answer is in the listener's language and carries their direction.
  await expect(page.locator('.board-answers')).toHaveAttribute('lang', 'zh-Hans');
  for (const text of await page.locator('.board-answer').allTextContents()) {
    expect(text, 'an answer the listener cannot read').toMatch(/\p{Script=Han}/u);
  }

  // Choosing one shows it to the owner, in the owner's language, large.
  await page.locator('.board-answer').first().click();
  const back = page.locator('.board-message-text');
  await expect(back).toHaveAttribute('lang', 'en');
  await expect(back).toContainText(/avoid/i);
  // The presentation reverses; the meaning and whose sentence it is do not.
  await expect(page.locator('.board-message-gloss .gloss-own')).toHaveAttribute('lang', 'zh-Hans');
  // An incoming answer is tinted, so the owner can see at a glance that this is the
  // reply and not something they said.
  await expect(page.locator('.board-stage')).toHaveClass(/board-stage-incoming/);
});

test('an uncertain answer and a rejection are both reachable, and say what they say', async ({ page }) => {
  // B10. "None of these" must show *that* meaning rather than inventing a
  // substantive answer, and it must not launch anything.
  await page.goto(REPLIES);
  await page.locator('[data-button="avoid"]').click();
  await page.locator(EXCHANGE).click();
  const answers = await page.locator('.board-answer').allTextContents();
  // One answer admits uncertainty and one rejects the set. Both are requirements of
  // the specification, not decoration.
  expect(answers.some((a) => a.includes('不确定')), `no uncertain answer in ${answers}`).toBe(true);

  await page.locator('.board-answer').last().click();
  await expect(page.locator('.board-message-text')).toContainText(/none of these/i);
  // The fuller translators, from the stranger's language into the owner's: Google for
  // any pair, DeepL where it has both, Papago where one side is Chinese, Japanese or
  // Korean and it has the other.
  const links = page.locator('.board-links a');
  await expect(links).toHaveCount(3);
  expect(await links.evaluateAll((as) => as.map((a) => new URL(/** @type {HTMLAnchorElement} */ (a).href).hostname)))
    .toEqual(['translate.google.com', 'www.deepl.com', 'papago.naver.com']);
  // ...and it is an answer like any other: one tap returns to the owner's grid.
  await dismiss(page);
  await expect(page.locator('[data-button="avoid"]')).toBeVisible();
});

test('cancelling a reply claims no answer and goes back to the question', async ({ page }) => {
  await page.goto(REPLIES);
  await page.locator('[data-button="avoid"]').click();
  const asked = await page.locator('.board-message-text').textContent();
  await page.locator(EXCHANGE).click();
  await expect(page.locator('.board-answers')).toBeVisible();

  // The way back is the listener's control, so it is in the listener's language --
  // small and in the corner, not centred among the answers.
  const close = page.locator('.board-back');
  await expect(close).toHaveAttribute('lang', 'zh-Hans');
  // ...and actually *in* it. The attribute alone passed while the button said
  // "Close", because the listener's catalogue had no such key and fell back to
  // English -- which is the designed fallback and exactly wrong on the one surface
  // the listener has to read.
  await expect(close).toHaveText(/\p{Script=Han}/u);
  await close.click();
  // Back to the question, not to the grid: cancelling is "I have not answered", not
  // "we are done".
  await expect(page.locator('.board-message-text')).toHaveText(asked ?? '');
  await expect(page.locator('.board-answers')).toHaveCount(0);
  // Escape does the same thing, one view at a time.
  await page.locator(EXCHANGE).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.board-message-text')).toHaveText(asked ?? '');
});

test('the listener never changes what language the owner reads', async ({ page }) => {
  // B11, and the reason `loadCatalogue` exists. The reply surface is drawn from the
  // listener's catalogue; if it went through `loadUiLanguage` it would move the
  // owner's own preference and flip the document's direction under them.
  await page.goto(REPLIES);
  // After the board is up, not after `goto`: the bootstrap sets `lang` and `dir`
  // asynchronously, so a baseline taken too early records the empty document and the
  // test then "catches" its own race instead of a regression.
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const before = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    saved: localStorage.getItem('plg.reader'),
  }));
  await page.locator('[data-button="avoid"]').click();
  await page.locator(EXCHANGE).click();
  await page.locator('.board-answer').nth(1).click();
  await expect(page.locator('.board-message-text')).toBeVisible();
  expect(await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    saved: localStorage.getItem('plg.reader'),
  }))).toEqual(before);
});

// --- colour coding and legibility -------------------------------------------

/** Relative luminance, for asking whether white type can sit on a colour. */
const LUMA = `(css) => {
  const [r, g, b] = css.match(/\\d+/g).map(Number).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}`;

test('every grid label has real contrast against its own cell', async ({ page }) => {
  // **This began as "white type is never on a light background", and the grid it was
  // written for is gone.** The cells were five saturated fills with white type; they
  // are neutral with dark type now, so that assertion would pass by finding no white
  // text at all. The question underneath it is the one that survives: can the label
  // be read? So it measures the contrast ratio, at rest and hovered, which also
  // still catches the original bug -- `style.css` has
  // `button:hover { background: var(--surface) }` at a specificity above a bare
  // `.board-cell`, and a cell that changes colour under the pointer is exactly how
  // white-on-white happened twice.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();

  const ratio = `(fg, bg) => {
    const lum = (css) => {
      const [r, g, b] = css.match(/\\d+/g).map(Number).map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const a = lum(fg); const b2 = lum(bg);
    return (Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05);
  }`;

  const cells = page.locator('.board-cell');
  for (let i = 0; i < await cells.count(); i += 1) {
    for (const when of ['at rest', 'hovered']) {
      if (when === 'hovered') await cells.nth(i).hover();
      const { fg, bg } = await cells.nth(i).evaluate((n) => ({
        fg: getComputedStyle(n).color, bg: getComputedStyle(n).backgroundColor,
      }));
      const got = await page.evaluate(([f, b, fn]) => eval(fn)(f, b), [fg, bg, ratio]);
      // 4.5:1 is the ordinary-text threshold. These are large, so it is stricter
      // than it has to be -- which is the right side to be wrong on for a label
      // someone reads face down in a dim room.
      expect(got, `cell ${i} ${when}: ${fg} on ${bg}`).toBeGreaterThan(4.5);
    }
  }

  // The full-screen message keeps its colour and its white type, so the original
  // form of this check still applies there.
  await page.locator('[data-button="stop"]').click();
  const stage = page.locator('.board-stage');
  const { fg, bg } = await stage.evaluate((n) => ({
    fg: getComputedStyle(/** @type {HTMLElement} */ (n.querySelector('.board-message-text'))).color,
    bg: getComputedStyle(n).backgroundColor,
  }));
  expect(await page.evaluate(([f, b, fn]) => eval(fn)(f, b), [fg, bg, ratio])).toBeGreaterThan(4.5);
});

test('a label is as large as its own cell allows, and is never broken mid-word', async ({ page }) => {
  // At a phone width, where the cells are small enough that the answer differs
  // between labels. On a desktop the grid is wide and every label reaches the
  // ceiling, which would make the comparison below vacuous.
  await page.setViewportSize({ width: 390, height: 844 });
  // Each cell answers for itself: a short label has no reason to wear the size a
  // long one was forced down to. And the fitter measures with normal wrapping, so a
  // size that would split a word counts as too big -- `overflow-wrap: anywhere` lets
  // *any* size "fit", which is how "Comfort" came to be set at the ceiling and drawn
  // as "Comfor / t".
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const seen = await page.locator('.board-cell-label').evaluateAll((ns) => ns.map((n) => {
    const cell = /** @type {HTMLElement} */ (n.parentElement);
    const box = getComputedStyle(cell);
    const room = {
      h: cell.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom),
      w: cell.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight),
    };
    return {
      text: n.textContent ?? '',
      px: parseFloat(getComputedStyle(n).fontSize),
      overflows: n.scrollHeight > room.h + 1 || n.scrollWidth > room.w + 1,
    };
  }));
  expect(seen.length).toBeGreaterThan(5);
  for (const cell of seen) {
    // Nothing spills, and nothing is below the floor at which a label stops being
    // readable at arm's length.
    expect(cell.overflows, `"${cell.text}" overflows its cell`).toBe(false);
    expect(cell.px, `"${cell.text}" is ${cell.px}px`).toBeGreaterThanOrEqual(12);
  }
  // The sizes genuinely differ, which is the whole point -- one global size would
  // make every short label as small as the longest one.
  expect(new Set(seen.map((c) => Math.round(c.px))).size).toBeGreaterThan(1);
  // The shortest label is set larger than the longest.
  const byLength = [...seen].sort((a, b) => a.text.length - b.text.length);
  expect(byLength[0].px).toBeGreaterThan(byLength.at(-1)?.px ?? 0);
});

test('a message that can be answered is marked, not only tinted', async ({ page }) => {
  // Colour alone excludes roughly one man in twelve and washes out in sunlight, and
  // this is the distinction that changes what happens after the tap.
  await page.goto(`${BOARD}&replies=1`);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const asks = page.locator('[data-button="avoid"]');
  await expect(asks).toHaveClass(/board-cell-asks/);
  await expect(asks.locator('.board-cell-mark')).toHaveCount(1);
  // ...and a show-only message has neither.
  const shows = page.locator('[data-button="stop"]');
  await expect(shows).not.toHaveClass(/board-cell-asks/);
  await expect(shows.locator('.board-cell-mark')).toHaveCount(0);
  // A submenu is still recognisable as neither.
  await expect(page.locator('[data-button="focus"]')).toHaveClass(/board-cell-more/);
});

test('a message wears the colour of the button that opened it', async ({ page }) => {
  // That is what makes it coding rather than decoration: the owner can see they
  // pressed the right one without reading their own language back off the screen.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  // **The grid no longer wears these colours and the message still does.** The cells
  // went neutral so the labels could have the contrast; the full-screen message kept
  // its role colour, because there it is the only thing on screen and has no label
  // to compete with. So the colour is read off the stage, not off the cell.
  /** @type {Set<string>} */ const seen = new Set();
  for (const [id, role] of [['stop', 'alert'], ['gentler', 'comm'], ['avoid', 'money']]) {
    await page.locator(`[data-button="${id}"]`).click();
    const stage = page.locator('.board-stage');
    await expect(stage).toHaveClass(new RegExp(`board-role-${role}`));
    seen.add(await stage.evaluate((n) => getComputedStyle(n).backgroundColor));
    await dismiss(page);
  }
  // Three roles, three different colours -- not one class applied three times.
  expect(seen.size).toBe(3);
});

test('a submenu says its prompt once, and the buttons finish it', async ({ page }) => {
  // Four cells reading "Please focus on my shoulders / my back / ..." spend most of
  // a small screen on the words that do not vary. The prompt is owner-language
  // presentation only -- the listener still gets one complete idiomatic sentence,
  // which the last assertion here is the guard for.
  await page.goto(BOARD);
  await page.locator('[data-button="focus"]').click();
  await expect(page.locator('.board-grid-title')).toHaveText(/focus on/i);
  // Said once, not per button.
  for (const label of await page.locator('[data-button^="my"], .board-cell').allTextContents()) {
    expect(label.toLowerCase()).not.toContain('focus on');
  }
  await expect(page.locator('[data-button="shoulders"]')).toHaveText('my shoulders');

  // ...and the listener is shown the whole sentence, not the fragment.
  await page.locator('[data-button="shoulders"]').click();
  const shown = await page.locator('.board-message-text').textContent();
  expect((shown ?? '').length).toBeGreaterThan(4);
  expect(shown).toMatch(/\p{Script=Han}/u);
});

test('the way back does not look like something you are saying', async ({ page }) => {
  // It sits among coloured buttons that are all things to show a stranger, so the
  // one control that is not must read as chrome: grey, arrowed, and big enough to
  // hit without looking.
  await page.goto(BOARD);
  await page.locator('[data-button="focus"]').click();
  const up = page.locator('#board-up');
  await expect(up).toBeVisible();
  await expect(up).toContainText('←');
  const box = await up.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  const { bg, fg } = await up.evaluate((n) => ({
    bg: getComputedStyle(n).backgroundColor, fg: getComputedStyle(n).color,
  }));
  // Chrome, not type: the filled grey button this used to be became an outlined
  // square when the bar went to one row, so what is checked is that the arrow is
  // drawn in the muted grey rather than in white on a colour.
  expect(fg).not.toMatch(/255,\s*255,\s*255/);
  // Grey, and not one of the five role colours a substantive button wears.
  const roles = await page.locator('.board-cell').evaluateAll(
    (ns) => ns.map((n) => getComputedStyle(n).backgroundColor),
  );
  expect(roles).not.toContain(bg);
});

// --- the owner's own buttons (C4) -------------------------------------------

/**
 * Reach one of the owner's two controls, which now live behind the three bars.
 *
 * Two named buttons cost the bar a second row on a phone, and the row they cost was
 * the one the topic needed -- so the test reaches them the way a reader does.
 * @param {import('@playwright/test').Page} page @param {string} name
 */
async function fromMenu(page, name) {
  // Two controls now, not a menu of two: the plus opens the editor, the bars open
  // Settings. The name says which.
  await page.locator(name === 'Edit buttons' ? '#board-add-bar' : '#site-menu').click();
}

/** @param {import('@playwright/test').Page} page */
async function addOwn(page, label, own, theirs) {
  await fromMenu(page, 'Edit buttons');
  const box = page.locator('.board-editor');
  await expect(box).toBeVisible();
  const fields = box.locator('.board-editor-field input');
  await fields.nth(0).fill(label);
  await fields.nth(1).fill(own);
  if (theirs !== undefined) await fields.nth(2).fill(theirs);
  await box.getByRole('button', { name: 'Save', exact: true }).click();
  return box;
}

// **Cleared once, not on every navigation.** `addInitScript` runs again on each
// `goto` and each `reload`, so clearing storage there wipes what the test just
// wrote the moment it reloads -- which is exactly what the persistence tests below
// are for, and both of them passed alone and failed together until this was found.
test.beforeEach(async ({ page }) => {
  await page.goto(BOARD);
  await page.evaluate(() => localStorage.clear());
});

test('a screen of your own holds buttons, and what is on it travels as a file', async ({ page }) => {
  // A tree is screens of the reader's own: added like a button, opened like the
  // board's submenus, filled by pressing the plus once inside.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-add-bar').click();
  const box = page.locator('.board-editor');
  await box.locator('.board-editor-screen input').fill('Allergies');
  await box.locator('.board-editor-screen button').click();
  await expect(box.locator('.board-editor-list li')).toHaveCount(1);
  await expect(box.locator('.board-editor-list li')).toContainText('buttons: 0');
  await box.locator('.dialog-head .speaker-close').click();

  const opener = page.locator('.board-cell', { hasText: 'Allergies' });
  await expect(opener).toHaveClass(/board-cell-more/);
  await opener.click();
  await expect(page.locator('.board-grid-title')).toHaveText('Allergies');
  // Empty, it offers only its first button: the dashed plus that opens the editor.
  await expect(page.locator('.board-cell')).toHaveCount(1);
  await expect(page.locator('.board-cell-add')).toHaveCount(1);
  await addOwn(page, 'no peanuts', 'No peanuts, please', '请不要放花生');
  await page.locator('dialog.board-editor .dialog-head .speaker-close').click();
  await expect(page.locator('.board-cell')).toHaveCount(1);
  await page.locator('.board-cell').click();
  await expect(page.locator('.board-message-text')).toHaveText('请不要放花生');
  await dismiss(page);

  // Up to the board, and the screen says what it holds.
  await page.locator('#board-up').click();
  await page.locator('#board-add-bar').click();
  await expect(box.locator('.board-editor-list li')).toContainText('buttons: 1');
  // Saved as a file from the board's root: the screen and the button inside it.
  const saving = page.waitForEvent('download');
  await box.getByRole('button', { name: 'Save these buttons' }).click();
  const file = await saving;
  const written = JSON.parse(await (await import('node:fs/promises')).readFile(/** @type {string} */ (await file.path()), 'utf8'));
  expect(written.kind).toBe('wanderwart-buttons');
  expect(Object.keys(written.phrases)).toHaveLength(2);

  // Loaded back onto the same screen, it adds a second copy under new ids -- and a
  // file for another pair is refused with nothing changed.
  await box.locator('.board-editor-transfer input[type=file]').setInputFiles(/** @type {string} */ (await file.path()));
  await expect(box.locator('[role=status]')).toContainText('Buttons and screens added: 2');
  await expect(box.locator('.board-editor-list li')).toHaveCount(2);
  await box.locator('.board-editor-transfer input[type=file]').setInputFiles({
    name: 'other.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...written, pair: 'ja__en' })),
  });
  await expect(box.locator('[role=status]')).toContainText('written for ja__en');
  await expect(box.locator('.board-editor-list li')).toHaveCount(2);

  // Deleting a screen takes its buttons with it.
  page.once('dialog', (d) => d.accept());
  await box.locator('.board-editor-list li').first().getByRole('button', { name: 'Delete' }).click();
  await expect(box.locator('.board-editor-list li')).toHaveCount(1);
  const left = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('plg.boards') ?? '{}').phrases));
  expect(left).toHaveLength(2);
});

test('loaded buttons the browser refuses to save are not reported as added', async ({ page }) => {
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-add-bar').click();
  const box = page.locator('.board-editor');
  await box.locator('.board-editor-screen input').fill('Allergies');
  await box.locator('.board-editor-screen button').click();
  await expect(box.locator('.board-editor-list li')).toHaveCount(1);
  const saving = page.waitForEvent('download');
  await box.getByRole('button', { name: 'Save these buttons' }).click();
  const file = /** @type {string} */ (await (await saving).path());

  // Storage is full from here on: the import shows in the editor, but it is not saved.
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'plg.boards') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await box.locator('.board-editor-transfer input[type=file]').setInputFiles(file);
  const status = box.locator('[role=status]');
  await expect(status).toContainText('The quota has been exceeded.');
  await expect(status).not.toContainText('Buttons and screens added');
  await expect(status).toHaveClass(/board-editor-error/);
});

test('a phrase you write appears on the board and survives a reload', async ({ page }) => {
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const before = await page.locator('.board-cell').count();

  const box = await addOwn(page, 'No peanuts', 'I cannot eat peanuts', '我不能吃花生');
  await box.locator('.dialog-head .speaker-close').click();
  await expect(page.locator('.board-cell')).toHaveCount(before + 1);

  // Placement is the reader's and is kept. Nothing reorders by use.
  await page.reload();
  await expect(page.locator('.board-cell')).toHaveCount(before + 1);
  const labels = await page.locator('.board-cell').allTextContents();
  expect(labels.at(-1)).toBe('No peanuts');
  // ...and it says the listener's sentence, not the owner's.
  await page.locator('.board-cell').last().click();
  await expect(page.locator('.board-message-text')).toHaveText('我不能吃花生');
  await expect(page.locator('.board-message-gloss')).toHaveText('I cannot eat peanuts');
});

test('the app does not pretend to translate, and says so', async ({ page }) => {
  // §5.2: there is no backend and inventing one is out of scope, so the form has to
  // admit it rather than leave a reader waiting for a translation that never comes.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await fromMenu(page, 'Edit buttons');
  await expect(page.locator('.board-editor')).toContainText(/does not translate/i);

  // A half-written phrase saves -- the reader may be coming back to it -- and stays
  // off the board, because `resolvePhrase` will not resolve one.
  const fields = page.locator('.board-editor .board-editor-field input');
  await fields.nth(0).fill('Half');
  await fields.nth(1).fill('Only my side');
  await page.locator('.board-editor').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.board-editor-list li')).toHaveCount(1);
  await page.locator('dialog.board-editor .dialog-head .speaker-close').click();
  // Drawn, and drawn unavailable -- the same treatment an author's button gets when
  // the corpus cannot supply it, because the rule is the same: a grid that hides a
  // gap is a grid whose buttons have moved. `resolvePhrase` refuses a half-written
  // phrase, so it can never reach a listener.
  const half = page.locator('.board-cell', { hasText: 'Half' });
  await expect(half).toHaveCount(1);
  await expect(half).toBeDisabled();
});

test('the preview is the exact text the listener will be shown', async ({ page }) => {
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await fromMenu(page, 'Edit buttons');
  const fields = page.locator('.board-editor .board-editor-field input');
  await fields.nth(2).fill('我对花生过敏');
  await expect(page.locator('.board-editor-preview')).toHaveText('我对花生过敏');
  await expect(page.locator('.board-editor-preview')).toHaveAttribute('lang', 'zh-Hans');
});

test('removing a button from a screen is not deleting the phrase', async ({ page }) => {
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const before = await page.locator('.board-cell').count();
  const box = await addOwn(page, 'Tea please', 'I would like tea', '我想要茶');

  await box.getByRole('button', { name: 'Remove from this screen' }).click();
  await expect(box.locator('.board-editor-list li')).toHaveCount(0);
  await box.locator('.dialog-head .speaker-close').click();
  await expect(page.locator('.board-cell')).toHaveCount(before);

  // The sentence itself is still stored -- losing a placement must not lose words
  // the reader typed by hand.
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('plg.boards') ?? '{}'));
  expect(Object.values(kept.phrases ?? {})).toHaveLength(1);
});

test('the menu panels hold the longest language, not only English', async ({ page }) => {
  // Every panel behind the menu was laid out against English and then translated
  // into 51 languages, several of which run half as long again. Javanese is the
  // worst case in this catalogue on the long strings -- `personal.lede` 191
  // characters against English's 116 -- so it is the one that says whether the
  // panels were sized or merely fitted. Re-derive
  // with a max over `data/i18n/*.json` if the catalogues change shape.
  for (const [w, h] of /** @type {[number,number][]} */ ([[390, 844], [360, 640], [1440, 900]])) {
    for (const item of [0, 1]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/conversation.html?target=zh-Hans&source=jv&board=spa');
      await expect(page.locator('.board-cell').first()).toBeVisible();
      // The two panels have their own controls now -- the plus is the editor, the
      // bars are Settings -- so they are opened by control, not by menu position.
      await page.locator(item === 0 ? '#board-add-bar' : '#site-menu').click();
      const panel = page.locator('dialog[open]').last();
      await expect(panel).toBeVisible();
      const held = await panel.evaluate((d) => {
        const r = d.getBoundingClientRect();
        return {
          past: Math.round(Math.max(r.bottom - innerHeight, -r.top)),
          // A panel too tall for the screen must scroll rather than run off it.
          scrolls: d.scrollHeight > d.clientHeight + 1,
          fits: d.scrollHeight <= d.clientHeight + 1,
        };
      });
      const where = `${w}x${h} panel ${item}`;
      expect(held.past, `${where}: off the screen`).toBeLessThanOrEqual(0);
      expect(held.fits || held.scrolls, `${where}: content lost`).toBe(true);
    }
  }
});

test('a board button never changes what a sheet prints', async ({ page }) => {
  // **The semantic boundary in §5.2.** The studio keeps `plg.edits.<pair>`, whose
  // flags decide what is printed. Making a button to say "no peanuts" to a waiter
  // must not add a row to every card the reader prints for that pair.
  await page.goto(BOARD);
  await page.evaluate(() => localStorage.setItem('plg.edits.zh-Hans__en', JSON.stringify({
    overrides: {}, extras: [{ concept_id: 'own-1', gloss: 'mine', script: '我的' }],
  })));
  const before = await page.evaluate(() => localStorage.getItem('plg.edits.zh-Hans__en'));

  await expect(page.locator('.board-cell').first()).toBeVisible();
  const box = await addOwn(page, 'No peanuts', 'I cannot eat peanuts', '我不能吃花生');
  await box.getByRole('button', { name: 'Remove from this screen' }).click();
  await box.locator('.dialog-head .speaker-close').click();

  expect(await page.evaluate(() => localStorage.getItem('plg.edits.zh-Hans__en'))).toBe(before);
});

test('the editor is owner-only and cannot be reached from a message', async ({ page }) => {
  // The listener must not find it by tapping, and the owner must not open it while
  // holding the phone out to a stranger.
  await page.goto(`${BOARD}&replies=1`);
  await expect(page.locator('#site-menu')).toBeVisible();
  await page.locator('[data-button="avoid"]').click();
  await expect(page.locator('#site-menu')).toBeHidden();
  await page.locator(EXCHANGE).click();
  await expect(page.locator('#site-menu')).toBeHidden();
  await page.locator('.board-back').click();
  await dismiss(page);
  await expect(page.locator('#site-menu')).toBeVisible();
});

test('damaged storage is reported rather than presented as empty', async ({ page }) => {
  // A reader whose storage is corrupt has lost sentences they typed by hand,
  // possibly about an allergy. An editor that opens blank invites them to type over
  // what is still there.
  await page.goto(BOARD);
  await page.evaluate(() => localStorage.setItem('plg.boards', '{not json'));
  await page.reload();
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await fromMenu(page, 'Edit buttons');
  await expect(page.locator('.board-editor-status')).toContainText(/could not be read/i);
  // ...and the unreadable record is still on disk, not overwritten by the read.
  expect(await page.evaluate(() => localStorage.getItem('plg.boards'))).toMatch(/not json/);
});

test('a device with no voice still shows every message', async ({ page }) => {
  // A01. Chromium here enumerates no voices, which is the case worth pinning: text
  // must never wait on audio, and a board with no Speak control is a working board.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="stop"]').click();
  await expect(page.locator('.board-message-text')).toHaveText(/\p{Script=Han}/u);
  // Nothing was spoken, and nothing is pending, on open.
  expect(await page.evaluate(() => speechSynthesis.speaking || speechSynthesis.pending)).toBe(false);
});

test('a board that cannot load says which file, instead of going blank', async ({ page }) => {
  // Reported as "the converse grid is always blank when I first load it in a new
  // language". That symptom has more than one cause and this fixes the part that is
  // certainly wrong either way: `showFatal` prepends its box to `<body>`, which on
  // every other page is a column that grows -- but this body is a `100dvh` flex
  // column, so the box became a fourth row and squeezed the header, grid and
  // controls into what was left. The one thing worth knowing, which file and what
  // the server said, was being pushed off the screen by the board it was about.
  await page.route('**/data/lang/zh-Hans/hotel.csv', (route) =>
    route.fulfill({ status: 504, body: 'gone' }));
  await page.goto(BOARD);

  const box = page.locator('body > .container');
  await expect(box).toBeVisible();
  // Named, so the next report can say which file rather than "it was blank".
  await expect(box).toContainText('data/lang/zh-Hans/hotel.csv');
  await expect(box).toContainText('504');
  // And the broken board is gone rather than sharing the screen with the reason.
  await expect(page.locator('.board-main')).toHaveCount(0);
  const where = await box.boundingBox();
  expect(where.y).toBeLessThan(100);
});

/**
 * A voice that says nothing and keeps what it was asked to say, and how fast, in
 * `window.said`. The whole engine rather than a patched `getVoices`: WebKit here has
 * no `speechSynthesis` to patch, and a test that stubs half of one tests nothing there.
 */
const fakeVoice = (/** @type {import('@playwright/test').Page} */ page, /** @type {string} */ lang) => page.addInitScript((l) => {
  class Utterance { constructor(/** @type {string} */ text) { Object.assign(this, { text, voice: null, lang: '', rate: 1 }); } }
  /** @type {any} */ (window).said = [];
  const synth = Object.assign(new EventTarget(), {
    speaking: false, pending: false,
    getVoices: () => [{ name: 'Fake', lang: l, localService: true, voiceURI: 'fake', default: true }],
    cancel() {},
    speak(/** @type {any} */ u) { /** @type {any} */ (window).said.push({ text: u.text, rate: u.rate }); setTimeout(() => u.onend?.({}), 300); },
  });
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
}, lang);

test('what the message screen carries is the reader’s choice, and it sticks', async ({ page }) => {
  // Every part of that screen used to be a fixed decision, and a fixed decision is
  // wrong for somebody: a learner wants the pronunciation on it, someone handing the
  // phone over wants nothing but the sentence. The three that were always there stay
  // on by default; the two new ones are off, because a line of IPA under every
  // phrase is a change nobody asked for.
  await fakeVoice(page, 'zh-CN');
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="stop"]').click();
  // On by default: the owner's wording and how to say it; not IPA.
  await expect(page.locator('.board-message-gloss .gloss-own')).toHaveText('Please stop');
  await expect(page.locator('.board-message-gloss .gloss-say')).toBeVisible();
  await expect(page.locator('.board-message-gloss .gloss-ipa')).toHaveCount(0);
  await expect(page.locator('.board-turn')).toHaveCount(1);
  await expect(page.locator('.board-speak')).toHaveCount(1);

  await dismiss(page);
  await fromMenu(page, 'Settings');
  const dialog = page.locator('dialog.speaker-settings');
  await expect(dialog).toBeVisible();
  // The message screen's parts are tiles, named for the part; the same short names
  // under the buttons and the eye carry their heading in their accessible names.
  const option = (/** @type {string} */ name) => dialog.getByRole('checkbox', { name, exact: true });
  await option('IPA').check();
  await option('Turn sideways').uncheck();
  await option('Speak').uncheck();
  // The drawing under the tiles follows them: the IPA line on, the controls off.
  const drawn = dialog.locator('.display-cartoon');
  await expect(drawn.locator('[data-part="ipa"]')).toBeVisible();
  await expect(drawn.locator('[data-part="turn"]')).toBeHidden();
  await expect(drawn.locator('[data-part="speak"]')).toBeHidden();
  await page.keyboard.press('Escape');

  await page.locator('[data-button="stop"]').click();
  const line = page.locator('.board-message-gloss');
  // Three parts, in reading order: what it means, how to say it, and the notation.
  await expect(line.locator('.gloss-own')).toHaveText('Please stop');
  // The card's `say` column, not pinyin: an English reader is shown `ching`, not `qǐng`.
  await expect(line.locator('.gloss-say')).not.toBeEmpty();
  await expect(line.locator('.gloss-say')).not.toContainText('qǐng');
  await expect(line.locator('.gloss-ipa')).toContainText('/');
  // The separator is a border between spans, not a pipe in the text, so that it
  // cannot be reordered into the wrong place beside a right-to-left gloss.
  expect(await line.textContent()).not.toContain('|');
  await expect(page.locator('.board-turn')).toHaveCount(0);
  // Speak and the half-speed button go together: they are one capability.
  await expect(page.locator('.board-speak')).toHaveCount(0);
  await expect(page.locator('.board-slow')).toHaveCount(0);

  // And it is a setting, not a session: it survives the page going away.
  await page.reload();
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="stop"]').click();
  await expect(page.locator('.board-message-gloss .gloss-ipa')).toBeVisible();
  await expect(page.locator('.board-speak')).toHaveCount(0);
});

test('turning the context list keeps what was just set on it', async ({ page }) => {
  // Turn wrote back the display record it had read when the list was drawn, so IPA
  // and Speak changed in the list's own settings reverted on the next Turn.
  await fakeVoice(page, 'zh-CN');
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await fromMenu(page, 'Settings');
  const dialog = page.locator('dialog.speaker-settings');
  await expect(dialog).toBeVisible();
  const option = (/** @type {string} */ name) => dialog.getByRole('checkbox', { name, exact: true });
  await option('IPA').check();
  await option('Speak').uncheck();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('plg.board-display') ?? '{}'));
  await page.locator('#board-turn-bar').click();
  expect(await stored()).toMatchObject({ ipa: true, speak: false, turned: true });
  await page.locator('#board-turn-bar').click();
  expect(await stored()).toMatchObject({ ipa: true, speak: false, turned: false });
});

test('the header says what is loaded, and is also how you change it', async ({ page }) => {
  // The topic's name and the pair were the two facts on the header and the only way
  // to act on either was to leave: up to the topic list and back down, or out to the
  // gallery and start again. They are controls now, and **they look exactly as they
  // did** -- a heading and a line of small print -- because a header that grows two
  // more buttons is a header competing with the grid it sits above.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  await expect(page.locator('.board-cell').first()).toBeVisible();

  const title = page.locator('#board-title .board-inline-switch');
  await expect(title).toHaveText('Emergency');
  // Unchanged appearance is the requirement, so it is the assertion.
  const same = await page.evaluate(() => {
    const b = getComputedStyle(document.querySelector('#board-title .board-inline-switch'));
    const h = getComputedStyle(document.querySelector('#board-title'));
    return b.fontSize === h.fontSize && b.fontWeight === h.fontWeight
      && b.color === h.color && b.textDecorationLine === 'none';
  });
  expect(same, 'the control must not look like a button').toBe(true);

  await title.click();
  const menu = page.locator('dialog.board-menu-panel');
  await expect(menu).toBeVisible();
  // The other contexts, and the way back to all of them.
  await expect(menu.locator('button', { hasText: 'Shopping' })).toBeVisible();
  await expect(menu.locator('button', { hasText: 'All topics' })).toBeVisible();
  await expect(menu.locator('button', { hasText: 'Emergency' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Either half of the pair opens its own list, and picking one reloads the board on
  // that language -- the whole interface with it, which is the point of the source.
  const both = page.locator('#board-pair .board-inline-switch');
  await expect(both).toHaveCount(2);
  await both.first().click();
  await expect(menu).toBeVisible();
  // Fifty entries have to end before the screen does.
  const fits = await menu.evaluate((d) => d.getBoundingClientRect().bottom <= innerHeight
    && d.scrollHeight > d.clientHeight);
  expect(fits, 'a long switcher must scroll inside the screen').toBe(true);
  await menu.locator('button', { hasText: 'German' }).first().click();

  await expect(page.locator('.board-cell').first()).toBeVisible();
  expect(new URL(page.url()).searchParams.get('source')).toBe('de');
  await expect(page.locator('#board-title')).toHaveText('Notfall');
});

test('the speed beside Speak is a setting on Speak, not a second Speak', async ({ page }) => {
  // It began as a `0.5×` button that spoke by itself. A stranger who did not catch a
  // sentence needs it slower; a fluent one may want it at pace; neither wants two
  // buttons that both talk. So the control shows the multiplier Speak will use, opens
  // the list of others, and never speaks -- and the choice is a setting, so it holds.
  await fakeVoice(page, 'zh-CN');
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="stop"]').click();

  const rate = page.locator('.board-rate');
  await expect(rate).toHaveText('1×');
  await expect(rate).toHaveAttribute('aria-label', /speed/i);
  // Beside Speak and smaller than it: a setting on the act, not a second act.
  const speakBox = await page.locator('.board-speak').boundingBox();
  const rateBox = await rate.boundingBox();
  expect(rateBox.x).toBeGreaterThanOrEqual(speakBox.x + speakBox.width - 2);
  expect(rateBox.width).toBeLessThan(speakBox.width);

  // Opening it speaks nothing; it offers the four speeds.
  await rate.click();
  const menu = page.locator('dialog.board-menu-panel');
  await expect(menu.locator('button')).toHaveText(['0.25×', '0.5×', '0.75×', '1×', '1.25×', '1.5×', '2×']);
  // The speed in force is marked and focused, not the first item.
  await expect(menu.locator('.board-menu-current')).toHaveText('1×');
  await menu.locator('button', { hasText: '0.5×' }).click();
  await expect(page.locator('.board-rate')).toHaveText('0.5×');
  expect(await page.evaluate(() => /** @type {any} */ (window).said.length)).toBe(0);

  // Speak now reads at that speed, and the same sentence.
  await page.locator('.board-speak').click();
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).said.length)).toBe(1);
  expect(await page.evaluate(() => /** @type {any} */ (window).said[0].rate)).toBe(0.5);

  // A setting, so it survives the page going away.
  await page.reload();
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="stop"]').click();
  await expect(page.locator('.board-rate')).toHaveText('0.5×');
});

test('a copy can be saved of the counts alone', async ({ page }) => {
  // The counts go into the backup, so a reader whose only history is what they
  // pressed still gets a file: the check for "nothing to save" once left them out,
  // and said so to a phone that had counts and nothing else.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await page.locator('[data-button="stronger"]').click();
  await page.locator('.board-message').click();
  await fromMenu(page, 'Settings');
  const save = page.waitForEvent('download');
  await page.locator('dialog.speaker-settings').getByRole('button', { name: 'Save a copy' }).click();
  const stream = await (await save).createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk;
  expect(Object.keys(JSON.parse(text).usage.items)).toEqual(['c:massage-spa.stronger-pressure']);
});

test('Most used gathers the buttons pressed most, from every context, most first', async ({ page }) => {
  // Counted by what was said, so a press anywhere counts; shown by the button it was
  // last pressed on. Empty, the screen says how it fills.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=most-used');
  await expect(page.locator('#board-status')).toContainText('press most');
  await expect(page.locator('.board-cell')).toHaveCount(0);
  await expect(page.locator('#board-add-bar')).toBeHidden();
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  for (const [id, n] of /** @type {[string, number][]} */ ([['left', 1], ['stophere', 3], ['straight', 2]])) {
    for (let k = 0; k < n; k += 1) {
      await page.locator(`[data-button="${id}"]`).click();
      await page.locator('.board-message').click();
    }
  }
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=food');
  await page.locator('[data-button="water"]').click();
  await page.locator('.board-message').click();
  // On the list, after the emergency context its top keeps.
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  const cells = page.locator('.board-cell');
  await expect(cells.nth(1)).toHaveAttribute('data-button', 'most-used');
  await cells.nth(1).click();
  await expect(page.locator('.board-cell .board-cell-label'))
    .toHaveText(['Please stop here', 'Go straight', 'Turn left', 'Water, please']);
  // A press here counts for the phrase, and opens it as its own board would.
  await page.locator('.board-cell').first().click();
  await expect(page.locator('.board-message-text')).toHaveText('请在这里停');
  // Another language keeps its own counts unless every language is pooled.
  await page.goto('/conversation.html?target=ja&source=en&board=most-used');
  await expect(page.locator('.board-cell')).toHaveCount(0);
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('plg.board-display') ?? '{}');
    localStorage.setItem('plg.board-display', JSON.stringify({ ...d, usedPooled: true }));
  });
  await page.reload();
  await expect(page.locator('.board-cell').first().locator('.board-cell-label')).toHaveText('Please stop here');
});

test('a phrase of the reader\'s own keeps its label on Most used', async ({ page }) => {
  // The copy carries the usage key as its id, and its label was looked up by that id:
  // the button read `own:<id>` where it should read the reader's own words.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const box = await addOwn(page, 'No peanuts', 'I cannot eat peanuts', '我不能吃花生');
  await box.locator('.dialog-head .speaker-close').click();
  await page.locator('.board-cell').last().click();
  await expect(page.locator('.board-message-text')).toHaveText('我不能吃花生');
  await page.locator('.board-message').click();
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=most-used');
  await expect(page.locator('.board-cell .board-cell-label')).toHaveText(['No peanuts']);
  await page.locator('.board-cell').first().click();
  await expect(page.locator('.board-message-text')).toHaveText('我不能吃花生');
});

test('the counts are shown, and reset only after asking', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  await page.locator('[data-button="stophere"]').click();
  await page.locator('.board-message').click();
  await page.locator('#site-menu').click();
  const settings = page.locator('dialog[open]');
  await settings.getByRole('button', { name: 'See the counts' }).click();
  const counts = page.locator('dialog.usage-stats');
  await expect(counts.locator('tbody tr')).toHaveCount(1);
  await expect(counts.locator('tbody tr')).toContainText('Please stop here');
  await counts.locator('.dialog-head .speaker-close').click();
  await settings.getByRole('button', { name: 'Reset the counts' }).click();
  const ask = page.locator('dialog.confirm-ask');
  await expect(ask.locator('.dialog-title')).toHaveText('Reset the counts?');
  await ask.getByRole('button', { name: 'Keep them' }).click();
  expect(await page.evaluate(() => localStorage.getItem('plg.usage'))).not.toBeNull();
  await settings.getByRole('button', { name: 'Reset the counts' }).click();
  await page.locator('dialog.confirm-ask').getByRole('button', { name: 'Reset', exact: true }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('plg.usage'))).toBeNull();
});

test('speaking on tap says the sentence where the button is, for a listener who cannot look', async ({ page }) => {
  await fakeVoice(page, 'zh-CN');
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  const tap = page.locator('#board-tap-bar');
  await expect(tap).toHaveAttribute('aria-pressed', 'false');
  await tap.click();
  await expect(tap).toHaveAttribute('aria-pressed', 'true');
  // One direction a tap, the grid staying, and the button saying it is speaking.
  await page.locator('[data-button="left"]').click();
  await expect(page.locator('[data-button="left"]')).toHaveClass(/board-cell-speaking/);
  await page.locator('[data-button="right"]').click();
  await expect(page.locator('.board-message')).toHaveCount(0);
  expect(await page.evaluate(() => /** @type {any} */ (window).said.map((/** @type {any} */ u) => u.text))).toEqual(['左转', '右转']);
  await expect(page.locator('.board-cell-speaking')).toHaveCount(0, { timeout: 2000 });
  // A question can open its answers after it is said, where the reader asks for that.
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('plg.board-display') ?? '{}');
    localStorage.setItem('plg.board-display', JSON.stringify({ ...d, tapAnswers: true }));
  });
  await page.reload();
  await page.locator('[data-button="takeme"]').click();
  await expect(page.locator('.board-answers')).toBeVisible();
});

test('speaking on tap: the switch pulses while it speaks, and held it offers the speeds and voices', async ({ page }) => {
  await fakeVoice(page, 'zh-CN');
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  const tap = page.locator('#board-tap-bar');
  await tap.click();
  await page.locator('[data-button="left"]').click();
  // The fake voice ends a sentence 300ms after it starts: the pulse is on for it, then off.
  await expect(tap).toHaveClass(/board-tap-speaking/);
  await expect(tap).not.toHaveClass(/board-tap-speaking/, { timeout: 2000 });
  // A hold opens how the voice reads, and does not also flip the switch.
  await tap.click({ button: 'right' });
  const menu = page.locator('dialog.board-menu-panel');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: '0.5×' })).toBeVisible();
  await expect(tap).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: '0.5×' }).click();
  await page.locator('[data-button="right"]').click();
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).said.at(-1)?.rate)).toBe(0.5);
  // And a key on the switch afterwards flips it: the hold is over.
  await tap.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await tap.focus();
  await page.keyboard.press('Enter');
  await expect(tap).toHaveAttribute('aria-pressed', 'false');
});

test('with the setting on, holding a button says it and a tap still opens it', async ({ page }) => {
  await fakeVoice(page, 'zh-CN');
  await page.addInitScript(() => localStorage.setItem('plg.board-display', JSON.stringify({ holdSpeaks: true })));
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  await page.locator('[data-button="left"]').click({ button: 'right' });
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).said.map((/** @type {any} */ u) => u.text))).toEqual(['左转']);
  await expect(page.locator('.board-message')).toHaveCount(0);
  await page.locator('[data-button="left"]').click();
  await expect(page.locator('.board-message')).toBeVisible();
});

test('holding the eye shows what each button says and what can come back, and letting go puts the grid back', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  const left = page.locator('[data-button="left"]');
  await expect(left).toBeVisible();
  await expect(page.locator('.board-cell-sub')).toHaveCount(0);
  const eye = await page.locator('#board-peek-bar').boundingBox();
  await page.mouse.move(eye.x + eye.width / 2, eye.y + eye.height / 2);
  await page.mouse.down();
  await expect(page.locator('#board-peek-bar')).toHaveAttribute('aria-pressed', 'true');
  await expect(left.locator('.board-cell-sub-words')).toHaveText('左转');
  await expect(left.locator('.board-cell-sub-say')).not.toBeEmpty();
  // A question's answers in the reader's words, without the "none of these" every set ends in.
  const answers = page.locator('[data-button="waitforme"] .board-cell-sub-answers');
  await expect(answers).toContainText('yes');
  await expect(answers).not.toContainText('None of these');
  await page.mouse.up();
  await expect(page.locator('.board-cell-sub')).toHaveCount(0);
});

test('the buttons can share one size of type, or be sized to their words', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sizes = () => page.locator('#board-grid .board-cell-label').evaluateAll((labels) => labels.map((l) => getComputedStyle(l).fontSize));
  const heights = () => page.locator('#board-grid .board-cell').evaluateAll((cells) => cells.map((c) => Math.round(c.getBoundingClientRect().height)));
  // As drawn: one size of button, each label as large as its own fits.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  expect(new Set(await sizes()).size).toBeGreaterThan(1);
  expect(new Set(await heights()).size).toBe(1);
  // One size of type: the smallest any label needed, on every one, the grid unmoved.
  await page.evaluate(() => localStorage.setItem('plg.board-display', JSON.stringify({ evenType: true })));
  await page.reload();
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await expect.poll(async () => new Set(await sizes()).size).toBe(1);
  expect(new Set(await heights()).size).toBe(1);
  // Sized to their words: one size of type, the rows as tall as their words, and the
  // whole grid still on the screen.
  await page.evaluate(() => localStorage.setItem('plg.board-display', JSON.stringify({ sizedToWords: true })));
  await page.reload();
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await expect.poll(async () => new Set(await sizes()).size).toBe(1);
  expect(new Set(await heights()).size).toBeGreaterThan(1);
  expect(await page.locator('#board-grid').evaluate((g) => g.scrollHeight <= g.clientHeight + 1)).toBe(true);
});

test('the buttons can be a mosaic: in their order, each as wide as its words, at one size of type', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cells = () => page.locator('#board-grid .board-cell').evaluateAll((all) => all.map((n) => {
    const cell = /** @type {HTMLElement} */ (n);
    const label = /** @type {HTMLElement} */ (cell.querySelector('.board-cell-label'));
    const r = cell.getBoundingClientRect();
    const grid = /** @type {HTMLElement} */ (cell.parentElement).getBoundingClientRect();
    return {
      id: cell.dataset.button, text: label.textContent ?? '', px: getComputedStyle(label).fontSize,
      left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height),
      // Inside the grid, and the label inside its button.
      inside: r.left >= grid.left - 1 && r.right <= grid.right + 1 && r.top >= grid.top - 1 && r.bottom <= grid.bottom + 1
        && label.scrollWidth <= label.clientWidth + 1 && label.getBoundingClientRect().height <= cell.clientHeight + 1,
    };
  }));
  const size = async (/** @type {string} */ name) => {
    await page.locator('#site-menu').click();
    const dialog = page.locator('dialog.speaker-settings');
    await dialog.getByRole('radio', { name }).check();
    // One size of type already, so the choice of one size of type is out of play.
    await expect(dialog.getByRole('checkbox', { name: 'The same size of type on every button' })).toBeEnabled({ enabled: name === 'All the same' });
    await page.keyboard.press('Escape');
  };
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const drawn = await cells();
  await size('Mosaic');
  await expect.poll(async () => new Set((await cells()).map((c) => c.px)).size).toBe(1);
  const tiled = await cells();
  // In the board's order, read as rows: top to bottom, then along each row.
  expect([...tiled].sort((a, b) => a.top - b.top || a.left - b.left).map((c) => c.id)).toEqual(drawn.map((c) => c.id));
  /** @type {Map<number, typeof tiled>} */ const rows = new Map();
  for (const cell of tiled) rows.set(cell.top, [...(rows.get(cell.top) ?? []), cell]);
  // Rows of different counts -- short buttons beside one long one -- and, in a row, a
  // longer label's button wider than a short one's.
  expect(new Set([...rows.values()].map((row) => row.length)).size).toBeGreaterThan(1);
  expect([...rows.values()].some((row) => {
    const byLength = [...row].sort((a, b) => a.text.length - b.text.length);
    return row.length > 1 && /** @type {typeof row[number]} */ (byLength.at(-1)).width > byLength[0].width + 8;
  })).toBe(true);
  // Nothing past the grid's edges or its own button's.
  expect(tiled.filter((c) => !c.inside).map((c) => c.id)).toEqual([]);
  expect(await page.locator('#board-grid').evaluate((g) => g.scrollHeight <= g.clientHeight + 1 && g.scrollWidth <= g.clientWidth + 1)).toBe(true);
  // And back: the grid as it was drawn.
  await size('All the same');
  await expect.poll(cells).toEqual(drawn);
  // Turned, on a desktop: one size of type still, above the floor, and nothing past the
  // grid's edges -- a turned button's mark once reached past them and pinned it there.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => localStorage.setItem('plg.board-display', JSON.stringify({ mosaic: true, turned: true })));
  await page.reload();
  await expect.poll(async () => new Set((await cells()).map((c) => c.px)).size).toBe(1);
  const turned = await cells();
  expect(Number.parseFloat(turned[0].px)).toBeGreaterThan(12);
  expect(turned.filter((c) => !c.inside).map((c) => c.id)).toEqual([]);
  expect(await page.locator('#board-grid').evaluate((g) => g.scrollHeight <= g.clientHeight + 1 && g.scrollWidth <= g.clientWidth + 1)).toBe(true);
});

test('a request is neutral until the reader turns on the switch for whom it is said to', async ({ page }) => {
  // Czech says "could you" to one person with a participle that agrees with them:
  // the board's own row is worded for anyone, and the switch gives the natural form.
  await page.goto('/conversation.html?target=cs&source=en&board=transport');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const said = async () => {
    await page.locator('[data-button="taxi"]').click();
    await page.locator('[data-button="colder"]').click();
    const text = await page.locator('.board-message-text').textContent();
    await dismiss(page);
    await page.locator('#board-up').click();
    return text;
  };
  await expect(page.locator('#board-addressee')).toBeHidden();
  expect(await said()).toContain('Můžete');
  await page.evaluate(() => localStorage.setItem('plg.board-display', JSON.stringify({ addressSwitch: true })));
  await page.reload();
  const toggle = page.locator('#board-addressee');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(await said()).toContain('Mohl byste');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(await said()).toContain('Mohla byste');
  // A language that says it the same to anyone draws no switch.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await expect(page.locator('#board-addressee')).toBeHidden();
});

test('the register switch says a request familiarly, and is labelled in the language', async ({ page }) => {
  // German's own rows: Sie and du, and the taxi's requests in both.
  await page.addInitScript(() => localStorage.setItem('plg.board-display', JSON.stringify({ registerSwitch: true })));
  await page.goto('/conversation.html?target=de&source=en&board=transport&screen=taxi');
  const toggle = page.locator('#board-register');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveText(/Sie\s*du/);
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await page.locator('[data-button="colder"]').click();
  await expect(page.locator('.board-message-text')).toContainText('Könnten Sie');
  await dismiss(page);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-button="colder"]').click();
  await expect(page.locator('.board-message-text')).toContainText('Könntest du');
});

test('a button\'s key words are set in bold, and the reader marks their own', async ({ page }) => {
  // The reader's own button, with the word they chose to find it by.
  await page.addInitScript(() => localStorage.setItem('plg.boards', JSON.stringify({
    schemaVersion: 1,
    phrases: {
      mine: {
        id: 'mine', label: 'Please stop by the gate', owner: 'Please stop by the gate', listener: '请在门口停',
        pair: 'zh-Hans__en', created: '2026-10-05T00:00:00.000Z', keys: ['gate', 'by the'],
      },
    },
    placements: { 'spa/main': ['mine'] },
  })));
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  const cell = page.locator('[data-button="mine"]');
  // Two keys a space apart are one bold run, in the order they stand in the label.
  await expect(cell.locator('.board-key')).toHaveText('by the gate');
  // The words are unchanged around it, and the bold is a setting.
  await expect(cell.locator('.board-cell-label')).toHaveText('Please stop by the gate');
  await page.evaluate(() => localStorage.setItem('plg.board-display', JSON.stringify({ boldKeys: false })));
  await page.reload();
  await expect(cell).toBeVisible();
  await expect(cell.locator('.board-key')).toHaveCount(0);
});

test('keyword colour and bold are independent choices', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('plg.board-display', JSON.stringify({ boldKeys: false, colourKeys: true })));
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  const cell = page.locator('[data-button="colder"]');
  const key = cell.locator('.board-key');
  await expect(key).toHaveText('colder');
  await expect(key).toHaveClass(/board-key-cold/);
  const plainWeight = await cell.locator('.board-cell-label').evaluate((node) => getComputedStyle(node).fontWeight);
  await expect(key).toHaveCSS('font-weight', plainWeight);
  await fromMenu(page, 'Settings');
  const dialog = page.locator('dialog.speaker-settings');
  const colour = dialog.getByRole('checkbox', { name: '…and in colour where they have one, like colder in blue and stop in red', exact: true });
  await expect(colour).toBeEnabled();
  await expect(colour).toBeChecked();
  await dialog.getByRole('checkbox', { name: 'The key words of each button in bold', exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(key).toHaveCSS('font-weight', '800');
  await expect(key).toHaveClass(/board-key-cold/);
});

test('incoming answers respect message visibility settings after reversing languages', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('plg.board-display', JSON.stringify({ owner: false, roman: false, ipa: false, turn: false })));
  await page.goto(REPLIES);
  await page.locator('[data-button="avoid"]').click();
  await page.locator(EXCHANGE).click();
  await page.locator('.board-answer').first().click();
  await expect(page.locator('.board-stage')).toHaveClass(/board-stage-incoming/);
  await expect(page.locator('.board-message-text')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.gloss-own, .gloss-say, .gloss-ipa, .board-turn')).toHaveCount(0);
});

test('a button can carry the other side\'s words under its own, and an answer the reader\'s', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('plg.board-display', JSON.stringify({ cellWords: true, cellSay: true })));
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport&screen=taxi');
  const left = page.locator('[data-button="left"]');
  await expect(left.locator('.board-cell-sub-words')).toHaveText('左转');
  await expect(left.locator('.board-cell-sub-say')).not.toBeEmpty();
  await page.locator('[data-button="takeme"]').click();
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer').first().locator('.board-cell-sub-words')).not.toBeEmpty();
});

test('Speak is the owner’s control and Reply is the listener’s', async ({ page }) => {
  // They sit side by side and are labelled from different catalogues, because
  // different people press them. Asserted through a stand-in voice, since this
  // machine has none — the point is which language each label is in, not audio. The
  // whole engine is replaced rather than its voice list patched: WebKit keeps the
  // page's first engine across a navigation, and the patch never reached it.
  await fakeVoice(page, 'zh-CN');
  await page.goto(`${BOARD}&replies=1`);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="avoid"]').click();

  const speak = page.locator('.board-speak');
  await expect(speak).toHaveText('Speak');
  // The listener's control, in Han script; the owner's, in Latin. Different people.
  await expect(page.locator(EXCHANGE).last())
    .toHaveText(/\p{Script=Han}/u);

  // Speak is a sibling of the message surface, not a child -- which is what stops
  // its click reaching the dismiss handler. Pressing it must not close the message.
  await speak.click();
  await expect(page.locator('.board-message-text')).toBeVisible();
});

// --- the shapes a phone actually comes in (C7) -------------------------------

/** Everything in the chrome a narrow or enlarged screen can push off its edge. */
async function noSpill(/** @type {import('@playwright/test').Page} */ page) {
  const spilled = await page.evaluate(() => {
    /** @type {string[]} */ const bad = [];
    const named = (/** @type {HTMLElement} */ n) => n.dataset.button || n.id || n.className;
    for (const n of document.querySelectorAll(
      '.board-cell, .board-up, .site-menu, .board-pair, .board-brand,'
      + ' .board-grid-title, .board-title')) {
      const el = /** @type {HTMLElement} */ (n);
      const r = el.getBoundingClientRect();
      // Not drawn at all. A box squeezed to no width is drawn, and is the worst case:
      // the pair once set a letter to a line at zero width, skipped as hidden.
      if (!el.getClientRects().length) continue;
      // Past either edge of the viewport, or clipped inside its own box.
      if (r.right > innerWidth + 1 || r.left < -1) bad.push(`${named(el)} off-screen`);
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`${named(el)} clipped`);
    }
    return bad;
  });
  expect(spilled).toEqual([]);
}

for (const [name, width, height, scale] of /** @type {[string,number,number,number][]} */ ([
  ['a narrow portrait phone', 360, 640, 1],
  ['a short landscape phone', 740, 360, 1],
  ['a phone with enlarged system text', 390, 844, 1.6],
])) {
  test(`nothing is cut off on ${name}`, async ({ page }) => {
    // §9.2 asks for these three to be *looked at*, and the reason is that each has
    // produced a defect the behavioural tests could not see. Enlarged text is the
    // sharpest: at 1.6x the header ran off the right edge and read
    // "Englis / Simpli / Chines", because a flex item will not shrink below its
    // content unless told it may. This is that check, automated -- it cannot judge
    // whether a layout looks good, but it can say whether anything has been cut off.
    await page.setViewportSize({ width, height });
    if (scale !== 1) {
      await page.addInitScript((z) => {
        addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.fontSize = `${16 * z}px`;
        });
      }, scale);
    }

    // **The topic list and the densest board, as well as the one this was written
    // against.** Massage is ten short labels; "Getting around" is twelve and the
    // picker's are whole phrases, so a board title, a legend or a long topic name
    // runs off the edge there first.
    for (const at of ['', '&board=transport']) {
      await page.goto(`/conversation.html?target=zh-Hans&source=en${at}`);
      await expect(page.locator('.board-cell').first()).toBeVisible();
      await noSpill(page);
      // The header is orientation: a line more at enlarged text, never the screen.
      const head = await page.locator('.board-header').boundingBox();
      expect(head?.height ?? Infinity).toBeLessThan(height / 4);
    }

    await page.goto(`${BOARD}&replies=1`);
    await expect(page.locator('.board-cell').first()).toBeVisible();
    await noSpill(page);

    // And a message, which is the surface that has to hold the most text.
    await page.locator('[data-button="stop"]').click();
    const text = page.locator('.board-message-text');
    await expect(text).toBeVisible();
    const fits = await text.evaluate((n) => {
      const box = /** @type {HTMLElement} */ (n.closest('.board-message'));
      // It may scroll -- that is the designed answer for a long phrase -- but it
      // must never be cut off sideways, which would lose a word silently.
      return n.scrollWidth <= n.clientWidth + 1 && box.scrollHeight >= n.scrollHeight;
    });
    expect(fits).toBe(true);
  });
}

test('a tap reaches the message inside the frame budget', async ({ page }) => {
  // §9.3 asks for p95 under 100ms on the test device, warm. Measured to the next
  // animation frame, which is when the reader could first see it. Not a benchmark
  // of anyone's phone -- a tripwire for the day something starts solving, fetching
  // or re-reading the corpus on the tap path, which is the failure that would make
  // this slow.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  /** @type {number[]} */ const times = [];
  for (let i = 0; i < 12; i += 1) {
    times.push(await page.evaluate(() => {
      const t0 = performance.now();
      /** @type {HTMLElement} */ (document.querySelector('[data-button="stop"]')).click();
      return new Promise((done) => requestAnimationFrame(() => done(performance.now() - t0)));
    }));
    await dismiss(page);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)];
  expect(p95, `p95 was ${p95.toFixed(0)}ms over ${times.length} taps`).toBeLessThan(100);
});

// --- answers that are a quantity (Batch B) -----------------------------------

/** @param {import('@playwright/test').Page} page */
async function openWaitAnswers(page) {
  // The wait question lives on the Time board now, not the massage one. "How long is
  // the wait" is not a thing anyone says face down on a massage table, and a board is
  // a situation rather than a phrasebook.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=time');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="wait"]').click();
  await page.locator(EXCHANGE).first().click();
  await expect(page.locator('.board-answer').first()).toBeVisible();
}

test('durations are offered in the listener’s language, from numbers', async ({ page }) => {
  // No row in any language says "15 minutes". The value is `{15, minute}` and CLDR
  // does the rest, which is why this works in fifty-one languages at once.
  await openWaitAnswers(page);
  const answers = await page.locator('.board-answer-label').allTextContents();
  // "No wait" first, because it is the answer everyone hopes for; then the ladder.
  expect(answers[0]).toBe('不用等，现在就可以');
  expect(answers.slice(1, 7)).toEqual(['5分钟', '10分钟', '15分钟', '30分钟', '1小时', '2小时']);
  // ...and the keypad's own button is in the listener's language too, not English.
  await expect(page.locator('.board-answer-entry')).toHaveText(/\p{Script=Han}/u);
});

test('the question stays on screen while an answer is chosen and typed', async ({ page }) => {
  // Someone answering "how long is the wait" should not have to remember what they
  // are answering, and that holds through the keypad as well as the list.
  await openWaitAnswers(page);
  const asked = await page.locator('.board-asked').textContent();
  expect(asked).toMatch(/\p{Script=Han}/u);
  await page.locator('.board-answer-entry').click();
  await expect(page.locator('.board-asked')).toHaveText(asked ?? '');
});

test('a typed duration confirms in the owner’s language and cancels back to the answers', async ({ page }) => {
  await openWaitAnswers(page);
  await page.locator('.board-answer-entry').click();

  // Cancel returns to the answers, not to the question and not to the grid.
  await page.locator('.board-close').click();
  await expect(page.locator('.board-answer')).toHaveCount(10);

  await page.locator('.board-answer-entry').click();
  const confirm = page.locator('.board-entry-confirm');
  // Nothing typed is not an answer, so Confirm is not offered.
  await expect(confirm).toBeDisabled();
  await page.locator('.board-entry-amount').fill('45');
  // The preview is the exact text the listener reads, updating as it is typed.
  await expect(page.locator('.board-entry-preview')).toHaveText('45分钟');
  await expect(confirm).toBeEnabled();

  await confirm.click();
  // The value travelled, not the text: the owner's reading is formatted fresh.
  await expect(page.locator('.board-message-text')).toHaveText('45 minutes');
  await expect(page.locator('.board-message-text')).toHaveAttribute('lang', 'en');
});

test('the unit changes what the same number means, in both languages', async ({ page }) => {
  await openWaitAnswers(page);
  await page.locator('.board-answer-entry').click();
  await page.locator('.board-entry-amount').fill('3');
  await expect(page.locator('.board-entry-preview')).toHaveText('3分钟');
  await page.locator('[data-unit="hour"]').click();
  await expect(page.locator('.board-entry-preview')).toHaveText('3小时');
  await page.locator('.board-entry-confirm').click();
  await expect(page.locator('.board-message-text')).toHaveText('3 hours');
});

test('a keypad refuses what is not an amount, rather than showing it to a stranger', async ({ page }) => {
  await openWaitAnswers(page);
  await page.locator('.board-answer-entry').click();
  const amount = page.locator('.board-entry-amount');
  const confirm = page.locator('.board-entry-confirm');
  for (const bad of ['0', '-5', '1.5', 'abc', '900']) {
    await amount.fill(bad);
    await expect(confirm, `"${bad}" should not be confirmable`).toBeDisabled();
  }
  await amount.fill('20');
  await expect(confirm).toBeEnabled();
});

test('a price is typed in a currency the listener chooses, and read back in the owner\'s writing', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=shopping');
  await page.locator('[data-button="howmuch"]').click();
  await page.locator(EXCHANGE).first().click();
  await page.locator('.board-answer-entry').click();
  // The currencies of the countries that speak Chinese, the first in force.
  const units = page.locator('.board-entry-unit');
  await expect(units.first()).toHaveText('¥ CNY');
  await expect(units.first()).toHaveClass(/board-entry-unit-on/);
  await page.locator('.board-entry-amount').fill('250');
  await expect(page.locator('.board-entry-preview')).toHaveText('¥250');
  // Every other currency is behind the menu, and the one chosen joins the row.
  await page.locator('.board-entry-more').click();
  await page.locator('.board-menu-item', { hasText: 'USD' }).click();
  await expect(page.locator('.board-entry-unit-on')).toContainText('USD');
  await expect(page.locator('.board-entry-preview')).toContainText('250');
  await page.locator('.board-entry-confirm').click();
  await expect(page.locator('.board-message')).toContainText('$250');
});

test('the keypad’s own text is legible on the coloured stage', async ({ page }) => {
  // The preview was left at the body ink and drawn dark on a saturated fill -- the
  // same miss as the question, which had already been given white type.
  await openWaitAnswers(page);
  await page.locator('.board-answer-entry').click();
  await page.locator('.board-entry-amount').fill('45');
  const seen = await page.locator('.board-entry-preview').evaluate((n) => ({
    fg: getComputedStyle(n).color,
    bg: getComputedStyle(/** @type {HTMLElement} */ (n.closest('.board-stage'))).backgroundColor,
  }));
  const lum = (/** @type {string} */ css) => {
    const [r, g, b] = (css.match(/\d+/g) ?? []).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (Math.max(lum(seen.fg), lum(seen.bg)) + 0.05)
    / (Math.min(lum(seen.fg), lum(seen.bg)) + 0.05);
  expect(ratio, `${seen.fg} on ${seen.bg}`).toBeGreaterThan(4.5);
});

// --- the topic picker --------------------------------------------------------

test('converse opens the topics, not a board @smoke', async ({ page }) => {
  // A board is a situation. What someone needs face down on a massage table and what
  // they need in a taxi have almost nothing in common, and one grid holding both
  // would be a grid you have to read rather than glance at.
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await expect(page.locator('#board-title')).toHaveText('Context');
  const topics = page.locator('.board-cell');
  await expect(topics.first()).toBeVisible();
  // Emergency first, and in the authored order throughout -- nothing here sorts by
  // use or by name. Someone who has learned where a topic is must find it there.
  expect(await topics.allTextContents()).toEqual([
    'Emergency', 'Most used', 'Meeting people', 'Directions', 'Getting around',
    'Eating out', 'Shopping', 'Time', 'Massage and spa',
    'Lodging', 'Sights and tickets', 'Outdoors', 'Pharmacy',
  ]);
  // A context of the reader's own is made with the plus in the bar, as a board's
  // buttons are, and not with a cell of the grid's. Settings is the header's, as on
  // every page, and Turn is here, because the list turns with the boards.
  await expect(page.locator('#board-add-bar')).toHaveAccessibleName('Your own context');
  await expect(page.locator('#board-turn-bar')).toBeVisible();

  await page.locator('[data-button="time"]').click();
  await expect(page.locator('#board-title')).toHaveText('Time');
  // The board names itself and the topic list is one tap away, which is the whole
  // point of the root control no longer vanishing.
  await expect(page.locator('#board-up')).toBeVisible();
  await expect(page.locator('#board-up')).toHaveAttribute('aria-label', 'All topics');
  await page.locator('#board-up').click();
  await expect(page.locator('#board-title')).toHaveText('Context');
});

test('the mark that promises an answer is drawn, and only where it is used', async ({ page }) => {
  // **Drawn large and faint across the button, not badged into its corner.** In the
  // corner it was an icon, and an icon invites the question of what it means -- which
  // is what the legend under the grid used to answer, in words, on a screen whose
  // whole job is to be read at a glance. Filling the button it is a surface rather
  // than a control, so there is nothing left to explain and the legend is gone.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=shopping');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await expect(page.locator('#board-legend')).toHaveCount(0);
  const marked = page.locator('.board-cell-asks').first();
  await expect(marked).toBeVisible();
  await expect(marked.locator('.board-cell-mark')).toHaveCount(1);

  // ...and the Reply control it promises actually appears, with no query string.
  await page.locator('[data-button="stock"]').click();
  await expect(page.locator('.board-message')).toBeVisible();
  const reply = page.locator(EXCHANGE).first();
  await expect(reply).toBeVisible();
  await reply.click();
  // The answers are the listener's own language, for the listener to tap.
  const answers = page.locator('.board-answer');
  await expect(answers.first()).toBeVisible();
  expect(await answers.first().textContent()).toMatch(/\p{Script=Han}/u);

  // The mark is drawn per cell and nowhere else: on the spa's body-area grid the four
  // focus requests are answerable and `please stop` is not, so four of six wear it.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await page.locator('[data-button="focus"]').click();
  await expect(page.locator('[data-button="shoulders"]')).toBeVisible();
  await expect(page.locator('[data-button="shoulders"] .board-cell-mark')).toHaveCount(1);
  await expect(page.locator('[data-button="stop"] .board-cell-mark')).toHaveCount(0);
});

test('a message never breaks a word in half', async ({ page }) => {
  // **Reported from a phone: "supervisor" was set as "supervis / or".** A reader
  // sounding that out to a stranger is being actively misled, and in a script they
  // cannot read the damage is invisible to them. The cause was a fitter that grew
  // the text while `overflow-wrap: anywhere` quietly absorbed the overflow by
  // breaking words, so growing never looked like it had gone too far.
  //
  // Two changes fix it and **either one alone is sufficient**, which is worth knowing
  // before someone deletes one as redundant: the CSS is now `break-word`, which only
  // breaks a word that cannot fit a line by itself, and the fitter now measures width
  // as well as height so it stops before any word gets that long. Checked by
  // reverting each in turn -- this test only goes red when both are gone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="avoid"]').click();
  await page.locator(EXCHANGE).first().click();
  await expect(page.locator('.board-answer').first()).toBeVisible();
  // "I am not sure, I need to ask my supervisor" -- the longest answer on the board,
  // and the one that produced the screenshot.
  await page.locator('.board-answer').nth(4).click();

  const broken = await page.locator('.board-message-text').evaluate((node) => {
    // Walk the text one character at a time and group by line box: where a line
    // starts on a character that is not preceded by a space, the browser split a
    // word to get there.
    const text = node.textContent ?? '';
    const point = node.firstChild;
    if (!point) return ['no text node'];
    const range = document.createRange();
    /** @type {string[]} */ const bad = [];
    let top = null;
    for (let i = 0; i < text.length; i += 1) {
      range.setStart(point, i);
      range.setEnd(point, i + 1);
      const rect = range.getBoundingClientRect();
      if (!rect.height) continue;
      if (top !== null && rect.top > top + 1 && !/\s/.test(text[i - 1] ?? ' ')) {
        bad.push(`${text.slice(Math.max(0, i - 8), i)} / ${text.slice(i, i + 8)}`);
      }
      top = rect.top;
    }
    return bad;
  });
  expect(broken).toEqual([]);
});

// --- the beacon ---------------------------------------------------------------

test('the beacon is seen from across a road, and stays under the flash limit', async ({ page }) => {
  // **The one thing in this app that moves**, because a distress signal that does
  // not move is not one. Everywhere else the same information is given statically.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  // The signals are on the first screen, together at its end, away from the sentences.
  await expect(page.locator('.board-cell-beacon')).toHaveCount(2);

  await page.locator('[data-button="sos"]').click();
  await expect(page.locator('.beacon')).toBeVisible();

  // **A safety property, not a style one.** WCAG puts the photosensitive seizure
  // threshold at three flashes per second; a Morse dot of 300ms keeps this at one.
  // Counted rather than asserted from the constant, so shortening the dot without
  // thinking about it goes red here.
  const flips = await page.evaluate(async () => {
    const node = /** @type {HTMLElement} */ (document.querySelector('.beacon'));
    let last = node.classList.contains('beacon-lit');
    let n = 0;
    const started = performance.now();
    while (performance.now() - started < 3000) {
      await new Promise((r) => { setTimeout(r, 20); });
      const now = node.classList.contains('beacon-lit');
      if (now !== last) { n += 1; last = now; }
    }
    return n;
  });
  expect(flips / 2 / 3).toBeLessThan(3);
  expect(flips).toBeGreaterThan(0);

  // Tapping anywhere stops it: someone who has just been found should not have to
  // hunt for a control.
  await page.locator('.beacon').click();
  await expect(page.locator('.beacon')).toHaveCount(0);

  // The other mode is a word held still with a light running the edge of the
  // display -- the travelling light is what catches an eye not pointed at the phone.
  await page.locator('[data-button="attention"]').click();
  await expect(page.locator('.beacon-attention')).toBeVisible();
  // **The word is the stranger's, not the reader's.** A beacon exists to be read by
  // whoever walks past, so the one thing on this screen that cannot be in the
  // reader's language is the word on it -- and it is the corpus's own reviewed
  // wording, not a second translation of `Help` living in the interface catalogue.
  const word = page.locator('.beacon-word');
  await expect(word).toHaveAttribute('lang', 'zh-Hans');
  expect(await word.textContent()).toMatch(/\p{Script=Han}/u);

  // One light going round, rather than four edges taking turns. Sampled over a full
  // lap and sorted into sides: a travelling light visits all four, and -- the part
  // that makes it a travel rather than a switch -- it is somewhere new every frame.
  const path = await page.evaluate(async () => {
    const light = /** @type {HTMLElement} */ (document.querySelector('.beacon-light'));
    /** @type {Set<string>} */ const sides = new Set();
    /** @type {Set<number>} */ const spots = new Set();
    for (let i = 0; i < 30; i += 1) {
      const r = light.getBoundingClientRect();
      const x = (r.left + r.right) / 2;
      const y = (r.top + r.bottom) / 2;
      if (y < 8) sides.add('top');
      else if (y > innerHeight - 8) sides.add('bottom');
      else if (x < 8) sides.add('left');
      else if (x > innerWidth - 8) sides.add('right');
      spots.add(Math.round(x) * 10000 + Math.round(y));
      await new Promise((r2) => { setTimeout(r2, 100); });
    }
    return { sides: [...sides].sort(), spots: spots.size };
  });
  expect(path.sides).toEqual(['bottom', 'left', 'right', 'top']);
  expect(path.spots).toBeGreaterThan(20);

  // Escape leaves the beacon and nothing else: the grid is exactly where it was.
  await page.keyboard.press('Escape');
  await expect(page.locator('.beacon')).toHaveCount(0);
  await expect(page.locator('[data-button="sos"]')).toBeVisible();
});

test('a bad import changes nothing, and does not pretend to translate why', async ({ page }) => {
  // The export half of this is covered below; the refusal half was not covered at
  // all, which is the half that matters -- a reader who cannot tell whether an
  // import half-landed is worse off than one who was told it did not.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.evaluate(() => localStorage.setItem('plg.boards', JSON.stringify({
    schemaVersion: 1,
    phrases: {
      keep: {
        id: 'keep', label: 'mine', owner: 'Mine', listener: '我的',
        pair: 'zh-Hans__en', created: '2026-09-21T00:00:00.000Z',
      },
    },
    placements: { 'spa/main': ['keep'] },
  })));
  await page.reload();
  await expect(page.locator('[data-button="keep"]')).toBeVisible();

  await fromMenu(page, 'Settings');
  const dialog = page.locator('dialog.speaker-settings');
  await expect(dialog).toBeVisible();
  // A package whose placement names a board this build does not have.
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      version: 1,
      boards: { phrases: {}, placements: { 'no-such-board/main': ['ghost'] } },
    })),
  });

  // The data section's own line: Before you travel has a status line of its own.
  const status = dialog.locator('fieldset', { hasText: 'Your own phrases and settings' }).locator('[role="status"]');
  await expect(status).toContainText('Not loaded');
  // The sentence is translated; the diagnostic under it names a key out of the
  // reader's own file and is not. It has to say which it is, or a right-to-left
  // interface reorders the brackets and colons into nonsense and a screen reader
  // pronounces English with the wrong phonology.
  const detail = status.locator('span[lang="en"]');
  await expect(detail).toHaveAttribute('dir', 'ltr');
  await expect(detail).toContainText('no-such-board');

  // And nothing landed: refused whole, not in part.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-button="keep"]')).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('plg.boards') ?? '{}'));
  expect(Object.keys(stored.phrases ?? {})).toEqual(['keep']);
});

test('personal data can be carried off the device, and deleted from it', async ({ page }) => {
  // §5.4. There is no account and no server, so the only copy of someone's own
  // phrases is on one device -- which means there has to be a way to get it off.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.evaluate(() => localStorage.setItem('plg.boards', JSON.stringify({
    schemaVersion: 1,
    phrases: {
      p1: {
        id: 'p1', label: 'no peanuts', owner: 'No peanuts', listener: '不要花生',
        pair: 'zh-Hans__en', created: '2026-09-21T00:00:00.000Z',
      },
    },
    placements: { 'spa/main': ['p1'] },
  })));
  await page.reload();
  await expect(page.locator('[data-button="p1"]')).toBeVisible();

  // **Offered on every pair**, not only the 22 languages that ask about voice: a
  // backup button that appears for Russian readers alone is one nobody can find.
  await fromMenu(page, 'Settings');
  const dialog = page.locator('dialog.speaker-settings');
  await expect(dialog).toBeVisible();

  const save = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save a copy' }).click();
  const file = await save;
  expect(file.suggestedFilename()).toMatch(/^pocket-language-guide-\d{4}-\d{2}-\d{2}\.json$/);

  // Deleting is confirmed, because the saved copy is the only way back.
  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Delete everything' }).click();
  await expect(dialog.locator('fieldset', { hasText: 'Your own phrases and settings' }).locator('[role="status"]')).toHaveText('Deleted.');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-button="p1"]')).toHaveCount(0);
});

// --- what the screen can actually hold (I) ------------------------------------

test('end punctuation hangs after the last character and weighs nothing in the centring', async ({ page }) => {
  // Lines are centred on their words. A full stop or a question mark is not a word:
  // counted, it shifts the last line half a glyph off the lines above it, which the
  // eye reads as an error before it reads the sentence. So the trailing marks sit in
  // a zero-width box after the last character -- centred as if absent, drawn where
  // they fell -- and the fitter sizes the sentence knowing they are there, or a
  // full-width `！` (a whole em) leaves the screen, which it did.
  //
  // **Only a full-width mark hangs.** A Latin `.` is a sliver, and hung it sat
  // against the edge of the screen looking dropped; it stays in the line, so German
  // is checked the other way round -- no hanging box, the mark inside the text.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [target, button, mark, hung] of /** @type {[string,string,string,boolean][]} */ ([
    ['zh-Hans', 'help', '！', true], ['de', 'stop', '.', false],
  ])) {
    const board = target === 'zh-Hans' ? 'emergency' : 'spa';
    await page.goto(`/conversation.html?target=${target}&source=en&board=${board}`);
    await expect(page.locator('.board-cell').first()).toBeVisible();
    await page.locator(`[data-button="${button}"]`).click();
    const big = page.locator('.board-message-text');
    const got = await big.evaluate((el, want) => {
      const hang = /** @type {HTMLElement} */ (el.querySelector('.board-message-punct'));
      if (!hang || !hang.textContent?.endsWith(want)) return { hang: hang?.textContent ?? null };
      const body = document.createRange(); body.selectNodeContents(el); body.setEndBefore(hang);
      const ink = document.createRange(); ink.selectNodeContents(hang);
      const b = body.getBoundingClientRect(); const m = ink.getBoundingClientRect();
      const box = /** @type {HTMLElement} */ (el.closest('.board-message')).getBoundingClientRect();
      return {
        hang: hang.textContent,
        // The body is centred in its box without the mark...
        offCentre: Math.round((b.left - box.left) - (box.right - b.right)),
        // ...the mark starts where the body ends...
        gapToMark: Math.round(m.left - b.right),
        // ...and nothing leaves the screen. A full-width mark is judged by the half
        // of its box that holds the ink; the empty right half may hang past the edge.
        onScreen: (/[\u3000-\u303f\uff01-\uff60]$/u.test(want) ? m.left + m.width / 2 : m.right) <= innerWidth
          && m.left >= 0,
      };
    }, mark);
    if (!hung) {
      expect(got.hang, `${target}: a Latin mark is not hung`).toBe(null);
      expect(await big.textContent(), `${target}: the mark stays in the sentence`).toMatch(/\.$/);
      continue;
    }
    expect(got.hang, `${target}: the mark is hung`).toBe(mark);
    expect(Math.abs(got.offCentre ?? 99), `${target}: body centred without the mark`).toBeLessThanOrEqual(2);
    expect(Math.abs(got.gapToMark ?? 99), `${target}: mark sits after the last character`).toBeLessThanOrEqual(2);
    expect(got.onScreen, `${target}: mark on screen`).toBe(true);
  }
});

test('a full-width mark stays inside the frame, judged by where its ink is', async ({ page }) => {
  // A Chinese face keeps a full-width `？`'s ink in the left half of its em and a
  // Japanese one centres it; judged by the left half, a Japanese question's mark hung
  // over the frame and off a phone's edge. Hung or set in the line, the ink is inside.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [target, board, button] of [['ja', 'directions', 'toilet'], ['ja', 'directions', 'walk'], ['zh-Hans', 'emergency', 'help']]) {
    await page.goto(`/conversation.html?target=${target}&source=en&board=${board}`);
    await page.locator(`[data-button="${button}"]`).click();
    const at = await page.locator('.board-message-text').evaluate((el) => {
      const hang = /** @type {HTMLElement} */ (el.querySelector('.board-message-punct'));
      const range = document.createRange();
      range.selectNodeContents(hang);
      const g = /** @type {any} */ (document.createElement('canvas').getContext('2d'));
      g.lang = el.closest('[lang]')?.getAttribute('lang');
      g.font = getComputedStyle(hang).font;
      const surface = /** @type {HTMLElement} */ (el.closest('.board-message'));
      const s = getComputedStyle(surface);
      return {
        ink: range.getBoundingClientRect().left + g.measureText(hang.textContent).actualBoundingBoxRight,
        frame: surface.getBoundingClientRect().right + Number.parseFloat(s.outlineOffset) - Number.parseFloat(s.outlineWidth),
      };
    });
    expect(at.ink, `${target}: the mark's ink is inside the frame`).toBeLessThan(at.frame);
  }
});

test('no message is drawn wider than the screen it is on', async ({ page }) => {
  // **Reported as "the text pushes flush against the white outline". It was not
  // flush, it was off the edge**: `Извините` was drawn 810px wide in a 368px box and
  // Tamil's `காவல்துறையை அழையுங்கள்` ran 349px past the screen. `.board-message` is a
  // `<button>`, the HTML rendering spec gives a button `align-items: center`, and a
  // centred flex item is shrink-to-fit -- so the paragraph grew to its own
  // max-content width, and `fitMessage`'s width test, which measures that
  // paragraph's content box, was comparing the ink with itself and passing at every
  // size. Four scripts, every cell, both orientations, measured as ink against the
  // viewport rather than as any box metric, because a box is what lied last time.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [target, board] of [['zh-Hans', 'emergency'], ['de', 'emergency'],
    ['ta', 'emergency'], ['ru', 'intro']]) {
    await page.goto(`/conversation.html?target=${target}&source=en&board=${board}`);
    await expect(page.locator('.board-cell').first()).toBeVisible();
    const cells = page.locator('.board-cell:not([disabled])');
    for (let i = 0; i < await cells.count(); i += 1) {
      const cell = cells.nth(i);
      if ((await cell.getAttribute('class') ?? '').includes('beacon')) continue;
      await cell.click();
      const big = page.locator('.board-message-text');
      if (!(await big.count())) { await page.keyboard.press('Escape'); continue; }
      for (const turned of [false, true]) {
        if (turned) await page.locator('.board-turn').click();
        const gap = await big.evaluate((el) => {
          let near = Infinity;
          for (const node of el.childNodes) {
            const range = document.createRange();
            range.selectNodeContents(node);
            // A full-width CJK mark is a whole em with its ink in the left third,
            // and it may hang so that the empty right half of its box is off the
            // surface; the ink is what must stay on screen, so its box is judged
            // by its left half.
            const wide = node instanceof HTMLElement
              && /[\u3000-\u303f\uff01-\uff60]$/u.test(node.textContent ?? '');
            for (const box of range.getClientRects()) {
              if (!box.height) continue;
              const right = wide ? box.left + box.width / 2 : box.right;
              near = Math.min(near, box.left, box.top, innerWidth - right, innerHeight - box.bottom);
            }
          }
          return Math.round(near);
        });
        expect(gap, `${target} ${await big.textContent()}${turned ? ' turned' : ''}`)
          .toBeGreaterThan(0);
      }
      await page.locator('.board-turn').click();
      await page.locator('.board-message').click({ position: { x: 3, y: 3 } });
      await expect(page.locator('.board-stage')).toBeHidden();
    }
  }
});

test('turning the screen sideways sets a long phrase larger', async ({ page }) => {
  // Nothing here breaks a word in half, so the longest word in a message sets the
  // type size -- eleven characters of Russian hold one to 42px in 310px of line. The
  // turn is worth the long axis of the phone, and the fitter has to measure it with
  // the rotation dropped: client rects are reported in viewport space, so a turned
  // stage hands back every line's thickness where its length belongs, which reads as
  // far too wide at every size and pinned the text at the floor.
  //
  // Russian, because the turn is for a word that cannot break: `Извините` is one
  // word of eight letters and holds the upright size on its own, where a Chinese
  // question wraps two characters to a line and fits upright nearly as large as
  // it does turned.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=ru&source=en&board=intro');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="sorry"]').click();
  const big = page.locator('.board-message-text');
  const size = () => big.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  const lines = () => big.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return [...range.getClientRects()].filter((r) => r.height > 0).length;
  });
  const upright = { px: await size(), lines: await lines() };
  const turn = page.locator('.board-turn');
  await turn.click();
  await expect(turn).toHaveAttribute('aria-pressed', 'true');
  const sideways = { px: await size(), lines: await lines() };
  // One word: one line upright at the width's limit, one longer line sideways.
  expect(sideways.px).toBeGreaterThan(upright.px);
  // One word is one line either way; a longer phrase would take fewer.
  expect(sideways.lines).toBeLessThanOrEqual(upright.lines);
  // And the stage still covers exactly the screen, rather than a rotated box hanging
  // off two edges of it.
  const stage = await page.locator('.board-stage').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  });
  expect(stage).toEqual([0, 0, 390, 844]);
  // Turning it back is the same control, and returns the same size.
  await turn.click();
  expect(await size()).toBeCloseTo(upright.px, 0);
});

test('every row of a board is on the screen', async ({ page }) => {
  // `grid-auto-rows: 1fr` needs a definite height to divide, and the page had only a
  // floor -- so the emergency board settled on six 118px rows where 111px fitted and
  // hung its last row, the two beacons, 38px off the bottom edge. A board whose
  // safety controls are half drawn below the fold is worse than one that scrolls.
  for (const [w, h, board] of /** @type {[number,number,string][]} */ ([
    [390, 844, 'emergency'], [360, 640, 'emergency'], [390, 844, 'transport'],
  ])) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`/conversation.html?target=zh-Hans&source=en&board=${board}`);
    await expect(page.locator('.board-cell').first()).toBeVisible();
    const fit = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('.board-cell')];
      return {
        past: Math.max(...cells.map((c) => Math.round(c.getBoundingClientRect().bottom)))
          - innerHeight,
        scrolls: document.documentElement.scrollHeight - innerHeight,
      };
    });
    expect(fit.past, `${board} at ${w}x${h}`).toBeLessThanOrEqual(0);
    expect(fit.scrolls).toBe(0);
  }
});

test('characters in a square script line up, and the punctuation sits outside them', async ({ page }) => {
  // **Reported from a phone.** `救命！` set large enough to wrap breaks as `救` / `命！`,
  // because no line may begin with a closing mark — and centring each line then puts
  // the `救` on the midline while the `命` is pushed half a character left of it by the
  // `！`. Two characters that should be a column, visibly out of line. Aligning the
  // lines to each other and centring the block makes the characters the column and
  // the punctuation the thing that sits off to the side.
  await page.setViewportSize({ width: 390, height: 844 });
  const lines = () => page.locator('.board-message-text').evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    // The hanging mark is what sits outside the column, so it is not one of the lines.
    const hang = el.querySelector('.board-message-punct');
    if (hang) range.setEndBefore(hang);
    return {
      columns: el.classList.contains('board-text-columns'),
      lefts: [...range.getClientRects()].filter((r) => r.height > 0)
        .map((r) => Math.round(r.left)),
    };
  });

  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency&screen=medical');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="hospital"]').click();
  const han = await lines();
  expect(han.lefts.length).toBeGreaterThan(1);
  // Every line starts in the same place, which is what makes them a column. The
  // columns class is the mechanism for lines of unequal length; lines of equal
  // length are a column already, and the fitter leaves them alone.
  expect(new Set(han.lefts).size).toBe(1);

  // **Not for a proportional script.** Aligning Latin lines buys a ragged right edge
  // and no column, because the characters are not on an em square to begin with.
  await page.goto('/conversation.html?target=de&source=en&board=emergency&screen=medical');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="hospital"]').click();
  const latin = await lines();
  expect(latin.columns).toBe(false);
  expect(latin.lefts.length).toBeGreaterThan(1);
  expect(new Set(latin.lefts).size).toBeGreaterThan(1);
});

test('the SOS screen has nothing in the middle of it', async ({ page }) => {
  // The Morse *is* the message: the middle of the screen is the part doing the
  // signalling, and a word there costs lit area on the white frames and competes with
  // the flash on the black ones. `SOS` is also not a word in most of these languages.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="sos"]').click();
  await expect(page.locator('.beacon-sos')).toBeVisible();
  const shape = await page.evaluate(() => {
    const word = /** @type {HTMLElement} */ (document.querySelector('.beacon-word'));
    const hint = /** @type {HTMLElement} */ (document.querySelector('.beacon-hint'));
    return {
      // Present for the alert to announce, and taking no room.
      announces: (word.textContent ?? '').length > 0,
      wordInk: Math.round(word.getBoundingClientRect().width),
      hintFromBottom: Math.round(innerHeight - hint.getBoundingClientRect().bottom),
      middleClear: [...document.querySelectorAll('.beacon *')].every((el) => {
        const r = el.getBoundingClientRect();
        return r.width < 2 || r.top > innerHeight * 0.75 || r.bottom < innerHeight * 0.25;
      }),
    };
  });
  expect(shape.announces).toBe(true);
  expect(shape.wordInk).toBeLessThan(3);
  expect(shape.hintFromBottom).toBeLessThan(60);
  expect(shape.middleClear).toBe(true);

  // The attention beacon is the opposite case: its word is the point, and it is the
  // listener's own.
  await page.locator('.beacon').click({ position: { x: 4, y: 4 } });
  await page.locator('[data-button="attention"]').click();
  const word = page.locator('.beacon-word');
  await expect(word).toHaveAttribute('lang', 'zh-Hans');
  expect(await word.evaluate((el) => Math.round(el.getBoundingClientRect().width)))
    .toBeGreaterThan(100);
});

test('a time of day and a bare number are answers, not only a duration', async ({ page }) => {
  // **The gap all three tree audits found independently.** With only a duration to
  // offer, the answer space for "what time does it open?" contained no time at all --
  // its one substantive cell was "It is closed", so at eight in the morning the owner
  // read back a false statement when the answer was "opens at ten". A price and a
  // platform number were unsayable for the same reason. None of the three needs a
  // translation: CLDR formats all of them, which is why a keypad is worth having
  // where a phrase would cost fifty-one rows.
  await page.setViewportSize({ width: 390, height: 844 });

  /** @param {string} board @param {string} button */
  const keypad = async (board, button) => {
    await page.goto(`/conversation.html?target=zh-Hans&source=en&board=${board}`);
    await expect(page.locator('.board-cell').first()).toBeVisible();
    await page.locator(`[data-button="${button}"]`).click();
    await page.locator(EXCHANGE).first().click();
    await expect(page.locator('.board-answer').first()).toBeVisible();
  };

  // A clock, asked for with the platform's own control: it knows this reader's
  // convention, and hands back one unambiguous `HH:MM` whatever it displayed.
  await keypad('time', 'now');
  await page.locator('.board-answer-entry').click();
  const field = page.locator('.board-entry-amount');
  await expect(field).toHaveAttribute('type', 'time');
  // No unit buttons: a time of day is one thing, and three greyed cells beside it
  // would be furniture.
  await expect(page.locator('.board-entry-units')).toHaveCount(0);
  await field.fill('14:30');
  // The listener sees their own convention...
  await expect(page.locator('.board-entry-preview')).toHaveText('14:30');
  await page.locator('.board-entry-confirm').click();
  // ...and the owner reads theirs, from the same structured value.
  await expect(page.locator('.board-message-text')).toHaveText('2:30 PM');

  // A bare number, for how many. Same keypad shape, no units.
  await keypad('pharmacy&screen=dosage', 'how-much');
  await page.locator('.board-answer-entry').click();
  await expect(page.locator('.board-entry-units')).toHaveCount(0);
  await page.locator('.board-entry-amount').fill('2');
  await expect(page.locator('.board-entry-preview')).toHaveText('2');
  await page.locator('.board-entry-confirm').click();
  await expect(page.locator('.board-message-text')).toHaveText('2');

  // A price is a number in a currency, so its keypad has the currencies as its units.
  await keypad('shopping', 'howmuch');
  await page.locator('.board-answer-entry').click();
  await expect(page.locator('.board-entry-units')).toHaveCount(1);
  await page.locator('.board-entry-amount').fill('250');
  await expect(page.locator('.board-entry-preview')).toHaveText('¥250');

  // A duration still has its units, and still refuses what is not one.
  await keypad('time', 'wait');
  await page.locator('.board-answer-entry').click();
  await expect(page.locator('.board-entry-units')).toHaveCount(1);
  await page.locator('.board-entry-amount').fill('25');
  await expect(page.locator('.board-entry-preview')).toHaveText('25分钟');
  await page.locator('.board-entry-amount').fill('-3');
  await expect(page.locator('.board-entry-confirm')).toBeDisabled();

  // **Two keypads in one set, which is why the action carries which one was tapped.**
  // A departure is answered in minutes from now or at a time, and those are two cells
  // opening two different keyboards.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="station"]').click();
  await page.locator('[data-button="nextone"]').click();
  await page.locator(EXCHANGE).first().click();
  const entries = page.locator('.board-answer-entry');
  await expect(entries).toHaveCount(2);
  await entries.last().click();
  await expect(page.locator('.board-entry-amount')).toHaveAttribute('type', 'time');
});

test('Reply is the one control drawn for the stranger, and the answers fit sideways @smoke', async ({ page }) => {
  // Two things a phone showed. **Reply was one outlined control among three**, though
  // it is the only one on the screen addressed to the person being handed the phone —
  // who has a second to work out that a screen in their own language can be answered.
  // And **the answers had no fitter**: their size was a `vw` clamp, blind to how much
  // text a cell holds and to how tall the screen is, so held sideways it resolved to
  // 33px and drew `这里面没有我想说的` out through the bottom of its own button.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=directions');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="which-way"]').click();

  const reply = page.locator('.board-reply');
  const turn = page.locator('.board-turn');
  const shape = await reply.evaluate((el) => ({
    px: Number.parseFloat(getComputedStyle(el).fontSize),
    weight: getComputedStyle(el).fontWeight,
    filled: getComputedStyle(el).backgroundColor,
    arrow: (el.querySelector('.board-reply-arrow')?.textContent ?? '').trim(),
  }));
  expect(shape.weight).toBe('700');
  expect(shape.arrow).toBe('→');
  // Larger than the control beside it, and filled where that one is outlined.
  expect(shape.px).toBeGreaterThan(
    await turn.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)));
  expect(shape.filled).not.toBe('rgba(0, 0, 0, 0)');

  // The arrow is a glyph, so it gets no bidi treatment and is turned over by hand.
  await page.goto('/conversation.html?target=ar&source=en&board=directions');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="which-way"]').click();
  await expect(page.locator('.board-reply')).toHaveAttribute('dir', 'rtl');
  expect(await page.locator('.board-reply-arrow')
    .evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');

  // Sideways: no answer overflows its own button, and the grid uses the width it has
  // rather than leaving a short last row and a scroll.
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=directions');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="which-way"]').click();
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer').first()).toBeVisible();
  const grid = await page.evaluate(() => {
    const list = /** @type {HTMLElement} */ (document.querySelector('.board-answers'));
    const cells = [...document.querySelectorAll('.board-answer')];
    let spill = 0;
    for (const cell of cells) {
      const range = document.createRange();
      range.selectNodeContents(/** @type {Node} */ (cell.querySelector('.board-answer-label')));
      const box = cell.getBoundingClientRect();
      for (const ink of range.getClientRects()) {
        if (!ink.height) continue;
        spill = Math.max(spill, box.top - ink.top, ink.bottom - box.bottom,
          box.left - ink.left, ink.right - box.right);
      }
    }
    return {
      spill: Math.round(spill),
      scrolls: list.scrollHeight - list.clientHeight,
      columns: new Set(cells.map((c) => Math.round(c.getBoundingClientRect().left))).size,
    };
  });
  expect(grid.spill).toBeLessThanOrEqual(0);
  expect(grid.scrolls).toBe(0);
  // Ten answers across a 740px screen: five columns and two full rows, not four and
  // a row of two.
  expect(grid.columns).toBeGreaterThanOrEqual(5);
});

test('phrase and reply boards fill the width and keep their cells readable', async ({ page }) => {
  // **Reported as "I am not sure the desktop view of converse works", and it did not.**
  // `grid-auto-rows: 1fr` shares the height between the rows, which is right on a
  // phone — and once the page was given a definite height so that every row would be
  // on screen, it started doing the same to a 1000px window: twelve buttons came out
  // as eight towers 147px wide and 435px tall, with "Please call the police" set one
  // word to a line. The column floor is the other half: it has to be high enough that
  // twelve buttons divide evenly on a screen held sideways and low enough that a
  // 360px phone still fits two, and 10rem is the only value that is both.
  for (const [w, h, name] of /** @type {[number,number,string][]} */ ([
    [3840, 2160, 'a 4K desktop'], [1680, 1000, 'a wide desktop'], [1280, 800, 'a laptop'], [820, 1180, 'a tablet'],
    [740, 360, 'a phone held sideways'], [390, 844, 'a phone'], [360, 640, 'a small phone'],
  ])) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
    await expect(page.locator('.board-cell').first()).toBeVisible();
    const shape = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('.board-cell')];
      const box = cells[0].getBoundingClientRect();
      const grid = /** @type {HTMLElement} */ (document.querySelector('.board-grid'))
        .getBoundingClientRect();
      return {
        columns: new Set(cells.map((c) => Math.round(c.getBoundingClientRect().left))).size,
        aspect: box.width / box.height,
        past: Math.round(Math.max(...cells.map((c) => c.getBoundingClientRect().bottom)))
          - innerHeight,
        gridWidth: Math.round(grid.width),
        offCentre: Math.round(Math.abs(grid.left - (innerWidth - grid.right))),
      };
    });
    // Never one column: that is twelve rows and a board nobody can take in at a
    // glance, which is the whole premise of the format.
    expect(shape.columns, name).toBeGreaterThan(1);
    // Never a tower. Half as wide as it is tall is the limit; the broken desktop was
    // 0.34 and the worst legitimate shape here is a phone showing six buttons.
    expect(shape.aspect, name).toBeGreaterThan(0.5);
    // And the whole grid is on the screen, which is what the definite height bought.
    expect(shape.past, name).toBeLessThanOrEqual(0);
    // Fill the screen between the app gutters, with a stable number of columns.
    expect(shape.gridWidth, name).toBeGreaterThanOrEqual(w - 32);
    expect(shape.columns, name).toBeLessThanOrEqual(4);
    expect(shape.offCentre, name).toBeLessThanOrEqual(1);
  }

  // The answer grid is the same kind of grid on the same kind of screen, and was the
  // same eight towers until it got the same treatment.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=directions');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('[data-button="which-way"]').click();
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer').first()).toBeVisible();
  const answers = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.board-answer')];
    const box = cells[0].getBoundingClientRect();
    return {
      aspect: box.width / box.height,
      // The way out lines up with the panel rather than with the screen: it is a way
      // *back*, and in the middle of a wide window it reads as one more answer.
      backLeft: Math.round(document.querySelector('.board-back')
        ?.getBoundingClientRect().left ?? -1),
      gridLeft: Math.round(box.left),
    };
  });
  expect(answers.aspect).toBeGreaterThan(0.5);
  expect(answers.backLeft).toBe(answers.gridLeft);
});

test('the emergency topic is the red one, across the top when the count is odd', async ({ page }) => {
  // The one topic that has to be found without reading. An odd number of cells in two
  // columns leaves a gap at the foot; the emergency one takes the whole first row instead.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  const alarm = page.locator('[data-button="emergency"]');
  await expect(alarm).toBeVisible();
  const look = () => alarm.evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor, wide: el.getBoundingClientRect().width,
    grid: /** @type {HTMLElement} */ (el.parentElement).clientWidth, mark: Boolean(el.querySelector('.board-cell-topic')),
  }));
  const odd = await look();
  expect(odd.bg).toBe('rgb(179, 38, 30)');
  // Every topic wears the silhouette of what it is about, drawn rather than fetched.
  expect(odd.mark).toBe(true);
  await expect(page.locator('.board-cell .board-cell-topic')).toHaveCount(13);
  // Thirteen contexts, Most used among them: odd, so the emergency one takes the first
  // row rather than leaving a gap at the foot.
  expect(odd.wide).toBeGreaterThan(odd.grid * 0.9);
  // One of the reader's own makes it even, and the emergency one is a cell like the rest.
  await page.locator('#board-add-bar').click();
  await page.locator('dialog.context-ask input').fill('Hotel');
  await page.locator('dialog.context-ask').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#board-title')).toHaveText('Hotel');
  await page.locator('#board-up').click();
  await expect(page.locator('.board-cell-own')).toBeVisible();
  expect((await look()).wide).toBeLessThan(odd.grid * 0.6);
});

test('a button that opens more buttons comes to a point, and the list of contexts does not', async ({ page }) => {
  // The shape is the arrow now: no chevron for the label to make room for.
  const shapeOf = (/** @type {import('@playwright/test').Locator} */ cell) => cell.evaluate(
    (el) => ({ clip: getComputedStyle(el).clipPath, after: getComputedStyle(el, '::after').content }));
  await page.goto(BOARD);
  const more = await shapeOf(page.locator('[data-button="focus"]'));
  expect(more.clip).toMatch(/^polygon\(/);
  expect(more.after).toBe('none');
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await expect(page.locator('[data-button="time"]')).toBeVisible();
  expect((await shapeOf(page.locator('[data-button="time"]'))).clip).toBe('none');
});

test('turning turns what is on the bar in place, and moves nothing', async ({ page }) => {
  // Turning the whole bar moved every control in it. Now the bar keeps its shape and
  // each glyph turns where it stands -- the arrow, the icons, and the topic's letters,
  // which run from the right, down the page for whoever has turned the phone -- while
  // the grid turns as a whole. Backing out to the contexts keeps the turn.
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const places = () => page.evaluate(() => ['board-up', 'board-add-bar', 'board-turn-bar']
    .map((id) => { const r = /** @type {HTMLElement} */ (document.getElementById(id)).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); }));
  const before = await places();
  await page.locator('#board-turn-bar').click();
  const main = page.locator('.board-main');
  await expect(main).toHaveClass(/board-main-turned/);
  expect(await places()).toEqual(before);
  expect(await page.locator('.board-bar').evaluate((el) => getComputedStyle(el).writingMode)).toBe('horizontal-tb');
  expect(await page.locator('.board-grid').evaluate((el) => getComputedStyle(el).writingMode)).toBe('vertical-rl');
  // An English label stays a plain line: a column of turned Latin letters is not how
  // English is read. Only a script written a character at a time turns (below).
  await expect(page.locator('#board-title .board-letter')).toHaveCount(0);
  expect(await page.locator('.board-up-arrow').evaluate((el) => getComputedStyle(el).rotate)).toBe('90deg');
  await page.locator('#board-up').click();
  // Still the word it was, for a screen reader: only the letters' drawing turned.
  await expect(page.locator('#board-title')).toHaveText('Context');
  await expect(main).toHaveClass(/board-main-turned/);
  // The silhouettes behind the words turn with them: a writing mode turns only text.
  expect(await page.locator('.board-cell-topic').first().evaluate((el) => getComputedStyle(el).rotate)).toBe('90deg');
  await expect(page.locator('#board-turn-bar')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#board-turn-bar').click();
  await expect(main).not.toHaveClass(/board-main-turned/);
  await expect(page.locator('#board-title .board-letter')).toHaveCount(0);
  // A Chinese reader's topic is a column of characters, which is a way Chinese is read,
  // so its letters turn -- and still nothing on the bar moves.
  await page.goto('/conversation.html?target=en&source=zh-Hans&board=spa');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const zhBefore = await places();
  await page.locator('#board-turn-bar').click();
  await expect(page.locator('#board-title .board-letter').first()).toBeVisible();
  expect(await places()).toEqual(zhBefore);
});

test('a message keeps white type on a dark fill in the dark', async ({ browser }) => {
  // The theme's blue, red and green are lifted in the dark to read as text on a dark
  // page; as a fill behind white type they washed the sentence and the Turn arrow out.
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  try {
    await page.goto(BOARD);
    await page.locator('[data-button="gentler"]').click();
    const ratio = await page.locator('.board-stage').evaluate((el) => {
      const lum = (/** @type {string} */ css) => {
        const [r, g, b] = (css.match(/\d+/g) ?? []).slice(0, 3).map(Number).map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return (1.05) / (lum(getComputedStyle(el).backgroundColor) + 0.05);
    });
    expect(ratio).toBeGreaterThan(4.5);
  } finally {
    await context.close();
  }
});

test('Reply keeps even padding, a buffer, and sits with the sentence', async ({ page }) => {
  // Reported: a band above and below its words, the far corner with a hand's width of
  // nothing before it, and a gulf between it and a short sentence. Its words sit
  // inside its padding with the space round them even, and the three spaces in the
  // frame -- above the sentence, between the two, under Reply -- read as one: each the
  // space between two of the sentence's lines, measured to ink, the owner's measure.
  // A line's box is its ink and `inset` more above and below, so to boxes the two
  // spaces at the sentence are short of the one under Reply by exactly that.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=en&source=es&board=food');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('.board-cell-asks:not([disabled])').first().click();
  const reply = page.locator('.board-reply');
  await expect(reply).toBeVisible();
  await page.waitForTimeout(400);
  const m = await page.evaluate(() => {
    const r = /** @type {HTMLElement} */ (document.querySelector('.board-reply'));
    const box = r.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(r);
    const ink = range.getBoundingClientRect();
    const text = /** @type {HTMLElement} */ (document.querySelector('.board-message-text'));
    const lines = [...(() => { const t = document.createRange(); t.selectNodeContents(text); return t.getClientRects(); })()].filter((l) => l.height);
    const surface = /** @type {HTMLElement} */ (document.querySelector('.board-message'));
    const frame = surface.getBoundingClientRect();
    // Distances to the frame's drawn line, which sits inside the surface's edge.
    const line = -Number.parseFloat(getComputedStyle(surface).outlineOffset);
    const textTop = Math.min(...lines.map((l) => l.top));
    const textBottom = Math.max(...lines.map((l) => l.bottom));
    return {
      side: ink.left - box.left, top: ink.top - box.top,
      inside: ink.left >= box.left && ink.right <= box.right,
      gapToText: box.top - textBottom, toFrameSide: Math.min(box.left - frame.left, frame.right - box.right),
      above: textTop - (frame.top + line), below: frame.bottom - line - box.bottom,
      inset: (Number.parseFloat(getComputedStyle(text).lineHeight)
        - 0.88 * Number.parseFloat(getComputedStyle(text).fontSize)) / 2,
    };
  });
  expect(m.inside).toBe(true);
  // A text range's box reaches the face's ascender, a third of an em above the
  // capitals, so the band it measures above the words reads small; what was reported
  // was a band *bigger* than the sides, and nothing wildly uneven either way.
  expect(m.top).toBeLessThanOrEqual(m.side + 1);
  expect(m.side).toBeLessThan(m.top * 3 + 4);
  expect(m.gapToText).toBeGreaterThan(12);
  expect(m.toFrameSide).toBeGreaterThan(12);
  expect(Math.abs(m.above + m.inset - m.below)).toBeLessThan(2);
  expect(Math.abs(m.gapToText + m.inset - m.below)).toBeLessThan(2);
});

test('a button of your own can carry the answers a stranger might give', async ({ page }) => {
  // Trees were screens only; a button can now be a question too. Each answer is added
  // with the plus, indented under the button, and taken away with its own minus --
  // none shown until asked for, so the form stays three boxes by default.
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-add-bar').click();
  const box = page.locator('.board-editor');
  const form = box.locator('.board-editor-form').first();
  const fields = form.locator(':scope > .board-editor-field input');
  await fields.nth(0).fill('water');
  await fields.nth(1).fill('Is there water?');
  await fields.nth(2).fill('有水吗？');
  const rows = form.locator('.board-editor-answer');
  await expect(rows).toHaveCount(0);
  const add = form.getByRole('button', { name: 'Add an answer they might give' });
  await add.click();
  await add.click();
  await rows.nth(0).locator('input').nth(0).fill('有');
  await rows.nth(0).locator('input').nth(1).fill('Yes');
  await rows.nth(1).locator('input').nth(0).fill('没有');
  await rows.nth(1).locator('input').nth(1).fill('No');
  await add.click();
  await rows.nth(2).getByRole('button', { name: 'Remove this answer' }).click();
  await expect(rows).toHaveCount(2);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await box.locator('.dialog-head .speaker-close').click();

  await page.locator('.board-cell', { hasText: 'water' }).click();
  await expect(page.locator('.board-message-text')).toHaveText('有水吗？');
  await page.locator('.board-reply').click();
  // Their answers, and "none of these" after them.
  await expect(page.locator('.board-answer')).toHaveCount(3);
  const said = await page.locator('.board-answer').allTextContents();
  expect(said[0]).toContain('有');
  expect(said[1]).toContain('没有');
  await page.locator('.board-answer').first().click();
  // Read back to the owner in their own words.
  await expect(page.locator('.board-message-text')).toHaveText('Yes');
});

test('a button that says your name asks for it once, says it, and a hold clears it', async ({ page }) => {
  // "My name is {}" is in the corpus in every language; the name is the one thing it
  // cannot know. Unfilled, the button is greyed with an empty box -- two signals --
  // and the first press asks for the name instead of showing a sentence with a hole.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  const cell = page.locator('[data-button="myname"]');
  await expect(cell).toHaveClass(/board-cell-unset/);
  await expect(cell.locator('.board-cell-label')).toHaveText('My name is ____');
  await cell.click();
  const ask = page.locator('dialog.about-ask');
  await expect(ask.locator('input')).toBeFocused();
  await ask.locator('input').fill('Nikolai');
  await ask.getByRole('button', { name: 'Save' }).click();
  // Given, it is a normal button with a ticked box, and its label says the name.
  await expect(cell).toHaveClass(/board-cell-set/);
  await expect(cell.locator('.board-cell-label')).toHaveText('My name is Nikolai');
  await cell.click();
  await expect(page.locator('.board-message-text')).toHaveText('我叫Nikolai');
  // The owner's own letters carry the name as they wrote it: they know how to say it.
  await expect(page.locator('.gloss-say')).toContainText('Nikolai');
  await dismiss(page);
  // It is kept, and a hold -- a right click here -- clears it for the next person. The
  // reload comes back to the same screen.
  await page.reload();
  await expect(cell).toHaveClass(/board-cell-set/);
  await cell.click({ button: 'right' });
  await expect(cell).toHaveClass(/board-cell-unset/);
  await expect(page.locator('.board-message-text')).toHaveCount(0);
});

test('a name built from its sounds goes into a button of the reader\'s own, in the listener\'s letters', async ({ page }) => {
  // A hotel's or a street's name is sounds, which this app can write in any script
  // without translating anything.
  await page.goto('/conversation.html?target=ja&source=en&board=lodging');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-add-bar').click();
  const box = page.locator('.board-editor');
  await box.getByText('A name, spelled by its sounds').click();
  const key = (/** @type {string} */ sound) => box.locator('.sound-key').filter({ has: page.locator('small').getByText(sound, { exact: true }) });
  for (const sound of ['n', 'i', 'k', 'ə', 'l', 'aɪ']) await key(sound).click();
  await box.getByRole('button', { name: 'Add it to their sentence' }).click();
  // The listener's sentence: the one field written in their language.
  await expect(box.locator('.board-editor-field input[lang="ja"]').first()).toHaveValue('ニカライ');
});

test('a name built from its sounds is written in the listener\'s letters, and as typed for the owner', async ({ page }) => {
  // "Nikolai" is a string of foreign letters to a Japanese listener, and their phone's
  // voice spells it or guesses. Built from its sounds, it is written to them in their
  // own letters -- by the respeller that writes their sentences in the owner's letters,
  // run the other way -- while the owner's button still says it as they typed it.
  await page.goto('/conversation.html?target=ja&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  await page.locator('[data-button="myname"]').click();
  const ask = page.locator('dialog.about-ask');
  await ask.locator('input').fill('Nikolai');
  // Open from the start: folded, it was not found.
  await expect(ask.locator('.sound-key').first()).toBeVisible();
  // The tiles start from a guess at the typed letters, to be heard and corrected; this
  // reader clears it and builds the name tile by tile.
  await expect(ask.locator('.sound-heard')).not.toHaveText('');
  const chips = ask.locator('.sound-chip');
  for (let n = await chips.count(); n > 0; n -= 1) await ask.getByRole('button', { name: 'Delete' }).click();
  await expect(chips).toHaveCount(0);
  const key = (/** @type {string} */ sound) => ask.locator('.sound-key').filter({ has: page.locator('small').getByText(sound, { exact: true }) });
  for (const sound of ['n', 'i', 'k', 'ə', 'l', 'aɪ']) await key(sound).click();
  await expect(ask.locator('.sound-heard')).toHaveText('ニカライ');
  // A sound picked out is replaced by the next key; the delete key takes the last.
  await ask.locator('.sound-chip').nth(3).click();
  await key('o').click();
  await key('s').click();
  await ask.getByRole('button', { name: 'Delete' }).click();
  await expect(ask.locator('.sound-chip')).toHaveText(['n', 'i', 'k', 'o', 'l', 'aɪ']);
  await expect(ask.locator('.sound-heard')).toHaveText('ニコライ');
  await ask.getByRole('button', { name: 'Save' }).click();
  const cell = page.locator('[data-button="myname"]');
  await expect(cell.locator('.board-cell-label')).toHaveText('My name is Nikolai');
  await cell.click();
  await expect(page.locator('.board-message-text')).toContainText('ニコライ');
  // A listener who reads the letters it was typed in reads it as typed.
  await page.goto('/conversation.html?target=de&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  await page.locator('[data-button="myname"]').click();
  await expect(page.locator('.board-message-text')).toContainText('Nikolai');
});

test('the keyboard of sounds is the owner\'s: a key per spelling in their letters, sized as a phone\'s keys', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [source, reading, tellsHfromX] of [['en', 'neekolye', false], ['de', 'nikolaj', true]]) {
    await page.goto(`/conversation.html?target=ja&source=${source}&board=intro&screen=about`);
    await page.locator('[data-button="myname"]').click();
    const ask = page.locator('dialog.about-ask');
    const key = (/** @type {string} */ sound) => ask.locator('.sound-key').filter({ has: page.locator('small').getByText(sound, { exact: true }) });
    // /h/ and /x/ are both "ha" to an English reader, so one key, the plain sound; a
    // German reader writes them apart.
    await expect(key('h')).toHaveCount(1);
    await expect(key('x')).toHaveCount(tellsHfromX ? 1 : 0);
    // Seven to a row on a phone, every key the same size: German's "tscha" is set
    // smaller to fit its key rather than broken over two lines.
    const boxes = await ask.locator('.sound-keys').first().locator('.sound-key')
      .evaluateAll((keys) => keys.map((k) => { const r = k.getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height) }; }));
    expect(boxes.filter((b) => b.top === boxes[0].top).length).toBeGreaterThanOrEqual(7);
    expect(new Set(boxes.map((b) => b.height)).size).toBe(1);
    for (const sound of ['n', 'i', 'k', 'o', 'l', 'aɪ']) await key(sound).click();
    // What was built, in the listener's letters and in the owner's own.
    await expect(ask.locator('.sound-heard')).toHaveText('ニコライ');
    await expect(ask.locator('.sound-reading')).toHaveText(reading);
    await expect(ask.locator('.sound-actions').getByRole('button', { name: /Delete|Löschen/ })).toBeVisible();
  }
});

test('where you are from is chosen from every country, and said in the listener\'s word for it', async ({ page }) => {
  // Every country and the continents, in the owner's own words, sorted as their
  // language sorts; the listener is told in theirs. Held, it clears like the name.
  await page.goto('/conversation.html?target=ja&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  const cell = page.locator('[data-button="from"]');
  await expect(cell).toHaveClass(/board-cell-unset/);
  await cell.click();
  const ask = page.locator('dialog.about-country');
  const choices = ask.locator('option');
  expect(await choices.count()).toBe(251);
  await expect(choices.nth(1)).toHaveText('Africa');
  await ask.locator('select').selectOption('CA');
  await ask.getByRole('button', { name: 'Save' }).click();
  await expect(cell.locator('.board-cell-label')).toHaveText('I am from Canada');
  await cell.click();
  await expect(page.locator('.board-message-text')).toHaveText('カナダから来ました');
  await dismiss(page);
  await cell.click({ button: 'right' });
  await expect(cell).toHaveClass(/board-cell-unset/);
});

test('a screen is rearranged by dragging, from the settings, and keeps its order', async ({ page }) => {
  // The board's order is its author's; the reader's is theirs. Settings open the mode,
  // a button picked up lands where it is let go, the arrow keys move one a place, and
  // Done keeps the order across a reload.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  const ids = () => page.$$eval('#board-grid [data-button]', (els) => els.map((e) => /** @type {HTMLElement} */ (e).dataset.button));
  const before = await ids();
  await page.locator('#site-menu').click();
  await page.getByRole('button', { name: 'Rearrange buttons' }).click();
  await expect(page.locator('#board-grid')).toHaveClass(/board-grid-arranging/);
  // Picked up, a press says nothing.
  const from = /** @type {{x:number,y:number,width:number,height:number}} */ (await page.locator('[data-button="hello"]').boundingBox());
  const to = /** @type {{x:number,y:number,width:number,height:number}} */ (await page.locator('[data-button="write"]').boundingBox());
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 10; k += 1) {
    await page.mouse.move(from.x + from.width / 2 + ((to.x - from.x) * k) / 10, from.y + from.height / 2 + ((to.y - from.y) * k) / 10);
  }
  await page.mouse.up();
  await expect(page.locator('.board-message-text')).toHaveCount(0);
  const dragged = await ids();
  expect(dragged.indexOf('hello')).toBe(dragged.indexOf('write') + 1);
  // One place later by the keyboard.
  await page.locator('[data-button="hello"]').focus();
  await page.keyboard.press('ArrowRight');
  const keyed = await ids();
  expect(keyed.indexOf('hello')).toBe(dragged.indexOf('hello') + 1);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#board-grid')).not.toHaveClass(/board-grid-arranging/);
  await page.reload();
  await expect(page.locator('#board-grid [data-button]').first()).toBeVisible();
  expect(await ids()).toEqual(keyed);
  expect(keyed).not.toEqual(before);
});

test('a button dropped on the bin is taken off the screen, asked once, and comes back from the editor', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  const ids = () => page.$$eval('#board-grid [data-button]', (els) => els.map((e) => /** @type {HTMLElement} */ (e).dataset.button));
  await expect(page.locator('#board-grid [data-button]').first()).toBeVisible();
  const arrangeMode = async () => {
    await page.locator('#site-menu').click();
    await page.getByRole('button', { name: 'Rearrange buttons' }).click();
  };
  /** @param {string} id */
  const toBin = async (id) => {
    const from = /** @type {{x:number,y:number,width:number,height:number}} */ (await page.locator(`[data-button="${id}"]`).boundingBox());
    const bin = /** @type {{x:number,y:number,width:number,height:number}} */ (await page.locator('.board-arrange-bin').boundingBox());
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    for (let k = 1; k <= 10; k += 1) {
      await page.mouse.move(from.x + from.width / 2 + ((bin.x + bin.width / 2 - from.x - from.width / 2) * k) / 10,
        from.y + from.height / 2 + ((bin.y + bin.height / 2 - from.y - from.height / 2) * k) / 10);
    }
    await expect(page.locator('.board-arrange-bin')).toHaveClass(/board-arrange-bin-over/);
    await page.mouse.up();
  };
  await arrangeMode();
  await expect(page.locator('.board-arrange-bin')).toHaveText('Drop here to remove');
  // Asked first; kept, it stays.
  await toBin('bye');
  const ask = page.locator('dialog.confirm-ask');
  await expect(ask).toContainText('Goodbye');
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(ask).toHaveCount(0);
  expect(await ids()).toContain('bye');
  // Taken off, and not asked again once the box is ticked.
  await toBin('bye');
  await ask.getByRole('checkbox', { name: 'Don’t ask again' }).check();
  await ask.getByRole('button', { name: 'Take it off' }).click();
  await expect(page.locator('[data-button="bye"]')).toHaveCount(0);
  await toBin('thanks');
  await expect(page.locator('[data-button="thanks"]')).toHaveCount(0);
  await expect(ask).toHaveCount(0);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await expect(page.locator('#board-grid [data-button]').first()).toBeVisible();
  expect(await ids()).not.toContain('bye');
  // A board's own button is switched off, not deleted: the editor switches it back on.
  await page.locator('#board-add-bar').click();
  await page.locator('.board-editor-shipped label', { hasText: 'Goodbye' }).locator('input').check();
  await page.locator('dialog.board-editor .dialog-head .speaker-close').click();
  await expect(page.locator('[data-button="bye"]')).toBeVisible();
  // Escape leaves the screen as it was, a removal included.
  await arrangeMode();
  await toBin('hello');
  await expect(page.locator('[data-button="hello"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-button="hello"]')).toBeVisible();
});

test('a context taken off the list comes back from the list\'s settings', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await expect(page.locator('[data-button="spa"]')).toBeVisible();
  await page.locator('#site-menu').click();
  await page.getByRole('button', { name: 'Rearrange buttons' }).click();
  await page.locator('[data-button="spa"]').focus();
  await page.keyboard.press('Delete');
  await page.locator('dialog.confirm-ask').getByRole('button', { name: 'Take it off' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('[data-button="spa"]')).toHaveCount(0);
  await page.locator('#site-menu').click();
  const settings = page.locator('dialog[open]');
  await settings.getByText('Contexts on the list').click();
  await settings.locator('label', { hasText: 'Massage and spa' }).locator('input').check();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-button="spa"]')).toBeVisible();
});

test('the list\'s settings hold what a context\'s do, and what only the list has', async ({ page }) => {
  // The list's dialog had only the list's own sections; how you speak, the message
  // screen, the voice and the reader's own data were a context away.
  await page.goto('/conversation.html?target=ru&source=en');
  await expect(page.locator('[data-button="spa"]')).toBeVisible();
  await page.locator('#site-menu').click();
  const settings = page.locator('dialog.speaker-settings');
  await expect(settings.locator('.speaker-axis')).toHaveCount(1);
  for (const legend of ['How you speak', 'About you', 'What the message screen shows', 'The buttons', 'Most used',
    'Before you travel', 'Your own phrases and settings']) {
    await expect(settings.locator('legend', { hasText: legend })).toHaveCount(1);
  }
  await expect(settings.getByText('Contexts on the list')).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Rearrange buttons' })).toBeVisible();
  // And an answer given here is the one a context reads.
  await settings.getByRole('radio', { name: 'A woman' }).check();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('plg.speaker') ?? '{}')))
    .toEqual({ speaker_gender: 'feminine' });
});

test('turned, the settings dialog turns with the board and fits the screen it lies across', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=food');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-turn-bar').click();
  await page.locator('#site-menu').click();
  const box = await page.locator('dialog[open]').evaluate((d) => {
    const r = d.getBoundingClientRect();
    return { rotate: getComputedStyle(d).rotate, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });
  expect(box.rotate).toBe('90deg');
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(390);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(844);
  // Centred on the screen, so neither side is its edge.
  expect(Math.abs(box.left - (390 - box.right))).toBeLessThanOrEqual(2);
});

test('the list of contexts is rearranged from the header\'s settings', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  const ids = () => page.$$eval('#board-grid [data-button]', (els) => els.map((e) => /** @type {HTMLElement} */ (e).dataset.button));
  await expect(page.locator('#board-grid [data-button]').first()).toBeVisible();
  const first = (await ids())[0];
  await page.locator('#site-menu').click();
  await page.getByRole('button', { name: 'Rearrange buttons' }).click();
  await page.locator(`[data-button="${first}"]`).focus();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.reload();
  await expect(page.locator('#board-grid [data-button]').first()).toBeVisible();
  const after = await ids();
  expect(after[1]).toBe(first);
});

test('a context of one\'s own starts as a plus, and can be made of the boards\' own buttons', async ({ page }) => {
  // Mix and match: a new context can take any board's sentences, which keep their
  // translations and the answers they had there, beside the reader's own.
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await page.locator('#board-add-bar').click();
  await page.locator('dialog.context-ask input').fill('Hotel desk');
  await page.locator('dialog.context-ask').getByRole('button', { name: 'Save' }).click();
  // Empty, the screen offers its first button as a dashed plus.
  const plus = page.locator('#board-grid .board-cell-add');
  await expect(plus).toHaveAccessibleName('Edit buttons');
  await plus.click();
  await page.getByRole('button', { name: 'Add buttons from the boards' }).click();
  const pick = page.locator('dialog.from-boards');
  await pick.locator('summary', { hasText: 'Eating out' }).click();
  await pick.locator('label', { hasText: 'Is a table available?' }).locator('input').check();
  await pick.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('dialog.board-editor .board-editor-row')).toContainText('Is a table available?');
  await page.locator('dialog.board-editor .dialog-head .speaker-close').click();
  const taken = page.locator('#board-grid .board-cell').first();
  await expect(taken.locator('.board-cell-label')).toHaveText('Is a table available?');
  await taken.click();
  await expect(page.locator('.board-message-text')).toHaveText('有位子吗？');
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer').first()).toBeVisible();
});

test('the answers are numbered, so a listener can hold up fingers', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=food');
  await page.locator('[data-button="table"]').click();
  await page.locator('.board-reply').click();
  const numbers = page.locator('.board-answer .board-answer-number');
  await expect(numbers.first()).toHaveText('1');
  expect(await numbers.count()).toBe(await page.locator('.board-answer').count());
  await expect(numbers.last()).toHaveText(String(await numbers.count()));
});

test('a ticked box is filled, and the header\'s bars turn with the board', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('plg.about', JSON.stringify({ name: 'Nikolai' })));
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  const box = page.locator('[data-button="myname"] .board-cell-box');
  expect(await box.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(11, 103, 163)');
  expect(await box.evaluate((el) => getComputedStyle(el, '::after').borderRightColor)).toBe('rgb(255, 255, 255)');
  await page.locator('#board-turn-bar').click();
  expect(await page.locator('.site-menu .board-menu-bars').evaluate((el) => getComputedStyle(el).rotate)).toBe('90deg');
});

test('kind words are a screen of their own, and their replies are the listener\'s thanks', async ({ page }) => {
  // Thanks and compliments to a stranger or a host, off on the sheet but a screen on
  // the board; "Nice to meet you" moved into "Who we are" to make the room.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  await page.locator('[data-button="kind"]').click();
  await expect(page.locator('#board-grid .board-cell')).toHaveCount(8);
  await page.locator('[data-button="this-is-delicious"]').click();
  await expect(page.locator('.board-message-text')).not.toBeEmpty();
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer-label').first()).toHaveText('谢谢');
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  await expect(page.locator('[data-button="nice"]')).toBeVisible();
});

test('the search finds a button on any context, marks the match and opens it there', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await page.locator('#board-search').click();
  await page.getByRole('searchbox', { name: 'Find a button' }).fill('need a doc');
  const found = page.locator('#board-grid .board-cell');
  await expect(found).toHaveCount(1);
  await expect(found.locator('mark')).toHaveText('need a doc');
  await found.click();
  await expect(page).toHaveURL(/board=emergency/);
  await expect(page.locator('#board-stage')).toContainText('我需要医生');
  // Pressed once: the address forgets it, so a reload is the board and not the message.
  expect(new URL(page.url()).searchParams.get('open')).toBeNull();
});

test('on a board the search goes deeper in place, and Escape closes only the search', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  const before = await page.locator('#board-grid .board-cell').allTextContents();
  await page.locator('#board-search').click();
  const field = page.getByRole('searchbox');
  await field.fill('zzzz');
  await expect(page.locator('#board-status')).toHaveText('No button says that.');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  expect(await page.locator('#board-grid .board-cell').allTextContents()).toEqual(before);
  // A submenu found on this board opens its screen without leaving the page.
  await page.locator('#board-search').click();
  await page.getByRole('searchbox').fill('lost or');
  await page.locator('#board-grid .board-cell').first().click();
  await expect(page.locator('[data-button="passport"]')).toBeVisible();
  await expect(page).toHaveURL(/screen=lost/);
});

test('a sentence pressed from the search comes back to the search', async ({ page }) => {
  // The results are where the reader was: closing the message goes back to them as
  // typed, here and on another board, and Back leaves the message before the search.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=transport');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-search').click();
  await page.getByRole('searchbox').fill('turn left');
  const found = page.locator('#board-grid .board-cell', { hasText: 'Turn left' });
  await found.first().click();
  await expect(page.locator('.board-message')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox')).toHaveValue('turn left');
  await expect(found.first()).toBeVisible();
  // On another board: that board opens to the press with the search behind it.
  await page.getByRole('searchbox').fill('where is the toilet');
  await page.locator('#board-grid .board-cell').first().click();
  await expect(page).toHaveURL(/board=(?!transport)/);
  await expect(page.locator('.board-message')).toBeVisible();
  await page.locator('.board-message').click();
  await expect(page.getByRole('searchbox')).toHaveValue('where is the toilet');
  await expect(page).not.toHaveURL(/[?&]q=/);
});

test('the pre-travel check tries every part of the pair and marks each one', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#site-menu').click();
  await page.getByRole('button', { name: 'Check that everything works offline' }).click();
  const rows = page.locator('.travel-check-row');
  await expect(rows).toHaveCount(6);
  await expect(page.locator('.travel-check-running')).toHaveCount(0);
  // Files and writing are this device's to pass, and a voice may not be installed. A
  // context may hold a sentence not written yet in these languages and still open.
  for (const i of [0, 2]) await expect(rows.nth(i)).toHaveClass(/travel-check-pass/);
  await expect(rows.nth(1)).not.toHaveClass(/travel-check-fail/);
  await expect(rows.nth(0).locator('.travel-check-mark')).toHaveText('✓');
  await expect(rows.nth(1)).toContainText(/\d+ contexts and \d+ buttons/);
});

test('a letter this device has no glyph for is told from one it can draw', async ({ page }) => {
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  const missing = await page.evaluate(async () => {
    const { undrawable } = await import('./ui/travel-check.js');
    return undrawable(['a', '医', '\u{10FFFC}'], '32px sans-serif');
  });
  expect(missing).toEqual(['\u{10FFFC}']);
});

test('changing a language keeps the screen the reader was on', async ({ page }) => {
  // The switch reloads the page for the new pair, and it came back at the board's
  // first screen; the screen rides in the address now, and in a reload.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=intro');
  await page.locator('[data-button="about"]').click();
  await expect(page).toHaveURL(/screen=about/);
  await page.locator('#board-pair button').last().click();
  await page.locator('.board-menu-item', { hasText: 'Japanese' }).click();
  await expect(page).toHaveURL(/target=ja/);
  await expect(page.locator('[data-button="myname"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-button="myname"]')).toBeVisible();
  // Up to the board's first screen forgets it again.
  await page.locator('#board-up').click();
  await expect(page).not.toHaveURL(/screen=/);
});

test('the attention screen switches to red and blue and lights the lamp, and neither stops it', async ({ page }) => {
  // A lamp that records what it is told, and that a later phone does not have.
  await page.addInitScript(() => {
    const log = /** @type {any} */ (globalThis).lampLog = { torch: [], stops: 0, none: false };
    const track = {
      getCapabilities: () => ({ torch: !log.none }),
      applyConstraints: (/** @type {any} */ c) => { log.torch.push(c.advanced[0].torch); return Promise.resolve(); },
      stop: () => { log.stops += 1; },
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: () => Promise.resolve({ getVideoTracks: () => [track] }) },
    });
  });
  const lampLog = () => page.evaluate(() => /** @type {any} */ (globalThis).lampLog);
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  await page.locator('[data-button="attention"]').click();
  const beacon = page.locator('.beacon');
  const lights = page.getByRole('button', { name: 'Red and blue lights' });
  await lights.click();
  await expect(lights).toHaveAttribute('aria-pressed', 'true');
  // The colours a passer-by reads as "help is needed here" -- held long enough each
  // that the change is well under one a second, far from the three-per-second line.
  const changes = await beacon.evaluate(async (el) => {
    let n = 0;
    let was = el.classList.contains('beacon-blue');
    const until = performance.now() + 2100;
    while (performance.now() < until) {
      await new Promise((r) => { setTimeout(r, 50); });
      const now = el.classList.contains('beacon-blue');
      if (now !== was) { n += 1; was = now; }
    }
    return n;
  });
  expect(changes).toBeGreaterThanOrEqual(2);
  expect(changes).toBeLessThanOrEqual(3);
  // Off again is the travelling light again.
  await lights.click();
  await expect(page.locator('.beacon-attention .beacon-light').first()).toBeVisible();

  // The lamp stays lit until it is switched off, and the camera goes with it.
  const lamp = page.getByRole('button', { name: 'Flashlight' });
  await lamp.click();
  await expect.poll(async () => (await lampLog()).torch).toEqual([true]);
  await lamp.click();
  await expect.poll(async () => (await lampLog()).stops).toBe(1);
  await expect(lamp).toHaveAttribute('aria-pressed', 'false');

  // A switch is not "anywhere": none of those taps stopped the beacon, and one off
  // them does.
  await expect(beacon).toBeVisible();
  await beacon.click({ position: { x: 30, y: 120 } });
  await expect(beacon).toHaveCount(0);

  // A phone with no lamp to lend strikes the switch out instead of leaving it dead.
  await page.evaluate(() => { /** @type {any} */ (globalThis).lampLog.none = true; });
  await page.locator('[data-button="attention"]').click();
  await lamp.click();
  await expect(lamp).toBeDisabled();
  await expect(lamp).toHaveAttribute('aria-pressed', 'false');
  await expect(lamp).toHaveAttribute('title', /flashlight/);
  await expect(beacon).toBeVisible();
});

test('Reply stays inside the frame when the sentence fills it', async ({ page }) => {
  // A short sentence at poster size fills three lines, and Reply under it, with the
  // buffer between them, ran twenty pixels past the frame and over its white outline.
  // The sentence keeps its size; Reply gives way.
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=shopping');
  await page.locator('[data-button="take"]').click();
  await expect(page.locator('.board-reply')).toBeVisible();
  const inside = () => page.evaluate(() => {
    const box = /** @type {HTMLElement} */ (document.querySelector('.board-message'));
    const b = box.getBoundingClientRect();
    const pad = Number.parseFloat(getComputedStyle(box).paddingTop);
    const r = /** @type {HTMLElement} */ (document.querySelector('.board-reply')).getBoundingClientRect();
    return r.top >= b.top + pad - 1 && r.bottom <= b.bottom - pad + 1
      && r.left >= b.left + pad - 1 && r.right <= b.right - pad + 1;
  });
  await expect.poll(inside).toBe(true);
});

test('Reply keeps its size where the font is taller than its line, as on a phone', async ({ page }) => {
  // SF on an iPhone and the CJK and Indic faces on Android draw a box taller than
  // Reply's line. Asked for its words inside its padding above and below too, Reply
  // failed at every size there and every one came out at its 16px floor -- tiny on the
  // phone, fine here. Such a face is stood in for by a line shorter than the font.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = '.board-reply { line-height: 1 !important; }';
    document.head.append(style);
  }));
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=food');
  const sizes = () => page.evaluate(() => ['.board-reply', '.board-message-text'].map(
    (sel) => Number.parseFloat(getComputedStyle(/** @type {HTMLElement} */ (document.querySelector(sel))).fontSize)));
  for (const turned of [false, true]) {
    if (turned) await page.locator('#board-turn-bar').click();
    await page.locator('[data-button="table"]').click();
    await expect(page.locator('.board-reply')).toBeVisible();
    await expect.poll(async () => { const [reply, text] = await sizes(); return reply / text; }).toBeGreaterThan(0.3);
    await dismiss(page);
  }
});

test('Attract attention sounds a siren only when the reader has asked for one', async ({ page }) => {
  // Counted rather than heard: every oscillator started and stopped is recorded.
  await page.addInitScript(() => {
    const log = /** @type {any} */ (globalThis).sirenLog = { started: 0, stopped: 0 };
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function oscillator() {
      const o = make.call(this);
      const [start, stop] = [o.start.bind(o), o.stop.bind(o)];
      o.start = (/** @type {any[]} */ ...a) => { log.started += 1; return start(...a); };
      o.stop = (/** @type {any[]} */ ...a) => { log.stopped += 1; return stop(...a); };
      return o;
    };
  });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=emergency');
  const log = () => page.evaluate(() => /** @type {any} */ (globalThis).sirenLog);
  await page.locator('[data-button="attention"]').click();
  await expect(page.locator('.beacon-attention')).toBeVisible();
  expect((await log()).started).toBe(0);
  // The switch on the screen sounds it and silences it, and the screen stays up.
  const siren = page.getByRole('button', { name: 'Siren' });
  await expect(siren).toHaveAttribute('aria-pressed', 'false');
  await siren.click();
  expect((await log()).started).toBe(2);
  await siren.click();
  expect((await log()).stopped).toBe(2);
  await expect(page.locator('.beacon-attention')).toBeVisible();
  await page.locator('.beacon').click();
  // Turned on in the settings, it sounds from the start -- and stops with the beacon.
  await page.locator('#site-menu').click();
  await page.getByRole('checkbox', { name: 'Attract attention also sounds a siren' }).check();
  await page.keyboard.press('Escape');
  await page.locator('[data-button="attention"]').click();
  await expect(siren).toHaveAttribute('aria-pressed', 'true');
  expect((await log()).started).toBe(4);
  await page.locator('.beacon').click();
  await expect(page.locator('.beacon')).toHaveCount(0);
  expect((await log()).stopped).toBe(4);
});

test('turned, Reply beside the last line is as far from the line before as from the frame', async ({ page }) => {
  // Reply wider than the last column was aligned to that column's box and sat touching
  // the column before it. In the corner the last column leaves, it is centred both
  // ways: between the column before and the frame's line, and between the last column's
  // end and the frame's foot.
  await page.setViewportSize({ width: 393, height: 659 });
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await page.locator('#board-turn-bar').click();
  await page.locator('[data-button="avoid"]').dispatchEvent('click');
  await expect(page.locator('.board-reply')).toBeVisible();
  const gaps = () => page.evaluate(() => {
    const text = /** @type {HTMLElement} */ (document.querySelector('.board-message-text'));
    const range = document.createRange();
    range.selectNodeContents(text);
    // Columns grouped by their middles, as the fitter groups lines: a CJK face's boxes
    // are wider than the column pitch, so neighbouring columns' boxes overlap.
    /** @type {{left:number, right:number, bottom:number}[]} */ const cols = [];
    for (const r of [...range.getClientRects()].filter((q) => q.width > 0)) {
      const col = cols.find((c) => Math.abs((c.left + c.right) / 2 - (r.left + r.right) / 2) < r.width / 2);
      if (col) Object.assign(col, { left: Math.min(col.left, r.left), right: Math.max(col.right, r.right), bottom: Math.max(col.bottom, r.bottom) });
      else cols.push({ left: r.left, right: r.right, bottom: r.bottom });
    }
    cols.sort((a, b) => b.right - a.right);
    const reply = /** @type {HTMLElement} */ (document.querySelector('.board-reply')).getBoundingClientRect();
    const box = /** @type {HTMLElement} */ (document.querySelector('.board-message'));
    const frame = box.getBoundingClientRect();
    const line = -Number.parseFloat(getComputedStyle(box).outlineOffset);
    const [before, last] = cols.slice(-2);
    const style = getComputedStyle(text);
    return { cols: cols.length, toLine: before.left - reply.right, toFrame: reply.left - (frame.left + line),
      toEnd: reply.top - last.bottom, toFoot: frame.bottom - line - reply.bottom,
      inset: (Number.parseFloat(style.lineHeight) - 0.88 * Number.parseFloat(style.fontSize)) / 2 };
  });
  await expect.poll(async () => (await gaps()).cols).toBe(2);
  const g = await gaps();
  // Measured to ink, as the eye measures it: the column before is its box less the
  // empty band at its edge, and Reply sits midway between that ink and the frame.
  expect(Math.abs(g.toLine + g.inset - g.toFrame)).toBeLessThanOrEqual(3);
  expect(Math.abs(g.toEnd - g.toFoot)).toBeLessThanOrEqual(3);
  expect(g.toFrame).toBeGreaterThanOrEqual(2 * g.inset);
});

test('turned, Reply keeps a size for its sentence, and stays inside the frame', async ({ page }) => {
  // Turned, Reply sat in a horizontal row that squeezed it narrower than its own line,
  // so its words ran into its padding, the fitter's test failed at every size, and it
  // came out a 17px sliver beside a 150px sentence -- small enough to look gone.
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto(BOARD);
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.locator('#board-turn-bar').click();
  await page.locator('[data-button="hurts"]').click();
  await expect(page.locator('.board-reply')).toBeVisible();
  const sizes = () => page.evaluate(() => {
    const px = (/** @type {string} */ sel) => Number.parseFloat(getComputedStyle(/** @type {HTMLElement} */ (document.querySelector(sel))).fontSize);
    const box = /** @type {HTMLElement} */ (document.querySelector('.board-message')).getBoundingClientRect();
    const r = /** @type {HTMLElement} */ (document.querySelector('.board-reply')).getBoundingClientRect();
    return { ratio: px('.board-reply') / px('.board-message-text'), inside: r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom };
  });
  await expect.poll(async () => (await sizes()).ratio).toBeGreaterThan(0.3);
  expect((await sizes()).inside).toBe(true);
});

test('a context of your own is made from the list, filled like a board, and deleted from inside', async ({ page }) => {
  // For what the shipped contexts do not cover -- a hotel's check-in, a clinic -- the
  // plus in the bar makes one, set apart on the list by colour. It opens as a board of
  // the reader's own buttons.
  page.on('dialog', (d) => d.accept());
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await page.locator('#board-add-bar').click();
  const ask = page.locator('dialog.context-ask');
  await ask.locator('input').fill('Hotel check-in');
  await ask.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/board=own%3A|board=own:/);
  await expect(page.locator('#board-title')).toHaveText('Hotel check-in');
  const box = await addOwn(page, 'breakfast', 'When is breakfast?', '早餐几点？');
  await box.locator('.dialog-head .speaker-close').click();
  await expect(page.locator('.board-cell', { hasText: 'breakfast' })).toBeVisible();
  // On the list, after the shipped ones, in its own colour.
  await page.locator('#board-up').click();
  const mine = page.locator('.board-cell-own', { hasText: 'Hotel check-in' });
  await expect(mine).toBeVisible();
  await mine.click();
  await expect(page.locator('.board-cell', { hasText: 'breakfast' })).toBeVisible();
  // Its editor is where it goes, with what is on it.
  await fromMenu(page, 'Edit buttons');
  await page.locator('.board-editor').getByRole('button', { name: 'Delete this context' }).click();
  await expect(page.locator('#board-title')).toHaveText('Context');
  await expect(page.locator('.board-cell-own')).toHaveCount(0);
});

test('Eating Out keeps working when the vegetarian and vegan options are unavailable @smoke', async ({ page }) => {
  for (const pair of ['source=en&target=am', 'source=am&target=en']) {
    await page.goto('/conversation.html?board=food&' + pair);
    await expect(page.locator('[data-button="veg"]')).toBeDisabled();
    await expect(page.locator('[data-button="vegan"]')).toBeDisabled();
    await page.locator('[data-button="contains"]').click();
    await expect(page.locator('[data-button="isveg"]')).toBeDisabled();
    await expect(page.locator('[data-button="fish-stock"]')).toBeEnabled();
  }
});

test.describe('pharmacy wording across a saved language update', () => {
  test.use({ serviceWorkers: 'block' });
  test('a stale pack disables the old drug request until the corrected one arrives @smoke', async ({ page }) => {
    const file = '**/data/lang/yo/emergency.csv';
    await page.route(file, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/^pharmacy-symptoms\.antihistamine,[^\r\n]+/m,
        'pharmacy-symptoms.antihistamine,oògùn aleji,,,,,2,yo-agent-v1;ipa=yo-g2p');
      await route.fulfill({ response, body });
    });
    const drug = page.locator('[data-button="antihistamine"]');
    for (const pair of ['source=en&target=yo', 'source=yo&target=en']) {
      await page.goto('/conversation.html?board=pharmacy&screen=otc&' + pair);
      await expect(drug).toBeDisabled();
      await expect(page.locator('[data-button="bandage"]')).toBeEnabled();
    }
    await page.unroute(file);
    await page.goto('/conversation.html?board=pharmacy&screen=otc&source=en&target=yo');
    await drug.click();
    await expect(page.locator('.board-message-text')).toHaveText('Òògùn adènà ìtají ara');
  });
});

test('a stale language download cannot re-enable a withdrawn restriction', async ({ page }) => {
  await fakeVoice(page, 'yo-NG');
  let servedOldPack = false;
  await page.route('**/data/lang/yo/food.csv', async (route) => {
    const response = await route.fetch();
    servedOldPack = true;
    await route.fulfill({ response, body: await response.text() + 'dietary-needs.no-nuts,Láì sí èso,,,,,2,old\r\n' });
  });
  await page.addInitScript(() => localStorage.setItem('plg.about', JSON.stringify({ diet: 'dietary-needs.no-nuts' })));
  await page.goto('/conversation.html?source=en&board=food&target=yo');
  await page.locator('[data-button="avoid"]').click();
  expect(servedOldPack).toBe(true);
  const cell = page.locator('[data-button="mydiet"]');
  await expect(cell).toHaveClass(/board-cell-unset/);
  await page.locator('#board-tap-bar').click();
  await cell.click();
  await expect(page.locator('dialog.about-diet [role=alert]')).toContainText('No nuts');
  await expect(page.locator('.board-message')).toHaveCount(0);
  expect(await page.evaluate(() => /** @type {any} */ (window).said)).toEqual([]);
});

test('a saved diet missing a translation can neither display nor speak a partial message', async ({ page }) => {
  await fakeVoice(page, 'yo-NG');
  await page.goto('/');
  const diet = 'dietary-needs.no-peanuts,dietary-needs.no-nuts,dietary-needs.no-onion-garlic';
  await page.evaluate((diet) => localStorage.setItem('plg.about', JSON.stringify({ diet })), diet);
  const food = '/conversation.html?source=en&board=food&target=';
  await page.goto(food + 'yo');
  await page.locator('[data-button="avoid"]').click();
  const cell = page.locator('[data-button="mydiet"]');
  await expect(cell).toHaveClass(/board-cell-unset/);
  await page.locator('#board-tap-bar').click();
  await cell.click();
  const dialog = page.locator('dialog.about-diet');
  await expect(dialog.getByRole('alert')).toContainText('No nuts');
  await expect(dialog.getByRole('checkbox', { name: /No nuts/ })).toBeChecked();
  await expect(dialog.getByRole('alert')).toContainText('No onion or garlic');
  await expect(dialog.getByRole('checkbox', { name: /No onion or garlic/ })).toBeChecked();
  await expect(page.locator('.board-message')).toHaveCount(0);
  expect(await page.evaluate(() => /** @type {any} */ (window).said)).toEqual([]);
  await dialog.getByRole('button', { name: 'Save' }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plg.about')).diet.split(',').sort()))
    .toEqual(diet.split(',').sort());
  await page.goto(food + 'es');
  await page.locator('[data-button="avoid"]').click();
  await expect(cell).toHaveClass(/board-cell-set/);
  await cell.click();
  await expect(page.locator('.board-message-gloss .gloss-own')).toHaveText('No peanuts. No nuts. No onion or garlic');
});

test('"My diet" is chosen once from a checklist, and says all of it at once', async ({ page }) => {
  // The dietary sentences were one button each, pressed one after another every time.
  // Chosen once, the button says every one of them, joined; a hold clears the choice.
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=food');
  await page.locator('[data-button="avoid"]').click();
  const cell = page.locator('[data-button="mydiet"]');
  await expect(cell).toHaveClass(/board-cell-unset/);
  await cell.click();
  const ask = page.locator('dialog.about-diet');
  await ask.getByRole('checkbox', { name: 'No pork' }).check();
  await ask.getByRole('checkbox', { name: 'No peanuts' }).check();
  await ask.getByRole('button', { name: 'Save' }).click();
  await expect(cell).toHaveClass(/board-cell-set/);
  await cell.click();
  await expect(page.locator('.board-message-text')).toHaveText('不要猪肉。不要花生');
  await dismiss(page);
  await cell.click({ button: 'right' });
  await expect(cell).toHaveClass(/board-cell-unset/);
});
