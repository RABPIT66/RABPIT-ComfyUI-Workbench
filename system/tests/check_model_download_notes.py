"""Workflow-specific model guides, safe imported Markdown notes and model path fallback."""
import os,sys,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1500,'height':1000});errors=[];runs=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:runs.append(r.url) if '/api/comfy/run' in r.url else None)
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate('__quick.openAdvanced()')
  assert page.evaluate("document.getElementById('wfExport').previousElementSibling.id")=='wfModelDownloads'
  b=page.locator('#wfModelDownloads').bounding_box();e=page.locator('#wfExport').bounding_box()
  assert 0<=e['x']-b['x']-b['width']<=20 and abs(e['y']-b['y'])<2,(b,e)
  def profile(value):
   page.evaluate("id=>{const s=document.getElementById('wfProfile');s.value=id;s.dispatchEvent(new Event('change'));}",value)
  for value,model,extra in [('example-anima-int8-turbo','WAI-ANIMAInt8Mxfp8.safetensors','anima-turbo-lora-v0.2.safetensors'),('anima-ref','snapref_v3_fp8.safetensors','SnapRefSimple'),('moss-layout','MossYume_v01.safetensors','qwen3.5_9b_w4a8_gptq.safetensors')]:
   profile(value);page.click('#wfModelDownloads')
   assert page.locator('#workflowModelDownloads').evaluate('e=>e.open')
   text=page.locator('#wfModelDownloadNote').inner_text()
   assert model in text and extra in text and 'models/' in text
   assert page.locator('#wfModelDownloadNote pre code').count()==1
   assert page.locator('#wfModelDownloadNote a').count()>=3
   assert page.locator('#wfModelDownloadNote a').first.get_attribute('rel')=='noopener noreferrer'
   if value=='moss-layout':
    assert 'snapref_v3_fp8' not in text and 'anima-turbo-lora' not in text
   page.click('#wfModelDownloadClose')
  assert 'model_patches/' in page.evaluate("()=>__workflowModelDownloads.noteFor({id:'inpaint-default',builtin:true})")
  assert 'anima-lllite-inpainting-v2.safetensors' in page.evaluate("()=>__workflowModelDownloads.noteFor({id:'inpaint-default',builtin:true})")
  ui=json.loads((ROOT/'workflow/anima-t2i/workflow.ui.json').read_text(encoding='utf-8'))
  note='# Custom Model Guide\n\n- [Model file](https://example.com/custom-model)\n\n### Save folder\n\n\x60\x60\x60text\nComfyUI/models/checkpoints/custom.safetensors\n\x60\x60\x60\n\n<img src=x onerror="window.noteInjected=true">\n[unsafe](javascript:alert)\n'
  ui['nodes'].append({'id':10000,'type':'MarkdownNote','widgets_values':[note]})
  page.evaluate("async ui=>await __workflow.importJSON(ui,'custom-download-note.json')",ui)
  page.click('#wfModelDownloads')
  text=page.locator('#wfModelDownloadNote').inner_text()
  assert 'Custom Model Guide' in text and 'custom.safetensors' in text
  assert not page.evaluate('window.noteInjected===true')
  assert page.locator('#wfModelDownloadNote img,#wfModelDownloadNote script').count()==0
  assert page.locator('#wfModelDownloadNote a').count()==1
  assert page.locator('#wfModelDownloadNote a').get_attribute('href')=='https://example.com/custom-model'
  page.press('#wfModelDownloadClose','Escape')
  assert not page.locator('#workflowModelDownloads').evaluate('e=>e.open')
  graph={'1':{'class_type':'CheckpointLoaderSimple','inputs':{'ckpt_name':'custom.safetensors'}}}
  page.evaluate("async graph=>await __workflow.importJSON(graph,'custom-api-no-note.json')",graph)
  page.click('#wfModelDownloads')
  assert 'ComfyUI/models/checkpoints/' in page.locator('#wfModelDownloadNote').inner_text()
  assert 'custom.safetensors' in page.locator('#wfModelDownloadNote').inner_text()
  assert page.locator('#wfModelDownloadNote a').count()==0
  page.click('#wfModelDownloadClose')
  page.select_option('#wfProfile',label='custom-download-note');page.evaluate('TaggerStore.flush()')
  page.reload();page.wait_for_function('window.__uiReady');page.evaluate('__quick.openAdvanced()');page.click('#wfModelDownloads')
  assert 'Custom Model Guide' in page.locator('#wfModelDownloadNote').inner_text()
  for width,height in [(1280,800),(850,768),(600,800)]:
   page.set_viewport_size({'width':width,'height':height})
   rect=page.locator('#workflowModelDownloads').bounding_box()
   assert rect['x']>=0 and rect['x']+rect['width']<=width+1
   assert rect['y']>=0 and rect['y']+rect['height']<=height+1
  assert not errors,errors
  assert not runs,runs
  browser.close()
 print('PASS adjacent download button, workflow-specific links/folder trees, inpaint guide, imported MarkdownNote persistence, safe rendering, API fallback and responsive dialog')
finally:
 fixture.terminate();fixture.wait()
