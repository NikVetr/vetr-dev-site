import assert from 'node:assert/strict';
import { openPage } from '../landing-art/browser.mjs';

const phone = process.argv.includes('--phone');
const session = await openPage('', { engine: process.env.BROWSER_ENGINE || 'chromium',
  width: phone ? 390 : 1280, height: 850, touch: phone });
const { page, errors } = session;
try {
  const pet = id => page.locator('[data-critter="' + id + '"]');
  const state = (id, name) => page.locator('[data-critter="' + id + '"][data-stage="' + name + '"]').waitFor();
  const catchPet = async id => {
    const button = pet(id);
    await button.scrollIntoViewIfNeeded();
    if (phone) await button.tap();
    else await button.click();
    await state(id, 'ledge');
  };
  await state('monte', 'section');
  await page.waitForFunction(() => document.querySelectorAll('.critter-field .critter:not([hidden])').length === 3);
  const perches = await page.locator('.critter-field .critter').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().toJSON()));
  for (const [i, r] of perches.entries()) for (const other of perches.slice(i + 1))
    assert.ok(r.right <= other.left || r.left >= other.right || r.bottom <= other.top || r.top >= other.bottom);
  await page.waitForFunction(() => window.GuideRig.scheduledPlayers === 0);
  const leans = await page.evaluate(async () => {
    const { behindPanel } = await import('/shared/tutorial/peek.js');
    return ['monte','carlo','pipsqueak'].flatMap(id => ['left','right'].map(edge => {
      const raw = window.GuideBarrier.createDefinition(id, edge);
      const adapted = behindPanel(raw);
      const pose = adapted.states.peek;
      return { id, edge, dx: pose.sceneX - raw.states.peek.sceneX, angle: pose.sceneAngle - raw.states.peek.sceneAngle,
        errors: Object.values(adapted.inspect(pose).contactErrors) };
    }));
  });
  for (const lean of leans) {
    if (lean.id === 'monte' && lean.edge === 'left') {
      assert.ok(lean.dx < 0 && lean.angle < 0);
      assert.ok(lean.errors.every(e => e < .1));
    } else assert.deepEqual([lean.dx, lean.angle], [0, 0]);
  }
  if (!phone) {
    const button = pet('monte');
    await button.scrollIntoViewIfNeeded();
    const old = await button.boundingBox();
    await page.mouse.move(old.x + old.width/2, old.y + old.height/2);
    await state('monte', 'hiding');
    await state('monte', 'section');
    const moved = await button.boundingBox();
    assert.ok(Math.hypot(old.x-moved.x, old.y-moved.y) > 40);
  }
  for (const id of ['monte', 'carlo', 'pipsqueak']) await catchPet(id);
  for (const id of ['monte', 'carlo', 'pipsqueak']) {
    await pet(id).focus();
    await page.keyboard.press('Enter');
    await state(id, 'standing');
    if (id === 'monte') {
      await pet(id).click();
      await state(id, 'special');
      await page.waitForFunction(() => document.querySelector('[data-critter="pipsqueak"] > span').getAttribute('aria-label').includes('Hide behind the edge'));
      // Interrupt the companion's duck, then check that the head comes all the way back.
      await pet(id).click();
      await page.waitForFunction(() => document.querySelector('[data-critter="pipsqueak"] > span').getAttribute('aria-label').includes('Peeking over the top'));
    }
  }
  const resting = await pet('carlo').boundingBox();
  for (const id of ['carlo', 'monte', 'pipsqueak']) {
    await pet(id).click();
    await state(id, 'special');
  }
  await page.waitForTimeout(720);
  const boxes = await Promise.all(['monte','carlo','pipsqueak'].map(id => pet(id).boundingBox()));
  assert.ok(boxes[1].x > resting.x + 15);
  assert.ok(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x);
  if (process.env.CRITTER_SCREENSHOT) await page.screenshot({ path: process.env.CRITTER_SCREENSHOT });
  for (const id of ['monte','carlo','pipsqueak']) {
    await pet(id).click();
    await state(id, 'standing');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => !document.querySelector('.critter'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await state('monte', 'section');
  await catchPet('monte');
  await pet('monte').click();
  await state('monte', 'climbing');
  await page.locator('#preview-motion').click();
  await page.waitForFunction(() => !document.querySelector('.critter, .critter-floor canvas'));
  await page.locator('#preview-motion').click();
  await state('monte', 'section');
  assert.deepEqual(errors, []);
  console.log('Section chase, catches, climb, companion clearance, powers and motion settings passed.');
} catch (error) {
  console.error(errors, await page.locator('.critter').evaluateAll(buttons => buttons.map(b => [b.dataset.critter, b.dataset.stage, b.getBoundingClientRect().toJSON(), b.firstChild.getAttribute('aria-label')])));
  throw error;
} finally { await session.close(); }
