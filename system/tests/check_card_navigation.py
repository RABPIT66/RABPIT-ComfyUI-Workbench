"""Card manager toolbar, shared active state and in-memory browsing restoration."""
import os,sys,json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 info=json.loads(fixture.stdout.readline())
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1500,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(info['url']+'/index.html');page.wait_for_function('window.__uiReady&&window.__cardManager');page.evaluate('__cardManager.ready')
  page.click('#cardManagerOpen');page.wait_for_selector('#cardManagerPanel[open]')
  page.wait_for_function("document.getElementById('cardManagerOpen').classList.contains('nav-selected')")
  assert page.locator('#cardManagerOpen').get_attribute('aria-expanded')=='true'
  page.mouse.move(800,500)
  page.wait_for_function("getComputedStyle(document.getElementById('cardManagerOpen')).backgroundColor==='rgb(37, 75, 64)'")
  for width in [1500,1050,850]:
   page.set_viewport_size({'width':width,'height':1000})
   a=page.locator('#cmFilter').bounding_box();b=page.locator('#cmNew').bounding_box()
   assert abs(a['y']+a['height']/2-b['y']-b['height']/2)<2,(width,a,b)
   assert a['x']+a['width']<=b['x'] and a['width']>0
  page.set_viewport_size({'width':1500,'height':1000})
  group=page.evaluate("()=>{const groups=new Map();for(const r of __cardManager.catalog()){const c=__cardManager.classify(r),k=c.category+'/'+(c.key||'__other');if(!groups.has(k))groups.set(k,{category:c.category,sub:c.key||'__other',count:0});groups.get(k).count++;}return [...groups.values()].sort((a,b)=>b.count-a.count)[0];}")
  main=page.locator('.cm-category[data-category="'+group['category']+'"]')
  sub=main.locator('.cm-subcategory[data-subcategory="'+group['sub']+'"]')
  main.locator(':scope>summary').click();sub.locator(':scope>summary').click()
  page.wait_for_function("document.querySelector('#cmList .cm-card-edit')")
  if group['count']>48:
   sub.locator('.cm-group-more').click()
   assert sub.locator('.cm-list-row').count()>48
  loaded=sub.locator('.cm-list-row').count()
  row=sub.locator('.cm-list-row').last;tag=row.get_attribute('data-card-tag');row.locator('.cm-card-edit').click()
  page.wait_for_function('tag=>document.getElementById("cmTag").value===tag',arg=tag)
  page.locator('#cmList').evaluate('e=>e.scrollTop=e.scrollHeight')
  top=page.locator('#cmList').evaluate('e=>e.scrollTop');assert top>0
  page.click('#cmClose');page.wait_for_function("!document.getElementById('cardManagerPanel').open")
  page.wait_for_function("!document.getElementById('cardManagerOpen').classList.contains('nav-selected')")
  page.click('#cardManagerOpen')
  page.wait_for_function("document.getElementById('cardManagerOpen').classList.contains('nav-selected')")
  page.wait_for_timeout(100)
  assert page.input_value('#cmTag')==tag
  assert main.evaluate('e=>e.open') and sub.evaluate('e=>e.open')
  assert sub.locator('.cm-list-row').count()==loaded
  assert abs(page.locator('#cmList').evaluate('e=>e.scrollTop')-top)<=2
  # Search and filter values are retained even when they exclude the selected card.
  page.fill('#cmSearch','arm');page.select_option('#cmFilter','edited')
  page.click('#cardManagerOpen');page.wait_for_function("!document.getElementById('cardManagerPanel').open")
  page.click('#cardManagerOpen')
  assert page.input_value('#cmSearch')=='arm' and page.input_value('#cmFilter')=='edited'
  assert page.input_value('#cmTag')==tag
  # Unsaved edits still warn. Cancel stays open; accepting discards only edits.
  before=page.input_value('#cmTranslation');page.fill('#cmTranslation',before+' temporary edit')
  page.once('dialog',lambda d:d.dismiss());page.click('#cmClose')
  assert page.locator('#cardManagerPanel').evaluate('e=>e.open')
  page.once('dialog',lambda d:d.accept());page.click('#cmClose')
  page.click('#cardManagerOpen')
  assert page.input_value('#cmTag')==tag and page.input_value('#cmTranslation')==before
  page.select_option('#cmFilter','all');page.fill('#cmSearch','arm support')
  page.screenshot(path=str(ROOT/'backup-before-card-manager-navigation-20261123/card-navigation.png'))
  assert not errors,errors
  browser.close()
 print('PASS one-line filter/New controls, green sidebar state, retained selected card/search/filter/folds/pages/scroll and unchanged discard confirmation')
finally:
 fixture.terminate();fixture.wait()
