import assert from 'node:assert/strict';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920});
try{
  const canvas=page.locator('#map'),bounds=await canvas.boundingBox();
  const x=bounds.x+bounds.width/2-5,y=bounds.y+bounds.height/2-33;
  const image=()=>canvas.evaluate((/** @type {HTMLCanvasElement} */ c)=>c.toDataURL());
  await page.waitForTimeout(350);
  await page.mouse.move(x,y);
  await page.waitForTimeout(250);
  await page.mouse.wheel(0,-1140);
  await page.waitForTimeout(1320);
  assert.ok(await page.locator('#tip').isHidden());
  assert.ok(await page.locator('#inspect').isHidden());
  const before=await image();
  await page.mouse.click(x,y);
  await page.mouse.move(20,12);
  await page.waitForTimeout(880);
  assert.deepEqual(await canvas.boundingBox(),bounds);
  assert.ok(before===await image(),'Pinning and leaving must keep the displayed projection');
  assert.match(await page.locator('#name').textContent(),/Centre for Effective Altruism/);
  // At this zoom, most neighbors start offscreen. Track how many circles
  // remain visible as the layout extends back and the line opacity recovers.
  await page.evaluate(()=>{
    const c=/** @type {HTMLCanvasElement} */(document.querySelector('#map'));
    const ctx=/** @type {CanvasRenderingContext2D} */(c.getContext('2d'));
    const arc=ctx.arc.bind(ctx),clear=ctx.clearRect.bind(ctx),stroke=ctx.stroke.bind(ctx);
    /** @type {number[][]} */ const frames=[];
    Object.assign(window,{frames});
    let row=[0,0],count=0;
    ctx.clearRect=(...args)=>{row=[0,1];frames.push(row);count=0;clear(...args);};
    ctx.arc=(x,y,r,...args)=>{if(x>=0&&x<c.clientWidth&&y>=0&&y<c.clientHeight)row[0]++;arc(x,y,r,...args);};
    ctx.stroke=(/** @type {Path2D|undefined} */ path=undefined)=>{
      if(++count<=265)row[1]=Math.min(row[1],ctx.globalAlpha);
      if(path)stroke(path);else stroke();
    };
  });
  await page.mouse.click(bounds.x+27,bounds.y+bounds.height*.55);
  await page.waitForTimeout(1050);
  assert.ok(await page.locator('#inspect').isHidden());
  const frames=/** @type {number[][]} */(await page.evaluate(()=>(/** @type {any} */(window)).frames));
  assert.ok(frames[0][0]>25 && frames[frames.length-1][0]<10);
  assert.ok(new Set(frames.map(r=>r[0])).size>5);
  assert.ok(frames[0][1]<.06 && frames[frames.length-1][1]>.22);
  assert.ok(frames.filter(r=>r[1]>.09 && r[1]<.2).length>3);
  assert.deepEqual(errors,[]);
  console.log('Stable hover lock, continuous neighbor release and opacity restoration passed');
}finally{await close();}
