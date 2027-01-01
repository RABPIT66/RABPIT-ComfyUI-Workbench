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
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:(errors.append(str(e)),print(e,flush=True)))
  page.set_default_timeout(9000);page.goto(config['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{userSettings.autoSave=false;const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  def profile(value):
   page.evaluate("id=>{const s=document.getElementById('wfProfile');s.value=id;s.dispatchEvent(new Event('change'));}",value)
  profile('anima-ref')
  assert page.locator('#referenceButton').evaluate("e=>getComputedStyle(e,'::after').color")=='rgb(255, 125, 141)'
  page.evaluate('''()=>{const p=__workflow.current();p.builtinGraphRevision=2;p.graph={'4':{class_type:'OldRef',inputs:{}}};p.run.refAdapter={obsolete:true};__workflow.save();TaggerStore.flush();}''')
  page.reload();page.wait_for_function('window.__uiReady');profile('anima-ref')
  assert page.evaluate("__workflow.current().graph[8]?.class_type==='SnapRefSimple' && !__workflow.current().run.refAdapter?.obsolete")
  page.click('#referenceButton')
  if os.environ.get('SNAP_SCREEN'):
   page.locator('#referenceDialog').screenshot(path=os.environ['SNAP_SCREEN'])
  page.set_default_timeout(6000)
  for i,suffix in enumerate(['','2']):
   page.locator('#referenceFile'+suffix).set_input_files({'name':f'ref-{i}.png','mimeType':'image/png','buffer':png(i)})
   page.wait_for_function('__specialWorkflow.inspect().data.reference'+suffix+'?.token',timeout=5000)
  for mode in ['Character & Style','Style','Character','Mix']:
   page.select_option('#snapModes',mode)
   assert page.locator('#snapModes').input_value()==mode
  page.locator('#snapFidelity').press('ArrowLeft')
  assert page.locator('#snapValue').inner_text()=='0.95'
  page.click('#snapTwo')
  page.locator('.snap-slot').last.locator('input[type=range]').evaluate("e=>{e.value=0.65;e.dispatchEvent(new Event('change'))}")
  for panel in page.locator('.snap-slot').all():
   assert panel.locator('.reference-recent-item').count()==1
   assert panel.locator('select').is_visible()
  assert not page.locator('#referenceDetect,#refCaption').count()
  result=page.evaluate('''()=>{
    const p=structuredClone(__workflow.current());p.specialInput=__specialWorkflow.capture(p);
    const g=TaggerWorkflowInputs.apply(p,structuredClone(p.graph));
    return [g[8].inputs,__specialWorkflow.payload(p).reference_assets];
  }''')
  inputs,assets=result
  assert inputs['mode']=='Mix' and inputs['two_characters'] and inputs['strength_2']==0.65
  assert assets['token']!=assets['token_2'] and assets['token_2'] in inputs['reference_2']
  page.evaluate('TaggerStore.flush()');page.reload();page.wait_for_function('window.__uiReady');profile('anima-ref')
  page.click('#referenceButton')
  assert page.evaluate('__specialWorkflow.inspect().data.reference2.token')==assets['token_2']
  assert page.locator('#snapTwo').get_attribute('aria-checked')=='true'
  assert page.locator('#snapFidelity').input_value()=='0.95'
  assert page.locator('#snapModes').input_value()=='Mix'
  assert not errors,errors
  print('PASS SnapRef v3')
finally:
 fixture.terminate();fixture.wait()
