"""Removed tag weights reset; imported, retained and undone weights survive."""
import os,json,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
f=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(f.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));userSettings.autoSave=false;await loadIndex(imageFiles.findIndex(f=>f.name==='sample.prompt.txt'));}")
  page.evaluate("()=>{activateTagEverywhere('flustered');__tagWeights.set('flustered',1.3);}")
  assert page.evaluate("__tagWeights.get('flustered')")==1.3
  page.evaluate("removeAutoPromptItem(findAutoPromptItemByTag('flustered'))")
  assert not page.evaluate("__tagWeights.weights.has(normalizeTag('flustered'))")
  page.evaluate("activateTagEverywhere('flustered')")
  assert page.evaluate("__tagWeights.get('flustered')")==1
  # A popover cannot reintroduce the deleted value after it closes.
  page.evaluate("()=>{__tagWeights.set('flustered',1.7);__tagWeights.open('flustered',document.getElementById('selectedTagDeck'));deactivateTagEverywhere('flustered');__tagWeights.close();activateTagEverywhere('flustered');}")
  assert page.evaluate("__tagWeights.get('flustered')")==1
  page.evaluate("()=>{applyState(stateFromTags(['(flustered:1.6)']));renderPrompt();}")
  assert page.evaluate("__tagWeights.get('flustered')")==1.6
  page.evaluate("()=>{__tagUndoRedo.commit();deactivateTagEverywhere('flustered');__tagUndoRedo.commit();__tagUndoRedo.undo();}")
  assert page.evaluate("__tagWeights.get('flustered')")==1.6
  page.evaluate("async()=>await loadIndex(imageFiles.findIndex(f=>f.name==='second.prompt.txt'))")
  page.evaluate("activateTagEverywhere('flustered')")
  assert page.evaluate("__tagWeights.get('flustered')")==1
  page.evaluate("async()=>await loadIndex(imageFiles.findIndex(f=>f.name==='sample.prompt.txt'))")
  assert page.evaluate("__tagWeights.get('flustered')")==1.6
  assert not errors,errors
  browser.close()
 print('PASS delete/re-add reset, stale popover, explicit imports, undo and template isolation')
finally:f.terminate();f.wait()
