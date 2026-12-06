import assert from 'node:assert/strict';
import { openPage } from '../landing-art/browser.mjs';

const phone = process.argv.includes('--phone');
const session = await openPage('', { engine: process.env.BROWSER_ENGINE || 'chromium',
  width: phone ? 390 : 1280, height: 850, touch: phone });
const { page, errors } = session;
try {
  const pet = id => page.locator('[data-critter="' + id + '"]');
  const state = (id, name) => page.locator('[data-critter="' + id + '"][data-stage="' + name + '"]').waitFor();
  const footer = page.locator('.footer-art');
  const scrollFromEnd = distance => page.evaluate(n => window.scrollTo(0, document.documentElement.scrollHeight - innerHeight - n), distance);
  const footerVisible = visible => page.waitForFunction(want => {
    const art = document.querySelector('.footer-art');
    return (art.getBoundingClientRect().top < innerHeight) === want &&
      getComputedStyle(art).opacity === '1' && !art.querySelector('.critter-floor').inert;
  }, visible);
  const catchPet = async id => {
    const button = pet(id);
    await button.evaluate(b => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const before = await page.evaluate(() => scrollY);
    if (phone) await button.tap();
    else if (id === 'carlo') {
      const r = await button.boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await state(id, 'hiding');
      await page.mouse.down();
      await page.waitForTimeout(480);
      await page.mouse.up();
    } else await button.click();
    // Catching it in the directory must not scroll the visitor to the footer.
    await page.waitForFunction(id => document.querySelector('.footer-art .critter-floor [data-critter="' + id + '"]'), id);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) < 2, 'a catch preserves scroll position');
    await scrollFromEnd(0);
    await footerVisible(true);
    await state(id, 'ledge');
    const atBottom = await button.evaluate(b => {
      const r = b.getBoundingClientRect();
      return b.parentElement.matches('.critter-floor') && r.top < innerHeight - 15 && Math.abs(r.bottom - innerHeight) < 20;
    });
    assert.ok(atBottom, id + ' arrives on the footer ledge');
  };
  await state('monte', 'section');
  await page.waitForFunction(() => document.querySelectorAll('.critter-field .critter:not([hidden])').length === 3);
  // Reflow the same animals from a narrow phone to a wide desktop. Their padded buttons
  // enclose the artwork, and the canvas uses the same character scale as a tutorial peek.
  for (const width of [320, 768, 2560, phone ? 390 : 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.waitForFunction(() => {
      const buttons = Array.from(document.querySelectorAll('.critter-field .critter'));
      const rects = buttons.map(b => b.getBoundingClientRect());
      return buttons.length === 3 && rects.every((r, i) => r.width > 0 && r.left >= 5 && r.right <= document.documentElement.clientWidth - 5
        && rects.slice(i + 1).every(b => r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom));
    });
    const scales = await page.locator('.critter-field .critter').evaluateAll(buttons => buttons.map(b => {
      const scene = edge => window.GuideBarrier.createDefinition(b.dataset.critter, edge).states.peek.sceneScale;
      return Math.abs(b.querySelector('canvas').getBoundingClientRect().width * scene(b.dataset.edge) / scene('top') - 192);
    }));
    assert.ok(scales.every(error => error < .1), 'tutorial head scale at ' + width);
  }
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
  await catchPet('carlo');
  const carloButton = pet('carlo');
  await carloButton.click();
  await state('carlo', 'standing');
  const home = (await carloButton.boundingBox()).x;
  for (const dogPresent of [false, true]) {
    if (dogPresent) await catchPet('pipsqueak');
    await carloButton.click();
    await state('carlo', 'special');
    await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
    assert.equal((await carloButton.boundingBox()).x, home, 'no step without a neighbour on the same side');
    if (!dogPresent) await carloButton.click();
  }
  await catchPet('monte');
  await page.waitForFunction(() => parseFloat(document.querySelector('[data-critter=carlo]').style.getPropertyValue('--step-x')) > 1);
  await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
  assert.ok((await carloButton.boundingBox()).x > home + 4, 'Carlo steps clear when Monte arrives');
  await carloButton.click();
  await page.waitForFunction(() => document.querySelector('[data-critter=carlo]').style.getPropertyValue('--step-x') === '0px');
  assert.equal((await carloButton.boundingBox()).x, home, 'Carlo walks back home');
  await carloButton.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => parseFloat(document.querySelector('[data-critter=carlo]').style.getPropertyValue('--step-x')) > 2);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-critter=carlo]').style.getPropertyValue('--step-x') === '0px');
  await state('carlo', 'standing');
  assert.equal((await carloButton.boundingBox()).x, home, 'a second click during a stride brings Carlo home');
  const bannerBottom = () => footer.locator('img').evaluate(img => img.getBoundingClientRect().bottom);
  assert.ok(Math.abs(await bannerBottom() - 850) <= 1, 'banner sits flush at the bottom');
  await scrollFromEnd(20);
  await footerVisible(true);
  for (const id of ['monte', 'carlo', 'pipsqueak']) {
    const head = await pet(id).boundingBox();
    assert.ok(head.y < 850 && head.y + head.height > 850, id + ' scrolls into view beside the banner');
    assert.ok(await pet(id).evaluate(b => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.left + r.width / 2, (r.top + innerHeight) / 2));
    }), id + ' can be reached before the scroll ends');
  }
  assert.ok(await bannerBottom() > 865, 'the footer scrolls with the page');
  await scrollFromEnd(0);
  await footerVisible(true);
  await page.locator('#theme-toggle').click();
  await scrollFromEnd(0);
  await footerVisible(true);
  assert.ok(Math.abs(await bannerBottom() - 850) <= 1, 'banner also sits flush in dark mode');
  for (const id of ['monte', 'pipsqueak']) {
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
  if (!phone) {
    const canvas = pet('monte').locator('canvas');
    const r = await pet('monte').boundingBox();
    await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
    await page.mouse.move(r.x - 50, r.y + 30);
    await page.waitForTimeout(150);
    const lookingLeft = await canvas.evaluate(c => c.toDataURL());
    await page.mouse.move(r.x + r.width + 200, r.y + 30);
    await page.waitForFunction(previous => document.querySelector('[data-critter=monte] canvas').toDataURL() !== previous, lookingLeft);
    // Measure the painted wrist in viewport pixels at contact, after the cursor
    // moves during takeoff. Register after the landing page's own frame handler.
    await page.evaluate(() => {
      window.swatContacts = {};
      const play = window.GuideRig.Player.prototype.playAction;
      window.GuideRig.Player.prototype.playAction = function(name, ...args) {
        if (name !== 'swat') return play.call(this, name, ...args);
        const button = this.host.parentElement;
        const contact = ({detail}) => {
          if (detail.segment !== 1) return;
          const wrist = this.character.inspect(this.sample()).joints['wrist' + button.dataset.swatting];
          const rect = this.canvas.getBoundingClientRect();
          const pixel = this.canvas.getContext('2d').getImageData(wrist.x*this.canvas.width/240, wrist.y*this.canvas.height/240, 1, 1).data;
          window.swatContacts[button.dataset.critter] = {x:rect.left + wrist.x*rect.width/240,
            y:rect.top + wrist.y*rect.height/240, alpha:pixel[3]};
        };
        this.host.addEventListener('rigframe', contact);
        return play.call(this, name, ...args).finally(() => this.host.removeEventListener('rigframe', contact));
      };
    });
    for (const id of ['monte', 'carlo']) {
      const box = await pet(id).boundingBox(), side = id === 'monte' ? -1 : 1;
      const x = Math.round(box.x + box.width / 2 + side*12), y = Math.round(box.y - 10);
      await page.mouse.move(x, y);
      await pet(id).locator('[aria-label*="Reach for the cursor"]').waitFor();
      await page.mouse.move(x + side*11, y - 6);
      await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
      const hit = await page.evaluate(id => window.swatContacts[id], id);
      assert.ok(hit?.alpha > 150 && Math.hypot(hit.x - x - side*11, hit.y - y + 6) < 2, id + ' lands its paw on the moving cursor');
      await page.mouse.move(800, 200);
      if (id === 'monte') await page.waitForTimeout(3500);
    }
  }
  // Measure a real idle interval after returning to the footer. The group uses a single clock.
  await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
  await page.evaluate(() => window.scrollTo(0, 0));
  await footerVisible(false);
  await scrollFromEnd(0);
  await footerVisible(true);
  const firstIdle = await page.evaluate(() => new Promise((resolve, reject) => {
    const started = performance.now(), floor = document.querySelector('.critter-floor');
    const timeout = setTimeout(() => reject(new Error('No footer idle gesture within 70 seconds')), 70000);
    function firstAnimation(event) {
      if (event.detail.progress === 1) return; // An instantaneous gaze redraw has no animation interval.
      floor.removeEventListener('rigframe', firstAnimation, true);
      clearTimeout(timeout);
      resolve({ delay: performance.now() - started, id: event.target.closest('.critter').dataset.critter });
    }
    floor.addEventListener('rigframe', firstAnimation, true);
  }));
  assert.ok(firstIdle.delay >= 34000 && firstIdle.delay < 69000, 'an occasional autonomous gesture');
  // Interrupt that gesture with a click. Its return to rest must not override the new pose.
  await pet(firstIdle.id).click();
  await state(firstIdle.id, 'special');
  await page.waitForTimeout(1400);
  await state(firstIdle.id, 'special');
  await pet(firstIdle.id).click();
  await state(firstIdle.id, 'standing');
  await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
  const resting = await pet('carlo').boundingBox();
  await page.evaluate(() => {
    window.footerSteps = new Set();
    document.querySelector('.critter-floor').addEventListener('rigframe', e => {
      if (e.detail.action?.startsWith('step-aside-') && e.detail.progress > .1 && e.detail.progress < .9)
        window.footerSteps.add(e.detail.action);
    }, true);
  });
  for (const id of ['carlo', 'monte', 'pipsqueak']) {
    await pet(id).click();
    await state(id, 'special');
  }
  await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
  await page.waitForFunction(() => document.querySelectorAll('.critter[data-powered]').length === 3);
  await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
  const artwork = () => page.locator('.critter[data-powered] canvas').evaluateAll(nodes => nodes.map(c => c.toDataURL()));
  const phase = await artwork();
  await page.waitForFunction(frames => [...document.querySelectorAll('.critter[data-powered] canvas')]
    .every((c, i) => c.toDataURL() !== frames[i]), phase);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => !document.querySelector('.critter-floor').hasAttribute('data-awake'));
  const paused = await artwork();
  await page.waitForTimeout(350);
  assert.deepEqual(await artwork(), paused, 'native power frames stop offscreen');
  await scrollFromEnd(0);
  await footerVisible(true);
  const boxes = await Promise.all(['monte','carlo','pipsqueak'].map(id => pet(id).boundingBox()));
  assert.ok(boxes[1].x > resting.x + (phone ? 5 : 9), 'Carlo has room to power up');
  assert.ok(await page.evaluate(() => window.footerSteps.has('step-aside-right')));
  assert.ok(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x);
  for (const width of [320, 390, 768, 2560, phone ? 390 : 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await scrollFromEnd(0);
    await page.waitForTimeout(460); // let the cats settle into their resized places
    const photo = await footer.locator('img').boundingBox();
    const [monte, carlo, pip] = await Promise.all(['monte', 'carlo', 'pipsqueak'].map(id => pet(id).boundingBox()));
    assert.ok(monte.x >= 0 && monte.x + monte.width <= carlo.x + 1, 'the cats have separate places at ' + width);
    assert.ok(carlo.x + carlo.width <= photo.x && photo.x + photo.width <= pip.x, 'guides flank the photo at ' + width);
    assert.ok(pip.x + pip.width <= width && Math.abs(photo.y + photo.height - 850) <= 1, 'flush footer at ' + width);
  }
  if (process.env.CRITTER_SCREENSHOT) await page.screenshot({ path: process.env.CRITTER_SCREENSHOT });
  for (const id of ['monte','carlo','pipsqueak']) {
    await pet(id).click();
    await state(id, 'standing');
  }
  await page.waitForFunction(() => window.footerSteps.has('step-aside-left'));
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
  console.log('Section catches, footer visibility and alignment, idle gestures, powers and motion settings passed.', firstIdle);
} catch (error) {
  console.error(errors, await page.locator('.critter').evaluateAll(buttons => buttons.map(b => [b.dataset.critter, b.dataset.stage, b.getBoundingClientRect().toJSON(), b.firstChild.getAttribute('aria-label')])));
  throw error;
} finally { await session.close(); }
