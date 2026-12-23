import {strict as assert} from 'node:assert';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,close,errors}=await openPage('electronic-anthropology/',{width:1440,height:920});
try{
  page.setDefaultTimeout(6000);
  // Measure label centers rather than comparing screenshots of different text.
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx)throw new Error('Missing map');
    const labels=/** @type {Map<string,Set<string>>} */(new Map());
    const fill=ctx.fillText.bind(ctx);
    // Subtract the camera translation to measure each name relative to
    // its node. Crossing the middle of the canvas used to flip its side.
    let dx=0;
    ctx.canvas.addEventListener('pointermove',e=>{if(e.buttons)dx=e.offsetX-90;});
    Object.assign(window,{labels});
    ctx.fillText=(name,x,y,...args)=>{
      if(!labels.has(name))labels.set(name,new Set());
      labels.get(name)?.add(Math.round(x-dx)+','+Math.round(y));
      fill(name,x,y,...args);
    };
  });
  assert.ok(!await page.locator('#move-names').isChecked());
  const bounds=await page.locator('#map').boundingBox();
  await page.waitForTimeout(880);
  await page.mouse.move(bounds.x+90,bounds.y+390);
  await page.mouse.down();
  await page.evaluate(()=>(/** @type {any} */(window)).labels.clear());
  await page.mouse.move(bounds.x+390,bounds.y+390,{steps:30});
  await page.mouse.up();
  await page.waitForTimeout(420);
  assert.ok(await page.evaluate(()=>{
    const marks=(/** @type {any} */(window)).labels;
    return marks.size>15 && [...marks.values()].every(p=>p.size===1);
  }),'Visible labels must retain their offsets during a pan');
  await page.locator('#move-names').check();
  // In Core, expanding the circles leaves room for labels to change sides.
  // In the full cluster, the same names can run out of room and fade away.
  await page.locator('#core').click();
  await page.locator('#fit').click();
  await page.waitForTimeout(900);
  await page.evaluate(()=>(/** @type {any} */(window)).labels.clear());
  await page.locator('#node-scale').press('End');
  await page.waitForFunction(()=>[...(/** @type {any} */(window)).labels.values()].some(positions=>positions.size>5));
  await page.locator('#adjacent').click();
  await page.locator('#year').press('Home');
  await page.waitForTimeout(450);
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx)throw new Error('Missing map');
    const line=ctx.lineTo.bind(ctx),arc=ctx.arc.bind(ctx);
    const heads=new Set(),radii=new Set();
    Object.assign(window,{heads,radii});
    ctx.lineTo=(x,y)=>{heads.add(Math.round(x)+','+Math.round(y));line(x,y);};
    ctx.arc=(x,y,r,...rest)=>{radii.add(r.toFixed(2));arc(x,y,r,...rest);};
  });
  await page.locator('#play').click();
  await page.waitForFunction(()=>
    /** @type {HTMLInputElement} */(document.querySelector('#year')).valueAsNumber>2010.55);
  await page.locator('#play').click();
  const paused=Number(await page.locator('#year').inputValue());
  assert.ok(paused>2010.55 && paused<2011);
  await page.waitForTimeout(220);
  assert.equal(Number(await page.locator('#year').inputValue()),paused);
  assert.ok(await page.evaluate(()=>{
    const view=/** @type {any} */(window);
    return view.heads.size>16 && view.radii.size>20;
  }));
  await page.locator('#speed').selectOption('4');
  await page.locator('#play').click();
  await page.waitForFunction(()=>document.querySelector('#play')?.getAttribute('aria-label')==='Play',{},{timeout:10000});
  assert.equal(await page.locator('#year').inputValue(),'2027');
  assert.equal(await page.locator('#totals').textContent(),'458 organizations · 2,134 links');
  assert.deepEqual(errors,[]);
  console.log('Steady pan labels, optional gliding labels, growing links, continuous play, pause and resume passed');
}finally{await close();}
