"""Slideshow seeking reaches unloaded pages and honors the newest requested position."""
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
 page=b.new_page(viewport={'width':1400,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<html data-ui="workbench"><body></body></html>');page.add_style_tag(path=str(ROOT/'system/styles/gallery-workspace.css'));page.add_script_tag(path=str(ROOT/'system/src/features/library/slideshow.js'))
 page.evaluate("""()=>{window.seekRows=Array.from({length:10},(_,i)=>({libraryKeyRegistry:'image-'+i,label:'Image '+(i+1),url:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1200\" height=\"800\"><rect width=\"1200\" height=\"800\" fill=\"#183d60\"/><text x=\"100\" y=\"200\" fill=\"white\" font-size=\"80\">'+(i+1)+'</text></svg>')}));window.seekLoaded=3;window.seekLoads=0;window.seekTest=TaggerSlideshow.create({items:()=>seekRows.slice(0,seekLoaded),total:()=>seekRows.length,more:()=>seekLoaded<seekRows.length,loadMore:async()=>{await new Promise(r=>setTimeout(r,30));seekLoaded=Math.min(seekRows.length,seekLoaded+3);seekLoads++;},scope:()=>'fixture',ensure:async row=>{if(row.libraryKeyRegistry==='image-1')await new Promise(r=>setTimeout(r,150));},favorite:async r=>{r.favoriteRegistry=!r.favoriteRegistry;},trash:async r=>{seekRows=seekRows.filter(x=>x!==r);},svg:()=>'<svg viewBox=\"0 0 24 24\"><path d=\"M4 12h16\"/></svg>',settings:{slideshowSeconds:120,slideshowFade:'none'},save:()=>{}});seekTest.open();}""")
 page.wait_for_function("document.querySelector('.slideshow-stage img')?.alt==='Image 1'")
 page.get_by_role('button',name='일시정지',exact=True).click()
 slider=page.get_by_role('slider',name='이미지 빠른 이동');assert slider.get_attribute('max')=='10'
 def seek(n):page.evaluate("n=>{const s=document.querySelector('.slideshow-seek input');s.value=n;s.dispatchEvent(new Event('input'));}",str(n))
 seek(8);page.wait_for_function("document.querySelector('.slideshow-stage img')?.alt==='Image 8'");assert page.evaluate('seekLoads')==2
 seek(10);page.wait_for_function("document.querySelector('.slideshow-stage img')?.alt==='Image 10'")
 seek(2);seek(9);page.wait_for_function("document.querySelector('.slideshow-stage img')?.alt==='Image 9'")
 assert slider.input_value()=='9'
 assert page.get_by_role('button',name='재생',exact=True).is_visible()
 page.get_by_role('button',name='이미지를 휴지통으로 이동',exact=True).click();page.wait_for_function("document.querySelector('.slideshow-seek input').max==='9'")
 page.screenshot(path=str(ROOT/'logs/slideshow-quick-seek-ui.png'))
 assert not errors,errors
 b.close()
print('PASS unloaded-page seek, final/latest position, paused playback and deletion range update')
