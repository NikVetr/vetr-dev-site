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
  const details=()=>ui('.study-detail .study-table strong').allTextContents();
  await ui('#play:enabled').waitFor();
  await ui('#core').click();
  await ui('#play').click();
  await story('causes');
  assert.deepEqual(await values(),['42.2%','16.1%']);
  assert.deepEqual(await details(),['42.2%','47.1%','41.8%','61.3%']);
  await ui('.story-copy .study-jump').press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'study-question');
  await ui('.study-detail .study-jump').press('Enter');
  assert.ok(await page.evaluate(()=>document.activeElement===document.querySelector('.story-choices button')));
  assert.equal(await ui('#play').getAttribute('aria-label'),'Play');
  await ui('.story-choices button').nth(2).click();
  assert.deepEqual(await values(),['44.5%','16.2%']);
  assert.equal((await details())[0],'44.5%');
  await ui('button.cause-row').nth(1).click();
  assert.equal((await values())[0],'68.8%');
  await story('paths');
  assert.deepEqual(await values(),['18','3']);
  assert.deepEqual(await ui('.path-legend strong').allTextContents(),['3','0','1','14']);
  assert.deepEqual(await details(),['18 / 379','49 / 476','6 / 259','23 / 352','3 / 207','14 / 292','3 / 204','13 / 289']);
  await ui('.story-choices button').last().click();
  assert.deepEqual(await values(),['49','20']);
  assert.deepEqual(await ui('.path-legend strong').allTextContents(),['16','4','4','25']);
  assert.equal(await ui('.path-people button').count(),0);
  await ui('#stories input').check();
  assert.deepEqual(await values(),['13','5']);
  assert.match(await ui('.study-detail').textContent(),/lowest count is 4/);
  await ui('.story-choices button').first().click();
  assert.deepEqual(await values(),['3','1']);
  await ui('.path-fields select').first().selectOption('health');
  assert.deepEqual(await values(),['14','7']);
  await ui('.path-row').filter({hasText:'Animal welfare'}).click();
  assert.deepEqual(await values(),['3','1']);
  await story('core-ties');
  assert.deepEqual(await values(),['911','858']);
  assert.deepEqual(await details(),['359','119','18','8']);
  await ui('#stories input').nth(1).uncheck();
  assert.deepEqual(await values(),['911','797']);
  await ui('#stories input').first().uncheck();
  assert.deepEqual(await values(),['911','499']);
  await ui('#stories input').last().check();
  assert.deepEqual(await values(),['647','286']);
  assert.deepEqual(await details(),['291','80','13','5']);
  await story('lineage');
  assert.match(await ui('.family-detail').textContent(),/GiveWell27/);
  assert.deepEqual(await ui('.repeat-strip span').allTextContents(),['40.0%','35.6%','24.3%']);
  await ui('.family-map button[aria-label="80,000 Hours"]').click();
  assert.match(await ui('.family-heading').textContent(),/^2025/);
  await story('timing');
  assert.deepEqual(await values(),['18.0%','1.1%']);
  assert.deepEqual(await details(),['18.0%','17.2%','12.8%','17.3%']);
  assert.match(await ui('.study-detail').textContent(),/16.9 to 9.1 percentage points/);
  await ui('#stories input[type=checkbox]').first().check();
  await ui('#stories input[type=checkbox]').last().check();
  assert.deepEqual(await values(),['28.2%','23.9%']);
  await ui('.year-choice input').press('ArrowRight');
  assert.match(await ui('.year-choice strong').textContent(),/2023/);
  assert.equal((await details())[1],'47.7%');
  assert.match(await ui('.study-table').textContent(),/53.8%/);
  await ui('.evidence-link').click();
  await ui('.evidence-row').first().waitFor();
  const numbers=()=>ui('.evidence-row strong').allTextContents();
  assert.deepEqual(await numbers(),['24 / 136','32 / 163']);
  await ui('.story-choices button').nth(1).click();
  assert.deepEqual(await numbers(),['18 / 119','19 / 144']);
  await story('evidence');
  await ui('.evidence-topics [href="#story/evidence/careers"][aria-current]').waitFor();
  assert.deepEqual(await numbers(),['18 / 379','3 / 204','13 / 289']);
  for(const topic of ['risk','starts','rosters','recruitment','funding','history','boards','filings']){
    await ui('.evidence-topics [href="#story/evidence/'+topic+'"]').click();
    await ui('.evidence-topics [href="#story/evidence/'+topic+'"][aria-current]').waitFor();
    for(const button of await ui('.story-choices button').all()){
      await button.click();
      assert.ok((await numbers()).length>=2);
      assert.equal(await button.getAttribute('aria-pressed'),'true');
    }
  }
  const deepLink=page.url();
  await page.keyboard.press('Escape');
  assert.ok(await ui('#stories').isHidden());
  assert.equal(await ui('#core').getAttribute('aria-pressed'),'true');
  await page.goto(deepLink,{waitUntil:'networkidle'});
  await page.reload({waitUntil:'networkidle'});
  assert.deepEqual(await numbers(),['0 / 6','0 / 6']);
  for(const [width,height] of [[320,640],[390,844],[844,390],[1280,800],[1581,900]]){
    await page.setViewportSize({width,height});
    for(const key of ['paths','core-ties','timing','lineage','evidence','causes']){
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
