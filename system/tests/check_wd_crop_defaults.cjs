const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),cp=require('node:child_process'),readline=require('node:readline');
const root=path.resolve(__dirname,'../..'),python=process.argv[2]||'python',{chromium}=require(process.argv[3]||'playwright');
(async()=>{
 const settings=path.join(root,'user_data/settings.json'),before=await fs.readFile(settings);
 const fixture=cp.spawn(python,['system/tests/check_kagami.py','--serve'],{cwd:root,windowsHide:true});let browser,stderr='';fixture.stderr.on('data',x=>stderr+=x);
 try{
  const rl=readline.createInterface({input:fixture.stdout});const info=await new Promise((resolve,reject)=>{rl.once('line',x=>resolve(JSON.parse(x)));fixture.once('exit',code=>reject(Error(code+': '+stderr)));});
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(info.url+'/index.html');await page.waitForFunction('window.__uiReady');
  await page.evaluate(address=>{userSettings.comfyuiAddress=address;userSettings.autoSave=false;userSettings.wdSettings={model:'wd-eva02-large-tagger-v3',threshold:.97,character_threshold:.99};currentFilename='wd-crop-test.prompt.txt';applyState(stateFromTags(['solo']));},info.comfy);
  const rows=['solo','smile','standing','navel','sword','hoodie','long_hair','outdoors','hatsune_miku','hair_bobbles'].map((tag,i)=>({tag,score:.95-i*.02,category:tag==='hatsune_miku'?4:0}));
  await page.evaluate(async rows=>{await fetch('/__wd_test__/scores?'+new URLSearchParams({value:JSON.stringify(rows)}));await fetch('/__wd_test__/tags?'+new URLSearchParams({value:JSON.stringify(rows.map(r=>r.tag))}));},rows);
  await page.click('#wdOpen');assert.equal(await page.locator('#wdThreshold,#wdCharacterThreshold').count(),0);
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=512;c.height=384;const x=c.getContext('2d');x.fillStyle='#e05544';x.fillRect(0,0,256,384);x.fillStyle='#4284c9';x.fillRect(256,0,256,384);return c.toDataURL().split(',')[1];});
  await page.locator('#wdFile').setInputFiles({name:'crop.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await page.waitForFunction('!document.getElementById("wdAnalyze").disabled&&!document.getElementById("wdCrop").disabled');
  const color=id=>page.locator(id).evaluate(e=>getComputedStyle(e).backgroundColor);
  assert.equal(await color('#wdImport'),'rgb(36, 95, 153)');assert.equal(await color('#wdAnalyze'),'rgb(36, 95, 153)');
  await page.click('#wdAnalyze');await page.waitForFunction('document.getElementById("wdStatus").textContent==="태그 분석 완료"');
  const state=()=>page.evaluate('fetch("/__wd_test__/state").then(r=>r.json())');let server=await state();assert.equal(server.submissions[0]['1'].inputs.threshold,.22);assert.equal(server.submissions[0]['1'].inputs.character_threshold,.22);assert.deepEqual(server.upload_sizes[0],[512,384]);
  assert.equal(await page.locator('#wdFilter').inputValue(),'0.22');assert.equal(await page.locator('#wdCharacterFilter').count(),0);
  assert.deepEqual(await page.locator('[data-category-toggle]:checked').evaluateAll(es=>es.map(e=>e.dataset.categoryToggle).sort()),['body','equipment','expression','pose']);
  assert.equal(await color('#wdRollback'),'rgb(96, 80, 137)');assert.equal(await color('#wdSelectedReplace'),'rgb(36, 95, 153)');assert.notEqual(await color('#wdAnalyze'),'rgb(36, 95, 153)');
  await page.locator('#wdFilter').evaluate(e=>{e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}));});assert.equal(await page.locator('#wdFilter').inputValue(),'0.01');assert.equal((await state()).submissions.length,1);
  const character=page.locator('#wdCategoriesPanel .wd-tag-chip[data-tag-key="hatsune miku"]');await page.waitForFunction(()=>document.querySelector('#wdCategoriesPanel .wd-tag-chip[data-tag-key="hatsune miku"]')?.textContent.startsWith('*'));
  assert((await character.textContent()).startsWith('*'));assert(!(await page.locator('#wdCategoriesPanel .wd-tag-chip[data-tag-key=smile]').textContent()).startsWith('*'));
  await character.hover();await page.waitForSelector('#wdTagHoverCard .dictionary-card-description');
  const expected=JSON.parse(await fs.readFile(path.join(root,'assets/json/character_dictionary.json'),'utf8')).find(x=>x.english_name==='hatsune_miku');assert.equal(await page.locator('#wdTagHoverCard .dictionary-card-korean').textContent(),expected.korean_name);assert.equal(await page.locator('#wdTagHoverCard .dictionary-card-description').textContent(),expected.description);
  await fs.mkdir(path.join(root,'build/wd-crop-20261207'),{recursive:true});await page.screenshot({path:path.join(root,'build/wd-crop-20261207/external-card.png')});
  const bobbles=page.locator('#wdCategoriesPanel .wd-tag-chip[data-tag-key="hair bobbles"]');
  assert((await bobbles.textContent()).startsWith('*'));
  await bobbles.hover();await page.waitForSelector('#wdTagHoverCard .dictionary-card-description');
  const bobbleEntry=JSON.parse(await fs.readFile(path.join(root,'assets/json/search_dictionary.json'),'utf8')).find(x=>x.english_name==='hair_bobbles');
  assert.equal(await page.locator('#wdTagHoverCard .dictionary-card-korean').textContent(),bobbleEntry.korean_name);
  assert.equal(await page.locator('#wdTagHoverCard .dictionary-card-description').textContent(),bobbleEntry.description);
  assert.equal(await page.evaluate(()=>__dictionary.meta('hair bobbles').description),bobbleEntry.description);
  assert.equal(await page.evaluate(()=>__autoRecommend.buildCard({tag:'hair bobbles',norm:'hair bobbles'}).classList.contains('dictionary-image-card')),true);
  // Draw within the displayed image, respecting object-fit letterboxing.
  await page.click('#wdCrop');const image=await page.locator('#wdImage').boundingBox();const scale=Math.min(image.width/512,image.height/384),left=image.x+(image.width-512*scale)/2,top=image.y+(image.height-384*scale)/2;
  await page.mouse.move(left+128*scale,top+96*scale);await page.mouse.down();await page.mouse.move(left+384*scale,top+288*scale,{steps:8});await page.mouse.up();
  assert.equal(await page.locator('#wdCropBox .ip-crop-dimensions').textContent(),'256 × 192');assert.equal(await page.locator('#wdAnalyze').evaluate(e=>e.classList.contains('wd-pending')),true);
  // Move the selected rectangle and resize from its lower-right handle.
  let box=await page.locator('#wdCropBox').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+32*scale,box.y+box.height/2+16*scale,{steps:4});await page.mouse.up();
  let handle=await page.locator('#wdCropBox .se').boundingBox();await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+handle.width/2+32*scale,handle.y+handle.height/2+16*scale,{steps:4});await page.mouse.up();
  assert.equal(await page.locator('#wdCropBox .ip-crop-dimensions').textContent(),'288 × 208');await page.screenshot({path:path.join(root,'build/wd-crop-20261207/crop.png')});
  await page.click('#wdAnalyze');await page.waitForFunction('document.getElementById("wdStatus").textContent==="태그 분석 완료"');server=await state();assert.deepEqual(server.upload_sizes.at(-1),[288,208]);assert.equal(await page.locator('#wdFilter').inputValue(),'0.22');assert.deepEqual(await page.locator('[data-category-toggle]:checked').evaluateAll(es=>es.map(e=>e.dataset.categoryToggle).sort()),['body','equipment','expression','pose']);
  // Turning the editing tool off keeps the active crop; X returns to the full image.
  await page.click('#wdCrop');assert.equal(await page.locator('#wdCropBox').isVisible(),true);await page.locator('#wdCropBox .ip-crop-close').click();assert.equal(await page.locator('#wdCropBox').isVisible(),false);
  await page.selectOption('#wdModel','kagami-24k');await page.click('#wdAnalyze');await page.waitForFunction('document.getElementById("wdStatus").textContent==="태그 분석 완료"');server=await state();assert.deepEqual(server.upload_sizes.at(-1),[512,384]);assert.equal(server.submissions.at(-1)['1'].inputs.threshold,.22);assert.equal(await page.locator('#wdFilter').inputValue(),'0.22');assert.equal(await page.locator('#wdCharacterFilter').count(),0);
  await page.screenshot({path:path.join(root,'build/wd-crop-20261207/results.png')});
  await bobbles.click();await page.click('#wdClose');
  await page.mouse.move(0,0);await page.locator('#selectedDeckList [data-tag="hair bobbles"] .selected-tag-main').hover();
  await page.waitForSelector('#selectedTagHoverCard .dictionary-image-card');
  assert.equal(await page.locator('#selectedTagHoverCard .dictionary-card-korean').textContent(),bobbleEntry.korean_name);
  assert.equal(await page.locator('#selectedTagHoverCard .dictionary-card-description').textContent(),bobbleEntry.description);
  assert.deepEqual(errors,[]);
  console.log('PASS minimum .01 and fixed .22 thresholds, no initial inputs, default four categories, actual dictionary translation/description and star, action colors, inpaint-style crop draw/move/resize/delete and actual cropped PNG uploads for both models');
 }finally{if(browser)await browser.close();fixture.kill();assert((await fs.readFile(settings)).equals(before),'Test changed real settings');}
})().catch(e=>{console.error(e);process.exitCode=1;});
