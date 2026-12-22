import {strict as assert} from 'node:assert';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920});
try{
  page.setDefaultTimeout(7500);
  const id=(/** @type {string} */ key)=>page.locator('#'+key);
  const view=async(/** @type {string} */ key)=>{
    if(!await id('options').isVisible())await id('settings').click();
    await page.locator('#views button[value='+key+']').click();
  };
  const detail=()=>id('chart-detail').textContent();
  const pixels=()=>id('chart').evaluate((/** @type {HTMLCanvasElement} */ c)=>c.toDataURL());
  await view('overlap');
  assert.match(await detail(),/27 shared.*8.9% shared.*13.5% shared/);
  const count=await pixels();
  await id('measure').selectOption('fraction');
  assert.ok(count!==await pixels());
  await id('pair-timing').click();
  assert.match(await detail(),/6 Coefficient Giving first.*18 GiveWell first.*3 undated/);
  await id('swap').click();
  assert.match(await detail(),/18 GiveWell first.*6 Coefficient Giving first/);
  await id('chart').press('ArrowDown');
  assert.match(await detail(),/of 27 shared/);
  await id('year').press('ArrowLeft');
  assert.match(await detail(),/of 24 shared/);
  await id('year').press('End');
  // Probe the actual curves, including the compressed first period and
  // the separate undated column. Clicking a curve locks its year and peer.
  await page.evaluate(()=>{
    const ctx=/** @type {HTMLCanvasElement} */(document.querySelector('#chart')).getContext('2d');
    if(!ctx)throw Error('Missing chart');
    const curves=/** @type {number[][]} */([]),clear=ctx.clearRect.bind(ctx);
    Object.assign(window,{curves});
    ctx.clearRect=(...args)=>{curves.length=0;clear(...args);};
    const cubic=Path2D.prototype.bezierCurveTo;
    Path2D.prototype.bezierCurveTo=function(/** @type {Parameters<typeof cubic>} */ ...args){
      curves.push(args);cubic.apply(this,args);
    };
  });
  await id('all-peers').click();
  const curves=/** @type {number[][]} */(await page.evaluate(()=>(/** @type {any} */(window)).curves));
  const expected=await page.evaluate(()=>{
    const rows=(/** @type {any} */(window)).ElectronicAnthropology.timing({},23);
    return rows.slice(0,16).reduce((/** @type {number} */ sum,/** @type {{years:{x:number,y:number}[]}} */ row)=>
      sum+new Set(row.years.map(d=>Math.max(2010,d.x,d.y))).size,0);
  });
  assert.ok(expected>16);
  assert.equal(curves.length,expected);
  assert.equal(new Set(curves.map(c=>c.slice(-2).join())).size,expected);
  const [u,v,s,t,x,y]=curves[0];
  assert.ok(u<s && s<x && t===y && v!==y);
  const area=await id('chart').boundingBox();
  await page.mouse.click(area.x+(u+s)/2,area.y+(v+t)/2);
  const lock=await detail();
  assert.match(lock,/Locked .* of .* shared/);
  await page.mouse.move(12,12);
  assert.equal(await detail(),lock);
  assert.equal(await id('inspect-pair').textContent(),'Inspect strand');
  await id('chart').press('Escape');
  await id('chart').press('ArrowLeft');
  await id('chart').press('Enter');
  assert.match(await detail(),/Locked · Undated .*3 of 27 shared/);
  await id('year').press('ArrowLeft');
  assert.doesNotMatch(await detail(),/Locked/);
  await id('year').press('End');
  await id('chart').press('ArrowDown');
  await id('chart').press('Enter');
  assert.ok(await id('swap').isVisible());
  await id('inspect-pair').click();
  assert.equal(await id('name').textContent(),'Connection');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await view('timing');
  await id('anchor-org').selectOption('11');
  await id('next-page').click();
  assert.match(await id('page-count').textContent(),/^17/);
  await id('prev-page').click();
  await id('year').press('ArrowLeft');
  await id('speed').selectOption('0.5');
  await id('play').click();
  await page.waitForTimeout(450);
  const first=await pixels();
  await page.waitForTimeout(500);
  assert.ok(first!==await pixels());
  await id('play').click();
  await id('all').click();
  await id('anchor-org').selectOption('3926');
  assert.match(await id('chart-title').textContent(),/Stanford/);
  await page.locator('#roles summary').click();
  await id('all-roles').uncheck();
  await page.locator('#role-list [value=board]').check();
  await id('exclude').check();
  await id('core').click();
  await id('all-roles').check();
  await id('exclude').uncheck();
  await view('map');
  assert.ok(await id('map').isVisible());
  await page.setViewportSize({width:390,height:844});
  await id('options').waitFor({state:'hidden'});
  await view('overlap');
  assert.match(await id('chart-caption').textContent(),/15 organizations/);
  await id('pair-timing').click();
  assert.ok(await id('chart-pan').evaluate((/** @type {HTMLElement} */ e)=>e.scrollWidth===e.clientWidth && e.scrollHeight<=e.clientHeight+1));
  await view('map');
  assert.deepEqual(errors,[]);
  console.log('Matrix, curved strands, year locking, grid, reversal, filters, playback, keyboard and phone checks passed');
}finally{await close();}
