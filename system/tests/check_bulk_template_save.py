"""Dirty snapshots survive navigation; Save writes all contexts without changing selection."""
import os,json,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
f=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1','TAGGER_BULK_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(f.stdout.readline());work=Path(info['root'])/'user_data/templates';other=Path(info['root'])/'user_data/other_templates'
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1500,'height':1000});dialogs=[];errors=[]
  page.on('dialog',lambda d:(dialogs.append(d.message),d.dismiss()))
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  def folder():page.evaluate("async()=>{const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));userSettings.autoSave=false;}")
  def select(name):page.evaluate("async name=>await loadIndex(imageFiles.findIndex(f=>getFileRelativePath(f)===name))",name)
  def edit(value):page.evaluate("v=>{userSettings.customPromptTop=v;renderPrompt();}",value)
  def exit_warns():return page.evaluate("()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented}")
  folder();select('sample.prompt.txt');edit('alpha change')
  assert page.locator('#currentImageName').inner_text().startswith('*') and exit_warns()
  select('second.prompt.txt');edit('beta change');select('sample.prompt.txt')
  assert 'alpha change' in page.evaluate('composePromptWithCustomBoxes()') and 'beta change' not in page.evaluate('composePromptWithCustomBoxes()')
  folder();select('sample.prompt.txt');edit('other folder change')
  assert len(dialogs)==0,dialogs
  assert page.evaluate('__unsaved.count()')==3
  assert page.evaluate('async()=>await saveCurrentTags({silent:false})')
  assert 'alpha change' in (work/'sample.prompt.txt').read_text()
  assert 'beta change' in (work/'second.prompt.txt').read_text()
  assert 'other folder change' in (other/'sample.prompt.txt').read_text()
  assert page.evaluate('__unsaved.count()')==0 and not exit_warns()
  assert not page.locator('#currentImageName').inner_text().startswith('*')
  # A failed item stays dirty; successful items are cleared.
  edit('retry other');folder();select('sample.prompt.txt');edit('alpha again')
  def fail_other(route):
   if route.request.post_data_json.get('directory')==str(other):route.fulfill(status=503,json={'ok':False,'error':'test failure'})
   else:route.continue_()
  page.route('**/api/workdir/save-tag',fail_other)
  assert not page.evaluate('async()=>await saveCurrentTags({silent:false})')
  assert 'alpha again' in (work/'sample.prompt.txt').read_text()
  assert page.evaluate('__unsaved.count()')==1 and exit_warns()
  assert not page.locator('#currentImageName').inner_text().startswith('*')
  page.unroute('**/api/workdir/save-tag');assert page.evaluate('async()=>await saveCurrentTags({silent:false})')
  assert 'retry other' in (other/'sample.prompt.txt').read_text()
  assert not exit_warns()
  # Editing during a held save must retain the newer version and star.
  pending=[];page.route('**/api/workdir/save-tag',lambda r:pending.append(r))
  edit('frozen snapshot');page.evaluate('()=>{window.bulkResult=saveCurrentTags({silent:false});}');page.wait_for_function('__tagSaves.pending>0');page.wait_for_timeout(100)
  edit('new edit during save');held=pending.pop();held.fulfill(response=held.fetch());assert page.evaluate('async()=>await bulkResult')
  assert 'frozen snapshot' in (work/'sample.prompt.txt').read_text() and 'new edit during save' not in (work/'sample.prompt.txt').read_text()
  assert page.locator('#currentImageName').inner_text().startswith('*') and exit_warns()
  page.unroute('**/api/workdir/save-tag');assert page.evaluate('async()=>await saveCurrentTags({silent:false})')
  assert not exit_warns()
  # Long change records start at three lines and can be expanded.
  page.click('#tagLogOpenBtn')
  page.evaluate("()=>{const key=WorkingDirectoryName+'::'+getFileRelativePath(imageFiles[currentIndex]);__taggerLogs.restore({[key]:[{kind:'change',time:Date.now(),endTime:Date.now(),events:Array.from({length:12},(_,i)=>({kind:'add',tag:'history tag '+i}))}]});}")
  expand=page.locator('.tag-log-expand').first;expand.wait_for(state='visible')
  before=page.locator('.tag-log-change-list').first.bounding_box()['height'];expand.click();after=page.locator('.tag-log-change-list').first.bounding_box()['height'];assert after>before*2
  expand.click();assert abs(page.locator('.tag-log-change-list').first.bounding_box()['height']-before)<1
  visible_lines=page.locator('.tag-log-change-list').first.evaluate("e=>{const r=e.getBoundingClientRect();return [...e.children].filter(c=>c.getBoundingClientRect().bottom<=r.bottom+.5).length}")
  assert visible_lines==3
  page.screenshot(path=str(ROOT/'logs/bulk-save-change-log-ui.png'))
  assert not errors,errors
  browser.close()
 print('PASS no navigation prompts, cross-folder bulk save, star/exit warning, partial failure, concurrent edits, 3-line history')
finally:f.terminate();f.wait()
