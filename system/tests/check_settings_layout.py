"""Compact settings layout, output defaults, model actions and conditional warnings."""
import json,os,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1500,'height':1000});errors=[];runs=[]
  page.on('request',lambda r:runs.append(r.post_data_json['workflow']) if '/api/comfy/run' in r.url and r.method=='POST' and r.post_data_json.get('workflow') else None)
  page.on('dialog',lambda d:d.accept())
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  page.click('#comfySettingsOpenBtn');page.wait_for_timeout(220)
  assert page.locator('#quickWorkflowSelect').is_visible()
  assert not page.locator('#quickClose').is_visible()
  assert 165<=page.locator('#comfyQuick').bounding_box()['width']<=175
  assert page.locator('.seed-controls button').count()==0
  assert page.locator('#wfSeedMode option[value=template]').inner_text()=='Default'
  assert page.locator('#ipSeedMode option[value=template]').inner_text()=='Default'
  assert not page.locator('#ipSettings').is_visible()
  assert not page.locator('#quickInpaintModelRow').is_visible()
  assert not page.locator('#quickSettingsTitle').is_visible()
  assert not page.locator('#quickConnection').is_visible()
  assert page.locator('#quickAdvanced').inner_text()=='+'
  assert page.locator('#quickAdvanced').bounding_box()['x']>page.locator('#quickWorkflowSelect').bounding_box()['x']
  assert page.locator('#generationOutputSettings').evaluate("e=>!!e.closest('#settingsFiles')")
  assert page.locator('#inpaintOutputSettings').evaluate("e=>!!e.closest('#settingsFiles')")
  profile=page.evaluate('__workflow.current()')
  assert profile['run']['savePath']=='RABPIT ComfyUI Workbench/0' and profile['run']['appendTemplate']
  graph=page.evaluate("()=>__workflow.build(__workflow.capture(),'test','negative')")
  output=profile['bindings']['output'][0]
  assert graph[output['node']]['inputs'][output['input']]=='RABPIT ComfyUI Workbench/0_sample'
  assert page.evaluate("__templates.appendPath('RABPIT ComfyUI Workbench/0','moss')")=='RABPIT ComfyUI Workbench/0_moss'
  assert abs(page.locator('#wfSeedValue').bounding_box()['x']-page.locator('#wfCfg').bounding_box()['x'])<1
  assert '최종 비율' in page.locator('#quickUpscaleRatio').locator('..').inner_text()
  assert page.locator('#quickSamplerControls .sampler-fields').evaluate("e=>getComputedStyle(e).gridTemplateColumns.split(' ').length")==1
  page.evaluate("()=>{document.getElementById('sizeMultiplier').dataset.estimateSeconds='35.8';window.dispatchEvent(new Event('generation-estimate'));}")
  assert page.locator('.estimateFields').inner_text()=='(약 35.8초)'
  page.select_option('#sizePreset','768x1344');page.select_option('#sizeMultiplier','0.75')
  page.evaluate("()=>{document.getElementById('sizeMultiplier').dataset.estimateSeconds='17.3';window.dispatchEvent(new Event('generation-estimate'));}")
  assert page.locator('#sizeResolved').inner_text()=='768 × 1344\n→ 576 × 1008'
  assert page.locator('.estimateFields').bounding_box()['y']>page.locator('#sizeResolved').bounding_box()['y']
  page.screenshot(path=str(ROOT/'logs/resolution-two-line-settings-ui.png'))
  # Upscaling uses the original turbo-X2 ImageScaleBy implementation once.
  assert page.locator('#quickUpscaleMode').input_value()=='turbo'
  page.fill('#quickUpscaleRatio','1.5');page.locator('#quickUpscaleRatio').dispatch_event('change')
  info_up=page.evaluate("()=>{const p=__workflow.capture(),g=__workflow.build(p,'test','negative'),b=p.bindings.output[0],n=g[g[b.node].inputs.images[0]];return {node:n,meta:__generationInfo.capture(p,g),base:__workflow.sizes(p)};}")
  assert info_up['node']['class_type']=='ImageScaleBy' and info_up['node']['inputs']['scale_by']==1.5
  assert info_up['node']['inputs']['upscale_method']=='lanczos'
  assert info_up['meta']['width']==round(info_up['base']['width']*1.5)
  page.select_option('#quickUpscaleMode','off');assert not page.locator('#quickUpscaleRatio').is_visible()
  assert page.evaluate("()=>{const p=__workflow.capture(),g=__workflow.build(p,'test','negative');return g[g[p.bindings.output[0].node].inputs.images[0]].class_type}")!='ImageScaleBy'
  assert 'builtin-anima-int8-turbo-x2' not in page.locator('#quickWorkflowSelect option').evaluate_all('es=>es.map(e=>e.value)')
  page.select_option('#quickUpscaleMode','turbo');page.fill('#quickUpscaleRatio','3');page.locator('#quickUpscaleRatio').dispatch_event('change')
  assert page.evaluate("()=>Object.values(__workflow.build(__workflow.capture(),'test','negative')).filter(n=>n.class_type==='ImageScaleBy').length")==1
  page.evaluate('async()=>await __upscaleModels.refresh(true)')
  assert page.locator('#quickUpscaleMode option').all_text_contents()==['끔','lanczos(default)','2x-AnimeSharpV4_RCAN.safetensors','4x-UltraSharp.pth','RealESRGAN_x4plus.safetensors']
  extra=Path(info['root'])/'user_data/upscale_models'/'User-added-model.pth';extra.write_bytes(b'fixture')
  page.evaluate('async()=>await __upscaleModels.refresh(true)')
  assert 'User-added-model.pth' in page.locator('#quickUpscaleMode option').all_text_contents()
  page.select_option('#quickUpscaleMode','model:4x-UltraSharp.pth');page.fill('#quickUpscaleRatio','1.5');page.locator('#quickUpscaleRatio').dispatch_event('change')
  model_graph=page.evaluate("()=>{const p=__workflow.capture(),g=__workflow.build(p,'test','negative'),b=p.bindings.output[0],r=g[g[b.node].inputs.images[0]],u=g[r.inputs.image[0]],m=g[u.inputs.upscale_model[0]];return {r,u,m,base:__workflow.sizes(p),meta:__generationInfo.capture(p,g),source:g[u.inputs.image[0]],original:!!p.graph['16']};}")
  assert model_graph['m']['class_type']=='UpscaleModelLoader' and model_graph['m']['inputs']['model_name']=='4x-UltraSharp.pth'
  assert model_graph['u']['class_type']=='ImageUpscaleWithModel' and model_graph['r']['class_type']=='ImageScale'
  assert model_graph['r']['inputs']['width']==round(model_graph['base']['width']*1.5)
  assert model_graph['r']['inputs']['height']==round(model_graph['base']['height']*1.5)
  assert model_graph['source']['class_type']=='VAEDecode' and not model_graph['original']
  assert model_graph['meta']['width']==model_graph['r']['inputs']['width']
  page.evaluate("c=>{userSettings.comfyuiAddress=c.comfy;userSettings.comfyLivePreview=false;userSettings.comfyBatchCount=1;userSettings.comfyAutoOpenOnResult=false;}",info)
  page.click('#comfyRunBtn');page.wait_for_function("generationPreviewItems.some(r=>r.status==='done'&&r.snapshot?.workflowProfile?.id==='example-anima-int8-turbo')")
  assert len(runs)==1 and any(n['class_type']=='UpscaleModelLoader' and n['inputs']['model_name']=='4x-UltraSharp.pth' for n in runs[0].values())
  page.screenshot(path=str(ROOT/'logs/compact-comfy-settings-ui.png'))
  page.evaluate("()=>{const p=__workflow.current();p.bindings.negative=[];window.dispatchEvent(new Event('workflow-profile-updated'));}")
  assert page.locator('#quickConnection').is_visible()
  assert page.locator('#quickConnection').inner_text()=='노드 연결 중 일부 정의되지 않은 부분이 있습니다'
  page.click('#quickInpaintTab')
  assert page.locator('#quickInpaintWorkflowSelect').is_visible()
  assert not page.locator('#quickNormalPanel').is_visible()
  assert not page.locator('#quickModelRow').is_visible()
  assert page.locator('#ipAdvanced').inner_text()=='+'
  assert not page.locator('#quickConnection').is_visible()
  assert '#' not in page.locator('#ipSamplerFields').inner_text()
  page.screenshot(path=str(ROOT/'logs/compact-inpaint-settings-ui.png'))
  page.evaluate('setComfySettingsOpen(false)');page.click('#settingsOpenBtn');page.click('[data-settings-target="settingsFiles"]');page.wait_for_timeout(350)
  assert page.locator('#generationOutputSettings').evaluate("e=>e.className==='settings-output-group'")
  assert page.locator('#appendTemplateName').evaluate("e=>!!e.closest('.settings-row')&&!!e.closest('.ui-switch')")
  assert page.locator('#ipAppendTemplate').evaluate("e=>!!e.closest('.settings-row')&&!!e.closest('.ui-switch')")
  assert page.locator('#wfPath').evaluate("e=>!!e.closest('.settings-row')")
  assert page.locator('#localOutputPath').evaluate("e=>!!e.closest('.settings-row')")
  page.screenshot(path=str(ROOT/'logs/output-file-settings-ui.png'))
  page.fill('#ipOutputPath','custom/inpaint');page.locator('#ipOutputPath').dispatch_event('change')
  assert page.evaluate('userSettings.inpaintMask.savePath')=='custom/inpaint'
  page.evaluate("async()=>{await TaggerStore.flush();}")
  page.reload();page.wait_for_function('window.__uiReady')
  assert page.locator('#ipOutputPath').input_value()=='custom/inpaint'
  assert page.evaluate('__workflow.current().run.upscaleRatio')==1.5
  assert page.evaluate('__workflow.current().run.upscaleModel')=='4x-UltraSharp.pth'
  # Saved retired builtins disappear; custom workflows remain.
  page.evaluate("async()=>{const s=JSON.parse(TaggerStore.getItem('tagger.workflow'));const retired=JSON.parse(JSON.stringify(__workflow.current()));retired.id='builtin-anima-int8-turbo-x2';retired.name='turbo';retired.builtin=true;const custom={...JSON.parse(JSON.stringify(retired)),id:'custom-turbo',name:'My custom turbo',builtin:false};s.profiles.push(retired,custom);s.active=retired.id;s.updated=Date.now()+1;TaggerStore.setItem('tagger.workflow',JSON.stringify(s));userSettings.workflowProfiles=s;persistUserSettings();await TaggerStore.flush();}")
  page.reload();page.wait_for_function('window.__uiReady')
  ids=page.locator('#wfProfile option').evaluate_all('es=>es.map(e=>e.value)')
  assert 'builtin-anima-int8-turbo-x2' not in ids and 'custom-turbo' in ids
  assert page.evaluate('__workflow.current().id')=='example-anima-int8-turbo'
  assert not errors,errors
  browser.close()
 print('PASS compact settings, model actions, conditional warning, output defaults/build, inpaint save and reload')
finally:fixture.terminate();fixture.wait()
