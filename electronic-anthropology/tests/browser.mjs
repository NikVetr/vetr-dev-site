// Run with the repository's existing Playwright installation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
const {page,errors,close}=await openPage('electronic-anthropology/',{width:1400,height:900});
try {
  const totals=()=>page.locator('#totals').textContent();
  assert.equal(await totals(),'38 organizations · 257 links');
  const simulated=await page.evaluate(()=>{
    const api=/** @type {Window & {ElectronicAnthropology:{submit:(r:object)=>{edges:unknown[]}}}} */ (/** @type {unknown} */ (window));
    return api.ElectronicAnthropology.submit({through:2025}).edges.length;
  });
  assert.equal(simulated,47);
  const pos=await page.locator('#map').boundingBox();
  assert.ok(await page.locator('#options').isVisible());
  await page.locator('#provisional').click();
  assert.ok(await page.locator('#guide .caution').isVisible());
  await page.keyboard.press('Escape');
  const nodeX=pos.x+pos.width/2-5, nodeY=pos.y+pos.height/2-33;
  // Open the rendered CEA–Lightcone line through the lens, then go to an endpoint.
  await page.mouse.move(nodeX-88,nodeY+3);
  await page.locator('#tip').filter({hasText:'CEA ↔ Lightcone'}).waitFor({timeout:3000});
  await page.mouse.click(nodeX-88,nodeY+3);
  assert.match(await page.locator('#category').textContent(),/4 shared people/);
  assert.equal(await page.locator('#endpoints button').count(),2);
  await page.locator('#endpoints button').first().click();
  assert.equal(await page.locator('#name').textContent(),'Centre for Effective Altruism');
  await page.keyboard.press('Escape');
  await page.locator('#fit').click();
  await page.waitForFunction((/** @type {number} */ width)=>document.querySelector('canvas')?.clientWidth===width,Math.round(pos.width));
  await page.mouse.move(nodeX,nodeY);
  await page.locator('#tip').waitFor({state:'visible',timeout:3000});
  await page.mouse.click(nodeX,nodeY);
  assert.equal(await page.locator('#name').textContent(),'Centre for Effective Altruism');
  assert.ok(await page.locator('#options').isVisible());
  await page.keyboard.press('Escape');
  await page.locator('#find').click();
  await page.locator('#query').fill('GiveWell');
  await page.locator('#query').press('Enter');
  assert.equal(await page.locator('#finder').isVisible(),false);
  assert.equal(await page.locator('#name').textContent(),'GiveWell');
  await page.keyboard.press('Escape');
  await page.locator('#fit').click();
  await page.locator('#speed').selectOption('4');
  await page.locator('#play').click();
  await page.waitForFunction(()=>document.querySelector('#period')?.textContent==='2015');
  await page.locator('#play').click();
  assert.match(await totals(),/organizations · (8|9) links/);
  await page.locator('#year').press('End');
  await page.locator('#year').press('ArrowLeft');
  assert.equal(await totals(),'38 organizations · 120 links');
  await page.locator('#year').press('End');
  await page.locator('#all').click();
  assert.equal(await totals(),'4,959 organizations · 40,272 links');
  await page.locator('#core').click();
  for(const layout of ['force2','force3','tsne2','tsne3','smacof']){
    await page.locator('#layout').selectOption(layout);
    assert.equal(await page.locator('#rotation').isVisible(),layout.endsWith('3'));
    assert.equal(await totals(),'38 organizations · 257 links');
  }
  await page.locator('#node-law').selectOption('log');
  await page.locator('#edge-law').selectOption('linear');
  await page.locator('#node-scale').press('End');
  await page.locator('#edge-scale').press('Home');
  assert.equal(await page.locator('#node-pct').textContent(),'250%');
  assert.equal(await page.locator('#edge-pct').textContent(),'10%');
  await page.locator('#roles').selectOption('board');
  assert.match(await totals(),/35 links$/);
  await page.locator('#roles').selectOption('all');
  for (const size of ['degree','strength','katz','equal','people']) await page.locator('#size').selectOption(size);
  /** @type {string[]} */ const traffic=[];
  page.on('request', (/** @type {{url:()=>string}} */ r)=>traffic.push(r.url()));
  await page.locator('#upload').setInputFiles({name:'test.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({dataset:data.dataset,paths:[[0,1,0,0,'friends',1]]}))});
  await page.locator('#personal-options').waitFor({state:'visible'});
  assert.equal(await page.locator('#private-key').isVisible(),true);
  await page.locator('#clear-file').click();
  assert.equal(await page.locator('#private-key').isVisible(),false);
  assert.deepEqual(traffic,[]);
  await page.locator('#theme-toggle').click();
  for(const [width,height] of [[1024,700],[820,800],[390,844],[320,640],[844,390]]) {
    await page.setViewportSize({width,height});
    if(width===390){
      await page.locator('#settings').click();
      assert.ok(await page.locator('#options').isVisible());
      await page.locator('#options [data-close]').click();
      assert.ok(await page.locator('#options').isHidden());
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      document.documentElement.scrollHeight<=innerHeight),'Overflow at '+width);
  }
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed');
} finally {
  await close();
}
