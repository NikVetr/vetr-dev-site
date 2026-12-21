// Exercise the private UI using fictional roles, with no private key or real roster.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {createCipheriv,randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
const names=['Élodie Example','Sam Sample','No Roster','Peripheral Only'];
const roles=data.nodes.map(()=>[]);
for(const org of [10,11,27,60])roles[org].push([0,0,2025,false,'Program associate','https://example.org/source']);
roles[10].push([1,1,2020,false,'Director','']);
roles[35].push([1,0,2020,false,'Staff','']);
roles[52].push([3,0,2020,false,'Staff','']);
const records={dataset:data.dataset,names,roles,ties:[[0,1,'friends','historical',false,'https://example.org/link']],
  paths:[[10,35,0,0,'friends',1]]};
const key=randomBytes(32),nonce=randomBytes(12);
const cipher=createCipheriv('aes-256-gcm',key,nonce);
cipher.setAAD(Buffer.from(data.dataset));
const file=Buffer.concat([nonce,cipher.update(gzipSync(JSON.stringify(records))),cipher.final(),cipher.getAuthTag()]);
const {page,close,errors}=await openPage('electronic-anthropology/',{width:1400,height:900});
try {
  page.setDefaultTimeout(5000);
  await page.route('**/data/research.bin', (/** @type {any} */ route)=>route.fulfill({body:file}));
  assert.ok(await page.locator('#search-mode').isHidden());
  await page.locator('#private-link').fill(key.toString('base64url'));
  await page.locator('#unlock').click();
  await page.locator('#personal-options').waitFor();
  const find=async(/** @type {string} */ query)=>{
    await page.locator('#find').click();
    await page.locator('#query').fill(query);
    await page.locator('#query').press('Enter');
  };
  await find('CEA');
  assert.equal(await page.locator('.roster tbody tr').count(),2);
  assert.deepEqual(await page.locator('#distances span').allTextContents(),['29','8','0','0']);
  assert.match(await page.locator('#clustering').textContent(),/of 406 neighbor pairs/);
  await page.locator('.roster summary').first().click();
  assert.equal(await page.locator('.evidence a').first().getAttribute('href'),'https://example.org/source');
  // Count actual line strokes on each frame. Circles and label leaders use different widths.
  await page.evaluate(()=>{
    const ctx=document.querySelector('canvas')?.getContext('2d');
    if(!ctx)throw Error('Missing map');
    const counts={solid:0,dashed:0};
    Object.assign(window,{counts});
    const clear=ctx.clearRect.bind(ctx),stroke=ctx.stroke.bind(ctx);
    ctx.clearRect=(...args)=>{counts.solid=counts.dashed=0;clear(...args);};
    ctx.stroke=(/** @type {Path2D | undefined} */ path=undefined)=>{
      if(ctx.lineWidth===2 && !ctx.getLineDash().length)counts.solid++;
      if(ctx.getLineDash().length)counts.dashed++;
      if(path)stroke(path);else stroke();
    };
  });
  await page.locator('.roster .person-link').first().click();
  assert.equal(await page.locator('#name').textContent(),names[0]);
  assert.equal(await page.locator('#all').getAttribute('aria-pressed'),'true');
  assert.match(await page.locator('#category').textContent(),/6 professional links · 7 personal pairs/);
  assert.equal(await page.locator('.visit-org').count(),4);
  await page.waitForFunction(()=>{
    const counts=(/** @type {any} */(window)).counts;
    return counts.solid===6 && counts.dashed===7;
  });
  await page.locator('#show-paths').uncheck();
  assert.doesNotMatch(await page.locator('#category').textContent(),/personal/);
  await page.locator('#core').click();
  assert.match(await page.locator('#category').textContent(),/3 professional links/);
  await page.locator('#person-return').click();
  await page.locator('#inspect [data-close]').click();
  await page.locator('#roles').selectOption('board');
  await find('example elodie');
  assert.equal(await page.locator('#name').textContent(),names[0]);
  assert.equal(await page.locator('.visit-org').count(),0);
  await page.locator('#full-record').click();
  assert.equal(await page.locator('.visit-org').count(),4);
  await page.locator('#year').press('Home');
  assert.equal(await page.locator('.visit-org').count(),0);
  await page.locator('#year').press('End');
  await page.locator('.visit-org').first().click();
  await page.locator('#person-return').click();
  assert.equal(await page.locator('#name').textContent(),names[0]);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#person-map').click();
  assert.ok(await page.locator('#inspect').isHidden());
  await page.locator('#resume').click();
  assert.ok(await page.locator('#inspect').isVisible());
  await page.locator('#core').click();
  await find('Peripheral Only');
  assert.equal(await page.locator('.visit-org').count(),1);
  await find('No Roster');
  assert.match(await page.locator('.profile').textContent(),/No recorded affiliation/);
  await page.locator('#find').click();
  await page.locator('#search-mode [value=people]').click();
  assert.equal(await page.locator('#results button').count(),names.length);
  await page.keyboard.press('Escape');
  await page.locator('#settings').click();
  await page.locator('#clear-file').click();
  assert.ok(await page.locator('#search-mode').isHidden());
  const body=await page.locator('body').textContent();
  for(const name of names)assert.ok(!body.includes(name));
  assert.equal(await page.locator('#query').inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log('Person search, map, roster, organization plots and locking passed');
}finally{await close();}
