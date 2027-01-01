const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),cp=require('node:child_process'),readline=require('node:readline');
const root=path.resolve(__dirname,'../..'),python=process.argv[2]||'python',{chromium}=require(process.argv[3]||'playwright');
(async()=>{
 const settingsPath=path.join(root,'user_data/settings.json'),before=await fs.readFile(settingsPath);
 const fixture=cp.spawn(python,['system/tests/check_kagami.py','--serve'],{cwd:root,windowsHide:true});let browser,stderr='';fixture.stderr.on('data',x=>stderr+=x);
 try{
  const rl=readline.createInterface({input:fixture.stdout});const info=await new Promise((resolve,reject)=>{rl.once('line',x=>resolve(JSON.parse(x)));fixture.once('exit',code=>reject(Error(code+': '+stderr)));});
  const taxonomy=JSON.parse(await fs.readFile(path.join(root,'assets/json/wd_tag_taxonomy.json'),'utf8'));
  const review=Object.keys(taxonomy.tags).find(tag=>taxonomy.tags[tag]===-1),unknown='workbench_category_unknown_z123';
  const tags=['solo','standing','smile','long_hair','blue_eyes','hoodie','hat','sword','hatsune_miku','simple_background','monochrome',unknown,review];
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const errors=[];const page=await browser.newPage({viewport:{width:1600,height:1000}});page.on('pageerror',e=>errors.push(e.message));
  const setup=async page=>{
   await page.goto(info.url+'/index.html');await page.waitForFunction('window.__uiReady');
   await page.evaluate(address=>{userSettings.comfyuiAddress=address;userSettings.autoSave=false;userSettings.wdSettings={model:'wd-eva02-large-tagger-v3',threshold:.35};applyState(stateFromTags(['solo']));},info.comfy);
   await page.evaluate(tags=>fetch('/__wd_test__/tags?'+new URLSearchParams({value:JSON.stringify(tags)})),tags);
   await page.click('#wdOpen');await page.locator('#wdFile').setInputFiles({name:'categories.png',mimeType:'image/png',buffer:Buffer.from(info.png,'base64')});
   await page.waitForFunction('!document.getElementById("wdAnalyze").disabled');await page.click('#wdAnalyze');await page.waitForFunction('document.getElementById("wdStatus").textContent==="태그 분석 완료"');
  };
  const current=()=>page.evaluate(()=>parseTagText(__inpaint.generationTagText()).map(raw=>normalizeTag(__tagWeights.decode(raw).tag).replace(/_/g,' ')));
  await setup(page);await page.waitForSelector('.wd-category-row[data-category=character]');
  assert.equal(await page.locator('#wdCategoriesPanel').isVisible(),true);assert.equal(await page.locator('#wdComparisonPanel').isVisible(),false);
  assert.equal(await page.locator('[data-tag-choice]').count(),0);
  assert.equal(await page.locator('.wd-tag-entry').count(),tags.length);
  assert.equal(await page.locator('.wd-tag-entry[data-tag-key="standing"][data-source=project]').count(),1);
  assert.equal(await page.locator('.wd-tag-entry[data-tag-key="hoodie"][data-source=mexes]').count(),1);
  assert.equal(await page.locator('[data-category=character] .wd-tag-entry').count(),1);
  assert.equal(await page.locator('[data-source=review]').count(),1);
  assert((await page.locator('[data-category=unknown]').innerText()).includes(unknown));
  assert.equal(await page.locator('#wdFilter').isDisabled(),true); // Legacy nodes never invent detector scores.
  await page.locator('#wdSelectAll').check();await page.locator('#wdSelectAll').uncheck();assert.equal(await page.locator('#wdSelectedReplace').isDisabled(),true);
  await page.locator('[data-category-toggle=clothing]').check();
  assert.equal(await page.locator('[data-category-apply],#wdSelectedAdd').count(),0);await page.click('#wdSelectedReplace');
  let applied=await current();assert(applied.includes('hoodie'));assert(applied.includes('hat'));assert(!applied.includes('solo'));assert(!applied.includes('sword'));
  await page.locator('[data-category-toggle=appearance]').check();await page.click('#wdSelectedReplace');
  applied=await current();assert(applied.includes('long hair'));assert(applied.includes('blue eyes'));assert(!applied.includes('hatsune miku'));assert(!applied.includes(unknown.replace(/_/g,' ')));
  const checked=await page.locator('[data-category-toggle]:checked').count();await page.click('[data-wd-view=compare]');assert.equal(await page.locator('#wdApply').isVisible(),true);assert((await page.locator('#wdDiff').innerText()).includes('standing'));
  await page.click('[data-wd-view=categories]');assert.equal(await page.locator('[data-category-toggle]:checked').count(),checked);
  await page.locator('#wdSelectAll').check();await page.locator('#wdSelectAll').uncheck();
  await page.locator('[data-category-toggle=unknown]').check();await page.click('#wdSelectedReplace');
  applied=await current();assert(applied.includes(unknown.replace(/_/g,' ')));assert(!applied.includes('hoodie'));assert(!applied.includes('solo'));
  await fs.mkdir(path.join(root,'build/wd-category-tables-20261207'),{recursive:true});await page.screenshot({path:path.join(root,'build/wd-category-tables-20261207/categories-desktop.png')});
  await page.setViewportSize({width:900,height:1000});assert(await page.locator('#wdDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+2));await page.screenshot({path:path.join(root,'build/wd-category-tables-20261207/categories-narrow.png')});
  // Missing taxonomy must keep external/unknown tags visible and applicable; retry preserves deselection.
  const offline=await browser.newPage({viewport:{width:1600,height:1000}});offline.on('pageerror',e=>errors.push(e.message));await offline.route('**/assets/json/wd_tag_taxonomy.json',route=>route.abort());
  await setup(offline);await offline.waitForFunction('!document.getElementById("wdTaxonomyRetry").hidden');
  assert.equal(await offline.locator('.wd-tag-entry').count(),tags.length);
  assert.equal(await offline.locator('.wd-tag-entry[data-tag-key="standing"][data-source=project]').count(),1);
  await offline.locator('[data-category-toggle=pose]').uncheck();
  await offline.unroute('**/assets/json/wd_tag_taxonomy.json');await offline.click('#wdTaxonomyRetry');await offline.waitForSelector('.wd-category-row[data-category=character]');
  assert.equal(await offline.locator('[data-category-toggle=pose]').isChecked(),false);
  assert.equal(await offline.locator('.wd-tag-entry').count(),tags.length);
  assert.deepEqual(errors,[]);
  console.log('PASS project/Mexes/review/unknown categories, category-only decision, legacy score fallback, comparison preservation, responsive layout and offline retry');
 }finally{if(browser)await browser.close();fixture.kill();assert((await fs.readFile(settingsPath)).equals(before),'Category tests changed real user settings');}
})().catch(error=>{console.error(error);process.exitCode=1;});
