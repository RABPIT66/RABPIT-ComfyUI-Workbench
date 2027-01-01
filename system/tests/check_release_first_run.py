import importlib.util,json,tempfile,threading,zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
 root=Path(tmp)
 with zipfile.ZipFile(ROOT/'dist/RABPIT ComfyUI Workbench 1.0.0.zip') as z:z.extractall(root)
 spec=importlib.util.spec_from_file_location('release_smoke',root/'system/bridge/tagger_bridge.py');bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
 server=bridge.create_server(root,0);threading.Thread(target=server.serve_forever,daemon=True).start()
 try:
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True);page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto('http://127.0.0.1:'+str(server.server_port)+'/index.html');page.wait_for_function('window.__uiReady');page.wait_for_function('imageFiles.length===1 && currentIndex===0')
   assert page.evaluate('imageFiles[0].name').endswith('.prompt.txt')
   assert page.evaluate('getWorkflowPromptText()').strip()
   page.reload();page.wait_for_function('window.__uiReady');page.wait_for_function('imageFiles.length===1 && currentIndex===0')
   assert len(list((root/'user_data/templates').glob('*.prompt.txt')))==1
   assert not errors,errors
   browser.close()
  print('PASS clean extracted release starts with selected example and loaded prompt, reload without duplicate/error')
 finally:server.shutdown();server.server_close()
