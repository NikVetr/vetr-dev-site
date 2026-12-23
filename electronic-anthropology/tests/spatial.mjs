import assert from 'node:assert/strict';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920,scheme:'dark'});
try {
  page.setDefaultTimeout(6000);
  const id=(/** @type {string} */ k)=>page.locator('#'+k);
  const wait=(/** @type {number} */ ms)=>page.waitForTimeout(ms);
  const bounds=await id('map').boundingBox(),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
  const find=async (/** @type {string} */ name)=>{
    await id('find').click();await id('query').fill(name);await id('query').press('Enter');
  };
  const drag=async (/** @type {string} */ button,/** @type {number} */ dx,/** @type {number} */ dy)=>{
    await page.mouse.move(x-165,y+54);
    await page.mouse.down({button});
    await page.mouse.move(x-165+dx,y+54+dy,{steps:12});
    await page.mouse.up({button});await wait(220);
  };
  await page.evaluate(()=>{
    const ctx=/** @type {HTMLCanvasElement} */(document.querySelector('#map')).getContext('2d');
    if(!ctx)throw Error('No map');
    const arc=ctx.arc.bind(ctx),stroke=ctx.stroke.bind(ctx),begin=ctx.beginPath.bind(ctx);
    const move=ctx.moveTo.bind(ctx),line=ctx.lineTo.bind(ctx),clear=ctx.clearRect.bind(ctx);
    const rings=/** @type {number[][]} */([]),links=/** @type {number[][][]} */([]);
    let circle=/** @type {number[]} */([]),path=/** @type {number[][]} */([]);
    Object.assign(window,{rings,links});
    ctx.clearRect=(...args)=>{links.length=0;clear(...args);};
    ctx.beginPath=()=>{circle=[];path=[];begin();};
    ctx.arc=(x,y,r,...args)=>{circle=[x,y,r];arc(x,y,r,...args);};
    ctx.moveTo=(x,y)=>{path=[[x,y]];move(x,y);};
    ctx.lineTo=(x,y)=>{path.push([x,y]);line(x,y);};
    ctx.stroke=(/** @type {Path2D|undefined} */ strokePath=undefined)=>{
      if(circle.length && Math.abs(ctx.lineWidth-1.8)<.001)rings.push(circle);
      if(path.length>3 && ctx.lineWidth>1.05 && ctx.globalAlpha>.24)links.push(path);
      if(strokePath)stroke(strokePath);else stroke();
    };
  });
  const rings=async()=>/** @type {number[][]} */(await page.evaluate(()=>(/** @type {any} */(window)).rings.splice(0)));
  for(const layout of ['force3','smacofSphere']){
    await id('layout').selectOption(layout);await wait(550);
    await find('CEA');
    await page.mouse.move(x,y);await wait(300);await page.mouse.wheel(0,-1020);await wait(800);
    const initial=(await rings()).at(-1);
    assert.ok(initial);
    await drag('left',143,-29);
    const rotated=await rings();
    assert.ok(rotated.length>=3 && rotated.every(p=>Math.hypot(p[0]-initial[0],p[1]-initial[1])<.01),'Rotation must preserve the pin');
    await drag('right',72,-60);
    const moved=(await rings()).at(-1);
    assert.ok(moved);
    assert.ok(Math.hypot(moved[0]-initial[0]-72,moved[1]-initial[1]+60)<1,'Right drag pans');
    await drag('middle',0,-60);
    assert.ok((await rings()).slice(-1)[0][2]>moved[2]+1,'Middle drag zooms');
    assert.equal(await id('name').textContent(),'Centre for Effective Altruism');
    await page.keyboard.press('Escape');await id('fit').click();
  }
  await id('lens').uncheck();await id('pull').uncheck();
  await page.locator('#org-filters summary').click();
  await page.getByRole('button',{name:'Only 3 · Cross-cause comparison',exact:true}).click();
  // Click a node away from the pole. Arcs to the pole project to straight radii.
  const org=await page.evaluate(()=>(/** @type {any} */(window)).ElectronicAnthropology.submit({layout:'smacofSphere'}).nodes[412]);
  const r=Math.min(bounds.width-135,bounds.height-78)*.465;
  await wait(650);await page.mouse.click(x+r*org.x,y-r*(org.y*Math.cos(.28)-org.z*Math.sin(.28)));
  assert.equal(await id('name').textContent(),'Ark Philanthropy');await wait(950);
  const links=/** @type {number[][][]} */(await page.evaluate(()=>(/** @type {any} */(window)).links));
  // The inspection point is on a displayed arc well away from its straight chord.
  let hit=false;
  for(const path of links){
    const [a,b]=path[0],[u,v]=path[path.length-1],[m,n]=path[Math.floor(path.length/2)];
    const d=Math.abs((m-a)*(v-b)-(n-b)*(u-a))/Math.hypot(u-a,v-b);
    if(d<20)continue;
    await page.mouse.move(bounds.x+m,bounds.y+n);await wait(260);
    if(!await id('tip').isVisible())continue;
    assert.match(await id('tip').textContent(),/Ark Philanthropy/);
    await page.mouse.click(bounds.x+m,bounds.y+n);
    assert.equal(await id('name').textContent(),'Connection');
    hit=true;break;
  }
  assert.ok(hit,'Curved links should respond away from the old chord');
  assert.deepEqual(errors,[]);
  console.log('Force and sphere pin, rotation, pan, zoom and arc inspection passed');
}finally{await close();}
