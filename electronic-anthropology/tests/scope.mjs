import {strict as assert} from 'node:assert';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const {page,errors,close}=await openPage('electronic-anthropology/',{width:1440,height:920});
try {
  await page.locator('#play:enabled').waitFor();
  // Step the map clock to compare the same instants even on slower machines.
  const frames=await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx)throw new Error('Missing network map');
    let now=performance.now()+1500;
    performance.now=()=>now;
    /** @type {FrameRequestCallback[]} */ let queue=[];
    window.requestAnimationFrame=fn=>queue.push(fn);
    const arc=ctx.arc.bind(ctx),fill=ctx.fill.bind(ctx),line=ctx.lineTo.bind(ctx);
    let x=0,y=0,r=0;
    const empty=()=>({x:0,y:0,r:0,lines:0,dots:0,area:0});
    let stats=empty();
    ctx.arc=(a,b,c,...rest)=>{x=a;y=b;r=c;arc(a,b,c,...rest);};
    ctx.fill=(...args)=>{
      if(!args.length && r>0){
        if(r>stats.r)Object.assign(stats,{x,y,r});
        stats.area+=r*r;stats.dots++;
      }
      r=0;Reflect.apply(fill,ctx,args);
    };
    ctx.lineTo=(a,b)=>{stats.lines++;line(a,b);};
    const click=(/** @type {string} */ id)=>document.getElementById(id)?.click();
    function step(/** @type {number} */ delta){
      now+=delta;
      stats=empty();r=0;
      for(const fn of queue.splice(0))fn(now);
      return stats;
    }
    click('fit'); // Flush any outstanding native frame before stepping.
    const switches=['core','adjacent','all','core','all','adjacent'].map(id=>{
      click(id);
      const totals=document.getElementById('totals')?.textContent;
      const start=step(0),middle=step(id==='all'||start.dots>162?500:280),finish=step(1100);
      return {id,totals,start,middle,finish};
    });
    click('all');
    const interrupted=step(460);
    click('core');
    const reversed=step(0);
    step(1100);
    click('motion');click('all');
    const instant=step(0);
    click('adjacent');
    const back=step(0);
    return {switches,interrupted,reversed,instant,back};
  });
  const [{finish:core},{finish:adjacent},{finish:all}]=frames.switches;
  assert.equal(core.dots,132);
  assert.equal(adjacent.dots,162);
  // Small context dots are batched in Path2D, outside the fill counter.
  assert.ok(all.dots>adjacent.dots);
  const {switches,interrupted,reversed,instant,back}=frames;
  const near=(/** @type {number} */ a,/** @type {number} */ b)=>Math.abs(a-b)<.01;
  for(const [i,s] of switches.entries()){
    const prev=i?switches[i-1].finish:adjacent;
    const {start,middle,finish}=s;
    assert.ok(near(start.area,prev.area),s.id+' should retain its starting circles');
    assert.ok((middle.area-start.area)*(finish.area-middle.area)>0,s.id+' should interpolate circle sizes');
    assert.ok(middle.lines>core.lines,'Links must remain visible through the transition');
    assert.ok(s.totals?.startsWith(s.id==='all'?'4,959':s.id==='core'?'132':'162'));
    if(i<2)assert.ok(near(start.x,finish.x) && near(start.y,finish.y));
    else {
      // The largest organization is shared by both fits.
      assert.ok(Math.abs(start.x-finish.x)>10);
      assert.ok(near(middle.x,(start.x+finish.x)/2) && near(middle.y,(start.y+finish.y)/2));
    }
  }
  assert.ok(near(interrupted.x,reversed.x) && near(interrupted.area,reversed.area));
  assert.equal(interrupted.lines,reversed.lines,'Partial links should keep their lengths on reversal');
  assert.ok(near(instant.area,all.area) && near(back.area,adjacent.area));
  assert.deepEqual(errors,[]);
  console.log('All six map transitions, mid-flight reversal and disabled animation passed');
} finally {await close();}
