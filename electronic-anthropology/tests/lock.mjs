import assert from 'node:assert/strict';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920});
try{
  const canvas=page.locator('#map'),bounds=await canvas.boundingBox();
  const cea=await page.evaluate(()=>(/** @type {any} */(window)).ElectronicAnthropology.submit({}).nodes[10]);
  const k=Math.min(bounds.width-135,bounds.height-78)/1.53;
  const x=bounds.x+bounds.width/2+cea.x*k,y=bounds.y+bounds.height/2-cea.y*k;
  const image=()=>canvas.evaluate((/** @type {HTMLCanvasElement} */ c)=>c.toDataURL());
  await page.waitForTimeout(350);
  await page.mouse.move(x,y);
  await page.waitForTimeout(250);
  // Zoom past the dense central cluster so that only a handful of nodes
  // are visible without the neighbor pull.
  await page.mouse.wheel(0,-1480);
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
      if(++count<=2134)row[1]=Math.min(row[1],ctx.globalAlpha);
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
  // Put CEA near the upper rim by zooming just below its center.
  await page.locator('#fit').click();
  const origin=await page.evaluate(()=>{
    const c=/** @type {HTMLCanvasElement} */(document.querySelector('#map'));
    const ctx=/** @type {CanvasRenderingContext2D} */(c.getContext('2d'));
    const clear=ctx.clearRect.bind(ctx),arc=ctx.arc.bind(ctx);
    /** @type {number[][]} */ const circles=[];
    Object.assign(window,{circles});
    ctx.clearRect=(...args)=>{circles.length=0;clear(...args);};
    ctx.arc=(x,y,r,...args)=>{if(ctx.globalAlpha>.96)circles.push([x,y]);arc(x,y,r,...args);};
    const n=(/** @type {any} */(window)).ElectronicAnthropology.submit({}).nodes[10];
    const w=c.clientWidth,h=c.clientHeight,k=Math.min(w-135,h-78)/1.53;
    return [w/2+k*n.x,h/2-k*n.y];
  });
  const centers=async()=>/** @type {number[][]} */(await page.evaluate(()=>(/** @type {any} */(window)).circles));
  const f=Math.exp(.0017*1140),cx=bounds.width/2,cy=45;
  const move=(/** @type {number} */ x,/** @type {number} */ y)=>page.mouse.move(bounds.x+x,bounds.y+y);
  // The zoom center lies over Founders Pledge. Deliver the wheel at that
  // position without dwelling there first, which would lock a different anchor.
  await canvas.evaluate((/** @type {HTMLCanvasElement} */c,/** @type {{x:number,y:number}} */{x,y})=>{
    const rect=c.getBoundingClientRect();
    c.dispatchEvent(new WheelEvent('wheel',{clientX:rect.left+x,clientY:rect.top+y,deltaY:-1140,cancelable:true}));
  },{x:Math.round((origin[0]*f-cx)/(f-1)),y:Math.round((origin[1]*f-cy)/(f-1))});
  await page.waitForTimeout(90);
  await move(cx,cy);
  await page.waitForTimeout(1200);
  const top=await centers(),pin=top[top.length-1];
  assert.ok(top.length>=31 && Math.hypot(pin[0]-cx,pin[1]-cy)<10,JSON.stringify({circles:top.length,pin,cx,cy,origin,bounds}));
  assert.ok(Math.max(...top.map(p=>p[1]))>bounds.height*.82);
  assert.ok(Math.max(...top.map(p=>p[0]))-Math.min(...top.map(p=>p[0]))>bounds.width*.57);
  await page.mouse.click(bounds.x+cx,bounds.y+cy);
  const u=20,v=Math.floor(bounds.height*.55);
  await move(u,v);await page.mouse.down();await move(u+26,v+18);await page.mouse.up();
  await page.waitForTimeout(650);
  assert.ok(await page.locator('#inspect').isVisible(),'A drag keeps the pin');
  const pan=await centers();
  assert.equal(pan.length,top.length);
  assert.ok(pan.every(([x,y],i)=>Math.hypot(x-top[i][0]-26,y-top[i][1]-18)<1));
  await move(u,v);
  await page.mouse.wheel(0,140);
  await page.waitForTimeout(700);
  const zoom=await centers(),ratio=Math.exp(-.0017*140);
  assert.equal(zoom.length,pan.length);
  assert.ok(zoom.every(([x,y],i)=>Math.hypot(x-u-(pan[i][0]-u)*ratio,y-v-(pan[i][1]-v)*ratio)<1));
  assert.ok(await page.locator('#inspect').isVisible(),'Zoom keeps the pin');
  await page.mouse.click(bounds.x+u,bounds.y+v);
  assert.ok(await page.locator('#inspect').isHidden(),'A click on the same blank area unpins');
  // At normal zoom many unrelated nodes fall inside the lens. Count each
  // bright neighbor once, plus the focused circle and its outline.
  await page.locator('#fit').click();
  await page.mouse.move(x,y);
  await page.waitForTimeout(1100);
  assert.equal((await centers()).length,cea.degree+2,'Hover highlights only direct connections');
  await page.mouse.click(x,y);
  await page.mouse.move(20,12);
  await page.waitForTimeout(200);
  assert.equal((await centers()).length,cea.degree+2,'Pinning keeps only direct connections bright');
  // Recreate the dense zoomed view. Every settled annotation must belong
  // to the pin or one of its neighbors, including after pulling them in.
  await page.locator('#all').click();
  await page.locator('#find').click();
  await page.locator('#query').fill('CEA');await page.locator('#query').press('Enter');
  await page.evaluate(()=>{
    const ctx=/** @type {HTMLCanvasElement} */(document.querySelector('#map')).getContext('2d');
    if(!ctx)throw Error('Missing map');
    const fill=ctx.fillText.bind(ctx),clear=ctx.clearRect.bind(ctx),names=new Set();
    Object.assign(window,{names});
    ctx.clearRect=(...args)=>{names.clear();clear(...args);};
    ctx.fillText=(name,...args)=>{if(ctx.globalAlpha>.95)names.add(name);fill(name,...args);};
  });
  await move(bounds.width/2,bounds.height/2);
  await page.waitForTimeout(420);
  await page.mouse.wheel(0,-470);
  await page.waitForTimeout(1250);
  const labels=/** @type {string[]} */(await page.evaluate(()=>[...(/** @type {any} */(window)).names]));
  const {labelFor}=await import('../map.js');
  const nearby=await page.evaluate(()=>{
    const graph=(/** @type {any} */(window)).ElectronicAnthropology.submit({scope:'all'});
    const ids=new Set([10]);
    for(const {a,b} of graph.edges)if(a===10 || b===10)ids.add(a===10?b:a);
    return [...ids].map(id=>graph.nodes[id]);
  });
  const allowed=new Set(nearby.map(labelFor));
  assert.ok(labels.length>5 && labels.every(label=>allowed.has(label)),labels.join(', '));
  // In lens-only mode a second hover can reveal neighbors, never unrelated names.
  await page.locator('#motion[aria-checked=true]').click();
  await page.locator('#adjacent').click();
  await page.locator('#labels').selectOption('hover');
  await page.locator('#fit').click();
  await page.mouse.click(x,y);
  const target=await page.evaluate(()=>(/** @type {any} */(window)).ElectronicAnthropology.submit({}).nodes[252]);
  const name=labelFor(target);
  assert.ok(!allowed.has(name));
  await move(bounds.width/2+target.x*k+12,bounds.height/2-target.y*k+14);
  await page.waitForTimeout(250);
  const visible=()=>page.evaluate(()=>[...(/** @type {any} */(window)).names]);
  assert.ok((await visible()).every((/** @type {string} */ n)=>allowed.has(n)));
  const peer=nearby.find((/** @type {any} */ n)=>n.id!==10 && n.x>-.55 && n.x<.55 && n.y>-.55 && n.y<.55);
  await move(bounds.width/2+peer.x*k,bounds.height/2-peer.y*k);
  await page.waitForFunction(()=>(/** @type {any} */(window)).names.size>1);
  assert.ok((await visible()).every((/** @type {string} */ n)=>allowed.has(n)));
  assert.equal(await page.locator('#name').textContent(),'Centre for Effective Altruism');
  await page.mouse.move(55,16);
  await page.waitForFunction((/** @type {string} */ n)=>!(/** @type {any} */(window)).names.has(n),name);
  assert.ok(await page.locator('#inspect').isVisible());
  assert.deepEqual(errors,[]);
  console.log('Stable lock and release, top-edge coverage, pan and zoom passed');
}finally{await close();}
