import os,sys,json,subprocess,pathlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[2];os.chdir(root);fixture=subprocess.Popen([sys.executable,'system/tests/serve_generation.py'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,env=dict(os.environ,TAGGER_UI_FIXTURE='1'))
try:
 config=json.loads(fixture.stdout.readline())
 legacy_path=pathlib.Path(config['root'])/'user_data/cards/cards.json';legacy_path.parent.mkdir(parents=True,exist_ok=True)
 legacy_path.write_text(json.dumps({'version':1,'revision':7,'cards':[{'id':'legacy-standing','tag':'standing','custom':False,'description':'이전 저장 상세 설명','translation':'기존 번역','enabled':True,'hideImage':False,'category':'','image':'','sourceImage':'','crop':[0,0,1,1]}]},ensure_ascii=False),encoding='utf-8')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
  page=b.new_page(viewport={'width':1500,'height':1000});errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(config['url']+'/index.html');page.wait_for_function('window.__uiReady&&window.__cardManager');page.evaluate('window.__cardManager.ready')
  assert page.evaluate('!__cardManager.error'),page.evaluate('__cardManager.error')
  assert page.evaluate('__cardManager.get("standing").detailDescription')=='이전 저장 상세 설명'
  assert page.evaluate('__cardManager.get("standing").description===__cardManager.baseCards.get("standing").description')
  page.evaluate('''async()=>{const data=await TaggerIO.json('/api/workdir/select',{});WorkingDirectoryPath=data.path;WorkingDirectoryName=data.name;BridgeWorkingDirectoryActive=true;await loadSelectedFolderFiles(FilesFromManifest(data.files));}''')
  page.wait_for_function('!tagLoadPending')
  assert page.evaluate('document.getElementById("wildcardOpen").nextElementSibling.id')=='cardManagerOpen'
  page.click('#cardManagerOpen');page.wait_for_selector('#cardManagerPanel[open]')
  assert page.locator('#cardManagerPanel').evaluate('e=>getComputedStyle(e).position')=='fixed'
  popup=page.locator('#cardManagerPanel').bounding_box();assert popup['y']>=0 and popup['y']+popup['height']<=1000 and abs(popup['y']-42)<1,popup
  assert page.locator('#cmList>.cm-category').count()>0
  assert page.locator('#cmCount').count()==0
  assert page.locator('#cmRefresh svg').count()==1
  assert page.evaluate('document.getElementById("cmClose").previousElementSibling.id')=='cmRefresh'
  assert page.locator('#cmRefresh').inner_text()==''
  assert page.evaluate('''()=>{for(const box of document.querySelectorAll('#cmList>.cm-category')){const keys=__cardManager.subcategories(box.dataset.category).map(g=>g.id),actual=[...box.querySelectorAll(':scope>.cm-subcategory')].map(e=>keys.indexOf(e.dataset.subcategory)).filter(i=>i>=0);if(actual.some((n,i)=>i&&n<actual[i-1]))return false;const expected=TAG_DICTIONARY.assembly.blocks[box.dataset.category]?.accent;if(expected&&getComputedStyle(box.querySelector('summary>span')).color!=='rgb('+expected.split(',').map(x=>x.trim()).join(', ')+')')return false;}return true;}''')
  assert page.locator('#cmList details[open]').count()==0
  assert page.locator('#cmList .cm-card-edit').count()==0
  page.locator('#cmList>.cm-category>summary').first.click()
  page.locator('#cmList>.cm-category[open]>.cm-subcategory>summary').first.click()
  page.wait_for_selector('#cmList .cm-card-edit')
  assert page.locator('#cmList>.cm-category[open]>.cm-subcategory[open] .cm-card-edit').count()>0
  page.click('#cmNew');page.fill('#cmTag','custom test card');page.fill('#cmTranslation','사용자 카드');page.fill('#cmDescription','사용자 지정 설명');page.fill('#cmDetailDescription','상세 설명 전용 내용')
  page.set_input_files('#cmImageFile',str(pathlib.Path(config['root'])/'user_data/templates/source.png'))
  page.wait_for_function('document.getElementById("cmCropSize").textContent!==""')
  page.locator('#cmCrop').scroll_into_view_if_needed();box=page.locator('#cmCrop').bounding_box();page.mouse.move(box['x']+box['width']*.3,box['y']+box['height']*.2);page.mouse.down();page.mouse.move(box['x']+box['width']*.65,box['y']+box['height']*.8);page.mouse.up()
  page.click('#cmSave');page.wait_for_function('__cardManager.cards.some(r=>r.tag==="custom test card")');page.wait_for_function('!document.getElementById("cmSave").disabled')
  row=page.evaluate('__cardManager.get("custom test card")');assert row['custom'] and row['category']=='custom_cards' and row['image'] and row['sourceImage'];assert row['crop']!=[0,0,1,1]
  assert pathlib.Path(config['root'],row['image']).is_file()
  assert row['description']=='사용자 지정 설명' and row['detailDescription']=='상세 설명 전용 내용'
  page.wait_for_function('document.querySelector("#cmPreviewScale .tag-game-card-desc")?.textContent==="사용자 지정 설명"')
  assert '상세 설명 전용' not in page.locator('#cmPreviewScale').inner_text()
  assert abs(page.locator('#cmEditor').bounding_box()['width']-495)<1
  assert page.locator('.cm-editor-scroll').evaluate('e=>e.scrollHeight<=e.clientHeight+1')
  toggle=page.locator('#cmEnabled').bounding_box();save=page.locator('#cmSave').bounding_box();editor=page.locator('#cmEditor').bounding_box()
  assert toggle['y']<editor['y']+50 and save['y']>editor['y']+editor['height']-70
  assert 67<=save['width']<=69 and save['height']>=40
  assert page.locator('.cm-preview>h3,#cmPreviewLabel').count()==0
  category=page.locator('#cmCategory').bounding_box();tagbox=page.locator('#cmTag').bounding_box();assert abs(category['x']-tagbox['x'])<1 and abs(category['width']-tagbox['width'])<1
  assert page.locator('.cm-category-connector path').count()==5
  for path in page.locator('.cm-category-connector path').all():
   line=path.get_attribute('d');assert line and line.count('M')==1 and line.count('L')==1 and 'H' not in line and 'V' not in line,line
  assert 31<=page.locator('.cm-editor-top').bounding_box()['height']<=33
  for switch in ['cmEnabled','cmHideImage']:
   control=page.locator('#'+switch);original=control.is_checked();control.set_checked(True);on=control.evaluate('e=>getComputedStyle(e).backgroundColor');control.set_checked(False);off=control.evaluate('e=>getComputedStyle(e).backgroundColor');assert on!=off,(switch,on,off);control.set_checked(original)
  assert page.locator('#cmDetailDescription').get_attribute('rows')=='3'
  assert page.locator('#cmDetailDescription').bounding_box()['height']<=72
  for field in ['cmTag','cmTranslation','cmCategory','cmSubcategory','cmDescription']:
   assert page.locator('#'+field).evaluate('e=>!!e.closest(".cm-preview")')
   assert page.locator('#'+field).get_attribute('form')=='cmEditor'
  assert page.locator('#cmDetailDescription').evaluate('e=>e.closest("label").firstChild.textContent')=='상세 설명(옵션)'
  crop_box=page.locator('.cm-crop-stage').bounding_box();scroll_box=page.locator('.cm-editor-scroll').bounding_box()
  assert abs(crop_box['width']/crop_box['height']-500/360)<.02,(crop_box,scroll_box)
  actions=page.locator('.cm-image-actions').bounding_box();assert actions['x']+actions['width']<=crop_box['x']+crop_box['width'] and actions['y']>crop_box['y']+crop_box['height']*.75
  resolution=page.locator('#cmCropSize').bounding_box();assert resolution['x']<crop_box['x']+20 and resolution['y']>crop_box['y']+crop_box['height']*.8
  detail_box=page.locator('#cmDetailDescription').bounding_box();assert detail_box['y']>crop_box['y']+crop_box['height']
  assert page.evaluate('formatTagDisplayScore("custom test card")')=='-'
  page.wait_for_function('document.querySelector("#cmPreviewScale .tag-game-card-kor")?.textContent==="사용자 카드"')
  assert page.locator('#cmPreviewScale .tag-game-card-frame').count()==1
  assert page.locator('#cmPreviewScale .tag-game-card').evaluate('e=>e.style.getPropertyValue("--card-rgb")')=='145,151,163'
  assert page.locator('#assemblyCategorySidebarButtons [data-category-key="custom_cards"]').count()==0
  page.screenshot(path=str(root/'backup-before-card-manager-layout-20261122/custom-gray-preview.png'))

  # Each edited card keeps its own draft, including the image crop.
  assert page.locator('#cmPreviewScale .custom-card-note').inner_text()=='커스텀'
  positions=[]
  for description in ['', '사용자 카드', '다른 기본 설명']:
   page.fill('#cmDescription',description);page.wait_for_timeout(80)
   positions.append(page.locator('#cmPreviewScale .tag-game-card-kor').evaluate('e=>{const body=e.closest(".tag-game-card-body").getBoundingClientRect();return e.getBoundingClientRect().top-body.top;}'))
  assert max(positions)-min(positions)<1,positions
  page.fill('#cmTranslation','미저장 카드');page.fill('#cmDescription','')
  page.locator('#cmCrop').scroll_into_view_if_needed();cropbox=page.locator('#cmCrop').bounding_box()
  page.mouse.move(cropbox['x']+cropbox['width']*.35,cropbox['y']+cropbox['height']*.3);page.mouse.down();page.mouse.move(cropbox['x']+cropbox['width']*.6,cropbox['y']+cropbox['height']*.7);page.mouse.up()
  draft_size=page.locator('#cmCropSize').inner_text()
  page.fill('#cmSearch','standing');page.locator('.cm-list-row[data-card-tag="standing"] .cm-card-edit').click()
  page.fill('#cmDetailDescription','다른 카드 저장 확인');page.click('#cmSave');page.wait_for_function('__cardManager.get("standing").detailDescription==="다른 카드 저장 확인"');page.wait_for_function('!document.getElementById("cmSave").disabled')
  page.fill('#cmSearch','custom test card')
  pending=page.locator('.cm-list-row[data-card-tag="custom test card"]')
  assert pending.locator('b').inner_text().startswith('*')
  assert pending.evaluate('e=>e.classList.contains("is-dirty")')
  assert pending.locator('b').evaluate('e=>getComputedStyle(e).color')=='rgb(241, 223, 160)'
  pending.locator('.cm-card-edit').click();assert page.input_value('#cmTranslation')=='미저장 카드'
  assert page.input_value('#cmDescription')==''
  assert page.locator('#cmCropSize').inner_text()==draft_size
  assert page.evaluate('()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}')
  warnings=[]
  page.once('dialog',lambda d:(warnings.append(d.message),d.dismiss()))
  page.click('#cmClose');assert page.locator('#cardManagerPanel').evaluate('e=>e.open')
  assert warnings and '저장하지 않은 카드' in warnings[0]
  page.once('dialog',lambda d:d.dismiss());page.click('#wdOpen');assert page.locator('#cardManagerPanel').evaluate('e=>e.open')
  assert not page.locator('#wdDialog').evaluate('e=>e.open')
  page.once('dialog',lambda d:d.accept());page.click('#cmClose')
  page.click('#cardManagerOpen');page.fill('#cmSearch','custom test card');page.locator('.cm-list-row[data-card-tag="custom test card"] .cm-card-edit').click()
  assert page.input_value('#cmTranslation')=='사용자 카드'
  assert page.input_value('#cmDescription')=='사용자 지정 설명'
  assert not page.locator('.cm-list-row[data-card-tag="custom test card"]').evaluate('e=>e.classList.contains("is-dirty")')
  # Reset is a reversible draft and does not write until Save is pressed.
  revision=page.evaluate('__cardManager.revision')
  assert page.locator('#cmReset').inner_text()=='삭제'
  page.once('dialog',lambda d:d.dismiss());page.click('#cmReset');assert page.input_value('#cmDescription')=='사용자 지정 설명'
  assert page.evaluate('__cardManager.revision')==revision
  assert page.locator('#cmReset').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(104, 50, 61)'
  page.fill('#cmSearch','standing');page.locator('.cm-list-row[data-card-tag="standing"] .cm-card-edit').click()
  page.click('#cmReset');assert page.input_value('#cmDescription')==page.evaluate('__cardManager.defaults("standing").description')
  assert page.input_value('#cmDetailDescription')==page.evaluate('__cardManager.defaults("standing").detailDescription')
  page.once('dialog',lambda d:d.accept());page.click('#cmClose')
  page.click('#cardManagerOpen');page.fill('#cmSearch','custom test card');page.locator('.cm-list-row[data-card-tag="custom test card"] .cm-card-edit').click()

  assert page.evaluate('computeCandidateEstimate("custom test card",["standing"])') is None
  page.wait_for_function('recommendationSeedMap.size>0')
  assert page.evaluate('''()=>{const seed=[...recommendationSeedMap.values()].find(s=>getRecommendationSeedCount(s.record)>=MIN_SEED_SUPPORT);if(!seed)return false;const tag=seed.tag;recommendationSeedMap.set('custom test card',seed);try{for(const key of recommendationCandidateMap.keys()){const before=computeCandidateEstimate(key,[tag]);if(before)return JSON.stringify(before)===JSON.stringify(computeCandidateEstimate(key,[tag,'custom test card']));}return false;}finally{recommendationSeedMap.delete('custom test card');}}'''), 'custom cards must not enter covariance calculations'
  page.click('#cmClose')
  page.evaluate('__unifiedWorkspace.showTask("dictionary");__cardBrowser.clearFilter()')
  page.wait_for_selector('#categoryRecommendTags .browser-card[data-tag="custom test card"]')
  card=page.locator('#categoryRecommendTags .browser-card[data-tag="custom test card"]')
  assert card.locator('.tag-game-card-kor').inner_text()=='사용자 카드'
  assert card.locator('.tag-game-card-category-icon img').get_attribute('src').startswith('data:image/svg+xml,')
  assert page.locator('#categoryRecommendTags > .dictionary-section').last.get_attribute('data-group-key')=='custom'
  assert page.locator('#dictionary-section-custom .browser-card').count()==1
  assert page.locator('#dictionary-section-custom>h3').inner_text()=='커스텀 카드'
  assert page.locator('#RecommendTabBar [data-group-key="custom"]').inner_text()=='커스텀 카드'
  assert page.locator('#RecommendTabBar .dictionary-nav-link').last.get_attribute('data-group-key')=='custom'
  page.evaluate('__cardBrowser.setCategory("basic")')
  assert page.locator('#categoryRecommendTags .browser-card[data-tag="custom test card"]').count()==0
  page.evaluate('__cardBrowser.clearFilter()')
  assert card.locator('.tag-game-card-score').inner_text()=='-'
  assert card.locator('.custom-card-note').inner_text()=='커스텀'
  assert card.locator('.tag-game-card-art').get_attribute('src').endswith(row['image'])
  card.locator('.tag-game-card-name').click()
  page.wait_for_selector('#tagCardDetailDialog[open]')
  page.locator('#tagCardDetailDialog .tag-card-detail-preview-card').hover();page.mouse.down();page.wait_for_timeout(700);page.mouse.up()
  assert page.evaluate('!!findAutoPromptItemByTag("custom test card")')
  page.evaluate('document.getElementById("tagCardDetailDialog").close()')
  assert page.locator('#selectedDeckList .selected-tag-row').filter(has_text='custom test card').count() or page.locator('#selectedDeckList .selected-tag-row').filter(has_text='사용자 카드').count()
  page.click('#cardManagerOpen');page.fill('#cmSearch','custom test card');page.click('.cm-card-edit');page.check('#cmHideImage');page.fill('#cmTranslation','수정 카드');page.select_option('#cmCategory','basic');chosen_sub=page.evaluate('__cardManager.subcategories("basic").at(-1)');page.select_option('#cmSubcategory',chosen_sub['id']);page.wait_for_function('document.querySelector("#cmPreviewScale .tag-game-card-kor")?.textContent==="수정 카드"');page.wait_for_function('document.querySelector("#cmPreviewScale .tag-game-card")?.style.getPropertyValue("--card-rgb")===TAG_DICTIONARY.assembly.blocks.basic.accent');page.click('#cmSave');page.wait_for_function('__cardManager.get("custom test card").hideImage');page.wait_for_function('!document.getElementById("cmSave").disabled')
  assert page.evaluate('__cardManager.get("custom test card").subcategory')==chosen_sub['id']
  page.wait_for_function('document.querySelector("#cmPreviewScale .tag-game-card-category-label").textContent===document.getElementById("cmSubcategory").selectedOptions[0].textContent')
  assert page.evaluate('__autoRecommend.artCandidates("custom test card").length')==0
  page.screenshot(path=str(root/'backup-before-card-manager-layout-20261122/custom-card-editor.png'))
  page.uncheck('#cmEnabled');page.click('#cmSave');page.wait_for_function('__cardManager.get("custom test card").enabled===false')
  assert page.evaluate('!!findAutoPromptItemByTag("custom test card")'),'disabling must preserve template selections'
  assert not page.evaluate('getAllSearchableTags().some(r=>r.tag==="custom test card")')
  assert not page.evaluate('__autoRecommend.getAllCards(true).some(r=>r.tag==="custom test card")')
  page.fill('#cmSearch','standing');page.locator('.cm-list-row[data-card-tag="standing"] .cm-card-edit').click();page.fill('#cmTranslation','서 있기 수정');page.fill('#cmDescription','기본 카드 변경 설명');page.fill('#cmDetailDescription','기본 카드 상세 변경 설명');page.click('#cmSave');page.wait_for_function('__cardManager.get("standing")?.translation==="서 있기 수정"');page.wait_for_function('!document.getElementById("cmSave").disabled')
  assert page.evaluate('getTagDetailDescription("standing")')=='기본 카드 상세 변경 설명'
  assert page.evaluate('getTagDescription("standing")')=='기본 카드 변경 설명'
  assert not page.evaluate('__cardManager.isCustom("standing")')
  page.screenshot(path=str(root/'backup-before-card-manager-subcategory-delete-20261122/card-editor.png'))
  for width in [1500,1050,850]:
   page.set_viewport_size({'width':width,'height':1000});page.wait_for_timeout(120)
   geometry=page.evaluate('''()=>{const r=id=>document.getElementById(id).getBoundingClientRect();const a=r('cmBrowse'),b=r('cmPreviewStage'),c=r('cmEditor');return {ordered:a.right<=b.left&&b.right<=c.left,overflow:document.querySelector('.cm-body').scrollWidth>document.querySelector('.cm-body').clientWidth};}''')
   assert geometry['ordered'] and not geometry['overflow'],geometry
   popup=page.locator('#cardManagerPanel').bounding_box();assert abs(popup['y']-42)<1 and popup['y']+popup['height']<=1000,popup
  for width,height in [(1500,900),(1280,800),(1050,768)]:
   page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(120)
   assert page.locator('.cm-editor-scroll').evaluate('e=>e.scrollHeight<=e.clientHeight+1'),(width,height)
   save=page.locator('#cmSave').bounding_box();assert save['y']+save['height']<=height,(width,height,save)
  page.set_viewport_size({'width':1500,'height':1000})
  page.reload();page.wait_for_function('window.__uiReady&&window.__cardManager');page.evaluate('__cardManager.ready')
  assert page.evaluate('__cardManager.get("custom test card").enabled') is False
  assert page.evaluate('__cardManager.get("standing").translation')=='서 있기 수정'
  assert page.evaluate('__cardManager.get("standing").detailDescription')=='기본 카드 상세 변경 설명'
  assert not errors,errors
  page.click('#cardManagerOpen');page.wait_for_selector('#cardManagerPanel[open]');page.click('#cardManagerOpen');assert not page.locator('#cardManagerPanel').evaluate('e=>e.open')
  page.click('#cardManagerOpen');page.fill('#cmSearch','custom test card');page.locator('.cm-list-row[data-card-tag="custom test card"] .cm-card-edit').click()
  assert page.locator('#cmReset').inner_text()=='삭제'
  assert page.input_value('#cmSubcategory')==chosen_sub['id']
  deleted_row=page.evaluate('__cardManager.get("custom test card")')
  page.once('dialog',lambda d:d.dismiss());page.click('#cmReset')
  assert page.evaluate('!!__cardManager.get("custom test card")')
  page.once('dialog',lambda d:d.accept());page.click('#cmReset');page.wait_for_function('!__cardManager.get("custom test card")')
  assert page.locator('.cm-list-row[data-card-tag="custom test card"]').count()==0
  assert not page.evaluate('__autoRecommend.getAllCards(true).some(r=>r.tag==="custom test card")')
  assert not page.evaluate('!!findAutoPromptItemByTag("custom test card")')
  for field in ['image','sourceImage']:
   assert not pathlib.Path(config['root'],deleted_row[field]).exists()
  page.reload();page.wait_for_function('window.__uiReady&&window.__cardManager');page.evaluate('__cardManager.ready')
  assert not page.evaluate('__cardManager.cards.some(r=>r.tag==="custom test card")')
  print('PASS card create/edit, PNG crop and disk persistence, category/search/card rendering, missing scores, disable preserves selected tags, reload and three-column window toggle and live finished-card preview; no browser errors')
  b.close()
finally:
 fixture.terminate();fixture.wait()
