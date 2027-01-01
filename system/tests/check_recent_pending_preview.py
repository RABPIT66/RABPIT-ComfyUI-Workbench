"""Depth toggle, active jobs in Recent, per-job live frames, and matching footer buttons."""
import os,sys,json,struct,zlib,base64,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
def png(rgb):
 def c(k,d):return struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+c(b'IHDR',struct.pack('>IIBBBBB',32,24,8,6,0,0,0))+c(b'IDAT',zlib.compress((b'\0'+bytes([*rgb,255])*32)*24))+c(b'IEND',b'')
fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],cwd=ROOT,env={**os.environ,'TAGGER_UI_FIXTURE':'1'},stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 config=json.loads(fixture.stdout.readline());Path(config['output'],'pending-complete.png').write_bytes(png((25,155,66)))
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=browser.new_page(viewport={'width':1600,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("window.EventSource=class extends EventTarget{constructor(url){super();window.testPreviewStream=this;}close(){}};")
  page.goto(config['url']+'/index.html');page.wait_for_function('window.__uiReady')
  page.evaluate("async()=>{userSettings.autoSave=false;const d=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=d.path;WorkingDirectoryName=d.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(d.files));}")
  page.wait_for_function("generationPreviewItems.some(r=>r.status==='done')")
  depth='data:image/png;base64,'+base64.b64encode(png((50,60,70))).decode()
  page.evaluate("async src=>{__depthMissing=false;exampleImg.src=src;exampleImg.style.display='';await exampleImg.decode();__example.clear();__example.clearDepthFallback();}",depth)
  first=page.locator('#generationPreviewThumbs [data-preview-id]').first
  first.click();assert page.locator('#exampleGeneratedImage').is_visible();assert not page.is_checked('#exampleGeneratedToggle')
  first.click();assert page.is_checked('#exampleGeneratedToggle')
  assert page.locator('#exampleGeneratedImage').is_hidden()
  assert first.get_attribute('aria-pressed')=='false'
  first.click();assert not page.is_checked('#exampleGeneratedToggle')
  # Footer controls share the Reset button's existing visual design.
  for prop in ['backgroundColor','borderColor','borderRadius','fontSize','height','padding']:
   assert page.locator('#selectedTagReset').evaluate('(e,p)=>getComputedStyle(e)[p]',prop)==page.locator('#selectedTagSort').evaluate('(e,p)=>getComputedStyle(e)[p]',prop),prop
  page.evaluate("""()=>{
   userSettings.followGeneration=false;userSettings.comfyLivePreview=true;
   const source=__workspaceOwnership.currentOwner(),owner={...source,path:'second.prompt.txt',name:'second.prompt.txt',key:JSON.stringify([source.directory,'second.prompt.txt'])},snapshot=__workspaceCommands.captureGeneration();
   for(const [id,promptId,offset]of [['pending-a','prompt-a',1],['pending-b','prompt-b',2]])generationPreviewItems.push({id,promptId,owner,status:'pending',url:'',label:id,snapshot:{...snapshot,owner},startedAt:Date.now()+offset,requestedAt:Date.now()+offset,requestOrder:Date.now()+offset,controller:new AbortController()});
   __livePreview.requestOptions('http://127.0.0.1:8188');renderGenerationPreview();
  }""")
  page.click('#generationPopupOpen');page.wait_for_selector('#generatedImageDialog[open]')
  page.wait_for_selector('#generatedDialogThumbs [data-preview-id="pending-a"]')
  page.locator('#generatedDialogThumbs [data-preview-id="pending-a"]').click()
  assert '생성 중' in page.locator('#generationPreviewMain').inner_text()
  assert page.locator('#recentRename').is_disabled()
  def frame(prompt,color,step):
   page.evaluate("data=>testPreviewStream.dispatchEvent(new MessageEvent('preview',{data:JSON.stringify(data)}))",{'prompt_id':prompt,'connection':'connected','step':step,'total':20,'mime':'image/png','image':base64.b64encode(png(color)).decode()})
  frame('prompt-a',(220,40,20),4)
  page.wait_for_selector('#generationPreviewMain .live-denoise-image')
  a=page.locator('#generationPreviewMain .live-denoise-image').get_attribute('src')
  assert '4 / 20' in page.locator('.live-denoise-label').inner_text()
  frame('prompt-b',(40,60,220),8)
  assert page.locator('#generationPreviewMain .live-denoise-image').get_attribute('src')==a
  page.locator('#generatedDialogThumbs [data-preview-id="pending-b"]').click()
  b=page.locator('#generationPreviewMain .live-denoise-image').get_attribute('src');assert a!=b
  page.locator('#generatedDialogThumbs [data-preview-id="pending-a"]').click()
  assert page.locator('#generationPreviewMain .live-denoise-image').get_attribute('src')==a
  assert page.locator('#generatedDialogThumbs .live-thumb-image').count()==2
  # New jobs appear without closing/reopening Recent.
  page.evaluate("()=>{const row=generationPreviewItems.find(r=>r.id==='pending-b');generationPreviewItems.push({...row,id:'pending-c',promptId:'prompt-c',livePreview:undefined,requestOrder:Date.now()+10});renderGenerationPreview();}")
  page.wait_for_selector('#generatedDialogThumbs [data-preview-id="pending-c"]')
  page.locator('#generatedDialogThumbs [data-preview-id="pending-b"]').click()
  page.evaluate("""()=>{
   const index=generationPreviewItems.findIndex(r=>r.id==='pending-a'),row=generationPreviewItems[index];
   generationPreviewItems[index]={...row,status:'done',url:'/api/comfy/image?filename=pending-complete.png',label:'pending-complete.png',imageInfoMetadata:{filename:'pending-complete.png',subfolder:'',type:'output'},finishedAt:Date.now(),elapsedMs:4000,controller:undefined,livePreview:undefined};
   renderGenerationPreview();
  }""")
  page.wait_for_function("__libraryLibrary.recentRows.some(r=>r.id==='pending-a'&&r.status==='done')")
  assert page.evaluate('selectedGenerationPreviewId')=='pending-b'
  page.locator('#generatedDialogThumbs [data-preview-id="pending-a"]').click()
  page.wait_for_function("(()=>{const img=document.querySelector('#generationPreviewMain>img');return img?.complete&&img.naturalWidth>0&&img.alt==='pending-complete.png';})()")
  assert page.locator('#generationPreviewMain .live-denoise-image').count()==0
  assert page.locator('#generatedDialogThumbs [data-preview-id="pending-a"]').count()==1
  assert page.evaluate('selectedGenerationPreviewId')=='pending-a'
  page.screenshot(path=str(ROOT/'backup-before-live-recent-preview-20261123/recent-pending.png'))
  assert not errors,errors
  browser.close()
 print('PASS repeated thumbnail click restores depth, shared footer design, pending jobs across templates, cached live previews, new jobs while open, and final result replacement without forced follow')
finally:
 fixture.terminate();fixture.wait()
