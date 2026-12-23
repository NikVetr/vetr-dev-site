// Exercise the private UI using fictional roles, with no private key or real roster.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {createCipheriv,randomBytes,pbkdf2Sync} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {openPage} from '../../scripts/landing-art/browser.mjs';

const fit=JSON.parse(readFileSync(new URL('../data/focus.json',import.meta.url),'utf8')).focus.smacof;
const data=JSON.parse(readFileSync(new URL('../data/network.json',import.meta.url),'utf8'));
const names=['Élodie Example','Sam Sample','No Roster','Peripheral Only'];
const roles=data.nodes.map(()=>[]);
for(const org of [10,11,27,60])roles[org].push([0,0,2025,false,'Program associate','https://example.org/source']);
roles[27][0][2]=2024;
roles[10].push([1,1,2020,false,'Director','']);
roles[35].push([1,0,2020,false,'Staff','']);
roles[52].push([3,0,2020,false,'Staff','']);
roles[60].push([0,0,2017,false,'Early position','']);
const records={dataset:data.dataset,names,roles,ties:[[0,1,'friends','historical',false,'https://example.org/link',[],[['a_describes_b',true]]]],
  paths:[[10,35,0,0,'friends',1],[10,27,0,0,'friends',1]],
  leadership:{10:{roles:'Director · Fictional Leader',checked:'2026-12-22'}},
  reports:{items:[{table:'findings',decision:'amend',packet:'V01',person:'0',role_title:'Example reviewer',
    source_ids:'V01-a',status:'partial'}],orgs:{10:[0]},people:{0:[0]},
    sources:{'V01-a':{url:'https://example.org/report',title:'Fixture source',retrieved_date:'2026-12-22'}}}};
const password=randomBytes(12).toString('base64url'),salt=randomBytes(16),nonce=randomBytes(12);
const key=pbkdf2Sync(password,salt,1_200_000,32,'sha256');
const cipher=createCipheriv('aes-256-gcm',key,nonce);
cipher.setAAD(Buffer.from(data.dataset));
const file=Buffer.concat([salt,nonce,cipher.update(gzipSync(JSON.stringify(records))),cipher.final(),cipher.getAuthTag()]);
const {page,close,errors}=await openPage('electronic-anthropology/',{width:1400,height:900});
try {
  page.setDefaultTimeout(5000);
  await page.route('**/data/research.bin', (/** @type {any} */ route)=>route.fulfill({body:file}));
  assert.ok(await page.locator('#search-mode').isHidden());
  const input=page.locator('#private-password');
  await input.fill('incorrect');
  await page.locator('#unlock').click();
  await page.locator('#file-status').filter({hasText:'Could not unlock'}).waitFor();
  assert.equal(await input.inputValue(),'');
  assert.ok(await page.locator('#personal-options').isHidden());
  assert.ok(await page.locator('#personal-only').isHidden());
  assert.ok(await page.locator('#search-mode').isHidden());
  await input.fill(password);
  await input.press('Enter');
  await page.locator('#personal-options').waitFor();
  await page.locator('#roles summary').click();
  assert.ok(await page.locator('#path-list [value=friends]').isChecked());
  const find=async(/** @type {string} */ query)=>{
    await page.locator('#find').click();
    await page.locator('#query').fill(query);
    await page.locator('#query').press('Enter');
  };
  await find('CEA');
  assert.match(await page.locator('#org-profile').textContent(),/Fictional Leader/);
  await page.locator('#tabs button',{hasText:'Research'}).click();
  await page.locator('.research summary').click();
  await page.locator('.research a').waitFor();
  assert.equal(await page.locator('.research a').getAttribute('href'),'https://example.org/report');
  await page.locator('#tabs button',{hasText:'People'}).click();
  await page.locator('#fit').click();
  const map=await page.locator('#map').boundingBox();
  const factor=Math.min(map.width-135,map.height-78)/1.53;
  const edgeX=map.x+map.width/2+factor*(.45*fit[10][0]+.55*fit[27][0]);
  const edgeY=map.y+map.height/2-factor*(.45*fit[10][1]+.55*fit[27][1]);
  await page.mouse.move(edgeX,edgeY);
  const tip=page.locator('#tip');
  await tip.locator('.personal').waitFor();
  assert.match(await tip.locator('.professional').textContent(),/Élodie Example · Lightcone → CEA/);
  assert.match(await tip.locator('.personal').textContent(),/Élodie Example described Sam Sample as a friend · Historical/);
  assert.deepEqual(await tip.locator('.personal div').allTextContents(),[
    'Sam Sample at CEA · Director (by 2020)','Élodie Example at Lightcone · Program associate (by 2024)']);
  await page.mouse.click(edgeX,edgeY);
  await page.mouse.move(10,10);
  assert.match(await page.locator('.roster summary').first().textContent(),/Centre for Effective Altruism.*Program associate.*Lightcone.*Program associate/);
  await page.locator('#tabs button',{hasText:'Personal'}).click();
  assert.match(await page.locator('#records summary').first().textContent(),/Sam Sample at Centre for Effective Altruism.*Director.*Élodie Example at Lightcone.*Program associate/);
  await page.keyboard.press('Escape');
  await page.locator('#show-paths').uncheck();
  assert.equal(await tip.textContent(),'');
  await page.mouse.move(edgeX,edgeY);
  await tip.locator('.professional').waitFor();
  assert.equal(await tip.locator('.personal').count(),0);
  await page.locator('#show-paths').check();
  assert.equal(await page.locator('.roster tbody tr').count(),2);
  assert.deepEqual(await page.locator('#distances span').allTextContents(),['130','306','20','1']);
  assert.match(await page.locator('#clustering').textContent(),/748 of 8,385 neighbor pairs/);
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
  assert.match(await page.locator('.profile').textContent(),/By 2017 · Early position/);
  await page.waitForFunction(()=>{
    const counts=(/** @type {any} */(window)).counts;
    return counts.solid===6 && counts.dashed===7;
  });
  await page.locator('#personal-only').check();
  await page.waitForFunction(()=>{
    const counts=(/** @type {any} */(window)).counts;
    return counts.solid===0 && counts.dashed===7;
  });
  assert.ok(await page.locator('#year').isDisabled());
  assert.ok(await page.locator('#shared-key').isHidden());
  await page.locator('#personal-only').uncheck();
  assert.ok(await page.locator('#year').isEnabled());
  await page.locator('#show-paths').uncheck();
  assert.doesNotMatch(await page.locator('#category').textContent(),/personal/);
  await page.locator('#adjacent').click();
  assert.match(await page.locator('#category').textContent(),/3 professional links/);
  await page.locator('#person-return').click();
  await page.locator('#inspect [data-close]').click();
  await page.locator('#all-roles').uncheck();
  await page.locator('#role-list [value=board]').check();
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
  await page.locator('#adjacent').click();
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
  assert.ok(await page.locator('#path-options').isHidden());
  assert.equal(await page.locator('#path-list input').count(),0);
  assert.ok(await page.locator('#search-mode').isHidden());
  const body=await page.locator('body').textContent();
  assert.doesNotMatch(body,/Fictional Leader|Example reviewer|Fixture source/);
  for(const name of names)assert.ok(!body.includes(name));
  assert.equal(await page.locator('#query').inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log('Person search, map, roster, organization plots and locking passed');
}finally{await close();}
