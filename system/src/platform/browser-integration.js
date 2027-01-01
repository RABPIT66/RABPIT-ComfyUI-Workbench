/* Compatibility seam: connect the established UI to the new providers. */
(()=>{'use strict';
 if(!window.__taggerCoreReady)return;
 const $=id=>document.getElementById(id),browser=TaggerPlatform.browser;
 if(browser){
  const load=loadSelectedFolderFiles;loadSelectedFolderFiles=async function(files){WorkingDirectoryPath=await TaggerBrowserLibrary.activate(files,selectedDirectoryHandle,WorkingDirectoryName||files[0]?.webkitRelativePath?.split('/')[0]||'선택한 폴더');BridgeWorkingDirectoryActive=false;return load.apply(this,arguments);};
  openFolderBtn.addEventListener('click',async event=>{event.preventDefault();event.stopImmediatePropagation();if(window.__unsaved?.dirty()&&!window.__unsaved.ask(true))return;try{if(window.showDirectoryPicker){selectedDirectoryHandle=await showDirectoryPicker({mode:'readwrite',id:LAST_DIRECTORY_PICKER_ID});WorkingDirectoryName=selectedDirectoryHandle.name;fileRelativePathMap=new WeakMap();fileHandleByPath=new Map();await loadSelectedFolderFiles(await collectDirectoryFiles(selectedDirectoryHandle));}else{folderInput.value='';folderInput.click();}}catch(e){if(['SecurityError','NotSupportedError'].includes(e.name)){folderInput.value='';folderInput.click();}else if(e.name!=='AbortError')alert(e.message);}},true);
  const nativeLoad=loadIndex;loadIndex=async function(){const candidate=imageFiles[arguments[0]];if(candidate)await TaggerBrowserLibrary.registerFile(candidate);const result=await nativeLoad.apply(this,arguments);saveBtn.title=selectedDirectoryHandle?'태그 저장 (Ctrl+S)':'태그 다운로드 (Ctrl+S)';return result;};
 }
 const oldIndex=indexExampleAssets;indexExampleAssets=function(files){return oldIndex([...TaggerAssets.files,...files]);};
 window.TaggerApp={mode:TaggerPlatform.mode,async openFiles(files){selectedDirectoryHandle=null;BridgeWorkingDirectoryActive=false;WorkingDirectoryName='선택한 이미지';return loadSelectedFolderFiles(Array.from(files));},save:saveCurrentTags,data:TaggerData,library:TaggerBrowserLibrary};
 document.documentElement.dataset.runtime=TaggerPlatform.mode;
})();
