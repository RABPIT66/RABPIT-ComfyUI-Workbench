"""Advanced model contracts, nonstandard IDs, required wiring and ComfyUI API export."""
import os,sys,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
def remap(folder,prefix):
 graph=json.loads((ROOT/'workflow'/folder/'workflow.api.json').read_text(encoding='utf-8'))
 return {prefix+k:{**n,'inputs':{field:([prefix+str(v[0]),v[1]] if isinstance(v,list) and len(v)==2 and str(v[0]) in graph and isinstance(v[1],int) else v) for field,v in n['inputs'].items()}} for k,n in graph.items()}
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate('__quick.openAdvanced()')
  assert page.locator('#wfModelType input:checked').count()==1
  assert page.locator('#wfModelType input:checked').input_value()=='normal'
  assert page.locator('[data-binding-role=refAdapter]').count()==0
  def profile(value):
   page.evaluate("id=>{const s=document.getElementById('wfProfile');s.value=id;s.dispatchEvent(new Event('change'));}",value)
  profile('anima-ref')
  assert page.locator('#wfModelType input:checked').input_value()=='ref'
  assert page.locator('[data-binding-role=refAdapter] select').input_value()=='8'
  assert not page.locator('[data-binding-role=referenceImage]').count()
  assert page.locator('[data-binding-role=refAdapter]').get_attribute('data-required')=='true'
  assert page.locator('[data-binding-role=sampler]').evaluate("e=>e.nextElementSibling.dataset.bindingRole")=='refAdapter'
  # Export is runnable node JSON, not the tool's private profile envelope.
  page.evaluate("()=>{const p=__workflow.current();p.run.refAdapter={...TaggerWorkflowInputs.refSettings(p),strength:0.42};__workflow.save();}")
  with page.expect_download() as pending:page.click('#wfExport')
  destination=pending.value.path()
  exported=json.loads(destination.read_text(encoding='utf-8'))
  assert 'format' not in exported and 'profile' not in exported and exported['8']['class_type']=='SnapRefSimple'
  assert exported['8']['inputs']['strength']==0.42 and exported['9']['class_type']=='KSampler'
  assert page.evaluate("data=>Object.keys(__workflowCodec.convert(data).graph).length",exported)==len(exported)
  # Imported graphs are matched by their actual classes and paths, not #4/#7.
  imported=page.evaluate("async g=>{const p=await __workflow.importJSON(g,'custom-ref-ids.json');return p.id;}",remap('anima-ref','r'))
  assert page.locator('[data-binding-role=refAdapter] select').input_value()=='r8'
  assert not page.locator('[data-binding-role=referenceImage]').count()
  page.locator('[data-binding-role=refAdapter] select').select_option('')
  assert page.locator('[data-binding-role=refAdapter]').evaluate("e=>e.classList.contains('missingQuick')")
  assert 'SnapRef v3' in page.evaluate("()=>{try{__workflow.validateProfile(__workflow.current());return '';}catch(e){return e.message;}}")
  page.evaluate('TaggerStore.flush()');page.reload();page.wait_for_function('window.__uiReady');page.evaluate('__quick.openAdvanced()')
  assert page.evaluate('__workflow.current().id')==imported
  assert page.locator('[data-binding-role=refAdapter] select').input_value()==''
  page.evaluate("()=>{const p=__workflow.current();p.run.refAdapter={...TaggerWorkflowInputs.refSettings(p),strength:0.75};__workflow.render();}")
  page.locator('[data-binding-role=refAdapter] select').select_option('r8')
  assert page.evaluate("()=>{__workflow.validateProfile(__workflow.current());return true;}")
  # A disconnected decoy adapter cannot masquerade as a valid model connection.
  page.evaluate("()=>{const p=__workflow.current();p.graph.decoy=structuredClone(p.graph.r8);__workflow.render();}")
  page.locator('[data-binding-role=refAdapter] select').select_option('decoy')
  assert 'KSampler' in page.evaluate("()=>{try{__workflow.validateProfile(__workflow.current());return '';}catch(e){return e.message;}}")
  page.locator('[data-binding-role=refAdapter] select').select_option('r8')
  page.locator('#wfModelType input[value=normal]').check()
  assert page.locator('#wfModelType input:checked').count()==1
  assert page.locator('[data-binding-role=refAdapter]').count()==0
  page.locator('#wfModelType input[value=ref]').check()
  assert page.locator('[data-binding-role=refAdapter] select').input_value()=='r8'
  page.evaluate("async g=>await __workflow.importJSON(g,'custom-moss-ids.json')",remap('moss-layout','m'))
  assert page.locator('#wfModelType input:checked').input_value()=='moss'
  assert page.locator('[data-binding-role=mossLayout]').count()==0
  assert page.locator('[data-binding-role=positive] th').inner_text().startswith('MOSS 레이아웃')
  assert page.locator('[data-binding-role=positive] select').first.get_attribute('aria-label')=='MOSS 레이아웃 노드'
  assert page.locator('[data-binding-role=boundingBoxes] select').input_value()=='m34'
  assert page.locator('[data-binding-role=positive] select').first.input_value()=='m36'
  page.locator('[data-binding-role=boundingBoxes] select').select_option('')
  assert '바운딩 박스' in page.evaluate("()=>{try{__workflow.validateProfile(__workflow.current());return '';}catch(e){return e.message;}}")
  page.locator('[data-binding-role=boundingBoxes] select').select_option('m34')
  assert page.evaluate("()=>{__workflow.validateProfile(__workflow.current());return true;}")
  page.evaluate('TaggerStore.flush()');page.reload();page.wait_for_function('window.__uiReady');page.evaluate('__quick.openAdvanced()')
  assert page.locator('#wfModelType input:checked').input_value()=='moss'
  assert page.locator('[data-binding-role=boundingBoxes] select').input_value()=='m34'
  p=page.evaluate('__workflow.current()')
  assert 'mossLayout' not in p['bindings']
  assert not any(n['class_type']=='ResolutionSelector' for n in p['graph'].values())
  assert p['bindings']['width'][0]['node']=='m18:6' and p['bindings']['height'][0]['node']=='m18:6'
  exported=page.evaluate("()=>{const p=__workflow.current();Object.assign(p.run,{sizeOverride:true,width:832,height:1216,sizePreset:'832x1216',sizeMultiplier:1});return __workflow.exportGraph();}")
  for node in ['m18:6','m34','m36']:
   assert exported[node]['inputs']['width']==832 and exported[node]['inputs']['height']==1216
  page.locator('[data-binding-role=positive] select').first.select_option('')
  page.evaluate('TaggerStore.flush()');page.reload();page.wait_for_function('window.__uiReady');page.evaluate('__quick.openAdvanced()')
  assert page.locator('[data-binding-role=positive] select').first.input_value()==''
  assert 'MOSS 레이아웃' in page.evaluate("()=>{try{__workflow.validateProfile(__workflow.current());return '';}catch(e){return e.message;}}")
  page.locator('[data-binding-role=positive] select').first.select_option('m36')
  assert not errors,errors
  browser.close()
 print('PASS exclusive model types, Ref/MOSS required paths, arbitrary imported IDs, saved missing bindings, type switching and ComfyUI API export roundtrip')
finally:
 fixture.terminate();fixture.wait()
