"""Verify a release ZIP and boot a freshly extracted copy, never the development data."""
import hashlib,importlib.util,json,re,shutil,sys,tempfile,threading,zipfile
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
archive=ROOT/'dist/RABPIT-ComfyUI-Workbench-2026-11-23.zip'
report={'archive':archive.name}
with zipfile.ZipFile(archive) as z:
 assert z.testzip() is None
 entries=z.namelist();assert len(entries)==len(set(entries))
 assert all(not Path(name).is_absolute() and '..' not in Path(name).parts for name in entries)
 forbidden={'user_data','logs','tests','__pycache__','.git','.codex','.agents','tag_img1','pose_img1'}
 assert not any(any(part in forbidden or part.startswith('backup-') for part in Path(name).parts) for name in entries)
 report['files']=len(entries);report['zip_crc']='passed'
 with tempfile.TemporaryDirectory(prefix='release-qa-',dir=ROOT/'dist') as temporary:
  destination=Path(temporary).resolve();assert destination.is_relative_to((ROOT/'dist').resolve())
  z.extractall(destination);app=destination/'RABPIT ComfyUI Workbench'
  manifest=json.loads((app/'PACKAGE_MANIFEST.json').read_text(encoding='utf-8'))
  for row in manifest['files']:
   file=app/row['path'];assert file.stat().st_size==row['bytes']
   h=hashlib.sha256()
   with file.open('rb') as f:
    for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
   assert h.hexdigest()==row['sha256'],row['path']
  report['manifest_hashes']='passed'
  graph=json.loads((app/'workflow/moss-layout/workflow.api.json').read_text(encoding='utf-8'))
  assert graph['36']['inputs']['prompt']=='' and graph['34']['inputs']['editor_state']=={'__value__':[]}
  assert json.loads((app/'workflow/anima-ref/workflow.api.json').read_text(encoding='utf-8'))['7']['inputs']['image']=='reference.png'
  report['workflow_examples_reset']='passed'
  assert not (app/'user_data').exists() and not (app/'logs').exists() and not (app/'help/help_data.json').exists()
  manual=(app/'help/help.html').read_text(encoding='utf-8')
  embedded=json.loads(re.search(r'<script[^>]*id="manualData"[^>]*>([\s\S]*?)</script>',manual).group(1))
  defaults=json.loads((app/'help/help_defaults.json').read_text(encoding='utf-8'))
  assert embedded==defaults and defaults['savedAt']==0
  assert not re.search(r'help_assets/[a-z0-9]+\.webp',manual)
  assert len(list((app/'help/help_assets').iterdir()))==2
  sys.path.insert(0,str(app/'system/bridge'))
  spec=importlib.util.spec_from_file_location('release_bridge',app/'system/bridge/tagger_bridge.py')
  bridge=importlib.util.module_from_spec(spec);spec.loader.exec_module(bridge)
  server=bridge.create_server(app,0);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
  address='http://127.0.0.1:'+str(server.server_address[1])
  try:
   image=urlopen(address+'/assets/tag_img/1girl.png').read()
   assert image.startswith(b'\x89PNG\r\n\x1a\n')
   pose=urlopen(address+'/assets/pose_img/Original/S110_A11.txt').read()
   assert len(pose)>20
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
    page=browser.new_page(viewport={'width':1500,'height':1000});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(address+'/index.html');page.wait_for_function('window.__uiReady',timeout=30000)
    page.evaluate('__cardManager.ready')
    assert page.evaluate('__cardManager.cards.length')==0
    assert page.evaluate('imageFiles.length')==0
    assert page.evaluate("()=>{const value=JSON.parse(TaggerStore.getItem('tagger.reference-library')||'{}');return !value.current&&!value.recent?.length;}")
    assert page.evaluate('TaggerWorkflowCatalog.packages.size')==4
    page.evaluate("__quick.openAdvanced();document.getElementById('wfProfile').value='moss-layout';document.getElementById('wfProfile').dispatchEvent(new Event('change'));")
    assert page.locator('[data-binding-role=mossLayout]').count()==0
    assert page.locator('[data-binding-role=positive] th').inner_text().startswith('MOSS 레이아웃')
    page.click('#wfModelDownloads')
    assert 'MossYume_v01.safetensors' in page.locator('#wfModelDownloadNote').inner_text()
    assert page.locator('#wfModelDownloadNote pre').count()==1
    page.click('#wfModelDownloadClose')
    with page.expect_download() as pending:page.click('#wfExport')
    pending.value.save_as(destination/'smoke-export.json')
    exported=json.loads((destination/'smoke-export.json').read_text(encoding='utf-8'))
    assert exported['34']['class_type']=='CreateBoundingBoxes'
    assert not any(n['class_type']=='ResolutionSelector' for n in exported.values())
    assert not errors,errors
    help_page=browser.new_page();help_page.goto(address+'/help/help.html')
    assert json.loads(help_page.locator('#manualData').text_content())==defaults
    browser.close()
   report.update({'fresh_boot':'passed','empty_personal_data':'passed','packed_card_and_pose_assets':'passed','model_notes_and_export':'passed','default_help_only':'passed'})
  finally:
   server.shutdown();server.server_close();thread.join(timeout=5)
  assert destination.resolve().is_relative_to((ROOT/'dist').resolve())
report['bytes']=archive.stat().st_size
(ROOT/'dist/release-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
