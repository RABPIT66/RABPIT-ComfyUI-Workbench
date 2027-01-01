"""Reference selection is shared across templates; recent images are bounded and durable."""
import os,sys,json,struct,zlib,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
def png(i):
 def chunk(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',32,24,8,6,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([i*17%256,80,180,255])*32)*24))+chunk(b'IEND',b'')
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 config=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(config['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{userSettings.autoSave=false;const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  def profile(value):
   page.evaluate("id=>{const s=document.getElementById('wfProfile');s.value=id;s.dispatchEvent(new Event('change'));}",value)
  profile('anima-ref')
  assert page.locator('#referenceButton').evaluate("e=>getComputedStyle(e,'::after').color")=='rgb(255, 125, 141)'
  page.click('#referenceButton')
  for i in range(52):
   page.locator('#referenceFile').set_input_files({'name':f'ref-{i}.png','mimeType':'image/png','buffer':png(i)})
   page.wait_for_function("name=>__specialWorkflow.inspect().data.reference?.name===name",arg=f'ref-{i}.png')
  assert page.locator('.reference-recent-item').count()==50
  assert page.locator('.reference-recent-item span').all_text_contents()==[f'ref-{i}.png' for i in range(51,1,-1)]
  assert page.locator('#referenceButton').evaluate("e=>getComputedStyle(e,'::after').color")=='rgb(140, 230, 188)'
  page.locator('.reference-recent-item').nth(3).click()
  page.wait_for_function("__specialWorkflow.inspect().data.reference?.name==='ref-48.png'")
  token=page.evaluate('__specialWorkflow.inspect().data.reference.token')
  assert page.locator('.reference-recent-item').count()==50
  assert page.locator('.reference-recent-item span').first.inner_text()=='ref-48.png'
  # An earlier, slow upload cannot overwrite a newer history selection.
  held=[]
  page.route('**/api/reference/upload',lambda route:held.append(route))
  page.locator('#referenceFile').set_input_files({'name':'late.png','mimeType':'image/png','buffer':png(14)})
  page.wait_for_timeout(100)
  assert len(held)==1
  page.locator('.reference-recent-item').nth(1).click()
  page.wait_for_function("__specialWorkflow.inspect().data.reference?.name==='ref-51.png'")
  chosen=page.evaluate('__specialWorkflow.inspect().data.reference.token')
  response=held[0].fetch();held[0].fulfill(response=response);page.unroute('**/api/reference/upload');page.wait_for_timeout(120)
  assert page.evaluate('__specialWorkflow.inspect().data.reference.token')==chosen
  page.click('#referenceClose')
  before=page.evaluate('currentIndex')
  page.evaluate("async i=>await loadIndex(i)",1 if before!=1 else 0)
  assert page.evaluate('__specialWorkflow.inspect().data.reference.token')==chosen
  profile('moss-layout');profile('anima-ref')
  assert page.evaluate('__specialWorkflow.inspect().data.reference.token')==chosen
  page.evaluate('TaggerStore.flush()')
  page.reload();page.wait_for_function('window.__uiReady');profile('anima-ref')
  assert page.evaluate('__specialWorkflow.inspect().data.reference.token')==chosen
  page.click('#referenceButton')
  assert page.locator('.reference-recent-item').count()==50
  rail=page.locator('.reference-recent').first.bounding_box();preview=page.locator('#referenceDrop').bounding_box()
  assert rail['x']+rail['width']<=preview['x']
  for width in [1600,900,650]:
   page.set_viewport_size({'width':width,'height':900});page.wait_for_timeout(80)
   assert page.locator('.reference-body').first.evaluate('e=>e.scrollWidth<=e.clientWidth')
   assert page.locator('#referenceBrowse').is_visible() and page.locator('#referenceClear').is_visible()
  page.set_viewport_size({'width':1600,'height':1000})

  page.click('#referenceClear');assert page.evaluate('__specialWorkflow.inspect().data.reference') is None
  assert page.locator('.reference-recent-item').count()==50
  assert page.locator('#referenceButton').evaluate("e=>getComputedStyle(e,'::after').color")=='rgb(255, 125, 141)'
  page.click('#referenceClose')
  page.evaluate("async i=>await loadIndex(i)",before)
  assert page.evaluate('__specialWorkflow.inspect().data.reference') is None
  page.evaluate('TaggerStore.flush()');page.reload();page.wait_for_function('window.__uiReady');profile('anima-ref')
  assert page.evaluate('__specialWorkflow.inspect().data.reference') is None
  page.click('#referenceButton');assert page.locator('.reference-recent-item').count()==50
  page.locator('.reference-recent-item').first.click();page.wait_for_function('__specialWorkflow.inspect().data.reference?.token')
  assert page.locator('.reference-recent-item').count()==50
  page.locator('.reference-recent-entry').nth(1).locator('.reference-recent-remove').click()
  assert page.locator('.reference-recent-item').count()==49
  assert page.evaluate('__specialWorkflow.inspect().data.reference') is not None
  page.locator('.reference-recent-entry').first.locator('.reference-recent-remove').click()
  assert page.locator('.reference-recent-item').count()==48
  assert page.evaluate('__specialWorkflow.inspect().data.reference') is None
  page.evaluate('TaggerStore.flush()');page.reload();page.wait_for_function('window.__uiReady');profile('anima-ref');page.click('#referenceButton')
  assert page.locator('.reference-recent-item').count()==48
  assert not errors,errors
  browser.close()
 print('PASS shared reference across templates/workflows/reload, fifty unique recent images, reuse, clear persistence, late upload isolation, red/green indicators and responsive layout')
finally:
 fixture.terminate();fixture.wait()
