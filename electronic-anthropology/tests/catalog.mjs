import {strict as assert} from 'node:assert';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920});
try{
  page.setDefaultTimeout(6000);
  const id=(/** @type {string} */ key)=>page.locator('#'+key);
  const only=(/** @type {string} */ name)=>page.getByRole('button',{name:'Only '+name,exact:true}).click();
  const view=(/** @type {string} */ key)=>page.locator('#views button[value='+key+']').click();
  const find=async(/** @type {string} */ name)=>{
    await id('find').click();await id('query').fill(name);await id('query').press('Enter');
  };
  await id('core').click();
  assert.equal(await id('totals').textContent(),'132 organizations · 384 links');
  await page.locator('#org-filters summary').click();
  await only('1 · EA identity or service');
  assert.equal(await id('totals').textContent(),'119 organizations · 229 links');
  await page.locator('#tiers [value=origin]').check();
  assert.equal(await id('totals').textContent(),'125 organizations · 296 links');
  await find('GiveWell');
  await page.locator('#classification summary').click();
  assert.match(await id('classification').textContent(),/2013/);
  assert.match(await page.locator('#classification a').getAttribute('href'),/blog.givewell.org/);
  await id('adjacent').click();
  await only('Animal welfare');
  await only('Research & evaluation');
  assert.equal(await id('totals').textContent(),'5 organizations · 8 links');
  await view('overlap');
  assert.match(await id('chart-caption').textContent(),/5 organizations/);
  await view('timing');
  assert.equal(await page.locator('#anchor-org option').count(),5);
  await only('Companies');
  assert.equal(await page.locator('#anchor-org option').count(),0);
  assert.match(await id('chart-title').textContent(),/No matching/);
  await view('overlap');
  await view('map');
  assert.equal(await id('totals').textContent(),'0 organizations · 0 links');
  await id('reset-orgs').click();
  assert.equal(await id('totals').textContent(),'162 organizations · 845 links');
  await id('color').selectOption('tier');
  assert.match(await id('groups').textContent(),/EA origins/);
  await page.setViewportSize({width:390,height:844});
  await find('Lightcone');
  await id('settings').click();
  await view('timing');
  assert.match(await id('chart-title').textContent(),/Lightcone/);
  assert.deepEqual(errors,[]);
  console.log('Scope, multi-select filters, evidence, filtered charts, empty states and mobile focus passed');
} finally {await close();}
