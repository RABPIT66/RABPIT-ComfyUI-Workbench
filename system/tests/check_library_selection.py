"""Selected library images have an immediate sky-blue ring, including bulk picks."""
import os,sys,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[2]
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 config=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(config['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  page.click('#folderGridOpen')
  page.locator('.lib-tile[data-template="sample.prompt.txt"] .lib-tile-open').click()
  page.wait_for_function("document.querySelectorAll('#templateGalleryGrid .lib-tile[data-library-key]').length===8")
  tiles=page.locator('#templateGalleryGrid .lib-tile[data-library-key]')
  first,second=tiles.nth(0),tiles.nth(1)
  first.locator('.lib-tile-open').click()
  assert first.evaluate('e=>e.classList.contains("selected")')
  expect(first).to_have_css('border-color','rgb(138, 211, 255)')
  assert first.locator('.lib-tile-open').get_attribute('aria-pressed')=='true'
  second.locator('.lib-tile-open').focus();page.keyboard.press('Enter')
  assert second.evaluate('e=>e.classList.contains("selected")')
  assert not first.evaluate('e=>e.classList.contains("selected")')
  # Bulk selection uses the same ring and survives toolbar synchronization.
  page.get_by_role('button',name='일괄 선택',exact=True).click()
  first.locator('.lib-tile-open').click();second.locator('.lib-tile-open').click()
  assert page.locator('#templateGalleryGrid .lib-tile.marked').count()==2
  assert page.locator('#templateGalleryGrid .lib-tile.selected').count()==0
  for tile in [first,second]:
   expect(tile).to_have_css('border-color','rgb(138, 211, 255)')
   assert tile.locator('.lib-tile-open').get_attribute('aria-pressed')=='true'
  first.locator('.lib-tile-open').click()
  assert page.locator('#templateGalleryGrid .lib-tile.marked').count()==1
  page.get_by_role('button',name='불러온 이미지 모두 선택',exact=True).click()
  assert page.locator('#templateGalleryGrid .lib-tile.marked').count()==8
  page.get_by_role('button',name='불러온 이미지 모두 선택',exact=True).click()
  assert page.locator('#templateGalleryGrid .lib-tile.marked').count()==0
  page.get_by_role('button',name='일괄 선택 끝내기',exact=True).click()
  second.locator('.lib-tile-open').click()
  page.screenshot(path=str(ROOT/'backup-before-library-selection-feedback-20261123/selection.png'))
  assert page.locator('#templateGalleryGrid .lib-tile.selected').count()==1
  assert not errors,errors
  browser.close()
 print('PASS normal mouse/keyboard selection, bulk toggle/select-all/deselect, sky-blue border, ARIA state and no page errors')
finally:
 fixture.terminate();fixture.wait()
