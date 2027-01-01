"""MOSS random default, saved profile migration and editable generated overlays."""
import json,os,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE_PATH') or 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];runs=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('dialog',lambda d:d.accept())
  page.on('request',lambda r:runs.append(r.post_data_json['workflow']) if '/api/comfy/run' in r.url and r.method=='POST' and r.post_data_json.get('workflow') else None)
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));const s=document.getElementById('wfProfile');s.value='moss-layout';s.dispatchEvent(new Event('change'));}")
  # Recreate an already-installed fixed builtin, then exercise its one-time migration.
  page.evaluate("async()=>{const p=__workflow.current();p.name='MOSS Layout';p.graph['37']={class_type:'PreviewAny',inputs:{source:['36',0]}};p.graph['18:4'].inputs.text=['37',0];delete p.seedPolicyRevision;delete p.negativePolicyRevision;p.graph['18:5'].inputs.text='old negative';p.seedModes={};Object.assign(p.run,{samplerSeedMode:'fixed',samplerOverride:true,samplerCfg:3.3,samplerSteps:19,samplerSeed:777});__workflow.save();await TaggerStore.flush();}")
  page.reload();page.wait_for_function('window.__uiReady')
  profile=page.evaluate('__workflow.current()');assert profile['run']['samplerSeedMode']=='random'
  assert page.evaluate('__workflow.negativeBase()')=="worst quality, low quality, score_1, score_2, score_3, artist name, watermark, signature, username, lowres, jpeg artifacts, bad anatomy, bad proportions, extra heads, extra arms, extra legs, malformed limbs, disconnected limbs, bad hands, extra fingers, missing fingers, fused fingers, poorly drawn face"
  assert profile['name']=='MOSS Yume 0.1' and '37' not in profile['graph']
  assert profile['run']['samplerCfg']==3.3 and profile['run']['samplerSteps']==19
  assert profile['seedModes']['18:7:seed']=='randomize' and profile['seedPolicyRevision']==1
  page.evaluate("c=>{userSettings.comfyuiAddress=c.comfy;userSettings.comfyLivePreview=false;userSettings.comfyBatchCount=1;userSettings.followGeneration=true;userSettings.comfyAutoOpenOnResult=false;}",info)
  page.click('#comfyRunBtn');page.wait_for_function("generationPreviewItems.filter(r=>r.status==='done'&&r.snapshot?.workflowProfile?.id==='moss-layout').length>=1")
  page.click('#comfyRunBtn');page.wait_for_function("generationPreviewItems.filter(r=>r.status==='done'&&r.snapshot?.workflowProfile?.id==='moss-layout').length>=2")
  assert len(runs)==2 and runs[0]['18:7']['inputs']['seed']!=runs[1]['18:7']['inputs']['seed']
  for graph in runs:
   assert not any(n['class_type']=='ResolutionSelector' for n in graph.values())
   dimensions=[graph['18:6']['inputs'][key] for key in ['width','height']]
   assert all(isinstance(value,int) for value in dimensions)
   for node in ['34','36']:
    assert [graph[node]['inputs'][key] for key in ['width','height']]==dimensions
   assert graph['36']['inputs']['element']==['34',2]
  assert not page.locator('#generationQuickSeed').evaluate("e=>e.classList.contains('is-fixed')")
  image=page.locator('#mossOverlayImage');page.wait_for_function("document.getElementById('mossOverlayImage').naturalWidth>0&&!document.getElementById('mossOverlayImage').hidden")
  assert image.is_visible()
  rows=page.evaluate("generationPreviewItems.filter(r=>r.status==='done'&&r.snapshot?.workflowProfile?.id==='moss-layout').map(r=>({id:r.id,url:r.url}))")
  page.evaluate("id=>{selectedGenerationPreviewId=id;renderGenerationPreview();}",rows[0]['id'])
  assert image.get_attribute('src')==rows[0]['url']
  before=page.evaluate('__specialWorkflow.inspect().data.regions.map(r=>[r.x,r.y,r.width,r.height])')
  page.evaluate("()=>{const x=document.getElementById('mossOverlayOpacity');x.value='25';x.dispatchEvent(new Event('input'));}")
  assert image.evaluate('e=>e.style.opacity')=='0.25'
  assert abs(float(page.locator('#mossGrid').evaluate("e=>e.style.getPropertyValue('--moss-hud-opacity')"))-.825)<.001
  for value,image_alpha,hud_alpha in [('100',1,.3),('0',0,1),('25',.25,.825)]:
   page.evaluate("v=>{const s=document.getElementById('mossOverlayOpacity');s.value=v;s.dispatchEvent(new Event('input'));}",value)
   assert abs(float(image.evaluate('e=>e.style.opacity'))-image_alpha)<.001
   assert abs(float(page.locator('#mossGrid').evaluate("e=>e.style.getPropertyValue('--moss-hud-opacity')"))-hud_alpha)<.001
  page.locator('#mossOverlayToggle').locator('..').click();assert not image.is_visible()
  page.locator('#mossOverlayToggle').locator('..').click();page.wait_for_function("!document.getElementById('mossOverlayImage').hidden")
  assert before==page.evaluate('__specialWorkflow.inspect().data.regions.map(r=>[r.x,r.y,r.width,r.height])')
  # The overlay must not consume pointer events intended for region creation.
  box=page.locator('#mossGrid').bounding_box();page.keyboard.down('Shift');page.mouse.move(box['x']+box['width']*.5,box['y']+box['height']*.5);page.mouse.down();page.mouse.move(box['x']+box['width']*.8,box['y']+box['height']*.8,steps=5);page.mouse.up();page.keyboard.up('Shift')
  assert len(page.evaluate('__specialWorkflow.inspect().data.regions'))==2
  dock=page.locator('.moss-canvas-dock').bounding_box();workspace=page.locator('#mossWorkspace').bounding_box()
  assert abs((dock['x']+dock['width'])-(workspace['x']+workspace['width']-8))<2
  assert abs((dock['y']+dock['height'])-(workspace['y']+workspace['height']-8))<2
  assert not page.locator('.moss-toolbar').is_visible()
  header=page.locator('.moss-main-canvas').bounding_box();assert .10<header['height']/workspace['height']<.18
  assert .7<header['width']/workspace['width']<.85
  assert page.locator('#mossSceneButton').inner_text()=='수정'
  assert not page.locator('#mossMainCanvasPrompt').is_editable()
  assert abs(header['y']-workspace['y'])<1
  assert abs(header['x']+header['width']/2-workspace['x']-workspace['width']/2)<1
  assert page.locator('#mossSceneButton').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(35, 108, 165)'
  assert page.evaluate('__workflow.current().name')=='MOSS Yume 0.1'
  assert page.locator('#mossMainCanvasPrompt').evaluate('e=>getComputedStyle(e).fontSize')=='10.4px'
  assert 'MOSS Layout' not in page.locator('#mossWorkspace').inner_text()
  assert not page.locator('#mossOverlayCaption').is_visible()
  page.click('#mossSceneButton');page.fill('#mossMainEnglish','A peaceful garden scene.');page.click('#mossMainApply')
  assert page.evaluate('__specialWorkflow.inspect().data.scenePrompt')=='A peaceful garden scene.'
  selected_box=page.locator('.moss-box.selected');deleted_id=selected_box.get_attribute('data-region-id')
  selected_box.locator('.moss-region-text').click();page.fill('#mossTextValue','HELLO!');page.locator('#mossTextDialog [type=submit]').click()
  assert page.locator('.moss-box.selected .moss-region-delete').evaluate('e=>getComputedStyle(e).color')=='rgb(255, 102, 102)'
  assert page.locator('#selectedDeckList .moss-inline-text .selected-tag-main').evaluate('e=>getComputedStyle(e).color')=='rgb(255, 171, 72)'
  assert page.locator('.moss-box.selected .moss-box-text').inner_text()=='text: HELLO!'
  assert page.locator('.moss-box.selected .moss-box-text').evaluate('e=>getComputedStyle(e).color')=='rgb(255, 171, 72)'
  assert page.locator('.moss-box.selected .moss-box-caption').evaluate('e=>getComputedStyle(e).fontSize')=='13.2px'
  page.screenshot(path=str(ROOT/'logs/moss-generated-overlay-ui.png'))
  assert page.locator('.moss-box.selected .moss-region-delete').bounding_box()['width']==14
  deleted=page.evaluate('__specialWorkflow.inspect().data.regions')
  page.click('.moss-box.selected .moss-region-delete')
  assert len(page.evaluate('__specialWorkflow.inspect().data.regions'))==1
  assert deleted_id not in page.evaluate('__specialWorkflow.inspect().data.regions.map(r=>r.id)')
  page.keyboard.press('Control+z')
  restored=page.evaluate('__specialWorkflow.inspect().data.regions')
  assert [{k:r.get(k) for k in ['id','x','y','width','height','tags','text','character']} for r in restored]==[{k:r.get(k) for k in ['id','x','y','width','height','tags','text','character']} for r in deleted]
  page.keyboard.press('Control+Shift+z')
  assert len(page.evaluate('__specialWorkflow.inspect().data.regions'))==1
  page.click('.moss-box .moss-region-delete')
  assert len(page.evaluate('__specialWorkflow.inspect().data.regions'))==1

  page.evaluate("id=>{generationPreviewItems.find(r=>r.id===id).trashRegistry=true;renderGenerationPreview();}",rows[0]['id'])
  assert image.get_attribute('src')!=rows[0]['url']
  # Explicit Fixed is still supported after the migration and remains red.
  page.evaluate("()=>{const s=document.getElementById('wfSeedMode');s.value='fixed';s.dispatchEvent(new Event('change'));}")
  assert page.locator('#generationQuickSeed').evaluate("e=>e.classList.contains('is-fixed')")
  page.evaluate('async()=>{await TaggerStore.flush();}');page.reload();page.wait_for_function('window.__uiReady')
  assert page.evaluate('__workflow.current().run.samplerSeedMode')=='fixed'
  assert not errors,errors
  browser.close()
 print('PASS MOSS random default/migration, distinct submission seeds, red only for explicit Fixed; selected overlay, opacity/toggle, editing and trash exclusion')
finally:fixture.terminate();fixture.wait()
