import assert from 'node:assert/strict';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:900});
try{
  page.setDefaultTimeout(5000);
  const ui=(/** @type {string} */ key)=>page.locator(key);
  const story=async(/** @type {string} */ key)=>{
    await ui('#story-nav a[href="#story/'+key+'"]').click();
    await ui('#story-nav a[href="#story/'+key+'"][aria-current=page]').waitFor();
    await ui('#story-title').waitFor();
  };
  const values=()=>ui('.story-value strong').allTextContents();
  await ui('#play:enabled').waitFor();
  await ui('#core').click();
  await ui('#play').click();
  await story('causes');
  assert.deepEqual(await values(),['42.2%','16.1%']);
  assert.equal(await ui('#play').getAttribute('aria-label'),'Play');
  await ui('.story-choices button').nth(2).click();
  assert.deepEqual(await values(),['44.5%','16.2%']);
  await ui('button.cause-row').nth(1).click();
  assert.equal((await values())[0],'68.8%');
  await story('paths');
  assert.deepEqual(await values(),['18','3']);
  assert.deepEqual(await ui('.path-legend strong').allTextContents(),['3','0','1','14']);
  assert.equal(await ui('.path-people button').count(),0);
  await ui('#stories input').check();
  assert.deepEqual(await values(),['3','1']);
  await ui('.path-fields select').first().selectOption('health');
  assert.deepEqual(await values(),['14','7']);
  await ui('.path-row').filter({hasText:'Animal welfare'}).click();
  assert.deepEqual(await values(),['3','1']);
  await story('core-ties');
  assert.deepEqual(await values(),['911','858']);
  await ui('#stories input').nth(1).uncheck();
  assert.deepEqual(await values(),['911','797']);
  await ui('#stories input').first().uncheck();
  assert.deepEqual(await values(),['911','499']);
  await ui('#stories input').last().check();
  assert.deepEqual(await values(),['647','286']);
  await story('lineage');
  assert.match(await ui('.family-detail').textContent(),/GiveWell27/);
  await ui('.family-map button[aria-label="80,000 Hours"]').click();
  assert.match(await ui('.family-heading').textContent(),/^2025/);
  await story('timing');
  assert.deepEqual(await values(),['18.0%','1.1%']);
  await ui('#stories input[type=checkbox]').first().check();
  await ui('#stories input[type=checkbox]').last().check();
  assert.deepEqual(await values(),['28.2%','23.9%']);
  await ui('.year-choice input').press('ArrowRight');
  assert.match(await ui('.year-choice strong').textContent(),/2023/);
  await page.keyboard.press('Escape');
  assert.ok(await ui('#stories').isHidden());
  assert.equal(await ui('#core').getAttribute('aria-pressed'),'true');
  for(const [width,height] of [[320,640],[390,844],[844,390],[1280,800],[1581,900]]){
    await page.setViewportSize({width,height});
    for(const key of ['paths','core-ties','timing','lineage','causes']){
      await story(key);
      assert.ok(await page.evaluate(()=>{
        const panel=/** @type {HTMLElement} */(document.querySelector('#stories'));
        return document.documentElement.scrollWidth<=innerWidth && panel.scrollWidth===panel.clientWidth;
      }),key+' overflow at '+width);
    }
  }
  await page.reload({waitUntil:'networkidle'});
  await ui('#story-title').waitFor();
  assert.deepEqual(await values(),['42.2%','16.1%']);
  await ui('#all').click();
  assert.ok(await ui('#stories').isHidden());
  assert.equal(await ui('#totals').textContent(),'4,959 organizations · 40,860 links');
  assert.deepEqual(errors,[]);
  console.log('Story calculations, controls, mobile layouts, deep links and return to Explore passed');
}finally{await close();}
