(()=>{
 'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id);
 const dialog=$('generatedImageDialog'),body=dialog.querySelector('.generated-viewer-body'),stage=$('generatedDialogStage'),prompt=$('generationTagHistory'),favorites=$('generationFavorites'),images=$('generatedDialogThumbs');
 const library=document.createElement('aside');library.id='generatedImageLibrary';library.className='generated-image-library';library.setAttribute('aria-label','생성 이미지 탐색');
 const tabs=document.createElement('div');tabs.className='generated-library-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','생성 목록과 즐겨찾기');
 function tab(id,text,panel){const button=document.createElement('button');button.id=id;button.type='button';button.textContent=text;button.setAttribute('role','tab');button.setAttribute('aria-controls',panel.id);button.onclick=()=>select(panel===images?'images':'favorites');tabs.append(button);return button;}
 const imageTab=tab('generatedLibraryImages','생성 목록',images),favoriteTab=tab('generatedLibraryFavorites','즐겨찾기',favorites);favoriteTab.append($('generationFavoriteCount'));favoriteTab.hidden=true;favoriteTab.disabled=true;
 images.setAttribute('role','tabpanel');images.setAttribute('aria-labelledby',imageTab.id);favorites.setAttribute('role','tabpanel');favorites.setAttribute('aria-labelledby',favoriteTab.id);
 favorites.querySelector('.viewer-panel-head').hidden=true;
 library.append(tabs,images,favorites);body.replaceChildren(library,stage,prompt);
 function select(mode){const fav=mode==='favorites';images.hidden=fav;favorites.hidden=!fav;imageTab.setAttribute('aria-selected',String(!fav));favoriteTab.setAttribute('aria-selected',String(fav));}
 tabs.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();event.stopPropagation();const target=event.target===imageTab?favoriteTab:imageTab;target.click();target.focus();});
 $('generationPopupOpen').addEventListener('click',()=>select('images'));
 function fit(){if(!dialog.open)return;const width=body.clientWidth,height=body.clientHeight;if(!width||!height)return;const left=width<700?94:width<1100?126:164,right=width<700?164:width<1100?220:280;const center=Math.max(1,Math.min(height*1.46,width-left-right));body.style.setProperty('--generated-library-width',left+'px');body.style.setProperty('--generated-image-width',center+'px');}
 const observer=new ResizeObserver(fit);observer.observe(body);new MutationObserver(()=>{if(dialog.open)requestAnimationFrame(fit);}).observe(dialog,{attributes:true,attributeFilter:['open']});window.addEventListener('resize',fit);select('images');
 window.__viewer={select,fit};
})();
