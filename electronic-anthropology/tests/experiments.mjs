import {strict as assert} from 'node:assert';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920});
try{
  page.setDefaultTimeout(6500);
  const id=(/** @type {string} */ key)=>page.locator('#'+key);
  await page.locator('#play:enabled').waitFor();
  const initial=await id('totals').textContent();
  await id('color').selectOption('coverage');
  await id('coverage-measure').selectOption('audit');
  assert.match(await id('groups').textContent(),/Dated roster checks.*No roster check/);
  await id('find').click();
  await id('query').fill('Animal Advocacy Careers');
  await id('query').press('Enter');
  await id('coverage-detail summary').click();
  assert.match(await id('coverage-detail').textContent(),/6 of 6 listed people/);
  assert.equal(await id('coverage-detail meter').count(),3);
  await id('omit-pin').click();
  assert.ok(await id('inspect').isHidden());
  assert.match(await id('removed').textContent(),/Animal Advocacy Careers/);
  await id('removed button').click();
  assert.equal(await id('totals').textContent(),initial);
  await id('largest').click();
  assert.equal(await id('totals').textContent(),'453 organizations · 1,669 links');
  assert.equal(await id('removed button').count(),5);
  assert.match(await id('impact').textContent(),/Reachable pairs104,19689,677465 links lost · 21.8%/);
  await id('restore').click();
  await id('experiment summary').click();

  await id('date-rule').selectOption('day');
  assert.equal(await id('totals').textContent(),'166 organizations · 204 links');
  assert.ok(await id('views [value=timing]').isDisabled());
  await id('views [value=overlap]').click();
  assert.ok(await id('pair-timing').isHidden());
  assert.match(await id('chart-caption').textContent(),/Common day/);
  await id('views [value=map]').click();
  await id('year').press('ArrowLeft');
  await id('year').press('ArrowLeft');
  assert.equal(await id('totals').textContent(),'53 organizations · 6 links');
  assert.equal(await id('bars .active').count(),1);
  await id('year').press('End');
  await id('date-rule').selectOption('lifetime');
  assert.ok(await id('views [value=timing]').isEnabled());
  assert.equal(await id('totals').textContent(),initial);

  await page.setViewportSize({width:390,height:844});
  if(!await id('options').isVisible())await id('settings').click();
  await id('experiment summary').click();
  await id('omit-query').fill('Animal Advocacy Careers');
  await id('omit-query').press('Enter');
  assert.equal(await id('removed button').count(),1);
  assert.ok(await id('options').evaluate((/** @type {HTMLElement} */ e)=>e.scrollWidth===e.clientWidth));
  await id('restore').click();
  assert.equal(await id('totals').textContent(),initial);
  assert.deepEqual(errors,[]);
  console.log('Evidence coverage, removals, common-day filters and mobile restore passed');
}finally{await close();}
