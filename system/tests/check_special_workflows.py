"""Regression: nonblocking saves, shared MOSS region tabs, Ref example cleanup."""
import json,os,subprocess,sys,struct,zlib
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
def png():
 def c(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',1,1,8,6,0,0,0))+c(b'IDAT',zlib.compress(b'\0\xff\0\0\xff'))+c(b'IEND',b'')
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE_PATH') or 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];alerts=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  def dialog(d):alerts.append(d.message);d.accept()
  page.on('dialog',dialog)
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady',timeout=20000)
  page.evaluate("async()=>{userSettings.autoSave=false;const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  def choose(name):
   page.evaluate("id=>{const s=document.getElementById('wfProfile');s.value=id;s.dispatchEvent(new Event('change'));}",name);page.wait_for_timeout(80)
  assert page.evaluate('userSettings.autoSave')==False
  # A hanging save must never lock navigation. Late results belong to their source.
  pending=[]
  page.route('**/api/workdir/save-tag',lambda route:pending.append(route))
  source=page.evaluate('({index:currentIndex,name:currentFilename})')
  page.evaluate("()=>{userSettings.customPromptTop='unique-save-source';renderPrompt();void saveCurrentTags({silent:true});}")
  page.wait_for_function('__tagSaves.pending===1');page.wait_for_timeout(100)
  target=1 if source['index']!=1 else 0
  page.evaluate('async i=>{await loadIndex(i)}',target)
  assert page.evaluate('currentIndex')==target
  target_name=page.evaluate('currentFilename');target_tags=page.evaluate('composePromptWithCustomBoxes()')
  held=pending.pop();response=held.fetch();pending_request=response.json();held.fulfill(response=response);page.wait_for_function('__tagSaves.pending===0');assert pending_request['path'].endswith(source['name']) or source['name'].endswith('.png')

  assert page.evaluate('currentFilename')==target_name and page.evaluate('composePromptWithCustomBoxes()')==target_tags
  # A failed/expired request releases its task; subsequent navigation and save work.
  page.evaluate("()=>{const real=AbortSignal.timeout.bind(AbortSignal);window._realSaveTimeout=real;AbortSignal.timeout=ms=>real(ms===15000?150:ms);userSettings.customPromptTop='timeout-edit';renderPrompt();void saveCurrentTags({silent:true});}")
  page.wait_for_function('__tagSaves.pending===0',timeout=5000)
  assert page.evaluate('__tagSaves.autoSavePaused')==True
  page.evaluate('AbortSignal.timeout=window._realSaveTimeout')
  for held in pending:
   try:held.abort()
   except Exception:pass
  page.unroute('**/api/workdir/save-tag')
  page.evaluate('async()=>{await saveCurrentTags({silent:true});}')
  assert page.evaluate('saveInProgress')==False
  assert not any('저장 중입니다' in x for x in alerts),alerts
  # Ref package and imported copies must not contain the example style LoRA.
  choose('anima-ref')
  assert page.evaluate("Object.values(__workflow.current().graph).every(n=>!/sseopik_style/i.test(n.inputs.lora_name||''))")
  page.click('#referenceButton');page.locator('#referenceFile').set_input_files({'name':'ref.png','mimeType':'image/png','buffer':png()});page.wait_for_function('__specialWorkflow.inspect().data.reference?.token');page.click('#referenceClose')
  choose('moss-layout')
  page.click('#comfySettingsOpenBtn');assert page.locator('#quickWorkflowSelect').is_visible();assert page.locator('#quickWorkflowSelect').input_value()=='moss-layout';page.select_option('#quickWorkflowSelect','anima-ref');assert page.evaluate('__workflow.current().id')=='anima-ref';page.select_option('#quickWorkflowSelect','moss-layout');page.evaluate('setComfySettingsOpen(false)')
  assert page.locator('#mossRegionTabs button').all_text_contents()==['1']
  initial=page.evaluate('__specialWorkflow.inspect()');assert initial['selected']==initial['data']['regions'][0]['id']
  assert 'timeout-edit' in initial['data']['regions'][0]['tags']
  assert initial['data'].get('scenePrompt','')==''
  # main always opens a prose dialog without selecting a main tag-list context.
  first_id=initial['selected'];page.click('#mossSceneButton');assert page.locator('#mossMainDialog').is_visible()
  assert page.evaluate('__specialWorkflow.inspect().selected')==first_id
  page.fill('#mossMainSource','파란 하늘 아래 고양이가 앉아 있다.')
  translated='A cat sits under a blue sky.'
  page.route('**/api/translate',lambda route:route.fulfill(json={'ok':True,'text':translated,'provider':'test'}))
  page.click('#mossMainTranslate');page.wait_for_function("document.getElementById('mossMainEnglish').value==='A cat sits under a blue sky.'")
  page.click('#mossMainApply');assert not page.locator('#mossMainDialog').is_visible()
  assert page.evaluate('getWorkflowPromptText()').startswith(translated)
  assert page.evaluate('getWorkflowPromptText()').split('[MOSS 영역]')[0].find('timeout-edit')==-1
  # Region 1 cannot disappear; additional regions still use the existing tag editor.
  assert page.locator('#mossDeleteRegion').is_disabled()
  box=page.locator('#mossGrid').bounding_box();page.keyboard.down('Shift');page.mouse.move(box['x']+box['width']*.55,box['y']+box['height']*.55);page.mouse.down();page.mouse.move(box['x']+box['width']*.9,box['y']+box['height']*.9,steps=5);page.mouse.up();page.keyboard.up('Shift')
  assert page.locator('#mossRegionTabs button').all_text_contents()==['1','2']
  page.evaluate("activateTagEverywhere('blue hat')");page.click('.moss-box.selected .moss-region-human')
  assert 'timeout-edit' not in page.evaluate('composePromptWithCustomBoxes()')
  page.locator('#mossRegionTabs button').nth(0).click();page.evaluate("activateTagEverywhere('red coat');__tagWeights.set('red coat',1.7);renderPrompt()")
  page.click('.moss-box.selected .moss-region-text');page.fill('#mossTextValue','Hello, world: 안녕!');page.locator('#mossTextDialog [type=submit]').click()
  graph=page.evaluate("()=>{const p=__workflow.capture();return __workflow.build(p,getWorkflowPromptText(),'negative');}")
  assert graph['36']['inputs']['prompt']==translated
  boxes=graph['34']['inputs']['editor_state']['__value__'];assert len(boxes)==2
  assert 'timeout-edit' in boxes[0]['metadata']['desc'] and boxes[0]['metadata']['text']=='Hello, world: 안녕!'
  assert boxes[1]['metadata']['desc']=='blue hat' and graph['36']['inputs']['character_boxes']=='2'
  # The new main narrative and per-region tags are saved independently of source TXT.
  file_before=(Path(info['root'])/'user_data/templates'/target_name).read_text()
  page.evaluate('async()=>{await saveCurrentTags({silent:false});await TaggerStore.flush();}')
  source_after=(Path(info['root'])/'user_data/templates'/target_name).read_text()
  assert 'Hello, world' not in source_after and 'red coat' not in source_after and 'blue hat' not in source_after
  page.reload();page.wait_for_function('window.__uiReady');choose('moss-layout')
  restored=page.evaluate('__specialWorkflow.inspect()');assert restored['selected']==restored['data']['regions'][0]['id'];assert restored['data']['scenePrompt']==translated
  page.click('#mossSceneButton');assert page.locator('#mossMainEnglish').input_value()==translated
  assert page.locator('#mossMainDialog h3').inner_text()=='메인 프롬프트'
  assert page.locator('#mossMainWeb').count()==0 and page.locator('#mossMainCancel').count()==0
  assert 'Google로 전송' not in page.locator('#mossMainDialog').inner_text()
  assert page.locator('#mossMainTranslate').bounding_box()['x']>page.locator('label[for=mossMainEnglish]').bounding_box()['x']
  page.screenshot(path=str(ROOT/'logs/moss-main-dialog-ui.png'));page.click('#mossMainClose')
  assert page.locator('#mossCharacterToggleWrap').count()==0
  assert page.locator('.moss-box').nth(1).locator('.moss-region-human').get_attribute('aria-pressed')=='true'
  assert abs(page.locator('#mossRegionTabs button').first.bounding_box()['height']-page.locator('#selectedTagSort').bounding_box()['height'])<1
  before_reset=page.evaluate('__specialWorkflow.inspect().data.regions')
  page.remove_listener('dialog',dialog)
  def cancel_reset(d):alerts.append(d.message);d.dismiss()
  page.on('dialog',cancel_reset);page.click('#selectedTagReset')
  assert page.evaluate('__specialWorkflow.inspect().data.regions')==before_reset
  page.remove_listener('dialog',cancel_reset);page.on('dialog',dialog);page.click('#selectedTagReset')
  assert alerts[-1]=='모든 태그를 제거합니다.\n정말 진행하시겠습니까?'
  cleared=page.evaluate('__specialWorkflow.inspect().data')
  assert not cleared['regions'][0]['tags'] and not cleared['regions'][0]['text']
  assert cleared['regions'][1]['tags']=='blue hat' and cleared['scenePrompt']==translated
  assert not page.evaluate('composePromptWithCustomBoxes()').strip()
  page.screenshot(path=str(ROOT/'logs/moss-canvas-human-reset-ui.png'))
  choose('example-anima-int8-turbo');page.evaluate("activateTagEverywhere('green coat')");page.click('#selectedTagReset')
  assert not page.evaluate('composePromptWithCustomBoxes()').strip()
  assert page.evaluate("document.getElementById('ipSendPreview').parentElement.id")=='exampleStage'
  assert not errors,errors
  browser.close()
 print('PASS save navigation/pause, Ref cleanup, persistent region 1/source transfer, prose main popup/translation, text/character graph and reload')
finally:fixture.terminate();fixture.wait()
