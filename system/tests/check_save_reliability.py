"""Save reliability: numbered sidecars, duplicate names, retries and JSON failures."""
import json,os,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
f=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(f.stdout.readline());work=Path(info['root'])/'user_data/templates'
 (work/'source_tag.txt').write_text('old marker')
 (work/'source_tag_001.txt').write_text('latest marker')
 os.utime(work/'source_tag.txt',(1000,1000));os.utime(work/'source_tag_001.txt',(2000,2000))
 for folder,text in [('a','red coat'),('b','blue hat')]:
  (work/folder).mkdir();(work/folder/'same.prompt.txt').write_text(text)
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1500,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(e.stack));page.on('dialog',lambda d:d.accept())
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  def folder():page.evaluate("async()=>{const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  def select(name):page.evaluate("async name=>{await loadIndex(imageFiles.findIndex(f=>getFileRelativePath(f)===name));}",name)
  folder();select('source.png')
  assert 'latest marker' in page.evaluate('composePromptWithCustomBoxes()')
  assert 'old marker' not in page.evaluate('composePromptWithCustomBoxes()')
  page.evaluate("()=>{userSettings.overwriteExisting=false;userSettings.customPromptTop='newest save';renderPrompt();}")
  assert page.evaluate('async()=>await saveCurrentTags({silent:false})')
  assert 'newest save' in (work/'source_tag_002.txt').read_text()
  folder();select('source.png');assert 'newest save' in page.evaluate('composePromptWithCustomBoxes()')
  select('a/same.prompt.txt');assert 'red coat' in page.evaluate('composePromptWithCustomBoxes()')
  select('b/same.prompt.txt');assert 'blue hat' in page.evaluate('composePromptWithCustomBoxes()') and 'red coat' not in page.evaluate('composePromptWithCustomBoxes()')
  select('a/same.prompt.txt');assert 'red coat' in page.evaluate('composePromptWithCustomBoxes()') and 'blue hat' not in page.evaluate('composePromptWithCustomBoxes()')
  # Automatic saving retries on the next edit after a transient failure.
  page.route('**/api/workdir/save-tag',lambda r:r.fulfill(status=503,json={'ok':False,'error':'test outage'}))
  assert not page.evaluate("async()=>{userSettings.autoSave=true;userSettings.overwriteExisting=true;userSettings.customPromptTop='failed auto';renderPrompt();return await saveCurrentTags({silent:true});}")
  assert page.evaluate('__tagSaves.autoSavePaused')
  page.unroute('**/api/workdir/save-tag')
  page.evaluate("()=>{userSettings.customPromptTop='recovered auto';renderPrompt();scheduleAutoSaveCurrent();}")
  page.wait_for_function("__tagSaves.pending===0&&!document.getElementById('currentImageName').textContent.startsWith('*')",timeout=10000)
  assert 'recovered auto' in (work/'a/same.prompt.txt').read_text()
  page.evaluate('async()=>{userSettings.autoSave=false;await TaggerStore.flush();}')
  # MOSS JSON failure must return false and remain retryable.
  page.evaluate("()=>{const s=document.getElementById('wfProfile');s.value='moss-layout';s.dispatchEvent(new Event('change'));}")
  page.evaluate('async()=>await TaggerStore.flush()')
  page.route('**/api/user-store',lambda r:r.fulfill(status=503,json={'ok':False,'error':'test JSON outage'}) if r.request.method=='POST' else r.continue_())
  page.click('#mossSceneButton');page.fill('#mossMainEnglish','Persist this main prompt.');page.click('#mossMainApply')
  assert not page.evaluate('async()=>await saveCurrentTags({silent:false})')
  page.unroute('**/api/user-store')
  page.wait_for_function('!TaggerStore.error',timeout=10000)
  assert page.evaluate('async()=>await saveCurrentTags({silent:false})')
  saved=json.loads((Path(info['root'])/'user_data/workflow_inputs.json').read_text())
  assert any(x.get('scenePrompt')=='Persist this main prompt.' for x in saved.values())
  # Inpaint waits for the same durable write and reports failures accurately.
  page.evaluate('__inpaint.switchMode(true)')
  page.evaluate('async()=>await TaggerStore.flush()')
  page.route('**/api/user-store',lambda r:r.fulfill(status=503,json={'ok':False,'error':'test inpaint outage'}) if r.request.method=='POST' else r.continue_())
  assert not page.evaluate("async()=>{userSettings.customPromptTop='inpaint persistence';renderPrompt();return await saveCurrentTags({silent:false});}")
  page.unroute('**/api/user-store');assert page.evaluate('async()=>await saveCurrentTags({silent:false})')
  assert 'inpaint persistence' in (Path(info['root'])/'user_data/inpaint.json').read_text()
  assert not errors,errors
  browser.close()
 print('PASS numbered sidecar reload, duplicate filename isolation, auto-save recovery, MOSS/inpaint durable failure and retry')
finally:f.terminate();f.wait()
