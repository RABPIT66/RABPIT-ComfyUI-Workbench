const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),cp=require('node:child_process'),readline=require('node:readline');
const root=path.resolve(__dirname,'../..'),python=process.argv[2]||'python',{chromium}=require(process.argv[3]||'playwright');
(async()=>{
 const settings=path.join(root,'user_data/settings.json');
 const fixture=cp.spawn(python,['system/tests/check_kagami.py','--serve'],{cwd:root,windowsHide:true});let browser,stderr='';fixture.stderr.on('data',x=>stderr+=x);
 try{
  const rl=readline.createInterface({input:fixture.stdout}),info=await new Promise((resolve,reject)=>{rl.once('line',x=>resolve(JSON.parse(x)));fixture.once('exit',c=>reject(Error(c+': '+stderr)));});
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const productionRequests=[];page.on('request',r=>{if(['http://127.0.0.1:8000','http://localhost:8000'].includes(new URL(r.url()).origin))productionRequests.push(r.url());});
  const fixtureStatus=await (await fetch(info.url+'/api/bridge/status')).json();assert.notEqual(path.resolve(fixtureStatus.settings_path).toLowerCase(),path.resolve(settings).toLowerCase());
  await page.goto(info.url+'/index.html');await page.waitForFunction('window.__uiReady');
  await page.evaluate(address=>{userSettings.comfyuiAddress=address;userSettings.autoSave=false;currentFilename='mobile-popup.prompt.txt';applyState(stateFromTags(['solo','standing']));},info.comfy);
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  async function fit(selector){await settle();const box=await page.locator(selector).evaluate(e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,w:b.width,h:b.height,client:e.clientWidth,scroll:e.scrollWidth,vw:visualViewport.width,vh:visualViewport.height,vx:visualViewport.offsetLeft,vy:visualViewport.offsetTop}});assert(box.w>100&&box.h>50,selector+JSON.stringify(box));assert(box.x>=box.vx-1&&box.y>=box.vy-1&&box.right<=box.vx+box.vw+1&&box.bottom<=box.vy+box.vh+1,selector+JSON.stringify(box));assert(box.scroll<=box.client+2,selector+' horizontal overflow '+JSON.stringify(box));}
  async function reachable(selector){const e=page.locator(selector);await e.scrollIntoViewIfNeeded();await settle();const report=await e.evaluate(node=>{const b=node.getBoundingClientRect(),v=visualViewport,hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {box:b.toJSON(),view:{x:v.offsetLeft,y:v.offsetTop,w:v.width,h:v.height},hit:hit?.outerHTML.slice(0,250),ok:b.left>=v.offsetLeft-1&&b.right<=v.offsetLeft+v.width+1&&b.top>=v.offsetTop-1&&b.bottom<=v.offsetTop+v.height+1&&(node===hit||node.contains(hit))}});if(!report.ok)await page.screenshot({path:path.join(root,'build/mobile-popups-20261208/failure.png')});assert(report.ok,selector+' clipped or covered '+JSON.stringify(report));}
  await fs.mkdir(path.join(root,'build/mobile-popups-20261208'),{recursive:true});
  for(const size of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:768,height:1024}]){
   console.log("SIZE",JSON.stringify(size));await page.setViewportSize(size);await settle();
   await page.click('#generationPopupOpen');await page.waitForSelector('#generatedImageDialog[open]');await fit('#generatedImageDialog');
   await reachable('#restoreGenerationTags');await reachable('#recentDelete');await reachable('#copyGenerationPrompt');await reachable('#generatedImageDialog [data-viewer-close]');
   if(size.width===390)await page.screenshot({path:path.join(root,'build/mobile-popups-20261208/recent.png')});
   await page.click('#generatedImageDialog [data-viewer-close]');
   await page.click('#cardManagerOpen');await fit('#cardManagerPanel');await reachable('#cmFilter');await reachable('#cmCategory');await reachable('#cmTranslation');await reachable('#cmDetailDescription');await reachable('#cmOriginal');await reachable('#cmSave');await reachable('#cmClose');
   if(size.width===390)await page.screenshot({path:path.join(root,'build/mobile-popups-20261208/card-manager.png')});
   await page.click('#cmClose');
   await page.click('#wdOpen');await fit('#wdDialog');await reachable('#wdImport');await reachable('#wdCrop');await reachable('#wdAnalyze');
   await page.locator('#wdFile').setInputFiles({name:'mobile.png',mimeType:'image/png',buffer:Buffer.from(info.png,'base64')});await page.waitForFunction('!document.getElementById("wdAnalyze").disabled');await page.click('#wdAnalyze');await page.waitForFunction('document.getElementById("wdStatus").textContent==="태그 분석 완료"');
   await reachable('#wdFilter');await reachable('#wdSelectedReplace');await reachable('#wdRollback');await reachable('#wdClose');
   if(size.width===390)await page.screenshot({path:path.join(root,'build/mobile-popups-20261208/wd.png')});await page.click('#wdClose');
   await page.click('#settingsOpenBtn');await fit('#settingsBackdrop');await fit('#settingsBackdrop .settings-modal');await reachable('#settingsScroll label:has([data-setting-key=translateTags])');await reachable('[data-settings-target=settingsManage]');await reachable('#settingsCloseBtn');await page.click('#settingsCloseBtn');
   await page.click('#wildcardOpen');await fit('#wildcardPanel');await reachable('#wildcardPanel .drawer-close');await page.click('#wildcardPanel .drawer-close');
  }
  // An open popup follows rotations and restores its desktop geometry afterwards.
  await page.setViewportSize({width:1600,height:1000});await page.click('#cardManagerOpen');await settle();let x=await page.locator('#cardManagerPanel').evaluate(e=>e.getBoundingClientRect().x);assert(x>40);assert.equal(await page.locator('html').evaluate(e=>e.classList.contains('compact-popup-layout')),false);
  await page.setViewportSize({width:390,height:844});await fit('#cardManagerPanel');await reachable('#cmSave');
  // Simulate the visual viewport shrinking/panning when a software keyboard opens.
  await page.locator('#cmTranslation').focus();await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>400});Object.defineProperty(visualViewport,'offsetTop',{configurable:true,get:()=>180});visualViewport.dispatchEvent(new Event('resize'));});await fit('#cardManagerPanel');await reachable('#cmTranslation');
  await page.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'));});await fit('#cardManagerPanel');
  await page.setViewportSize({width:844,height:390});await fit('#cardManagerPanel');await reachable('#cmClose');
  await page.setViewportSize({width:1600,height:1000});await settle();assert(await page.locator('#cardManagerPanel').evaluate(e=>e.getBoundingClientRect().x>40));assert.equal(await page.locator('#cardManagerPanel').evaluate(e=>e.style.getPropertyPriority('height')),'');await page.click('#cmClose');
  assert.deepEqual(errors,[]);assert.deepEqual(productionRequests,[]);console.log('PASS 320/390px phones, landscape and tablet popup bounds; recent actions, full card editor/save, WD analysis/filter/crop/decision, settings and wildcard access; overlay stacking, rotation, simulated keyboard viewport and desktop restoration');
 }finally{if(browser)await browser.close();fixture.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
