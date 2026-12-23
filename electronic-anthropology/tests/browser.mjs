// Run with the repository's existing Playwright installation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const fit=JSON.parse(readFileSync(new URL('../data/focus.json',import.meta.url),'utf8')).focus.smacof;
const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
const {page,errors,close}=await openPage('electronic-anthropology/',{width:1400,height:900});
try {
  const totals=()=>page.locator('#totals').textContent();
  assert.equal(await totals(),'450 organizations · 2,088 links');
  const simulated=await page.evaluate(()=>{
    const api=/** @type {Window & {ElectronicAnthropology:{submit:(r:object)=>{edges:unknown[]}}}} */ (/** @type {unknown} */ (window));
    return api.ElectronicAnthropology.submit({through:2025}).edges.length;
  });
  assert.equal(simulated,366);
  const pos=await page.locator('#map').boundingBox();
  assert.ok(await page.locator('#options').isVisible());
  await page.locator('#provisional').click();
  assert.ok(await page.locator('#guide .caution').isVisible());
  await page.keyboard.press('Escape');
  const unit=Math.min(pos.width-135,pos.height-78)/1.53;
  const nodeX=pos.x+pos.width/2+fit[10][0]*unit,nodeY=pos.y+pos.height/2-fit[10][1]*unit;
  assert.equal(await page.locator('#warp-scale').inputValue(),'10');
  assert.equal(await page.locator('#zoom-scale').inputValue(),'10');
  // Short passes should never take focus. Longer ones fade unrelated lines.
  await page.mouse.move(nodeX,nodeY);
  await page.waitForTimeout(65);
  assert.ok(await page.locator('#tip').isHidden());
  // The CEA–Lightcone line is inert until one endpoint is pinned.
  await page.mouse.move(nodeX+(fit[27][0]-fit[10][0])*unit*.55,nodeY-(fit[27][1]-fit[10][1])*unit*.55);
  await page.waitForTimeout(310);
  assert.ok(await page.locator('#tip').isHidden());
  await page.mouse.click(nodeX+(fit[27][0]-fit[10][0])*unit*.55,nodeY-(fit[27][1]-fit[10][1])*unit*.55);
  assert.ok(await page.locator('#inspect').isHidden());
  await page.mouse.click(nodeX,nodeY);
  assert.equal(await page.locator('#name').textContent(),'Centre for Effective Altruism');
  const pinned=await page.locator('#map').boundingBox();
  assert.deepEqual(pinned,pos,'Opening details must preserve the viewport');
  const factor=Math.min(pinned.width-135,pinned.height-78)/1.53;
  const edgeX=pinned.x+pinned.width/2+factor*(.45*fit[10][0]+.55*fit[27][0]);
  const edgeY=pinned.y+pinned.height/2-factor*(.45*fit[10][1]+.55*fit[27][1]);
  await page.mouse.move(edgeX,edgeY);
  await page.locator('#tip').filter({hasText:'CEA ↔ Lightcone'}).waitFor({timeout:3000});
  assert.equal(await page.locator('#tip section').count(),0);
  await page.mouse.click(edgeX,edgeY);
  assert.match(await page.locator('#category').textContent(),/5 shared people/);
  await page.mouse.move(nodeX+160,nodeY);
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#endpoints button').count(),2);
  assert.ok(await page.locator('#tip').isHidden());
  await page.locator('#endpoints button').first().click();
  assert.equal(await page.locator('#name').textContent(),'Centre for Effective Altruism');
  await page.keyboard.press('Escape');
  await page.locator('#fit').click();
  await page.waitForFunction((/** @type {number} */ width)=>document.querySelector('canvas')?.clientWidth===width,Math.round(pos.width));
  // The first strokes in each frame are the graph's links.
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx)throw Error('Missing map');
    const clear=ctx.clearRect.bind(ctx),stroke=ctx.stroke.bind(ctx);
    /** @type {number[][]} */ const frames=[];
    Object.assign(window,{frames});
    let strokes=0;
    ctx.clearRect=(...args)=>{frames.push([performance.now(),1]);strokes=0;clear(...args);};
    ctx.stroke=(/** @type {Path2D|undefined} */ path=undefined)=>{
      const frame=frames.at(-1);
      if(frame && ++strokes<=2088)frame[1]=Math.min(frame[1],ctx.globalAlpha);
      if(path)stroke(path);else stroke();
    };
  });
  await page.mouse.move(nodeX,nodeY);
  await page.waitForTimeout(200);
  assert.ok(await page.locator('#tip').isHidden());
  await page.waitForFunction(()=>(/** @type {any} */(window)).frames.at(-1)?.[1]<.05);
  const frames=await page.evaluate(()=>(/** @type {any} */(window)).frames);
  const mid=frames.filter((/** @type {number[]} */ [,alpha])=>alpha>.09 && alpha<.21);
  assert.ok(mid.length>1 && frames.at(-1)[0]-mid[0][0]>300);
  await page.mouse.click(nodeX,nodeY);
  assert.equal(await page.locator('#name').textContent(),'Centre for Effective Altruism');
  assert.ok(await page.locator('#options').isVisible());
  await page.keyboard.press('Escape');
  await page.locator('#find').click();
  await page.locator('#query').fill('GiveWell');
  await page.locator('#query').press('Enter');
  assert.equal(await page.locator('#finder').isVisible(),false);
  assert.equal(await page.locator('#name').textContent(),'GiveWell');
  // Measure the focus ring on every frame, including the off-center lens ramp.
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx)throw Error('Missing map');
    const arc=ctx.arc.bind(ctx),stroke=ctx.stroke.bind(ctx);
    /** @type {number[][]} */ const rings=[];
    // Fading connections also pass through 1.8 px. Count only strokes
    // whose current path contains an arc, never a previous circle.
    let circle=[0,0,0];
    const begin=ctx.beginPath.bind(ctx);
    ctx.beginPath=()=>{circle=[];begin();};
    Object.assign(window,{rings});
    ctx.arc=(x,y,r,...args)=>{circle=[x,y,r];arc(x,y,r,...args);};
    ctx.stroke=(/** @type {Path2D|undefined} */ path=undefined)=>{
      if(circle.length && Math.abs(ctx.lineWidth-1.8)<.001)rings.push(circle);
      if(path)stroke(path);else stroke();
    };
  });
  for(let i=0;i<7;i++)await page.locator('#in').click();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const first=await page.evaluate(()=>(/** @type {any} */(window)).rings.splice(0).at(-1));
  await page.mouse.move(pinned.x+first[0]+10,pinned.y+first[1]+2);
  await page.waitForTimeout(180);
  assert.ok(await page.locator('#tip').isHidden());
  await page.waitForFunction(()=>(/** @type {any} */(window)).rings.length>=8);
  await page.mouse.move(pinned.x+first[0]-4,pinned.y+first[1]);
  await page.waitForFunction(()=>(/** @type {any} */(window)).rings.length>=16);
  const rings=await page.evaluate(()=>(/** @type {any} */(window)).rings);
  assert.ok(rings.every((/** @type {number[]} */ [x,y])=>Math.hypot(x-first[0],y-first[1])<.01));
  assert.ok(rings.every((/** @type {number[]} */ p)=>Math.abs(p[2]-first[2])<.01));
  await page.mouse.move(0,0);
  await page.keyboard.press('Escape');
  await page.locator('#fit').click();
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx) throw Error('Missing map');
    const linear=ctx.createLinearGradient.bind(ctx),radial=ctx.createRadialGradient.bind(ctx);
    const state={lines:0,rims:0};
    Object.assign(window,{state});
    ctx.createLinearGradient=(...args)=>{state.lines++;return linear(...args);};
    ctx.createRadialGradient=(...args)=>{state.rims++;return radial(...args);};
  });
  const paints=()=>page.evaluate(()=>(/** @type {any} */(window)).state);
  await page.mouse.move(nodeX,nodeY);
  await page.waitForFunction(()=>(/** @type {any} */(window)).state.lines>0);
  assert.equal((await paints()).rims,0);
  await page.locator('#boundary').check();
  await page.locator('#radius-scale').press('End');
  await page.locator('#zoom-scale').press('Home');
  await page.locator('#warp-scale').press('End');
  assert.equal(await page.locator('#radius-pct').textContent(),'200%');
  assert.equal(await page.locator('#zoom-pct').textContent(),'0%');
  assert.equal(await page.locator('#warp-pct').textContent(),'200%');
  await page.mouse.move(nodeX,nodeY);
  await page.waitForFunction(()=>(/** @type {any} */(window)).state.rims>0);
  await page.locator('#lens').uncheck();
  assert.ok(await page.locator('#radius-scale').isDisabled());
  await page.locator('#lens').check();
  await page.locator('#speed').selectOption('4');
  await page.locator('#play').click();
  await page.waitForFunction(()=>document.querySelector('#period')?.textContent==='2015');
  await page.locator('#play').click();
  assert.match(await totals(),/organizations · (48|57) links/);
  await page.locator('#year').press('End');
  await page.locator('#year').press('ArrowLeft');
  assert.equal(await totals(),'204 organizations · 702 links');
  await page.locator('#year').press('End');
  await page.locator('#all').click();
  assert.equal(await totals(),'4,959 organizations · 40,860 links');
  await page.locator('#adjacent').click();
  for(const layout of ['force2','force3','tsne2','tsne3','smacof3','smacofSphere','smacof']){
    await page.locator('#layout').selectOption(layout);
    assert.equal(await page.locator('#rotation').isVisible(),layout.endsWith('3')||layout==='smacofSphere');
    assert.equal(await totals(),'450 organizations · 2,088 links');
  }
  await page.locator('#node-law').selectOption('log');
  await page.locator('#edge-law').selectOption('linear');
  await page.locator('#node-scale').press('End');
  await page.locator('#edge-scale').press('Home');
  assert.equal(await page.locator('#node-pct').textContent(),'250%');
  assert.equal(await page.locator('#edge-pct').textContent(),'10%');
  await page.locator('#roles summary').click();
  assert.ok(await page.locator('#path-options').isHidden());
  await page.locator('#all-roles').uncheck();
  assert.equal(await totals(),'450 organizations · 0 links');
  await page.locator('#role-list [value=board]').check();
  assert.equal(await totals(),'450 organizations · 649 links');
  await page.locator('#role-list [value=other]').check();
  assert.equal(await totals(),'450 organizations · 1,926 links');
  assert.equal(await page.locator('#role-summary').textContent(),'Board, Other');
  await page.locator('#all-roles').check();
  assert.equal(await totals(),'450 organizations · 2,088 links');
  for (const size of ['degree','strength','katz','equal','people']) await page.locator('#size').selectOption(size);
  /** @type {string[]} */ const traffic=[];
  page.on('request', (/** @type {{url:()=>string}} */ r)=>traffic.push(r.url()));
  await page.locator('#upload').setInputFiles({name:'test.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({dataset:data.dataset,paths:[
      [0,1,0,0,'friends',1],[0,2,0,0,'family',1],[1,2,0,0,'roommates',1]]}))});
  await page.locator('#personal-options').waitFor({state:'visible'});
  assert.equal(await page.locator('#private-key').isVisible(),true);
  await page.locator('#personal-only').check();
  assert.equal(await totals(),'450 organizations · 3 personal pairs');
  await page.locator('#personal-only').uncheck();
  await page.locator('#path-list [value=friends]').uncheck();
  assert.match(await page.locator('#filter-note').textContent(),/2 pairs with personal paths/);
  await page.locator('#path-list [value=family]').uncheck();
  assert.equal(await page.locator('#path-list :checked').count(),1);
  await page.locator('#path-list [value=roommates]').uncheck();
  assert.ok(await page.locator('#private-key').isHidden());
  await page.locator('#personal-only').check();
  assert.equal(await totals(),'450 organizations · 3 personal pairs');
  await page.locator('#clear-file').click();
  assert.equal(await totals(),'450 organizations · 2,088 links');
  assert.equal(await page.locator('#path-list input').count(),0);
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
  await page.emulateMedia({reducedMotion:'reduce'});
  const motion=page.getByRole('switch',{name:'Animations'});
  await page.locator('#motion[aria-checked=false]').waitFor();
  assert.ok(await page.locator('#lens').isDisabled());
  await motion.click();
  assert.equal(await motion.getAttribute('aria-checked'),'true');
  await page.reload({waitUntil:'networkidle'});
  assert.equal(await motion.getAttribute('aria-checked'),'true');
  assert.ok(await page.locator('#lens').isEnabled());
  assert.ok(await page.locator('#lens').isChecked());
  await motion.click();
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await motion.getAttribute('aria-checked'),'false');
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed');
} finally {
  await close();
}
