"""First-run templates and output-derived paths, including browser auto apply."""
import importlib.util,json,os,subprocess,sys,tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('bridge_paths',ROOT/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
 root=Path(tmp)/'app';root.mkdir();bridge._ensure_user_files(root)
 samples=list((root/'user_data/templates').glob('*.prompt.txt'));assert len(samples)==1 and samples[0].read_text().strip()
 samples[0].write_text('edited');bridge._ensure_user_files(root);assert samples[0].read_text()=='edited'
 samples[0].unlink();bridge._ensure_user_files(root);assert not list((root/'user_data/templates').glob('*.prompt.txt'))
 existing=Path(tmp)/'existing';(existing/'user_data/templates').mkdir(parents=True);(existing/'user_data/templates/mine.prompt.txt').write_text('mine');bridge._ensure_user_files(existing);assert len(list((existing/'user_data/templates').iterdir()))==1
 store=bridge.ImageStore(root)
 installs=[]
 for name in ['ComfyA','ComfyB']:
  install=Path(tmp)/name;installs.append(install)
  for sub in ['output','temp','models/loras','models/upscale_models']:(install/sub).mkdir(parents=True)
 store.set_root('output',installs[0]/'output');assert store.lora_root()==installs[0]/'models/loras';assert store.roots()['temp']==installs[0]/'temp'
 store.set_root('output',installs[1]/'output');assert store.lora_root()==installs[1]/'models/loras';assert store.roots()['temp']==installs[1]/'temp'
 custom=Path(tmp)/'custom_loras';custom.mkdir();store.set_lora_root(str(custom));store.set_root('output',installs[0]/'output');assert store.lora_root()==custom
 store.set_lora_root('');assert store.lora_root()==installs[0]/'models/loras'
 try:store.set_root('output','');raise AssertionError('empty path accepted')
 except ValueError:pass
print('PASS first-run example, existing/deleted templates, output/temp/LoRA inference and explicit override')
from playwright.sync_api import sync_playwright
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline());install=Path(info['root'])/'fakeComfy'
 for sub in ['output','temp','models/loras','models/upscale_models']:(install/sub).mkdir(parents=True)
 (install/'models/loras/my-lora.safetensors').write_bytes(b'fixture');(install/'models/upscale_models/my-upscale.pth').write_bytes(b'fixture')
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True);page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady');page.evaluate('window.__localOutputReady')
  # Typing alone applies without blur or an Apply button.
  page.locator('#localOutputPath').evaluate('(e,value)=>{e.value=value;e.dispatchEvent(new Event("input",{bubbles:true}));}',str(install/'output'))
  page.wait_for_function('(p)=>userSettings.comfyImageRoots.output===p',arg=str(install/'output'))
  assert page.evaluate('userSettings.loraRoot').replace('\\','/')==str(install/'models/loras').replace('\\','/')
  data=page.evaluate('async()=>await (await TaggerIO.fetch("/api/comfy/local-roots")).json()');assert Path(data['roots']['temp'])==install/'temp'
  models=page.evaluate('async()=>await (await TaggerIO.fetch("/api/comfy/upscale-models")).json()');assert models['models']==['my-upscale.pth']
  loras=page.evaluate('async()=>await TaggerIO.json("/api/comfy/lora-library",{})');assert 'my-lora.safetensors' in loras['files']
  # Pending debounced edits flush before generation can read the old output.
  page.locator('#localOutputPath').evaluate('(e,value)=>{e.value=value;e.dispatchEvent(new Event("input",{bubbles:true}));}',info['output'])
  page.evaluate('async()=>await __localRoots.flush()');assert page.evaluate('userSettings.comfyImageRoots.output')==info['output']
  # Picker uses the same synchronization path.
  page.route('**/api/comfy/local-root',lambda route:route.fulfill(response=route.fetch(post_data=json.dumps({'type':'output','root':str(install/'output')}))))
  page.evaluate('async()=>await TaggerOutput.choose()');assert Path(page.evaluate('userSettings.loraRoot'))==install/'models/loras'
  page.evaluate('currentIndex=-1;imageFiles=[];');page.evaluate('async()=>await runPromptInComfyUI()')
  assert not errors,errors
  browser.close()
 print('PASS browser typed/picked output, inferred LoRA/upscale/temp, pending-edit flush and empty-template generation guard')
finally:fixture.terminate();fixture.wait()
