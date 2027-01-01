(()=>{'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),panel=$('generationTagHistory'),head=panel.querySelector('.viewer-panel-head');
function svg(paths){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';}
function icon(button,label,art,tone){button.innerHTML=art;button.title=label;button.setAttribute('aria-label',label);button.classList.add('recent-icon');if(tone)button.classList.add(tone);}
head.querySelector('b').textContent='생성내역';
const meta=$('generationMeta'),folder=$('generationFolder'),rename=$('recentRename'),restore=$('restoreGenerationTags'),goto=$('recentTemplate'),copy=$('copyGenerationPrompt'),del=$('recentDelete');
icon(folder,'생성 이미지 폴더 열기',$('openFolderBtn').querySelector('svg')?.outerHTML||svg('<path d="M3 7V5h7l2 2h9v13H3zM3 9h18"/>'));
icon(rename,'이름 변경',svg('<path d="m16 3 5 5-12 12-6 1 1-6zM14 5l5 5"/>'));
icon(restore,'이 태그로 되돌리기','<span class="rollback-glyph" aria-hidden="true">↶</span>','rollbackWorkHistory');
icon(goto,'이 템플릿으로 이동',window.TaggerTemplateGoIcon,'successRecent');
icon(copy,'프롬프트 복사',svg('<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>'),'copyRecent');
icon(del,'이미지 삭제 · 휴지통으로 이동',svg('<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>'),'dangerRecent');head.append(restore,goto,del);const restoreClick=restore.onclick;restore.onclick=async event=>{if(!confirm('이 이미지 생성 당시의 태그로 되돌리겠습니까? 현재 태그 상태가 바뀝니다.'))return;return restoreClick?.call(restore,event);};
const fileTools=document.createElement('div');fileTools.className='recent-file-tools';fileTools.append(folder,rename);meta.append(fileTools,$('generationFolderStatus'));

const prompt=document.createElement('section');prompt.className='recent-prompt';const title=document.createElement('h3');title.textContent='프롬프트';prompt.append(title,$('generationDiffLabel'),$('generationTagDiff'));
const footer=document.createElement('footer');footer.className='recent-prompt-footer';footer.append(copy);
panel.replaceChildren(head,meta,prompt,footer);
const library=$('recentLibrary');library.innerHTML=($('folderGridOpen').querySelector('svg')?.outerHTML||svg('<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/>'))+'<span>라이브러리에서 보기</span>';library.setAttribute('aria-label','라이브러리에서 보기');library.title='라이브러리에서 보기';
const tabs=$('generatedImageLibrary').querySelector('.generated-library-tabs');tabs.prepend(library);$('generatedLibraryImages').hidden=true;
// The authoritative selected row may be newer than a cached thumbnail summary.
const renderRecentWorkHistory=renderGenerationPreview;renderGenerationPreview=function(){const result=renderRecentWorkHistory.apply(this,arguments),item=window.__generationActions?.selected();restore.disabled=!item?.snapshot?.state||item.status==='pending'||window.__workspaceOwnership.owner(item).key==='legacy-unassigned';return result;};
for(const el of document.querySelectorAll('.generation-follow,.followGrid'))el.remove();
})();
